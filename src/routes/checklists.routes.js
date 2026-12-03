const router = require('express').Router();
const controller = require('../controllers/checklist.controller');
const validate = require('../middlewares/validate');
const schemas = require('../schemas/checklist.schemas');

router.get('/aihs/:id/checklist', validate(schemas.byAih), controller.get);
router.put('/aihs/:id/checklist', validate(schemas.put), controller.put);

module.exports = router;
