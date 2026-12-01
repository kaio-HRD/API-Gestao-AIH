const service = require('../services/consultation.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.list = asyncHandler(async (req, res) => send(res, await service.list(req.params.patientId)));
exports.create = asyncHandler(async (req, res) =>
  send(res, await service.create(req.params.patientId, req.body), 201));
exports.update = asyncHandler(async (req, res) => send(res, await service.update(req.params.id, req.body)));
