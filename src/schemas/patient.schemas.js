const { z } = require('zod');
const { intId, paginationQuery } = require('./common');

module.exports = {
  list: { query: z.object({ search: z.string().trim().optional(), ...paginationQuery }) },
  byId: { params: z.object({ id: intId }) },
};
