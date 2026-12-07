const store = require('./store');
const { SURGERY_STATUS } = require('../../constants');
const { normalize, onlyDigits } = require('../../utils/text');
const { paginate } = require('../../utils/pagination');

// No Postgres vem de LEFT JOIN procedures_hight_cost (sem linha = false); aqui, de store.procedures.
const isHighCost = (code) => store.procedures.some((p) => p.procedureCode === code && p.highCost);
const withHighCost = (a) => ({ ...a, highCost: isHighCost(a.procedureCode) });

const patientName = (patientId) => store.patients.find((p) => p.id === patientId)?.name ?? '';
const withPatient = (a) => ({ ...withHighCost(store.clone(a)), patientName: patientName(a.patientId) });

/** Equivale ao trigger trg_aihs_status_history do Postgres: uma linha por mudança (e uma na criação). */
function logStatus(aihId, previousStatus, status, changedAt, actor) {
  store.statusHistory.push({
    id: store.nextId('statusHistory'),
    aihId,
    previousStatus,
    status,
    changedAt,
    changedBy: actor ? { id: String(actor.id), name: actor.name } : null,
  });
}

const isOpen = (a, { origin, excludeStatuses }) => a.origin === origin && !excludeStatuses.includes(a.status);

function matches(a, f) {
  if (f.status && a.status !== f.status) return false;
  if (f.highCost !== undefined && isHighCost(a.procedureCode) !== f.highCost) return false;
  if (f.origin && a.origin !== f.origin) return false;
  if (f.specialty && normalize(a.specialty) !== normalize(f.specialty)) return false;
  if (f.procedure && !normalize(a.procedure).includes(normalize(f.procedure))) return false;
  if (f.createdFrom && Date.parse(a.createdAt) < Date.parse(f.createdFrom)) return false;
  if (f.createdTo && Date.parse(a.createdAt) > Date.parse(f.createdTo)) return false;
  if (f.requestedFrom && Date.parse(a.requestedAt) < Date.parse(f.requestedFrom)) return false;
  if (f.requestedTo && Date.parse(a.requestedAt) > Date.parse(f.requestedTo)) return false;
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
  requestedAt: (a, b) => Date.parse(a.requestedAt) - Date.parse(b.requestedAt),
  id: (a, b) => a.id.localeCompare(b.id),
  patient: (a, b) => patientName(a.patientId).localeCompare(patientName(b.patientId), 'pt-BR'),
  procedure: (a, b) => a.procedure.localeCompare(b.procedure, 'pt-BR'),
  procedureCode: (a, b) => a.procedureCode.localeCompare(b.procedureCode),
  specialty: (a, b) => a.specialty.localeCompare(b.specialty, 'pt-BR'),
  highCost: (a, b) => Number(isHighCost(a.procedureCode)) - Number(isHighCost(b.procedureCode)),
  status: (a, b) => a.status.localeCompare(b.status, 'pt-BR'),
  origin: (a, b) => a.origin.localeCompare(b.origin, 'pt-BR'),
};

