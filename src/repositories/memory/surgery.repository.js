const store = require('./store');
const { SURGERY_STATUS } = require('../../constants');

/** Equivale ao trigger trg_surgeries_status_history do Postgres: criação e mudança de status. */
function logStatus(surgery, previousStatus, status, actor) {
  store.surgeryStatusHistory.push({
    id: store.nextId('surgeryStatusHistory'),
    surgeryId: surgery.id,
    aihId: surgery.aihId,
    previousStatus,
    status,
    changedAt: new Date().toISOString(),
    changedBy: actor ? { id: String(actor.id), name: actor.name } : null,
  });
}

/** @type {import('../contracts').SurgeryRepository} */
module.exports = {
  async findById(id) {
    const found = store.surgeries.find((s) => s.id === id);
    return found ? store.clone(found) : null;
  },

  async findByAih(aihId) {
    // TODO(postgres): SELECT * FROM surgeries WHERE aih_id = $1 ORDER BY id
    return store.surgeries.filter((s) => s.aihId === aihId).map((s) => store.clone(s));
  },

  async create(data, actor) {
    // TODO(postgres): INSERT INTO surgeries (...) VALUES (...) RETURNING *
    const record = { id: store.nextId('surgeries'), ...store.clone(data) };
    store.surgeries.push(record);
    logStatus(record, null, record.status, actor); // como o trigger do Postgres
    return store.clone(record);
  },

  async update(id, patch, actor) {
    // TODO(postgres): UPDATE surgeries SET <campos do patch> WHERE id = $1 RETURNING *
    const found = store.surgeries.find((s) => s.id === id);
    if (!found) return null;
    const previousStatus = found.status;
    Object.assign(found, store.clone(patch));
    if (found.status !== previousStatus) logStatus(found, previousStatus, found.status, actor); // só mudança de status gera linha
    return store.clone(found);
  },

  async reschedule(id, data, actor) {
    // TODO(postgres): transação: UPDATE ... SET status = 'Remarcada' WHERE id = $1 AND status = 'Agendada'; INSERT da nova
    const previous = store.surgeries.find((s) => s.id === id);
    if (!previous || previous.status !== SURGERY_STATUS.AGENDADA) return null;
    previous.status = SURGERY_STATUS.REMARCADA;
    logStatus(previous, SURGERY_STATUS.AGENDADA, SURGERY_STATUS.REMARCADA, actor);
    const created = {
      id: store.nextId('surgeries'),
      aihId: previous.aihId,
      ...store.clone(data),
      status: SURGERY_STATUS.AGENDADA,
      rescheduledFromId: previous.id,
    };
    store.surgeries.push(created);
    logStatus(created, null, created.status, actor);
    return { previous: store.clone(previous), created: store.clone(created) };
  },

  async findStatusHistory(surgeryId) {
    // TODO(postgres): SELECT ... FROM surgery_status_history WHERE surgery_id = $1 ORDER BY changed_at, id
    return store.surgeryStatusHistory
      .filter((h) => h.surgeryId === surgeryId)
      .sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt) || a.id - b.id)
      .map((h) => store.clone(h));
  },
};
