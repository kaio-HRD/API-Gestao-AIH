/**
 * CONTRATO dos repositórios. As implementações memory/ e postgres/ expõem exatamente
 * estes métodos; os services só conhecem este contrato. Todos os métodos são async.
 * Tipos de dados: ver src/types.js.
 *
 * @typedef {Object} PatientRepository
 * @property {(q: {search?: string, page: number, pageSize: number}) => Promise<{items: import('../types').Patient[], total: number}>} findAll
 * @property {(id: number) => Promise<import('../types').Patient|null>} findById
 *
 * @typedef {Object} AihRepository
 * @property {(q: {filters: {search?: string, status?: string, procedure?: string, specialty?: string, highCost?: boolean, origin?: string, createdFrom?: string, createdTo?: string, requestedFrom?: string, requestedTo?: string}, sort: {field: string, dir: 'asc'|'desc'}, page: number, pageSize: number}) => Promise<{items: import('../types').AihWithPatient[], total: number}>} findAll
 * @property {(id: string) => Promise<import('../types').Aih|null>} findById
 * @property {(patientId: number) => Promise<import('../types').Aih[]>} findByPatient   mais recentes primeiro
 * @property {(aih: import('../types').Aih, actor?: {id: string|number, name: string}|null) => Promise<import('../types').Aih>} create   `actor` = usuário logado (responsável no histórico de status)
 * @property {(id: string, status: string, actor?: {id: string|number, name: string}|null) => Promise<import('../types').Aih|null>} updateStatus   grava o histórico de status (Postgres: trigger)
 * @property {(id: string, status: string, surgery: {scheduledDate: string, surgicalNotice: string|null}, actor?: {id: string|number, name: string}|null) => Promise<import('../types').Aih|null>} completeByAudit   atômico: muda o status da AIH e grava a cirurgia Realizada em surgeries
 * @property {(aihId: string) => Promise<import('../types').AihStatusHistoryEntry[]>} findStatusHistory   do mais antigo para o mais novo
 * @property {() => Promise<{status: string, count: number}[]>} countByStatus
 * @property {(criteria: import('../types').OpenAihCriteria) => Promise<string[]>} listOpenIds   números das AIHs "abertas"
 * @property {(criteria: import('../types').OpenAihCriteria) => Promise<{patientId: number, procedureCode: string}[]>} listDuplicateKeys   pares com 2+ AIHs abertas
 * @property {(patientId: number, procedureCode: string, criteria: import('../types').OpenAihCriteria) => Promise<import('../types').Aih[]>} findOpenByPatientAndProcedure
 *
 * @typedef {Object} ExamRepository   exames pertencem à AIH (aihId)
 * @property {(id: number) => Promise<import('../types').Exam|null>} findById
 * @property {(aihId: string, f?: {category?: string, status?: string}) => Promise<import('../types').Exam[]>} findByAih
 * @property {(aihIds: string[]) => Promise<import('../types').Exam[]>} findByAihIds
 * @property {(aihId: string, statuses?: string[]) => Promise<number>} count
 * @property {(q: {status: string, aihIds: string[]}) => Promise<{category: string, count: number}[]>} countByCategory
 * @property {(data: Omit<import('../types').Exam, 'id'>, actor?: {id: string|number, name: string}|null) => Promise<import('../types').Exam>} create   `actor` = usuário logado (responsável no histórico de status)
 * @property {(id: number, patch: Partial<import('../types').Exam>, actor?: {id: string|number, name: string}|null) => Promise<import('../types').Exam|null>} update   mudança de status grava o histórico (Postgres: trigger)
 * @property {(id: number, actor?: {id: string|number, name: string}|null) => Promise<boolean>} remove   grava no histórico a linha 'Removido'
 * @property {(examId: number) => Promise<import('../types').ExamStatusHistoryEntry[]>} findStatusHistory   do mais antigo para o mais novo; continua existindo depois que o exame é removido
 *
 * @typedef {Object} ConsultationRepository   consultas pertencem à AIH (aihId)
 * @property {(id: number) => Promise<import('../types').Consultation|null>} findById
 * @property {(aihId: string) => Promise<import('../types').Consultation[]>} findByAih
 * @property {(aihIds: string[]) => Promise<import('../types').Consultation[]>} findByAihIds
 * @property {(aihId: string, statuses?: string[]) => Promise<number>} count
 * @property {(q: {status: string, aihIds: string[]}) => Promise<{specialty: string, count: number}[]>} countBySpecialty
 * @property {(data: Omit<import('../types').Consultation, 'id'>, actor?: {id: string|number, name: string}|null) => Promise<import('../types').Consultation>} create   `actor` = usuário logado (responsável no histórico de status)
 * @property {(id: number, patch: Partial<import('../types').Consultation>, actor?: {id: string|number, name: string}|null) => Promise<import('../types').Consultation|null>} update   mudança de status grava o histórico (Postgres: trigger)
 * @property {(id: number, actor?: {id: string|number, name: string}|null) => Promise<boolean>} remove   grava no histórico a linha 'Removido'
 * @property {(consultationId: number) => Promise<import('../types').ConsultationStatusHistoryEntry[]>} findStatusHistory   do mais antigo para o mais novo; continua existindo depois que a consulta é removida
 *
 * @typedef {Object} SurgeryRepository   cirurgias pertencem à AIH (aihId); uma AIH pode ter várias (histórico), só uma ativa
 * @property {(id: number) => Promise<import('../types').Surgery|null>} findById
 * @property {(aihId: string) => Promise<import('../types').Surgery[]>} findByAih   do mais antigo para o mais novo
 * @property {(data: Omit<import('../types').Surgery, 'id'>, actor?: {id: string|number, name: string}|null) => Promise<import('../types').Surgery>} create   `actor` = usuário logado (responsável no histórico de status); no Postgres lança erro com code 23505 se a AIH já tem cirurgia ativa (índice parcial)
 * @property {(id: number, patch: Partial<Omit<import('../types').Surgery, 'id'|'aihId'>>, actor?: {id: string|number, name: string}|null) => Promise<import('../types').Surgery|null>} update   mudança de status grava o histórico (Postgres: trigger)
 * @property {(id: number, data: Omit<import('../types').Surgery, 'id'|'aihId'|'status'|'rescheduledFromId'>, actor?: {id: string|number, name: string}|null) => Promise<{previous: import('../types').Surgery, created: import('../types').Surgery}|null>} reschedule   atômico: a cirurgia `id` (só se estiver Agendada) vira Remarcada e a nova entra como Agendada; null se `id` não está Agendada; as duas mudanças entram no histórico de status
 * @property {(surgeryId: number) => Promise<import('../types').SurgeryStatusHistoryEntry[]>} findStatusHistory   do mais antigo para o mais novo
 *
 * @typedef {Object} ContactRepository   contatos pertencem à AIH (aihId)
 * @property {(id: number) => Promise<import('../types').ContactAttempt|null>} findById
 * @property {(aihId: string) => Promise<import('../types').ContactAttempt[]>} findByAih   mais recentes primeiro
 * @property {(aihId: string) => Promise<{reason: string, count: number}[]>} countByReason
 * @property {(data: Omit<import('../types').ContactAttempt, 'id'>, rule: {limit: number|null}) => Promise<{created: import('../types').ContactAttempt|null, used: number}>} createWithinLimit   conta e insere de forma atômica (por AIH e motivo); created = null se o limite já foi atingido; used = tentativas ANTES da inclusão
 * @property {(id: number, patch: {outcome?: string, notes?: string}) => Promise<import('../types').ContactAttempt|null>} update
 * @property {(id: number) => Promise<boolean>} remove
 *
 * @typedef {Object} ChecklistRepository   checklist (pit-stop): um por AIH
 * @property {(aihId: string) => Promise<import('../types').ChecklistAih|null>} findByAih
 * @property {(aihId: string, data: Omit<import('../types').ChecklistAih, 'id'|'aihId'|'createdAt'|'updatedAt'>) => Promise<import('../types').ChecklistAih>} upsert   cria ou substitui o checklist da AIH; com os quatro itens true, encerra (resolved_at) a devolução aberta, de forma atômica
 * @property {(aihId: string) => Promise<import('../types').ChecklistReturn|null>} findOpenReturn   devolução aberta (resolvedAt null) ou null
 * @property {(aihId: string) => Promise<import('../types').ChecklistReturn[]>} findReturns   todas as rodadas, da mais recente para a mais antiga
 * @property {(aihId: string, data: {reason: string|null, items: {item: import('../types').ChecklistItemName, note: string|null}[]}, actor: {id: string|number, name: string}, rule: {allowedStatuses: readonly string[], toStatus: string}) => Promise<{created: import('../types').ChecklistReturn, transition: {aihId: string, from: string, to: string}}|{created: null, blocked: {code: 'SEM_AIH'|'SEM_CHECKLIST'|'DEVOLUCAO_ABERTA'|'STATUS'|'ITENS'}}>} createReturn
 *   devolve o checklist de forma atômica: confere as regras (utils/checklistReturn.evaluateReturn) com a AIH e o checklist travados; se passar, grava a devolução e os itens, desmarca (false) os itens devolvidos,
 *   muda a AIH para `rule.toStatus` e registra `actor` no histórico de status. Se alguma regra falhar, nada é gravado e volta `blocked` (o service converte em erro HTTP)
 *
 * @typedef {Object} UserRepository   usuários (login). `findAuth*` incluem passwordHash e as permissões do perfil
 * @property {(id: number) => Promise<import('../types').User|null>} findById
 * @property {(id: number) => Promise<import('../types').AuthUser|null>} findAuthById
 * @property {(username: string) => Promise<import('../types').AuthUser|null>} findAuthByUsername   sem diferenciar maiúsculas
 * @property {(q?: {search?: string, roleId?: number, active?: boolean, maxLevel?: number}) => Promise<import('../types').User[]>} findAll
 * @property {(data: {name: string, username: string, passwordHash: string, roleId: number, createdBy?: number}) => Promise<import('../types').User>} create   lança erro com code 23505 se o username já existe
 * @property {(id: number, patch: {name?: string, roleId?: number, active?: boolean}, opts?: {lastActiveRole?: string}) => Promise<{user: import('../types').User|null, blocked: boolean}>} update   com lastActiveRole, atômico: blocked = true se deixaria o perfil sem usuário ativo
 * @property {(id: number, passwordHash: string, mustChangePassword: boolean) => Promise<boolean>} setPassword
 * @property {(id: number) => Promise<void>} touchLogin
 *
 * @typedef {Object} RoleRepository   perfis e suas permissões
 * @property {() => Promise<import('../types').Role[]>} findAll   maior level primeiro
 * @property {(id: number) => Promise<import('../types').Role|null>} findById
 * @property {() => Promise<{id: number, code: string, description: string}[]>} listPermissions
 * @property {(roleId: number, codes: string[]) => Promise<import('../types').Role|null>} setPermissions   substitui as permissões do perfil
 *
 * @typedef {Object} ProcedureRepository   procedimentos SIGTAP (tabela procedures_hight_cost); alimentada pelas AIHs e por POST /procedures
 * @property {(f?: {highCost?: boolean, search?: string}) => Promise<import('../types').Procedure[]>} findAll   por nome; search ignora acento e, se só tiver números/pontuação, também acha o código
 * @property {(code: string) => Promise<import('../types').Procedure|null>} findByCode   código já normalizado (NN.NN.NN.NNN-N)
 * @property {(data: {procedureCode: string, procedure: string, highCost: boolean}) => Promise<import('../types').Procedure>} create   lança erro com code 23505 se o código já existe
 * @property {(id: number, patch: {procedure?: string, highCost?: boolean}) => Promise<import('../types').Procedure|null>} update
 *
 * @typedef {Object} SchedulingItemRepository   itens de agendamento do MV (opções do front; alimentados pelo sync Oracle)
 * @property {(f?: {type?: 'I'|'A', active?: boolean, search?: string}) => Promise<import('../types').SchedulingItem[]>} findAll   por nome; search ignora acento e também acha o código
 * @property {(items: import('../types').SchedulingItem[]) => Promise<{inserted: number, updated: number, deactivated: number}>} syncAll   upsert por code (sem códigos repetidos) e desativa os ativos que não vieram
 */

