const service = require('../services/dashboard.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.aihStatus = asyncHandler(async (_req, res) => send(res, await service.aihStatus()));
exports.pendingExams = asyncHandler(async (_req, res) => send(res, await service.pendingExams()));
exports.pendingConsultations = asyncHandler(async (_req, res) => send(res, await service.pendingConsultations()));
