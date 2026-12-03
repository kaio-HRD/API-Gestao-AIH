const {
  aihRepository, examRepository, consultationRepository,
} = require('../repositories');
const {
  AIH_STATUS, ORIGIN, OPEN_AIH_CRITERIA, READINESS_BLOCKING_STATUSES, MANUAL_STATUS_TRANSITIONS,
} = require('../constants');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/AppError');
const { buildMeta } = require('../utils/pagination');
const { findProcedureByCode, normalizeProcedureCode } = require('../utils/sigtap');
const { isUrgencia, isOpenOutpatient, duplicateKey } = require('./aihRules');
const { getPatientOrFail, assertAihWritable } = require('./guards');

const AIH_ID_REGEX = /^[0-9]{1,11}$/;
const VALID_STATUSES = Object.values(AIH_STATUS);
const VALID_ORIGINS = Object.values(ORIGIN);

/* ----------------------------- helpers ----------------------------- */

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
    highCost: aih.highCost,
    status: aih.status,
    createdAt: aih.createdAt,
    requestedAt: aih.requestedAt,
    origin: aih.origin,
    possibleDuplicate: possibleDuplicate(aih, dupSet),
  };
}

/** createdFrom/createdTo aceitam YYYY-MM-DD (dia inteiro, UTC) ou data e hora ISO. */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const startBound = (v) => (v && DATE_ONLY.test(v) ? `${v}T00:00:00.000Z` : v);
const endBound = (v) => (v && DATE_ONLY.test(v) ? `${v}T23:59:59.999Z` : v);

/** Procedimento vem do corpo ou, se omitido, da lista SIGTAP (ex.: 04.07.03.002-6). */
function resolveProcedure(body) {
  const known = findProcedureByCode(body.procedureCode);
  const procedure = body.procedure || known?.name;
  const procedureCode = known ? known.code : normalizeProcedureCode(body.procedureCode);

  const details = [];
  if (!procedure) {
    details.push({ in: 'body', path: 'procedure', message: 'Informe o procedimento (código fora da lista SIGTAP)' });
  }
  if (!procedureCode || procedureCode.length > 14) {
    details.push({ in: 'body', path: 'procedureCode', message: 'Código SIGTAP inválido (máx. 14 caracteres)' });
  }
  if (details.length) throw new ValidationError('Dados de entrada inválidos', details);

  return { procedure, procedureCode };
}

function parseRequestedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ValidationError('Dados de entrada inválidos', [
      { in: 'body', path: 'requestedAt', message: 'Data e hora da solicitação inválidas' },
    ]);
  }
  return date.toISOString();
}

function assertCreateBody(body) {
  const details = [];
  if (!AIH_ID_REGEX.test(String(body.id ?? ''))) {
    details.push({ in: 'body', path: 'id', message: 'O número da AIH deve ter de 1 a 11 dígitos' });
  }
  if (!VALID_ORIGINS.includes(body.origin)) {
    details.push({ in: 'body', path: 'origin', message: `Origem deve ser: ${VALID_ORIGINS.join(', ')}` });
  }
  if (!body.specialty || body.specialty.length > 120) {
    details.push({ in: 'body', path: 'specialty', message: 'Especialidade obrigatória (máx. 120 caracteres)' });
  }
  if (!body.doctor || body.doctor.length > 200) {
    details.push({ in: 'body', path: 'doctor', message: 'Médico obrigatório (máx. 200 caracteres)' });
  }
  if (body.procedure && body.procedure.length > 255) {
    details.push({ in: 'body', path: 'procedure', message: 'Procedimento deve ter no máximo 255 caracteres' });
  }
  if (details.length) throw new ValidationError('Dados de entrada inválidos', details);
}

/* ------------------------------ queries ------------------------------ */

async function list(query) {
  const { page, pageSize, sort, createdFrom, createdTo, ...rest } = query;
  const filters = { ...rest, createdFrom: startBound(createdFrom), createdTo: endBound(createdTo) };

  // findAll faz JOIN com patients para trazer patientName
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
      highCost: aih.highCost,
      origin: aih.origin,
      status: aih.status,
      createdAt: aih.createdAt,
      updatedAt: aih.updatedAt,
      possibleDuplicate: possibleDuplicate(aih, dupSet),
      readOnly: isUrgencia(aih),
      // próximos status que o usuário pode pedir em PATCH /aihs/:id/status (urgência: nenhum)
      allowedNextStatuses: isUrgencia(aih) ? [] : [...(MANUAL_STATUS_TRANSITIONS[aih.status] ?? [])],
    },
  };
}

