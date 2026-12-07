const router = require('express').Router();
const controller = require('../controllers/exam.controller');
const validate = require('../middlewares/validate');
const { requirePermission } = require('../middlewares/auth');
const { PERM } = require('../constants/permissions');
const schemas = require('../schemas/exam.schemas');

router.get('/aihs/:aihId/exams', requirePermission(PERM.EXAMS_READ), validate(schemas.list), controller.list);
router.post('/aihs/:aihId/exams', requirePermission(PERM.EXAMS_WRITE), validate(schemas.create), controller.create);
router.get('/exams/:id', requirePermission(PERM.EXAMS_READ), validate(schemas.byId), controller.getById);
// exams.schedule (call center) só altera a data de agendamento e o status "Agendado": a regra está no service
router.patch('/exams/:id', requirePermission(PERM.EXAMS_WRITE, PERM.EXAMS_SCHEDULE), validate(schemas.update), controller.update);
router.delete('/exams/:id', requirePermission(PERM.EXAMS_WRITE), validate(schemas.byId), controller.remove);
// Histórico de status (tempo em cada status e quem fez): leitura, como o restante de exames. Funciona também para exame removido.
router.get('/exams/:id/status-history', requirePermission(PERM.EXAMS_READ), validate(schemas.byId), controller.statusHistory);

module.exports = router;
