const app = require('./app');
const env = require('./config/env');

const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(`NIR API em http://localhost:${env.PORT}${env.API_PREFIX} (repositório: ${env.REPOSITORY})`);
});

function shutdown(signal) {
  console.log(`${signal} recebido, encerrando...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
