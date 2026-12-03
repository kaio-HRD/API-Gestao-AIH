// Armazenamento em memória compartilhado pelos repositórios (substitui as tabelas).
// Reinicia a cada restart do servidor. No Postgres, isto some: cada repositório consulta o banco.
const seed = require('./seed');

const clone = (v) => structuredClone(v);

const store = {
  patients: clone(seed.patients),
  aihs: clone(seed.aihs),
  exams: clone(seed.exams),
  consultations: clone(seed.consultations),
  contacts: clone(seed.contacts),
  checklists: clone(seed.checklists),
};

const counters = {};
for (const table of ['patients', 'exams', 'consultations', 'contacts', 'checklists']) {
  counters[table] = Math.max(0, ...store[table].map((r) => r.id));
}

/** Equivalente ao SERIAL do Postgres. */
store.nextId = (table) => {
  counters[table] += 1;
  return counters[table];
};
store.clone = clone;

module.exports = store;
