const { getPool } = require('../src/repositories/postgres/pool');

async function testarPostgres() {
  const pool = getPool();

  try {
    const result = await pool.query(`
SELECT
    column_name,
    data_type
FROM information_schema.columns
WHERE table_name = 'aihs'
ORDER BY ordinal_position;
    `);

    console.log('Registros encontrados:', result.rows);
  } catch (error) {
    console.error('Erro ao consultar AIHs:', error);
  } finally {
    await pool.end();
  }
}

testarPostgres();