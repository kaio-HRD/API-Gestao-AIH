const C = require('../constants');

function getLookups() {
  return {
    data: {
      aihStatuses: C.AIH_STATUS_VALUES,
      costs: C.COST_VALUES,
      origins: C.ORIGIN_VALUES,
      specialties: C.SPECIALTIES,
      procedures: C.PROCEDURES.map(({ code, name, defaultCost, specialty }) => ({
        code, name, defaultCost, specialty,
      })),
      examCategories: C.EXAM_CATEGORY_VALUES,
      examStatuses: C.EXAM_STATUS_VALUES,
      consultationStatuses: C.CONSULTATION_STATUS_VALUES,
      contactReasons: C.CONTACT_REASON_VALUES,
      contactOutcomes: C.CONTACT_OUTCOME_VALUES,
    },
  };
}

module.exports = { getLookups };
