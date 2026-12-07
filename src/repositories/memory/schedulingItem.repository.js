const store = require('./store');
const { normalize } = require('../../utils/text');

/** @type {import('../contracts').SchedulingItemRepository} */
module.exports = {
  async findAll({ type, active, search } = {}) {
    // Postgres: SELECT code, name, type, active FROM scheduling_items WHERE ... ORDER BY name, code
    const term = search ? normalize(search) : '';
    const list = store.schedulingItems
      .filter((i) => (!type || i.type === type)
        && (active === undefined || i.active === active)
        && (!term || normalize(i.name).includes(term) || String(i.code) === term))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.code - b.code);
    return store.clone(list);
  },

  async syncAll(items) {
    // Postgres: INSERT ... ON CONFLICT (code) DO UPDATE + UPDATE ... SET active = false (numa transação)
    let inserted = 0;
    let updated = 0;
    let deactivated = 0;
    const received = new Set(items.map((i) => i.code));

    for (const item of items) {
      const found = store.schedulingItems.find((x) => x.code === item.code);
      if (found) {
        Object.assign(found, { name: item.name, type: item.type, active: item.active });
        updated += 1;
      } else {
        store.schedulingItems.push({ code: item.code, name: item.name, type: item.type, active: item.active });
        inserted += 1;
      }
    }
    for (const row of store.schedulingItems) {
      if (row.active && !received.has(row.code)) { row.active = false; deactivated += 1; }
    }
    return { inserted, updated, deactivated };
  },
};