/** @type {import('../contracts').AihRepository} */
module.exports = {
  async findAll({ filters, sort, page, pageSize }) {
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

  async create(data, actor) {
    const now = new Date().toISOString();
    const record = { ...store.clone(data), createdAt: now, updatedAt: now };
    store.aihs.push(record);
    if (!store.procedures.some((x) => x.procedureCode === record.procedureCode)) {
      store.procedures.push({
        id: store.nextId('procedures'), procedureCode: record.procedureCode, procedure: record.procedure,
        highCost: false, createdAt: now, updatedAt: now,
      });
    }
    logStatus(record.id, null, record.status, now, actor);
    return withHighCost(store.clone(record));
  },

  async updateStatus(id, status, actor) {
    const found = store.aihs.find((a) => a.id === id);
    if (!found) return null;
    const previous = found.status;
    found.status = status;
    found.updatedAt = new Date().toISOString();
    if (previous !== status) logStatus(id, previous, status, found.updatedAt, actor);
    return withHighCost(store.clone(found));
  },

  async completeByAudit(id, status, { scheduledDate, surgicalNotice }, actor) {
    const found = store.aihs.find((a) => a.id === id);
    if (!found) return null;
    const previous = found.status;
    found.status = status;
    found.updatedAt = new Date().toISOString();
    if (previous !== status) logStatus(id, previous, status, found.updatedAt, actor);

    const surgery = {
      id: store.nextId('surgeries'),
      aihId: id,
      surgicalNotice: surgicalNotice ?? null,
      scheduledDate,
      scheduledTime: null,
      surgeon: null,
      status: SURGERY_STATUS.REALIZADA,
      notes: null,
      scheduledBy: null,
      rescheduledFromId: null,
    };
    store.surgeries.push(surgery);
    store.surgeryStatusHistory.push({
      id: store.nextId('surgeryStatusHistory'),
      surgeryId: surgery.id,
      aihId: id,
      previousStatus: null,
      status: SURGERY_STATUS.REALIZADA,
      changedAt: found.updatedAt,
      changedBy: actor ? { id: String(actor.id), name: actor.name } : null,
    });

    return withHighCost(store.clone(found));
  },

  async findStatusHistory(aihId) {
    return store.statusHistory
      .filter((h) => h.aihId === aihId)
      .sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt) || a.id - b.id)
      .map((h) => store.clone(h));
  },

  async countByStatus() {
    const map = new Map();
    for (const a of store.aihs) map.set(a.status, (map.get(a.status) || 0) + 1);
    return [...map].map(([status, count]) => ({ status, count }));
  },

  async listOpenIds(criteria) {
    return store.aihs.filter((a) => isOpen(a, criteria)).map((a) => a.id);
  },

  async listDuplicateKeys(criteria) {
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
    return store.aihs
      .filter((a) => a.patientId === patientId && a.procedureCode === procedureCode && isOpen(a, criteria))
      .map((a) => withHighCost(store.clone(a)));
  },
  async revertStatus(id, { reason, allowedFromStatuses }, actor) {
    const found = store.aihs.find((a) => a.id === id);
    if (!found) return { blocked: { code: 'SEM_AIH' } };
    if (!allowedFromStatuses.includes(found.status)) {
      return { blocked: { code: 'STATUS_NAO_REVERSIVEL', status: found.status } };
    }

    const hist = store.statusHistory
      .filter((h) => h.aihId === id)
      .sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt) || a.id - b.id);
    const lastHist = hist[hist.length - 1];
    const targetStatus = lastHist?.previousStatus ?? null;
    if (!targetStatus) return { blocked: { code: 'SEM_STATUS_ANTERIOR' } };

    const from = found.status;
    const now = new Date().toISOString();

    let canceledSurgeryId = null;
    if (from === 'Cirurgia executada' && targetStatus === 'Novo sem tratativa') {
      const realizadas = store.surgeries.filter((s) => s.aihId === id && s.status === SURGERY_STATUS.REALIZADA);
      const latest = realizadas[realizadas.length - 1];
      if (latest) {
        const noteTag = `[Reversão auditoria] ${reason}`;
        latest.status = SURGERY_STATUS.CANCELADA;
        latest.notes = latest.notes ? `${latest.notes}\n${noteTag}`.slice(0, 2000) : noteTag;
        store.surgeryStatusHistory.push({
          id: store.nextId('surgeryStatusHistory'),
          surgeryId: latest.id,
          aihId: id,
          previousStatus: SURGERY_STATUS.REALIZADA,
          status: SURGERY_STATUS.CANCELADA,
          changedAt: now,
          changedBy: actor ? { id: String(actor.id), name: actor.name } : null,
        });
        canceledSurgeryId = latest.id;
      }
    }

    found.status = targetStatus;
    found.updatedAt = now;
    logStatus(id, from, targetStatus, now, actor);

    const revertRecord = {
      id: store.nextId('aihReverts'),
      aihId: id,
      from,
      to: targetStatus,
      reason,
      canceledSurgeryId,
      revertedAt: now,
      revertedBy: actor ? { id: String(actor.id), name: actor.name } : null,
    };
    store.aihReverts.push(revertRecord);

    return {
      aih: withHighCost(store.clone(found)),
      transition: { aihId: id, from, to: targetStatus },
      revert: store.clone(revertRecord),
    };
  },

  async findReverts(aihId) {
    return store.aihReverts
      .filter((r) => r.aihId === aihId)
      .sort((a, b) => Date.parse(b.revertedAt) - Date.parse(a.revertedAt) || b.id - a.id)
      .map((r) => store.clone(r));
  },
};