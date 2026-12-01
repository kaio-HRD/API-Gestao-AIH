const router = require('express').Router();
const controller = require('../controllers/patient.controller');
const validate = require('../middlewares/validate');
const schemas = require('../schemas/patient.schemas');

router.get('/patients', validate(schemas.list), controller.list);
router.get('/patients/:id', validate(schemas.byId), controller.getById);
router.get('/patients/:id/summary', validate(schemas.byId), controller.summary);
router.get('/patients/:id/aihs', validate(schemas.byId), controller.aihs);

module.exports = router;
