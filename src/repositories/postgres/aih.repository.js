const { getPool, queryAsActor, withActorTransaction } = require('./pool');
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

const mapRevert = (r) => r && ({
  id: r.id,
  aihId: r.aih_id,
  from: r.from_status,
  to: r.to_status,
  reason: r.reason,
  canceledSurgeryId: r.canceled_surgery_id,
  revertedAt: iso(r.reverted_at),
  revertedBy: r.reverted_by_id || r.reverted_by_name
    ? { id: r.reverted_by_id, name: r.reverted_by_name ?? r.reverted_by_id }
    : null,
});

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
    if (filters.requestedFrom) add('a.requested_at >= ?', filters.requestedFrom);
    if (filters.requestedTo) add('a.requested_at <= ?', filters.requestedTo);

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
      if (digits) {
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

  async create(aih, actor) {
    const { rows } = await queryAsActor(actor,
      `WITH p AS (
         INSERT INTO procedures_hight_cost (procedure_code, procedure)
         VALUES ($4, $3)
         ON CONFLICT (procedure_code) DO NOTHING
       ), a AS (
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

  async updateStatus(id, status, actor) {
    const { rows } = await queryAsActor(actor,
      `WITH a AS (UPDATE aihs SET status = $2 WHERE id = $1 RETURNING *)
       SELECT a.*, ${HIGH_COST} AS high_cost FROM a ${JOIN_HIGH_COST}`,
      [id, status],
    );
    return mapRow(rows[0]) || null;
  },

  /**
   * Baixa direta pelo auditor: numa mesma transação atualiza a AIH para "Cirurgia executada" e registra a
   * cirurgia como "Realizada" em `surgeries`.
   */
  async completeByAudit(id, status, { scheduledDate, surgicalNotice }, actor) {
    return withActorTransaction(actor, async (client) => {
      const { rows } = await client.query(
        `WITH a AS (UPDATE aihs SET status = $2 WHERE id = $1 RETURNING *)
         SELECT a.*, ${HIGH_COST} AS high_cost FROM a ${JOIN_HIGH_COST}`,
        [id, status],
      );
      if (!rows[0]) return null;

      await client.query(
        `INSERT INTO surgeries
           (aih_id, surgical_notice, scheduled_date, scheduled_time, surgeon, status, notes, scheduled_by_id, scheduled_by_name, rescheduled_from_id)
         VALUES ($1, $2, $3, NULL, NULL, 'Realizada', NULL, NULL, NULL, NULL)`,
        [id, surgicalNotice ?? null, scheduledDate],
      );

      return mapRow(rows[0]);
    });
  },

  /**
   * Reversão atômica : trava a AIH, lê o `previous_status` da última mudança em `aih_status_history`,
   * cancela a cirurgia 'Realizada' caso esteja desfazendo uma baixa direta do auditor, volta a AIH para o status
   * anterior e grava o registro em `aih_status_reverts`.
   */
  async revertStatus(id, { reason, allowedFromStatuses }, actor) {
    return withActorTransaction(actor, async (client) => {
      const { rows: [cur] } = await client.query(
        'SELECT status, source_status FROM aihs WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!cur) return { blocked: { code: 'SEM_AIH' } };
      if (!allowedFromStatuses.includes(cur.status)) {
        return { blocked: { code: 'STATUS_NAO_REVERSIVEL', status: cur.status } };
      }
      if (cur.status === 'AIH cancelada' && String(cur.source_status ?? '').toUpperCase() === 'CANCELADO') {
        return { blocked: { code: 'CANCELADA_NO_MV' } };
      }

      const { rows: [lastHist] } = await client.query(
        `SELECT previous_status, status
           FROM aih_status_history
          WHERE aih_id = $1
          ORDER BY changed_at DESC, id DESC
          LIMIT 1
          FOR UPDATE`,
        [id],
      );
      const targetStatus = lastHist?.previous_status ?? null;
      if (!targetStatus) return { blocked: { code: 'SEM_STATUS_ANTERIOR' } };

      let canceledSurgeryId = null;
      if (cur.status === 'Cirurgia executada' && targetStatus === 'Novo sem tratativa') {
        const { rows: [realizada] } = await client.query(
          `SELECT id FROM surgeries
            WHERE aih_id = $1 AND status = 'Realizada'
            ORDER BY id DESC
            LIMIT 1
            FOR UPDATE`,
          [id],
        );
        if (realizada) {
          const noteTag = `[Reversão auditoria] ${reason}`;
          await client.query(
            `UPDATE surgeries
                SET status = 'Cancelada',
                    notes = left(CASE WHEN notes IS NULL OR notes = '' THEN $2 ELSE notes || E'\n' || $2 END, 2000)
              WHERE id = $1`,
            [realizada.id, noteTag],
          );
          canceledSurgeryId = realizada.id;
        }
      }

      const { rows: updatedRows } = await client.query(
        `WITH a AS (UPDATE aihs SET status = $2 WHERE id = $1 RETURNING *)
         SELECT a.*, ${HIGH_COST} AS high_cost FROM a ${JOIN_HIGH_COST}`,
        [id, targetStatus],
      );

      const { rows: [revRow] } = await client.query(
        `INSERT INTO aih_status_reverts
           (aih_id, from_status, to_status, reason, canceled_surgery_id, reverted_by_id, reverted_by_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, aih_id, from_status, to_status, reason, canceled_surgery_id, reverted_by_id, reverted_by_name, reverted_at`,
        [id, cur.status, targetStatus, reason, canceledSurgeryId, String(actor.id), actor.name ?? null],
      );

      return {
        aih: mapRow(updatedRows[0]),
        transition: { aihId: id, from: cur.status, to: targetStatus },
        revert: mapRevert(revRow),
      };
    });
  },

  async findReverts(aihId) {
    const { rows } = await getPool().query(
      `SELECT id, aih_id, from_status, to_status, reason, canceled_surgery_id, reverted_by_id, reverted_by_name, reverted_at
         FROM aih_status_reverts
        WHERE aih_id = $1
        ORDER BY reverted_at DESC, id DESC`,
      [aihId],
    );
    return rows.map(mapRevert);
  },

  async findStatusHistory(aihId) {
    const { rows } = await getPool().query(
      `SELECT id, aih_id, previous_status, status, changed_at, changed_by_id, changed_by_name
       FROM aih_status_history WHERE aih_id = $1 ORDER BY changed_at, id`,
      [aihId],
    );
    return rows.map((r) => ({
      id: Number(r.id),
      aihId: r.aih_id,
      previousStatus: r.previous_status,
      status: r.status,
      changedAt: iso(r.changed_at),
      changedBy: r.changed_by_id || r.changed_by_name ? { id: r.changed_by_id, name: r.changed_by_name } : null,
    }));
  },

  async countByStatus() {
    const { rows } = await getPool().query(
      'SELECT status, count(*)::int AS count FROM aihs GROUP BY status',
    );
    return rows;
  },

  async listOpenIds({ origin, excludeStatuses }) {
    const { rows } = await getPool().query(
      'SELECT id FROM aihs WHERE origin = $1 AND status <> ALL($2::text[])',
      [origin, excludeStatuses],
    );
    return rows.map((r) => r.id);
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