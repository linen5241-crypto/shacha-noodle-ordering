const express = require('express');
const router = express.Router();
const { verifyAdmin, optionalAuth } = require('../middleware/auth');
const c = require('../controllers/merchantController');

// 公开：登录前需要能发验证码、登录、自动登录、判断是否商家
router.post('/send-code', c.sendCode);
router.post('/login', c.login);
router.post('/auto-login', c.autoLogin);
router.post('/status', optionalAuth, c.status);

// 需要商家身份（与 /admin/* 同一套角色）
router.get('/me', verifyAdmin, c.me);
router.post('/unbind', verifyAdmin, c.unbind);

module.exports = router;
