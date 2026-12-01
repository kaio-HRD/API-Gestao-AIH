const router = require('express').Router();
const controller = require('../controllers/lookup.controller');

router.get('/lookups', controller.get);

module.exports = router;
