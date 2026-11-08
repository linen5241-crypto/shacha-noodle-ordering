const express = require('express');
const router = express.Router();
const { verifyAdmin } = require('../middleware/auth');
const authController = require('../controllers/authController');
const categoryController = require('../controllers/categoryController');
const dishController = require('../controllers/dishController');
const adminController = require('../controllers/adminController');
const storeController = require('../controllers/storeController');

router.post('/login', authController.adminLogin);

router.use(verifyAdmin);

// 管理端也需要读取列表（后台的菜品/分类页依赖这两个接口）
router.get('/categories', categoryController.list);
router.get('/dishes', dishController.list);

// 暂停 / 恢复接单
router.put('/store/accepting', storeController.setAccepting);
router.put('/store/payment', storeController.setPayment);

router.post('/categories', categoryController.create);
router.put('/categories/:id', categoryController.update);
router.delete('/categories/:id', categoryController.remove);

router.post('/dishes', dishController.create);
router.put('/dishes/:id', dishController.update);
router.delete('/dishes/:id', dishController.remove);
router.patch('/dishes/:id/status', dishController.updateStatus);

router.get('/orders', adminController.listOrders);
router.get('/orders/:id', adminController.getOrder);
router.put('/orders/:id/status', adminController.updateOrderStatus);
router.put('/orders/:id/confirm-payment', require('../controllers/orderController').confirmPayment);

router.get('/stats', adminController.stats);

module.exports = router;