/** Métodos exigidos por repositório (usado para validar as implementações no boot). */
const CONTRACT_METHODS = Object.freeze({
  patientRepository: ['findAll', 'findById'],
  aihRepository: [
    'findAll', 'findById', 'findByPatient', 'create', 'updateStatus', 'completeByAudit',
    'revertStatus', 'findReverts', 'findStatusHistory',
    'countByStatus', 'listOpenIds', 'listDuplicateKeys', 'findOpenByPatientAndProcedure',
  ],
  examRepository: ['findById', 'findByAih', 'findByAihIds', 'count', 'countByCategory', 'create', 'update', 'remove', 'findStatusHistory'],
  consultationRepository: ['findById', 'findByAih', 'findByAihIds', 'count', 'countBySpecialty', 'create', 'update', 'remove', 'findStatusHistory'],
  surgeryRepository: ['findById', 'findByAih', 'create', 'update', 'reschedule', 'findStatusHistory'],
  contactRepository: ['findById', 'findByAih', 'countByReason', 'createWithinLimit', 'update', 'remove'],
  checklistRepository: ['findByAih', 'upsert', 'findOpenReturn', 'findReturns', 'createReturn'],
  userRepository: ['findById', 'findAuthById', 'findAuthByUsername', 'findAll', 'create', 'update', 'setPassword', 'touchLogin'],
  roleRepository: ['findAll', 'findById', 'listPermissions', 'setPermissions'],
  schedulingItemRepository: ['findAll', 'syncAll'],
  procedureRepository: ['findAll', 'findByCode', 'create', 'update'],
});

module.exports = { CONTRACT_METHODS };