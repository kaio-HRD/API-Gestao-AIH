const { getPool } = require('./pool');
const { iso, contains } = require('./helpers');

const BASE = `
  SELECT u.id, u.name, u.username, u.active, u.must_change_password, u.last_login_at, u.created_at,
         r.id AS role_id, r.code AS role_code, r.name AS role_name, r.level AS role_level
    FROM users u
    JOIN roles r ON r.id = u.role_id`;

// versão com hash e permissões do perfil (só para login e para a autenticação de cada requisição)
const AUTH = `
  SELECT u.id, u.name, u.username, u.active, u.must_change_password, u.last_login_at, u.created_at, u.password_hash,
         r.id AS role_id, r.code AS role_code, r.name AS role_name, r.level AS role_level,
         ARRAY(SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
                WHERE rp.role_id = u.role_id ORDER BY p.code) AS permissions
    FROM users u
    JOIN roles r ON r.id = u.role_id`;

const mapRow = (r) => r && ({
  id: r.id,
  name: r.name,
  username: r.username,
  role: { id: r.role_id, code: r.role_code, name: r.role_name, level: r.role_level },
  active: r.active,
  mustChangePassword: r.must_change_password,
  lastLoginAt: iso(r.last_login_at),
  createdAt: iso(r.created_at),
});

const mapAuth = (r) => r && ({ ...mapRow(r), passwordHash: r.password_hash, permissions: r.permissions });

/** @type {import('../contracts').UserRepository} */
module.exports = {
  async findById(id) {
    const { rows } = await getPool().query(`${BASE} WHERE u.id = $1`, [id]);
    return mapRow(rows[0]) || null;
  },

  async findAuthById(id) {
    const { rows } = await getPool().query(`${AUTH} WHERE u.id = $1`, [id]);
    return mapAuth(rows[0]) || null;
  },

  async findAuthByUsername(username) {
    const { rows } = await getPool().query(`${AUTH} WHERE lower(u.username) = lower($1)`, [username]);
    return mapAuth(rows[0]) || null;
  },

  async findAll({ search, roleId, active, maxLevel } = {}) {
    const { rows } = await getPool().query(
      `${BASE}
        WHERE ($1::int IS NULL OR r.level <= $1)
          AND ($2::int IS NULL OR u.role_id = $2)
          AND ($3::boolean IS NULL OR u.active = $3)
          AND ($4::text IS NULL OR unaccent(u.name) ILIKE unaccent($4) OR u.username ILIKE $4)
        ORDER BY u.name, u.id`,
      [maxLevel ?? null, roleId ?? null, active ?? null, search ? contains(search) : null],
    );
    return rows.map(mapRow);
  },

  async create({ name, username, passwordHash, roleId, createdBy }) {
    const { rows } = await getPool().query(
      `INSERT INTO users (name, username, password_hash, role_id, created_by)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [name, username, passwordHash, roleId, createdBy ?? null],
    ); // 23505 (username duplicado) sobe para o service
    return this.findById(rows[0].id);
  },

  // Transação com lock: duas chamadas simultâneas não conseguem, juntas, deixar o perfil sem usuário ativo.
  async update(id, patch, { lastActiveRole } = {}) {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('users:last-active-role'))`);
      const cur = (await client.query(
        `SELECT u.active, u.role_id, r.code AS role_code FROM users u JOIN roles r ON r.id = u.role_id
          WHERE u.id = $1 FOR UPDATE OF u`, [id])).rows[0];
      if (!cur) {
        await client.query('ROLLBACK');
        return { user: null, blocked: false };
      }
      const next = {
        name: patch.name ?? null,
        roleId: patch.roleId ?? cur.role_id,
        active: patch.active ?? cur.active,
      };
      if (lastActiveRole) {
        const nextRole = next.roleId === cur.role_id
          ? cur.role_code
          : (await client.query('SELECT code FROM roles WHERE id = $1', [next.roleId])).rows[0]?.code;
        const was = cur.role_code === lastActiveRole && cur.active;
        const will = nextRole === lastActiveRole && next.active;
        if (was && !will) {
          const others = (await client.query(
            `SELECT count(*)::int AS n FROM users u JOIN roles r ON r.id = u.role_id
              WHERE r.code = $1 AND u.active AND u.id <> $2`, [lastActiveRole, id])).rows[0].n;
          if (others === 0) {
            await client.query('ROLLBACK');
            return { user: null, blocked: true };
          }
        }
      }
      await client.query(
        `UPDATE users SET name = COALESCE($2, name), role_id = $3, active = $4 WHERE id = $1`,
        [id, next.name, next.roleId, next.active],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    return { user: await this.findById(id), blocked: false };
  },

  async setPassword(id, passwordHash, mustChangePassword) {
    const { rowCount } = await getPool().query(
      'UPDATE users SET password_hash = $2, must_change_password = $3 WHERE id = $1',
      [id, passwordHash, mustChangePassword],
    );
    return rowCount > 0;
  },

  async touchLogin(id) {
    await getPool().query('UPDATE users SET last_login_at = now() WHERE id = $1', [id]);
  },
};
