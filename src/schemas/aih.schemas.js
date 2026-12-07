const { z } = require('zod');
const { AIH_STATUS_VALUES, ORIGIN_VALUES } = require('../constants');
const {
  intId, aihNumber, dateOnly, dateTime, sigtapCode, paginationQuery,
} = require('./common');

const SORT_FIELDS = ['createdAt', 'requestedAt', 'id', 'patient', 'procedure', 'procedureCode', 'specialty', 'highCost', 'status', 'origin'];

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

/** ?highCost=true|false (query string chega como texto) -> boolean */
const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

const surgicalNotice = z.string().trim().min(1).max(30);

module.exports = {
  list: {
    query: z.object({
      search: z.string().trim().optional(),
      status: z.enum(AIH_STATUS_VALUES).optional(),
      procedure: z.string().trim().optional(),
      specialty: z.string().trim().optional(),
      highCost: booleanQuery.optional(),
      origin: z.enum(ORIGIN_VALUES).optional(),
      createdFrom: dateOrDateTime.optional(),
      createdTo: dateOrDateTime.optional(),
      requestedFrom: dateOrDateTime.optional(),
      requestedTo: dateOrDateTime.optional(),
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
        procedure: z.string().trim().min(1).max(255).optional(),
        specialty: z.string().trim().min(1).max(120),
        doctor: z.string().trim().min(1).max(200),
        requestedAt: dateTime,
        origin: z.enum(ORIGIN_VALUES),
      })
      .strict(),
  },
  sync: {
    body: z.object({ from: dateOnly.optional(), to: dateOnly.optional() }).strict(),
  },
  syncHistory: {
    query: z.object({
      limit: z.coerce.number().int().min(1).default(50).transform((n) => Math.min(n, 200)),
      status: z.enum(['ok', 'erro', 'executando']).optional(),
    }),
  },
  updateStatus: {
    params: z.object({ id: aihNumber }),
    body: z
      .object({
        status: z.enum(AIH_STATUS_VALUES),
        surgeryDate: dateOnly.optional(),
        surgicalNotice: surgicalNotice.nullable().optional(),
      })
      .strict(),
  },
  revert: {
    params: z.object({ id: aihNumber }),
    body: z
      .object({
        reason: z.string().trim().min(3, 'Informe o motivo da reversão (mín. 3 caracteres)').max(500),
      })
      .strict(),
  },
};