const service = require('../services/contact.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.list = asyncHandler(async (req, res) => send(res, await service.list(req.params.aihId)));
exports.limits = asyncHandler(async (req, res) => send(res, await service.limits(req.params.aihId)));
exports.create = asyncHandler(async (req, res) =>
  send(res, await service.create(req.params.aihId, req.body, req.user), 201));
exports.getById = asyncHandler(async (req, res) => send(res, await service.getById(req.params.id)));
exports.update = asyncHandler(async (req, res) => send(res, await service.update(req.params.id, req.body)));
exports.remove = asyncHandler(async (req, res) => {
  await service.remove(req.params.id);
  res.status(204).end();
});
