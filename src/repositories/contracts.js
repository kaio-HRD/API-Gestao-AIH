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
 * @property {(criteria: import('../types').OpenAihCriteria) => Promise<number[]>} distinctPatientIds   pacientes com AIH "aberta"
 * @property {(criteria: import('../types').OpenAihCriteria) => Promise<{patientId: number, procedureCode: string}[]>} listDuplicateKeys   pares com 2+ AIHs abertas
 * @property {(patientId: number, procedureCode: string, criteria: import('../types').OpenAihCriteria) => Promise<import('../types').Aih[]>} findOpenByPatientAndProcedure
 *
 * @typedef {Object} ExamRepository
 * @property {(id: number) => Promise<import('../types').Exam|null>} findById
 * @property {(patientId: number, f?: {category?: string, status?: string}) => Promise<import('../types').Exam[]>} findByPatient
 * @property {(patientId: number, statuses?: string[]) => Promise<number>} count
 * @property {(q: {status: string, patientIds: number[]}) => Promise<{category: string, count: number}[]>} countByCategory
 * @property {(data: Omit<import('../types').Exam, 'id'>) => Promise<import('../types').Exam>} create
 * @property {(id: number, patch: Partial<import('../types').Exam>) => Promise<import('../types').Exam|null>} update
 * @property {(id: number) => Promise<boolean>} remove
 *
 * @typedef {Object} ConsultationRepository
 * @property {(id: number) => Promise<import('../types').Consultation|null>} findById
 * @property {(patientId: number) => Promise<import('../types').Consultation[]>} findByPatient
 * @property {(patientId: number, statuses?: string[]) => Promise<number>} count
 * @property {(data: Omit<import('../types').Consultation, 'id'>) => Promise<import('../types').Consultation>} create
 * @property {(id: number, patch: Partial<import('../types').Consultation>) => Promise<import('../types').Consultation|null>} update
 *
 * @typedef {Object} ContactRepository
 * @property {(patientId: number) => Promise<import('../types').ContactAttempt[]>} findByPatient   mais recentes primeiro
 * @property {(patientId: number) => Promise<{reason: string, count: number}[]>} countByReason
 * @property {(data: Omit<import('../types').ContactAttempt, 'id'>) => Promise<import('../types').ContactAttempt>} create
 */

/** Métodos exigidos por repositório (usado para validar as implementações no boot). */
const CONTRACT_METHODS = Object.freeze({
  patientRepository: ['findAll', 'findById'],
  aihRepository: [
    'findAll', 'findById', 'findByPatient', 'create', 'updateStatus',
    'countByStatus', 'distinctPatientIds', 'listDuplicateKeys', 'findOpenByPatientAndProcedure',
  ],
  examRepository: ['findById', 'findByPatient', 'count', 'countByCategory', 'create', 'update', 'remove'],
  consultationRepository: ['findById', 'findByPatient', 'count', 'create', 'update'],
  contactRepository: ['findByPatient', 'countByReason', 'create'],
});

module.exports = { CONTRACT_METHODS };
