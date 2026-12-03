const router = require('express').Router();
const controller = require('../controllers/exam.controller');
const validate = require('../middlewares/validate');
const schemas = require('../schemas/exam.schemas');

router.get('/aihs/:aihId/exams', validate(schemas.list), controller.list);
router.post('/aihs/:aihId/exams', validate(schemas.create), controller.create);
router.get('/exams/:id', validate(schemas.byId), controller.getById);
router.patch('/exams/:id', validate(schemas.update), controller.update);
router.delete('/exams/:id', validate(schemas.byId), controller.remove);

module.exports = router;
