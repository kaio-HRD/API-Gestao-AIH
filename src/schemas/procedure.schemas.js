const { z } = require('zod');
const { intId, sigtapCode } = require('./common');

/** ?highCost=true|false (query string chega como texto) -> boolean */
const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

const name = z.string().trim().min(1).max(255);

module.exports = {
  list: {
    query: z.object({
      highCost: booleanQuery.optional(),
      search: z.string().trim().optional(), // parte do nome (sem acento) ou do código SIGTAP
    }),
  },
  create: {
    body: z
      .object({
        procedureCode: sigtapCode,
        procedure: name,
        highCost: z.boolean().optional(), // padrão: false
      })
      .strict(),
  },
  update: {
    params: z.object({ id: intId }),
    body: z
      .object({
        procedure: name.optional(),
        highCost: z.boolean().optional(),
      })
      .strict()
      .refine((b) => b.procedure !== undefined || b.highCost !== undefined, 'Informe procedure e/ou highCost'),
  },
};
