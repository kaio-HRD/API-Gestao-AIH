const { consultationRepository } = require('../repositories');
const { NotFoundError } = require('../utils/AppError');
const { getPatientOrFail, assertPatientWritable } = require('./guards');
const aihService = require('./aih.service');

async function list(patientId) {
  await getPatientOrFail(patientId);
  const items = await consultationRepository.findByPatient(patientId);
  return { data: items, meta: { total: items.length } };
}

async function create(patientId, body) {
  await getPatientOrFail(patientId);
  await assertPatientWritable(patientId); // regra 1
  const consultation = await consultationRepository.create({
    patientId,
    specialty: body.specialty,
    status: body.status,
    notes: body.notes ?? null,
  });
  return { data: consultation };
}

async function update(id, patch) {
  const consultation = await consultationRepository.findById(id);
  if (!consultation) throw new NotFoundError('Consulta', id);
  await assertPatientWritable(consultation.patientId); // regra 1

  const updated = await consultationRepository.update(id, patch);
  const promoted = await aihService.promoteReadyForSending(consultation.patientId); // regra 3
  return { data: updated, meta: { aihsPromovidas: promoted } };
}

module.exports = { list, create, update };
