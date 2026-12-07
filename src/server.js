const app = require('./app');
const env = require('./config/env');

const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(`NIR API em http://localhost:${env.PORT}${env.API_PREFIX} (repositório: ${env.REPOSITORY})`);
});

// Sincronização automática Oracle -> Postgres.
//  - AIH_SYNC_SCHEDULE=true: agendamento por faixas (30 min no horário de movimento, 2 h fora, varreduras diária/semanal)
//  - senão, AIH_SYNC_INTERVAL_MINUTES > 0: intervalo fixo (modo antigo)
let syncTimer;
let syncScheduler;
async function startAutoSync() {
  if (env.REPOSITORY !== 'postgres') return;
  // antes de qualquer sync: execuções que ficaram "executando" por queda do servidor viram erro no histórico
  await require('./services/aihSync.service').recoverInterruptedRuns();

  if (env.AIH_SYNC_SCHEDULE.enabled) {
    syncScheduler = require('./services/aihSyncScheduler');
    syncScheduler.start();
  } else if (env.AIH_SYNC_INTERVAL_MINUTES > 0) {
    const { sync } = require('./services/aihSync.service');
    const run = () => sync(undefined, { source: 'intervalo' }).then(
      ({ data }) => console.log('[sync AIH]', JSON.stringify(data)),
      (err) => console.error('[sync AIH] falhou:', err.message),
    );
    run();
    syncTimer = setInterval(run, env.AIH_SYNC_INTERVAL_MINUTES * 60_000);
  }
}
startAutoSync();

function shutdown(signal) {
  console.log(`${signal} recebido, encerrando...`);
  clearInterval(syncTimer);
  if (syncScheduler) syncScheduler.stop();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
