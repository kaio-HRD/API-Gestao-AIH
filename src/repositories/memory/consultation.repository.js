const store = require('./store');
const { STATUS_HISTORY_REMOVED } = require('../../constants');

/** Equivale ao trigger trg_consultations_status_history do Postgres: criação, mudança de status e remoção ('Removido'). */
function logStatus(consultation, previousStatus, status, actor) {
  store.consultationStatusHistory.push({
    id: store.nextId('consultationStatusHistory'),
    consultationId: consultation.id,
    aihId: consultation.aihId,
    previousStatus,
    status,
    changedAt: new Date().toISOString(),
    changedBy: actor ? { id: String(actor.id), name: actor.name } : null,
  });
}

/** @type {import('../contracts').ConsultationRepository} */
module.exports = {
  async findById(id) {
    const found = store.consultations.find((c) => c.id === id);
    return found ? store.clone(found) : null;
  },

  async findByAih(aihId) {
    // TODO(postgres): SELECT * FROM consultations WHERE aih_id = $1 ORDER BY id
    return store.consultations.filter((c) => c.aihId === aihId).map((c) => store.clone(c));
  },

  async findByAihIds(aihIds) {
    // TODO(postgres): SELECT * FROM consultations WHERE aih_id = ANY($1) ORDER BY id
    return store.consultations.filter((c) => aihIds.includes(c.aihId)).map((c) => store.clone(c));
  },

  async count(aihId, statuses) {
    // TODO(postgres): SELECT count(*)::int FROM consultations WHERE aih_id = $1 [AND status = ANY($2)]
    return store.consultations.filter((c) => c.aihId === aihId && (!statuses || statuses.includes(c.status))).length;
  },

  async countBySpecialty({ status, aihIds }) {
    // TODO(postgres): SELECT specialty, count(*)::int FROM consultations WHERE status = $1 AND aih_id = ANY($2) GROUP BY specialty
    const map = new Map();
    for (const c of store.consultations) {
      if (c.status !== status || !aihIds.includes(c.aihId)) continue;
      map.set(c.specialty, (map.get(c.specialty) || 0) + 1);
    }
    return [...map].map(([specialty, count]) => ({ specialty, count }));
  },

  async create(data, actor) {
    // TODO(postgres): INSERT INTO consultations (...) VALUES (...) RETURNING *
    const record = { id: store.nextId('consultations'), ...store.clone(data) };
    store.consultations.push(record);
    logStatus(record, null, record.status, actor); // como o trigger do Postgres
    return store.clone(record);
  },

  async update(id, patch, actor) {
    // TODO(postgres): UPDATE consultations SET <campos do patch> WHERE id = $1 RETURNING *
    const found = store.consultations.find((c) => c.id === id);
    if (!found) return null;
    const previous = found.status;
    Object.assign(found, store.clone(patch));
    if (found.status !== previous) logStatus(found, previous, found.status, actor); // só mudança de status gera linha
    return store.clone(found);
  },

  async remove(id, actor) {
    // TODO(postgres): DELETE FROM consultations WHERE id = $1
    const idx = store.consultations.findIndex((c) => c.id === id);
    if (idx === -1) return false;
    const [removed] = store.consultations.splice(idx, 1);
    logStatus(removed, removed.status, STATUS_HISTORY_REMOVED, actor); // o histórico fica
    return true;
  },

  async findStatusHistory(consultationId) {
    // TODO(postgres): SELECT ... FROM consultation_status_history WHERE consultation_id = $1 ORDER BY changed_at, id
    return store.consultationStatusHistory
      .filter((h) => h.consultationId === consultationId)
      .sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt) || a.id - b.id)
      .map((h) => store.clone(h));
  },
};
