const express = require('express');
const router = express.Router();
const c = require('../controllers/authController');
const { verifyUser } = require('../middleware/auth');

router.post('/wx-login', c.wxLogin);
router.post('/bind-phone', verifyUser, c.bindPhone);
router.get('/me', verifyUser, c.me);
router.post('/admin/login', c.adminLogin);

module.exports = router;
