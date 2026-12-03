// Gera db/seed.sql a partir do seed em memória, para os dois nunca divergirem.
// Uso: npm run db:seed-sql
const fs = require('node:fs');
const path = require('node:path');
const seed = require('../src/repositories/memory/seed');

const q = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return `'${String(v).replace(/'/g, "''")}'`;
};

const TABLES = [
  { table: 'patients', rows: seed.patients, cols: { id: 'id', prontuario: 'prontuario', name: 'name', cpf: 'cpf', birth_date: 'birthDate', mother_name: 'motherName' }, serial: true },
  { table: 'procedures_hight_cost', rows: seed.procedures, cols: { procedure_code: 'procedureCode', procedure: 'procedure', high_cost: 'highCost' } },
  { table: 'aihs', rows: seed.aihs, cols: { id: 'id', patient_id: 'patientId', procedure: 'procedure', procedure_code: 'procedureCode', specialty: 'specialty', doctor: 'doctor', requested_at: 'requestedAt', origin: 'origin', status: 'status', created_at: 'createdAt' } },
  { table: 'exams', rows: seed.exams, cols: { id: 'id', aih_id: 'aihId', name: 'name', category: 'category', status: 'status', scheduled_at: 'scheduledAt', notes: 'notes' }, serial: true },
  { table: 'consultations', rows: seed.consultations, cols: { id: 'id', aih_id: 'aihId', specialty: 'specialty', status: 'status', scheduled_at: 'scheduledAt', notes: 'notes' }, serial: true },
  { table: 'contact_attempts', rows: seed.contacts, cols: { id: 'id', aih_id: 'aihId', reason: 'reason', outcome: 'outcome', notes: 'notes', created_at: 'createdAt' }, serial: true },
  { table: 'checklist_aihs', rows: seed.checklists, cols: { id: 'id', aih_id: 'aihId', required_fild: 'requiredField', required_fild_obs: 'requiredFieldObs', fild_22: 'field22', fild_22_obs: 'field22Obs', opme: 'opme', opme_obs: 'opmeObs', personal_document: 'personalDocument', personal_document_obs: 'personalDocumentObs', created_at: 'createdAt' }, serial: true },
];

let sql = '-- GERADO por `npm run db:seed-sql` a partir de src/repositories/memory/seed.js. Não edite à mão.\n-- Dados fictícios.\n\nBEGIN;\n\n';
for (const { table, rows, cols, serial } of TABLES) {
  const names = Object.keys(cols);
  sql += `INSERT INTO ${table} (${names.join(', ')}) VALUES\n`;
  sql += rows.map((r) => `  (${names.map((c) => q(r[cols[c]])).join(', ')})`).join(',\n');
  sql += ';\n\n';
  if (serial) sql += `SELECT setval(pg_get_serial_sequence('${table}', 'id'), (SELECT max(id) FROM ${table}));\n\n`;
}
sql += 'COMMIT;\n';

fs.writeFileSync(path.join(__dirname, '..', 'db', 'seed.sql'), sql);
console.log('db/seed.sql gerado');
