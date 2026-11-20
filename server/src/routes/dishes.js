const express = require('express');
const router = express.Router();
const c = require('../controllers/dishController');
router.get('/', c.listPublic);
module.exports = router;
