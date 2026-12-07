const {
  aihRepository, examRepository, consultationRepository, procedureRepository,
} = require('../repositories');
const {
  AIH_STATUS, ORIGIN, OPEN_AIH_CRITERIA, READINESS_BLOCKING_STATUSES, REVERTIBLE_AIH_STATUSES,
} = require('../constants');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/AppError');
const { buildMeta } = require('../utils/pagination');
const { normalizeProcedureCode } = require('../utils/sigtap');
const { buildStatusPeriods } = require('../utils/statusHistory');
const {
  isUrgencia, isOpenOutpatient, duplicateKey, allowedStatusTransitions, canRevertAih,
} = require('./aihRules');
const { getPatientOrFail, getAihOrFail, assertAihWritable } = require('./guards');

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
    id: aih.id,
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

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const startBound = (v) => (v && DATE_ONLY.test(v) ? `${v}T00:00:00.000Z` : v);
const endBound = (v) => (v && DATE_ONLY.test(v) ? `${v}T23:59:59.999Z` : v);

async function resolveProcedure(body) {
  const procedureCode = normalizeProcedureCode(body.procedureCode);
  const known = procedureCode.length <= 14 ? await procedureRepository.findByCode(procedureCode) : null;
  const procedure = body.procedure || known?.procedure;

  const details = [];
  if (!procedure) {
    details.push({ in: 'body', path: 'procedure', message: 'Informe o procedimento (código ainda não cadastrado)' });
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
  const { page, pageSize, sort, createdFrom, createdTo, requestedFrom, requestedTo, ...rest } = query;
  const filters = {
    ...rest,
    createdFrom: startBound(createdFrom),
    createdTo: endBound(createdTo),
    requestedFrom: startBound(requestedFrom),
    requestedTo: endBound(requestedTo),
  };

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

async function getById(id, user) {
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
      allowedNextStatuses: allowedStatusTransitions(aih, user),
      canRevert: canRevertAih(aih, user),
    },
  };
}

/* ------------------------------ commands ------------------------------ */

async function create(body, user) {
  assertCreateBody(body);
  await getPatientOrFail(body.patientId);

  if (await aihRepository.findById(body.id)) {
    throw new ConflictError('AIH_JA_EXISTE', `Já existe uma AIH com o número ${body.id}`, { aihId: body.id });
  }

  const { procedure, procedureCode } = await resolveProcedure(body);
  const requestedAt = parseRequestedAt(body.requestedAt);

  let aih;
  try {
    aih = await aihRepository.create({
      id: body.id,
      patientId: body.patientId,
      procedure,
      procedureCode,
      specialty: body.specialty,
      doctor: body.doctor,
      requestedAt,
      origin: body.origin,
      status: body.origin === ORIGIN.URGENCIA ? AIH_STATUS.RESOLVIDA_URGENCIA : AIH_STATUS.NOVO_SEM_TRATATIVA,
    }, user);
  } catch (err) {
    if (err.code === '23505') {
      throw new ConflictError('AIH_JA_EXISTE', `Já existe uma AIH com o número ${body.id}`, { aihId: body.id });
    }
    if (err.code === '23503') {
      throw new ValidationError('Dados de entrada inválidos', [
        { in: 'body', path: 'patientId', message: 'Paciente não encontrado' },
      ]);
    }
    throw err;
  }

  let flagged = false;
  if (isOpenOutpatient(aih)) {
    const sameProcedure = await aihRepository.findOpenByPatientAndProcedure(
      aih.patientId, aih.procedureCode, OPEN_AIH_CRITERIA,
    );
    flagged = sameProcedure.some((a) => a.id !== aih.id);
  }
  return { data: aih, meta: { possibleDuplicate: flagged } };
}

