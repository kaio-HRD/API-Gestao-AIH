const { CONTACT_REASON } = require('./enums');

/**
 * Limite de tentativas de contato (call center) por motivo.
 * ÚNICO lugar onde esses números existem. null = sem limite.
 *  - Exames = 5
 *  - Consulta (primeiro contato) = 5
 *  - Cirurgia (agendado e não compareceu) = 3
 */
const CONTACT_ATTEMPT_LIMITS = Object.freeze({
  [CONTACT_REASON.EXAMES]: 5,
  [CONTACT_REASON.CONSULTA]: 5,
  [CONTACT_REASON.CIRURGIA]: 3,
  [CONTACT_REASON.NAO_INFORMADO]: null,
});

module.exports = { CONTACT_ATTEMPT_LIMITS };
