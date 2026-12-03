const store = require('./authStore');

const roleOf = (u) => store.roles.find((r) => r.id === u.roleId);

const pub = (u) => {
  const r = roleOf(u);
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    role: { id: r.id, code: r.code, name: r.name, level: r.level },
    active: u.active,
    mustChangePassword: u.mustChangePassword,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
  };
};

const withAuth = (u) => ({ ...pub(u), passwordHash: u.passwordHash, permissions: [...roleOf(u).permissions] });
const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** @type {import('../contracts').UserRepository} */
module.exports = {
  async findById(id) {
    const u = store.users.find((x) => x.id === id);
    return u ? pub(u) : null;
  },

  async findAuthById(id) {
    const u = store.users.find((x) => x.id === id);
    return u ? withAuth(u) : null;
  },

  async findAuthByUsername(username) {
    const u = store.users.find((x) => x.username.toLowerCase() === String(username).toLowerCase());
    return u ? withAuth(u) : null;
  },

  async findAll({ search, roleId, active, maxLevel } = {}) {
    return store.users
      .filter((u) => (maxLevel === undefined || roleOf(u).level <= maxLevel)
        && (roleId === undefined || u.roleId === roleId)
        && (active === undefined || u.active === active)
        && (!search || norm(`${u.name} ${u.username}`).includes(norm(search))))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .map(pub);
  },

  async create({ name, username, passwordHash, roleId, createdBy }) {
    if (store.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      throw Object.assign(new Error('duplicate username'), { code: '23505' });
    }
    const u = {
      id: store.nextUserId(), name, username, passwordHash, roleId, active: true, mustChangePassword: true,
      lastLoginAt: null, createdBy: createdBy ?? null, createdAt: new Date().toISOString(),
    };
    store.users.push(u);
    return pub(u);
  },

  // lastActiveRole: código de perfil que não pode ficar sem nenhum usuário ativo (ex.: 'TI').
  async update(id, patch, { lastActiveRole } = {}) {
    const u = store.users.find((x) => x.id === id);
    if (!u) return { user: null, blocked: false };
    const next = {
      name: patch.name ?? u.name,
      roleId: patch.roleId ?? u.roleId,
      active: patch.active ?? u.active,
    };
    if (lastActiveRole) {
      const was = roleOf(u).code === lastActiveRole && u.active;
      const will = store.roles.find((r) => r.id === next.roleId).code === lastActiveRole && next.active;
      const others = store.users.filter((x) => x.id !== id && x.active && roleOf(x).code === lastActiveRole).length;
      if (was && !will && others === 0) return { user: null, blocked: true };
    }
    Object.assign(u, next);
    return { user: pub(u), blocked: false };
  },

  async setPassword(id, passwordHash, mustChangePassword) {
    const u = store.users.find((x) => x.id === id);
    if (!u) return false;
    u.passwordHash = passwordHash;
    u.mustChangePassword = mustChangePassword;
    return true;
  },

  async touchLogin(id) {
    const u = store.users.find((x) => x.id === id);
    if (u) u.lastLoginAt = new Date().toISOString();
  },
};
