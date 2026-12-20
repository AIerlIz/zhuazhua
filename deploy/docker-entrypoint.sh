#!/bin/sh
# 容器入口：以 root 启动时先修正数据目录属主，再降权为 node 用户运行服务。
# 背景：宿主机 bind mount 的数据目录默认属于 root，而容器进程以 uid 1000(node) 运行会无写权限，
#       导致无法创建 SQLite 数据库而反复重启。
set -e

if [ "$(id -u)" = "0" ]; then
  DATA_DIR="${DATA_DIR:-/app/data}"
  mkdir -p "${DATA_DIR}"
  chown -R node:node "${DATA_DIR}" 2>/dev/null || true
  if command -v setpriv >/dev/null 2>&1; then
    exec setpriv --reuid=node --regid=node --init-groups "$@"
  fi
  # 兜底：极简镜像缺少 setpriv 时用 su 降权
  exec su -s /bin/sh node -c 'exec "$0" "$@"' "$@"
fi

exec "$@"
