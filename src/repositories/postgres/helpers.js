const { onlyDigits } = require('../../utils/text');

/** timestamptz volta do pg como Date; o contrato (types.js) usa string ISO 8601. */
const iso = (v) => (v instanceof Date ? v.toISOString() : v);

/** Escapa % _ \ para o valor ir dentro de um LIKE/ILIKE como texto literal. */
const escapeLike = (s) => String(s).replace(/[\\%_]/g, '\\$&');

/** Padrão "contém" para ILIKE: %termo% (com o termo escapado). */
const contains = (s) => `%${escapeLike(s)}%`;

module.exports = { iso, escapeLike, contains, onlyDigits };
