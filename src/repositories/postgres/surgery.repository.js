const { getPool, queryAsActor } = require('./pool');
const { iso } = require('./helpers');

const COLS = `id, aih_id, surgical_notice, to_char(scheduled_date, 'YYYY-MM-DD') AS scheduled_date,
  to_char(scheduled_time, 'HH24:MI') AS scheduled_time, surgeon, status, notes,
  scheduled_by_id, scheduled_by_name, rescheduled_from_id`;

const mapRow = (r) => r && ({
  id: r.id,
  aihId: r.aih_id,
  surgicalNotice: r.surgical_notice,
  scheduledDate: r.scheduled_date,
  scheduledTime: r.scheduled_time,
  surgeon: r.surgeon,
  status: r.status,
  notes: r.notes,
  scheduledBy: r.scheduled_by_id || r.scheduled_by_name ? { id: r.scheduled_by_id, name: r.scheduled_by_name } : null,
  rescheduledFromId: r.rescheduled_from_id,
});

const UPDATABLE = {
  surgicalNotice: 'surgical_notice',
  scheduledDate: 'scheduled_date',
  scheduledTime: 'scheduled_time',
  surgeon: 'surgeon',
  status: 'status',
  notes: 'notes',
};

const INSERT_SQL = `INSERT INTO surgeries
  (aih_id, surgical_notice, scheduled_date, scheduled_time, surgeon, status, notes, scheduled_by_id, scheduled_by_name, rescheduled_from_id)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
  RETURNING ${COLS}`;

const insertParams = (d) => [
  d.aihId, d.surgicalNotice ?? null, d.scheduledDate ?? null, d.scheduledTime ?? null, d.surgeon ?? null,
  d.status, d.notes ?? null, d.scheduledBy ? d.scheduledBy.id : null, d.scheduledBy ? d.scheduledBy.name : null,
  d.rescheduledFromId ?? null,
];

/** @type {import('../contracts').SurgeryRepository} */
module.exports = {
  async findById(id) {
    const { rows } = await getPool().query(`SELECT ${COLS} FROM surgeries WHERE id = $1`, [id]);
    return mapRow(rows[0]) || null;
  },

  async findByAih(aihId) {
    const { rows } = await getPool().query(`SELECT ${COLS} FROM surgeries WHERE aih_id = $1 ORDER BY id`, [aihId]);
    return rows.map(mapRow);
  },

  // Se a AIH já tem cirurgia ativa, o índice uq_surgeries_active_per_aih lança 23505 (o service converte em 409).
  // `actor` = usuário logado: o trigger trg_surgeries_status_history grava o responsável no histórico de status.
  async create(data, actor) {
    const { rows } = await queryAsActor(actor, INSERT_SQL, insertParams(data));
    return mapRow(rows[0]);
  },

  async update(id, patch, actor) {
    const sets = [];
    const params = [id];
    for (const [key, column] of Object.entries(UPDATABLE)) {
      if (patch[key] === undefined) continue;
      params.push(patch[key]);
      sets.push(`${column} = $${params.length}`);
    }
    if (patch.scheduledBy !== undefined) {
      params.push(patch.scheduledBy ? patch.scheduledBy.id : null);
      sets.push(`scheduled_by_id = $${params.length}`);
      params.push(patch.scheduledBy ? patch.scheduledBy.name : null);
      sets.push(`scheduled_by_name = $${params.length}`);
    }
    if (!sets.length) return this.findById(id);
    const { rows } = await queryAsActor(actor, `UPDATE surgeries SET ${sets.join(', ')} WHERE id = $1 RETURNING ${COLS}`, params);
    return mapRow(rows[0]) || null;
  },

  // Transação: a atual (só se ainda estiver Agendada) vira Remarcada ANTES do insert da nova, por causa do índice de
  // "uma ativa por AIH". Se a atual não está mais Agendada, não grava nada e devolve null.
  async reschedule(id, data, actor) {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      if (actor) { // vale só nesta transação: o trigger grava quem remarcou nas duas linhas do histórico
        await client.query(
          "SELECT set_config('app.user_id', $1, true), set_config('app.user_name', $2, true)",
          [String(actor.id ?? ''), String(actor.name ?? '')],
        );
      }
      const prev = await client.query(
        `UPDATE surgeries SET status = 'Remarcada' WHERE id = $1 AND status = 'Agendada' RETURNING ${COLS}`,
        [id],
      );
      if (!prev.rowCount) {
        await client.query('ROLLBACK');
        return null;
      }
      const previous = mapRow(prev.rows[0]);
      const ins = await client.query(INSERT_SQL, insertParams({
        ...data, aihId: previous.aihId, status: 'Agendada', rescheduledFromId: previous.id,
      }));
      await client.query('COMMIT');
      return { previous, created: mapRow(ins.rows[0]) };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  },

  /** Histórico de status da cirurgia, do mais antigo para o mais novo. */
  async findStatusHistory(surgeryId) {
    const { rows } = await getPool().query(
      `SELECT id, surgery_id, aih_id, previous_status, status, changed_at, changed_by_id, changed_by_name
         FROM surgery_status_history WHERE surgery_id = $1 ORDER BY changed_at, id`,
      [surgeryId],
    );
    return rows.map((r) => ({
      id: Number(r.id), // bigserial volta como string
      surgeryId: r.surgery_id,
      aihId: r.aih_id,
      previousStatus: r.previous_status,
      status: r.status,
      changedAt: iso(r.changed_at),
      changedBy: r.changed_by_id || r.changed_by_name ? { id: r.changed_by_id, name: r.changed_by_name } : null,
    }));
  },
};
