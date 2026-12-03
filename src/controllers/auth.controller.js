const service = require('../services/auth.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.login = asyncHandler(async (req, res) => send(res, await service.login(req.body, req.ip)));
exports.me = (req, res) => send(res, service.me(req.user));
exports.changePassword = asyncHandler(async (req, res) =>
  send(res, await service.changePassword(req.user, req.body)));
