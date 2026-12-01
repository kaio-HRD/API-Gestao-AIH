// Pool do "pg", criado sob demanda (só quando um repositório Postgres realmente consulta o banco).
// Nesta versão nada chama getPool(); os stubs apenas lançam NotImplemented.
let pool;

function getPool() {
  if (!pool) {
    const { Pool } = require('pg');
    const env = require('../../config/env');
    pool = new Pool({ connectionString: env.DATABASE_URL });
  }
  return pool;
}

module.exports = { getPool };
