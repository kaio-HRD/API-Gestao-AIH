/**
 * Formatos de dados (JSDoc). Este arquivo só documenta; não exporta nada.
 *
 * @typedef {'Ambulatorial'|'Urgência'} Origin
 * @typedef {'Novo sem tratativa'|'Em tratativa pelo PIT STOP'|'Em tratativa pelo NIR'|'Pronto para envio'|'Enviado aguardando regulação'|'Aguardando agendamento'|'Agendada'|'Cirurgia executada'|'Cirurgia cancelada'|'AIH cancelada'|'AIH duplicada'|'Resolvida (urgência)'} AihStatus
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
 * @property {string} aihId          exames pertencem à AIH
 * @property {string} name
 * @property {ExamCategory} category
 * @property {ExamStatus} status
 * @property {string|null} scheduledAt   data e hora do agendamento, ISO 8601 UTC (obrigatória fora de "Pendente")
 * @property {string|null} notes
 *
 * @typedef {Object} Consultation
 * @property {number} id
 * @property {string} aihId          consultas pertencem à AIH
 * @property {string} specialty
 * @property {ConsultationStatus} status
 * @property {string|null} scheduledAt   data de agendamento, YYYY-MM-DD (obrigatória fora de "Pendente")
 * @property {string|null} notes
 *
 * @typedef {Object} ContactAttempt
 * @property {number} id
 * @property {string} aihId          contatos pertencem à AIH (o limite de tentativas é por AIH e motivo)
 * @property {ContactReason} reason
 * @property {ContactOutcome} outcome
 * @property {string} notes
 * @property {string} createdAt      ISO 8601, gerado pelo servidor
 * @property {{id: string, name: string}|null} operator   quem registrou (usuário logado); null em registros antigos
 *
 * @typedef {Object} ChecklistAih      checklist (pit-stop) da AIH; um por AIH
 * @property {number} id
 * @property {string} aihId
 * @property {boolean} requiredField          campos obrigatórios da AIH preenchidos (coluna required_fild)
 * @property {string} requiredFieldObs
 * @property {boolean} field22                campo 22 (coluna fild_22)
 * @property {string} field22Obs
 * @property {boolean} opme                   OPME
 * @property {string} opmeObs
 * @property {boolean} personalDocument       documento pessoal
 * @property {string} personalDocumentObs
 * @property {string} createdAt
 * @property {string} updatedAt
 *
 * @typedef {Object} Role
 * @property {number} id
 * @property {string} code           TI | ACESSO_TOTAL | PITSTOP | CALLCENTER | NIR
 * @property {string} name
 * @property {string|null} description
 * @property {number} level          hierarquia: só gerencia usuários de perfil com level <= ao seu
 * @property {boolean} isSystem
 * @property {string[]} permissions  códigos (ex.: exams.write)
 *
 * @typedef {Object} User
 * @property {number} id
 * @property {string} name
 * @property {string} username
 * @property {{id: number, code: string, name: string, level: number}} role
 * @property {boolean} active
 * @property {boolean} mustChangePassword
 * @property {string|null} lastLoginAt
 * @property {string} createdAt
 *
 * @typedef {User & {passwordHash: string, permissions: string[]}} AuthUser
 *
 * @typedef {Object} OpenAihCriteria
 * @property {Origin} origin
 * @property {AihStatus[]} excludeStatuses
 */
module.exports = {};
