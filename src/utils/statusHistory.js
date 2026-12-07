/**
 * Transforma as linhas de um histórico de status (do mais antigo para o mais novo) em passagens com duração e em
 * totais por status. Usado pelo histórico de exames e de consultas; é a conta compartilhada com aih.service.getStatusHistory,
 * acrescida do item removido.
 *
 * Passagem = período em que o item ficou num status: `enteredAt` até `leftAt`. A atual tem `leftAt: null` e a duração
 * vai até agora. Se o item foi removido (última linha com `terminalStatus`), essa linha NÃO vira passagem: ela só
 * fecha a última passagem (`leftAt` = momento da remoção, duração fixa) e sai em `removed`.
 *
 * @param {{status: string, changedAt: string, previousStatus?: string|null, changedBy?: {id: string, name: string}|null}[]} entries
 * @param {{terminalStatus?: string, now?: number}} [opts]
 * @returns {{
 *   periods: {status: string, previousStatus: string|null, enteredAt: string, leftAt: string|null, durationSeconds: number, changedBy: {id: string, name: string}|null}[],
 *   totalsByStatus: {status: string, visits: number, totalSeconds: number}[],
 *   removed: {at: string, by: {id: string, name: string}|null}|null,
 * }}
 */
function buildStatusPeriods(entries, { terminalStatus, now = Date.now() } = {}) {
  const last = entries[entries.length - 1];
  const terminal = terminalStatus && last && last.status === terminalStatus ? last : null;
  const timeline = terminal ? entries.slice(0, -1) : entries;

  const periods = timeline.map((e, i) => {
    const next = timeline[i + 1];
    const leftAt = next ? next.changedAt : (terminal ? terminal.changedAt : null);
    const end = leftAt ? Date.parse(leftAt) : now;
    return {
      status: e.status,
      previousStatus: e.previousStatus ?? null,
      enteredAt: e.changedAt,
      leftAt,
      durationSeconds: Math.max(0, Math.round((end - Date.parse(e.changedAt)) / 1000)),
      changedBy: e.changedBy ?? null,
    };
  });

  // O item pode voltar a um status (ex.: Agendado -> Pendente -> Agendado): soma as passagens de cada um.
  const totals = new Map();
  for (const p of periods) {
    const t = totals.get(p.status) ?? { status: p.status, visits: 0, totalSeconds: 0 };
    t.visits += 1;
    t.totalSeconds += p.durationSeconds;
    totals.set(p.status, t);
  }

  return {
    periods,
    totalsByStatus: [...totals.values()],
    removed: terminal ? { at: terminal.changedAt, by: terminal.changedBy ?? null } : null,
  };
}

module.exports = { buildStatusPeriods };
