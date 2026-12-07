const service = require('../services/checklist.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.get = asyncHandler(async (req, res) => send(res, await service.get(req.params.id)));
exports.put = asyncHandler(async (req, res) => send(res, await service.put(req.params.id, req.body, req.user)));

// 201 + { data: devolução, meta.aihStatusAlterado }; o responsável vem de req.user, nunca do corpo
exports.returnToPitStop = asyncHandler(async (req, res) => send(res, await service.returnToPitStop(req.params.id, req.body, req.user), 201));
exports.listReturns = asyncHandler(async (req, res) => send(res, await service.listReturns(req.params.id)));
