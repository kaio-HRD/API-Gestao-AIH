const {
  aihRepository, examRepository, consultationRepository,
} = require('../repositories');
const {
  AIH_STATUS, ORIGIN, OPEN_AIH_CRITERIA, READINESS_BLOCKING_STATUSES,
} = require('../constants');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/AppError');
const { buildMeta } = require('../utils/pagination');
const { findProcedureByCode, normalizeProcedureCode } = require('../utils/sigtap');
const { isUrgencia, isOpenOutpatient, duplicateKey } = require('./aihRules');
const { getPatientOrFail, assertAihWritable } = require('./guards');

async function loadDuplicateSet() {
  const keys = await aihRepository.listDuplicateKeys(OPEN_AIH_CRITERIA);
  return new Set(keys.map((k) => duplicateKey(k.patientId, k.procedureCode)));
}

const possibleDuplicate = (aih, dupSet) =>
  isOpenOutpatient(aih) && dupSet.has(duplicateKey(aih.patientId, aih.procedureCode));

function toListItem(aih, dupSet) {
  return {
    id: aih.id, // número da AIH
    patient: { id: aih.patientId, name: aih.patientName },
    procedure: aih.procedure,
    procedureCode: aih.procedureCode,
    specialty: aih.specialty,
    cost: aih.cost,
    status: aih.status,
    createdAt: aih.createdAt,
    origin: aih.origin,
    possibleDuplicate: possibleDuplicate(aih, dupSet),
  };
}

/** createdFrom/createdTo aceitam YYYY-MM-DD (dia inteiro, UTC) ou data e hora ISO. */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const startBound = (v) => (v && DATE_ONLY.test(v) ? `${v}T00:00:00.000Z` : v);
const endBound = (v) => (v && DATE_ONLY.test(v) ? `${v}T23:59:59.999Z` : v);

async function list(query) {
  const { page, pageSize, sort, createdFrom, createdTo, ...rest } = query;
  const filters = { ...rest, createdFrom: startBound(createdFrom), createdTo: endBound(createdTo) };
  const { items, total } = await aihRepository.findAll({ filters, sort, page, pageSize });
  const dupSet = await loadDuplicateSet();
  return { data: items.map((a) => toListItem(a, dupSet)), meta: buildMeta({ page, pageSize, total }) };
}

async function listByPatient(patientId) {
  const patient = await getPatientOrFail(patientId);
  const aihs = await aihRepository.findByPatient(patientId);
  const dupSet = await loadDuplicateSet();
  const data = aihs.map((a) => toListItem({ ...a, patientName: patient.name }, dupSet));
  return { data, meta: { total: data.length } };
}

async function getById(id) {
  const aih = await aihRepository.findById(id);
  if (!aih) throw new NotFoundError('AIH', id);
  const patient = await getPatientOrFail(aih.patientId);
  const dupSet = await loadDuplicateSet();
  return {
    data: {
      id: aih.id,
      patient: { id: patient.id, name: patient.name },
      doctor: aih.doctor,
      requestedAt: aih.requestedAt,
      specialty: aih.specialty,
      procedure: aih.procedure,
      procedureCode: aih.procedureCode,
      cost: aih.cost,
      origin: aih.origin,
      status: aih.status,
      createdAt: aih.createdAt,
      possibleDuplicate: possibleDuplicate(aih, dupSet),
      readOnly: isUrgencia(aih),
    },
  };
}

/** Procedimento e custo vêm do corpo ou, se omitidos, da lista SIGTAP. */
function resolveProcedure(body) {
  const known = findProcedureByCode(body.procedureCode);
  const procedure = body.procedure || known?.name;
  const cost = body.cost || known?.defaultCost;
  const details = [];
  if (!procedure) details.push({ in: 'body', path: 'procedure', message: 'Informe o procedimento (código fora da lista SIGTAP)' });
  if (!cost) details.push({ in: 'body', path: 'cost', message: 'Informe o custo (código fora da lista SIGTAP)' });
  if (details.length) throw new ValidationError('Dados de entrada inválidos', details);
  return { procedure, cost, procedureCode: known ? known.code : normalizeProcedureCode(body.procedureCode) };
}

