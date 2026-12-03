const { getPool } = require('./pool');

const SELECT = `
  SELECT r.id, r.code, r.name, r.description, r.level, r.is_system,
         ARRAY(SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
                WHERE rp.role_id = r.id ORDER BY p.code) AS permissions
    FROM roles r`;

const mapRow = (r) => r && ({
  id: r.id,
  code: r.code,
  name: r.name,
  description: r.description,
  level: r.level,
  isSystem: r.is_system,
  permissions: r.permissions,
});

/** @type {import('../contracts').RoleRepository} */
module.exports = {
  async findAll() {
    const { rows } = await getPool().query(`${SELECT} ORDER BY r.level DESC, r.id`);
    return rows.map(mapRow);
  },

  async findById(id) {
    const { rows } = await getPool().query(`${SELECT} WHERE r.id = $1`, [id]);
    return mapRow(rows[0]) || null;
  },

  async listPermissions() {
    const { rows } = await getPool().query('SELECT id, code, description FROM permissions ORDER BY code');
    return rows;
  },

  async setPermissions(roleId, codes) {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const exists = await client.query('SELECT 1 FROM roles WHERE id = $1 FOR UPDATE', [roleId]);
      if (!exists.rowCount) {
        await client.query('ROLLBACK');
        return null;
      }
      await client.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
      await client.query(
        `INSERT INTO role_permissions (role_id, permission_id)
         SELECT $1, p.id FROM permissions p WHERE p.code = ANY($2::text[])`,
        [roleId, codes],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    return this.findById(roleId);
  },
};
