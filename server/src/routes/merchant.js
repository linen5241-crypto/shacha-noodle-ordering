const express = require('express');
const router = express.Router();
const { verifyAdmin, optionalAuth } = require('../middleware/auth');
const c = require('../controllers/merchantController');

// 公开：登录前需要能发验证码、登录、自动登录、判断是否商家
router.post('/send-code', c.sendCode);
router.post('/login', c.login);
// 密码登录：不需要短信，商家用「手机号 + 后台密码」即可
router.post('/login-password', c.loginWithPassword);
// 商家自己设/改密码（需要商家 token）
router.post('/change-password', verifyAdmin, c.changePassword);
router.post('/auto-login', c.autoLogin);
router.post('/status', optionalAuth, c.status);

// 需要商家身份（与 /admin/* 同一套角色）
router.get('/me', verifyAdmin, c.me);
router.post('/unbind', verifyAdmin, c.unbind);

module.exports = router;
