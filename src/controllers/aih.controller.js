const service = require('../services/aih.service');
const syncService = require('../services/aihSync.service');
const syncStatusService = require('../services/aihSyncStatus.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.list = asyncHandler(async (req, res) => send(res, await service.list(req.query)));
exports.getById = asyncHandler(async (req, res) => send(res, await service.getById(req.params.id, req.user)));
exports.create = asyncHandler(async (req, res) => send(res, await service.create(req.body, req.user), 201));
exports.updateStatus = asyncHandler(async (req, res) =>
  send(res, await service.updateStatus(req.params.id, req.body.status, req.user, {
    surgeryDate: req.body.surgeryDate,
    surgicalNotice: req.body.surgicalNotice,
  })));
exports.revert = asyncHandler(async (req, res) =>
  send(res, await service.revert(req.params.id, req.body, req.user)));
exports.listReverts = asyncHandler(async (req, res) => send(res, await service.listReverts(req.params.id)));
exports.markDuplicate = asyncHandler(async (req, res) => send(res, await service.markDuplicate(req.params.id, req.user)));
exports.statusHistory = asyncHandler(async (req, res) => send(res, await service.getStatusHistory(req.params.id)));
// O sync do Oracle é automático: no histórico fica sem responsável (changed_by NULL).
exports.sync = asyncHandler(async (req, res) => send(res, await syncService.sync(req.body, { source: 'manual', actor: req.user })));
exports.syncStatus = asyncHandler(async (_req, res) => send(res, await syncStatusService.getStatus()));
exports.syncHistory = asyncHandler(async (req, res) => send(res, await syncStatusService.getHistory(req.query)));