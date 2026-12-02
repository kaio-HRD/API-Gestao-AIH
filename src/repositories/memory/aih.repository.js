const store = require('./store');
const { normalize, onlyDigits } = require('../../utils/text');
const { paginate } = require('../../utils/pagination');
const { PROCEDURES } = require('../../constants');

// No Postgres vem de LEFT JOIN procedures_hight_cost; aqui, da lista de procedimentos.
const HIGH_COST_CODES = new Set(PROCEDURES.filter((p) => p.highCost).map((p) => p.code));
const withHighCost = (a) => ({ ...a, highCost: HIGH_COST_CODES.has(a.procedureCode) });

const patientName = (patientId) => store.patients.find((p) => p.id === patientId)?.name ?? '';
const withPatient = (a) => ({ ...withHighCost(store.clone(a)), patientName: patientName(a.patientId) });

const isOpen = (a, { origin, excludeStatuses }) => a.origin === origin && !excludeStatuses.includes(a.status);

function matches(a, f) {
  if (f.status && a.status !== f.status) return false;
  if (f.highCost !== undefined && HIGH_COST_CODES.has(a.procedureCode) !== f.highCost) return false;
  if (f.origin && a.origin !== f.origin) return false;
  if (f.specialty && normalize(a.specialty) !== normalize(f.specialty)) return false;
  if (f.procedure && !normalize(a.procedure).includes(normalize(f.procedure))) return false;
  if (f.createdFrom && Date.parse(a.createdAt) < Date.parse(f.createdFrom)) return false;
  if (f.createdTo && Date.parse(a.createdAt) > Date.parse(f.createdTo)) return false;
  if (f.search) {
    const term = normalize(f.search);
    const digits = onlyDigits(f.search);
    const hit =
      normalize(patientName(a.patientId)).includes(term) ||
      normalize(a.procedure).includes(term) ||
      normalize(a.procedureCode).includes(term) ||
      a.id.includes(term) ||
      (digits && (a.id.includes(digits) || onlyDigits(a.procedureCode).includes(digits)));
    if (!hit) return false;
  }
  return true;
}

const SORTERS = {
  createdAt: (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  id: (a, b) => a.id.localeCompare(b.id),
  patient: (a, b) => patientName(a.patientId).localeCompare(patientName(b.patientId), 'pt-BR'),
  procedure: (a, b) => a.procedure.localeCompare(b.procedure, 'pt-BR'),
  procedureCode: (a, b) => a.procedureCode.localeCompare(b.procedureCode),
  specialty: (a, b) => a.specialty.localeCompare(b.specialty, 'pt-BR'),
  highCost: (a, b) => Number(HIGH_COST_CODES.has(a.procedureCode)) - Number(HIGH_COST_CODES.has(b.procedureCode)),
  status: (a, b) => a.status.localeCompare(b.status, 'pt-BR'),
  origin: (a, b) => a.origin.localeCompare(b.origin, 'pt-BR'),
};

/** @type {import('../contracts').AihRepository} */
module.exports = {
  async findAll({ filters, sort, page, pageSize }) {
    // TODO(postgres): SELECT a.*, p.name AS patient_name FROM aihs a JOIN patients p ON p.id = a.patient_id
    //   WHERE <filtros> ORDER BY <sort whitelist> LIMIT $n OFFSET $m  (+ SELECT count(*) com os mesmos filtros)
    const sorter = SORTERS[sort?.field] ?? SORTERS.createdAt;
    const dir = sort.dir === 'desc' ? -1 : 1;
    const list = store.aihs
      .filter((a) => matches(a, filters))
      .sort((a, b) => dir * sorter(a, b) || a.id.localeCompare(b.id));
    return { items: paginate(list, page, pageSize).map(withPatient), total: list.length };
  },

  async findById(id) {
    const found = store.aihs.find((a) => a.id === id);
    return found ? withHighCost(store.clone(found)) : null;
  },

  async findByPatient(patientId) {
    return store.aihs
      .filter((a) => a.patientId === patientId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((a) => withHighCost(store.clone(a)));
  },

  async create(data) {
    // TODO(postgres): INSERT INTO aihs (...) VALUES (...) RETURNING *  (created_at = now() no banco)
    // Como o DEFAULT now() do banco: createdAt/updatedAt são do servidor
    const now = new Date().toISOString();
    const record = { ...store.clone(data), createdAt: now, updatedAt: now };
    store.aihs.push(record);
    return withHighCost(store.clone(record));
  },

  async updateStatus(id, status) {
    // TODO(postgres): UPDATE aihs SET status = $2 WHERE id = $1 RETURNING *
    const found = store.aihs.find((a) => a.id === id);
    if (!found) return null;
    found.status = status;
    found.updatedAt = new Date().toISOString();
    return withHighCost(store.clone(found));
  },

  async countByStatus() {
    // TODO(postgres): SELECT status, count(*)::int FROM aihs GROUP BY status
    const map = new Map();
    for (const a of store.aihs) map.set(a.status, (map.get(a.status) || 0) + 1);
    return [...map].map(([status, count]) => ({ status, count }));
  },

  async distinctPatientIds(criteria) {
    // TODO(postgres): SELECT DISTINCT patient_id FROM aihs WHERE origin = $1 AND status <> ALL($2)
    return [...new Set(store.aihs.filter((a) => isOpen(a, criteria)).map((a) => a.patientId))];
  },

  async listDuplicateKeys(criteria) {
    // TODO(postgres): SELECT patient_id, procedure_code FROM aihs WHERE origin = $1 AND status <> ALL($2)
    //   GROUP BY patient_id, procedure_code HAVING count(*) > 1   (usa o índice parcial)
    const counts = new Map();
    for (const a of store.aihs.filter((x) => isOpen(x, criteria))) {
      const key = `${a.patientId}|${a.procedureCode}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [...counts]
      .filter(([, n]) => n > 1)
      .map(([key]) => {
        const [patientId, procedureCode] = key.split('|');
        return { patientId: Number(patientId), procedureCode };
      });
  },

  async findOpenByPatientAndProcedure(patientId, procedureCode, criteria) {
    // TODO(postgres): SELECT * FROM aihs WHERE patient_id = $1 AND procedure_code = $2 AND origin = $3 AND status <> ALL($4)
    return store.aihs
      .filter((a) => a.patientId === patientId && a.procedureCode === procedureCode && isOpen(a, criteria))
      .map((a) => withHighCost(store.clone(a)));
  },
};
