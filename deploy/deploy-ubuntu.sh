#!/usr/bin/env bash
# ============================================================================
# 沙茶面点单系统 · Ubuntu 云服务器一键部署（幂等，可重复执行）
#
# 适用：Ubuntu 22.04 / 24.04，1 核 2G 起
#
# 用法（在服务器上，root 或 sudo）：
#   sudo LETSENCRYPT_EMAIL=you@example.com bash deploy/deploy-ubuntu.sh
#
# 可用环境变量：
#   DOMAIN=api.lin11.top          对外域名（默认 api.lin11.top）
#   LETSENCRYPT_EMAIL=...         填了就自动申请 HTTPS 证书（域名必须已解析到本机）
#   WX_APP_SECRET=...             小程序 AppSecret，填了直接写进 .env
#   DB_PASS=...                   数据库密码，不填则生成并记在 /root/shacha-credentials.txt
#   REPO=... / BRANCH=main        代码来源
#   APP_DIR=/srv/food             安装目录
#   ENABLE_UFW=1                  同时启用 ufw（默认只配置规则不启用，避免锁死 SSH）
#   SKIP_BUILD=1                  跳过商家后台构建（已有 dist 时）
#
# 脚本做的事情：装环境 → 建库 → 拉代码 → 写 .env → 建表 → 构建后台 →
#              Nginx 反代 + 限流 → PM2 守护 → 每日备份 → 自检 → （可选）HTTPS
#
# 修过的历史坑：
#   - 原脚本是 CRLF 换行，Linux 上 `set -euo pipefail` 会报 invalid option name
#   - 原脚本没有 swap，1 核 2G 上 vite 构建容易 OOM
#   - 原脚本没有日志轮转和数据库备份，跑久了会撑满磁盘
# ============================================================================
set -Eeuo pipefail

DOMAIN="${DOMAIN:-api.lin11.top}"
APP_DIR="${APP_DIR:-/srv/food}"
REPO="${REPO:-https://github.com/linen5241-crypto/shacha-noodle-ordering.git}"
BRANCH="${BRANCH:-main}"
DB_NAME="${DB_NAME:-food_order}"
DB_USER="${DB_USER:-foodapp}"
DB_PASS="${DB_PASS:-}"
WX_APPID="${WX_APPID:-wx475e5fc77193271f}"
WX_APP_SECRET="${WX_APP_SECRET:-}"
LETSENCRYPT_EMAIL="${LETSENCRYPT_EMAIL:-}"
SWAP_SIZE="${SWAP_SIZE:-2G}"
ENABLE_UFW="${ENABLE_UFW:-0}"
SKIP_BUILD="${SKIP_BUILD:-0}"

ENV_FILE="${APP_DIR}/server/.env"
ADMIN_DIST="${APP_DIR}/admin/dist"
NGINX_SITE="/etc/nginx/sites-available/shacha"
NGINX_LIMIT="/etc/nginx/conf.d/shacha-ratelimit.conf"
CRED_FILE="/root/shacha-credentials.txt"
BACKUP_BIN="/usr/local/bin/shacha-db-backup"
MARKER=".deploy-finished"

log()  { echo -e "\n\033[1;36m==> $*\033[0m"; }
warn() { echo -e "\033[1;33m[!] $*\033[0m"; }
die()  { echo -e "\033[1;31m[x] $*\033[0m" >&2; exit 1; }
trap 'echo -e "\n\033[1;31m[x] 第 $LINENO 行失败，已中止。修好后再执行一次即可（脚本是幂等的）。\033[0m" >&2' ERR

# ---------------------------------------------------------------- 0. 预检
[ "$(id -u)" -eq 0 ] || die "请用 root 或 sudo 运行"
command -v systemctl >/dev/null || die "没有 systemd，这个脚本不适用"
if [ -f /etc/os-release ]; then
  . /etc/os-release
  case "${ID:-}" in
    ubuntu) ;;
    *) warn "当前系统是 ${ID:-未知}，脚本按 Ubuntu 写；Debian 系一般也能跑" ;;
  esac
