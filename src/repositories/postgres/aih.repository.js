const { getPool } = require('./pool');
const { iso, contains, onlyDigits } = require('./helpers');

// high_cost vem de procedures_hight_cost (LEFT JOIN pelo código SIGTAP; sem linha = false).
const HIGH_COST = 'COALESCE(h.high_cost, false)';
const JOIN_HIGH_COST = 'LEFT JOIN procedures_hight_cost h ON h.procedure_code = a.procedure_code';
const SELECT_AIH = `SELECT a.*, ${HIGH_COST} AS high_cost FROM aihs a ${JOIN_HIGH_COST}`;

// Whitelist: campo da API -> coluna. Nunca interpolar o valor vindo do cliente.
const SORTABLE = {
  id: 'a.id',
  createdAt: 'a.created_at',
  requestedAt: 'a.requested_at',
  status: 'a.status',
  origin: 'a.origin',
  specialty: 'a.specialty',
  procedure: 'a.procedure',
  procedureCode: 'a.procedure_code',
  highCost: HIGH_COST,
  patient: 'p.name',
  patientName: 'p.name',
};

const mapRow = (r) => r && ({
  id: r.id,
  patientId: r.patient_id,
  patientName: r.patient_name, // só vem nas queries com JOIN em patients
  procedure: r.procedure,
  procedureCode: r.procedure_code,
  specialty: r.specialty,
  doctor: r.doctor,
  requestedAt: iso(r.requested_at),
  highCost: r.high_cost === true,
  origin: r.origin,
  status: r.status,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

/** sort chega como { field, dir } (schema Zod); aceita também { field, direction } e "campo" / "-campo". */
function buildOrderBy(sort) {
  let field;
  let desc = false;
  if (typeof sort === 'string') {
    desc = sort.startsWith('-');
    field = desc ? sort.slice(1) : sort;
  } else if (sort && sort.field) {
    field = sort.field;
    desc = String(sort.dir ?? sort.direction ?? '').toLowerCase() === 'desc';
  }
  const col = SORTABLE[field];
  return col
    ? `ORDER BY ${col} ${desc ? 'DESC' : 'ASC'}, a.id ASC`
    : 'ORDER BY a.created_at DESC, a.id ASC';
}

module.exports = {
  async findAll({ filters = {}, sort, page = 1, pageSize = 20 } = {}) {
    const where = [];
    const params = [];
    const add = (fragment, value) => {
      params.push(value);
      const n = params.length;
      where.push(fragment.replace(/\?/g, () => `$${n}`));
    };

    if (filters.status) add('a.status = ?', filters.status);
    if (filters.origin) add('a.origin = ?', filters.origin);
    if (filters.patientId) add('a.patient_id = ?', filters.patientId);
    if (filters.procedureCode) add('a.procedure_code = ?', filters.procedureCode);
    if (filters.specialty) add('unaccent(lower(a.specialty)) = unaccent(lower(?::text))', filters.specialty);
    if (filters.procedure) add('unaccent(a.procedure) ILIKE unaccent(?::text)', contains(filters.procedure));
    if (filters.highCost !== undefined) add(`${HIGH_COST} = ?`, filters.highCost);
    if (filters.createdFrom) add('a.created_at >= ?', filters.createdFrom);
    if (filters.createdTo) add('a.created_at <= ?', filters.createdTo);

    if (filters.search) {
      params.push(contains(filters.search));
      const t = `$${params.length}::text`;
      const ors = [
        `a.id ILIKE ${t}`,
        `unaccent(p.name) ILIKE unaccent(${t})`,
        `unaccent(a.procedure) ILIKE unaccent(${t})`,
        `a.procedure_code ILIKE ${t}`,
      ];
      const digits = onlyDigits(filters.search);
      if (digits) { // "0407030026" acha "04.07.03.002-6"
        params.push(`%${digits}%`);
        ors.push(`regexp_replace(a.procedure_code, '\\D', '', 'g') LIKE $${params.length}`);
      }
      where.push(`(${ors.join(' OR ')})`);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const base = `FROM aihs a JOIN patients p ON p.id = a.patient_id ${JOIN_HIGH_COST} ${whereSql}`;
    const limit = Number(pageSize);
    const offset = (Number(page) - 1) * limit;
    const pool = getPool();

    const [itemsRes, countRes] = await Promise.all([
      pool.query(
        `SELECT a.*, p.name AS patient_name, ${HIGH_COST} AS high_cost ${base} ${buildOrderBy(sort)}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      ),
      pool.query(`SELECT count(*)::int AS total ${base}`, params),
    ]);

    return { items: itemsRes.rows.map(mapRow), total: countRes.rows[0].total };
  },

  async findById(id) {
    const { rows } = await getPool().query(`${SELECT_AIH} WHERE a.id = $1`, [id]);
    return mapRow(rows[0]) || null;
  },

  async findByPatient(patientId) {
    const { rows } = await getPool().query(
      `${SELECT_AIH} WHERE a.patient_id = $1 ORDER BY a.created_at DESC, a.id ASC`,
      [patientId],
    );
    return rows.map(mapRow);
  },

  async create(aih) {
    // created_at e updated_at ficam com DEFAULT now(). INSERT + leitura do high_cost numa única instrução.
    const { rows } = await getPool().query(
      `WITH a AS (
         INSERT INTO aihs (id, patient_id, procedure, procedure_code, specialty, doctor,
                           requested_at, origin, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *
       )
       SELECT a.*, ${HIGH_COST} AS high_cost FROM a ${JOIN_HIGH_COST}`,
      [aih.id, aih.patientId, aih.procedure, aih.procedureCode, aih.specialty,
        aih.doctor, aih.requestedAt, aih.origin, aih.status],
    );
    return mapRow(rows[0]);
  },

  async updateStatus(id, status) {
    // updated_at é mantido pelo trigger trg_aihs_updated_at
    const { rows } = await getPool().query(
      `WITH a AS (UPDATE aihs SET status = $2 WHERE id = $1 RETURNING *)
       SELECT a.*, ${HIGH_COST} AS high_cost FROM a ${JOIN_HIGH_COST}`,
      [id, status],
    );
    return mapRow(rows[0]) || null;
  },

  async countByStatus() {
    const { rows } = await getPool().query(
      'SELECT status, count(*)::int AS count FROM aihs GROUP BY status',
    );
    return rows;
  },

  async distinctPatientIds({ origin, excludeStatuses }) {
    const { rows } = await getPool().query(
      'SELECT DISTINCT patient_id FROM aihs WHERE origin = $1 AND status <> ALL($2::text[])',
      [origin, excludeStatuses],
    );
    return rows.map((r) => r.patient_id);
  },

  async listDuplicateKeys({ origin, excludeStatuses }) {
    const { rows } = await getPool().query(
      `SELECT patient_id AS "patientId", procedure_code AS "procedureCode"
         FROM aihs
        WHERE origin = $1 AND status <> ALL($2::text[])
        GROUP BY patient_id, procedure_code
       HAVING count(*) > 1`,
      [origin, excludeStatuses],
    );
    return rows;
  },

  async findOpenByPatientAndProcedure(patientId, procedureCode, { origin, excludeStatuses }) {
    const { rows } = await getPool().query(
      `${SELECT_AIH}
        WHERE a.patient_id = $1 AND a.procedure_code = $2
          AND a.origin = $3 AND a.status <> ALL($4::text[])`,
      [patientId, procedureCode, origin, excludeStatuses],
    );
    return rows.map(mapRow);
  },
};
