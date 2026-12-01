const env = require('../config/env');
const { CONTRACT_METHODS } = require('./contracts');

// Único ponto que escolhe a implementação (REPOSITORY=memory|postgres).
// Services e controllers só importam daqui e nunca sabem qual está ativa.
const impl = env.REPOSITORY === 'postgres' ? require('./postgres') : require('./memory');

// Garante que a implementação cumpre o contrato completo (falha no boot, não em runtime).
for (const [name, methods] of Object.entries(CONTRACT_METHODS)) {
  for (const method of methods) {
    if (typeof impl[name]?.[method] !== 'function') {
      throw new Error(`Repositório "${env.REPOSITORY}" não implementa ${name}.${method}()`);
    }
  }
}

module.exports = impl;
