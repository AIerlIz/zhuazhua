# 爪爪宠物店管理系统 · 服务端部署包

版本见 `VERSION` 文件。本包包含：

| 路径 | 说明 |
| --- | --- |
| `server/` | Node.js 服务端源码（`src/index.js` 为入口，运行时零第三方依赖，无需 `npm install`） |
| `public/admin/` | 门店后台（Web 管理端，桌面 + 手机浏览器自适应） |
| `public/app/` | 客户 PWA（手机浏览器访问，可「添加到主屏幕」） |
| `deploy/` | 安装/升级脚本、systemd 服务模板、环境变量示例、Nginx/Caddy 反代示例、Docker Compose 备选、全量备份/恢复脚本 |
| `docs/` | 部署文档、使用手册 |
| `README.md` | 本文件 |

## 一分钟上线（Debian 12 / systemd，需要 root）

```bash
# 1. 解压到任意临时目录
tar -xzf zhuazhua-server-*.tar.gz && cd zhuazhua-server-*/

# 2. 确认已安装 Node.js（≥ 22.5，推荐 24 LTS / 26）
#    未安装时（NodeSource）：
#    curl -fsSL https://deb.nodesource.com/setup_24.x | bash - && apt-get install -y nodejs

# 3. 一键安装（首次安装与后续升级用同一条命令）
bash deploy/install.sh
```

脚本会：创建系统用户 `zhuazhua` → 生成 `/opt/zhuazhua/.env`（含随机 `INIT_TOKEN`）→ 复制程序到 `/opt/zhuazhua` → 安装并启动 `zhuazhua.service` → 健康检查 → 打印初始化口令与访问地址。

然后：

1. 用店主自己的反向代理把 `https://你的域名` 转发到本机 `127.0.0.1:3000`（必须透传 `Host`、`X-Forwarded-*`，请求体上限 ≥ 50m；示例见 `deploy/nginx.conf.example`、`deploy/Caddyfile.example`）。
2. 浏览器打开 `https://你的域名/admin/`，按向导输入 `INIT_TOKEN` 完成首次初始化（店名、老板账号）。
3. 客户用手机打开 `https://你的域名/app/`；店员在安卓 App 的「服务器地址」填 `https://你的域名`。

详见 `docs/部署文档.md`（含 Docker Compose 备选、升级、备份恢复、故障排查）与 `docs/使用手册.md`。