/* ------------------------------ commands ------------------------------ */

async function create(body) {
  assertCreateBody(body);
  await getPatientOrFail(body.patientId);

  if (await aihRepository.findById(body.id)) {
    throw new ConflictError('AIH_JA_EXISTE', `Já existe uma AIH com o número ${body.id}`, { aihId: body.id });
  }

  const { procedure, procedureCode } = resolveProcedure(body);
  const requestedAt = parseRequestedAt(body.requestedAt);

  let aih;
  try {
    // created_at e updated_at ficam por conta do DEFAULT now() do banco (regra 6)
    aih = await aihRepository.create({
      id: body.id,
      patientId: body.patientId,
      procedure,
      procedureCode,
      specialty: body.specialty,
      doctor: body.doctor,
      requestedAt,
      origin: body.origin,
      // Regra 1: urgência nasce resolvida e somente leitura.
      // Regra 5 (aihs_urgencia_chk): "Resolvida (urgência)" <=> origem Urgência.
      status: body.origin === ORIGIN.URGENCIA ? AIH_STATUS.RESOLVIDA_URGENCIA : AIH_STATUS.NOVO_SEM_TRATATIVA,
    });
  } catch (err) {
    if (err.code === '23505') { // corrida na PK
      throw new ConflictError('AIH_JA_EXISTE', `Já existe uma AIH com o número ${body.id}`, { aihId: body.id });
    }
    if (err.code === '23503') { // FK patient_id
      throw new ValidationError('Dados de entrada inválidos', [
        { in: 'body', path: 'patientId', message: 'Paciente não encontrado' },
      ]);
    }
    throw err;
  }

  // Regra 2: já existe AIH aberta do mesmo paciente e procedimento? Cria mesmo assim e avisa.
  let flagged = false;
  if (isOpenOutpatient(aih)) {
    const sameProcedure = await aihRepository.findOpenByPatientAndProcedure(
      aih.patientId, aih.procedureCode, OPEN_AIH_CRITERIA,
    );
    flagged = sameProcedure.some((a) => a.id !== aih.id);
  }
  return { data: aih, meta: { possibleDuplicate: flagged } };
}

async function updateStatus(id, status) {
  if (!VALID_STATUSES.includes(status)) {
    throw new ValidationError('Dados de entrada inválidos', [
      { in: 'body', path: 'status', message: `Status deve ser um de: ${VALID_STATUSES.join(', ')}` },
    ]);
  }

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
    // regra 5: aqui a AIH sempre é ambulatorial, pois urgência é barrada em assertAihWritable
    throw new ValidationError('"Resolvida (urgência)" só é válido para AIHs de origem Urgência', [
      { in: 'body', path: 'status', message: 'Status inválido para AIH ambulatorial' },
    ], 'STATUS_INVALIDO_PARA_ORIGEM');
  }

  // Regra 9: só as transições manuais do fluxo; as demais (PIT STOP, NIR, Pronto para envio) são automáticas.
  const allowed = MANUAL_STATUS_TRANSITIONS[aih.status] ?? [];
  if (!allowed.includes(status)) {
    throw new ConflictError(
      'TRANSICAO_STATUS_INVALIDA',
      `Não é possível mudar a AIH de "${aih.status}" para "${status}"`,
      { aihId: id, from: aih.status, to: status, allowed: [...allowed] },
    );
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
  if (aih.status === AIH_STATUS.CIRURGIA_EXECUTADA || aih.status === AIH_STATUS.CIRURGIA_CANCELADA) {
    throw new ConflictError('AIH_FINALIZADA_NAO_DUPLICAVEL', 'AIH com cirurgia executada ou cancelada não pode ser marcada como duplicada', { aihId: id });
  }

  const updated = await aihRepository.updateStatus(id, AIH_STATUS.DUPLICADA); // irreversível
  return { data: updated };
}