fi
FREE_KB="$(df -Pk / | awk 'NR==2 {print $4}')"
[ "${FREE_KB:-0}" -gt 6291456 ] || warn "根分区剩余不足 6G（当前 $((FREE_KB/1024))M），构建可能失败"
echo "域名：${DOMAIN}   目录：${APP_DIR}   分支：${BRANCH}"

# ---------------------------------------------------------------- 1. 基础设置
log "1/14 时区与 swap"
timedatectl set-timezone Asia/Shanghai 2>/dev/null || warn "设置时区失败（容器环境常见，可忽略）"
if [ "$(swapon --show --noheadings | wc -l)" -eq 0 ]; then
  if [ ! -f /swapfile ]; then
    log "无 swap，创建 ${SWAP_SIZE} 交换文件（1 核 2G 构建 vite 时需要）"
    fallocate -l "${SWAP_SIZE}" /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
  fi
  swapon /swapfile 2>/dev/null || warn "swapon 失败（容器可能不允许）"
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
else
  echo "已有 swap：$(swapon --show=NAME,SIZE --noheadings | tr '\n' ' ')"
fi

# ---------------------------------------------------------------- 2. 系统软件
log "2/14 安装基础软件（nginx / mysql / certbot / cron）"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl git nginx mysql-server certbot python3-certbot-nginx ufw cron ca-certificates >/dev/null

log "3/14 Node.js 24"
NEED_NODE=1
if command -v node >/dev/null; then
  NODE_MAJOR="$(node -v | sed 's/^v//' | cut -d. -f1)"
  [ "${NODE_MAJOR:-0}" -ge 20 ] && NEED_NODE=0
