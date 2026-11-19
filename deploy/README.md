# 上云部署手册（阿里云 ECS / 通用 Linux）

> 目标：把现在跑在本机 Windows 上的系统，搬到阿里云 ECS，由 `https://api.lin11.top`
> 同时提供 **API + 商家后台**，小程序后端域名指向它。
>
> 一键脚本：[deploy.sh](deploy.sh)　每日备份：[backup-mysql.sh](backup-mysql.sh)
>
> **支持的系统**（脚本自动识别包管理器，不用改任何参数）：
> - RHEL 系：**Alibaba Cloud Linux 3**、Anolis、CentOS/Rocky/Alma 8/9、openEuler → `dnf`
> - Debian 系：Ubuntu 22.04/24.04、Debian 12 → `apt`
>
> 阿里云 ECS 默认镜像是 **Alibaba Cloud Linux 3（不是 Ubuntu）**，原脚本里写死 `apt-get` 在它上面装不了。

---

## 0. 开工前确认三件事

| 项 | 要求 | 说明 |
|---|---|---|
| 安全组 | 放行 **22 / 80 / 443**，**3306 绝不放行** | 阿里云控制台 → 实例 → 安全组 → 入方向 |
| 域名备案 | `lin11.top` 需**接入**到这台服务器所在阿里云账号 | 「已备案但挂在别人/原服务商」= 还要做**接入备案**，见第 3 节 |
| 系统盘 | 40 GiB 够用（代码+依赖约 500 MB，备份按 14 天算几 MB） | 3 Mbps 带宽只影响上传速度，不影响小程序调接口 |

> 备案接入没完成也可以先部署：脚本跑完后用 `http://59.110.41.32/` 直接验收功能，
> 等备案/解析就绪再补 HTTPS 和小程序域名。

---

## 1. 一键部署

```bash
# 登进服务器（root）后：
dnf install -y git            # Alibaba Cloud Linux / CentOS
git clone https://github.com/linen5241-crypto/shacha-noodle-ordering.git /srv/food-src
cd /srv/food-src

WX_APP_SECRET='小程序 AppSecret' \
LETSENCRYPT_EMAIL='你的邮箱' \
DOMAIN=api.lin11.top \
bash deploy/deploy.sh
```

脚本做的 15 步（幂等，可反复跑）：

1. 时区 Asia/Shanghai；无 swap 时建 2G swap（2G 内存构建 vite 会 OOM）
2. 按发行版装 nginx / MySQL（RHEL 系装不上自动退 MariaDB）/ certbot / cron
3. Node 24（NodeSource）
4. 建库 `food_order` + 账号 `foodapp`，密码写 `/root/shacha-credentials.txt`
5. 拉代码到 `/srv/food`（`git reset --hard origin/main`）
6. 生成 `server/.env`（`HOST=127.0.0.1`、`NODE_ENV=production`、随机 `JWT_SECRET`、`MOCK_OPENID=0`）
7. 装后端依赖 → `initDb` → `migrate`
8. 构建商家后台
9. Nginx：静态直出后台 + `/api/` 反代 + 登录接口限流（20 次/分/IP）
10. **SELinux=Enforcing 时自动打标签 + `httpd_can_network_connect`**（不做这两步会 403/502）
11. 防火墙：firewalld 放行 http/https；或 ufw 配规则
12. PM2 守护 + 开机自启 + `pm2-logrotate`（10M × 7）
13. `/etc/cron.d/shacha-backup`：每天 03:10 备份，保留 14 天
14. 自检（Node 直连 / Nginx 反代 / 后台首页状态码）
15. 给了邮箱且域名已指向本机时，自动 `certbot` 签 HTTPS

**不用等 DNS 就能验证：**

```bash
curl -H "Host: api.lin11.top" http://127.0.0.1/api/v1/health
# {"code":0,"data":{"status":"ok"},"message":"ok"}
curl -o /dev/null -w '%{http_code}\n' -H "Host: api.lin11.top" http://127.0.0.1/   # 200
```

