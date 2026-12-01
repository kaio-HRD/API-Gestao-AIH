const { ORIGIN, OPEN_AIH_CRITERIA } = require('../constants');

const isUrgencia = (aih) => aih.origin === ORIGIN.URGENCIA;

/** AIH ambulatorial aberta = origem Ambulatorial e status fora de duplicada/cancelada. */
const isOpenOutpatient = (aih) =>
  aih.origin === OPEN_AIH_CRITERIA.origin && !OPEN_AIH_CRITERIA.excludeStatuses.includes(aih.status);

const duplicateKey = (patientId, procedureCode) => `${patientId}|${procedureCode}`;

module.exports = { isUrgencia, isOpenOutpatient, duplicateKey };
