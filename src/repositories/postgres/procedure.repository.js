const { getPool } = require('./pool');
const { iso, contains, onlyDigits } = require('./helpers');

const COLS = 'id, procedure_code, procedure, high_cost, created_at, updated_at';

const mapRow = (r) => r && ({
  id: r.id,
  procedureCode: r.procedure_code,
  procedure: r.procedure,
  highCost: r.high_cost,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

/** @type {import('../contracts').ProcedureRepository} */
module.exports = {
  async findAll({ highCost, search } = {}) {
    const params = [];
    const where = [];

    if (highCost !== undefined) { params.push(highCost); where.push(`high_cost = $${params.length}`); }
    if (search) {
      params.push(contains(search));
      const ors = [`unaccent(procedure) ILIKE unaccent($${params.length}::text)`];
      // só números e pontuação (ex.: 0407, 04.07.03): também procura pelo código, com ou sem pontos
      if (/^[\d.\-\s]+$/.test(search) && onlyDigits(search)) {
        params.push(`%${onlyDigits(search)}%`);
        ors.push(`regexp_replace(procedure_code, '[^0-9]', '', 'g') LIKE $${params.length}::text`);
      }
      where.push(`(${ors.join(' OR ')})`);
    }

    const { rows } = await getPool().query(
      `SELECT ${COLS} FROM procedures_hight_cost
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY procedure, procedure_code`,
      params,
    );
    return rows.map(mapRow);
  },

  async findByCode(code) {
    const { rows } = await getPool().query(
      `SELECT ${COLS} FROM procedures_hight_cost WHERE procedure_code = $1`,
      [code],
    );
    return mapRow(rows[0]) || null;
  },

  async create({ procedureCode, procedure, highCost }) {
    const { rows } = await getPool().query(
      `INSERT INTO procedures_hight_cost (procedure_code, procedure, high_cost)
       VALUES ($1, $2, $3)
       RETURNING ${COLS}`,
      [procedureCode, procedure, highCost],
    ); // 23505 (código duplicado) sobe para o service
    return mapRow(rows[0]);
  },

  async update(id, { procedure, highCost }) {
    // updated_at é mantido pelo trigger trg_procedures_hight_cost_updated_at
    const { rows } = await getPool().query(
      `UPDATE procedures_hight_cost
          SET procedure = COALESCE($2::varchar, procedure),
              high_cost = COALESCE($3::boolean, high_cost)
        WHERE id = $1
        RETURNING ${COLS}`,
      [id, procedure ?? null, highCost ?? null],
    );
    return mapRow(rows[0]) || null;
  },
};