async function updateStatus(id, status, user, { surgeryDate, surgicalNotice } = {}) {
  if (!VALID_STATUSES.includes(status)) {
    throw new ValidationError('Dados de entrada inválidos', [
      { in: 'body', path: 'status', message: `Status deve ser um de: ${VALID_STATUSES.join(', ')}` },
    ]);
  }

  const aih = await aihRepository.findById(id);
  if (!aih) throw new NotFoundError('AIH', id);

  assertAihWritable(aih);

  if (aih.status === AIH_STATUS.DUPLICADA) {
    throw new ConflictError('AIH_DUPLICADA_IRREVERSIVEL', 'AIH marcada como duplicada não pode mudar de status', { aihId: id });
  }
  if (status === AIH_STATUS.DUPLICADA) {
    throw new ValidationError('Use POST /aihs/:id/duplicate para marcar uma AIH como duplicada', [
      { in: 'body', path: 'status', message: 'Status "AIH duplicada" só pode ser definido pelo endpoint /duplicate' },
    ], 'USE_DUPLICATE_ENDPOINT');
  }
  if (status === AIH_STATUS.RESOLVIDA_URGENCIA) {
    throw new ValidationError('"Resolvida (urgência)" só é válido para AIHs de origem Urgência', [
      { in: 'body', path: 'status', message: 'Status inválido para AIH ambulatorial' },
    ], 'STATUS_INVALIDO_PARA_ORIGEM');
  }

  const allowed = allowedStatusTransitions(aih, user);
  if (!allowed.includes(status)) {
    throw new ConflictError(
      'TRANSICAO_STATUS_INVALIDA',
      `Não é possível mudar a AIH de "${aih.status}" para "${status}"`,
      { aihId: id, from: aih.status, to: status, allowed: [...allowed] },
    );
  }

  const isAuditCompletion =
    aih.status === AIH_STATUS.NOVO_SEM_TRATATIVA && status === AIH_STATUS.CIRURGIA_EXECUTADA;

  if (!isAuditCompletion && (surgeryDate !== undefined || surgicalNotice !== undefined)) {
    throw new ValidationError(
      'Data da cirurgia e aviso cirúrgico só podem ser informados na baixa de auditoria ("Novo sem tratativa" -> "Cirurgia executada")',
      [
        ...(surgeryDate !== undefined ? [{ in: 'body', path: 'surgeryDate', message: 'Permitido apenas na baixa de auditoria' }] : []),
        ...(surgicalNotice !== undefined ? [{ in: 'body', path: 'surgicalNotice', message: 'Permitido apenas na baixa de auditoria' }] : []),
      ],
    );
  }

  if (isAuditCompletion) {
    if (!surgeryDate) {
      throw new ValidationError(
        `Informe surgeryDate para alterar de "${AIH_STATUS.NOVO_SEM_TRATATIVA}" para "${AIH_STATUS.CIRURGIA_EXECUTADA}"`,
        [{ in: 'body', path: 'surgeryDate', message: 'Data da cirurgia obrigatória para este fluxo' }],
        'DATA_CIRURGIA_OBRIGATORIA',
      );
    }
    const updated = await aihRepository.completeByAudit(
      id,
      status,
      { scheduledDate: surgeryDate, surgicalNotice: surgicalNotice ?? null },
      user,
    );
    return { data: updated };
  }

  const updated = await aihRepository.updateStatus(id, status, user);
  return { data: updated };
}

function revertBlockedError(aihId, blocked) {
  switch (blocked.code) {
    case 'SEM_AIH':
      return new NotFoundError('AIH', aihId);
    case 'STATUS_NAO_REVERSIVEL':
      return new ConflictError(
        'STATUS_NAO_REVERSIVEL',
        `A AIH ${aihId} está em "${blocked.status}". Só é possível reverter AIHs em: ${REVERTIBLE_AIH_STATUSES.join(', ')}.`,
        { aihId, status: blocked.status, allowed: [...REVERTIBLE_AIH_STATUSES] },
      );
    case 'CANCELADA_NO_MV':
      return new ConflictError(
        'AIH_CANCELADA_NO_MV',
        `A AIH ${aihId} foi cancelada no MV (Oracle). Reabra no MV antes de reverter no NIR.`,
        { aihId },
      );
    case 'SEM_STATUS_ANTERIOR':
      return new ConflictError(
        'SEM_STATUS_ANTERIOR',
        `A AIH ${aihId} não possui um status anterior no histórico para reverter.`,
        { aihId },
      );
    default:
      throw new Error(`Motivo de bloqueio desconhecido: ${blocked.code}`);
  }
}

