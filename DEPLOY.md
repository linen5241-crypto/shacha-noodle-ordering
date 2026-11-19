# DEPLOY.md — 部署

> 当前阶段：**先跑在这台电脑上**（备案和服务器到位前），到位后再迁到旧电脑当服务器。
> 两条路线都在这里，按需要的章节看。

---

## 阶段一：本机临时运行（现在）

API 和商家后台**同一个端口**，不用单独起前端。

### 开机 / 登录自启

```powershell
powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1
```

注册到 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`，用户登录后静默启动
MariaDB + API + Cloudflare 隧道，日志写 `logs\stack.log`。

取消：

```powershell
powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1 -Uninstall
```

⚠ 三个限制，都不是能绕过去的：
- 只在**登录后**触发，不是开机触发；无人值守要配自动登录
- 本机没有管理员权限，`schtasks` 创建计划任务会被拒绝
- 往启动文件夹写 `.vbs` 被系统策略拦截，所以改用注册表 Run 键

### 一条命令启动

```powershell
powershell -ExecutionPolicy Bypass -File .\start-local.ps1
```

脚本会依次起 MariaDB、API，然后打印可访问地址。

### 访问地址

| 用途 | 地址 |
|---|---|
| 商家后台（本机） | `http://localhost:3000/` |
| 商家后台（同网设备） | `http://192.168.31.157:3000/` |
| 小程序 API | `http://192.168.31.157:3000/api/v1` |

账号 `admin / admin123`。

### 手机访问不了？

Windows 防火墙默认拦入站。用**管理员** PowerShell 执行一次：

```powershell
netsh advfirewall firewall add rule name="Shacha3000" dir=in action=allow protocol=TCP localport=3000
```

### 小程序真机调试

1. `miniprogram/utils/config.js` 里 `LAN_IP` 已设为 `192.168.31.157`
2. 微信开发者工具 → 详情 → 本地设置 → 勾选**「不校验合法域名、web-view、TLS 版本以及 HTTPS 证书」**
3. 点工具栏「真机调试」扫码

⚠️ 真机**体验版/正式版不行**——它们强制 HTTPS + 已备案域名。
手机和电脑要在同一个 Wi-Fi。

### 改了后台代码要重新构建

商家后台是静态文件，改完得重建：

```powershell
cd admin; npm run build
```

然后刷新页面（API 服务不用重启）。

---

## 阶段二：迁移到旧电脑当服务器

### 1. 旧电脑装环境

- Node.js 24
- MariaDB 11.4（或 MySQL 8）
- 可选：Nginx（有域名和 HTTPS 时再用）

### 2. 拷贝代码

```powershell
git clone https://github.com/linen5241-crypto/shacha-noodle-ordering.git
```

或者直接复制整个目录（含未提交的 `server/.env`，它不在 git 里）。

### 3. 迁移数据库

**旧机导出：**

```powershell
& '<MariaDB目录>\bin\mysqldump.exe' -u root -p shacha_dev_pw --databases food_order > food_order.sql
```

**新机导入：**

```powershell
& '<MariaDB目录>\bin\mariadb.exe' -u root -p < food_order.sql
```

### 4. 必须一起搬的文件

| 文件 | 说明 |
|---|---|
| `server/.env` | JWT_SECRET、WX_APP_SECRET、企微 webhook —— **不在 git 里，丢了就得重配** |
| `admin/dist/` | 商家后台构建产物，或在新机重新 `npm run build` |
| `miniprogram/images/pay/` | 收款码图片（如果用本地路径） |

### 5. 改这三处路径/IP

1. `start-local.ps1` 顶部：`$DbHome`、`$DbIni`、`$NodeExe`
2. `miniprogram/utils/config.js`：`LAN_IP` 改成新电脑 IP
3. 如果走域名：`config.js` 里的 `PROD_URL`

### 6. 验证

浏览器打开 `http://<新IP>:3000/api/v1/health`，返回 `{"code":0,...}` 即成功。

---

## 阶段三：正式上线（备案 + 服务器 + HTTPS）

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

> **更省事**：`DOMAIN=api.lin11.top WX_APP_SECRET=... LETSENCRYPT_EMAIL=... bash deploy/deploy.sh`
> 会把本章 1–5 节（软件、数据库、代码、.env、进程守护、Nginx）全做完，还带日志轮转、每日备份和 SELinux 处理。
> **阿里云 ECS 默认是 Alibaba Cloud Linux 3（RHEL 系）**，脚本会自动走 dnf；本章下面写的是 Ubuntu 手工流程，供对照。
> 完整步骤与验收清单见 [deploy/README.md](deploy/README.md)。

> **日常改完代码只更新后端和后台**（不动 Nginx、证书、`.env`）：
> `bash /srv/food/deploy/update.sh`
> 它只做「拉代码 → 装依赖 → 数据库迁移 → 重建后台 → 重启 → 自检」，
> 失败会打印回滚命令。**不要每次都重跑 `deploy.sh`。**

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
