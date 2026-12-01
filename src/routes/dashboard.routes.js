const router = require('express').Router();
const controller = require('../controllers/dashboard.controller');

router.get('/dashboard/aih-status', controller.aihStatus);
router.get('/dashboard/pending-exams', controller.pendingExams);

module.exports = router;
