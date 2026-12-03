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

const ORIGIN = Object.freeze({ AMBULATORIAL: 'Ambulatorial', URGENCIA: 'Urgência', INTERNAÇÃO: 'Internação' });

const EXAM_CATEGORY = Object.freeze({
  IMAGEM: 'Imagem',
  LABORATORIAL: 'Laboratorial',
  OUTROS: 'outros',
});

const EXAM_STATUS = Object.freeze({
  PENDENTE: 'Pendente',
  EM_ACOMPANHAMENTO: 'Em acompanhamento',
  CONCLUIDO: 'Concluído',
});

const CONSULTATION_STATUS = Object.freeze({
  PENDENTE: 'Pendente',
  EM_ACOMPANHAMENTO: 'Em acompanhamento',
  CONCLUIDA: 'Concluída',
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

const values = (o) => Object.freeze(Object.values(o));

module.exports = {
  AIH_STATUS,
  ORIGIN,
  EXAM_CATEGORY,
  EXAM_STATUS,
  CONSULTATION_STATUS,
  CONTACT_REASON,
  CONTACT_OUTCOME,
  AIH_STATUS_VALUES: values(AIH_STATUS),
  ORIGIN_VALUES: values(ORIGIN),
  EXAM_CATEGORY_VALUES: values(EXAM_CATEGORY),
  EXAM_STATUS_VALUES: values(EXAM_STATUS),
  CONSULTATION_STATUS_VALUES: values(CONSULTATION_STATUS),
  CONTACT_REASON_VALUES: values(CONTACT_REASON),
  CONTACT_OUTCOME_VALUES: values(CONTACT_OUTCOME),
};
