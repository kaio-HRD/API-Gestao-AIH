const { z } = require('zod');
const { AIH_STATUS_VALUES, COST_VALUES, ORIGIN_VALUES } = require('../constants');
const {
  intId, aihNumber, dateOnly, dateTime, sigtapCode, paginationQuery,
} = require('./common');

const SORT_FIELDS = ['createdAt', 'id', 'patient', 'procedure', 'procedureCode', 'specialty', 'cost', 'status', 'origin'];

/** "createdAt:desc" | "patient" (asc por padrão) -> { field, dir } */
const sort = z
  .string()
  .regex(new RegExp(`^(${SORT_FIELDS.join('|')})(:(asc|desc))?$`), `sort deve ser campo[:asc|:desc]; campos: ${SORT_FIELDS.join(', ')}`)
  .optional()
  .transform((v) => {
    const [field, dir = 'asc'] = (v ?? 'createdAt:desc').split(':');
    return { field, dir };
  });

const dateOrDateTime = z.union([dateOnly, dateTime]);

module.exports = {
  list: {
    query: z.object({
      search: z.string().trim().optional(),
      status: z.enum(AIH_STATUS_VALUES).optional(),
      procedure: z.string().trim().optional(),
      specialty: z.string().trim().optional(),
      cost: z.enum(COST_VALUES).optional(),
      origin: z.enum(ORIGIN_VALUES).optional(),
      createdFrom: dateOrDateTime.optional(),
      createdTo: dateOrDateTime.optional(),
      sort,
      ...paginationQuery,
    }),
  },
  byId: { params: z.object({ id: aihNumber }) },
  create: {
    body: z
      .object({
        id: aihNumber,
        patientId: intId,
        procedureCode: sigtapCode,
        // Opcionais quando o código existe na lista SIGTAP (preenchidos a partir dela)
        procedure: z.string().trim().min(1).max(255).optional(),
        cost: z.enum(COST_VALUES).optional(),
        specialty: z.string().trim().min(1).max(120),
        doctor: z.string().trim().min(1).max(200),
        requestedAt: dateTime,
        origin: z.enum(ORIGIN_VALUES),
      })
      .strict(),
  },
  updateStatus: {
    params: z.object({ id: aihNumber }),
    body: z.object({ status: z.enum(AIH_STATUS_VALUES) }).strict(),
  },
};
