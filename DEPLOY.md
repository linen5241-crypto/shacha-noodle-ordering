# DEPLOY.md — 上线部署（`api.lin11.top`）

> 前提：域名 `lin11.top` **ICP 备案已通过**（未通过的域名微信小程序后台会拒绝配置）。

## 0. 域名规划

| 子域名 | 用途 | 是否需要备案 |
|---|---|---|
| `api.lin11.top` | 后端 API（小程序请求） | 需要（微信强制） |
| `admin.lin11.top` | 商家后台网页（可选） | 需要（同主域名） |

小程序只能请求 **HTTPS** 且 **已备案** 的域名，不能用 IP、不能带端口。

DNS 记录：

```
类型   主机记录   记录值
A      api        <服务器公网 IP>
A      admin      <服务器公网 IP>   （可选）
```

---

## 1. 服务器

最低配置：**1 核 2G / 40G 盘**，Ubuntu 22.04 或 24.04。

```bash
# 用 root 或 sudo 执行
apt update && apt install -y curl git nginx mysql-server
# Node 24
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt install -y nodejs
node -v   # 应为 v24.x
```

安全组 / 防火墙放行 **80、443**，**3306 不要对外开放**。

---

## 2. 数据库

```bash
sudo mysql
```

```sql
CREATE DATABASE food_order CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'foodapp'@'localhost' IDENTIFIED BY '换成强密码';
GRANT ALL PRIVILEGES ON food_order.* TO 'foodapp'@'localhost';
FLUSH PRIVILEGES;
```

---

## 3. 部署代码

```bash
adduser --system --group foodapp
mkdir -p /srv/food && cd /srv/food
git clone https://github.com/linen5241-crypto/shacha-noodle-ordering.git .
cd server && npm ci --omit=dev
```

`server/.env`：**必须重新生成 `JWT_SECRET`**，不要用仓库里开发时那个。

```ini
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=foodapp
DB_PASSWORD=<强密码>
DB_NAME=food_order

PORT=3000
NODE_ENV=production
JWT_SECRET=<用 openssl rand -hex 32 生成>
TRUST_PROXY=1
CORS_ORIGINS=https://admin.lin11.top

WX_APPID=wx475e5fc77193271f
WX_APP_SECRET=<你的 secret>
MOCK_OPENID=0

# 微信支付（未接可留空 = 模拟支付）
WXPAY_MCHID=
WXPAY_SERIAL_NO=
WXPAY_APIV3_KEY=
WXPAY_PRIVATE_KEY_PATH=
WXPAY_NOTIFY_URL=https://api.lin11.top/api/v1/pay/notify
WXPAY_PLATFORM_CERT_PATH=

MERCHANT_WEBHOOK_URL=<企业微信机器人地址>
PUSHPLUS_TOKEN=
```

```bash
chown -R foodapp:foodapp /srv/food
chmod 600 /srv/food/server/.env
```

初始化数据库：

```bash
cd /srv/food/server
sudo -u foodapp node scripts/initDb.js   # 建表 + 种子数据
sudo -u foodapp node scripts/migrate.js  # 增量迁移
```

> ⚠ 种子数据里后台账号是 `admin / admin123`。**上线第一件事就是改密码**，或者直接改 `admins` 表。

---

## 4. 进程守护（PM2）

```bash
npm i -g pm2
cd /srv/food/server
sudo -u foodapp pm2 start src/index.js --name shacha-api
sudo -u foodapp pm2 startup systemd -u foodapp --hp /srv/food
sudo -u foodapp pm2 save
```

日志：`pm2 logs shacha-api`

---

## 5. Nginx + HTTPS

`/etc/nginx/sites-available/api.lin11.top`：

```nginx
server {
    listen 80;
    server_name api.lin11.top;

    # 微信支付回调需要原始 body，交给 Node 自己处理即可
    client_max_body_size 8m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

```bash
ln -s /etc/nginx/sites-available/api.lin11.top /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
```

申请证书（免费，自动续期）：

```bash
apt install -y certbot python3-certbot-nginx
certbot --nginx -d api.lin11.top
```

验证：

```bash
curl https://api.lin11.top/api/v1/health
# 期望 {"code":0,"data":{"status":"ok"},"message":"ok"}
```

---

## 6. 小程序后台配置

「开发与服务 → 开发管理 → 开发设置 → 服务器域名」：

| 类型 | 填 |
|---|---|
| request 合法域名 | `https://api.lin11.top` |
| uploadFile / downloadFile | 需要时再加 |

注意：
- 只能填 HTTPS，**不能带端口和路径**
- 每月可修改 **5 次**，别乱填
- 域名必须已备案，否则保存时报错

配置完成后，小程序正式版会自动走 `https://api.lin11.top/api/v1`
（`miniprogram/utils/config.js` 里已按 `envVersion === 'release'` 自动切换）。

---

## 7. 商家后台（可选）

生产构建：

```bash
cd /srv/food/admin && npm ci && npm run build
# 产物在 admin/dist
```

用 Nginx 托管并用 `/api` 反代到后端（同域，最省事）：

```nginx
server {
    listen 443 ssl;
    server_name admin.lin11.top;
    root /srv/food/admin/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

后台是纯前端，`admin/src/api.js` 用的是相对路径 `/api`，同域即可，不用配 CORS。

---

## 8. 微信支付（接真实支付时）

1. 小程序后台「功能 → 微信支付」绑定商户号
2. 商户平台 → 账户中心 → API 安全：
   - 设置 **APIv3 密钥**（32 位）
   - 申请 **商户 API 证书**，下载 `apiclient_key.pem`
   - 记录 **证书序列号**
3. 下载 **平台证书**（用于回调验签），填 `WXPAY_PLATFORM_CERT_PATH`
4. 配置支付回调域名 `https://api.lin11.top/api/v1/pay/notify`
5. 把 `apiclient_key.pem` 和平台证书放到服务器，权限 600

> 回调验签代码已实现并通过自签测试（`server/scripts/test-notify-signature.js`），
> 只是没有真实证书所以没跑过真单。

---

## 9. 上线检查清单

- [ ] 备案通过，`api.lin11.top` 能 `curl` 到 health
- [ ] `JWT_SECRET` 是新生成的，不是仓库里那个
- [ ] 后台 `admin` 密码已改（默认 `admin123` 非常危险）
- [ ] `MOCK_OPENID=0`（留空也行，因为配了 AppSecret）
- [ ] `NODE_ENV=production`
- [ ] `.env` 权限 600，且不在 git 里
- [ ] 数据库不对公网开放
- [ ] 小程序后台已配 request 合法域名
- [ ] 商家手机号已写入 `admins.phone`
- [ ] 企业微信机器人能收到新单
- [ ] 备份：`mysqldump` 定时任务（建议每天）

备份示例（每天 3 点）：

```bash
# crontab -e
0 3 * * * mysqldump -u foodapp -p'密码' food_order | gzip > /srv/backup/food_$(date +\%F).sql.gz
```

---

## 10. 本地开发的注意事项

- 后端测试脚本用假 code，真实模式下会被拒。另起 mock 身份服务：
  ```bash
  PORT=3100 MOCK_OPENID=1 node src/index.js
  E2E_BASE=http://localhost:3100 node scripts/e2e-api.js
  E2E_BASE=http://localhost:3100/api/v1 node scripts/e2e-merchant.js
  ```
- 真机预览：`miniprogram/utils/config.js` 里填 `LAN_IP`，开发者工具勾「不校验合法域名」。
