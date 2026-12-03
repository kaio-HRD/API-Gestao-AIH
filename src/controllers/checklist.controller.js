const service = require('../services/checklist.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.get = asyncHandler(async (req, res) => send(res, await service.get(req.params.id)));
exports.put = asyncHandler(async (req, res) => send(res, await service.put(req.params.id, req.body)));
