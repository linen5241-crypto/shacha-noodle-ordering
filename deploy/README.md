# 上云部署手册（Ubuntu 云服务器）

> 目标：把现在跑在 Windows 本机上的系统，搬到一台有公网 IP 的 Ubuntu 服务器，
> 由 `https://api.lin11.top` 提供 **API + 商家后台**，小程序后端域名指向它。
>
> 一键脚本：[deploy-ubuntu.sh](deploy-ubuntu.sh)　备份脚本：[backup-mysql.sh](backup-mysql.sh)

---

## 0. 先确认三件事（不满足就别往下走）

| 项 | 要求 | 怎么查 |
|---|---|---|
| 域名备案 | `lin11.top` 的 ICP 备案要**接入到这台服务器所在的云厂商**（阿里云「接入备案」），否则微信后台不让填这个域名 | 阿里云 ICP 代备案系统 → 我的备案 |
| 服务器 | Ubuntu 22.04 / 24.04，1 核 2G 起，公网 IP | 控制台 |
| 安全组 | 放行 **80 / 443**；**3306 绝对不要放行** | 控制台 → 安全组 |

> 如果备案还没接入：先按第 1–4 步部署，用 `http://<服务器IP>/` 验功能；
> 域名一旦可用（`curl https://api.lin11.top/api/v1/health` 返回 `{"code":0,...}`）再填小程序后台。

---

## 1. 一键部署

SSH 登进服务器（root），然后：

```bash
# 方式 A：直接跑仓库里的脚本（推荐）
apt-get update -qq && apt-get install -y -qq git
git clone https://github.com/linen5241-crypto/shacha-noodle-ordering.git /srv/food-src
cd /srv/food-src
sudo DOMAIN=api.lin11.top \
     WX_APP_SECRET='填小程序 AppSecret' \
     LETSENCRYPT_EMAIL='你的邮箱' \
     bash deploy/deploy-ubuntu.sh
```

脚本做的事（幂等，可以重复跑）：

1. 时区 Asia/Shanghai；无 swap 时建 2G swap（1 核 2G 构建 vite 会 OOM）
2. 装 nginx / mysql-server / certbot / cron，Node 24
3. 建库 `food_order` + 账号 `foodapp`（密码自动生成，写在 `/root/shacha-credentials.txt`）
4. 拉代码到 `/srv/food`，写 `server/.env`（`HOST=127.0.0.1`、`NODE_ENV=production`、随机 `JWT_SECRET`、`MOCK_OPENID=0`）
5. 装后端依赖 → `initDb` → `migrate` → 构建商家后台
6. Nginx：静态直出后台 + `/api/` 反代 + 登录接口限流（20 次/分/IP）
7. PM2 守护 + systemd 开机自启 + `pm2-logrotate`（10M × 7 份）
8. `/etc/cron.d/shacha-backup`：每天 03:10 备份数据库，保留 14 天
9. 自检 → 生成凭据文件 →（给了邮箱且 DNS 正确时）自动签 HTTPS 证书

**部署完先在本机验证，不用等 DNS：**

```bash
curl -H "Host: api.lin11.top" http://127.0.0.1/api/v1/health
# {"code":0,"data":{"status":"ok"},"message":"ok"}
```

### 可选参数

| 变量 | 作用 |
|---|---|
| `DOMAIN` | 对外域名，默认 `api.lin11.top` |
| `WX_APP_SECRET` | 小程序 AppSecret；**不填则小程序登录一律 401** |
| `LETSENCRYPT_EMAIL` | 填了才自动申请 HTTPS（域名必须已指向本机） |
| `ENABLE_UFW=1` | 同时启用 ufw（默认只配规则不启用，防锁死 SSH） |
| `SKIP_BUILD=1` | 跳过后台构建 |
| `BRANCH` | 部署分支，默认 `main` |

---

## 2. 本机必须带过去的东西

代码在 git 里，这些**不在 git 里或要人工替换**：

| 文件 | 说明 |
|---|---|
| `WX_APP_SECRET` | 本机 `server/.env` 里有；不带上小程序登录不了 |
| 企业微信机器人 webhook | 本机 `server/.env` 的 `MERCHANT_WEBHOOK_URL`，新单推送靠它 |
| 收款码图 | 后台「设置」里填的地址；建议传图床或放到服务器后填 URL |
| 真实菜品图 / 菜单 | 现在仓库里是公开图库占位图，上线前换（见 README 第 10.2 节） |

想连本机老数据一起搬（本机已试营业过）：

```bash
# 本机（Windows，MySQL 8）
mysqldump -u root -p --single-transaction --databases food_order > food_order.sql

# 上传后导入服务器
scp food_order.sql root@<IP>:/tmp/
ssh root@<IP> 'mysql -u root -p < /tmp/food_order.sql && cd /srv/food/server && pm2 restart shacha-api'
```

---

## 3. 域名 / HTTPS

