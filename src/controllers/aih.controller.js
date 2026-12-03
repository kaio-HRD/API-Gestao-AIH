const service = require('../services/aih.service');
const syncService = require('../services/aihSync.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.list = asyncHandler(async (req, res) => send(res, await service.list(req.query)));
exports.getById = asyncHandler(async (req, res) => send(res, await service.getById(req.params.id)));
exports.create = asyncHandler(async (req, res) => send(res, await service.create(req.body), 201));
exports.updateStatus = asyncHandler(async (req, res) =>
  send(res, await service.updateStatus(req.params.id, req.body.status)));
exports.markDuplicate = asyncHandler(async (req, res) => send(res, await service.markDuplicate(req.params.id)));
exports.sync = asyncHandler(async (req, res) => send(res, await syncService.sync(req.body)));
