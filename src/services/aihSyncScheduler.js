const env = require('../config/env');

/**
 * Agendador do sync Oracle -> Postgres. Um "tick" por minuto decide o que está na hora de rodar.
 *
 * A janela do sync é pela DATA DE CRIAÇÃO da AIH (DATA_AIH). Como AIH "aberta" não entra, uma AIH criada
 * ontem e fechada hoje só é pega se a janela voltar até ontem; por isso as faixas têm janelas maiores:
 *
 *   rápida   : a cada 30 min, das 07:00 às 18:00         -> hoje + ontem        (2 dias)
 *   fora     : a cada 2 h, fora do horário acima          -> últimos 3 dias      (3 dias)
 *   diária   : 1x por dia, às 06:00                       -> últimos 7 dias      (7 dias)
 *   semanal  : domingo, às 03:00                          -> últimos 14 dias     (14 dias)
 *
 * Tudo configurável por env (ver config/env.js). Se duas faixas caem no mesmo minuto, roda UMA vez só,
 * com a maior janela. Se o sync falha (ou já há outro em andamento), a faixa não é marcada como feita e
 * é tentada de novo (em 1 min se havia outro sync rodando; após AIH_SYNC_RETRY_MINUTES se foi erro).
 * O estado fica em memória: ao reiniciar o servidor, roda uma vez (idempotente) para recuperar o atraso.
 */

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Data/hora de `date` no fuso `tz`: { ymd: 'YYYY-MM-DD', weekday: 0-6 (0 = domingo), minutes: desde 00:00 }. */
function localParts(date, tz) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );
  return {
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: WEEKDAYS[parts.weekday],
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** 'YYYY-MM-DD' menos n dias (aritmética em UTC, sem depender de fuso nem de horário de verão). */
function shiftYmd(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}

/** Janela de `days` dias contando hoje: days=1 -> só hoje; days=2 -> ontem e hoje. */
const rangeFor = (ymd, days) => ({ from: shiftYmd(ymd, days - 1), to: ymd });

/**
 * O que precisa rodar agora? Função pura (testável).
 * @param {Date} now
 * @param {object} cfg    env.AIH_SYNC_SCHEDULE
 * @param {object} state  { [faixa]: chave da última execução bem-sucedida }
 * @returns {{ jobs: Array<{name, key, days}>, days: number, range: {from, to} } | null}
 */
function planTick(now, cfg, state = {}) {
  const t = localParts(now, cfg.tz);
  const isBusiness = (minute) => minute >= cfg.businessStart && minute <= cfg.businessEnd;

  const candidates = [];

  // rápida: último horário "cheio" (de 30 em 30) já cai no horário de movimento
  const fastSlot = Math.floor(t.minutes / cfg.fastMinutes) * cfg.fastMinutes;
  if (isBusiness(fastSlot)) candidates.push({ name: 'rapida', key: `${t.ymd} ${fastSlot}`, days: cfg.fastDays });

  // fora do horário: o horário cheio de 2 em 2 h só vale se NÃO cai no horário de movimento
  // (evita disparar às 18:30 o que estava marcado para as 18:00)
  const offSlot = Math.floor(t.minutes / cfg.offMinutes) * cfg.offMinutes;
  if (!isBusiness(offSlot)) candidates.push({ name: 'fora', key: `${t.ymd} ${offSlot}`, days: cfg.offDays });

  if (cfg.dailyDays > 0 && t.minutes >= cfg.dailyAt) {
    candidates.push({ name: 'diaria', key: t.ymd, days: cfg.dailyDays });
  }
  if (cfg.weeklyDays > 0 && t.weekday === cfg.weeklyDay && t.minutes >= cfg.weeklyAt) {
    candidates.push({ name: 'semanal', key: t.ymd, days: cfg.weeklyDays });
  }

  const jobs = candidates.filter((j) => state[j.name] !== j.key);
  if (!jobs.length) return null;
  const days = Math.max(...jobs.map((j) => j.days));
  return { jobs, days, range: rangeFor(t.ymd, days) };
}

let timer = null;

function start({ syncFn, cfg = env.AIH_SYNC_SCHEDULE, log = console } = {}) {
  const sync = syncFn || require('./aihSync.service').sync;
  const state = {};
  let busy = false;
  let retryNotBefore = 0;

  async function tick() {
    if (busy || Date.now() < retryNotBefore) return;
    const plan = planTick(new Date(), cfg, state);
    if (!plan) return;

    busy = true;
    const label = plan.jobs.map((j) => j.name).join('+');
    try {
      const { data } = await sync(plan.range, { source: 'agendado', job: label });
      plan.jobs.forEach((j) => { state[j.name] = j.key; });
      log.log(`[sync AIH:${label}]`, JSON.stringify(data));
    } catch (err) {
      if (err.code === 'SYNC_EM_ANDAMENTO') {
        log.warn(`[sync AIH:${label}] já há uma sincronização em andamento; tenta no próximo minuto`);
      } else {
        retryNotBefore = Date.now() + cfg.retryAfterMinutes * 60_000;
        log.error(`[sync AIH:${label}] falhou (nova tentativa em ${cfg.retryAfterMinutes} min):`, err.message);
      }
    } finally {
      busy = false;
    }
  }

  tick();
  timer = setInterval(tick, 60_000);
  return { tick };
}

function stop() {
  clearInterval(timer);
  timer = null;
}

module.exports = { start, stop, planTick, localParts, shiftYmd, rangeFor };
