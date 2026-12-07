const router = require('express').Router();
const { requirePermission } = require('../middlewares/auth');
const { PERM } = require('../constants/permissions');
const controller = require('../controllers/dashboard.controller');

router.get('/dashboard/aih-status', requirePermission(PERM.DASHBOARD_READ), controller.aihStatus);
router.get('/dashboard/pending-exams', requirePermission(PERM.DASHBOARD_READ), controller.pendingExams);
router.get('/dashboard/pending-consultations', requirePermission(PERM.DASHBOARD_READ), controller.pendingConsultations);

module.exports = router;
