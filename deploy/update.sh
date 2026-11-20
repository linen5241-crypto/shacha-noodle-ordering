#!/usr/bin/env bash
# ============================================================================
# 沙茶面点单 · 热更新（只更代码 + 迁移 + 后台重建 + 重启）
#
# 跟 deploy.sh 的区别：
#   deploy.sh      首次安装/大改：装系统包、建库、写 Nginx、申请证书……幂等但动作大
#   update.sh      日常发版：不动 Nginx / 不动证书 / 不动 .env / 不碰数据库账号
#
# 用法（在服务器上，root）：
#   bash /srv/food/deploy/update.sh
#
#   SKIP_GIT=1   代码已手工上传时跳过 git 更新
#   BRANCH=main  默认分支
#
# 幂等，可重复执行。失败时脚本会停下并打印回滚方法。
# ============================================================================
set -euo pipefail

APP_DIR="${APP_DIR:-/srv/food}"
BRANCH="${BRANCH:-main}"
SKIP_GIT="${SKIP_GIT:-0}"
PM2_NAME="${PM2_NAME:-shacha-api}"
API_PORT="${API_PORT:-3000}"

log()  { echo -e "\n\033[1;36m==> $*\033[0m"; }
warn() { echo -e "\033[1;33m[!] $*\033[0m"; }
die()  { echo -e "\033[1;31m[x] $*\033[0m"; exit 1; }

[ "$(id -u)" -eq 0 ] || die "请用 root 或 sudo 运行"

# 记录回滚点
PREV_COMMIT="$(git -C "${APP_DIR}" rev-parse --short HEAD 2>/dev/null || echo '')"

trap 'warn "更新失败。回滚方法：cd ${APP_DIR} && git reset --hard ${PREV_COMMIT:-<上一个提交>} && pm2 restart ${PM2_NAME}"' ERR

# ---------------------------------------------------------------- 1. 代码
log "1/6 更新代码"
[ -f "${APP_DIR}/server/src/index.js" ] || die "${APP_DIR} 里没有代码"

if [ "${SKIP_GIT}" = "1" ]; then
  warn "SKIP_GIT=1：跳过代码更新，使用现有文件"
else
  git -C "${APP_DIR}" fetch --quiet origin "${BRANCH}"
  git -C "${APP_DIR}" reset --hard "origin/${BRANCH}" >/dev/null
  echo "已更新：$(git -C "${APP_DIR}" log -1 --format='%h %s')"
  [ -n "${PREV_COMMIT}" ] && echo "上一个版本：${PREV_COMMIT}（回滚用）"
fi

# ---------------------------------------------------------------- 2. 依赖
log "2/6 后端依赖"
cd "${APP_DIR}/server"
[ -f .env ] || die "缺少 ${APP_DIR}/server/.env（这脚本不会创建它，避免覆盖密钥）"
if [ -f package-lock.json ]; then
  npm ci --omit=dev --no-audit --no-fund 2>/dev/null || npm install --omit=dev --no-audit --no-fund
else
  npm install --omit=dev --no-audit --no-fund
fi

# ---------------------------------------------------------------- 3. 迁移
log "3/6 数据库迁移（幂等）"
node scripts/migrate.js

# ---------------------------------------------------------------- 4. 后台
log "4/6 构建商家后台"
if [ -d "${APP_DIR}/admin" ]; then
  cd "${APP_DIR}/admin"
  if [ -d node_modules ]; then
    npm install --no-audit --no-fund >/dev/null 2>&1 || warn "npm install 有告警，继续"
  else
    npm ci --no-audit --no-fund 2>/dev/null || npm install --no-audit --no-fund
  fi
  npm run build
else
  warn "没有 admin 目录，跳过"
fi

# ---------------------------------------------------------------- 5. 重启
log "5/6 重启后端"
cd "${APP_DIR}/server"
pm2 restart "${PM2_NAME}" --update-env >/dev/null
sleep 3
pm2 save >/dev/null 2>&1 || true
pm2 list | grep -E "name|${PM2_NAME}" || true

# ---------------------------------------------------------------- 6. 自检
log "6/6 自检"
ok=0
for i in 1 2 3 4 5; do
  if curl -fsS "http://127.0.0.1:${API_PORT}/api/v1/health" >/dev/null 2>&1; then ok=1; break; fi
  sleep 2
done
if [ "${ok}" = "1" ]; then
  echo "  ✓ 本机 API 正常"
else
  warn "本机 API 没响应，看看日志：pm2 logs ${PM2_NAME} --lines 80"
fi

# 关键新行为自检：堂食可以不带手机号（老代码会返回 400 phone is required）
# 这里只做「接口存在且不是 5xx」的粗检，避免创建真实订单。
CODE="$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://127.0.0.1:${API_PORT}/api/v1/orders" \
  -H 'Content-Type: application/json' -d '{}' || true)"
echo "  /orders 空请求返回 ${CODE}（401=鉴权正常，500=服务端异常）"

# 有的部署是「手工上传」，/srv/food 下没有 .git —— 这里要判断，
# 否则 banner 里那句 git log 会往日志里扔一行 fatal: not a git repository
if [ -d "${APP_DIR}/.git" ]; then
  HEAD_DESC="$(git -C "${APP_DIR}" log -1 --format='%h %s' 2>/dev/null || echo '(未知)')"
  ROLLBACK_CMD="cd ${APP_DIR} && git reset --hard ${PREV_COMMIT:-<上一个提交>} \\
    && cd server && npm install --omit=dev && node scripts/migrate.js \\
    && pm2 restart ${PM2_NAME}"
else
  HEAD_DESC="（手工上传，无 git 信息）"
  ROLLBACK_CMD="服务器上没有 git 仓库，回滚请用备份：
    tar -xzf /root/food-backup-<日期>.tar.gz -C /srv --strip-components=1 \\
    && pm2 restart ${PM2_NAME}"
fi

cat <<DONE

============================================================================
更新完成：${HEAD_DESC}
============================================================================
验证：
  curl -s https://api.lin11.top/api/v1/health
  浏览器打开 https://api.lin11.top/ 看后台

日志：
  pm2 logs ${PM2_NAME} --lines 100

回滚（如果新版本有问题）：
  ${ROLLBACK_CMD}
============================================================================
DONE
