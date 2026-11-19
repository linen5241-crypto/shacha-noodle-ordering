#!/usr/bin/env bash
# ============================================================================
# 沙茶面点单系统 · 一键部署（跨发行版，幂等，可重复执行）
#
# 支持：Ubuntu 22.04/24.04、Debian 12、Alibaba Cloud Linux 3、CentOS/Rocky/Alma 8/9、
#       Anolis、openEuler（RHEL 系走 dnf，Debian 系走 apt）
#
# 用法（在服务器上，root）：
#   bash deploy/deploy.sh
#   WX_APP_SECRET=xxx LETSENCRYPT_EMAIL=you@example.com bash deploy/deploy.sh
#
# 可用环境变量：
#   DOMAIN=api.lin11.top     对外域名
#   SERVER_ALIASES="..."     额外 server_name（空格分隔），例如服务器公网 IP：
#                            SERVER_ALIASES=59.110.41.32 —— 这样 http://<IP>/ 也能打开后台，
#                            不需要去抢全局 default_server（共用服务器时不要抢）
#   WX_APP_SECRET=...        小程序 AppSecret（不填则小程序登录一律 401，fail-closed 设计）
#   LETSENCRYPT_EMAIL=...    填了就自动申请 HTTPS（域名必须已解析到本机）
#   DB_PASS=...               数据库密码（不填则生成，记在 /root/shacha-credentials.txt）
#   REPO=... / BRANCH=main    代码来源
#   APP_DIR=/srv/food         安装目录
#   ENABLE_UFW=1              仅 Debian 系：同时启用 ufw（默认只配规则，防锁死 SSH）
#   SKIP_BUILD=1              跳过后台构建（已有 dist 时）
#   SKIP_GIT=1                跳过「拉取/更新代码」（代码已手工上传时用）
#   ADMIN_PASSWORD=...        部署时顺手把后台 admin 密码设成这个（≥8 位）
#
# 修过的历史坑：
#   - 原脚本是 CRLF 换行，Linux 上 `set -euo pipefail` 直接报 invalid option name
#   - 原脚本只支持 apt，阿里云 ECS 默认 Alibaba Cloud Linux 3（RHEL 系）装不上
#   - 没有 swap（2G 内存构建 vite 会 OOM）、没有日志轮转、没有数据库备份
#   - SELinux Enforcing 下 Nginx 读不到 admin/dist、也连不上 127.0.0.1:3000
# ============================================================================
set -Eeuo pipefail

DOMAIN="${DOMAIN:-api.lin11.top}"
SERVER_ALIASES="${SERVER_ALIASES:-}"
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
SKIP_GIT="${SKIP_GIT:-0}"

ENV_FILE="${APP_DIR}/server/.env"
ADMIN_DIST="${APP_DIR}/admin/dist"
CRED_FILE="/root/shacha-credentials.txt"
BACKUP_BIN="/usr/local/bin/shacha-db-backup"

log()  { echo -e "\n\033[1;36m==> $*\033[0m"; }
warn() { echo -e "\033[1;33m[!] $*\033[0m"; }
die()  { echo -e "\033[1;31m[x] $*\033[0m" >&2; exit 1; }
trap 'echo -e "\n\033[1;31m[x] 第 $LINENO 行失败，已中止。修好后再执行一次即可（脚本幂等）。\033[0m" >&2' ERR

# ---------------------------------------------------------------- 0. 预检
[ "$(id -u)" -eq 0 ] || die "请用 root 运行"
command -v systemctl >/dev/null || die "没有 systemd，这个脚本不适用"

ID=""; ID_LIKE=""; PRETTY=""
if [ -f /etc/os-release ]; then
  . /etc/os-release
  ID="${ID:-}"; ID_LIKE="${ID_LIKE:-}"; PRETTY="${PRETTY_NAME:-${ID:-unknown}}"
fi
SIGLA="${ID} ${ID_LIKE}"
case "${SIGLA}" in
  *ubuntu*|*debian*) PKG=apt ;;
  *alinux*|*anolis*|*rhel*|*centos*|*rocky*|*almalinux*|*fedora*|*openeuler*|*kylin*|*anolis*) PKG=dnf ;;
  *) die "识别不了发行版（${PRETTY}）。本脚本支持 Ubuntu/Debian 与 Alibaba Cloud Linux/CentOS/Rocky/Alma 等 RHEL 系。" ;;