### 参数

| 变量 | 作用 |
|---|---|
| `DOMAIN` | 对外域名，默认 `api.lin11.top` |
| `SERVER_ALIASES` | 额外 server_name（空格分隔）。填服务器公网 IP，就能 `http://<IP>/` 直接打开后台，而且**不用抢全局 default_server**（共用服务器时必备） |
| `WX_APP_SECRET` | 小程序 AppSecret；**不填则小程序登录一律 401**（fail-closed 设计） |
| `LETSENCRYPT_EMAIL` | 填了才自动签 HTTPS（域名必须已指向本机） |
| `ENABLE_UFW=1` | 仅 Debian 系：同时启用 ufw |
| `SKIP_BUILD=1` | 跳过后台构建 |
| `SKIP_GIT=1` | 跳过代码拉取（代码已手工上传时用，比如还没 push 到 GitHub） |
| `BRANCH` | 部署分支，默认 `main` |

---

## 2. 本机必须带过去的东西

代码在 git 里；这些**不在 git 里**：

| 文件 | 说明 |
|---|---|
| `WX_APP_SECRET` | 本机 `server/.env` 里有；不带上小程序登录不了 |
| 企业微信机器人 webhook | 本机 `.env` 的 `MERCHANT_WEBHOOK_URL`，新单推送靠它 |
| 收款码图 | 后台「设置」里填 URL；建议传到图床或服务器再填 |
| 真实菜品图 / 菜单 | 仓库里是公开图库占位图，上线前必须换 |

带老数据过去（本机已试营业过）：

```bash
# Windows 本机
mysqldump -u root -p --single-transaction --databases food_order > food_order.sql

# 上传 + 导入（服务器）
scp food_order.sql root@59.110.41.32:/tmp/
ssh root@59.110.41.32 'mysql -uroot -e "CREATE DATABASE IF NOT EXISTS food_order CHARACTER SET utf8mb4" \
  && mysql -uroot food_order < /tmp/food_order.sql && cd /srv/food/server && pm2 restart shacha-api'
```

---

## 3. 备案与域名（当前是「已备案但挂在原服务商」）

| 情况 | 该做什么 |
|---|---|
| 备案主体是你本人，只是接入商是别家 | 阿里云 ICP 代备案系统 → **接入备案**（不改主体，一般 1–7 个工作日） |
| 备案主体不是你（借用/他人公司） | 法律上不是你的备案。要么让主体给你开授权并保持关系，要么**用新域名自己备案**（3–20 个工作日） |
| 完全没备案 | 阿里云买域名 → 实名 → 备案（个人可备非经营性） |

接入完成前：
- `https://api.lin11.top` 可能能通（DNS 指向别处）但**微信会校验域名备案与服务器的一致性**，配了也容易被打回；
- 先用 `http://59.110.41.32/` 验收后台和接口；
- 小程序在开发者工具里用 `API_OVERRIDE='http://59.110.41.32/api/v1'` + 勾「不校验合法域名」调试。

接入完成后（三选一，推荐 1）：

```bash
# 1) DNS 在阿里云：加 A 记录 api → 59.110.41.32；等解析生效后
certbot --nginx -d api.lin11.top --non-interactive --agree-tos -m <邮箱> --redirect

# 2) DNS 在 Cloudflare：记录必须设「仅 DNS」灰云（橙云会挡住 Let's Encrypt 校验，且备案核验会看到 CF 的 IP）
# 3) 不想用 CDN：直接把域名 NS 改回阿里云云解析
```

---

## 4. 切换小程序到云上

1. `miniprogram/utils/config.js` → `PROD_URL = 'https://api.lin11.top/api/v1'`（默认已是）。
2. 微信公众平台 → 开发管理 → 开发设置 → **服务器域名** → request 合法域名填 `https://api.lin11.top`
   （只能 HTTPS、不能带端口/路径；每月限改 5 次）。
