const { contactRepository } = require('../repositories');
const { CONTACT_REASON_VALUES, CONTACT_ATTEMPT_LIMITS } = require('../constants');
const { NotFoundError, ConflictError, UnauthorizedError } = require('../utils/AppError');
const { getAihOrFail, assertAihWritable } = require('./guards');

function usage(reason, used) {
  const limit = CONTACT_ATTEMPT_LIMITS[reason] ?? null;
  return {
    reason,
    used,
    limit,
    remaining: limit === null ? null : Math.max(0, limit - used),
    reached: limit !== null && used >= limit,
  };
}

/** O limite de tentativas é por AIH e motivo (regra 4). */
async function usedByReason(aihId) {
  const rows = await contactRepository.countByReason(aihId);
  return (reason) => rows.find((r) => r.reason === reason)?.count ?? 0;
}

async function list(aihId) {
  await getAihOrFail(aihId);
  const items = await contactRepository.findByAih(aihId);
  return { data: items, meta: { total: items.length } };
}

async function limits(aihId) {
  await getAihOrFail(aihId);
  const used = await usedByReason(aihId);
  return { data: { aihId, limits: CONTACT_REASON_VALUES.map((reason) => usage(reason, used(reason))) } };
}

/** Carrega a tentativa e a sua AIH; barra escrita em AIH de urgência (regra 1). */
async function loadWritable(id) {
  const contact = await contactRepository.findById(id);
  if (!contact) throw new NotFoundError('Tentativa de contato', id);
  assertAihWritable(await getAihOrFail(contact.aihId)); // regra 1
  return contact;
}

async function getById(id) {
  const contact = await contactRepository.findById(id);
  if (!contact) throw new NotFoundError('Tentativa de contato', id);
  return { data: contact };
}

/**
 * `user` = quem está logado (req.user): vira o responsável pelo contato. Sem usuário, 401.
 */
async function create(aihId, body, user) {
  if (!user) {
    throw new UnauthorizedError('AUTENTICACAO_NECESSARIA', 'Identifique-se para registrar uma tentativa de contato');
  }
  assertAihWritable(await getAihOrFail(aihId)); // regra 1

  // Regra 4: o limite é por AIH e motivo. Ele é conferido e a tentativa gravada de forma atômica (o repositório
  // serializa por AIH). Ao atingir o limite, bloqueia (não cancela a AIH automaticamente).
  const limit = CONTACT_ATTEMPT_LIMITS[body.reason] ?? null;
  const { created, used } = await contactRepository.createWithinLimit({
    aihId,
    reason: body.reason,
    outcome: body.outcome,
    notes: body.notes,
    operator: { id: String(user.id), name: user.name ?? String(user.id) },
    createdAt: new Date().toISOString(),
  }, { limit });

  if (!created) {
    const current = usage(body.reason, used);
    throw new ConflictError(
      'LIMITE_TENTATIVAS',
      `Limite de ${current.limit} tentativas de contato para "${body.reason}" atingido nesta AIH. A AIH pode ser cancelada.`,
      { ...current, canCancelAih: true, aihId },
    );
  }
  return { data: created, meta: { attempts: usage(body.reason, used + 1) } };
}

/** Corrige resultado/observações. Motivo e AIH não mudam (senão burlaria o limite da regra 4). */
async function update(id, patch) {
  await loadWritable(id);
  const updated = await contactRepository.update(id, patch);
  const used = await usedByReason(updated.aihId);
  return { data: updated, meta: { attempts: usage(updated.reason, used(updated.reason)) } };
}

/** Remover libera uma tentativa do limite da AIH (regra 4). */
async function remove(id) {
  await loadWritable(id);
  await contactRepository.remove(id);
}

module.exports = { list, getById, limits, create, update, remove };
