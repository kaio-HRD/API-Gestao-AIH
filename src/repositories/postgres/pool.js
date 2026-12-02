// Pool do "pg", criado sob demanda (só quando um repositório Postgres realmente consulta o banco).
let pool;

function getPool() {
  if (!pool) {
    const { Pool } = require('pg');
    const env = require('../../config/env');
    pool = new Pool({ connectionString: env.DATABASE_URL });
    // Sem este listener, um erro em conexão ociosa (queda do banco, restart) derruba o processo.
    pool.on('error', (err) => console.error('[pg] erro em conexão ociosa:', err.message));
  }
  return pool;
}

module.exports = { getPool };
