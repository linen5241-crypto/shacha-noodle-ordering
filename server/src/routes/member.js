const express = require('express');
const router = express.Router();
const { verifyUser } = require('../middleware/auth');
const c = require('../controllers/memberController');

router.use(verifyUser);
router.get('/summary', c.summary);
router.get('/points', c.points);

module.exports = router;
