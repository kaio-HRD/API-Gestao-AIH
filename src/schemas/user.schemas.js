const { z } = require('zod');
const { intId } = require('./common');
const { password } = require('./auth.schemas');

const username = z.string().trim().min(3).max(100)
  .regex(/^[A-Za-z0-9._@-]+$/, 'Use apenas letras, números, ponto, hífen, sublinhado e @');
const boolQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

module.exports = {
  list: {
    query: z.object({
      search: z.string().trim().max(100).optional(),
      roleId: intId.optional(),
      active: boolQuery.optional(),
    }),
  },
  byId: { params: z.object({ id: intId }) },
  create: {
    body: z.object({
      name: z.string().trim().min(1).max(200),
      username,
      password,
      roleId: intId,
    }).strict(),
  },
  update: {
    params: z.object({ id: intId }),
    body: z.object({
      name: z.string().trim().min(1).max(200).optional(),
      roleId: intId.optional(),
      active: z.boolean().optional(),
    }).strict().refine((o) => Object.keys(o).length > 0, 'Informe ao menos um campo para atualizar'),
  },
  resetPassword: {
    params: z.object({ id: intId }),
    body: z.object({ password }).strict(),
  },
  setRolePermissions: {
    params: z.object({ id: intId }),
    body: z.object({ permissions: z.array(z.string().trim().min(1).max(60)).max(100) }).strict(),
  },
};
