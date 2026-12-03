const { consultationRepository } = require('../repositories');
const { SCHEDULE_REQUIRED_STATUSES } = require('../constants');
const { NotFoundError } = require('../utils/AppError');
const { getAihOrFail, assertAihWritable, assertScheduled } = require('./guards');
const aihService = require('./aih.service');

const REQUIRES_SCHEDULE = SCHEDULE_REQUIRED_STATUSES.consultations;

async function list(aihId) {
  await getAihOrFail(aihId);
  const items = await consultationRepository.findByAih(aihId);
  return { data: items, meta: { total: items.length } };
}

async function getById(id) {
  const consultation = await consultationRepository.findById(id);
  if (!consultation) throw new NotFoundError('Consulta', id);
  return { data: consultation };
}

/** Carrega a consulta e a sua AIH; barra escrita em AIH de urgência (regra 1). */
async function loadWritable(id) {
  const consultation = await consultationRepository.findById(id);
  if (!consultation) throw new NotFoundError('Consulta', id);
  assertAihWritable(await getAihOrFail(consultation.aihId)); // regra 1
  return consultation;
}

async function create(aihId, body) {
  assertAihWritable(await getAihOrFail(aihId)); // regra 1
  assertScheduled({ status: body.status, scheduledAt: body.scheduledAt }, REQUIRES_SCHEDULE); // agendamento
  const consultation = await consultationRepository.create({
    aihId,
    specialty: body.specialty,
    status: body.status,
    scheduledAt: body.scheduledAt ?? null,
    notes: body.notes ?? null,
  });
  // Regra 3 (rebaixa): consulta pendente nova numa AIH "Pronto para envio" a devolve para "Em tratativa pelo NIR".
  const transition = await aihService.reconcileReadiness(aihId, { promote: false });
  return { data: consultation, meta: aihService.readinessMeta(transition) };
}

async function update(id, patch) {
  const consultation = await loadWritable(id);
  assertScheduled({
    status: patch.status ?? consultation.status,
    scheduledAt: patch.scheduledAt === undefined ? consultation.scheduledAt : patch.scheduledAt,
  }, REQUIRES_SCHEDULE);
  const updated = await consultationRepository.update(id, patch);
  const transition = await aihService.reconcileReadiness(consultation.aihId); // regra 3 (promove ou rebaixa)
  return { data: updated, meta: aihService.readinessMeta(transition) };
}

/** Remover a última consulta pendente também pode promover a AIH (regra 3): por isso devolve meta. */
async function remove(id) {
  const consultation = await loadWritable(id);
  await consultationRepository.remove(id);
  const transition = await aihService.reconcileReadiness(consultation.aihId); // regra 3
  return { data: null, meta: aihService.readinessMeta(transition) };
}

module.exports = { list, getById, create, update, remove };
