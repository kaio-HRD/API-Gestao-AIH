const { examRepository } = require('../repositories');
const { SCHEDULE_REQUIRED_STATUSES } = require('../constants');
const { NotFoundError } = require('../utils/AppError');
const { getAihOrFail, assertAihWritable, assertScheduled } = require('./guards');
const aihService = require('./aih.service');

const REQUIRES_SCHEDULE = SCHEDULE_REQUIRED_STATUSES.exams;

/** Data e hora do agendamento sempre em ISO 8601 UTC (o cliente pode mandar com fuso). */
const toIso = (v) => (v ? new Date(v).toISOString() : v);

async function list(aihId, filters) {
  await getAihOrFail(aihId);
  const items = await examRepository.findByAih(aihId, filters);
  return { data: items, meta: { total: items.length } };
}

async function getById(id) {
  const exam = await examRepository.findById(id);
  if (!exam) throw new NotFoundError('Exame', id);
  return { data: exam };
}

/** Carrega o exame e a sua AIH; barra escrita em AIH de urgência (regra 1). */
async function loadWritable(id) {
  const exam = await examRepository.findById(id);
  if (!exam) throw new NotFoundError('Exame', id);
  assertAihWritable(await getAihOrFail(exam.aihId)); // regra 1
  return exam;
}

async function create(aihId, body) {
  assertAihWritable(await getAihOrFail(aihId)); // regra 1
  assertScheduled({ status: body.status, scheduledAt: body.scheduledAt }, REQUIRES_SCHEDULE); // agendamento
  const exam = await examRepository.create({
    aihId,
    name: body.name,
    category: body.category,
    status: body.status,
    scheduledAt: toIso(body.scheduledAt) ?? null,
    notes: body.notes ?? null,
  });
  // Regra 3 (rebaixa): exame pendente novo numa AIH "Pronto para envio" a devolve para "Em tratativa pelo NIR".
  // Na criação nunca promove.
  const transition = await aihService.reconcileReadiness(aihId, { promote: false });
  return { data: exam, meta: aihService.readinessMeta(transition) };
}

async function update(id, patch) {
  const exam = await loadWritable(id);
  // valida o estado final (item atual + patch): mandar só o status também respeita a data já gravada
  assertScheduled({
    status: patch.status ?? exam.status,
    scheduledAt: patch.scheduledAt === undefined ? exam.scheduledAt : patch.scheduledAt,
  }, REQUIRES_SCHEDULE);
  const normalized = patch.scheduledAt ? { ...patch, scheduledAt: toIso(patch.scheduledAt) } : patch;
  const updated = await examRepository.update(id, normalized);
  const transition = await aihService.reconcileReadiness(exam.aihId); // regra 3 (promove ou rebaixa)
  return { data: updated, meta: aihService.readinessMeta(transition) };
}

/** Remover o último exame pendente também pode promover a AIH (regra 3): por isso devolve meta. */
async function remove(id) {
  const exam = await loadWritable(id);
  await examRepository.remove(id);
  const transition = await aihService.reconcileReadiness(exam.aihId); // regra 3
  return { data: null, meta: aihService.readinessMeta(transition) };
}

module.exports = { list, getById, create, update, remove };
