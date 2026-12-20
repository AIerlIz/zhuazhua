#!/usr/bin/env bash
# ============================================================
# 爪爪宠物店管理系统 · 全量数据备份（数据库 + 护理/寄养照片）
#
# 作用：后台每日自动备份只覆盖数据库（data/backups/*.db）；
#       本脚本把「当前一致快照 + photos/」打成一个 tar.gz，便于异地留存或整机迁移。
# 用法：
#   bash backup-data.sh [数据目录] [输出目录]
#   默认数据目录 /opt/zhuazhua/data，默认输出目录 <数据目录>/../full-backups
# 建议：root 或与数据目录同属主（zhuazhua）的用户执行；可在 crontab 中定期运行。
# ============================================================
set -euo pipefail

DATA_DIR="${1:-/opt/zhuazhua/data}"
OUT_DIR="${2:-${DATA_DIR}/../full-backups}"

fail() { printf '\033[1;31m[错误]\033[0m %s\n' "$*" >&2; exit 1; }
log()  { printf '\033[1;36m[备份]\033[0m %s\n' "$*"; }

[ -f "${DATA_DIR}/zhuazhua.db" ] || fail "未找到数据库文件 ${DATA_DIR}/zhuazhua.db"

NODE_BIN="$(command -v node 2>/dev/null || true)"
if [ -z "${NODE_BIN}" ] && [ -x /usr/local/bin/node ]; then NODE_BIN=/usr/local/bin/node; fi
[ -n "${NODE_BIN}" ] || fail "未找到 node，请确认 Node.js 已安装并在 PATH 中。"
NODE_FLAGS=""
if ! "${NODE_BIN}" -e "require('node:sqlite')" >/dev/null 2>&1; then
  if "${NODE_BIN}" --experimental-sqlite -e "require('node:sqlite')" >/dev/null 2>&1; then
    NODE_FLAGS="--experimental-sqlite"
  else
    fail "当前 Node 不支持 node:sqlite，请升级到 Node 24 LTS。"
  fi
fi

command -v tar >/dev/null 2>&1 || fail "未找到 tar 命令。"

mkdir -p "${OUT_DIR}"
TMP_DIR="$(mktemp -d)"
STAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE="${OUT_DIR}/zhuazhua-full-${STAMP}.tar.gz"
ARCHIVE_PART="${ARCHIVE}.part"
# 先写临时文件再原子改名，失败时清理，避免留下半截的 .tar.gz 被误当作有效备份
cleanup() { rm -rf "${TMP_DIR}"; rm -f "${ARCHIVE_PART}"; }
trap cleanup EXIT

OWNER="$(stat -c '%U:%G' "${DATA_DIR}/zhuazhua.db" 2>/dev/null || true)"

log "生成数据库一致性快照 …"
"${NODE_BIN}" ${NODE_FLAGS} --input-type=module -e '
  import { DatabaseSync } from "node:sqlite";
  const [src, dst] = process.argv.slice(-2);
  const db = new DatabaseSync(src);
  db.exec("VACUUM INTO \x27" + dst.replace(/\x27/g, "\x27\x27") + "\x27");
  db.close();
' "${DATA_DIR}/zhuazhua.db" "${TMP_DIR}/zhuazhua.db"

# 以其他用户（如 root）打开数据库时可能新建 -wal/-shm，把属主改回原样
if [ -n "${OWNER}" ]; then
  chown "${OWNER}" "${DATA_DIR}/zhuazhua.db"* 2>/dev/null || true
fi

INCLUDES="仅数据库"
if [ -d "${DATA_DIR}/photos" ]; then
  tar -czf "${ARCHIVE_PART}" -C "${TMP_DIR}" zhuazhua.db -C "${DATA_DIR}" photos
  INCLUDES="数据库 + 照片"
else
  tar -czf "${ARCHIVE_PART}" -C "${TMP_DIR}" zhuazhua.db
fi
mv -f "${ARCHIVE_PART}" "${ARCHIVE}"

SIZE="$(du -h "${ARCHIVE}" | cut -f1)"
log "完成：${ARCHIVE}（${SIZE}，包含${INCLUDES}）"
echo "${ARCHIVE}"
