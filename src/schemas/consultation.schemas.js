const { z } = require('zod');
const { CONSULTATION_STATUS, CONSULTATION_STATUS_VALUES } = require('../constants');
const { intId, aihNumber, dateOnly, optionalText } = require('./common');

module.exports = {
  byId: { params: z.object({ id: intId }) },
  list: { params: z.object({ aihId: aihNumber }) },
  create: {
    params: z.object({ aihId: aihNumber }),
    body: z
      .object({
        specialty: z.string().trim().min(1).max(120),
        status: z.enum(CONSULTATION_STATUS_VALUES).default(CONSULTATION_STATUS.PENDENTE),
        scheduledAt: dateOnly.optional(),
        notes: optionalText().optional(),
      })
      .strict(),
  },
  update: {
    params: z.object({ id: intId }),
    body: z
      .object({
        specialty: z.string().trim().min(1).max(120).optional(),
        status: z.enum(CONSULTATION_STATUS_VALUES).optional(),
        scheduledAt: dateOnly.nullable().optional(),
        notes: optionalText().nullable().optional(),
      })
      .strict()
      .refine((o) => Object.keys(o).length > 0, 'Informe ao menos um campo para atualizar'),
  },
};
