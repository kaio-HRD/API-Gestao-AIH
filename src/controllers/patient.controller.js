const patients = require('../services/patient.service');
const aihs = require('../services/aih.service');
const asyncHandler = require('../utils/asyncHandler');
const { send } = require('../utils/response');

exports.list = asyncHandler(async (req, res) => send(res, await patients.list(req.query)));
exports.getById = asyncHandler(async (req, res) => send(res, await patients.getById(req.params.id)));
exports.summary = asyncHandler(async (req, res) => send(res, await patients.summary(req.params.id)));
exports.aihs = asyncHandler(async (req, res) => send(res, await aihs.listByPatient(req.params.id)));
