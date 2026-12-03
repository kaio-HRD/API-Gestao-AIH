const store = require('./store');

/** @type {import('../contracts').ChecklistRepository} */
module.exports = {
  async findByAih(aihId) {
    // TODO(postgres): SELECT * FROM checklist_aihs WHERE aih_id = $1
    const found = store.checklists.find((c) => c.aihId === aihId);
    return found ? store.clone(found) : null;
  },

  async upsert(aihId, data) {
    // TODO(postgres): INSERT ... ON CONFLICT (aih_id) DO UPDATE ... RETURNING *
    const now = new Date().toISOString();
    let record = store.checklists.find((c) => c.aihId === aihId);
    if (record) {
      Object.assign(record, store.clone(data), { updatedAt: now });
    } else {
      record = { id: store.nextId('checklists'), aihId, ...store.clone(data), createdAt: now, updatedAt: now };
      store.checklists.push(record);
    }
    return store.clone(record);
  },
};