/**
 * Reverte uma AIH encerrada ("Cirurgia executada", "Cirurgia cancelada" ou "AIH cancelada") para o
 * `previousStatus` registrado no histórico de status. Exclusivo da permissão `aihs.revert` (AUDITOR_MASTER, ACESSO_TOTAL, TI).
 */
async function revert(id, { reason }, user) {
  assertAihWritable(await getAihOrFail(id));

  const result = await aihRepository.revertStatus(
    id,
    { reason, allowedFromStatuses: REVERTIBLE_AIH_STATUSES },
    user,
  );
  if (result.blocked) throw revertBlockedError(id, result.blocked);

  return {
    data: result.aih,
    meta: {
      aihStatusAlterado: result.transition,
      revert: result.revert,
    },
  };
}

async function listReverts(id) {
  await getAihOrFail(id);
  const data = await aihRepository.findReverts(id);
  return { data, meta: { total: data.length } };
}

async function markDuplicate(id, user) {
  const aih = await aihRepository.findById(id);
  if (!aih) throw new NotFoundError('AIH', id);

  assertAihWritable(aih);

  if (aih.status === AIH_STATUS.DUPLICADA) {
    throw new ConflictError('AIH_JA_DUPLICADA', 'A AIH já está marcada como duplicada', { aihId: id });
  }
  if (aih.status === AIH_STATUS.CANCELADA) {
    throw new ConflictError('AIH_CANCELADA_NAO_DUPLICAVEL', 'AIH cancelada não pode ser marcada como duplicada', { aihId: id });
  }
  if (aih.status === AIH_STATUS.CIRURGIA_EXECUTADA || aih.status === AIH_STATUS.CIRURGIA_CANCELADA) {
    throw new ConflictError('AIH_FINALIZADA_NAO_DUPLICAVEL', 'AIH com cirurgia executada ou cancelada não pode ser marcada como duplicada', { aihId: id });
  }

  const updated = await aihRepository.updateStatus(id, AIH_STATUS.DUPLICADA, user);
  return { data: updated };
}

async function reconcileReadiness(aihId, { promote = true, user } = {}) {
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
    await aihRepository.updateStatus(aihId, EM_TRATATIVA_NIR, user);
    return { aihId, from: PRONTO_ENVIO, to: EM_TRATATIVA_NIR };
  }

  if (!promote || hasPending) return null;
  const [totalExams, totalConsultations] = await Promise.all([
    examRepository.count(aihId),
    consultationRepository.count(aihId),
  ]);
  if (totalExams + totalConsultations === 0) return null;

  await aihRepository.updateStatus(aihId, PRONTO_ENVIO, user);
  return { aihId, from: EM_TRATATIVA_NIR, to: PRONTO_ENVIO };
}

function readinessMeta(transition) {
  return {
    aihStatusAlterado: transition,
    aihsPromovidas: transition && transition.to === AIH_STATUS.PRONTO_ENVIO ? [transition] : [],
  };
}

async function advanceByChecklist(aihId, { anyOk, allOk }, user) {
  const aih = await aihRepository.findById(aihId);
  if (!aih || aih.origin !== ORIGIN.AMBULATORIAL) return null;

  let current = aih.status;
  if (current === AIH_STATUS.NOVO_SEM_TRATATIVA && anyOk) current = AIH_STATUS.EM_TRATATIVA_PIT_STOP;
  if (current === AIH_STATUS.EM_TRATATIVA_PIT_STOP && allOk) current = AIH_STATUS.EM_TRATATIVA_NIR;
  if (current === aih.status) return null;

  await aihRepository.updateStatus(aihId, current, user);
  return { aihId, from: aih.status, to: current };
}

async function getStatusHistory(aihId) {
  const aih = await getAihOrFail(aihId);
  const entries = await aihRepository.findStatusHistory(aihId);
  const { periods, totalsByStatus } = buildStatusPeriods(entries);
  return { data: { aihId, currentStatus: aih.status, periods, totalsByStatus } };
}

module.exports = {
  list, listByPatient, getById, create, updateStatus, revert, listReverts, markDuplicate,
  reconcileReadiness, readinessMeta, advanceByChecklist, getStatusHistory,
};