#!/usr/bin/env bash
# ============================================================
# 爪爪宠物店管理系统 · 从全量备份包恢复（数据库 + 照片）
#
# 备份包由 backup-data.sh 生成（zhuazhua-full-*.tar.gz，内含 zhuazhua.db 与 photos/）。
# 恢复前会自动：① 对当前数据再做一份全量备份 ② 停止 systemd 服务 ③ 替换数据库与照片 ④ 启动服务。
#
# 用法（root）：
#   bash restore-data.sh <备份包.tar.gz> [数据目录] [-y|--yes]
# 示例：
#   bash restore-data.sh /opt/zhuazhua/full-backups/zhuazhua-full-20261218-030000.tar.gz
# ============================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

YES=0
ARGS=()
for a in "$@"; do
  case "$a" in
    -y|--yes) YES=1 ;;
    *) ARGS+=("$a") ;;
  esac
done
ARCHIVE="${ARGS[0]:-}"
DATA_DIR="${ARGS[1]:-/opt/zhuazhua/data}"
SERVICE_NAME="${SERVICE_NAME:-zhuazhua}"

fail() { printf '\033[1;31m[错误]\033[0m %s\n' "$*" >&2; exit 1; }
log()  { printf '\033[1;36m[恢复]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[注意]\033[0m %s\n' "$*"; }

[ -n "${ARCHIVE}" ] || fail "用法：bash restore-data.sh <备份包.tar.gz> [数据目录] [-y|--yes]"
[ "$(id -u)" -eq 0 ] || fail "请使用 root 运行。"
[ -f "${ARCHIVE}" ] || fail "备份包不存在：${ARCHIVE}"
command -v tar >/dev/null 2>&1 || fail "未找到 tar 命令。"

TMP_DIR="$(mktemp -d)"
cleanup() { rm -rf "${TMP_DIR}"; }
trap cleanup EXIT

log "解压并校验备份包 …"
tar -xzf "${ARCHIVE}" -C "${TMP_DIR}"
[ -f "${TMP_DIR}/zhuazhua.db" ] || fail "备份包里没有 zhuazhua.db，不是有效的全量备份包。"
if [ "$(head -c 16 "${TMP_DIR}/zhuazhua.db" | tr -d '\0')" != "SQLite format 3" ]; then
  fail "备份包中的 zhuazhua.db 不是有效的 SQLite 数据库文件。"
fi

mkdir -p "${DATA_DIR}"
OWNER="$(stat -c '%U:%G' "${DATA_DIR}/zhuazhua.db" 2>/dev/null || true)"
if [ -z "${OWNER}" ] && id -u zhuazhua >/dev/null 2>&1; then OWNER="zhuazhua:zhuazhua"; fi

if [ "${YES}" -ne 1 ]; then
  echo "即将用备份覆盖 ${DATA_DIR} 下的数据库与照片："
  echo "  备份包：${ARCHIVE}"
  echo "  （恢复前会自动保存一份当前数据的全量备份到 $(cd "${DATA_DIR}" && pwd)/../pre-restore-backups/）"
  read -r -p "确认继续？[y/N] " ans
  case "${ans}" in y|Y|yes|YES) ;; *) echo "已取消。"; exit 0 ;; esac
fi

# ① 当前数据全量备份（在线快照，服务仍在运行也可执行）
if [ -f "${DATA_DIR}/zhuazhua.db" ]; then
  log "先备份当前数据 …"
  bash "${SCRIPT_DIR}/backup-data.sh" "${DATA_DIR}" "${DATA_DIR}/../pre-restore-backups" >/dev/null || warn "当前数据备份失败，继续恢复。"
fi

# ② 停止服务（无条件尝试停止并等待退出：服务处于 activating / auto-restart 时也需先停稳再替换数据库）
if command -v systemctl >/dev/null 2>&1 && systemctl cat "${SERVICE_NAME}" >/dev/null 2>&1; then
  log "停止服务 ${SERVICE_NAME} …"
  systemctl stop "${SERVICE_NAME}" 2>/dev/null || true
  for _ in $(seq 1 20); do
    if ! systemctl is-active --quiet "${SERVICE_NAME}" 2>/dev/null; then break; fi
    sleep 0.5
  done
  if systemctl is-active --quiet "${SERVICE_NAME}" 2>/dev/null; then
    fail "服务 ${SERVICE_NAME} 未能停止，请先手动执行 systemctl stop ${SERVICE_NAME} 后再恢复。"
  fi
fi

# ③ 替换数据库（清理 -wal/-shm）与照片目录
rm -f "${DATA_DIR}/zhuazhua.db" "${DATA_DIR}/zhuazhua.db-wal" "${DATA_DIR}/zhuazhua.db-shm"
cp "${TMP_DIR}/zhuazhua.db" "${DATA_DIR}/zhuazhua.db"
if [ -d "${TMP_DIR}/photos" ]; then
  rm -rf "${DATA_DIR}/photos"
  cp -a "${TMP_DIR}/photos" "${DATA_DIR}/photos"
else
  warn "备份包不含 photos/ 目录，照片保持原样。"
fi
if [ -n "${OWNER}" ]; then
  chown -R "${OWNER}" "${DATA_DIR}/zhuazhua.db" "${DATA_DIR}/photos" 2>/dev/null || true
fi

# ④ 启动服务
if command -v systemctl >/dev/null 2>&1; then
  log "启动服务 ${SERVICE_NAME} …"
  systemctl start "${SERVICE_NAME}"
  sleep 1
  if systemctl is-active --quiet "${SERVICE_NAME}"; then
    log "恢复完成，服务已运行。请打开后台核对数据。"
  else
    warn "服务未处于运行状态，请查看：journalctl -u ${SERVICE_NAME} -n 50 --no-pager"
  fi
else
  log "恢复完成（未检测到 systemd，请手动重启服务）。"
fi
