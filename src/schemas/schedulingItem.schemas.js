const { z } = require('zod');
const { SCHEDULING_ITEM_TYPE_VALUES } = require('../constants');

module.exports = {
  list: {
    query: z.object({
      type: z.enum(SCHEDULING_ITEM_TYPE_VALUES).optional(),   // I = imagem, A = ambulatório
      active: z.enum(['true', 'false', 'all']).optional(),    // padrão: só os ativos
      search: z.string().trim().optional(),                   // parte do nome (sem acento) ou o código
    }),
  },
  sync: { body: z.object({}).strict() },
};
