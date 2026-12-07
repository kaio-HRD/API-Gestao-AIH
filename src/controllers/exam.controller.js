const service = require('../services/exam.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');
const { PERM } = require('../constants/permissions');

exports.list = asyncHandler(async (req, res) => send(res, await service.list(req.params.aihId, req.query)));
exports.getById = asyncHandler(async (req, res) => send(res, await service.getById(req.params.id)));
exports.create = asyncHandler(async (req, res) =>
  send(res, await service.create(req.params.aihId, req.body, req.user), 201));
// Sem exams.write (só exams.schedule, o call center): o service limita o patch a data de agendamento e status.
exports.update = asyncHandler(async (req, res) => {
  const scheduleOnly = !req.user.permissions.includes(PERM.EXAMS_WRITE);
  send(res, await service.update(req.params.id, req.body, { scheduleOnly, user: req.user }));
});
exports.remove = asyncHandler(async (req, res) => send(res, await service.remove(req.params.id, req.user)));
exports.statusHistory = asyncHandler(async (req, res) => send(res, await service.getStatusHistory(req.params.id)));
