const { AIH_STATUS, ORIGIN, EXAM_STATUS, CONSULTATION_STATUS, SURGERY_STATUS } = require('./enums');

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
 * só quando TODOS os exames e consultas estão concluídos. Pendente e Agendado bloqueiam.
 */
const READINESS_BLOCKING_STATUSES = Object.freeze({
  exams: Object.freeze([EXAM_STATUS.PENDENTE, EXAM_STATUS.AGENDADO]),
  consultations: Object.freeze([CONSULTATION_STATUS.PENDENTE, CONSULTATION_STATUS.AGENDADO]),
});

/**
 * Situações que EXIGEM `scheduledAt` (data de agendamento). Na criação a data é opcional; para sair de
 * "Pendente" (ou seja, depois que o item foi agendado) ela precisa estar preenchida.
 */
const SCHEDULE_REQUIRED_STATUSES = Object.freeze({
  exams: Object.freeze([EXAM_STATUS.AGENDADO, EXAM_STATUS.CONCLUIDO]),
  consultations: Object.freeze([CONSULTATION_STATUS.AGENDADO, CONSULTATION_STATUS.CONCLUIDA]),
});

/** Status somados em "reguladasCore" no dashboard (já saíram do NIR e estão com a regulação). */
const CORE_REGULATION_STATUSES = Object.freeze([AIH_STATUS.ENVIADO_AGUARDANDO_REGULACAO, AIH_STATUS.AGUARDANDO_AGENDAMENTO]);

/**
 * Fluxo da AIH ambulatorial.
 *  Automáticas (o back muda sozinho; não dá para pedir via PATCH /status):
 *    Novo sem tratativa -> Em tratativa pelo PIT STOP : ao marcar ao menos um item do checklist
 *    Em tratativa pelo PIT STOP -> Em tratativa pelo NIR : com os quatro itens do checklist marcados
 *    Em tratativa pelo NIR <-> Pronto para envio : todos os exames e consultas concluídos (e o inverso se entrar item não concluído)
 *  Devolução (única forma de ir de Em tratativa pelo NIR para Em tratativa pelo PIT STOP): POST /aihs/:id/checklist/return
 *    (permissão checklist.return). Não é transição manual: não aparece abaixo nem em PATCH /status.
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

/**
 * Transições de AUDITORIA (permissão `aihs.audit`, perfil AUDITOR / AUDITOR_MASTER): baixa direta em
 * "Cirurgia executada" quando a AIH ainda está "Novo sem tratativa", informando data da cirurgia e aviso (opcional).
 */
const AUDIT_STATUS_TRANSITIONS = Object.freeze({
  [AIH_STATUS.NOVO_SEM_TRATATIVA]: Object.freeze([AIH_STATUS.CIRURGIA_EXECUTADA]),
});

/**
 * Status finais que podem ser revertidos pela rota dedicada POST /aihs/:id/revert (permissão `aihs.revert`),
 * retornando ao `previousStatus` registrado no histórico. "AIH duplicada" e "Resolvida (urgência)" continuam irreversíveis.
 */
const REVERTIBLE_AIH_STATUSES = Object.freeze([
  AIH_STATUS.CIRURGIA_EXECUTADA,
  AIH_STATUS.CIRURGIA_CANCELADA,
  AIH_STATUS.CANCELADA,
]);

/**
 * Cirurgia. Fluxo: Pendente (liberada pelo CORE, call center ainda contatando) -> Agendada -> Realizada.
 * Cancelada sai de Pendente ou Agendada. "Remarcada" NÃO se pede por PATCH: nasce em POST /surgeries/:id/reschedule,
 * que fecha a cirurgia antiga como Remarcada e cria a nova como Agendada (a data antiga fica registrada).
 */
const SURGERY_STATUS_TRANSITIONS = Object.freeze({
  [SURGERY_STATUS.PENDENTE]: Object.freeze([SURGERY_STATUS.AGENDADA, SURGERY_STATUS.CANCELADA]),
  [SURGERY_STATUS.AGENDADA]: Object.freeze([SURGERY_STATUS.REALIZADA, SURGERY_STATUS.CANCELADA]),
  [SURGERY_STATUS.REALIZADA]: Object.freeze([]),
  [SURGERY_STATUS.CANCELADA]: Object.freeze([]),
  [SURGERY_STATUS.REMARCADA]: Object.freeze([]),
});

/** Só pode haver UMA cirurgia ativa (Pendente ou Agendada) por AIH; as demais são histórico. */
const SURGERY_ACTIVE_STATUSES = Object.freeze([SURGERY_STATUS.PENDENTE, SURGERY_STATUS.AGENDADA]);

/** Estes status exigem dados de agendamento preenchidos (Agendada: data e hora; Realizada: data). */
const SURGERY_SCHEDULE_REQUIRED_STATUSES = Object.freeze([SURGERY_STATUS.AGENDADA, SURGERY_STATUS.REALIZADA]);

/** Em cirurgia já encerrada (Realizada, Cancelada, Remarcada) só estes campos podem mudar. */
const SURGERY_CLOSED_EDITABLE_FIELDS = Object.freeze(['surgicalNotice', 'notes']);

/** A cirurgia só pode ser registrada depois que a regulação liberou a AIH. Para liberar outros status, edite aqui. */
const SURGERY_ALLOWED_AIH_STATUSES = Object.freeze([AIH_STATUS.AGUARDANDO_AGENDAMENTO, AIH_STATUS.AGENDADA]);

/**
 * Devolução do checklist ao PIT STOP (POST /aihs/:id/checklist/return): só é permitida quando a AIH está num destes
 * status. Hoje apenas "Em tratativa pelo NIR"; para liberar outros status no futuro, edite aqui.
 * Esta NÃO é uma transição manual: ela não entra em MANUAL_STATUS_TRANSITIONS e não pode ser pedida por PATCH /aihs/:id/status.
 */
const CHECKLIST_RETURN_ALLOWED_AIH_STATUSES = Object.freeze([AIH_STATUS.EM_TRATATIVA_NIR]);

/** Status para onde a AIH volta quando o NIR devolve o checklist. */
const CHECKLIST_RETURN_TARGET_AIH_STATUS = AIH_STATUS.EM_TRATATIVA_PIT_STOP;

module.exports = {
  CHECKLIST_RETURN_ALLOWED_AIH_STATUSES, CHECKLIST_RETURN_TARGET_AIH_STATUS,
  SURGERY_STATUS_TRANSITIONS, SURGERY_ACTIVE_STATUSES, SURGERY_SCHEDULE_REQUIRED_STATUSES,
  SURGERY_CLOSED_EDITABLE_FIELDS, SURGERY_ALLOWED_AIH_STATUSES,
  OPEN_AIH_CRITERIA, READINESS_BLOCKING_STATUSES, SCHEDULE_REQUIRED_STATUSES, CORE_REGULATION_STATUSES,
  MANUAL_STATUS_TRANSITIONS, AUDIT_STATUS_TRANSITIONS, REVERTIBLE_AIH_STATUSES,
};