fi
if [ "$NEED_NODE" -eq 1 ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
echo "Node $(node -v) / npm $(npm -v)"

# ---------------------------------------------------------------- 3. 数据库
log "4/14 数据库账号与库"
systemctl enable --now mysql >/dev/null 2>&1 || warn "mysql 服务启动异常，继续尝试"

# 幂等：已有 .env 就沿用它里面的密码，避免重跑时把库密码改掉导致服务连不上
if [ -f "${ENV_FILE}" ]; then
  EXISTING_PASS="$(grep -E '^DB_PASSWORD=' "${ENV_FILE}" | head -1 | cut -d= -f2- || true)"
  [ -n "${EXISTING_PASS}" ] && DB_PASS="${EXISTING_PASS}"
  echo "检测到已有 .env，沿用其数据库密码"
fi
if [ -z "${DB_PASS}" ]; then
  DB_PASS="$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"
  echo "生成数据库密码（记在 ${CRED_FILE}）"
fi
case "${DB_PASS}" in
  *[\'\"\\\$]* ) die "DB_PASS 含引号/反斜杠/$ 等字符，MySQL 语句会出错，换一个";;
esac

mysql --protocol=socket -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
FLUSH PRIVILEGES;
SQL
echo "库 ${DB_NAME} / 用户 ${DB_USER} 就绪"

# 只允许本机连数据库（云上 3306 绝不能对公网开）
if ss -lntp 2>/dev/null | grep -q '0.0.0.0:3306'; then
  warn "MySQL 正在监听 0.0.0.0:3306，建议把 /etc/mysql/mysql.conf.d/mysqld.cnf 的 bind-address 改成 127.0.0.1"
fi

# ---------------------------------------------------------------- 4. 代码
log "5/14 拉取代码到 ${APP_DIR}"
mkdir -p "${APP_DIR}"
if [ -d "${APP_DIR}/.git" ]; then
  git -C "${APP_DIR}" fetch --quiet origin "${BRANCH}"
  # 注意：--hard 会丢弃服务器上对「受版本控制文件」的本地改动；.env / dist / uploads 不受影响
  git -C "${APP_DIR}" reset --hard "origin/${BRANCH}" >/dev/null
  echo "已更新到 origin/${BRANCH}：$(git -C "${APP_DIR}" log -1 --format='%h %s')"
else
  git clone --quiet -b "${BRANCH}" "${REPO}" "${APP_DIR}"
  echo "已克隆：$(git -C "${APP_DIR}" log -1 --format='%h %s')"
fi

# ---------------------------------------------------------------- 5. .env
log "6/14 生成 ${ENV_FILE}"
if [ -f "${ENV_FILE}" ]; then
  warn ".env 已存在，保留不覆盖（要改密钥请手工编辑后 pm2 restart shacha-api）"
else
  JWT_SECRET="$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 48)"
  cat > "${ENV_FILE}" <<ENV
# 由 deploy/deploy-ubuntu.sh 生成。含密钥，勿提交、勿外传。
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=${DB_USER}
DB_PASSWORD=${DB_PASS}
DB_NAME=${DB_NAME}

# 只监听回环，外部只能经 Nginx 访问
HOST=127.0.0.1
PORT=3000
NODE_ENV=production
JWT_SECRET=${JWT_SECRET}
TRUST_PROXY=1
CORS_ORIGINS=https://${DOMAIN}

WX_APPID=${WX_APPID}
WX_APP_SECRET=${WX_APP_SECRET}
# 0 = 只认真实 openid（配了 AppSecret 后必须保持 0）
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
  echo "已写入（权限 600）"
fi

if ! grep -qE '^WX_APP_SECRET=.+' "${ENV_FILE}"; then
  warn "WX_APP_SECRET 为空：/auth/wx-login 与商家自动登录会一律 401（fail-closed 设计），小程序登录不了！"
  warn "拿到 secret 后：vim ${ENV_FILE} && pm2 restart shacha-api"
fi

# ---------------------------------------------------------------- 6. 后端
log "7/14 安装后端依赖"
cd "${APP_DIR}/server"
npm ci --omit=dev --no-audit --no-fund 2>/dev/null || npm install --omit=dev --no-audit --no-fund

log "8/14 建表 + 种子 + 迁移"
node scripts/initDb.js || warn "initDb 失败（可能已初始化过，继续）"
node scripts/migrate.js

# ---------------------------------------------------------------- 7. 后台
if [ "${SKIP_BUILD}" != "1" ] || [ ! -f "${ADMIN_DIST}/index.html" ]; then
  log "9/14 构建商家后台"
  cd "${APP_DIR}/admin"
  npm ci --no-audit --no-fund 2>/dev/null || npm install --no-audit --no-fund
  npm run build
  [ -f "${ADMIN_DIST}/index.html" ] || die "后台构建产物缺失：${ADMIN_DIST}/index.html"
else
  log "9/14 跳过后台构建（SKIP_BUILD=1 且已有 dist）"
  cd "${APP_DIR}"
fi

# ---------------------------------------------------------------- 8. Nginx
log "10/14 配置 Nginx（静态后台 + /api 反代 + 登录限流）"
# 反代公共头，下面各 location include 它，避免重复
mkdir -p /etc/nginx/snippets
cat > /etc/nginx/snippets/shacha-proxy.conf <<'PROXY'
proxy_pass http://127.0.0.1:3000;
proxy_http_version 1.1;
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_connect_timeout 5s;
proxy_read_timeout 60s;
PROXY

cat > "${NGINX_LIMIT}" <<'LIMIT'
# 登录 / 验证码接口限流（必须写在 http 上下文，即 conf.d 下）
limit_req_zone $binary_remote_addr zone=shacha_auth:10m rate=20r/m;
limit_req_status 429;
LIMIT

cat > "${NGINX_SITE}" <<NGINX
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};

    # 商家后台是 SPA，静态直出，不经过 Node
    root ${ADMIN_DIST};
    index index.html;

    client_max_body_size 8m;
    gzip on;
    gzip_types text/plain text/css application/json application/javascript application/xml image/svg+xml;
    gzip_min_length 1k;

    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    # 带 hash 的静态资源长缓存
    location /assets/ {
        expires 30d;
        access_log off;
        try_files \$uri =404;
    }

    # 登录相关：限流保护（每分钟 20 次/单 IP，突发 5 次）
    location = /api/v1/auth/wx-login {
        limit_req zone=shacha_auth burst=5 nodelay;
        include /etc/nginx/snippets/shacha-proxy.conf;
    }
    location = /api/v1/auth/bind-phone {
        limit_req zone=shacha_auth burst=5 nodelay;
        include /etc/nginx/snippets/shacha-proxy.conf;
    }
    location = /api/v1/merchant/send-code {
        limit_req zone=shacha_auth burst=5 nodelay;
        include /etc/nginx/snippets/shacha-proxy.conf;
    }
    location = /api/v1/merchant/login {
        limit_req zone=shacha_auth burst=5 nodelay;
        include /etc/nginx/snippets/shacha-proxy.conf;
    }
    location = /api/v1/merchant/auto-login {
        limit_req zone=shacha_auth burst=5 nodelay;
        include /etc/nginx/snippets/shacha-proxy.conf;
    }
    # 微信支付回调：要读原始报文，交给 Node 自己处理
    location = /api/v1/pay/notify {
        include /etc/nginx/snippets/shacha-proxy.conf;
    }

    location /api/ {
        include /etc/nginx/snippets/shacha-proxy.conf;
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
NGINX

ln -sf "${NGINX_SITE}" /etc/nginx/sites-enabled/shacha
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx
echo "Nginx 已生效"

# ---------------------------------------------------------------- 9. 防火墙
log "11/14 防火墙"
ufw allow 22/tcp >/dev/null 2>&1 || true
ufw allow 80/tcp >/dev/null 2>&1 || true
ufw allow 443/tcp >/dev/null 2>&1 || true
if [ "${ENABLE_UFW}" = "1" ]; then
  ufw --force enable >/dev/null && echo "ufw 已启用"
else
  echo "已配置 ufw 规则（未启用；云厂商安全组才是主闸，记得放行 80/443）"
fi

# ---------------------------------------------------------------- 10. PM2
log "12/14 PM2 守护 API"
npm i -g pm2 --no-audit --no-fund >/dev/null 2>&1 || warn "pm2 全局安装失败"
cd "${APP_DIR}/server"
pm2 delete shacha-api >/dev/null 2>&1 || true
pm2 start src/index.js --name shacha-api --update-env --time --max-memory-restart 384M
pm2 save >/dev/null
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || warn "pm2 startup 失败，重启后需手工 pm2 resurrect"
# 日志轮转，否则 40G 盘几个月就被 access log 撑满
pm2 install pm2-logrotate >/dev/null 2>&1 || warn "pm2-logrotate 安装失败，注意磁盘"
pm2 set pm2-logrotate:max_size 10M >/dev/null 2>&1 || true
pm2 set pm2-logrotate:retain 7 >/dev/null 2>&1 || true
pm2 set pm2-logrotate:compress true >/dev/null 2>&1 || true

# ---------------------------------------------------------------- 11. 备份
log "13/14 每日数据库备份"
install -m 755 "${APP_DIR}/deploy/backup-mysql.sh" "${BACKUP_BIN}"
mkdir -p /var/backups/shacha && chmod 700 /var/backups/shacha
cat > /etc/cron.d/shacha-backup <<CRON
# 每天 03:10 备份 food_order，保留 14 天
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
10 3 * * * root ENV_FILE=${ENV_FILE} BACKUP_DIR=/var/backups/shacha KEEP_DAYS=14 ${BACKUP_BIN} >> /var/log/shacha-backup.log 2>&1
CRON
chmod 644 /etc/cron.d/shacha-backup
echo "备份脚本：${BACKUP_BIN}（日志 /var/log/shacha-backup.log）"

# ---------------------------------------------------------------- 12. 自检
log "14/14 自检"
ok=0
for i in $(seq 1 20); do
  if curl -fsS --max-time 2 "http://127.0.0.1:3000/api/v1/health" >/dev/null 2>&1; then ok=1; break; fi
  sleep 1
done
if [ "$ok" -eq 1 ]; then
  echo "Node 直连 OK：$(curl -s http://127.0.0.1:3000/api/v1/health)"
else
  warn "API 未起来，看日志：pm2 logs shacha-api --lines 50"
fi
if curl -fsS --max-time 3 -H "Host: ${DOMAIN}" "http://127.0.0.1/api/v1/health" >/dev/null 2>&1; then
  echo "Nginx 反代 OK"
else
  warn "Nginx 反代不通过，检查 server_name 与 nginx -t"
fi
curl -fsS --max-time 3 -H "Host: ${DOMAIN}" -o /dev/null -w "后台首页 HTTP %{http_code}\n" "http://127.0.0.1/" || warn "后台首页取不到"

# ---------------------------------------------------------------- 13. HTTPS
if [ -n "${LETSENCRYPT_EMAIL}" ]; then
  log "申请 HTTPS 证书（Let's Encrypt）"
  IP_LOCAL="$(curl -fsS --max-time 8 https://api.ipify.org 2>/dev/null || true)"
  IP_DNS="$(getent hosts "${DOMAIN}" | awk '{print $1}' | head -1 || true)"
  if [ -z "${IP_DNS}" ]; then
    warn "域名 ${DOMAIN} 解析不到，跳过证书。解析好以后执行："
    warn "  certbot --nginx -d ${DOMAIN} --non-interactive --agree-tos -m ${LETSENCRYPT_EMAIL} --redirect"
  elif [ -n "${IP_LOCAL}" ] && [ "${IP_DNS}" != "${IP_LOCAL}" ]; then
    warn "域名解析到 ${IP_DNS}，但本机公网 IP 是 ${IP_LOCAL}；"
    warn "若经 Cloudflare 代理请改「仅 DNS（灰云）」，否则跳过证书。"
  else
    certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos -m "${LETSENCRYPT_EMAIL}" --redirect \
      && echo "证书已签发，HTTP 已跳转 HTTPS" \
      || warn "certbot 失败，看 /var/log/letsencrypt/letsencrypt.log"
  fi
else
  warn "未提供 LETSENCRYPT_EMAIL，跳过证书。启用 HTTPS："
  warn "  certbot --nginx -d ${DOMAIN} --non-interactive --agree-tos -m <邮箱> --redirect"
fi

# ---------------------------------------------------------------- 14. 凭据与收尾
{
  echo "# 沙茶面点单系统 · 部署凭据（$(date '+%F %T')）"
  echo "域名：        ${DOMAIN}"
  echo "应用目录：    ${APP_DIR}"
  echo "数据库：      ${DB_NAME}"
  echo "数据库用户：  ${DB_USER}"
  echo "数据库密码：  ${DB_PASS}"
  echo "后台账号：    admin / admin123   ← 上线前必须改"
  echo "配置文件：    ${ENV_FILE}"
  echo "备份目录：    /var/backups/shacha"
  echo "PM2 日志：    ~/.pm2/logs/"
} > "${CRED_FILE}"
chmod 600 "${CRED_FILE}"
touch "${APP_DIR}/${MARKER}"

cat <<DONE

============================================================================
部署完成
============================================================================
应用目录：${APP_DIR}
凭据文件：${CRED_FILE}（600，含数据库密码）
后台账号：admin / admin123

现在就能验证（不用等 DNS）：
  curl -H "Host: ${DOMAIN}" http://127.0.0.1/api/v1/health

上线还差这几步（按顺序做）：
 1) 云厂商安全组放行 80 / 443（3306 千万不要开）
 2) DNS 加 A 记录：${DOMAIN} → 本机公网 IP，Cloudflare 必须「仅 DNS」灰云
 3) HTTPS：certbot --nginx -d ${DOMAIN} --non-interactive --agree-tos -m <邮箱> --redirect
 4) 填密钥：vim ${ENV_FILE}   →  WX_APP_SECRET / MERCHANT_WEBHOOK_URL，然后 pm2 restart shacha-api
 5) 改后台密码：浏览器打开 https://${DOMAIN}/ 登录后在数据库改，或改 seed 后重建
 6) 小程序后台 → 开发管理 → 服务器域名 → request 合法域名填 https://${DOMAIN}
 7) 小程序 miniprogram/utils/config.js 的 PROD_URL 改成 https://${DOMAIN}/api/v1

常用命令：
  pm2 status / pm2 logs shacha-api --lines 100 / pm2 restart shacha-api
  bash ${APP_DIR}/deploy/deploy-ubuntu.sh          # 重跑部署（拉最新代码）
  ${BACKUP_BIN}                                     # 手工备份一次
============================================================================
DONE
