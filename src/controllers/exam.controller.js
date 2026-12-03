const service = require('../services/exam.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.list = asyncHandler(async (req, res) => send(res, await service.list(req.params.aihId, req.query)));
exports.getById = asyncHandler(async (req, res) => send(res, await service.getById(req.params.id)));
exports.create = asyncHandler(async (req, res) =>
  send(res, await service.create(req.params.aihId, req.body), 201));
exports.update = asyncHandler(async (req, res) => send(res, await service.update(req.params.id, req.body)));
exports.remove = asyncHandler(async (req, res) => send(res, await service.remove(req.params.id)));
