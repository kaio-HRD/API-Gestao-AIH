const { contactRepository, aihRepository } = require('../repositories');
const { CONTACT_REASON_VALUES, CONTACT_ATTEMPT_LIMITS } = require('../constants');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/AppError');
const { getPatientOrFail, assertPatientWritable, assertAihWritable } = require('./guards');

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

async function usedByReason(patientId) {
  const rows = await contactRepository.countByReason(patientId);
  return (reason) => rows.find((r) => r.reason === reason)?.count ?? 0;
}

async function list(patientId) {
  await getPatientOrFail(patientId);
  const items = await contactRepository.findByPatient(patientId);
  return { data: items, meta: { total: items.length } };
}

async function limits(patientId) {
  await getPatientOrFail(patientId);
  const used = await usedByReason(patientId);
  return { data: { patientId, limits: CONTACT_REASON_VALUES.map((reason) => usage(reason, used(reason))) } };
}

async function create(patientId, body) {
  await getPatientOrFail(patientId);
  await assertPatientWritable(patientId); // regra 1

  if (body.aihId) {
    const aih = await aihRepository.findById(body.aihId);
    if (!aih) throw new NotFoundError('AIH', body.aihId);
    if (aih.patientId !== patientId) {
      throw new ValidationError('A AIH informada não pertence a este paciente', [
        { in: 'body', path: 'aihId', message: 'AIH de outro paciente' },
      ]);
    }
    assertAihWritable(aih); // regra 1 (contato ligado a AIH de urgência)
  }

  // Regra 4: ao atingir o limite, bloqueia (não cancela a AIH automaticamente)
  const current = usage(body.reason, (await usedByReason(patientId))(body.reason));
  if (current.reached) {
    throw new ConflictError(
      'LIMITE_TENTATIVAS',
      `Limite de ${current.limit} tentativas de contato para "${body.reason}" atingido. A AIH pode ser cancelada.`,
      { ...current, canCancelAih: true, aihId: body.aihId ?? null },
    );
  }

  const contact = await contactRepository.create({
    patientId,
    aihId: body.aihId ?? null,
    reason: body.reason,
    outcome: body.outcome,
    notes: body.notes,
    createdAt: new Date().toISOString(),
  });
  return { data: contact, meta: { attempts: usage(body.reason, current.used + 1) } };
}

module.exports = { list, limits, create };
