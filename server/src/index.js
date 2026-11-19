require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');

const app = express();

// 部署在 Nginx 后面时，让 req.ip / 日志拿到真实客户端 IP
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

// CORS：生产用 CORS_ORIGINS 限定来源（逗号分隔）；留空则放开，仅适合本地开发
const corsOrigins = (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors(corsOrigins.length ? { origin: corsOrigins, credentials: false } : {}));
// 保留原始报文：微信支付回调验签必须用原始字节，不能用重新序列化的 JSON
app.use(express.json({
  verify: (req, res, buf) => { req.rawBody = buf; }
}));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

app.get('/health', (req, res) => {
  res.json({ code: 0, data: { status: 'ok' }, message: 'ok' });
});

const v1 = express.Router();
v1.use('/auth', require('./routes/auth'));
v1.use('/store', require('./routes/store'));
v1.use('/categories', require('./routes/categories'));
v1.use('/dishes', require('./routes/dishes'));
v1.use('/addresses', require('./routes/addresses'));
v1.use('/orders', require('./routes/orders'));
v1.use('/member', require('./routes/member'));
v1.post('/pay/notify', require('./controllers/orderController').notify);
v1.use('/admin', require('./routes/admin'));
v1.use('/merchant', require('./routes/merchant'));
v1.get('/health', (req, res) => res.json({ code: 0, data: { status: 'ok' }, message: 'ok' }));

app.use('/api/v1', v1);

// ---- 商家上传的菜品图片（/uploads/...）----
// 线上建议让 Nginx 直接托管；这里兜底一份，方便本机/没配 Nginx 环境直接用。
// 注意：路径必须和 routes/admin.js 里的 UPLOAD_ROOT 一致（都是 server/uploads）
const uploadRoot = process.env.UPLOAD_DIR || path.resolve(__dirname, '../uploads');
try { fs.mkdirSync(uploadRoot, { recursive: true }); } catch (e) { /* ignore */ }
app.use('/uploads', express.static(uploadRoot, { maxAge: '7d', index: false }));

// ---- 商家后台静态站点（与 API 同端口，手机/平板直接访问 http://<IP>:3000/） ----
// 构建产物在 admin/dist；没构建就跳过，不影响 API。
const adminDist = process.env.ADMIN_DIST || path.resolve(__dirname, '../../admin/dist');
const adminIndex = path.join(adminDist, 'index.html');
if (fs.existsSync(adminIndex)) {
  app.use(express.static(adminDist));
  // SPA 回退：非 /api 的 GET 都交给前端路由
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(adminIndex));
  console.log('商家后台已挂载: ' + adminDist);
} else {
  console.log('商家后台未构建（跳过静态挂载），需要时执行 cd admin && npm run build');
}

app.use((req, res) => {
  res.status(404).json({ code: 404, message: 'Not found' });
});

app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status || 500;
  res.status(status).json({ code: status, message: err.message || 'Internal Server Error' });
});

const port = Number(process.env.PORT || 3000);
// 监听地址：默认 0.0.0.0（本机开发时手机/局域网要能访问）；
// 放到 Nginx 后面时设 HOST=127.0.0.1，只监听回环，避免绕过反代直连。
const host = process.env.HOST || '0.0.0.0';
const wxAuth = require('./services/wxAuth');

app.listen(port, host, () => {
  console.log(`food-order-server listening on ${host}:${port}`);
  console.log('微信身份解析: ' + wxAuth.describeMode());
  if (wxAuth.mockAllowed()) {
    console.log('⚠  当前为 mock 身份模式，任何人都能伪造 openid —— 上线前必须配置 WX_APP_SECRET 并设 MOCK_OPENID=0');
  }
  // 新单推送：配置存在数据库（商家自己填），启动时读一次
  const merchantNotify = require('./services/merchantNotify');
  merchantNotify.init().then((desc) => {
    console.log('新单推送: ' + desc);
    if (!merchantNotify.isConfigured()) {
      console.log('⚠  未配置新单推送 —— 商家可在小程序「设置 → 新单推送」里填 webhook，或用 .env 的 MERCHANT_WEBHOOK_URL');
    }
  });
});
