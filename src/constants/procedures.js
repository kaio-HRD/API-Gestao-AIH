/**
 * Não existe mais lista fixa de procedimentos: eles vêm da tabela procedures_hight_cost, que é alimentada
 * pelas AIHs (sync com o Oracle e POST /aihs) e por POST /procedures.
 */

/** Nome gravado em aihs.procedure quando o MV não informa o procedimento. Não vira linha em procedures_hight_cost. */
const UNKNOWN_PROCEDURE_NAME = 'Não informado';

module.exports = { UNKNOWN_PROCEDURE_NAME };
