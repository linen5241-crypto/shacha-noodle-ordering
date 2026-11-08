const express = require('express');
const router = express.Router();
const c = require('../controllers/dishController');
router.get('/', c.list);
module.exports = router;
