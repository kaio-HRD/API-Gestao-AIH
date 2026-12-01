const service = require('../services/contact.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.list = asyncHandler(async (req, res) => send(res, await service.list(req.params.patientId)));
exports.limits = asyncHandler(async (req, res) => send(res, await service.limits(req.params.patientId)));
exports.create = asyncHandler(async (req, res) =>
  send(res, await service.create(req.params.patientId, req.body), 201));
