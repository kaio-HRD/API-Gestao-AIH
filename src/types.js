/**
 * Formatos de dados (JSDoc). Este arquivo só documenta; não exporta nada.
 *
 * @typedef {'Ambulatorial'|'Urgência'} Origin
 * @typedef {'Novo sem tratativa'|'Em tratativa pelo NIR'|'Pronto envio'|'Enviado ao CORE'|'Aguardando regulação'|'AIH cancelada'|'AIH duplicada'|'Resolvida (urgência)'} AihStatus
 * @typedef {'Imagem'|'Laboratorial'|'Não classificado'} ExamCategory
 * @typedef {'Pendente'|'Em acompanhamento'|'Concluído'} ExamStatus
 * @typedef {'Pendente'|'Em acompanhamento'|'Concluída'} ConsultationStatus
 * @typedef {'Exames'|'Consulta'|'Cirurgia'|'Não informado'} ContactReason
 * @typedef {'Atendeu'|'Não atendeu'|'Número inválido'|'Agendado'|'Não compareceu'} ContactOutcome
 *
 * @typedef {Object} Patient
 * @property {number} id
 * @property {string} name
 * @property {string} prontuario     chave de negócio (único)
 * @property {string|null} cpf       11 dígitos, sem máscara (a API devolve formatado); opcional, NÃO é chave
 * @property {string} birthDate      YYYY-MM-DD
 * @property {string} motherName
 *
 * @typedef {Object} Aih
 * @property {string} id             número da AIH, 11 dígitos
 * @property {number} patientId
 * @property {string} procedure
 * @property {string} procedureCode  código SIGTAP (NN.NN.NN.NNN-N)
 * @property {string} specialty      especialidade solicitante
 * @property {string} doctor         médico solicitante
 * @property {string} requestedAt    ISO 8601 (data e hora da solicitação)
 * @property {string} createdAt      ISO 8601, gerado pelo servidor
 * @property {boolean} highCost     procedimento de alto custo (procedures_hight_cost.high_cost; false se não cadastrado)
 * @property {Origin} origin
 * @property {AihStatus} status
 *
 * @typedef {Aih & {patientName: string}} AihWithPatient
 *
 * @typedef {Object} Exam
 * @property {number} id
 * @property {number} patientId
 * @property {string} name
 * @property {ExamCategory} category
 * @property {ExamStatus} status
 * @property {string|null} dueDate   YYYY-MM-DD
 * @property {string|null} notes
 *
 * @typedef {Object} Consultation
 * @property {number} id
 * @property {number} patientId
 * @property {string} specialty
 * @property {ConsultationStatus} status
 * @property {string|null} notes
 *
 * @typedef {Object} ContactAttempt
 * @property {number} id
 * @property {number} patientId
 * @property {string|null} aihId
 * @property {ContactReason} reason
 * @property {ContactOutcome} outcome
 * @property {string} notes
 * @property {string} createdAt      ISO 8601, gerado pelo servidor
 *
 * @typedef {Object} OpenAihCriteria
 * @property {Origin} origin
 * @property {AihStatus[]} excludeStatuses
 */
module.exports = {};
