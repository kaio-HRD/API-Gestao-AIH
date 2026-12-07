const store = require('./store');
const aihRepository = require('./aih.repository');
const { evaluateReturn, isChecklistComplete, sortReturnItems } = require('../../utils/checklistReturn');

/** Monta a devolução com os itens (no Postgres: checklist_returns + checklist_return_items). */
const toReturn = (r) => ({
  id: r.id,
  aihId: r.aihId,
  returnedAt: r.returnedAt,
  returnedBy: r.returnedBy ? { ...r.returnedBy } : null,
  reason: r.reason,
  resolvedAt: r.resolvedAt,
  items: sortReturnItems(
    store.checklistReturnItems.filter((i) => i.returnId === r.id).map((i) => ({ item: i.item, note: i.note })),
  ),
});

const openReturnOf = (aihId) => store.checklistReturns.find((r) => r.aihId === aihId && r.resolvedAt === null);

/** @type {import('../contracts').ChecklistRepository} */
module.exports = {
  async findByAih(aihId) {
    // TODO(postgres): SELECT * FROM checklist_aihs WHERE aih_id = $1
    const found = store.checklists.find((c) => c.aihId === aihId);
    return found ? store.clone(found) : null;
  },

  async upsert(aihId, data) {
    // TODO(postgres): INSERT ... ON CONFLICT (aih_id) DO UPDATE ... RETURNING *
    const now = new Date().toISOString();
    let record = store.checklists.find((c) => c.aihId === aihId);
    if (record) {
      Object.assign(record, store.clone(data), { updatedAt: now });
    } else {
      record = { id: store.nextId('checklists'), aihId, ...store.clone(data), createdAt: now, updatedAt: now };
      store.checklists.push(record);
    }
    // Com os quatro itens true, a devolução aberta é encerrada junto (no Postgres: na mesma instrução do upsert).
    // Sem await entre a gravação e o encerramento: nada se intercala (mesma atomicidade do banco).
    if (isChecklistComplete(record)) {
      const open = openReturnOf(aihId);
      if (open) open.resolvedAt = now;
    }
    return store.clone(record);
  },

  async findOpenReturn(aihId) {
    const open = openReturnOf(aihId);
    return open ? toReturn(open) : null;
  },

  async findReturns(aihId) {
    return store.checklistReturns
      .filter((r) => r.aihId === aihId)
      .sort((a, b) => Date.parse(b.returnedAt) - Date.parse(a.returnedAt) || b.id - a.id)
      .map(toReturn);
  },

  /**
   * Tudo de forma síncrona, sem `await` entre conferir as regras e gravar: no Node as demais requisições só entram
   * depois, então vale a mesma atomicidade do SELECT ... FOR UPDATE + transação do Postgres.
   * O histórico de status é gravado por aihRepository.updateStatus (equivalente ao trigger), com o responsável.
   */
  async createReturn(aihId, { reason, items }, actor, { allowedStatuses, toStatus }) {
    const aih = store.aihs.find((a) => a.id === aihId);
    if (!aih) return { created: null, blocked: { code: 'SEM_AIH' } };

    const checklist = store.checklists.find((c) => c.aihId === aihId) ?? null;
    const blocked = evaluateReturn({
      status: aih.status, checklist, openReturn: openReturnOf(aihId) ?? null, items, allowedStatuses,
    });
    if (blocked) return { created: null, blocked };

    const now = new Date().toISOString();
    const record = {
      id: store.nextId('checklistReturns'),
      aihId,
      reason,
      returnedBy: { id: String(actor.id), name: actor.name },
      returnedAt: now,
      resolvedAt: null,
    };
    store.checklistReturns.push(record);
    for (const { item, note } of items) store.checklistReturnItems.push({ returnId: record.id, item, note });

    // desmarca os itens devolvidos (o PIT STOP precisa conferir e reenviar)
    for (const { item } of items) checklist[item] = false;
    checklist.updatedAt = now;

    const from = aih.status;
    const updating = aihRepository.updateStatus(aihId, toStatus, actor); // roda na hora (sem await dentro dele): muda o status e grava o histórico
    await updating;

    return { created: toReturn(record), transition: { aihId, from, to: toStatus } };
  },
};
