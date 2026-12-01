require('dotenv').config();

const REPOSITORIES = ['memory', 'postgres'];
const repository = (process.env.REPOSITORY || 'memory').toLowerCase();

if (!REPOSITORIES.includes(repository)) {
  throw new Error(`REPOSITORY inválido: "${repository}". Use: ${REPOSITORIES.join(' | ')}`);
}

const corsOrigin = (process.env.CORS_ORIGIN || '*').split(',').map((s) => s.trim()).filter(Boolean);

module.exports = Object.freeze({
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT) || 3000,
  REPOSITORY: repository,
  DATABASE_URL: process.env.DATABASE_URL || '',
  CORS_ORIGIN: corsOrigin.includes('*') ? '*' : corsOrigin,
  API_PREFIX: '/api/',
  ORACLE_CONNECT_STRING: process.env.ORACLE_CONNECT_STRING || '',
  ORACLE_USER: process.env.ORACLE_USER || '',
  ORACLE_PASSWORD: process.env.ORACLE_PASSWORD || ''
});
