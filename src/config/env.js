require('dotenv').config();

const REPOSITORIES = ['memory', 'postgres'];
const repository = (process.env.REPOSITORY || 'memory').toLowerCase();

if (!REPOSITORIES.includes(repository)) {
  throw new Error(`REPOSITORY inválido: "${repository}". Use: ${REPOSITORIES.join(' | ')}`);
}

const SYNC_SOURCES = ['oracle', 'mock'];
const syncSource = (process.env.AIH_SYNC_SOURCE || 'oracle').toLowerCase();
if (!SYNC_SOURCES.includes(syncSource)) {
  throw new Error(`AIH_SYNC_SOURCE inválido: "${syncSource}". Use: ${SYNC_SOURCES.join(' | ')}`);
}

// "HH:MM" -> minutos desde 00:00 (usado no agendamento do sync)
function hhmm(name, fallback) {
  const v = (process.env[name] || fallback).trim();
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(v);
  if (!m) throw new Error(`${name} inválido: "${v}". Use HH:MM (ex.: 07:00)`);
  return Number(m[1]) * 60 + Number(m[2]);
}
const posInt = (name, fallback) => {
  const n = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} inválido: "${process.env[name]}". Use um inteiro >= 0`);
  return n;
};

const isProduction = (process.env.NODE_ENV || 'development') === 'production';

// Segredo do JWT. Em produção é obrigatório (mín. 32 caracteres). Fora dela, sem JWT_SECRET, gera um aleatório a cada
// boot (os tokens deixam de valer ao reiniciar), o que basta para desenvolvimento e testes.
let jwtSecret = process.env.JWT_SECRET || '';
if (isProduction && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET é obrigatório em produção e deve ter pelo menos 32 caracteres');
}
if (!jwtSecret) jwtSecret = require('crypto').randomBytes(48).toString('hex');

const corsOrigin = (process.env.CORS_ORIGIN || '*').split(',').map((s) => s.trim()).filter(Boolean);

module.exports = Object.freeze({
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT) || 3000,
  REPOSITORY: repository,
  DATABASE_URL: process.env.DATABASE_URL || '',
  CORS_ORIGIN: corsOrigin.includes('*') ? '*' : corsOrigin,
  API_PREFIX: '/api/',
  JWT_SECRET: jwtSecret,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '8h', // ex.: 15m, 8h, 1d
  // custo do bcrypt (10 a 12 em produção; o smoke test usa 4 para ser rápido)
  BCRYPT_COST: Number(process.env.BCRYPT_COST) || (process.env.NODE_ENV === 'test' ? 4 : 10),
  ORACLE_CONNECT_STRING: process.env.ORACLE_CONNECT_STRING || '',
  ORACLE_USER: process.env.ORACLE_USER || '',
  ORACLE_PASSWORD: process.env.ORACLE_PASSWORD || '',
  ORACLE_CLIENT_LIB_DIR: process.env.ORACLE_CLIENT_LIB_DIR || '',
  ORACLE_CALL_TIMEOUT_MS: Number(process.env.ORACLE_CALL_TIMEOUT_MS) || 0,
  // Sincronização Oracle -> Postgres: janela padrão (dias para trás) e intervalo automático (0 = desligado)
  AIH_SYNC_DAYS_BACK: Number(process.env.AIH_SYNC_DAYS_BACK) || 7,
  // oracle (MV real) | mock (linhas fictícias no formato do select; ver src/mocks/oracleAihRows.js)
  AIH_SYNC_SOURCE: syncSource,
  // opcional (só com mock): JSON com linhas no formato do select, no lugar das linhas embutidas
  AIH_SYNC_MOCK_FILE: process.env.AIH_SYNC_MOCK_FILE || '',
  // Modo antigo: um único intervalo fixo (0 = desligado). Ignorado se AIH_SYNC_SCHEDULE=true.
  AIH_SYNC_INTERVAL_MINUTES: Number(process.env.AIH_SYNC_INTERVAL_MINUTES) || 0,
  // Monitoramento do sync (GET /aihs/sync/status): minutos sem sincronizar com sucesso para considerar "atrasado"
  // (no horário de movimento / fora dele), nº de sincronizações seguidas sem nenhuma AIH para marcar "suspeito"
  // e dias de retenção do histórico (aih_sync_runs).
  AIH_SYNC_MONITOR: Object.freeze({
    staleBusinessMinutes: posInt('AIH_SYNC_STALE_BUSINESS_MINUTES', 65) || 65,
    staleOffMinutes: posInt('AIH_SYNC_STALE_OFF_MINUTES', 240) || 240,
    zeroRuns: posInt('AIH_SYNC_SUSPECT_ZERO_RUNS', 4), // 0 = desliga a checagem
    retentionDays: posInt('AIH_SYNC_RUNS_RETENTION_DAYS', 90) || 90,
  }),
  // Agendamento por faixas (ver src/services/aihSyncScheduler.js). "days" = janela em dias, contando hoje.
  AIH_SYNC_SCHEDULE: Object.freeze({
    enabled: String(process.env.AIH_SYNC_SCHEDULE || 'false').toLowerCase() === 'true',
    tz: process.env.AIH_SYNC_TZ || process.env.TZ || 'America/Campo_Grande',
    // horário de movimento: roda a cada fastMinutes, das businessStart até businessEnd (inclusive)
    businessStart: hhmm('AIH_SYNC_BUSINESS_START', '07:00'),
    businessEnd: hhmm('AIH_SYNC_BUSINESS_END', '18:00'),
    fastMinutes: posInt('AIH_SYNC_FAST_MINUTES', 30) || 30,
    fastDays: posInt('AIH_SYNC_FAST_DAYS', 2) || 2,
    // fora do horário de movimento
    offMinutes: posInt('AIH_SYNC_OFF_MINUTES', 120) || 120,
    offDays: posInt('AIH_SYNC_OFF_DAYS', 3) || 3,
    // varredura diária (0 dias = desligada)
    dailyAt: hhmm('AIH_SYNC_DAILY_AT', '06:00'),
    dailyDays: posInt('AIH_SYNC_DAILY_DAYS', 7),
    // varredura semanal (dia 0 = domingo ... 6 = sábado; 0 dias = desligada)
    weeklyDay: posInt('AIH_SYNC_WEEKLY_DAY', 0) % 7,
    weeklyAt: hhmm('AIH_SYNC_WEEKLY_AT', '03:00'),
    weeklyDays: posInt('AIH_SYNC_WEEKLY_DAYS', 14),
    // espera após uma falha (ex.: Oracle fora) antes de tentar de novo
    retryAfterMinutes: posInt('AIH_SYNC_RETRY_MINUTES', 5) || 5,
  }),
});
