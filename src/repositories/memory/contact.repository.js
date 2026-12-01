const store = require('./store');

/** @type {import('../contracts').ContactRepository} */
module.exports = {
  async findByPatient(patientId) {
    // TODO(postgres): SELECT * FROM contact_attempts WHERE patient_id = $1 ORDER BY created_at DESC
    return store.contacts
      .filter((c) => c.patientId === patientId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((c) => store.clone(c));
  },

  async countByReason(patientId) {
    // TODO(postgres): SELECT reason, count(*)::int FROM contact_attempts WHERE patient_id = $1 GROUP BY reason
    const map = new Map();
    for (const c of store.contacts.filter((x) => x.patientId === patientId)) {
      map.set(c.reason, (map.get(c.reason) || 0) + 1);
    }
    return [...map].map(([reason, count]) => ({ reason, count }));
  },

  async create(data) {
    // TODO(postgres): INSERT INTO contact_attempts (...) VALUES (...) RETURNING *  (created_at = now())
    const record = { id: store.nextId('contacts'), ...store.clone(data) };
    store.contacts.push(record);
    return store.clone(record);
  },
};
