const store = require('./store');

/** @type {import('../contracts').ExamRepository} */
module.exports = {
  async findById(id) {
    const found = store.exams.find((e) => e.id === id);
    return found ? store.clone(found) : null;
  },

  async findByAih(aihId, { category, status } = {}) {
    // TODO(postgres): SELECT * FROM exams WHERE aih_id = $1 [AND category = $2] [AND status = $3] ORDER BY id
    return store.exams
      .filter((e) => e.aihId === aihId && (!category || e.category === category) && (!status || e.status === status))
      .map((e) => store.clone(e));
  },

  async findByAihIds(aihIds) {
    // TODO(postgres): SELECT * FROM exams WHERE aih_id = ANY($1) ORDER BY id
    return store.exams.filter((e) => aihIds.includes(e.aihId)).map((e) => store.clone(e));
  },

  async count(aihId, statuses) {
    // TODO(postgres): SELECT count(*)::int FROM exams WHERE aih_id = $1 [AND status = ANY($2)]
    return store.exams.filter((e) => e.aihId === aihId && (!statuses || statuses.includes(e.status))).length;
  },

  async countByCategory({ status, aihIds }) {
    // TODO(postgres): SELECT category, count(*)::int FROM exams WHERE status = $1 AND aih_id = ANY($2) GROUP BY category
    const map = new Map();
    for (const e of store.exams) {
      if (e.status !== status || !aihIds.includes(e.aihId)) continue;
      map.set(e.category, (map.get(e.category) || 0) + 1);
    }
    return [...map].map(([category, count]) => ({ category, count }));
  },

  async create(data) {
    // TODO(postgres): INSERT INTO exams (...) VALUES (...) RETURNING *
    const record = { id: store.nextId('exams'), ...store.clone(data) };
    store.exams.push(record);
    return store.clone(record);
  },

  async update(id, patch) {
    // TODO(postgres): UPDATE exams SET <campos do patch> WHERE id = $1 RETURNING *
    const found = store.exams.find((e) => e.id === id);
    if (!found) return null;
    Object.assign(found, store.clone(patch));
    return store.clone(found);
  },

  async remove(id) {
    // TODO(postgres): DELETE FROM exams WHERE id = $1
    const idx = store.exams.findIndex((e) => e.id === id);
    if (idx === -1) return false;
    store.exams.splice(idx, 1);
    return true;
  },
};
