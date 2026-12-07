const { getPool } = require('./pool');
const { contains } = require('./helpers');

const COLS = 'code, name, type, active';

const mapRow = (r) => r && ({ code: r.code, name: r.name, type: r.type, active: r.active });

/** @type {import('../contracts').SchedulingItemRepository} */
module.exports = {
  async findAll({ type, active, search } = {}) {
    const params = [];
    const where = [];

    if (type) { params.push(type); where.push(`type = $${params.length}`); }
    if (active !== undefined) { params.push(active); where.push(`active = $${params.length}`); }
    if (search) {
      params.push(contains(search));
      const ors = [`unaccent(name) ILIKE unaccent($${params.length}::text)`];
      if (/^\d+$/.test(search)) { // só números: também procura pelo código do item
        params.push(search);
        ors.push(`code::text = $${params.length}::text`);
      }
      where.push(`(${ors.join(' OR ')})`);
    }

    const { rows } = await getPool().query(
      `SELECT ${COLS} FROM scheduling_items
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY name, code`,
      params,
    );
    return rows.map(mapRow);
  },

  /**
   * Numa única transação: upsert por code (items sem códigos repetidos, senão o ON CONFLICT falha) e
   * desativa o que estava ativo e não veio do MV desta vez. Nada é apagado: o histórico fica na tabela.
   */
  async syncAll(items) {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');

      const up = await client.query(
        `INSERT INTO scheduling_items (code, name, type, active, synced_at)
         SELECT u.code, u.name, u.type, u.active, now()
           FROM unnest($1::int[], $2::text[], $3::text[], $4::boolean[]) AS u(code, name, type, active)
         ON CONFLICT (code) DO UPDATE SET
           name = EXCLUDED.name,
           type = EXCLUDED.type,
           active = EXCLUDED.active,
           synced_at = now()
         RETURNING (xmax = 0) AS inserted`,
        [items.map((i) => i.code), items.map((i) => i.name), items.map((i) => i.type), items.map((i) => i.active)],
      );
      const inserted = up.rows.filter((r) => r.inserted).length;

      const off = await client.query(
        'UPDATE scheduling_items SET active = false WHERE active AND code <> ALL($1::int[])',
        [items.map((i) => i.code)],
      );

      await client.query('COMMIT');
      return { inserted, updated: up.rows.length - inserted, deactivated: off.rowCount };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  },
};
