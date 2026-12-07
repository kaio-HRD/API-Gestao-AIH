const service = require('../services/procedure.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.list = asyncHandler(async (req, res) => send(res, await service.list(req.query)));
exports.create = asyncHandler(async (req, res) => send(res, await service.create(req.body), 201));
exports.update = asyncHandler(async (req, res) => send(res, await service.update(req.params.id, req.body)));
