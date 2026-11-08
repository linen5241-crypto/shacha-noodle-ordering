#!/usr/bin/env bash
# ============================================================================
# 沙茶面点单系统 · 阿里云 Ubuntu 一键部署
#
# 适用：Ubuntu 22.04 / 24.04，1 核 2G 起
# 用法（在服务器上，root 或 sudo）：
#   curl -fsSL <本脚本地址> -o deploy.sh && bash deploy.sh
#   或把本仓库 clone 下来后：sudo bash deploy/deploy-ubuntu.sh
#
# 跑完后需要手动做两件事（脚本会提示）：
#   1. 编辑 /srv/food/server/.env 填 WX_APP_SECRET / 企微 webhook
#   2. 在阿里云控制台安全组放行 80、443
# ============================================================================
set -euo pipefail

DOMAIN="${DOMAIN:-api.lin11.top}"
APP_DIR="/srv/food"
DB_NAME="food_order"
DB_USER="foodapp"
DB_PASS="${DB_PASS:-$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 20)}"
REPO="${REPO:-https://github.com/linen5241-crypto/shacha-noodle-ordering.git}"

log() { echo -e "\n\033[1;36m==> $*\033[0m"; }
warn() { echo -e "\033[1;33m[!] $*\033[0m"; }

[ "$(id -u)" -eq 0 ] || { echo "请用 root 或 sudo 运行"; exit 1; }

# ---------------------------------------------------------------- 1. 基础软件
log "安装 Node 24 / Nginx / MySQL / certbot"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl git nginx mysql-server certbot python3-certbot-nginx ufw >/dev/null

if ! command -v node >/dev/null || [ "$(node -v | cut -c2- | cut -d. -f1)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
log "Node $(node -v) / npm $(npm -v)"

# ---------------------------------------------------------------- 2. 数据库
log "创建数据库与账号"
mysql --protocol=socket -uroot <<SQL
CREATE DATABASE IF NOT EXISTS ${DB_NAME} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
GRANT ALL PRIVILEGES ON ${DB_NAME}.* TO '${DB_USER}'@'localhost';
FLUSH PRIVILEGES;
SQL
echo "数据库密码：${DB_PASS}"

# ---------------------------------------------------------------- 3. 代码
log "拉取代码到 ${APP_DIR}"
mkdir -p "${APP_DIR}"
if [ -d "${APP_DIR}/.git" ]; then
  git -C "${APP_DIR}" pull --ff-only
else
  git clone "${REPO}" "${APP_DIR}"
fi

cd "${APP_DIR}/server"
log "安装后端依赖"
npm ci --omit=dev 2>/dev/null || npm install --omit=dev

# ---------------------------------------------------------------- 4. 环境变量
ENV_FILE="${APP_DIR}/server/.env"
if [ -f "${ENV_FILE}" ]; then
  warn ".env 已存在，保留不覆盖"
else
  log "生成 .env"
  JWT_SECRET="$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 48)"
  cat > "${ENV_FILE}" <<ENV
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=${DB_USER}
DB_PASSWORD=${DB_PASS}
DB_NAME=${DB_NAME}

PORT=3000
NODE_ENV=production
JWT_SECRET=${JWT_SECRET}
TRUST_PROXY=1
CORS_ORIGINS=https://${DOMAIN}

WX_APPID=wx475e5fc77193271f
WX_APP_SECRET=
MOCK_OPENID=0

WXPAY_MCHID=
WXPAY_SERIAL_NO=
WXPAY_APIV3_KEY=
WXPAY_PRIVATE_KEY_PATH=
WXPAY_NOTIFY_URL=https://${DOMAIN}/api/v1/pay/notify
WXPAY_PLATFORM_CERT_PATH=

MERCHANT_WEBHOOK_URL=
PUSHPLUS_TOKEN=
ENV
  chmod 600 "${ENV_FILE}"
  warn "请编辑 ${ENV_FILE} 填写 WX_APP_SECRET 和 MERCHANT_WEBHOOK_URL"
fi

# ---------------------------------------------------------------- 5. 初始化库
log "建表 + 种子数据 + 迁移"
node scripts/initDb.js || warn "initDb 失败（可能已初始化过）"
node scripts/migrate.js

# ---------------------------------------------------------------- 6. 商家后台
log "构建商家后台"
if [ -d "${APP_DIR}/admin" ]; then
  cd "${APP_DIR}/admin"
  npm ci 2>/dev/null || npm install
  npm run build
fi

# ---------------------------------------------------------------- 7. 进程守护
log "用 PM2 守护 API"
npm i -g pm2 >/dev/null 2>&1 || true
cd "${APP_DIR}/server"
pm2 delete shacha-api >/dev/null 2>&1 || true
pm2 start src/index.js --name shacha-api --update-env
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true

# ---------------------------------------------------------------- 8. 防火墙
log "放行 80/443"
ufw allow 22/tcp >/dev/null 2>&1 || true
ufw allow 80/tcp >/dev/null 2>&1 || true
ufw allow 443/tcp >/dev/null 2>&1 || true
warn "别忘了在【阿里云安全组】也放行 80、443"

# ---------------------------------------------------------------- 9. Nginx
log "配置 Nginx：${DOMAIN}"
cat > /etc/nginx/sites-available/shacha <<NGINX
server {
    listen 80;
    server_name ${DOMAIN};

    client_max_body_size 8m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }
}
NGINX
ln -sf /etc/nginx/sites-available/shacha /etc/nginx/sites-enabled/shacha
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

# ---------------------------------------------------------------- 10. 自检
log "自检"
sleep 2
if curl -fsS "http://127.0.0.1:3000/api/v1/health" ; then
  echo
else
  warn "API 自检失败，查看日志：pm2 logs shacha-api --lines 50"
fi

cat <<DONE

============================================================================
部署完成
============================================================================
应用目录：${APP_DIR}
数据库：  ${DB_NAME} / ${DB_USER} / ${DB_PASS}
后台账号：admin / admin123   ← 上线前必须改

下一步：
1) 编辑 .env 填密钥：
     vim ${ENV_FILE}
     pm2 restart shacha-api

2) 在【阿里云安全组】放行 80 和 443

3) Cloudflare DNS 加一条记录（必须是【仅 DNS】灰云，不要开橙云）：
     类型 A    名称 api    内容 <本服务器公网 IP>

4) 解析生效后申请证书：
     certbot --nginx -d ${DOMAIN}

5) 浏览器验证：
     https://${DOMAIN}/api/v1/health
     https://${DOMAIN}/            ← 商家后台

6) 小程序后台 → 开发管理 → 服务器域名 → request 合法域名：
     https://${DOMAIN}
============================================================================
DONE
