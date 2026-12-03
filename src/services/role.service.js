const { roleRepository } = require('../repositories');
const { ROLE } = require('../constants/permissions');
const { NotFoundError, ConflictError, ForbiddenError, ValidationError } = require('../utils/AppError');

/** Perfis que o usuário enxerga/atribui: level <= ao dele. */
async function list(actor) {
  const roles = await roleRepository.findAll();
  const data = roles.filter((r) => r.level <= actor.role.level);
  return { data, meta: { total: data.length } };
}

async function listPermissions() {
  const data = await roleRepository.listPermissions();
  return { data, meta: { total: data.length } };
}

/** "Retirar permissões" = trocar a lista do perfil. Só roles.manage (TI) chega aqui (ver rota). */
async function setPermissions(roleId, codes, actor) {
  const role = await roleRepository.findById(roleId);
  if (!role) throw new NotFoundError('Perfil', roleId);
  if (role.level > actor.role.level) {
    throw new ForbiddenError('HIERARQUIA_INSUFICIENTE', 'Seu perfil não pode alterar as permissões deste perfil');
  }
  if (role.code === ROLE.TI) {
    throw new ConflictError('PERFIL_TI_IMUTAVEL', 'O perfil TI sempre tem todas as permissões (evita bloquear o sistema)');
  }

  const known = new Set((await roleRepository.listPermissions()).map((p) => p.code));
  const unknown = codes.filter((c) => !known.has(c));
  if (unknown.length) {
    throw new ValidationError('Dados de entrada inválidos', unknown.map((c) => ({
      in: 'body', path: 'permissions', message: `Permissão desconhecida: ${c}`,
    })));
  }
  return { data: await roleRepository.setPermissions(roleId, [...new Set(codes)]) };
}

module.exports = { list, listPermissions, setPermissions };
