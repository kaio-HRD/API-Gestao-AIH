const { userRepository, roleRepository } = require('../repositories');
const { ROLE } = require('../constants/permissions');
const { NotFoundError, ConflictError, ForbiddenError, ValidationError } = require('../utils/AppError');
const { hashPassword } = require('./auth.service');

const roleNotFound = () => new ValidationError('Dados de entrada inválidos', [
  { in: 'body', path: 'roleId', message: 'Perfil não encontrado' },
]);

/** Hierarquia: só gerencia (ver, criar, editar, inativar, redefinir senha) quem tem level >= ao do usuário/perfil alvo. */
function assertCanManageLevel(actor, level) {
  if (level > actor.role.level) {
    throw new ForbiddenError('HIERARQUIA_INSUFICIENTE', 'Seu perfil não pode gerenciar usuários deste perfil');
  }
}

async function loadManageable(id, actor) {
  const target = await userRepository.findById(id);
  if (!target) throw new NotFoundError('Usuário', id);
  assertCanManageLevel(actor, target.role.level);
  return target;
}

async function loadAssignableRole(roleId, actor) {
  const role = await roleRepository.findById(roleId);
  if (!role) throw roleNotFound();
  assertCanManageLevel(actor, role.level);
  return role;
}

const lastTi = () => new ConflictError(
  'ULTIMO_TI_ATIVO',
  'Esta ação deixaria o sistema sem nenhum usuário TI ativo. Crie ou ative outro usuário TI antes.',
);

async function list(query, actor) {
  const items = await userRepository.findAll({ ...query, maxLevel: actor.role.level }); // quem tem level menor não enxerga os de level maior
  return { data: items, meta: { total: items.length } };
}

async function getById(id, actor) {
  return { data: await loadManageable(id, actor) };
}

async function create(body, actor) {
  await loadAssignableRole(body.roleId, actor);
  try {
    const user = await userRepository.create({
      name: body.name,
      username: body.username,
      passwordHash: await hashPassword(body.password),
      roleId: body.roleId,
      createdBy: actor.id,
    });
    return { data: user };
  } catch (err) {
    if (err.code === '23505') throw new ConflictError('USUARIO_JA_EXISTE', `Já existe um usuário com o login "${body.username}"`);
    throw err;
  }
}

async function update(id, patch, actor) {
  await loadManageable(id, actor);
  if (patch.roleId !== undefined) await loadAssignableRole(patch.roleId, actor);
  const { user, blocked } = await userRepository.update(id, patch, { lastActiveRole: ROLE.TI });
  if (blocked) throw lastTi();
  if (!user) throw new NotFoundError('Usuário', id);
  return { data: user };
}

/** Redefine a senha de outro usuário; ele precisa trocá-la no próximo login. */
async function resetPassword(id, { password }, actor) {
  await loadManageable(id, actor);
  await userRepository.setPassword(id, await hashPassword(password), true);
  return { data: await userRepository.findById(id) };
}

module.exports = { list, getById, create, update, resetPassword };
