const store = require('./store');

// Registros antigos (sem responsável) saem com operator: null.
const out = (c) => ({ ...store.clone(c), operator: c.operator ?? null });

/** @type {import('../contracts').ContactRepository} */
module.exports = {
  async findById(id) {
    const found = store.contacts.find((c) => c.id === id);
    return found ? out(found) : null;
  },

  async findByAih(aihId) {
    // TODO(postgres): SELECT * FROM contact_attempts WHERE aih_id = $1 ORDER BY created_at DESC
    return store.contacts
      .filter((c) => c.aihId === aihId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(out);
  },

  async countByReason(aihId) {
    // TODO(postgres): SELECT reason, count(*)::int FROM contact_attempts WHERE aih_id = $1 GROUP BY reason
    const map = new Map();
    for (const c of store.contacts.filter((x) => x.aihId === aihId)) {
      map.set(c.reason, (map.get(c.reason) || 0) + 1);
    }
    return [...map].map(([reason, count]) => ({ reason, count }));
  },

  async createWithinLimit(data, { limit }) {
    // Sem await entre a contagem e o push, então é atômico (Node é single-thread).
    // No Postgres: transação + pg_advisory_xact_lock por AIH (ver postgres/contact.repository.js).
    const used = store.contacts.filter((c) => c.aihId === data.aihId && c.reason === data.reason).length;
    if (limit !== null && used >= limit) return { created: null, used };
    const record = { id: store.nextId('contacts'), ...store.clone(data) };
    store.contacts.push(record);
    return { created: out(record), used };
  },

  async update(id, patch) {
    // TODO(postgres): UPDATE contact_attempts SET outcome/notes WHERE id = $1 RETURNING *
    const found = store.contacts.find((c) => c.id === id);
    if (!found) return null;
    for (const key of ['outcome', 'notes']) if (patch[key] !== undefined) found[key] = patch[key];
    return out(found);
  },

  async remove(id) {
    // TODO(postgres): DELETE FROM contact_attempts WHERE id = $1
    const idx = store.contacts.findIndex((c) => c.id === id);
    if (idx === -1) return false;
    store.contacts.splice(idx, 1);
    return true;
  },
};
