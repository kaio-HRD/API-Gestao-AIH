const { AIH_STATUS, ORIGIN, EXAM_STATUS, CONSULTATION_STATUS } = require('./enums');

/**
 * "AIH ambulatorial aberta": origem Ambulatorial e status diferente de
 * "AIH duplicada" e "AIH cancelada". Usado no dashboard de exames pendentes e
 * na detecção de duplicidade. O índice parcial do schema.sql usa o mesmo filtro de status.
 */
const OPEN_AIH_CRITERIA = Object.freeze({
  origin: ORIGIN.AMBULATORIAL,
  excludeStatuses: Object.freeze([AIH_STATUS.DUPLICADA, AIH_STATUS.CANCELADA]),
});

/**
 * Situações que IMPEDEM a transição automática "Em tratativa pelo NIR" -> "Pronto envio".
 * Hoje só "Pendente". Para ser mais rígido, acrescente EM_ACOMPANHAMENTO.
 */
const READINESS_BLOCKING_STATUSES = Object.freeze({
  exams: Object.freeze([EXAM_STATUS.PENDENTE]),
  consultations: Object.freeze([CONSULTATION_STATUS.PENDENTE]),
});

/** Status somados em "reguladasCore" no dashboard. */
const CORE_REGULATION_STATUSES = Object.freeze([AIH_STATUS.ENVIADO_CORE, AIH_STATUS.AGUARDANDO_REGULACAO]);

module.exports = { OPEN_AIH_CRITERIA, READINESS_BLOCKING_STATUSES, CORE_REGULATION_STATUSES };
