const store = require('./store');

/** @type {import('../contracts').ConsultationRepository} */
module.exports = {
  async findById(id) {
    const found = store.consultations.find((c) => c.id === id);
    return found ? store.clone(found) : null;
  },

  async findByPatient(patientId) {
    // TODO(postgres): SELECT * FROM consultations WHERE patient_id = $1 ORDER BY id
    return store.consultations.filter((c) => c.patientId === patientId).map((c) => store.clone(c));
  },

  async count(patientId, statuses) {
    // TODO(postgres): SELECT count(*)::int FROM consultations WHERE patient_id = $1 [AND status = ANY($2)]
    return store.consultations.filter((c) => c.patientId === patientId && (!statuses || statuses.includes(c.status))).length;
  },

  async create(data) {
    // TODO(postgres): INSERT INTO consultations (...) VALUES (...) RETURNING *
    const record = { id: store.nextId('consultations'), ...store.clone(data) };
    store.consultations.push(record);
    return store.clone(record);
  },

  async update(id, patch) {
    // TODO(postgres): UPDATE consultations SET <campos do patch> WHERE id = $1 RETURNING *
    const found = store.consultations.find((c) => c.id === id);
    if (!found) return null;
    Object.assign(found, store.clone(patch));
    return store.clone(found);
  },
};
