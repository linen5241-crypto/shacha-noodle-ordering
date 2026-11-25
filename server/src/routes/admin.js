const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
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
// 首页轮播图（商家后台上传）
router.put('/store/banners', storeController.setBanners);
// 营业时间 / 起送价 / 配送费
router.put('/store/settings', storeController.updateSettings);
// 新单推送配置（存数据库，换机器不丢）+ 测试推送
router.get('/store/notify', storeController.getNotify);
router.put('/store/notify', storeController.setNotify);
router.post('/notify-test', storeController.testNotify);

router.post('/categories', categoryController.create);
router.put('/categories/:id', categoryController.update);
router.delete('/categories/:id', categoryController.remove);
// 分类排序（商家调整点单页左侧分类的顺序）
router.post('/categories/:id/move', categoryController.move);
router.post('/categories/:id/move-end', categoryController.moveToEnd);

router.post('/dishes', dishController.create);
router.put('/dishes/:id', dishController.update);
router.delete('/dishes/:id', dishController.remove);
router.patch('/dishes/:id/status', dishController.updateStatus);
// 菜品上移/下移（商家在小程序里长按操作）
router.post('/dishes/:id/move', dishController.move);

router.get('/orders', adminController.listOrders);
router.get('/orders/:id', adminController.getOrder);
router.put('/orders/:id/status', adminController.updateOrderStatus);
router.put('/orders/:id/confirm-payment', require('../controllers/orderController').confirmPayment);

router.get('/stats', adminController.stats);

// ---------------------------------------------------------------------------
// 图片上传（商家在小程序里给菜品传照片）
//   POST /api/v1/admin/upload   multipart/form-data, 字段名 file
//   存储：<UPLOAD_DIR>/YYYYMM/<时间戳-随机>.<ext>，落盘后由 /uploads 静态提供
//   返回：{ url: '/uploads/202611/xxx.jpg', fullUrl: 'https://域名/uploads/...' }
// 小程序里 wx.uploadFile 直接把 fullUrl 存进 dishes.image 即可。
// ---------------------------------------------------------------------------
const UPLOAD_ROOT = process.env.UPLOAD_DIR || path.resolve(__dirname, '../../uploads');
const PUBLIC_BASE = String(process.env.PUBLIC_BASE || '').replace(/\/+$/, '');
const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];

try { fs.mkdirSync(UPLOAD_ROOT, { recursive: true }); } catch (e) { /* 启动时目录建不出来，上传时会再试 */ }

const storage = multer.diskStorage({
  destination(req, file, cb) {
    const d = new Date();
    const sub = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0');
    const dir = path.join(UPLOAD_ROOT, sub);
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* ignore */ }
    cb(null, dir);
  },
  filename(req, file, cb) {
    let ext = path.extname(String(file.originalname || '')).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) ext = '.jpg';
    cb(null, Date.now() + '-' + Math.random().toString(36).slice(2, 8) + ext);
  }
});

const uploader = multer({
  storage,
  limits: { fileSize: MAX_SIZE, files: 1 },
  fileFilter(req, file, cb) {
    if (!/^image\//.test(file.mimetype || '')) return cb(new Error('只支持图片文件'));
    return cb(null, true);
  }
});

router.post('/upload', (req, res) => {
  uploader.single('file')(req, res, (err) => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? '图片不能超过 5MB' : (err.message || '上传失败');
      return res.status(400).json({ code: 400, message: msg });
    }
    if (!req.file) return res.status(400).json({ code: 400, message: '没有收到文件' });
    const rel = '/uploads' + req.file.path.slice(UPLOAD_ROOT.length).split(path.sep).join('/');
    return res.json({
      code: 0,
      data: { url: rel, fullUrl: PUBLIC_BASE ? PUBLIC_BASE + rel : rel, size: req.file.size },
      message: 'ok'
    });
  });
});

module.exports = router;