3. 开发者工具 → 上传 → 提交体验版 → 真机走一遍下单。
4. 没问题再提审发布。

---

## 5. 验收清单

- [ ] `curl -H "Host: <域名>" http://127.0.0.1/api/v1/health` → `code:0`
- [ ] `http://59.110.41.32/` 能打开商家后台，`admin / admin123` 能登录（**登录后立刻改密码**）
- [ ] 后台菜品/分类/订单页都能出数据（不 404）
- [ ] `pm2 status` 里 `shacha-api` = online；`reboot` 后自动起来
- [ ] `https://<域名>/` 200，`/assets/*.js` 有缓存头
- [ ] 小程序真机：选桌号 → 下单 → 付款页显示对账码 → 商家接单台能看到 → 企微收到推送
- [ ] `shacha-db-backup` 手工跑一次，`/var/backups/shacha/` 里有 `.sql.gz`
- [ ] 安全组只开 22/80/443；`ss -lntp | grep 3306` 只有 `127.0.0.1`

---

## 6. 日常运维

```bash
pm2 status                              # 进程状态
pm2 logs shacha-api --lines 100         # 日志（已轮转 10M × 7）
pm2 restart shacha-api                  # 改完 .env 后重启
bash /srv/food/deploy/deploy.sh         # 重新部署（拉最新代码，幂等）
shacha-db-backup                        # 手工备份一次
gunzip -c /var/backups/shacha/food_order-YYYYmmdd-HHMMSS.sql.gz | mysql -u foodapp -p food_order
tail -f /var/log/nginx/access.log
df -h; free -h                          # 磁盘/内存水位（40G 盘）
```

更新流程：本地 `git push` → 服务器 `bash /srv/food/deploy/deploy.sh`。
（脚本会 `git reset --hard origin/main`，只改 `.env` 不受影响。）

---

## 7. 故障排查

| 现象 | 原因 / 处理 |
|---|---|
| 外网打不开、`curl` 秒断（连接被 reset），但服务器上 `curl 127.0.0.1` 正常 | **安全组没放行 80/443**。实测：只放行 22 和 8443 时，80/443 一律被拒（TCP 能连上、发请求即 RST）。去控制台补入方向规则 |
| 后台 **403** | SELinux：`getenforce`；`chcon -R -t httpd_sys_content_t /srv/food/admin/dist`；`semanage fcontext -a` |
| **502** | API 没起来：`pm2 logs shacha-api --lines 50`；多半 `.env` 数据库密码不对 |
| 502 + `Permission denied` 连 3000 | SELinux 没开 `httpd_can_network_connect`：`setsebool -P httpd_can_network_connect 1` |
| **429** | 登录限流（20 次/分/IP），正常使用不会触发 |
| 小程序登录 401 | `WX_APP_SECRET` 空/错；`pm2 logs` 里有 `code2session 失败` |
| 后台白屏 | `cd /srv/food/admin && npm run build` |
| `dnf install mysql-server` 失败 | 脚本会自动退 `mariadb-server`（本项目在 MariaDB 11.4 上验证过） |
| certbot challenge 失败 | 域名没解析到本机 / Cloudflare 橙云 / 安全组没放 80 |
| `pm2` 重启后不自动起 | `pm2 startup systemd -u root --hp /root && pm2 save` |
| 磁盘涨满 | 查 `/root/.pm2/logs`、`/var/backups/shacha`、`/var/log/nginx` |

---

## 8. 上云不解决的功能缺口

- 退款只有账目标记（`refund_pending`），不真退钱
- 门店信息（店名/营业时间/配送费/起送价）后台改不了，要改库
- 商家验证码仍是开发模式（`devCode` 明文返回），需接短信服务
- 顾客手机号绑定写死 `13800138000`，需接手机号快速验证组件
- 订单号高并发可能撞号；应用层无限流（Nginx 已挡登录接口）
