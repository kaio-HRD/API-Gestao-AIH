// Cria o primeiro usuário do perfil TI (a migration 005 não grava usuário nem senha).
// Uso:
//   npm run user:create-ti -- --username admin --name "Administrador TI"
//   NIR_ADMIN_PASSWORD='SenhaForte123' npm run user:create-ti -- --username admin --name "Administrador TI"
// Sem NIR_ADMIN_PASSWORD, gera uma senha provisória aleatória e a mostra uma única vez.
// O usuário nasce com must_change_password = true: precisa trocar a senha no primeiro login.
// Precisa de REPOSITORY=postgres e DATABASE_URL (lidos do .env).
const crypto = require('crypto');
const env = require('../src/config/env');

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  if (env.REPOSITORY !== 'postgres') {
    throw new Error('Este script grava no banco: defina REPOSITORY=postgres (e DATABASE_URL) no .env');
  }
  const { userRepository, roleRepository } = require('../src/repositories');
  const { hashPassword } = require('../src/services/auth.service');
  const { ROLE } = require('../src/constants/permissions');

  const username = (arg('username') || '').trim();
  const name = (arg('name') || '').trim();
  if (username.length < 3 || !/^[A-Za-z0-9._@-]+$/.test(username)) throw new Error('Informe --username (3+ caracteres: letras, números, . _ - @)');
  if (!name) throw new Error('Informe --name "Nome completo"');

  let password = process.env.NIR_ADMIN_PASSWORD || '';
  const generated = !password;
  if (generated) password = crypto.randomBytes(12).toString('base64url');
  if (password.length < 8 || Buffer.byteLength(password) > 72) throw new Error('A senha deve ter de 8 a 72 caracteres');

  const roles = await roleRepository.findAll();
  const ti = roles.find((r) => r.code === ROLE.TI);
  if (!ti) throw new Error('Perfil TI não encontrado: rode a migration 005 antes');

  try {
    const user = await userRepository.create({ name, username, passwordHash: await hashPassword(password), roleId: ti.id });
    console.log(`Usuário TI criado: id ${user.id}, login "${user.username}".`);
    if (generated) console.log(`Senha provisória (anote agora, não será mostrada de novo): ${password}`);
    console.log('No primeiro login será exigida a troca da senha.');
  } catch (err) {
    if (err.code === '23505') throw new Error(`Já existe um usuário com o login "${username}"`);
    throw err;
  }
}

main().then(() => process.exit(0), (err) => { console.error(`Erro: ${err.message}`); process.exit(1); });