esac
echo "系统：${PRETTY}　包管理：${PKG}"

if [ "$PKG" = "deb" ]; then
  command -v apt-get >/dev/null || die "apt-get 不存在"
else
  command -v dnf >/dev/null || command -v yum >/dev/null || die "dnf/yum 不存在"
  DNFF="$(command -v dnf || command -v yum)"
fi

FREE_KB="$(df -Pk / | awk 'NR==2 {print $4}')"
[ "${FREE_KB:-0}" -gt 6291456 ] || warn "根分区剩余不足 6G（当前 $((FREE_KB/1024))M），构建可能失败"
MEM_MB="$(awk '/MemTotal/ {printf "%d", $2/1024}' /proc/meminfo)"
echo "内存：${MEM_MB}M　磁盘可用：$((FREE_KB/1024))M　域名：${DOMAIN}　目录：${APP_DIR}"

# 包管理封装
pkg_update() {
  if [ "$PKG" = "apt" ]; then DEBIAN_FRONTEND=noninteractive apt-get update -qq
  else "$DNFF" -q -y makecache >/dev/null 2>&1 || true; fi
}
pkg_install() {
  if [ "$PKG" = "apt" ]; then DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "$@" >/dev/null
  else "$DNFF" install -y -q "$@" >/dev/null; fi
}
pkg_try() { pkg_install "$@" 2>/dev/null || return 1; }

# ---------------------------------------------------------------- 1. 基础设置
log "1/15 时区与 swap"
timedatectl set-timezone Asia/Shanghai 2>/dev/null || warn "设置时区失败（容器环境常见，可忽略）"
if [ "$(swapon --show --noheadings | wc -l)" -eq 0 ]; then
  if [ ! -f /swapfile ]; then
    log "无 swap，创建 ${SWAP_SIZE} 交换文件（2G 内存构建 vite 需要）"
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
log "2/15 安装基础软件"
pkg_update
if [ "$PKG" = "apt" ]; then
  pkg_install ca-certificates curl git cron nginx mysql-server certbot python3-certbot-nginx
else
  pkg_install ca-certificates curl git cronie
  pkg_try nginx || { pkg_try epel-release && pkg_install nginx; } || die "nginx 装不上"
  # RHEL 8/9 的 mysql 在模块里；装不上就退 MariaDB（本项目已在 MariaDB 11.4 上跑过）
  if ! pkg_try mysql-server; then
    warn "mysql-server 装不上，改用 mariadb-server"
    pkg_install mariadb-server || die "MySQL/MariaDB 都装不上"
  fi
  pkg_try epel-release || true
  if ! pkg_try certbot python3-certbot-nginx; then
    warn "certbot 装不上（EPEL 不可达？），先不配 HTTPS，后面手工装"
  fi
fi

