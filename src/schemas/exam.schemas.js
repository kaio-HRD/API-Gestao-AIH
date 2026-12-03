const { z } = require('zod');
const { EXAM_CATEGORY, EXAM_CATEGORY_VALUES, EXAM_STATUS, EXAM_STATUS_VALUES } = require('../constants');
const { intId, aihNumber, dateTime, optionalText } = require('./common');

const atLeastOne = (o) => Object.keys(o).length > 0;

module.exports = {
  list: {
    params: z.object({ aihId: aihNumber }),
    query: z.object({
      category: z.enum(EXAM_CATEGORY_VALUES).optional(),
      status: z.enum(EXAM_STATUS_VALUES).optional(),
    }),
  },
  create: {
    params: z.object({ aihId: aihNumber }),
    body: z
      .object({
        name: z.string().trim().min(1).max(200),
        category: z.enum(EXAM_CATEGORY_VALUES).default(EXAM_CATEGORY.NAO_CLASSIFICADO),
        status: z.enum(EXAM_STATUS_VALUES).default(EXAM_STATUS.PENDENTE),
        scheduledAt: dateTime.optional(),
        notes: optionalText().optional(),
      })
      .strict(),
  },
  update: {
    params: z.object({ id: intId }),
    body: z
      .object({
        name: z.string().trim().min(1).max(200).optional(),
        category: z.enum(EXAM_CATEGORY_VALUES).optional(),
        status: z.enum(EXAM_STATUS_VALUES).optional(),
        scheduledAt: dateTime.nullable().optional(),
        notes: optionalText().nullable().optional(),
      })
      .strict()
      .refine(atLeastOne, 'Informe ao menos um campo para atualizar'),
  },
  byId: { params: z.object({ id: intId }) },
};
