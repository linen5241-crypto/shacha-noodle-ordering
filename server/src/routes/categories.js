const express = require('express');
const router = express.Router();
const c = require('../controllers/categoryController');
router.get('/', c.list);
module.exports = router;
