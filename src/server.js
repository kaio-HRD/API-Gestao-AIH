const app = require('./app');
const env = require('./config/env');

const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(`NIR API em http://localhost:${env.PORT}${env.API_PREFIX} (repositório: ${env.REPOSITORY})`);
});

// Sincronização automática Oracle -> Postgres (AIH_SYNC_INTERVAL_MINUTES > 0)
let syncTimer;
if (env.REPOSITORY === 'postgres' && env.AIH_SYNC_INTERVAL_MINUTES > 0) {
  const { sync } = require('./services/aihSync.service');
  const run = () => sync().then(
    ({ data }) => console.log('[sync AIH]', JSON.stringify(data)),
    (err) => console.error('[sync AIH] falhou:', err.message),
  );
  run();
  syncTimer = setInterval(run, env.AIH_SYNC_INTERVAL_MINUTES * 60_000);
}

function shutdown(signal) {
  console.log(`${signal} recebido, encerrando...`);
  clearInterval(syncTimer);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
