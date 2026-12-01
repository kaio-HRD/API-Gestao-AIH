const { aihRepository, patientRepository } = require('../repositories');
const { NotFoundError, ConflictError } = require('../utils/AppError');
const { isUrgencia } = require('./aihRules');

const READ_ONLY_CODE = 'AIH_URGENCIA_SOMENTE_LEITURA';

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

/** Regra 1: paciente que só tem AIHs de urgência não aceita escrita (exames, consultas, contatos). */
async function assertPatientWritable(patientId) {
  const aihs = await aihRepository.findByPatient(patientId);
  if (aihs.length > 0 && aihs.every(isUrgencia)) {
    throw new ConflictError(
      READ_ONLY_CODE,
      'O paciente possui apenas AIHs de urgência (somente leitura); alterações não são permitidas.',
      { patientId },
    );
  }
}

module.exports = { getPatientOrFail, assertAihWritable, assertPatientWritable };
