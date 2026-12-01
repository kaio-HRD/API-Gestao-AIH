const { z } = require('zod');
const { CONTACT_REASON_VALUES, CONTACT_OUTCOME_VALUES } = require('../constants');
const { intId, aihNumber, optionalText } = require('./common');

module.exports = {
  byPatient: { params: z.object({ patientId: intId }) },
  create: {
    params: z.object({ patientId: intId }),
    body: z
      .object({
        aihId: aihNumber.optional(),
        reason: z.enum(CONTACT_REASON_VALUES),
        outcome: z.enum(CONTACT_OUTCOME_VALUES),
        notes: optionalText().default(''),
      })
      .strict(),
  },
};
