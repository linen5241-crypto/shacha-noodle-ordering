const express = require('express');
const router = express.Router();
const c = require('../controllers/storeController');
router.get('/', c.getStore);
module.exports = router;
