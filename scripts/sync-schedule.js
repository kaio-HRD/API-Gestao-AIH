// Simula o agendador do sync sem tocar no Oracle nem no banco: mostra QUANDO roda e COM QUAL janela.
//   npm run sync:schedule                      simula a semana a partir de hoje (padrões / .env)
//   npm run sync:schedule -- --date 2026-12-06 --days 1      um dia específico
const env = require('../src/config/env');
const { planTick, localParts } = require('../src/services/aihSyncScheduler');

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const cfg = env.AIH_SYNC_SCHEDULE;

const startYmd = opt('date', localParts(new Date(), cfg.tz).ymd);
const totalDays = Number(opt('days', 7));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// meio-dia UTC do dia inicial como âncora; avança minuto a minuto e converte para o fuso configurado
const state = {};
const base = new Date(`${startYmd}T00:00:00Z`).getTime() - 12 * 3600_000; // cobre qualquer fuso
const rows = [];
for (let min = 0; min < totalDays * 24 * 60 + 24 * 60; min += 1) {
  const now = new Date(base + min * 60_000);
  const t = localParts(now, cfg.tz);
  if (t.ymd < startYmd) continue;
  if (t.ymd >= shiftEnd(startYmd, totalDays)) break;
  const plan = planTick(now, cfg, state);
  if (!plan) continue;
  plan.jobs.forEach((j) => { state[j.name] = j.key; });
  rows.push({ dia: t.ymd, dow: ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][t.weekday], hora: hhmm(t.minutes), faixas: plan.jobs.map((j) => j.name).join('+'), janela: `${plan.range.from} → ${plan.range.to}`, dias: plan.days });
}

function shiftEnd(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

console.log(`Fuso: ${cfg.tz} | ${rows.length} execuções em ${totalDays} dia(s) a partir de ${startYmd}\n`);
console.table(rows);
