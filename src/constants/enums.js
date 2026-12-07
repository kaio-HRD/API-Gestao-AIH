/** Enums centralizados: reaproveitados pelos schemas Zod, services e lookups. */

const AIH_STATUS = Object.freeze({
  NOVO_SEM_TRATATIVA: 'Novo sem tratativa',
  EM_TRATATIVA_PIT_STOP: 'Em tratativa pelo PIT STOP',
  EM_TRATATIVA_NIR: 'Em tratativa pelo NIR',
  PRONTO_ENVIO: 'Pronto para envio',
  ENVIADO_AGUARDANDO_REGULACAO: 'Enviado aguardando regulação',
  AGUARDANDO_AGENDAMENTO: 'Aguardando agendamento',
  AGENDADA: 'Agendada',
  CIRURGIA_EXECUTADA: 'Cirurgia executada',
  CIRURGIA_CANCELADA: 'Cirurgia cancelada',
  CANCELADA: 'AIH cancelada',
  DUPLICADA: 'AIH duplicada',
  RESOLVIDA_URGENCIA: 'Resolvida (urgência)',
});

// Cirurgia (agendamento da cirurgia depois da liberação da regulação/CORE).
// Remarcada = a cirurgia antiga que foi substituída por uma nova (POST /surgeries/:id/reschedule).
const SURGERY_STATUS = Object.freeze({
  PENDENTE: 'Pendente',
  AGENDADA: 'Agendada',
  REALIZADA: 'Realizada',
  CANCELADA: 'Cancelada',
  REMARCADA: 'Remarcada',
});

const ORIGIN = Object.freeze({ AMBULATORIAL: 'Ambulatorial', URGENCIA: 'Urgência', INTERNAÇÃO: 'Internação' });

const EXAM_CATEGORY = Object.freeze({
  IMAGEM: 'Imagem',
  LABORATORIAL: 'Laboratorial',
  OUTROS: 'outros',
});

const EXAM_STATUS = Object.freeze({
  PENDENTE: 'Pendente',
  AGENDADO: 'Agendado',
  CONCLUIDO: 'Concluído',
});

const CONSULTATION_STATUS = Object.freeze({
  PENDENTE: 'Pendente',
  AGENDADO: 'Agendado',
  CONCLUIDA: 'Concluída',
});

/**
 * Marcador gravado nos históricos de exame e de consulta quando o item é APAGADO (última linha do histórico).
 * Não é um status do item (não entra em EXAM_STATUS nem em CONSULTATION_STATUS): só existe nas tabelas de histórico.
 */
const STATUS_HISTORY_REMOVED = 'Removido';

/**
 * Itens do checklist do PIT STOP (nomes da API). No banco as colunas se chamam required_field, field_22, opme e
 * personal_document; o CHECK de checklist_return_items usa exatamente estes valores. A ordem aqui é a ordem canônica
 * de exibição dos itens devolvidos.
 */
const CHECKLIST_ITEM = Object.freeze({
  REQUIRED_FIELD: 'requiredField',
  FIELD_22: 'field22',
  OPME: 'opme',
  PERSONAL_DOCUMENT: 'personalDocument',
});

const CONTACT_REASON = Object.freeze({
  EXAMES: 'Exames',
  CONSULTA: 'Consulta',
  CIRURGIA: 'Cirurgia',
  NAO_INFORMADO: 'Não informado',
});

const CONTACT_OUTCOME = Object.freeze({
  ATENDEU: 'Atendeu',
  NAO_ATENDEU: 'Não atendeu',
  NUMERO_INVALIDO: 'Número inválido',
  AGENDADO: 'Agendado',
  NAO_COMPARECEU: 'Não compareceu',
});

// Tipo do item de agendamento no MV (ITEM_AGENDAMENTO.TP_ITEM)
const SCHEDULING_ITEM_TYPE = Object.freeze({ IMAGEM: 'I', AMBULATORIO: 'A' });
const SCHEDULING_ITEM_TYPE_LABEL = Object.freeze({ I: 'Imagem', A: 'Ambulatório' });

const values = (o) => Object.freeze(Object.values(o));

module.exports = {
  AIH_STATUS,
  ORIGIN,
  EXAM_CATEGORY,
  EXAM_STATUS,
  CONSULTATION_STATUS,
  SURGERY_STATUS,
  STATUS_HISTORY_REMOVED,
  CHECKLIST_ITEM,
  CONTACT_REASON,
  CONTACT_OUTCOME,
  SCHEDULING_ITEM_TYPE,
  SCHEDULING_ITEM_TYPE_LABEL,
  AIH_STATUS_VALUES: values(AIH_STATUS),
  ORIGIN_VALUES: values(ORIGIN),
  EXAM_CATEGORY_VALUES: values(EXAM_CATEGORY),
  EXAM_STATUS_VALUES: values(EXAM_STATUS),
  CONSULTATION_STATUS_VALUES: values(CONSULTATION_STATUS),
  SURGERY_STATUS_VALUES: values(SURGERY_STATUS),
  CHECKLIST_ITEM_VALUES: values(CHECKLIST_ITEM),
  CONTACT_REASON_VALUES: values(CONTACT_REASON),
  CONTACT_OUTCOME_VALUES: values(CONTACT_OUTCOME),
  SCHEDULING_ITEM_TYPE_VALUES: values(SCHEDULING_ITEM_TYPE),
};