async function create(body) {
  await getPatientOrFail(body.patientId);

  if (await aihRepository.findById(body.id)) {
    throw new ConflictError('AIH_JA_EXISTE', `Já existe uma AIH com o número ${body.id}`, { aihId: body.id });
  }

  const { procedure, cost, procedureCode } = resolveProcedure(body);

  const aih = await aihRepository.create({
    id: body.id,
    patientId: body.patientId,
    procedure,
    procedureCode,
    specialty: body.specialty,
    doctor: body.doctor,
    requestedAt: new Date(body.requestedAt).toISOString(),
    createdAt: new Date().toISOString(), // regra 6: sempre gerado pelo servidor
    cost,
    origin: body.origin,
    // Regra 1: urgência já nasce resolvida e somente leitura. Regra 5: "Resolvida (urgência)" só para urgência.
    status: body.origin === ORIGIN.URGENCIA ? AIH_STATUS.RESOLVIDA_URGENCIA : AIH_STATUS.NOVO_SEM_TRATATIVA,
  });

  // Regra 2: já existe AIH aberta do mesmo paciente com o mesmo procedureCode? Cria mesmo assim e avisa.
  let flagged = false;
  if (isOpenOutpatient(aih)) {
    const sameProcedure = await aihRepository.findOpenByPatientAndProcedure(aih.patientId, aih.procedureCode, OPEN_AIH_CRITERIA);
    flagged = sameProcedure.some((a) => a.id !== aih.id);
  }
  return { data: aih, meta: { possibleDuplicate: flagged } };
}

async function updateStatus(id, status) {
  const aih = await aihRepository.findById(id);
  if (!aih) throw new NotFoundError('AIH', id);

  assertAihWritable(aih); // regra 1

  if (aih.status === AIH_STATUS.DUPLICADA) {
    throw new ConflictError('AIH_DUPLICADA_IRREVERSIVEL', 'AIH marcada como duplicada não pode mudar de status', { aihId: id });
  }
  if (status === AIH_STATUS.DUPLICADA) {
    throw new ValidationError('Use POST /aihs/:id/duplicate para marcar uma AIH como duplicada', [
      { in: 'body', path: 'status', message: 'Status "AIH duplicada" só pode ser definido pelo endpoint /duplicate' },
    ], 'USE_DUPLICATE_ENDPOINT');
  }
  if (status === AIH_STATUS.RESOLVIDA_URGENCIA) {
    // regra 5
    throw new ValidationError('"Resolvida (urgência)" só é válido para AIHs de origem Urgência', [
      { in: 'body', path: 'status', message: 'Status inválido para AIH ambulatorial' },
    ], 'STATUS_INVALIDO_PARA_ORIGEM');
  }

  const updated = await aihRepository.updateStatus(id, status);
  return { data: updated };
}

async function markDuplicate(id) {
  const aih = await aihRepository.findById(id);
  if (!aih) throw new NotFoundError('AIH', id);

  assertAihWritable(aih); // regra 1

  if (aih.status === AIH_STATUS.DUPLICADA) {
    throw new ConflictError('AIH_JA_DUPLICADA', 'A AIH já está marcada como duplicada', { aihId: id });
  }
  if (aih.status === AIH_STATUS.CANCELADA) {
    throw new ConflictError('AIH_CANCELADA_NAO_DUPLICAVEL', 'AIH cancelada não pode ser marcada como duplicada', { aihId: id });
  }

  const updated = await aihRepository.updateStatus(id, AIH_STATUS.DUPLICADA); // irreversível
  return { data: updated };
}

/**
 * Regra 3: AIH ambulatorial "Em tratativa pelo NIR" vira "Pronto envio" quando o paciente
 * não tem mais exames nem consultas pendentes (e tinha ao menos um exame registrado).
 * Chamado pelos services de exame/consulta após PATCH. Retorna as AIHs promovidas.
 */
async function promoteReadyForSending(patientId) {
  if ((await examRepository.count(patientId)) === 0) return [];

  const pendingExams = await examRepository.count(patientId, READINESS_BLOCKING_STATUSES.exams);
  const pendingConsultations = await consultationRepository.count(patientId, READINESS_BLOCKING_STATUSES.consultations);
  if (pendingExams > 0 || pendingConsultations > 0) return [];

  const candidates = (await aihRepository.findByPatient(patientId)).filter(
    (a) => a.origin === ORIGIN.AMBULATORIAL && a.status === AIH_STATUS.EM_TRATATIVA_NIR,
  );

  const promoted = [];
  for (const aih of candidates) {
    await aihRepository.updateStatus(aih.id, AIH_STATUS.PRONTO_ENVIO);
    promoted.push({ aihId: aih.id, from: AIH_STATUS.EM_TRATATIVA_NIR, to: AIH_STATUS.PRONTO_ENVIO });
  }
  return promoted;
}

module.exports = { list, listByPatient, getById, create, updateStatus, markDuplicate, promoteReadyForSending };
