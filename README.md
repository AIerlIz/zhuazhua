# 爪爪宠物店管理系统

宠物店（洗护美容 + 宠物寄养 + 用品零售）一站式管理系统：门店后台 Web、客户 PWA、店员安卓 App、Node.js 服务端（SQLite，运行时零第三方依赖）。

- 需求基线：[docs/需求确认单.md](docs/需求确认单.md)（v2.0）
- 技术方案：[docs/技术方案.md](docs/技术方案.md)
- 部署上线：[docs/部署文档.md](docs/部署文档.md)
- 操作说明：[docs/使用手册.md](docs/使用手册.md)
- 验收记录（测试、评审问题与修复、未覆盖项）：[docs/验收记录.md](docs/验收记录.md)
- 安卓 App 构建与真机验证清单：[android/README.md](android/README.md)

## 交付物（`release/`）

| 文件 | 说明 |
| --- | --- |
| `zhuazhua-server-1.2.0.tar.gz` | 服务端部署包（`server/`、`public/admin`、`public/app`、`deploy/`、`docs/`），含 v2.1 需求 1–17 |
| `zhuazhua-staff-1.2.0.apk` | 店员安卓 App 全角色版（已签名；历史版本 1.0.0 / 1.1.0 保留） |
| `SHA256SUMS.txt` | 校验值（各版本交付文件） |

v2.1 新增概要：护理视频、服务规格按猫狗/体重匹配、员工 App 全角色化与扫码入库/盘点/报损/查价、默认美容师、会员卡升级规则、寄养重叠唯一、管理后台 PWA 安装、Web 懒加载与骨架屏、触屏收银适配、洗护记录、客户预约页会员价、合并客户档案、**上门取送**、**上门寄养**、**客户商品下单（送货上门 / 到店自取）**、**gzip / ETag / 静态资源长缓存**。详见 `docs/需求变更确认单-v2.1.md` 与 `docs/技术方案.md` 第 11 节。

## 仓库结构

```
server/         Node.js 服务端（node:http + node:sqlite + node:crypto + node:test，零第三方依赖）
  src/
    index.js    入口：读取环境变量、启动 HTTP 与定时任务
    app.js      上下文（数据目录、数据库、时钟）
    routes/     HTTP 路由与权限（staff / customer / public）
    services/   业务逻辑（收银、预约、寄养、会员卡、积分、兑换、库存、报表、备份…）
    lib/        工具（http 封装、auth、图片、S3/R2、时间、节假日、CSV…）
    db/         SQLite 连接、schema.sql、演示数据 seed.js
  test/         单元/接口测试（node:test）
web/            门店后台（Vue 3 + Vite + TypeScript + ECharts）→ 构建到 public/admin
customer-pwa/   客户 PWA（Vue 3 + Vite + TypeScript + vite-plugin-pwa）→ 构建到 public/app
android/        店员安卓 App（Kotlin + Jetpack Compose + Material 3 + OkHttp + Coil）
deploy/         部署资产：install.sh、systemd unit、.env 示例、Nginx/Caddy 示例、Docker Compose、备份/恢复脚本
scripts/        build-release.mjs（测试 + 构建前端 + 打部署包 + 校验值）
docs/           文档
release/        交付物
data/           生产数据目录（运行时生成：zhuazhua.db、photos/、backups/）
data-dev/       开发/验收用演示数据库（由 seed.js 生成）
public/         静态资源构建输出（public/admin、public/app）
```

## 本地开发

前置：Node.js ≥ 22.5（推荐 24 LTS / 26）。运行时零依赖；前端与安卓各自需要其构建工具链。

```powershell
# 1) 服务端测试
cd server; node --test --test-force-exit test/

# 2) 生成演示数据（写入 data-dev/，仅开发用）
$env:DATA_DIR = 'D:\project\zhuazhua\data-dev'
node src/db/seed.js

# 3) 启动开发服务（默认 http://127.0.0.1:3000；数据目录 data-dev；静态目录 public）
$env:DATA_DIR = 'D:\project\zhuazhua\data-dev'
$env:PUBLIC_DIR = 'D:\project\zhuazhua\public'
$env:INIT_TOKEN = 'demo-init-token'
node src/index.js
```

演示账号（seed 生成）：店长 `boss / boss123456`、前台 `front / front123456`、美容师 `groom1`、`groom2`（`groom123456`）；客户 PWA `13800001111 / demo1234`。管理后台 `http://localhost:3000/admin/`，客户 PWA `http://localhost:3000/app/`。

前端开发（可选，需要各自 `npm install`；构建产物分别输出到 `../public/admin` 与 `../public/app`）：

```powershell
cd web;           npm run dev     # 或 npm run build
cd customer-pwa;  npm run dev     # 或 npm run build
```

安卓 App 构建见 [android/README.md](android/README.md)（JDK 17+、Android SDK 35、Gradle 8.9；产物复制为 `release/zhuazhua-staff-<version>.apk`，当前 1.2.0）。

## 打包发布

```powershell
node scripts/build-release.mjs                  # 测试 + 构建 web/PWA + 打部署包 + SHA256SUMS
node scripts/build-release.mjs --skip-tests     # 可选：跳过测试（--skip-web / --skip-pwa 复用已有构建）
```

把生成的 `release/zhuazhua-server-<版本>.tar.gz` 与 `release/zhuazhua-staff-<版本>.apk` 传到服务器/手机，按 [docs/部署文档.md](docs/部署文档.md) 执行即可。

## 技术要点

- **服务端**：Node.js 内置 HTTP/SQLite（WAL）、金额以「分」为整数、折扣以万分比（bp）存储、业务日期固定按 Asia/Shanghai 墙钟字符串处理；所有写操作在事务中完成；定时任务（每分钟）：会员卡订单 24h 过期、兑换过期、预约提醒、每日到期提醒 / ICS 同步 / 凌晨自动备份（VACUUM INTO，保留 30 份，可自动上传 Cloudflare R2）。
- **安全**：老板/前台/美容师角色权限 + 美容师仅本人数据；客户只能访问自己的宠物/预约/寄养/会员卡/兑换/订单；护理照片鉴权读取；登录限流、密码哈希、审计日志；初始化向导需 `INIT_TOKEN`。
- **PWA**：manifest + Workbox Service Worker，离线缓存静态壳，`start_url = /app/`，可添加到主屏幕。
- **安卓 App**：`Authorization: Bearer` 令牌（30 天），DataStore 持久化登录；网络安全性配置默认仅 HTTPS（仅 `10.0.2.2/localhost/127.0.0.1` 允许明文，供本机联调）；护理照片经带鉴权头的 Coil 加载器拉取。
