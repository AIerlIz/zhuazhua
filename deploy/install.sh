#!/usr/bin/env bash
# ============================================================
# 爪爪宠物店管理系统 · 一键安装 / 升级脚本（Debian 12 + systemd 直装）
#
# 用法（以 root 在解压后的部署包根目录执行）：
#   bash deploy/install.sh
# 首次安装与升级用同一命令：
#   - 首次：创建系统用户、写入 /opt/zhuazhua/.env（自动生成 INIT_TOKEN）、安装并启动 systemd 服务
#   - 升级：保留现有 .env 与 data/（先自动做一次数据库快照到 data/backups/pre-upgrade-*.db），替换程序文件后重启
#
# 可用环境变量覆盖默认值：
#   APP_DIR=/opt/zhuazhua  APP_USER=zhuazhua  SERVICE_NAME=zhuazhua
# ============================================================
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/zhuazhua}"
APP_USER="${APP_USER:-zhuazhua}"
SERVICE_NAME="${SERVICE_NAME:-zhuazhua}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PKG_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

log()  { printf '\033[1;36m[安装]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[注意]\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m[错误]\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || fail "请使用 root 运行：sudo bash deploy/install.sh"
command -v systemctl >/dev/null 2>&1 || fail "未找到 systemctl，本脚本适用于 systemd 系统（Debian 12 等）。容器内请改用 deploy/docker-compose.yml。"

[ -f "${PKG_ROOT}/server/src/index.js" ] || fail "未找到 ${PKG_ROOT}/server/src/index.js，请在解压后的部署包里执行本脚本。"
[ -f "${PKG_ROOT}/public/admin/index.html" ] || fail "未找到后台前端构建产物 public/admin，部署包不完整。"
[ -f "${PKG_ROOT}/public/app/index.html" ] || fail "未找到客户 PWA 构建产物 public/app，部署包不完整。"

# ---- 1. 检查 Node.js ----
NODE_BIN="$(command -v node 2>/dev/null || true)"
if [ -z "${NODE_BIN}" ] && [ -x /usr/local/bin/node ]; then NODE_BIN=/usr/local/bin/node; fi
if [ -z "${NODE_BIN}" ]; then
  fail "未找到 node。请先安装 Node.js 24 LTS（例如 curl -fsSL https://deb.nodesource.com/setup_24.x | bash - && apt-get install -y nodejs），再重新运行本脚本。"
fi
NODE_BIN="$(readlink -f "${NODE_BIN}" 2>/dev/null || echo "${NODE_BIN}")"
NODE_VER="$("${NODE_BIN}" -p 'process.versions.node')"

case "${NODE_BIN}" in
  /root/*|/home/*)
    fail "检测到的 node 位于 ${NODE_BIN}（受 systemd 沙箱限制不可用）。请安装系统级 Node（NodeSource / 官方 apt 源 / 解压到 /usr/local）后重试。"
    ;;
esac

"${NODE_BIN}" -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit((a>22||(a===22&&b>=5))?0:1)' \
  || fail "Node 版本过低（当前 v${NODE_VER}），需要 Node.js ≥ 22.5，推荐 24 LTS 或 26。"

NODE_FLAGS=""
if "${NODE_BIN}" -e "require('node:sqlite')" >/dev/null 2>&1; then
  NODE_FLAGS=""
elif "${NODE_BIN}" --experimental-sqlite -e "require('node:sqlite')" >/dev/null 2>&1; then
  NODE_FLAGS="--experimental-sqlite"
  warn "当前 Node v${NODE_VER} 需要 --experimental-sqlite 才能使用内置 SQLite，已自动加入服务启动参数。建议升级到 Node 24 LTS。"
else
  fail "当前 Node v${NODE_VER} 不支持内置 node:sqlite，请升级到 Node 24 LTS。"
fi
log "Node.js v${NODE_VER}（${NODE_BIN}）${NODE_FLAGS:+，参数 ${NODE_FLAGS}}"

# ---- 2. 系统用户 ----
if ! getent group "${APP_USER}" >/dev/null 2>&1; then
  groupadd --system "${APP_USER}"
fi
if ! id -u "${APP_USER}" >/dev/null 2>&1; then
  useradd --system --gid "${APP_USER}" --home-dir "${APP_DIR}" --no-create-home --shell /usr/sbin/nologin "${APP_USER}"
  log "已创建系统用户 ${APP_USER}"
fi

# ---- 3. 首次安装 / 升级判定 ----
FIRST_INSTALL=1
if [ -f "${APP_DIR}/.env" ]; then FIRST_INSTALL=0; fi

# 先读取现有 .env 中的 DATA_DIR / PORT（兼容自定义过数据目录的部署），后续备份、目录与 systemd 沙箱都以此为准
if [ "${FIRST_INSTALL}" -eq 0 ]; then
  ENV_DATA_DIR="$(grep -E '^DATA_DIR=' "${APP_DIR}/.env" | tail -n1 | cut -d= -f2- || true)"
  ENV_PORT="$(grep -E '^PORT=' "${APP_DIR}/.env" | tail -n1 | cut -d= -f2- || true)"
fi
ENV_DATA_DIR="${ENV_DATA_DIR:-${APP_DIR}/data}"
ENV_PORT="${ENV_PORT:-3000}"

if systemctl is-active --quiet "${SERVICE_NAME}" 2>/dev/null; then
  log "停止现有服务 ${SERVICE_NAME} …"
  systemctl stop "${SERVICE_NAME}"
fi

mkdir -p "${APP_DIR}" "${ENV_DATA_DIR}/photos" "${ENV_DATA_DIR}/backups"

# ---- 4. 升级前保护性备份（VACUUM INTO 一致性快照，并登记到备份日志以便后台直接恢复） ----
if [ -f "${ENV_DATA_DIR}/zhuazhua.db" ]; then
  STAMP="$(date +%Y%m%d-%H%M%S)"
  SNAP_NAME="pre-upgrade-${STAMP}.db"
  SNAP="${ENV_DATA_DIR}/backups/${SNAP_NAME}"
  log "升级前备份数据库 → ${SNAP}"
  if "${NODE_BIN}" ${NODE_FLAGS} --input-type=module -e '
    import fs from "node:fs";
    import { DatabaseSync } from "node:sqlite";
    const [src, dst, fileName] = process.argv.slice(-3);
    const db = new DatabaseSync(src);
    db.exec("VACUUM INTO \x27" + dst.replace(/\x27/g, "\x27\x27") + "\x27");
    // 把快照登记到当前数据库的备份日志（后台“数据与备份”中可见，可直接选择恢复）
    try {
      const now = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Shanghai" });
      db.prepare("INSERT INTO backup_logs(file_name, size_bytes, kind, created_at) VALUES (?,?,?,?)").run(fileName, fs.statSync(dst).size, "pre-upgrade", now);
    } catch (e) {
      console.error("登记备份日志失败（不影响快照文件）：" + e.message);
    }
    db.close();
  ' "${ENV_DATA_DIR}/zhuazhua.db" "${SNAP}" "${SNAP_NAME}"; then
    # 以 root 打开数据库可能新建 -wal/-shm，统一下放属主，避免服务启动后无写权限
    chown -R "${APP_USER}:${APP_USER}" "${ENV_DATA_DIR}"
  else
    warn "升级前备份失败（数据库可能尚未初始化或已损坏）；继续安装，原文件不会被改动。"
  fi
fi

# ---- 5. 写入 / 保留 .env ----
GENERATED_TOKEN=""
if [ -f "${APP_DIR}/.env" ]; then
  log "保留现有 ${APP_DIR}/.env"
else
  GENERATED_TOKEN="$("${NODE_BIN}" -e "console.log(require('node:crypto').randomBytes(16).toString('hex'))")"
  sed -e "s|^DATA_DIR=.*|DATA_DIR=${APP_DIR}/data|" \
      -e "s|^PUBLIC_DIR=.*|PUBLIC_DIR=${APP_DIR}/public|" \
      -e "s|^INIT_TOKEN=.*|INIT_TOKEN=${GENERATED_TOKEN}|" \
      "${PKG_ROOT}/deploy/zhuazhua.env.example" > "${APP_DIR}/.env.new"
  mv "${APP_DIR}/.env.new" "${APP_DIR}/.env"
  log "已生成 ${APP_DIR}/.env（含随机 INIT_TOKEN）"
fi
chmod 600 "${APP_DIR}/.env"

mkdir -p "${ENV_DATA_DIR}/photos" "${ENV_DATA_DIR}/backups"

# ---- 6. 复制程序文件（不动 data/ 与 .env） ----
log "复制程序文件到 ${APP_DIR} …"
rm -rf "${APP_DIR}/server" "${APP_DIR}/public" "${APP_DIR}/deploy" "${APP_DIR}/docs"
cp -a "${PKG_ROOT}/server" "${APP_DIR}/server"
cp -a "${PKG_ROOT}/public" "${APP_DIR}/public"
[ -d "${PKG_ROOT}/deploy" ] && cp -a "${PKG_ROOT}/deploy" "${APP_DIR}/deploy"
[ -d "${PKG_ROOT}/docs" ] && cp -a "${PKG_ROOT}/docs" "${APP_DIR}/docs"
[ -f "${PKG_ROOT}/VERSION" ] && cp -a "${PKG_ROOT}/VERSION" "${APP_DIR}/VERSION"
[ -f "${PKG_ROOT}/README.md" ] && cp -a "${PKG_ROOT}/README.md" "${APP_DIR}/README.md"
# 清理可能残留的旧依赖目录（服务运行时零第三方依赖）
rm -rf "${APP_DIR}/server/node_modules"

# ---- 7. 安装 systemd 服务 ----
UNIT_PATH="/etc/systemd/system/${SERVICE_NAME}.service"
sed -e "s|__NODE_BIN__|${NODE_BIN}|g" \
    -e "s|__NODE_FLAGS__|${NODE_FLAGS}|g" \
    -e "s|/opt/zhuazhua|${APP_DIR}|g" \
    -e "s|^User=.*|User=${APP_USER}|" \
    -e "s|^Group=.*|Group=${APP_USER}|" \
    "${PKG_ROOT}/deploy/zhuazhua.service" > "${UNIT_PATH}"
# 允许服务写入实际数据目录（DATA_DIR 可能被自定义到 APP_DIR 之外）
sed -i "s|^ReadWritePaths=.*|ReadWritePaths=${ENV_DATA_DIR}|" "${UNIT_PATH}"
log "已写入 ${UNIT_PATH}"

chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}" "${ENV_DATA_DIR}"
# 统一权限：目录 755、文件 644、脚本 755、.env 600（安装包来自不同平台时权限位可能不一致）
find "${APP_DIR}/server" "${APP_DIR}/public" "${APP_DIR}/deploy" "${APP_DIR}/docs" -type d -exec chmod 755 {} + 2>/dev/null || true
find "${APP_DIR}/server" "${APP_DIR}/public" "${APP_DIR}/deploy" "${APP_DIR}/docs" -type f -exec chmod 644 {} + 2>/dev/null || true
chmod 755 "${APP_DIR}/deploy/"*.sh 2>/dev/null || true
chmod 644 "${APP_DIR}/README.md" "${APP_DIR}/VERSION" 2>/dev/null || true
chmod 600 "${APP_DIR}/.env"

# ---- 8. 启动并做健康检查 ----
systemctl daemon-reload
systemctl enable "${SERVICE_NAME}" >/dev/null 2>&1 || true
systemctl restart "${SERVICE_NAME}"

log "等待服务就绪（127.0.0.1:${ENV_PORT}/healthz）…"
READY=0
for _ in $(seq 1 30); do
  if "${NODE_BIN}" -e 'fetch("http://127.0.0.1:"+process.argv[1]+"/healthz").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' "${ENV_PORT}" >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 0.5
done

if [ "${READY}" -ne 1 ]; then
  warn "服务未在 15 秒内就绪，最近日志如下："
  journalctl -u "${SERVICE_NAME}" -n 40 --no-pager || true
  fail "启动失败。请根据上面的日志排查（常见原因：端口被占用、.env 配置有误、数据目录无写权限）。"
fi

# ---- 9. 输出摘要 ----
VERSION_TEXT=""
[ -f "${APP_DIR}/VERSION" ] && VERSION_TEXT=" $(cat "${APP_DIR}/VERSION")"
echo
echo "============================================================"
if [ "${FIRST_INSTALL}" -eq 1 ]; then
  echo " 爪爪宠物店管理系统${VERSION_TEXT} 安装完成"
else
  echo " 爪爪宠物店管理系统${VERSION_TEXT} 升级完成（.env 与 data/ 已保留）"
fi
echo "------------------------------------------------------------"
echo " 管理后台：   https://<你的域名>/admin/   （本机 http://127.0.0.1:${ENV_PORT}/admin/）"
echo " 客户 PWA：   https://<你的域名>/app/     （手机浏览器打开，可添加到主屏幕）"
echo " 员工 App：   服务器地址填 https://<你的域名>"
echo " 数据目录：   ${ENV_DATA_DIR}"
echo " 环境变量：   ${APP_DIR}/.env"
echo " 查看日志：   journalctl -u ${SERVICE_NAME} -f"
echo " 重启服务：   systemctl restart ${SERVICE_NAME}"
echo " 备份/恢复：   bash ${APP_DIR}/deploy/backup-data.sh [数据目录] [输出目录]"
echo "              bash ${APP_DIR}/deploy/restore-data.sh <备份包.tar.gz>"
echo "------------------------------------------------------------"
if [ "${FIRST_INSTALL}" -eq 1 ]; then
  echo " 首次初始化口令 INIT_TOKEN：${GENERATED_TOKEN}"
  echo " 打开后台进入设置向导时需要输入它；初始化完成后可在 .env 中删除该行。"
  echo " 反向代理请转发到本机 http://127.0.0.1:${ENV_PORT}（透传 Host / X-Forwarded-*，"
  echo " 请求体上限 ≥ 50m）；Nginx / Caddy 示例见 ${APP_DIR}/deploy/。"
else
  if [ -n "${GENERATED_TOKEN}" ]; then :; fi
  echo " 如尚未完成首次初始化，INIT_TOKEN 见 ${APP_DIR}/.env。"
fi
echo "============================================================"
