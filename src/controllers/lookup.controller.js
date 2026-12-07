const service = require('../services/lookup.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.get = asyncHandler(async (_req, res) => send(res, await service.getLookups()));