log "3/15 Node.js 24"
node_major() { command -v node >/dev/null 2>&1 && node -v | sed 's/^v//' | cut -d. -f1 || echo 0; }
if [ "$(node_major)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash - >/dev/null 2>&1 || warn "NodeSource 脚本执行失败"
  if [ "$PKG" = "apt" ]; then
    pkg_try nodejs || true
  else
    # RHEL 系的 AppStream 里有旧 nodejs 模块，会盖掉 NodeSource 的包，先禁掉
    "$DNFF" -y module disable nodejs >/dev/null 2>&1 || true
    "$DNFF" install -y -q nodejs >/dev/null 2>&1 || warn "dnf 装 nodejs 失败，改走官方 tarball"
  fi
fi
if [ "$(node_major)" -lt 20 ]; then
  # 兜底：官方二进制包直接解到 /usr/local，不依赖任何仓库
  warn "用官方 tarball 安装 Node 24 到 /usr/local"
  NODE_TARBALL="$(curl -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt | awk '/linux-x64\.tar\.xz$/ {print $2; exit}')"
  [ -n "${NODE_TARBALL}" ] || die "取不到 Node 24 文件名（网络不通？）"
  curl -fsSL "https://nodejs.org/dist/latest-v24.x/${NODE_TARBALL}" | tar -xJ -C /usr/local --strip-components=1
  hash -r
elif [ "$PKG" != "apt" ] && [ "$(node_major)" -lt 24 ]; then
  # RHEL 系的 AppStream nodejs 带 epoch 1，会盖掉 NodeSource 的 24（实测装成 20.20.2）。
  # 开发环境是 24，这里统一到 24，避免「本地能跑、线上不行」。
  warn "仓库里的 node 是 $(node -v)，统一换成官方 Node 24"
  NODE_TARBALL="$(curl -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt | awk '/linux-x64\.tar\.xz$/ {print $2; exit}')"
  if [ -n "${NODE_TARBALL}" ] \
     && curl -fsSL "https://nodejs.org/dist/latest-v24.x/${NODE_TARBALL}" | tar -xJ -C /usr/local --strip-components=1; then
    hash -r
  else
    warn "Node 24 装不上，沿用仓库的 $(node -v)（>=20 可用，但要留意与开发环境差异）"
  fi
fi
[ "$(node_major)" -ge 20 ] || die "Node 安装失败，请手工装 Node 24 后重跑"
echo "Node $(node -v) / npm $(npm -v)"

# ---------------------------------------------------------------- 3. 数据库
log "4/15 数据库服务与账号"
MYSQL_SVC=""
for svc in mysqld mysql mariadb; do
  if systemctl list-unit-files "${svc}.service" >/dev/null 2>&1 \
     && systemctl list-unit-files "${svc}.service" | grep -q "${svc}.service"; then
    MYSQL_SVC="$svc"; break
  fi
done
[ -n "${MYSQL_SVC}" ] || die "找不到 MySQL/MariaDB 服务单元"
systemctl enable --now "${MYSQL_SVC}" >/dev/null 2>&1 || true

MYSQL_ROOT_CMD=""
for i in $(seq 1 20); do
  if mysql --protocol=socket -uroot -e 'select 1' >/dev/null 2>&1; then MYSQL_ROOT_CMD="mysql --protocol=socket -uroot"; break; fi
  if mysql -uroot -e 'select 1' >/dev/null 2>&1; then MYSQL_ROOT_CMD="mysql -uroot"; break; fi
  sleep 1
done
[ -n "${MYSQL_ROOT_CMD}" ] || die "root 连不上数据库（新装 MySQL 可能需要 mysql_secure_installation 或等待初始化）"
echo "数据库服务：${MYSQL_SVC}　版本：$(${MYSQL_ROOT_CMD} -N -e 'select version()')"

# 幂等：已有 .env 就沿用它里面的配置；但**必须先验证它真能连上库**——
# 从别的机器拷来的 .env（比如本机开发库 food_order_review）直接沿用，initDb 会连错库被拒。
if [ -f "${ENV_FILE}" ]; then
  env_get() { grep -E "^$1=" "${ENV_FILE}" | head -1 | cut -d= -f2- || true; }
  E_USER="$(env_get DB_USER)"; E_PASS="$(env_get DB_PASSWORD)"
  E_NAME="$(env_get DB_NAME)"; E_HOST="$(env_get DB_HOST)"; E_PORT="$(env_get DB_PORT)"
  E_HOST="${E_HOST:-127.0.0.1}"; E_PORT="${E_PORT:-3306}"
  if [ -n "${E_USER}" ] && [ -n "${E_NAME}" ] \
     && mysql -h "${E_HOST}" -P "${E_PORT}" -u "${E_USER}" -p"${E_PASS}" -e "use \`${E_NAME}\`" >/dev/null 2>&1; then
    DB_USER="${E_USER}"; DB_NAME="${E_NAME}"; DB_PASS="${E_PASS}"
    echo "已有 .env 的数据库连接可用，沿用其配置"
  else
    warn "已有 .env 连不上数据库（DB_USER=${E_USER:-?} DB_NAME=${E_NAME:-?}），像是从别的机器拷来的"
    warn "已备份为 ${ENV_FILE}.bak.* 并重新生成"
    mv -f "${ENV_FILE}" "${ENV_FILE}.bak.$(date +%Y%m%d%H%M%S)"
  fi
fi
if [ -z "${DB_PASS}" ]; then
  DB_PASS="$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"
  echo "生成数据库密码（记在 ${CRED_FILE}）"
fi
case "${DB_PASS}" in
  *[\'\"\\\$]* ) die "DB_PASS 含引号/反斜杠/$ 等字符，MySQL 语句会出错，换一个";;
esac

${MYSQL_ROOT_CMD} <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
FLUSH PRIVILEGES;
SQL
mysql -h 127.0.0.1 -u "${DB_USER}" -p"${DB_PASS}" -e 'select 1' >/dev/null 2>&1 \
  || die "新建的数据库账号连不上（127.0.0.1:3306），检查 MySQL 是否只监听 socket"
echo "库 ${DB_NAME} / 用户 ${DB_USER} 就绪"

if ss -lntp 2>/dev/null | grep -q '0.0.0.0:3306'; then
  warn "MySQL 正在监听 0.0.0.0:3306，务必在安全组挡住；建议 bind-address=127.0.0.1"
fi

# ---------------------------------------------------------------- 4. 代码
log "5/15 拉取代码到 ${APP_DIR}"
if [ "${SKIP_GIT}" = "1" ]; then
  warn "SKIP_GIT=1：跳过代码更新，直接使用 ${APP_DIR} 里现有文件"
  [ -f "${APP_DIR}/server/src/index.js" ] || die "${APP_DIR} 里没有代码，去掉 SKIP_GIT 再跑"
else
  mkdir -p "${APP_DIR}"
  if [ -d "${APP_DIR}/.git" ]; then
    git -C "${APP_DIR}" fetch --quiet origin "${BRANCH}"
    # 注意：--hard 会丢弃服务器上对「已跟踪文件」的本地改动；.env / dist 不受影响
    git -C "${APP_DIR}" reset --hard "origin/${BRANCH}" >/dev/null
    echo "已更新到 origin/${BRANCH}：$(git -C "${APP_DIR}" log -1 --format='%h %s')"
  else
    git clone --quiet -b "${BRANCH}" "${REPO}" "${APP_DIR}"
    echo "已克隆：$(git -C "${APP_DIR}" log -1 --format='%h %s')"
  fi
fi

# ---------------------------------------------------------------- 5. .env
log "6/15 生成 ${ENV_FILE}"
if [ -f "${ENV_FILE}" ]; then
  warn ".env 已存在，保留不覆盖（改密钥后 pm2 restart shacha-api）"
else
  JWT_SECRET="$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 48)"
  cat > "${ENV_FILE}" <<ENV
# 由 deploy/deploy.sh 生成。含密钥，勿提交、勿外传。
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
# 上传图片返回给前端的完整地址前缀（小程序里 wx.uploadFile 之后直接用）
PUBLIC_BASE=https://${DOMAIN}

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
  warn "WX_APP_SECRET 为空：/auth/wx-login 与商家自动登录会一律 401，小程序登录不了！"
  warn "拿到 secret 后：vim ${ENV_FILE} && pm2 restart shacha-api"
fi

# ---------------------------------------------------------------- 6. 后端
log "7/15 安装后端依赖"
cd "${APP_DIR}/server"
npm ci --omit=dev --no-audit --no-fund 2>/dev/null || npm install --omit=dev --no-audit --no-fund

log "8/15 建表 + 种子 + 迁移"
# 只有「全新库」才灌种子。菜品/价格/图片是可运营数据，db:init 的 seed 用
# ON DUPLICATE KEY UPDATE 覆盖 id 1-8 的字段，每次部署都跑会把商家改过的菜打回原样。
TABLE_CNT="$(mysql --protocol=socket -uroot -N -B -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${DB_NAME}' AND table_name='admins'" 2>/dev/null || echo 0)"
if [ "${TABLE_CNT:-0}" != "1" ]; then
  log "检测到全新数据库：建表 + 灌种子数据"
  node scripts/initDb.js || warn "initDb 失败，继续（已存在的库不影响）"
else
  echo "数据库已初始化 → 跳过 initDb（保留现网菜品、价格、图片）"
fi
node scripts/migrate.js
# 想要一次就把后台密码设成自己的，部署时带上 ADMIN_PASSWORD=...
if [ -n "${ADMIN_PASSWORD:-}" ]; then
  ADMIN_PASSWORD="${ADMIN_PASSWORD}" node scripts/set-admin-password.js admin || warn "设置后台密码失败，稍后手工：node scripts/set-admin-password.js admin"
fi

# ---------------------------------------------------------------- 7. 后台
if [ "${SKIP_BUILD}" != "1" ] || [ ! -f "${ADMIN_DIST}/index.html" ]; then
  log "9/15 构建商家后台"
  cd "${APP_DIR}/admin"
  npm ci --no-audit --no-fund 2>/dev/null || npm install --no-audit --no-fund
  npm run build
  [ -f "${ADMIN_DIST}/index.html" ] || die "后台构建产物缺失：${ADMIN_DIST}/index.html"
else
  log "9/15 跳过后台构建（SKIP_BUILD=1 且已有 dist）"
fi

# ---------------------------------------------------------------- 8. Nginx
log "10/15 配置 Nginx（静态后台 + /api 反代 + 登录限流）"
mkdir -p "${APP_DIR}/server/uploads"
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

cat > /etc/nginx/conf.d/shacha-ratelimit.conf <<'LIMIT'
# 登录 / 验证码接口限流（conf.d 属于 http 上下文）
# 分两档：
#   shacha_login —— 小程序每次启动都会 wx-login，店内一堆顾客共用同一条出口 IP，
#                   太紧会把正常顾客挡在门外（实测 20r/m 时 30 连击里 22 个 429）
#   shacha_code  —— 商家验证码是爆破入口，保持严格
limit_req_zone $binary_remote_addr zone=shacha_login:10m rate=60r/m;
limit_req_zone $binary_remote_addr zone=shacha_code:10m rate=5r/m;
limit_req_status 429;
LIMIT

if [ "$PKG" = "apt" ]; then
  NGINX_SITE="/etc/nginx/sites-available/shacha"
  NGINX_ENABLED="/etc/nginx/sites-enabled/shacha"
  rm -f /etc/nginx/sites-enabled/default
else
  NGINX_SITE="/etc/nginx/conf.d/shacha.conf"
  NGINX_ENABLED=""
  rm -f /etc/nginx/conf.d/default.conf
fi
# 共用服务器时不要抢全局 default_server（会顶掉别人按 IP 访问的默认站点），
# 靠 server_name 精确匹配 + SERVER_ALIASES 里的 IP 即可
SERVER_NAME_LINE="${DOMAIN}${SERVER_ALIASES:+ ${SERVER_ALIASES}}"

cat > "${NGINX_SITE}" <<NGINX
server {
    listen 80;
    listen [::]:80;
    server_name ${SERVER_NAME_LINE};

    # 商家后台是 SPA，静态直出，不经过 Node
    root ${ADMIN_DIST};
    index index.html;

    client_max_body_size 8m;
    gzip on;
    gzip_types text/plain text/css application/json application/javascript application/xml image/svg+xml;
    gzip_min_length 1k;

    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    location /assets/ {
        expires 30d;
        access_log off;
        try_files \$uri =404;
    }

    # 登录相关：小程序启动即 wx-login，给足余量；验证码接口严格限
    location = /api/v1/auth/wx-login        { limit_req zone=shacha_login burst=20 nodelay; include /etc/nginx/snippets/shacha-proxy.conf; }
    location = /api/v1/auth/bind-phone      { limit_req zone=shacha_login burst=20 nodelay; include /etc/nginx/snippets/shacha-proxy.conf; }
    location = /api/v1/merchant/auto-login  { limit_req zone=shacha_login burst=20 nodelay; include /etc/nginx/snippets/shacha-proxy.conf; }
    location = /api/v1/merchant/send-code   { limit_req zone=shacha_code  burst=2  nodelay; include /etc/nginx/snippets/shacha-proxy.conf; }
    location = /api/v1/merchant/login       { limit_req zone=shacha_code  burst=5  nodelay; include /etc/nginx/snippets/shacha-proxy.conf; }
    # 密码登录：爆破重点，跟验证码同一个严格档
    location = /api/v1/merchant/login-password { limit_req zone=shacha_code burst=5 nodelay; include /etc/nginx/snippets/shacha-proxy.conf; }
    # 网页后台登录（默认账号 admin，是爆破重点）
    location = /api/v1/admin/login          { limit_req zone=shacha_code  burst=5  nodelay; include /etc/nginx/snippets/shacha-proxy.conf; }

    # 微信支付回调：要读原始报文，交给 Node 自己处理
    location = /api/v1/pay/notify { include /etc/nginx/snippets/shacha-proxy.conf; }

    location /api/ { include /etc/nginx/snippets/shacha-proxy.conf; }

    # 商家上传的菜品图片：静态直出，不经过 Node
    location /uploads/ {
        root ${APP_DIR}/server;
        expires 7d;
        access_log off;
        limit_except GET { deny all; }
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
NGINX
[ -n "${NGINX_ENABLED}" ] && ln -sf "${NGINX_SITE}" "${NGINX_ENABLED}"

# SELinux Enforcing 下：Nginx 读不到 /srv 里的文件、也连不上 127.0.0.1:3000
if command -v getenforce >/dev/null 2>&1 && [ "$(getenforce)" = "Enforcing" ]; then
  warn "SELinux=Enforcing：给后台目录打 httpd_sys_content_t 标签，并允许反代"
  pkg_try policycoreutils-python-utils || warn "semanage 装不上，改用 chcon（重启后可能失效）"
  if command -v semanage >/dev/null 2>&1; then
    semanage fcontext -a -t httpd_sys_content_t "${ADMIN_DIST}(/.*)?" 2>/dev/null || true
    semanage fcontext -a -t httpd_sys_content_t "${APP_DIR}/server/uploads(/.*)?" 2>/dev/null || true
    restorecon -Rv "${ADMIN_DIST}" >/dev/null 2>&1 || true
    restorecon -Rv "${APP_DIR}/server/uploads" >/dev/null 2>&1 || true
  else
    chcon -R -t httpd_sys_content_t "${ADMIN_DIST}" 2>/dev/null || true
    chcon -R -t httpd_sys_content_t "${APP_DIR}/server/uploads" 2>/dev/null || true
  fi
  setsebool -P httpd_can_network_connect 1 2>/dev/null || warn "setsebool 失败"
fi

nginx -t
systemctl enable nginx >/dev/null 2>&1 || true
systemctl reload nginx 2>/dev/null || systemctl restart nginx
echo "Nginx 已生效"

# 重跑部署会把站点文件重写成「只有 80」。已经签过证书的话，必须把 443 装回去，
# 否则一次部署就把 HTTPS 弄丢了。
if [ -f "/etc/letsencrypt/live/${DOMAIN}/fullchain.pem" ]; then
  if command -v certbot >/dev/null 2>&1; then
    log "检测到 ${DOMAIN} 已有证书，重新装回 Nginx（保住 HTTPS）"
    certbot install --cert-name "${DOMAIN}" --nginx --non-interactive >/dev/null 2>&1 \
      || warn "certbot install 失败，手工检查 ${NGINX_SITE}"
    nginx -t && systemctl reload nginx
    # EPEL 的 certbot 自带 certbot-renew.timer，但默认不启用
    systemctl enable --now certbot-renew.timer >/dev/null 2>&1 \
      || warn "certbot-renew.timer 启用失败，证书 90 天后会过期，记得手工 renew"
  fi
fi

# ---------------------------------------------------------------- 9. 防火墙
log "11/15 防火墙"
if command -v firewall-cmd >/dev/null 2>&1 && systemctl is-active firewalld >/dev/null 2>&1; then
  firewall-cmd --permanent --add-service=http >/dev/null 2>&1 || true
  firewall-cmd --permanent --add-service=https >/dev/null 2>&1 || true
  firewall-cmd --reload >/dev/null 2>&1 || true
  echo "firewalld 已放行 http/https"
elif command -v ufw >/dev/null 2>&1; then
  ufw allow 22/tcp >/dev/null 2>&1 || true
  ufw allow 80/tcp >/dev/null 2>&1 || true
  ufw allow 443/tcp >/dev/null 2>&1 || true
  if [ "${ENABLE_UFW}" = "1" ]; then ufw --force enable >/dev/null && echo "ufw 已启用"
  else echo "已配置 ufw 规则（未启用）"; fi
else
  echo "没有 firewalld/ufw，靠云厂商安全组"
fi
warn "别忘了【阿里云安全组】放行 80、443；3306 绝对不要放行"

# ---------------------------------------------------------------- 10. PM2
log "12/15 PM2 守护 API"
npm i -g pm2 --no-audit --no-fund >/dev/null 2>&1 || warn "pm2 全局安装失败"
cd "${APP_DIR}/server"
pm2 delete shacha-api >/dev/null 2>&1 || true
pm2 start src/index.js --name shacha-api --update-env --time --max-memory-restart 384M
pm2 save >/dev/null
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || warn "pm2 startup 失败，重启后需手工 pm2 resurrect"
# 日志轮转，否则 40G 盘几个月就被日志撑满
pm2 install pm2-logrotate >/dev/null 2>&1 || warn "pm2-logrotate 安装失败，注意磁盘"
pm2 set pm2-logrotate:max_size 10M >/dev/null 2>&1 || true
pm2 set pm2-logrotate:retain 7 >/dev/null 2>&1 || true
pm2 set pm2-logrotate:compress true >/dev/null 2>&1 || true

# ---------------------------------------------------------------- 11. 备份
log "13/15 每日数据库备份"
install -m 755 "${APP_DIR}/deploy/backup-mysql.sh" "${BACKUP_BIN}"
mkdir -p /var/backups/shacha && chmod 700 /var/backups/shacha
cat > /etc/cron.d/shacha-backup <<CRON
# 每天 03:10 备份 ${DB_NAME}，保留 14 天
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
10 3 * * * root ENV_FILE=${ENV_FILE} BACKUP_DIR=/var/backups/shacha KEEP_DAYS=14 ${BACKUP_BIN} >> /var/log/shacha-backup.log 2>&1
CRON
chmod 644 /etc/cron.d/shacha-backup
systemctl enable --now crond 2>/dev/null || systemctl enable --now cron 2>/dev/null || true
echo "备份脚本：${BACKUP_BIN}（日志 /var/log/shacha-backup.log）"

# ---------------------------------------------------------------- 12. 自检
log "14/15 自检"
ok=0
for i in $(seq 1 20); do
  if curl -fsS --max-time 2 "http://127.0.0.1:3000/api/v1/health" >/dev/null 2>&1; then ok=1; break; fi
  sleep 1
done
if [ "$ok" -eq 1 ]; then echo "Node 直连 OK：$(curl -s http://127.0.0.1:3000/api/v1/health)"
else warn "API 未起来，看日志：pm2 logs shacha-api --lines 50"; fi

if curl -fsS --max-time 3 -k -H "Host: ${DOMAIN}" "https://127.0.0.1/api/v1/health" >/dev/null 2>&1; then
  echo "Nginx 反代 OK（HTTPS）"
elif [ "$(curl -s --max-time 3 -o /dev/null -w '%{http_code}' -H "Host: ${DOMAIN}" "http://127.0.0.1/api/v1/health" || true)" = "301" ]; then
  echo "Nginx 反代 OK（HTTP 301 → HTTPS）"
else
  warn "Nginx 反代不通过，检查 nginx -t 与 /var/log/nginx/error.log"
fi

ADMIN_CODE="$(curl -s --max-time 3 -o /dev/null -w '%{http_code}' -H "Host: ${DOMAIN}" "http://127.0.0.1/" || true)"
if [ "${ADMIN_CODE}" = "200" ]; then echo "商家后台 OK（HTTP 200）"
elif [ "${ADMIN_CODE}" = "301" ]; then echo "商家后台 OK（HTTP 301 → HTTPS，正常）"
elif [ "${ADMIN_CODE}" = "403" ]; then warn "后台 403：多半是 SELinux 或目录权限；getenforce → 参考 deploy/README.md 第 7 节"
else warn "后台首页 HTTP ${ADMIN_CODE}"; fi

# ---------------------------------------------------------------- 13. HTTPS
if [ -n "${LETSENCRYPT_EMAIL}" ]; then
  log "申请 HTTPS 证书"
  if ! command -v certbot >/dev/null 2>&1; then
    warn "certbot 没装，跳过"
  else
    IP_LOCAL="$(curl -fsS --max-time 8 https://api.ipify.org 2>/dev/null || true)"
    IP_DNS="$(getent hosts "${DOMAIN}" | awk '{print $1}' | head -1 || true)"
    if [ -z "${IP_DNS}" ]; then
      warn "域名 ${DOMAIN} 解析不到，跳过证书。解析好后执行："
      warn "  certbot --nginx -d ${DOMAIN} --non-interactive --agree-tos -m ${LETSENCRYPT_EMAIL} --redirect"
    elif [ -n "${IP_LOCAL}" ] && [ "${IP_DNS}" != "${IP_LOCAL}" ]; then
      warn "域名解析到 ${IP_DNS}，本机公网 IP 是 ${IP_LOCAL}：可能是备案未接入/Cloudflare 橙云，跳过证书"
    else
      certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos -m "${LETSENCRYPT_EMAIL}" --redirect \
        && echo "证书已签发，HTTP 已跳转 HTTPS" \
        || warn "certbot 失败，看 /var/log/letsencrypt/letsencrypt.log"
    fi
  fi
else
  warn "未提供 LETSENCRYPT_EMAIL，跳过证书。启用 HTTPS："
  warn "  certbot --nginx -d ${DOMAIN} --non-interactive --agree-tos -m <邮箱> --redirect"
fi

# ---------------------------------------------------------------- 14. 凭据
{
  echo "# 沙茶面点单系统 · 部署凭据（$(date '+%F %T')）"
  echo "系统：        ${PRETTY}"
  echo "域名：        ${DOMAIN}"
  echo "应用目录：    ${APP_DIR}"
  echo "数据库：      ${DB_NAME}"
  echo "数据库用户：  ${DB_USER}"
  echo "数据库密码：  ${DB_PASS}"
  echo "后台账号：    admin / admin123   ← 上线前必须改"
  echo "配置文件：    ${ENV_FILE}"
  echo "备份目录：    /var/backups/shacha"
  echo "PM2 日志：    /root/.pm2/logs/"
} > "${CRED_FILE}"
chmod 600 "${CRED_FILE}"

cat <<DONE

============================================================================
部署完成（${PRETTY}）
============================================================================
应用目录：${APP_DIR}
凭据文件：${CRED_FILE}（600，含数据库密码）
后台账号：admin / admin123

不用等 DNS 就能验证：
  curl -H "Host: ${DOMAIN}" http://127.0.0.1/api/v1/health

上线还差这几步（按顺序）：
 1) 阿里云安全组放行 80/443（3306 不要开）
 2) DNS A 记录：${DOMAIN} → 本机公网 IP（Cloudflare 用「仅 DNS」灰云）
 3) 备案接入：域名要接入阿里云，否则小程序后台填不进这个域名
 4) HTTPS：certbot --nginx -d ${DOMAIN} --non-interactive --agree-tos -m <邮箱> --redirect
 5) 填密钥：vim ${ENV_FILE} → WX_APP_SECRET / MERCHANT_WEBHOOK_URL，然后 pm2 restart shacha-api
 6) 改后台密码 admin123
 7) 小程序后台 → 服务器域名 → request 合法域名 https://${DOMAIN}

常用命令：
  pm2 status / pm2 logs shacha-api --lines 100 / pm2 restart shacha-api
  bash ${APP_DIR}/deploy/deploy.sh     # 重新部署（拉最新代码，幂等）
  ${BACKUP_BIN}                        # 手工备份一次
============================================================================
DONE
