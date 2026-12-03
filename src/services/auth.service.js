const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { userRepository } = require('../repositories');
const { AppError, UnauthorizedError, ForbiddenError, ValidationError } = require('../utils/AppError');
const attempts = require('../utils/loginAttempts');

// Comparação com um hash falso quando o usuário não existe: o tempo de resposta não revela se o login existe.
const DUMMY_HASH = bcrypt.hashSync('senha-invalida-para-igualar-tempo', env.BCRYPT_COST);

const hashPassword = (password) => bcrypt.hash(password, env.BCRYPT_COST);

/** Impressão digital do hash: trocar a senha invalida os tokens antigos (o `pv` deixa de bater). */
const fingerprint = (hash) => crypto.createHash('sha256').update(hash).digest('hex').slice(0, 16);

function signToken(user) {
  return jwt.sign({ pv: fingerprint(user.passwordHash) }, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: String(user.id),
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

/** O que o cliente enxerga do usuário logado (nunca o hash). */
function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    role: u.role,
    permissions: u.permissions,
    mustChangePassword: u.mustChangePassword,
  };
}

async function login({ username, password }, ip) {
  const wait = attempts.blockedFor(username, ip);
  if (wait > 0) {
    throw new AppError(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas de login. Tente novamente mais tarde.', { retryAfterSeconds: wait });
  }

  const user = await userRepository.findAuthByUsername(username);
  const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !ok) {
    attempts.recordFailure(username, ip);
    throw new UnauthorizedError('CREDENCIAIS_INVALIDAS', 'Usuário ou senha inválidos');
  }
  if (!user.active) throw new ForbiddenError('USUARIO_INATIVO', 'Usuário inativo. Procure o administrador.');

  attempts.reset(username, ip);
  await userRepository.touchLogin(user.id);
  return { data: { token: signToken(user), expiresIn: env.JWT_EXPIRES_IN, user: publicUser(user) } };
}

/** Valida o token e carrega o usuário ATUAL do banco (assim inativar ou trocar o perfil vale na hora). */
async function authenticate(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    if (err.name === 'TokenExpiredError') throw new UnauthorizedError('TOKEN_EXPIRADO', 'Sessão expirada. Entre novamente.');
    throw new UnauthorizedError('TOKEN_INVALIDO', 'Token inválido');
  }
  const user = await userRepository.findAuthById(Number(payload.sub));
  if (!user || payload.pv !== fingerprint(user.passwordHash)) {
    throw new UnauthorizedError('TOKEN_INVALIDO', 'Sessão inválida. Entre novamente.');
  }
  if (!user.active) throw new UnauthorizedError('USUARIO_INATIVO', 'Usuário inativo. Procure o administrador.');
  return user;
}

function me(user) {
  return { data: publicUser(user) };
}

/** Troca a própria senha. Devolve um token novo (o antigo deixa de valer). */
async function changePassword(user, { currentPassword, newPassword }) {
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new ValidationError('Dados de entrada inválidos', [
      { in: 'body', path: 'currentPassword', message: 'Senha atual incorreta' },
    ], 'SENHA_ATUAL_INCORRETA');
  }
  if (currentPassword === newPassword) {
    throw new ValidationError('Dados de entrada inválidos', [
      { in: 'body', path: 'newPassword', message: 'A nova senha deve ser diferente da atual' },
    ], 'SENHA_IGUAL_A_ATUAL');
  }
  const passwordHash = await hashPassword(newPassword);
  await userRepository.setPassword(user.id, passwordHash, false);
  const token = signToken({ id: user.id, passwordHash });
  return { data: { token, expiresIn: env.JWT_EXPIRES_IN, user: publicUser({ ...user, mustChangePassword: false }) } };
}

module.exports = { login, authenticate, me, changePassword, hashPassword, publicUser };
