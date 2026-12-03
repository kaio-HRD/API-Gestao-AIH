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
  AIH_SYNC_INTERVAL_MINUTES: Number(process.env.AIH_SYNC_INTERVAL_MINUTES) || 0,
});