/**
 * Regra 3 (nos dois sentidos). Exames e consultas pertencem à AIH, então a regra olha só a AIH informada.
 *
 *  - Promove: AIH ambulatorial "Em tratativa pelo NIR" com pelo menos um item (exame ou consulta) e todos
 *    concluídos (nenhum pendente nem em acompanhamento) vira "Pronto para envio". AIH sem nenhum item NÃO é promovida: o pit stop confirma os documentos
 *    (checklist) e a AIH entra em tratativa vazia; é o NIR quem lança os itens. "Vazia" não significa "pronta".
 *  - Rebaixa: AIH ambulatorial "Pronto para envio" que passa a ter item não concluído (alguém lançou outro exame/consulta
 *    pendente, ou reabriu um item) volta para "Em tratativa pelo NIR". Só mexe em "Pronto para envio": uma AIH já
 *    "Enviado aguardando regulação" (ou adiante) não é rebaixada.
 *
 * `promote: false` desliga só a promoção (usado na criação: lançar um item concluído numa AIH em tratativa vazia
 * não deve promovê-la; o NIR ainda pode estar lançando os demais).
 *
 * Retorna a transição feita ({ aihId, from, to }) ou null.
 */
async function reconcileReadiness(aihId, { promote = true } = {}) {
  const aih = await aihRepository.findById(aihId);
  if (!aih || aih.origin !== ORIGIN.AMBULATORIAL) return null;
  const { EM_TRATATIVA_NIR, PRONTO_ENVIO } = AIH_STATUS;
  if (aih.status !== EM_TRATATIVA_NIR && aih.status !== PRONTO_ENVIO) return null;

  const [pendingExams, pendingConsultations] = await Promise.all([
    examRepository.count(aihId, READINESS_BLOCKING_STATUSES.exams),
    consultationRepository.count(aihId, READINESS_BLOCKING_STATUSES.consultations),
  ]);
  const hasPending = pendingExams + pendingConsultations > 0;

  if (aih.status === PRONTO_ENVIO) {
    if (!hasPending) return null;
    await aihRepository.updateStatus(aihId, EM_TRATATIVA_NIR);
    return { aihId, from: PRONTO_ENVIO, to: EM_TRATATIVA_NIR };
  }

  if (!promote || hasPending) return null;
  const [totalExams, totalConsultations] = await Promise.all([
    examRepository.count(aihId),
    consultationRepository.count(aihId),
  ]);
  if (totalExams + totalConsultations === 0) return null; // vazia: o NIR ainda vai lançar os itens

  await aihRepository.updateStatus(aihId, PRONTO_ENVIO);
  return { aihId, from: EM_TRATATIVA_NIR, to: PRONTO_ENVIO };
}

/** meta devolvida por exames/consultas: `aihStatusAlterado` (qualquer sentido) e `aihsPromovidas` (só promoções). */
function readinessMeta(transition) {
  return {
    aihStatusAlterado: transition,
    aihsPromovidas: transition && transition.to === AIH_STATUS.PRONTO_ENVIO ? [transition] : [],
  };
}

/**
 * Chamado pelo checklist (pit stop). AIH ambulatorial:
 *  - "Novo sem tratativa" + ao menos um item marcado -> "Em tratativa pelo PIT STOP";
 *  - "Em tratativa pelo PIT STOP" + os quatro itens marcados -> "Em tratativa pelo NIR"
 *    (se o primeiro PUT já vier com os quatro marcados, passa pelas duas etapas e a transição devolvida é Novo -> NIR).
 * Só avança, nunca rebaixa nem mexe em AIH que já está mais adiante, duplicada ou cancelada.
 * Retorna a transição feita ({ aihId, from, to }) ou null.
 */
async function advanceByChecklist(aihId, { anyOk, allOk }) {
  const aih = await aihRepository.findById(aihId);
  if (!aih || aih.origin !== ORIGIN.AMBULATORIAL) return null;

  let current = aih.status;
  if (current === AIH_STATUS.NOVO_SEM_TRATATIVA && anyOk) current = AIH_STATUS.EM_TRATATIVA_PIT_STOP;
  if (current === AIH_STATUS.EM_TRATATIVA_PIT_STOP && allOk) current = AIH_STATUS.EM_TRATATIVA_NIR;
  if (current === aih.status) return null;

  await aihRepository.updateStatus(aihId, current);
  return { aihId, from: aih.status, to: current };
}

module.exports = {
  list, listByPatient, getById, create, updateStatus, markDuplicate, reconcileReadiness, readinessMeta, advanceByChecklist,
};
