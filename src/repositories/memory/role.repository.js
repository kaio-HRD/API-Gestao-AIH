const store = require('./authStore');

const out = (r) => ({
  id: r.id, code: r.code, name: r.name, description: r.description, level: r.level, isSystem: r.isSystem,
  permissions: [...r.permissions].sort(),
});

/** @type {import('../contracts').RoleRepository} */
module.exports = {
  async findAll() {
    return [...store.roles].sort((a, b) => b.level - a.level).map(out);
  },

  async findById(id) {
    const r = store.roles.find((x) => x.id === id);
    return r ? out(r) : null;
  },

  async listPermissions() {
    return store.permissions.map((p) => ({ ...p })).sort((a, b) => a.code.localeCompare(b.code));
  },

  async setPermissions(roleId, codes) {
    const r = store.roles.find((x) => x.id === roleId);
    if (!r) return null;
    r.permissions = [...new Set(codes)];
    return out(r);
  },
};
