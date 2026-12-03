const { AIH_STATUS, ORIGIN, EXAM_STATUS, CONSULTATION_STATUS } = require('./enums');

/**
 * "AIH ambulatorial aberta": origem Ambulatorial e status diferente de
 * "AIH duplicada" e "AIH cancelada". Usado no dashboard de exames pendentes e
 * na detecção de duplicidade. O índice parcial do schema.sql usa o mesmo filtro de status.
 */
const OPEN_AIH_CRITERIA = Object.freeze({
  origin: ORIGIN.AMBULATORIAL,
  // fora da lista = AIH ainda em andamento (cirurgia executada/cancelada encerra o ciclo)
  excludeStatuses: Object.freeze([
    AIH_STATUS.DUPLICADA, AIH_STATUS.CANCELADA, AIH_STATUS.CIRURGIA_EXECUTADA, AIH_STATUS.CIRURGIA_CANCELADA,
  ]),
});

/**
 * Situações que IMPEDEM a transição automática "Em tratativa pelo NIR" -> "Pronto para envio":
 * só quando TODOS os exames e consultas estão concluídos. Pendente e Em acompanhamento bloqueiam.
 */
const READINESS_BLOCKING_STATUSES = Object.freeze({
  exams: Object.freeze([EXAM_STATUS.PENDENTE, EXAM_STATUS.EM_ACOMPANHAMENTO]),
  consultations: Object.freeze([CONSULTATION_STATUS.PENDENTE, CONSULTATION_STATUS.EM_ACOMPANHAMENTO]),
});

/**
 * Situações que EXIGEM `scheduledAt` (data de agendamento). Na criação a data é opcional; para sair de
 * "Pendente" (ou seja, depois que o item foi agendado) ela precisa estar preenchida.
 */
const SCHEDULE_REQUIRED_STATUSES = Object.freeze({
  exams: Object.freeze([EXAM_STATUS.EM_ACOMPANHAMENTO, EXAM_STATUS.CONCLUIDO]),
  consultations: Object.freeze([CONSULTATION_STATUS.EM_ACOMPANHAMENTO, CONSULTATION_STATUS.CONCLUIDA]),
});

/** Status somados em "reguladasCore" no dashboard (já saíram do NIR e estão com a regulação). */
const CORE_REGULATION_STATUSES = Object.freeze([AIH_STATUS.ENVIADO_AGUARDANDO_REGULACAO, AIH_STATUS.AGUARDANDO_AGENDAMENTO]);

/**
 * Fluxo da AIH ambulatorial.
 *  Automáticas (o back muda sozinho; não dá para pedir via PATCH /status):
 *    Novo sem tratativa -> Em tratativa pelo PIT STOP : ao marcar ao menos um item do checklist
 *    Em tratativa pelo PIT STOP -> Em tratativa pelo NIR : com os quatro itens do checklist marcados
 *    Em tratativa pelo NIR <-> Pronto para envio : todos os exames e consultas concluídos (e o inverso se entrar item não concluído)
 *  Manuais (PATCH /aihs/:id/status), só estas:
 */
const MANUAL_STATUS_TRANSITIONS = Object.freeze({
  [AIH_STATUS.NOVO_SEM_TRATATIVA]: Object.freeze([AIH_STATUS.CANCELADA]),
  [AIH_STATUS.EM_TRATATIVA_PIT_STOP]: Object.freeze([AIH_STATUS.CANCELADA]),
  [AIH_STATUS.EM_TRATATIVA_NIR]: Object.freeze([AIH_STATUS.CANCELADA]),
  [AIH_STATUS.PRONTO_ENVIO]: Object.freeze([AIH_STATUS.ENVIADO_AGUARDANDO_REGULACAO, AIH_STATUS.CANCELADA]), // marcado como enviado
  [AIH_STATUS.ENVIADO_AGUARDANDO_REGULACAO]: Object.freeze([AIH_STATUS.AGUARDANDO_AGENDAMENTO, AIH_STATUS.CANCELADA]), // liberado pela regulação
  [AIH_STATUS.AGUARDANDO_AGENDAMENTO]: Object.freeze([AIH_STATUS.AGENDADA, AIH_STATUS.CANCELADA]), // marcado agendado
  [AIH_STATUS.AGENDADA]: Object.freeze([AIH_STATUS.CIRURGIA_EXECUTADA, AIH_STATUS.CIRURGIA_CANCELADA]), // cirurgia feita ou não
});

module.exports = {
  OPEN_AIH_CRITERIA, READINESS_BLOCKING_STATUSES, SCHEDULE_REQUIRED_STATUSES, CORE_REGULATION_STATUSES,
  MANUAL_STATUS_TRANSITIONS,
};
