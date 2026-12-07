// Usuários, perfis e permissões em memória (REPOSITORY=memory: desenvolvimento e smoke test).
// A matriz vem de src/constants/permissions.js (espelho da migration 005).
const bcrypt = require('bcryptjs');
const env = require('../../config/env');
const { ROLES, ROLE_PERMISSIONS, PERMISSION_DESCRIPTIONS } = require('../../constants/permissions');

const roles = ROLES.map((r, i) => ({ id: i + 1, ...r, permissions: [...ROLE_PERMISSIONS[r.code]] }));
const permissions = Object.entries(PERMISSION_DESCRIPTIONS).map(([code, description], i) => ({ id: i + 1, code, description }));

// Usuários de exemplo SÓ para desenvolvimento/teste (senha comum). Em produção a memória não cria nenhum.
const DEV_PASSWORD = 'Senha@123';
const users = [];
if (env.NODE_ENV !== 'production') {
  const hash = bcrypt.hashSync(DEV_PASSWORD, env.BCRYPT_COST);
  const seed = [
    ['ti', 'Teste TI', 'TI'],
    ['total', 'Teste Acesso total', 'ACESSO_TOTAL'],
    ['pitstop', 'Teste PIT STOP', 'PITSTOP'],
    ['callcenter', 'Teste Call center', 'CALLCENTER'],
    ['nir', 'Teste NIR', 'NIR'],
    ['auditor', 'Teste Auditor', 'AUDITOR'],
    ['auditormaster', 'Teste Auditor Master', 'AUDITOR_MASTER'],
  ];
  seed.forEach(([username, name, roleCode], i) => {
    users.push({
      id: i + 1, name, username, passwordHash: hash, roleId: roles.find((r) => r.code === roleCode).id,
      active: true, mustChangePassword: false, lastLoginAt: null, createdBy: null, createdAt: new Date().toISOString(),
    });
  });
}

let lastUserId = users.length;

module.exports = {
  roles, permissions, users, DEV_PASSWORD, nextUserId: () => (lastUserId += 1),
};
