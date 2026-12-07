const { consultationRepository } = require('../repositories');
const { SCHEDULE_REQUIRED_STATUSES, STATUS_HISTORY_REMOVED } = require('../constants');
const { NotFoundError } = require('../utils/AppError');
const { getAihOrFail, assertAihWritable, assertScheduled } = require('./guards');
const { buildStatusPeriods } = require('../utils/statusHistory');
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

/** `user` = quem está logado (req.user): vira o responsável pelo lançamento no histórico de status da consulta. */
async function create(aihId, body, user) {
  assertAihWritable(await getAihOrFail(aihId)); // regra 1
  assertScheduled({ status: body.status, scheduledAt: body.scheduledAt }, REQUIRES_SCHEDULE); // agendamento
  const consultation = await consultationRepository.create({
    aihId,
    specialty: body.specialty,
    status: body.status,
    scheduledAt: body.scheduledAt ?? null,
    notes: body.notes ?? null,
  }, user);
  // Regra 3 (rebaixa): consulta pendente nova numa AIH "Pronto para envio" a devolve para "Em tratativa pelo NIR".
  const transition = await aihService.reconcileReadiness(aihId, { promote: false, user });
  return { data: consultation, meta: aihService.readinessMeta(transition) };
}

async function update(id, patch, user) {
  const consultation = await loadWritable(id);
  assertScheduled({
    status: patch.status ?? consultation.status,
    scheduledAt: patch.scheduledAt === undefined ? consultation.scheduledAt : patch.scheduledAt,
  }, REQUIRES_SCHEDULE);
  const updated = await consultationRepository.update(id, patch, user); // `user` = responsável pela mudança de status
  const transition = await aihService.reconcileReadiness(consultation.aihId, { user }); // regra 3 (promove ou rebaixa)
  return { data: updated, meta: aihService.readinessMeta(transition) };
}

/** Remover a última consulta pendente também pode promover a AIH (regra 3): por isso devolve meta. */
async function remove(id, user) {
  const consultation = await loadWritable(id);
  await consultationRepository.remove(id, user); // o histórico fica, com a linha 'Removido' e quem removeu
  const transition = await aihService.reconcileReadiness(consultation.aihId, { user }); // regra 3
  return { data: null, meta: aihService.readinessMeta(transition) };
}

/**
 * Histórico de status da consulta e o tempo em cada status (mesmo formato do histórico do exame). A primeira passagem
 * é o lançamento (`changedBy` = quem lançou). Funciona também para consulta já removida (`currentStatus: "Removido"`).
 * 404 só se o id nunca existiu.
 */
async function getStatusHistory(id) {
  const [consultation, entries] = await Promise.all([
    consultationRepository.findById(id),
    consultationRepository.findStatusHistory(id),
  ]);
  if (!consultation && !entries.length) throw new NotFoundError('Consulta', id);
  const { periods, totalsByStatus, removed } = buildStatusPeriods(entries, { terminalStatus: STATUS_HISTORY_REMOVED });
  return {
    data: {
      consultationId: id,
      aihId: consultation ? consultation.aihId : entries[0].aihId,
      currentStatus: consultation ? consultation.status : STATUS_HISTORY_REMOVED,
      periods,
      totalsByStatus,
      removedAt: removed ? removed.at : null,
      removedBy: removed ? removed.by : null,
    },
  };
}

module.exports = { list, getById, create, update, remove, getStatusHistory };
