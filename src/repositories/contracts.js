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
 * @property {(q: {filters: {search?: string, status?: string, procedure?: string, specialty?: string, highCost?: boolean, origin?: string, createdFrom?: string, createdTo?: string}, sort: {field: string, dir: 'asc'|'desc'}, page: number, pageSize: number}) => Promise<{items: import('../types').AihWithPatient[], total: number}>} findAll
 * @property {(id: string) => Promise<import('../types').Aih|null>} findById
 * @property {(patientId: number) => Promise<import('../types').Aih[]>} findByPatient   mais recentes primeiro
 * @property {(aih: import('../types').Aih) => Promise<import('../types').Aih>} create
 * @property {(id: string, status: string) => Promise<import('../types').Aih|null>} updateStatus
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
 * @property {(data: Omit<import('../types').Exam, 'id'>) => Promise<import('../types').Exam>} create
 * @property {(id: number, patch: Partial<import('../types').Exam>) => Promise<import('../types').Exam|null>} update
 * @property {(id: number) => Promise<boolean>} remove
 *
 * @typedef {Object} ConsultationRepository   consultas pertencem à AIH (aihId)
 * @property {(id: number) => Promise<import('../types').Consultation|null>} findById
 * @property {(aihId: string) => Promise<import('../types').Consultation[]>} findByAih
 * @property {(aihIds: string[]) => Promise<import('../types').Consultation[]>} findByAihIds
 * @property {(aihId: string, statuses?: string[]) => Promise<number>} count
 * @property {(data: Omit<import('../types').Consultation, 'id'>) => Promise<import('../types').Consultation>} create
 * @property {(id: number, patch: Partial<import('../types').Consultation>) => Promise<import('../types').Consultation|null>} update
 * @property {(id: number) => Promise<boolean>} remove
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
 * @property {(aihId: string, data: Omit<import('../types').ChecklistAih, 'id'|'aihId'|'createdAt'|'updatedAt'>) => Promise<import('../types').ChecklistAih>} upsert   cria ou substitui o checklist da AIH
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
 */

/** Métodos exigidos por repositório (usado para validar as implementações no boot). */
const CONTRACT_METHODS = Object.freeze({
  patientRepository: ['findAll', 'findById'],
  aihRepository: [
    'findAll', 'findById', 'findByPatient', 'create', 'updateStatus',
    'countByStatus', 'listOpenIds', 'listDuplicateKeys', 'findOpenByPatientAndProcedure',
  ],
  examRepository: ['findById', 'findByAih', 'findByAihIds', 'count', 'countByCategory', 'create', 'update', 'remove'],
  consultationRepository: ['findById', 'findByAih', 'findByAihIds', 'count', 'create', 'update', 'remove'],
  contactRepository: ['findById', 'findByAih', 'countByReason', 'createWithinLimit', 'update', 'remove'],
  checklistRepository: ['findByAih', 'upsert'],
  userRepository: ['findById', 'findAuthById', 'findAuthByUsername', 'findAll', 'create', 'update', 'setPassword', 'touchLogin'],
  roleRepository: ['findAll', 'findById', 'listPermissions', 'setPermissions'],
});

module.exports = { CONTRACT_METHODS };
