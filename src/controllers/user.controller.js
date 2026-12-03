const users = require('../services/user.service');
const roles = require('../services/role.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.list = asyncHandler(async (req, res) => send(res, await users.list(req.query, req.user)));
exports.getById = asyncHandler(async (req, res) => send(res, await users.getById(req.params.id, req.user)));
exports.create = asyncHandler(async (req, res) => send(res, await users.create(req.body, req.user), 201));
exports.update = asyncHandler(async (req, res) =>
  send(res, await users.update(req.params.id, req.body, req.user)));
exports.resetPassword = asyncHandler(async (req, res) =>
  send(res, await users.resetPassword(req.params.id, req.body, req.user)));

exports.listRoles = asyncHandler(async (req, res) => send(res, await roles.list(req.user)));
exports.listPermissions = asyncHandler(async (_req, res) => send(res, await roles.listPermissions()));
exports.setRolePermissions = asyncHandler(async (req, res) =>
  send(res, await roles.setPermissions(req.params.id, req.body.permissions, req.user)));
