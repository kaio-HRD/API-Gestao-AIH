const { examRepository } = require('../repositories');
const { NotFoundError } = require('../utils/AppError');
const { getPatientOrFail, assertPatientWritable } = require('./guards');
const aihService = require('./aih.service');

async function list(patientId, filters) {
  await getPatientOrFail(patientId);
  const items = await examRepository.findByPatient(patientId, filters);
  return { data: items, meta: { total: items.length } };
}

async function create(patientId, body) {
  await getPatientOrFail(patientId);
  await assertPatientWritable(patientId); // regra 1
  const exam = await examRepository.create({
    patientId,
    name: body.name,
    category: body.category,
    status: body.status,
    dueDate: body.dueDate ?? null,
    notes: body.notes ?? null,
  });
  return { data: exam };
}

async function update(id, patch) {
  const exam = await examRepository.findById(id);
  if (!exam) throw new NotFoundError('Exame', id);
  await assertPatientWritable(exam.patientId); // regra 1

  const updated = await examRepository.update(id, patch);
  const promoted = await aihService.promoteReadyForSending(exam.patientId); // regra 3
  return { data: updated, meta: { aihsPromovidas: promoted } };
}

async function remove(id) {
  const exam = await examRepository.findById(id);
  if (!exam) throw new NotFoundError('Exame', id);
  await assertPatientWritable(exam.patientId); // regra 1
  await examRepository.remove(id);
}

module.exports = { list, create, update, remove };
