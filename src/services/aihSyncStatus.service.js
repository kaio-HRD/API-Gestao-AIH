const env = require('../config/env');
const { localParts } = require('./aihSyncScheduler');

/**
 * Situação do sync para o front (GET /aihs/sync/status) e histórico (GET /aihs/sync/history).
 *
 * "Atrasado" (stale): última sincronização concluída com sucesso há mais minutos que o limite.
 *   - horário de movimento (AIH_SYNC_BUSINESS_START..END): AIH_SYNC_STALE_BUSINESS_MINUTES (padrão 65)
 *   - fora dele: AIH_SYNC_STALE_OFF_MINUTES (padrão 240)
 *   - modo intervalo fixo: 2 x intervalo + 5 min; só manual: não se aplica (stale = null)
 * "Suspeito" (suspect): no horário de movimento, as últimas N sincronizações com sucesso (AIH_SYNC_SUSPECT_ZERO_RUNS,
 *   padrão 4) leram 0 linhas da view. Pode ser a view quebrada/vazia mesmo com o sync rodando.
 */

const STARTUP_GRACE_SECONDS = 300; // logo após subir a API, ainda não deu tempo de a 1ª sincronização terminar

function mode(schedule, intervalMinutes) {
  if (schedule.enabled) return 'schedule';
  if (intervalMinutes > 0) return 'interval';
  return 'manual';
}

/** Pura (testável): decide atrasado/suspeito a partir das execuções já lidas. */
function evaluate({ now, schedule, monitor, intervalMinutes, lastRun, lastSuccess, recentSuccesses, uptimeSeconds }) {
  const m = mode(schedule, intervalMinutes);
  const t = localParts(now, schedule.tz);
  const inBusinessHours = t.minutes >= schedule.businessStart && t.minutes <= schedule.businessEnd;

  const thresholdMinutes = m === 'schedule'
    ? (inBusinessHours ? monitor.staleBusinessMinutes : monitor.staleOffMinutes)
    : m === 'interval' ? intervalMinutes * 2 + 5 : null;

  const minutesSinceLastSuccess = lastSuccess?.finishedAt
    ? Math.max(0, Math.floor((now.getTime() - new Date(lastSuccess.finishedAt).getTime()) / 60_000))
    : null;

  let stale = null;
  let message = null;
  if (m !== 'manual') {
    if (minutesSinceLastSuccess === null) {
      stale = uptimeSeconds > STARTUP_GRACE_SECONDS;
      if (stale) message = 'Nenhuma sincronização foi concluída com sucesso.';
    } else {
      stale = minutesSinceLastSuccess > thresholdMinutes;
      if (stale) {
        message = `A última sincronização com sucesso foi há ${minutesSinceLastSuccess} min (limite: ${thresholdMinutes} min). As AIHs novas podem não estar aparecendo.`;
      }
    }
  }

  let suspect = false;
  if (m !== 'manual' && inBusinessHours && monitor.zeroRuns > 0
      && recentSuccesses.length >= monitor.zeroRuns
      && recentSuccesses.slice(0, monitor.zeroRuns).every((r) => r.fetched === 0)) {
    suspect = true;
    message = message || `As últimas ${monitor.zeroRuns} sincronizações não trouxeram nenhuma AIH. Verifique a view no MV.`;
  }

  return {
    mode: m,
    stale,
    suspect,
    message,
    thresholdMinutes,
    minutesSinceLastSuccess,
    running: lastRun?.status === 'executando',
  };
}

async function getStatus() {
  const now = new Date();
  if (env.REPOSITORY !== 'postgres') {
    return { data: { mode: 'unavailable', stale: null, suspect: false, message: 'A sincronização exige REPOSITORY=postgres.', now: now.toISOString() } };
  }
  const repo = require('../repositories/postgres/aihSyncRun.repository');
  const [[lastRun], [lastSuccess], recentSuccesses] = await Promise.all([
    repo.list({ limit: 1 }),
    repo.list({ limit: 1, status: 'ok' }),
    repo.list({ limit: Math.max(env.AIH_SYNC_MONITOR.zeroRuns, 1), status: 'ok' }),
  ]);

  const result = evaluate({
    now,
    schedule: env.AIH_SYNC_SCHEDULE,
    monitor: env.AIH_SYNC_MONITOR,
    intervalMinutes: env.AIH_SYNC_INTERVAL_MINUTES,
    lastRun,
    lastSuccess,
    recentSuccesses,
    uptimeSeconds: process.uptime(),
  });

  return {
    data: {
      ...result,
      now: now.toISOString(),
      lastSuccess: lastSuccess ?? null,
      lastRun: lastRun ?? null,
      lastError: lastRun?.status === 'erro' ? lastRun.error : null,
    },
  };
}

async function getHistory({ limit, status }) {
  if (env.REPOSITORY !== 'postgres') return { data: [], meta: { available: false } };
  const repo = require('../repositories/postgres/aihSyncRun.repository');
  return { data: await repo.list({ limit, status }) };
}

module.exports = { evaluate, getStatus, getHistory };
