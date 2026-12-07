// Armazenamento em memória compartilhado pelos repositórios (substitui as tabelas).
// Reinicia a cada restart do servidor. No Postgres, isto some: cada repositório consulta o banco.
const seed = require('./seed');

const clone = (v) => structuredClone(v);

const store = {
  patients: clone(seed.patients),
  aihs: clone(seed.aihs),
  exams: clone(seed.exams),
  consultations: clone(seed.consultations),
  surgeries: [], // cirurgias começam vazias (sem seed)
  surgeryStatusHistory: [], // no Postgres: tabela surgery_status_history + trigger
  contacts: clone(seed.contacts),
  checklists: clone(seed.checklists),
  // Devoluções do checklist ao PIT STOP (no Postgres: tabelas checklist_returns e checklist_return_items). Nunca são apagadas.
  checklistReturns: [], // { id, aihId, reason, returnedBy, returnedAt, resolvedAt }
  checklistReturnItems: [], // { returnId, item, note }
  schedulingItems: clone(seed.schedulingItems),
  // Tabela procedures_hight_cost (no Postgres: alimentada pelas AIHs e por POST /procedures)
  procedures: seed.procedures.map((p, i) => ({
    id: i + 1, ...p, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  })),
  // Histórico de status da AIH (no Postgres: tabela aih_status_history + trigger). Cada AIH do seed entra com o status atual.
  statusHistory: seed.aihs.map((a, i) => ({
    id: i + 1, aihId: a.id, previousStatus: null, status: a.status, changedAt: a.createdAt, changedBy: null,
  })),
  aihReverts: [],
  // Histórico de status de exames e consultas (no Postgres: tabelas exam_status_history / consultation_status_history
  // + triggers). Cada item do seed entra com o status atual, sem responsável. Não perde as linhas do item removido.
  examStatusHistory: seed.exams.map((e, i) => ({
    id: i + 1, examId: e.id, aihId: e.aihId, previousStatus: null, status: e.status, changedAt: new Date().toISOString(), changedBy: null,
  })),
  consultationStatusHistory: seed.consultations.map((c, i) => ({
    id: i + 1, consultationId: c.id, aihId: c.aihId, previousStatus: null, status: c.status, changedAt: new Date().toISOString(), changedBy: null,
  })),
};

const counters = {};
for (const table of [
  'patients', 'exams', 'consultations', 'surgeries', 'contacts', 'checklists', 'checklistReturns',
  'statusHistory', 'aihReverts', 'procedures', 'examStatusHistory', 'consultationStatusHistory', 'surgeryStatusHistory',
]) {
  counters[table] = Math.max(0, ...store[table].map((r) => r.id));
}

/** Equivalente ao SERIAL do Postgres. */
store.nextId = (table) => {
  counters[table] += 1;
  return counters[table];
};
store.clone = clone;

module.exports = store;
