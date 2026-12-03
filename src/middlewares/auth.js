const authService = require('../services/auth.service');
const asyncHandler = require('../utils/asyncHandler');
const { UnauthorizedError, ForbiddenError } = require('../utils/AppError');

/**
 * Exige `Authorization: Bearer <token>` (obtido em POST /auth/login) e preenche `req.user`:
 * { id, name, username, role: {id, code, name, level}, permissions: string[], mustChangePassword }.
 * O usuário é lido do banco a cada requisição: inativar ou mudar permissões vale na hora.
 */
const authenticate = asyncHandler(async (req, _res, next) => {
  const match = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') || '');
  if (!match) throw new UnauthorizedError('TOKEN_AUSENTE', 'Informe o token no cabeçalho Authorization: Bearer <token>');
  req.user = await authService.authenticate(match[1]);
  next();
});

/** Usuário com senha provisória só pode trocar a senha (POST /auth/change-password) e ver /auth/me. */
function requirePasswordChanged(req, _res, next) {
  if (req.user.mustChangePassword) {
    return next(new ForbiddenError('SENHA_TROCA_OBRIGATORIA', 'Troque a senha provisória para continuar (POST /auth/change-password)'));
  }
  return next();
}

/** Permite se o usuário tiver QUALQUER uma das permissões informadas. */
function requirePermission(...codes) {
  return (req, _res, next) => {
    if (codes.some((c) => req.user.permissions.includes(c))) return next();
    return next(new ForbiddenError('SEM_PERMISSAO', 'Seu perfil não tem permissão para esta ação', { required: codes }));
  };
}

module.exports = { authenticate, requirePasswordChanged, requirePermission };