1. DNS：`api` 子域 **A 记录** → 服务器公网 IP。
   - 用 Cloudflare 管 DNS 时必须是 **「仅 DNS」灰云**；橙云会挡住 Let's Encrypt 的 HTTP 校验，
     而且微信侧会看到 Cloudflare 的 IP，与备案信息对不上。
2. 签证书：`certbot --nginx -d api.lin11.top --non-interactive --agree-tos -m <邮箱> --redirect`
   （脚本给了邮箱会自动做）。证书 90 天有效，certbot 的 systemd timer 会自动续。
3. 验证：`curl https://api.lin11.top/api/v1/health`

---

## 4. 切换小程序到云上

1. `miniprogram/utils/config.js` → `const PROD_URL = 'https://api.lin11.top/api/v1'`（默认已是这个）。
2. 微信公众平台 → 开发管理 → 开发设置 → **服务器域名** → request 合法域名填 `https://api.lin11.top`
   （只能 HTTPS、不能带端口/路径；每月限改 5 次）。
3. 微信开发者工具 → 上传 → 提交体验版 → 真机扫码走一遍下单。
4. 确认没问题再提审发布。

> 备案没接入前，先用 `API_OVERRIDE` 指向 `http://<IP>/api/v1`，并在开发者工具勾「不校验合法域名」；
> **体验版/正式版不支持这种写法**，必须等备案+HTTPS。

---

## 5. 验收清单

- [ ] `curl -H "Host: <域名>" http://127.0.0.1/api/v1/health` 返回 `code:0`
- [ ] `https://<域名>/` 能打开商家后台，`admin / admin123` 能登录（**登录后立刻改密码**）
- [ ] 后台能看到菜品、分类、订单页不报 404
- [ ] `pm2 status` 里 `shacha-api` 是 `online`，重启服务器后自动起来
- [ ] `curl -I https://<域名>/` 有 200，`/assets/*.js` 命中缓存头
- [ ] 小程序真机：扫码 → 选桌号 → 下单 → 付款页显示对账码 → 商家接单台能看到
- [ ] 企业微信收到新单推送
- [ ] `shacha-db-backup` 手工跑一次，`/var/backups/shacha/` 里有 `.sql.gz`
- [ ] `crontab -l` / `cat /etc/cron.d/shacha-backup` 存在
- [ ] 安全组只开 22/80/443，`ss -lntp | grep 3306` 是 `127.0.0.1:3306`

---

## 6. 日常运维

```bash
pm2 status                          # 进程状态
pm2 logs shacha-api --lines 100     # 日志（已轮转：10M × 7）
pm2 restart shacha-api              # 改完 .env 后重启
bash /srv/food/deploy/deploy-ubuntu.sh   # 拉最新代码重新部署（幂等）
shacha-db-backup                    # 手工备份一次
gunzip -c /var/backups/shacha/food_order-YYYYmmdd-HHMMSS.sql.gz | mysql -u foodapp -p food_order  # 恢复
tail -f /var/log/nginx/access.log   # 访问日志
```

更新流程：本地 `git push` → 服务器 `bash /srv/food/deploy/deploy-ubuntu.sh`。
脚本会 `git reset --hard origin/main`（**会丢弃服务器上对已跟踪文件的修改**，只改 `.env` 不受影响）。

---

## 7. 常见故障

| 现象 | 原因 / 处理 |
|---|---|
| `502 Bad Gateway` | API 没起来：`pm2 logs shacha-api --lines 50`；多半是 `.env` 数据库密码不对 |
| `429 Too Many Requests` | 撞了登录限流（20 次/分/IP）；正常用不会触发，压测时会 |
| 小程序登录 401 | `WX_APP_SECRET` 没填或填错；`pm2 logs` 里会有 `code2session 失败` |
| 后台白屏 | `admin/dist` 没构建成功；`cd /srv/food/admin && npm run build` |
| certbot 报 challenge 失败 | 域名没解析到这台机器，或 Cloudflare 开了橙云 |
| 后台登录 401 循环 | `.env` 的 `JWT_SECRET` 变过，清浏览器 localStorage 重登 |
| 磁盘涨满 | 检查 `~/.pm2/logs`（应有 logrotate）、`/var/backups/shacha`（保留 14 天）、`/var/log/nginx` |
| 数据库连不上 | `systemctl status mysql`；`mysql -u foodapp -p` 用凭据文件里的密码试 |

---

## 8. 还没做的（上云不解决，属功能缺口）

- 退款只有账目标记（`refund_pending`），不真退钱
- 门店信息（店名/营业时间/配送费/起送价）后台改不了，要进数据库
- 商家验证码仍是开发模式（`devCode` 明文返回），需接短信服务
- 顾客手机号绑定写死 `13800138000`，需接手机号快速验证组件
- 订单号高并发可能撞号、应用层无限流（Nginx 已挡登录接口）
