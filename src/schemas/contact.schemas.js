const { z } = require('zod');
const { CONTACT_REASON_VALUES, CONTACT_OUTCOME_VALUES } = require('../constants');
const { intId, aihNumber, optionalText } = require('./common');

module.exports = {
  byAih: { params: z.object({ aihId: aihNumber }) },
  byId: { params: z.object({ id: intId }) },
  create: {
    params: z.object({ aihId: aihNumber }),
    body: z
      .object({
        reason: z.enum(CONTACT_REASON_VALUES),
        outcome: z.enum(CONTACT_OUTCOME_VALUES),
        notes: optionalText().default(''),
      })
      .strict(),
  },
  update: {
    params: z.object({ id: intId }),
    body: z
      .object({
        outcome: z.enum(CONTACT_OUTCOME_VALUES).optional(),
        notes: optionalText().optional(),
      })
      .strict()
      .refine((o) => Object.keys(o).length > 0, 'Informe ao menos um campo para atualizar'),
  },
};
