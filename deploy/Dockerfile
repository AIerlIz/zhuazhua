# 爪爪宠物店管理系统 · 备选容器镜像（Node 24 LTS，运行时零第三方依赖）
# 构建上下文为部署包根目录（server/、public/ 所在目录）：
#   docker build -f deploy/Dockerfile -t zhuazhua-server:1.0.0 .
FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/app/data \
    PUBLIC_DIR=/app/public \
    TRUST_PROXY=1 \
    TZ=Asia/Shanghai

WORKDIR /app

COPY server/package.json ./server/package.json
COPY server/src ./server/src
COPY public ./public
COPY deploy/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
    && mkdir -p /app/data \
    && chown -R node:node /app

EXPOSE 3000
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# 以 root 进入入口脚本 → 修正数据目录属主 → 降权为 node 运行
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server/src/index.js"]
