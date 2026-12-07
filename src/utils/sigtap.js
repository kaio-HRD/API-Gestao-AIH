const { onlyDigits } = require('./text');

/** 0407030026 | 04.07.03.002-6 -> 04.07.03.002-6 */
function normalizeProcedureCode(code) {
  const d = onlyDigits(code);
  return d.length === 10 ? d.replace(/^(\d{2})(\d{2})(\d{2})(\d{3})(\d)$/, '$1.$2.$3.$4-$5') : String(code);
}

module.exports = { normalizeProcedureCode };
