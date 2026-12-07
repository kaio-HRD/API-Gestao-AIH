const { checklistRepository } = require('../repositories');
const { CHECKLIST_RETURN_ALLOWED_AIH_STATUSES, CHECKLIST_RETURN_TARGET_AIH_STATUS } = require('../constants');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/AppError');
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
  // pendingReturn: devolução aberta feita pelo NIR (mesmo formato de POST /checklist/return) ou null
  const pendingReturn = await checklistRepository.findOpenReturn(aihId);
  return { data: { ...checklist, pendingReturn } };
}

/**
 * Cria ou substitui o checklist da AIH (um por AIH). AIH de urgência é somente leitura (regra 1).
 * Regra 8: ao marcar ao menos um item, a AIH "Novo sem tratativa" vai para "Em tratativa pelo PIT STOP"; com os
 * quatro itens marcados, vai para "Em tratativa pelo NIR" (exames e consultas vazios; o NIR lança em seguida).
 * O checklist nunca leva a AIH para "Pronto para envio". Desmarcar itens depois não devolve o status.
 * Devolução do NIR: com os quatro itens true, o repositório encerra (resolved_at) a devolução aberta na mesma
 * operação do upsert; enquanto algum item estiver false, ela continua aberta. Quem devolve a AIH ao PIT STOP é o NIR
 * (returnToPitStop); aqui a AIH volta para o NIR pelo mesmo advanceByChecklist de sempre.
 * `user` = quem preencheu (req.user): vira o responsável pela mudança de status no histórico.
 */
async function put(aihId, body, user) {
  assertAihWritable(await getAihOrFail(aihId)); // regra 1
  const checklist = await checklistRepository.upsert(aihId, body);
  const transition = await aihService.advanceByChecklist(aihId, { anyOk: isAnyOk(checklist), allOk: isAllOk(checklist) }, user); // regra 8
  return { data: checklist, meta: { aihStatusAlterado: transition } };
}

/** Converte o motivo do bloqueio devolvido pelo repositório (utils/checklistReturn.evaluateReturn) no erro HTTP. */
function returnBlockedError(aihId, blocked) {
  switch (blocked.code) {
    case 'SEM_AIH':
      return new NotFoundError('AIH', aihId);
    case 'SEM_CHECKLIST':
      return new NotFoundError('Checklist da AIH', aihId);
    case 'DEVOLUCAO_ABERTA':
      return new ConflictError(
        'DEVOLUCAO_ABERTA_EXISTENTE',
        `A AIH ${aihId} já tem uma devolução do checklist em aberto; aguarde o PIT STOP reenviar os itens`,
        { aihId, returnId: blocked.returnId },
      );
    case 'STATUS':
      return new ConflictError(
        'AIH_STATUS_NAO_PERMITE_DEVOLUCAO',
        `A AIH está "${blocked.status}" e não permite devolver o checklist ao PIT STOP`,
        { status: blocked.status, allowed: [...CHECKLIST_RETURN_ALLOWED_AIH_STATUSES] },
      );
    case 'ITENS':
      return new ValidationError(
        'Só é possível devolver itens que o PIT STOP marcou como verificados',
        blocked.invalidItems.map((item) => ({
          in: 'body',
          path: 'items',
          item,
          message: `O item "${item}" não está marcado como verificado pelo PIT STOP`,
        })),
        'ITEM_NAO_MARCADO_PELO_PITSTOP',
      );
    default:
      throw new Error(`Motivo de bloqueio desconhecido: ${blocked.code}`);
  }
}

/**
 * NIR devolve ao PIT STOP os itens do checklist que foram marcados como verificados, mas estão incorretos.
 * Só AIH ambulatorial (urgência/internação: assertAihWritable) em status de CHECKLIST_RETURN_ALLOWED_AIH_STATUSES.
 * As demais regras (checklist existe, sem devolução aberta, status, itens true) são conferidas pelo repositório,
 * já com a AIH e o checklist travados, e atômicas com a gravação: devolução + itens, itens desmarcados (false),
 * AIH em "Em tratativa pelo PIT STOP" e responsável no histórico de status. O responsável vem só de `user` (req.user).
 */
async function returnToPitStop(aihId, body, user) {
  assertAihWritable(await getAihOrFail(aihId)); // regra 1 (404 se a AIH não existe)

  let result;
  try {
    result = await checklistRepository.createReturn(
      aihId,
      {
        reason: body.reason?.trim() || null,
        items: body.items.map((i) => ({ item: i.item, note: i.note?.trim() || null })),
      },
      user,
      { allowedStatuses: CHECKLIST_RETURN_ALLOWED_AIH_STATUSES, toStatus: CHECKLIST_RETURN_TARGET_AIH_STATUS },
    );
  } catch (err) {
    // rede de segurança: o índice único parcial (uma devolução aberta por AIH) barrou uma corrida que escapou das travas
    if (err.code === '23505') throw returnBlockedError(aihId, { code: 'DEVOLUCAO_ABERTA' });
    throw err;
  }
  if (!result.created) throw returnBlockedError(aihId, result.blocked);

  return { data: result.created, meta: { aihStatusAlterado: result.transition } };
}

/** Histórico de devoluções da AIH (todas as rodadas), da mais recente para a mais antiga. */
async function listReturns(aihId) {
  await getAihOrFail(aihId);
  const data = await checklistRepository.findReturns(aihId);
  return { data, meta: { total: data.length } };
}

module.exports = { get, put, returnToPitStop, listReturns };
