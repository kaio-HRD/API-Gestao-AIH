/**
 * Formatos de dados (JSDoc). Este arquivo só documenta; não exporta nada.
 *
 * @typedef {'Ambulatorial'|'Urgência'} Origin
 * @typedef {'Novo sem tratativa'|'Em tratativa pelo PIT STOP'|'Em tratativa pelo NIR'|'Pronto para envio'|'Enviado aguardando regulação'|'Aguardando agendamento'|'Agendada'|'Cirurgia executada'|'Cirurgia cancelada'|'AIH cancelada'|'AIH duplicada'|'Resolvida (urgência)'} AihStatus
 * @typedef {'Imagem'|'Laboratorial'|'outros'} ExamCategory
 * @typedef {'Pendente'|'Agendado'|'Concluído'} ExamStatus
 * @typedef {'Pendente'|'Agendado'|'Concluída'} ConsultationStatus
 * @typedef {'Pendente'|'Agendada'|'Realizada'|'Cancelada'|'Remarcada'} SurgeryStatus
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
 * @typedef {Object} AihStatusHistoryEntry   uma linha por mudança de status (e uma na criação da AIH)
 * @property {number} id
 * @property {string} aihId
 * @property {AihStatus|null} previousStatus   null na criação
 * @property {AihStatus} status                status em que a AIH entrou
 * @property {string} changedAt                ISO 8601
 * @property {{id: string, name: string}|null} changedBy   usuário logado; null em sync/automático/registros antigos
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
 * @typedef {Object} Surgery
 * @property {number} id
 * @property {string} aihId                  cirurgias pertencem à AIH
 * @property {string|null} surgicalNotice    aviso cirúrgico (opcional)
 * @property {string|null} scheduledDate     YYYY-MM-DD (obrigatória em Agendada/Realizada)
 * @property {string|null} scheduledTime     HH:MM, 24h (obrigatória em Agendada)
 * @property {string|null} surgeon           cirurgião (opcional)
 * @property {SurgeryStatus} status
 * @property {string|null} notes
 * @property {{id: string, name: string}|null} scheduledBy   usuário logado que agendou (null enquanto Pendente)
 * @property {number|null} rescheduledFromId   id da cirurgia que esta substituiu (só em cirurgia criada por remarcação)
 *
 * @typedef {Object} SurgeryStatusHistoryEntry   uma linha por lançamento ou mudança de status da cirurgia (e remoção, se apagada por SQL)
 * @property {number} id
 * @property {number} surgeryId
 * @property {string} aihId
 * @property {SurgeryStatus|null} previousStatus   null no lançamento (criação da cirurgia)
 * @property {SurgeryStatus|'Removido'} status      status em que a cirurgia entrou
 * @property {string} changedAt                     ISO 8601
 * @property {{id: string, name: string}|null} changedBy   usuário logado que fez a ação; null em SQL manual/registros anteriores à migration 015
 *
 * @typedef {Object} ExamStatusHistoryEntry   uma linha por lançamento, mudança de status ou remoção do exame
 * @property {number} id
 * @property {number} examId
 * @property {string} aihId
 * @property {ExamStatus|null} previousStatus   null no lançamento (criação do exame)
 * @property {ExamStatus|'Removido'} status      status em que o exame entrou; 'Removido' = exame apagado (só existe no histórico)
 * @property {string} changedAt                  ISO 8601
 * @property {{id: string, name: string}|null} changedBy   usuário logado que fez a ação; null em SQL manual/registros anteriores à migration 013
 *
 * @typedef {Object} ConsultationStatusHistoryEntry   uma linha por lançamento, mudança de status ou remoção da consulta
 * @property {number} id
 * @property {number} consultationId
 * @property {string} aihId
 * @property {ConsultationStatus|null} previousStatus   null no lançamento (criação da consulta)
 * @property {ConsultationStatus|'Removido'} status      status em que a consulta entrou; 'Removido' = consulta apagada (só existe no histórico)
 * @property {string} changedAt                          ISO 8601
 * @property {{id: string, name: string}|null} changedBy   usuário logado que fez a ação; null em SQL manual/registros anteriores à migration 013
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
 * @property {boolean} field22                campo 22 (coluna fild_22)
 * @property {boolean} opme                   OPME
 * @property {boolean} personalDocument       documento pessoal
 * @property {string} createdAt
 * @property {string} updatedAt
 *
 * @typedef {'requiredField'|'field22'|'opme'|'personalDocument'} ChecklistItemName
 *
 * @typedef {Object} ChecklistReturn   devolução do checklist ao PIT STOP pelo NIR (uma rodada; nunca é apagada nem sobrescrita)
 * @property {number} id
 * @property {string} aihId
 * @property {string} returnedAt                    ISO 8601, gerado pelo servidor
 * @property {{id: string, name: string}|null} returnedBy   quem devolveu (usuário logado)
 * @property {string|null} reason                   motivo geral (opcional)
 * @property {string|null} resolvedAt               null = devolução aberta; preenchido quando o PIT STOP reenvia os quatro itens
 * @property {{item: ChecklistItemName, note: string|null}[]} items   itens devolvidos, na ordem canônica do checklist
 *
 * @typedef {Object} Role
 * @property {number} id
 * @property {string} code           TI | ACESSO_TOTAL | PITSTOP | CALLCENTER | NIR | AUDITOR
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
 * @typedef {Object} SchedulingItem   item de agendamento do MV (ITEM_AGENDAMENTO): exame de imagem (I) ou ambulatório (A)
 * @property {number} code           CD_ITEM_AGENDAMENTO
 * @property {string} name           DS_ITEM_AGENDAMENTO
 * @property {'I'|'A'} type          TP_ITEM
 * @property {boolean} active        false: deixou de vir do MV
 *
 * @typedef {Object} Procedure   procedimento SIGTAP (procedures_hight_cost)
 * @property {number} id
 * @property {string} procedureCode  NN.NN.NN.NNN-N
 * @property {string} procedure      nome
 * @property {boolean} highCost      alto custo (false ao ser cadastrado pela AIH; quem marca é POST/PATCH /procedures)
 * @property {string} createdAt      ISO 8601
 * @property {string} updatedAt      ISO 8601
 *
 * @typedef {Object} OpenAihCriteria
 * @property {Origin} origin
 * @property {AihStatus[]} excludeStatuses
 */
module.exports = {};