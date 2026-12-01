const { getPool } = require('./pool'); // deve retornar um Pool do pg

const SORTABLE = {
  id: 'a.id',
  createdAt: 'a.created_at',
  requestedAt: 'a.requested_at',
  status: 'a.status',
  origin: 'a.origin',
  specialty: 'a.specialty',
  procedure: 'a.procedure',
  patientName: 'p.name',
};

const mapRow = (r) => r && ({
  id: r.id,
  patientId: r.patient_id,
  patientName: r.patient_name, // só vem nas queries com JOIN
  procedure: r.procedure,
  procedureCode: r.procedure_code,
  specialty: r.specialty,
  doctor: r.doctor,
  requestedAt: r.requested_at,
  origin: r.origin,
  status: r.status,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** sort aceita { field, direction } ou string "campo" / "-campo". */
function buildOrderBy(sort) {
  let field;
  let desc = false;
  if (typeof sort === 'string') {
    desc = sort.startsWith('-');
    field = desc ? sort.slice(1) : sort;
  } else if (sort && sort.field) {
    field = sort.field;
    desc = String(sort.direction || '').toLowerCase() === 'desc';
  }
  const col = SORTABLE[field]; // whitelist: nunca interpolar o valor do cliente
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
      where.push(fragment.replace('?', `$${params.length}`));
    };

    if (filters.status) add('a.status = ?', filters.status);
    if (filters.origin) add('a.origin = ?', filters.origin);
    if (filters.specialty) add('a.specialty = ?', filters.specialty);
    if (filters.patientId) add('a.patient_id = ?', filters.patientId);
    if (filters.procedureCode) add('a.procedure_code = ?', filters.procedureCode);
    if (filters.createdFrom) add('a.created_at >= ?', filters.createdFrom);
    if (filters.createdTo) add('a.created_at <= ?', filters.createdTo);
    if (filters.search) {
      params.push(`%${filters.search}%`);
      const n = params.length;
      where.push(`(a.id ILIKE $${n} OR p.name ILIKE $${n} OR a.procedure ILIKE $${n})`);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const base = `FROM aihs a JOIN patients p ON p.id = a.patient_id ${whereSql}`;
    const limit = Number(pageSize);
    const offset = (Number(page) - 1) * limit;
    const pool = getPool();

    const [itemsRes, countRes] = await Promise.all([
      pool.query(
        `SELECT a.*, p.name AS patient_name ${base} ${buildOrderBy(sort)}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      ),
      pool.query(`SELECT count(*)::int AS total ${base}`, params),
    ]);

    return { items: itemsRes.rows.map(mapRow), total: countRes.rows[0].total };
  },

  async findById(id) {
    const { rows } = await getPool().query('SELECT * FROM aihs WHERE id = $1', [id]);
    return mapRow(rows[0]) || null;
  },

  async findByPatient(patientId) {
    const { rows } = await getPool().query(
      'SELECT * FROM aihs WHERE patient_id = $1 ORDER BY created_at DESC',
      [patientId],
    );
    return rows.map(mapRow);
  },

  async create(aih) {
    // created_at e updated_at ficam com DEFAULT now()
    const { rows } = await getPool().query(
      `INSERT INTO aihs (id, patient_id, procedure, procedure_code, specialty, doctor,
                         requested_at, origin, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [aih.id, aih.patientId, aih.procedure, aih.procedureCode, aih.specialty,
        aih.doctor, aih.requestedAt, aih.origin, aih.status],
    );
    return mapRow(rows[0]);
  },

  async updateStatus(id, status) {
    const { rows } = await getPool().query(
      'UPDATE aihs SET status = $2, updated_at = now() WHERE id = $1 RETURNING *',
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
      `SELECT * FROM aihs
        WHERE patient_id = $1 AND procedure_code = $2
          AND origin = $3 AND status <> ALL($4::text[])`,
      [patientId, procedureCode, origin, excludeStatuses],
    );
    return rows.map(mapRow);
  },
};