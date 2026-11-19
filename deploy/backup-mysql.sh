#!/usr/bin/env bash
# ============================================================================
# 沙茶面点单系统 · 每日数据库备份
#
# 由 deploy/deploy.sh 安装到 /usr/local/bin/shacha-db-backup，
# 并通过 /etc/cron.d/shacha-backup 每天 03:10 执行。
#
# 可用环境变量：
#   ENV_FILE    含数据库配置的 .env（默认 /srv/food/server/.env）
#   BACKUP_DIR  备份目录（默认 /var/backups/shacha）
#   KEEP_DAYS   保留天数（默认 14）
#
# 手工执行： shacha-db-backup
# 恢复：     gunzip -c /var/backups/shacha/food_order-YYYYmmdd-HHMMSS.sql.gz | mysql -u foodapp -p food_order
# ============================================================================
set -Eeuo pipefail

ENV_FILE="${ENV_FILE:-/srv/food/server/.env}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/shacha}"
KEEP_DAYS="${KEEP_DAYS:-14}"

[ -r "${ENV_FILE}" ] || { echo "读不到 ${ENV_FILE}"; exit 1; }

get_env() { grep -E "^$1=" "${ENV_FILE}" | head -1 | cut -d= -f2- ; }
DB_HOST="$(get_env DB_HOST)"; DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="$(get_env DB_PORT)"; DB_PORT="${DB_PORT:-3306}"
DB_USER="$(get_env DB_USER)"; DB_USER="${DB_USER:-foodapp}"
DB_PASS="$(get_env DB_PASSWORD)"
DB_NAME="$(get_env DB_NAME)"; DB_NAME="${DB_NAME:-food_order}"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

STAMP="$(date '+%Y%m%d-%H%M%S')"
OUT="${BACKUP_DIR}/${DB_NAME}-${STAMP}.sql.gz"

# 密码走临时配置文件，不出现在 ps / 命令行里
CNF="$(mktemp /dev/shm/shacha-db.XXXXXX 2>/dev/null || mktemp)"
trap 'rm -f "${CNF}"' EXIT
umask 077
cat > "${CNF}" <<CNF
[client]
user=${DB_USER}
password=${DB_PASS}
host=${DB_HOST}
port=${DB_PORT}
CNF

echo "[$(date '+%F %T')] 备份 ${DB_NAME} → ${OUT}"
mysqldump --defaults-extra-file="${CNF}" \
  --single-transaction --quick --routines --events --no-tablespaces \
  --default-character-set=utf8mb4 "${DB_NAME}" | gzip > "${OUT}"

# 校验：dump 不能是空的，且必须含建表语句
if [ ! -s "${OUT}" ]; then
  echo "[x] 备份文件为空：${OUT}" >&2
  rm -f "${OUT}"
  exit 1
fi
if ! gunzip -c "${OUT}" | head -200 | grep -q 'CREATE TABLE'; then
  echo "[!] 备份里没看到 CREATE TABLE，可能连错库：${OUT}" >&2
fi
chmod 600 "${OUT}"
echo "大小：$(du -h "${OUT}" | cut -f1)"

# 顺带留一份 .env（丢了 JWT_SECRET / AppSecret 就得重配）
cp -f "${ENV_FILE}" "${BACKUP_DIR}/env-${STAMP}.bak"
chmod 600 "${BACKUP_DIR}/env-${STAMP}.bak"

# 清理过期备份
find "${BACKUP_DIR}" -maxdepth 1 -type f \( -name "${DB_NAME}-*.sql.gz" -o -name 'env-*.bak' \) \
  -mtime "+${KEEP_DAYS}" -print -delete | sed 's/^/删除过期: /'
echo "[$(date '+%F %T')] 完成，当前备份："
ls -1t "${BACKUP_DIR}" | head -5 | sed 's/^/  /'
