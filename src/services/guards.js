const { aihRepository, patientRepository } = require('../repositories');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/AppError');
const { isUrgencia } = require('./aihRules');

const READ_ONLY_CODE = 'AIH_URGENCIA_SOMENTE_LEITURA';

async function getAihOrFail(aihId) {
  const aih = await aihRepository.findById(aihId);
  if (!aih) throw new NotFoundError('AIH', aihId);
  return aih;
}

async function getPatientOrFail(patientId) {
  const patient = await patientRepository.findById(patientId);
  if (!patient) throw new NotFoundError('Paciente', patientId);
  return patient;
}

/** Regra 1: AIH de urgência é somente leitura. */
function assertAihWritable(aih) {
  if (isUrgencia(aih)) {
    throw new ConflictError(
      READ_ONLY_CODE,
      `A AIH ${aih.id} é de urgência e está em modo somente leitura (apenas consulta e histórico).`,
      { aihId: aih.id },
    );
  }
}

/**
 * Data de agendamento: opcional na criação, obrigatória depois que o item sai de "Pendente".
 * Recebe o estado FINAL do item (já com o patch aplicado).
 */
function assertScheduled({ status, scheduledAt }, requiredStatuses) {
  if (requiredStatuses.includes(status) && !scheduledAt) {
    throw new ValidationError(
      `Informe a data de agendamento (scheduledAt) para o status \"${status}\"`,
      [{ in: 'body', path: 'scheduledAt', message: 'Data de agendamento obrigatória para este status' }],
      'AGENDAMENTO_OBRIGATORIO',
    );
  }
}

module.exports = { getAihOrFail, getPatientOrFail, assertAihWritable, assertScheduled };
