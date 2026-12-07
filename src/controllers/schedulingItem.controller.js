const service = require('../services/schedulingItem.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.list = asyncHandler(async (req, res) => send(res, await service.list(req.query)));
exports.sync = asyncHandler(async (_req, res) => send(res, await service.sync()));
