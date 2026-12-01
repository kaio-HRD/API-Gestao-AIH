const service = require('../services/lookup.service');
const { send } = require('../utils/response');

exports.get = (_req, res) => send(res, service.getLookups());
