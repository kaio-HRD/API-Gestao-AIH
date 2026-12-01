const env = require('../config/env');
const { send } = require('../utils/response');

exports.health = (_req, res) =>
  send(res, {
    data: { status: 'ok', repository: env.REPOSITORY, uptimeSeconds: Math.round(process.uptime()), timestamp: new Date().toISOString() },
  });
