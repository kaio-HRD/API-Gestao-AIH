const { checklistRepository } = require('../repositories');
const { NotFoundError } = require('../utils/AppError');
const { getAihOrFail, assertAihWritable } = require('./guards');
const aihService = require('./aih.service');

/** Itens do pit stop marcados como OK. */
const items = (c) => [c.requiredField, c.field22, c.opme, c.personalDocument];
const isAnyOk = (c) => items(c).some(Boolean);
const isAllOk = (c) => items(c).every(Boolean);

async function get(aihId) {
  await getAihOrFail(aihId);
  const checklist = await checklistRepository.findByAih(aihId);
  if (!checklist) throw new NotFoundError('Checklist da AIH', aihId);
  return { data: checklist };
}

/**
 * Cria ou substitui o checklist da AIH (um por AIH). AIH de urgência é somente leitura (regra 1).
 * Regra 8: ao marcar ao menos um item, a AIH "Novo sem tratativa" vai para "Em tratativa pelo PIT STOP"; com os
 * quatro itens marcados, vai para "Em tratativa pelo NIR" (exames e consultas vazios; o NIR lança em seguida).
 * O checklist nunca leva a AIH para "Pronto para envio". Desmarcar itens depois não devolve o status.
 */
async function put(aihId, body) {
  assertAihWritable(await getAihOrFail(aihId)); // regra 1
  const checklist = await checklistRepository.upsert(aihId, body);
  const transition = await aihService.advanceByChecklist(aihId, { anyOk: isAnyOk(checklist), allOk: isAllOk(checklist) }); // regra 8
  return { data: checklist, meta: { aihStatusAlterado: transition } };
}

module.exports = { get, put };
