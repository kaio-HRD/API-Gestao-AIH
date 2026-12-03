const { examRepository } = require('../repositories');
const { SCHEDULE_REQUIRED_STATUSES, EXAM_STATUS } = require('../constants');
const { NotFoundError, ForbiddenError } = require('../utils/AppError');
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

/**
 * Permissão exams.schedule (call center), sem exams.write: só agenda. Pode informar/alterar `scheduledAt` e levar o
 * exame para "Em acompanhamento" (que exige a data, conferida logo abaixo). Não altera nome, categoria nem observações,
 * não remove a data, não volta o exame para "Pendente" nem mexe em exame já concluído.
 */
function assertScheduleOnly(exam, patch) {
  const extra = Object.keys(patch).filter((k) => k !== 'scheduledAt' && k !== 'status');
  if (extra.length) {
    throw new ForbiddenError('CAMPO_SEM_PERMISSAO', 'Seu perfil só pode alterar a data de agendamento e o status do exame', { fields: extra });
  }
  if (exam.status === EXAM_STATUS.CONCLUIDO) {
    throw new ForbiddenError('EXAME_CONCLUIDO_SEM_PERMISSAO', 'Exame concluído só pode ser alterado pelo NIR');
  }
  if (patch.scheduledAt === null) {
    throw new ForbiddenError('CAMPO_SEM_PERMISSAO', 'Seu perfil não pode remover a data de agendamento', { fields: ['scheduledAt'] });
  }
  if (patch.status !== undefined && patch.status !== exam.status && patch.status !== EXAM_STATUS.EM_ACOMPANHAMENTO) {
    throw new ForbiddenError('STATUS_SEM_PERMISSAO', `Seu perfil só pode passar o exame para "${EXAM_STATUS.EM_ACOMPANHAMENTO}" (agendado)`, {
      allowed: [EXAM_STATUS.EM_ACOMPANHAMENTO],
    });
  }
}

/** `scheduleOnly`: o usuário tem exams.schedule mas não exams.write (ver exam.controller). */
async function update(id, patch, { scheduleOnly = false } = {}) {
  const exam = await loadWritable(id);
  if (scheduleOnly) assertScheduleOnly(exam, patch);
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
