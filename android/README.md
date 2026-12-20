# 爪爪宠物 · 员工端（Android / 全角色版）

给店内**老板、前台、美容师**三种角色共用的原生安卓 App（v2.1 需求变更批次 4）。登录后按角色显示可用功能：老板/前台可使用工作台、预约管理、收银开单、寄养照护、上门任务、线上商品订单、会员卡、积分兑换核销、客户与宠物档案、商品与库存扫码；美容师可使用工作台、我的预约、寄养照护与上门任务（仅看到分配给自己的任务）。

- 包名：`com.zhuazhua.staff`
- 版本：`1.2.0`（versionCode 3）
- 最低系统：Android 7.0（API 24）；targetSdk / compileSdk 35
- 安装包：[`release/zhuazhua-staff-1.2.0.apk`](../release/zhuazhua-staff-1.2.0.apk)（已用发布密钥签名，可直接传到手机覆盖升级 1.1.0 / 1.0.0；历史版本 `release/zhuazhua-staff-1.1.0.apk`、`release/zhuazhua-staff-1.0.0.apk` 保留）

## v1.2.0 新增功能（需求 14 上门取送 / 需求 15 上门寄养 / 需求 16 线上商品订单）

- **上门任务**（所有角色可见；美容师仅看到分配给自己的任务）：工作台新增「上门任务」磁贴（带待完成数角标）。页面按「待完成 / 已完成 / 全部」筛选，卡片展示类型标签（上门接宠 / 上门送宠 / 商品配送）、来源（预约 / 寄养 / 商品订单）、来源说明（预约服务时间、寄养日期、商品明细）、客户与电话（点击可拉起拨号）、宠物、时间、地址、费用、负责员工与单号；待完成任务可点「完成」（完成后刷新列表，服务端自动通知客户）；老板/前台可点「指派」弹窗选择在职员工（`/api/errand-staff`）或「取消指派」。
- **线上商品订单**（老板/前台可操作；美容师不显示入口）：工作台新增「线上商品订单」磁贴（带待付款数角标）。列表支持「待付款 / 已付款 / 全部」筛选与分页「加载更多」，卡片展示接口返回的订单号、状态、客户/电话/宠物、收货方式、地址/时间、商品摘要、金额、配送状态与配送员；详情页展示商品明细（规格、单价、数量、单位、会员优惠、行实付）、会员优惠、配送费、地址/时间与备注；待付款订单可「收款」（弹窗单选收款方式，金额固定为当前应付 `current_quote.total_cents`；`stock_ok=false` 时禁用并显示 error 提示）或「取消」（可填原因）；已付款送货单显示送货状态并可「指派/改派配送员」（可选员工来自 `/api/errand-staff`，可取消指派）。
- 工作台待办提醒新增「待完成的上门任务」「待收款的线上商品订单」；登录页与「我的」版本号显示 v1.2.0。

## 功能

底部 Tab 按角色变化：

| 角色 | 底部 Tab |
| --- | --- |
| 老板 / 前台 | 工作台 · 预约 · 收银 · 寄养 · 我的（5 个） |
| 美容师 | 工作台 · 预约 · 寄养 · 我的（4 个） |

| 页面 | 内容 |
| --- | --- |
| **工作台** | 问候语 + 角色/日期/门店；今日预约/今日待办/在住寄养/待收款 4 项指标（美容师不显示指标）；功能磁贴按角色显示（美容师：我的预约、寄养照护、上门任务；老板/前台：预约管理、收银台、寄养照护、上门任务、线上商品订单、会员卡、积分兑换核销、客户与宠物、商品与库存），带待办数角标；「待办提醒」卡汇总今日预约待处理、待确认寄养、待完成的上门任务、待收款的线上商品订单、待收款会员卡订单（含线上 PWA 订单）、待核销兑换、库存预警。报表/提成/员工/设置/备份/退单补打小票等管理功能仍在电脑端。 |
| **预约** | 老板/前台看全店预约（按日期，含「＋新建」）；美容师看分配给自己名下的预约。**新建预约**：搜索客户 → 选宠物（显示种类/体重）→ 美容师自动带出该宠物默认美容师（可改选或「不指定」）→ 按种类+体重匹配的服务规格置顶并默认选中，未填体重时不自动选并提示。详情：指派美容师、确认、到店签到、直接开始服务、开始服务、完成服务、改期（日期/时间/美容师）、取消（原因）、标记爽约、拨打客户电话。**洗护记录**：毛况/皮肤、造型/剪毛、下次建议/客户反馈、备注、对客户可见开关；照片最多 6 张（自动压缩）、视频不限数量（上传前压缩至约 720p，失败退回原视频 ≤150MB），已有照片/视频可删除，视频带鉴权头播放（Range 分段）。 |
| **收银台**（老板/前台） | 搜索并选择客户 → 点选服务宠物（默认美容师、规格匹配）→ 服务/商品切换添加（支持条码扫描加入商品）；整单试算（会员价/积分）、手动优惠/抹零、订单备注；单一或组合收款方式（金额配平校验）；收款并开单（成功弹窗提示到电脑端补打小票，可「开始下一单」并回到顶部）；挂单 / 取单 / 删除挂单；老板另有「订单/退单」：订单列表、详情、退单（填原因，二次确认）。 |
| **寄养照护**（老板/前台全量；美容师仅看在住） | 老板/前台按状态筛选（待确认/已确认/在住/全部）：待确认可「确认预约并排笼」（选空闲笼位）或取消；已确认可「办理入住」（押金 + 收款方式）、更换笼位、取消；在住可写护理记录、看历史、退房结算（免押金抵扣预览、收款方式、押金退还方式）。美容师仅见在住列表与写护理记录/历史记录。护理记录含进食/饮水/活动/排便/精神/备注与照片、视频（自动压缩上传），历史记录可看照片与视频回放。 |
| **上门任务**（所有角色；v1.2.0） | 待完成/已完成/全部筛选；卡片展示类型标签、来源与来源说明（预约服务时间/寄养日期/商品明细）、客户/电话（点击拨号）/宠物、时间、地址、费用、负责员工、单号；「完成」按钮（完成后刷新，客户收到通知）；老板/前台可「指派」员工弹窗（在职员工，支持取消指派）。美容师仅看到分配给自己的任务。 |
| **线上商品订单**（老板/前台；v1.2.0） | 待付款/已付款/全部筛选与分页加载；卡片显示订单号（直接展示接口返回值）、客户/电话/宠物、收货方式、地址/时间、商品摘要、金额、送货状态与配送员；详情展示商品明细（规格/单价/数量/单位/会员优惠/行实付）、会员优惠、配送费、地址/时间；待付款可「收款」（选收款方式，金额固定为 `current_quote.total_cents`；库存不足 `stock_ok=false` 时禁用并提示 error）或「取消」（可填原因）；已付款送货单显示送货状态并可指派/改派/取消配送员。 |
| **会员卡**（老板/前台） | 待收款会员卡订单列表（含线上 PWA 订单标记，可确认收款选收款方式或取消）；办理会员卡：开卡/续费/升级，选客户→宠物→卡种（升级需选原会员卡），试算 → 创建待收款订单 → 确认收款。升级按剩余天数核算补差、到期日保持原卡到期日不变。 |
| **积分兑换核销**（老板/前台） | 扫描客户核销二维码或手动输入核销码核销；待核销兑换列表可「立即核销」或「取消兑换」（填原因，退回积分与礼品库存）。 |
| **客户与宠物**（老板/前台） | 客户列表与搜索、新建客户（姓名/手机号/微信）；客户详情与宠物列表（显示体重、默认美容师、当前会员卡）；新增/编辑宠物（名字、种类、品种、体重、默认美容师）。 |
| **商品与库存**（老板/前台） | 四种模式：查库存价格 / 扫码入库 / 扫码盘点 / 扫码报损出库；相机扫码，无相机时也可手动输入条码。查价仅展示不改库存；入库（进价/到期日可留空）；未建档条码在入库模式下可现场新建商品与 SKU 并入库；盘点显示盘盈/盘亏；报损出库填数量与原因；库存提醒（低库存、临期/过期批次）与 SKU 列表（点选可执行查价/入库/盘点/出库）。 |
| **我的** | 今日/本月业绩与按日明细（仅本人数据）、修改密码、切换服务器、版本号、退出登录。 |

其它：登录页填写服务器地址 + 员工账号 + 密码（DataStore 持久化，下次打开免登录）；登录令牌有效期 30 天，过期或被服务端注销时自动回到登录页并提示；无系统推送，依赖打开/回到前台自动刷新与下拉刷新。App 不连接小票打印机，小票在电脑端「订单记录」补打。

## 技术栈

Kotlin 2.0 + Jetpack Compose（Material 3）+ ViewModel / StateFlow + Coroutines + OkHttp + kotlinx.serialization + DataStore Preferences + Coil（照片带 Bearer 头加载）。

v1.1.0 新增依赖：

| 依赖 | 版本 | 用途 |
| --- | --- | --- |
| `com.journeyapps:zxing-android-embedded` | 4.3.0 | 相机扫码（核销二维码、商品条码），Manifest 已加 CAMERA 权限（非必需特性） |
| `androidx.media3:media3-transformer`、`media3-effect`、`media3-exoplayer`、`media3-ui` | 1.5.1 | 视频上传前压缩（H.264/AAC、约 720p）与带鉴权头视频播放（Range 分段）；依赖体积使 Release APK 约 11.6 MB（旧版约 8.1 MB） |

## 目录结构

```
android/
├─ settings.gradle.kts / build.gradle.kts / gradle.properties
├─ keystore.properties            # 发布签名配置（口令在此文件，勿外传）
├─ local.properties               # sdk.dir，本机路径，不随项目分发
├─ scripts/gen-icons.mjs          # 纯 Node 生成启动图标 PNG（无第三方依赖）
└─ app/
   ├─ keystore/zhuazhua-release.jks   # 发布签名密钥
   ├─ build.gradle.kts
   └─ src/
      ├─ main/java/com/zhuazhua/staff/
      │  ├─ MainActivity.kt
      │  ├─ data/     Api.kt（HTTP 封装，含 Bearer 与 multipart 上传）、Models.kt、JsonExt.kt（动态 JSON 助手）、SessionStore.kt（DataStore）、AppGraph.kt（带鉴权的图片加载器）
      │  ├─ ui/       AppRoot.kt（底部 Tab/全屏功能页与按角色切换）、LoginScreen.kt、HomeScreen/ViewModel、AppointmentsScreen/ViewModel、AppointmentCreateSheet、GroomingPanel、BoardingsScreen/ViewModel、ErrandsScreen/ViewModel、GoodsOrdersScreen/ViewModel、PosScreen/ViewModel、OrderHistoryScreen、MembershipsScreen/ViewModel、RedemptionsScreen、CustomersScreen/ViewModel、InventoryScreen/ViewModel、ProfileScreen、Widgets.kt、Components.kt、theme/Theme.kt
      │  └─ util/     Format.kt、PhotoCompressor.kt（EXIF 修正、最长边 1440、JPEG 78→40、≤5MB）、VideoCompressor.kt（media3 Transformer 压缩，失败退回原视频）
      ├─ main/res/xml/network_security_config.xml   # 默认仅 HTTPS；仅 10.0.2.2 / localhost / 127.0.0.1 允许明文（本地联调用）
      └─ test/.../FormatTest.kt                     # JUnit 单元测试（6 项）
```

## 构建

环境要求：JDK 17+（本机用 21）、Android SDK Platform 35 与 Build-Tools 35.0.0、Gradle 8.9。`settings.gradle.kts` 已把阿里云镜像排在 google / mavenCentral 之前，国内网络可直接拉依赖。

```powershell
$env:JAVA_HOME = 'C:\Program Files\Microsoft\jdk-21.0.13.103-hotspot'
$env:ANDROID_HOME = 'C:\Android\Sdk'; $env:ANDROID_SDK_ROOT = 'C:\Android\Sdk'
$env:Path = "$env:JAVA_HOME\bin;" + $env:Path
cd D:\project\zhuazhua\android
& 'C:\Gradle\gradle-8.9\bin\gradle.bat' :app:assembleRelease --console=plain
# 单元测试 + Lint
& 'C:\Gradle\gradle-8.9\bin\gradle.bat' :app:testReleaseUnitTest :app:lintRelease --console=plain
```

产物：`app/build/outputs/apk/release/app-release.apk`，发布时复制为 `release/zhuazhua-staff-1.1.0.apk` 并更新 `release/SHA256SUMS.txt`。

- 签名：`app/keystore/zhuazhua-release.jks`（RSA 2048，别名 `zhuazhua`，口令见 `keystore.properties`；证书 SHA-256 `70B74835C7B1A6EBF892AC3BE85901D1FD7DD0E3E97B43DCA532DB665828D5CA`）。**升级版本必须使用同一密钥**，否则手机会要求先卸载旧版。
- 调试包：`gradlew :app:assembleDebug`（包名带 `.debug` 后缀，可与正式包共存）。
- 图标：修改 `scripts/gen-icons.mjs` 后执行 `node scripts/gen-icons.mjs` 重新生成各密度 PNG。

## 与服务器的接口

全部走 `/api/auth/*` 与 `/api/app/*`（见 `docs/技术方案.md`、`docs/需求变更确认单-v2.1.md`）。登录时 `POST /api/auth/login {username,password,client:"app"}`，服务端返回 Bearer token（30 天，不种 cookie）；之后请求带 `Authorization: Bearer <token>`。

v1.1.0 新用到的接口：

- 预约/收银选客户与宠物：`GET /api/customers/search?q=`、`GET /api/customers/:id`（宠物含 `default_groomer`、`active_membership`）、`GET /api/booking-defaults?pet_id=`、`GET /api/services`、`GET /api/groomers`、`GET /api/payment-methods`、`GET /api/member-plans`。
- 预约：`POST /api/appointments`、`GET /api/app/appointments?date=`（美容师）/ `GET /api/appointments?date=`（老板/前台）、`GET /api/appointments/:id`、`POST /api/appointments/:id/status`、`POST /api/appointments/:id/reschedule`。
- 洗护记录（multipart）：`GET/PUT /api/appointments/:id/grooming-record`、`DELETE /api/grooming-photos/:id`、`DELETE /api/grooming-videos/:id`；媒体读取 `GET /api/grooming-photos/:id`、`GET /api/grooming-videos/:id`（带 Bearer，视频支持 Range）。
- 寄养：`GET /api/boardings?status=`、`POST /api/boardings/:id/confirm`、`/checkin`、`/cancel`、`/checkout-quote`、`/settle`、`GET /api/cages/status?from=&to=`、护理记录 `POST /api/boardings/:id/logs`（multipart，`meta` JSON + `photo*`/`video*` 文件字段，照片≤6、总大小≤200MB）、`GET /api/boardings/:id/logs`、媒体 `GET /api/boarding-logs/photos/:id`、`/videos/:id`。
- 收银：`POST /api/orders/quote`、`POST /api/orders`、`GET /api/orders`、`GET /api/orders/:id`、`POST /api/orders/:id/refund`、挂单 `/api/parked-orders`（增删查）。
- 会员卡：`POST /api/member-orders/quote`、`POST /api/member-orders`、`POST /api/member-orders/:id/pay`、`/cancel`、`GET /api/member-orders?status=pending_payment`、`GET /api/memberships?customer_id=`。
- 兑换核销：`GET /api/redemptions?status=pending`、`POST /api/redemptions/verify`、`POST /api/redemptions/:id/cancel`。
- 客户与库存：`GET/POST /api/customers`、`POST /api/customers/:id/pets`、`PUT /api/pets/:id`、`GET /api/products`、`GET /api/stock/alerts`、`POST /api/skus/:id/stock-in|stocktake|stock-out`、`POST /api/app/barcode/stock-in`（未建档条码现场建品并入库，仅老板/前台）。

v1.2.0 新用到的接口：

- 上门任务：`GET /api/errands?status=pending|done`（不带 status 为全部；美容师仅返回分配给自己的任务）、`POST /api/errands/:source/:id/complete { kind }`、`GET /api/errand-staff`（指派可选在职员工）、`POST /api/errands/:source/:id/assign { kind, staff_id }`（仅老板/前台，`staff_id: null` 取消指派）。
- 线上商品订单：`GET /api/goods-orders?status=pending_payment|paid`（分页 `page` / `pageSize`，App 同时带 `page_size` 兼容；「全部」不传 status 以返回所有状态）、`GET /api/goods-orders/:id`（含 `items[]` 与待付款时的 `current_quote`）、`POST /api/goods-orders/:id/pay { payments: [{ method_name, amount_cents }] }`（合计等于 `current_quote.total_cents`）、`POST /api/goods-orders/:id/cancel { reason }`、`POST /api/errands/goods/:id/assign { kind: 'delivery', staff_id }`；收款方式沿用 `GET /api/payment-methods`（仅取 active）。

护理/洗护照片通过 Coil 图片加载器自动附带令牌；视频用 media3 ExoPlayer + `DefaultHttpDataSource` 统一加 `Authorization` 头。

## 本地联调记录（2026-12-18，模拟器）

工具链：Android Emulator AVD `zz_test`（Pixel 5 / Android 11 / x86_64，WHPX 加速，无界面运行），后端为 `http://10.0.2.2:3000`（宿主机 dev 服务）。

已完成并截图确认：

1. 登录页（含 HTTP 明文提示、密码显示/隐藏、错误提示）→ 登录成功进入「预约」；杀进程重开仍保持登录。
2. 预约列表：今日统计（今日 1 / 待办 1）、日期切换（明天、回到今天）、已完成状态灰化。
3. 预约详情：到店签到 → 开始服务（「服务中」）→ 完成服务（「已完成」），列表同步更新、Toast 提示正确。
4. 寄养列表：在住卡片、笼位/押金/日期/「今日已记录」展示。
5. 历史记录：4 条记录与照片经鉴权接口正常加载，点照片全屏预览正常。
6. 写护理记录：从系统文件选择器选图 → 缩略图显示 → 填「活动/遛弯」→ 保存 → 列表与历史出现新记录，照片在历史中可加载。
7. 我的业绩：今日/本月 4 项指标、按日明细、切到上月显示 ¥0.00 与「回到本月」。
8. 切换服务器弹层、修改密码弹层（空提交提示「请输入原密码」）、退出登录确认 → 回到登录页且服务器地址保留。

接口联调脚本（32 项检查全通过）：未登录 401、app 登录返回 Bearer、/api/auth/me、预约列表仅本人、状态流转与非法流转 409、寄养在住、护理记录提交（含照片、空记录 400、超过 6 张 400）、照片鉴权拉取、业绩口径与仅本人、修改密码（原密码错误被拒、修改后重新登录、还原）、退出后令牌失效。

自动化检查：`FormatTest` 6/6 通过；`lintRelease` 无错误；`apksigner verify` 通过。

## v1.1.0 本地验收记录（2026-12-20，模拟器）

环境：Android Emulator `emulator-5554`（Pixel 6 Pro AVD，Android 12 / API 31，x86_64），debug 包 `com.zhuazhua.staff.debug`（与 Release 同源代码，仅包名后缀不同），后端为宿主机 dev 服务 `http://10.0.2.2:3000`（演示店数据）。测试用媒体：一张 512×512 PNG 与模拟器 `screenrecord` 录制的 3 秒 720×1280 MP4。

已逐项目视 + 接口核对：

1. **登录与角色**：前台/老板/美容师依次登录；老板与前台底部 5 个 Tab（工作台/预约/收银/寄养/我的），美容师 4 个（工作台/预约/寄养/我的）；美容师工作台仅「我的预约 / 寄养照护」两块；退出登录、切换账号正常。登录页与「我的」显示 v1.1.0。
2. **工作台**：问候语、角色/日期/门店、今日预约/今日待办/在住寄养/待收款指标、功能磁贴与待办角标、待办提醒卡随数据变化（在住 1、待核销 1、低库存 1、临期批次 1）。
3. **新建预约**：搜索客户王女士 → 选豆豆 → 自动高亮默认美容师「美容师阿杰」并提示 → 精致洗护仅「小型犬（≤10kg）」标「匹配该宠物」并默认选中，中型犬/大型犬/猫咪洗护标「与该宠物体重/种类不匹配」→ 创建成功（列表显示 10:00–14:30、270 分钟、¥390.00、美容师阿杰）。
4. **预约流转与洗护记录**：预约详情 → 到店签到 → 直接开始服务（服务中）→ 洗护记录保存（照片 1 张 + 视频 1 个已压缩）→ 历史回显视频播放器（00:00/00:03）与照片 → 再次编辑文本保存 → 完成服务（已完成、写入完成时间）；接口核对 `photo_ids:[1]`、`video_ids:[1]`、`video size_bytes:84486`。美容师账号可查看/编辑自己名下预约的洗护记录。
5. **寄养**：用客户 PWA 账号通过 `/api/pwa/boardings` 提交 1 笔线上寄养申请（咪咪，猫咪专属房，2026-12-20 至 12-21）→ 待确认 Tab 显示「客户线上预约」→ 确认预约并排笼（选 C2）→ 已确认 Tab 办理入住（押金 100 元、微信）→ 在住 Tab 写护理记录（照片 + 压缩视频，保存成功）→ 历史记录显示照片与视频回放 → 退房结算（1 天原价 ¥80、押金抵扣 ¥80、退还 ¥20 现金、实收 ¥0）→ 接口核对 `checked_out`、`deposit_used_cents:8000`、`deposit_refunded_cents:2000`、订单 ¥80。美容师账号寄养页仅显示在住、无「退房结算」按钮，可写护理记录（保存成功，记录人为美容师阿杰）。
6. **收银台**：搜索客户 → 选豆豆 → 自动选中阿杰、规格匹配默认选中 → 添加精致洗护 → 试算（原价 ¥80、会员优惠 -¥1.60、应收 ¥78.40、预计积分 +78）→ 手动优惠 8 元（应收 ¥70.40、积分 +70）→ 组合支付现金 50.40 + 微信 20（已配平）→ 开单成功（S20261220-002，¥70.40，+70 积分），接口核对 `manual_discount_cents:800`、`member_discount_total_cents:160`；「开始下一单」重置表单并回到顶部；挂单（`/api/parked-orders` 保存客户/宠物/美容师/项目）→ 取单恢复项目与试算、挂单列表清空；清空按钮生效。
7. **订单/退单（老板）**：订单记录列表含新订单与寄养结算单，详情显示项目、会员/手动优惠、组合支付明细；老板退单（原因 test refund）→ 状态「已退单」。
8. **会员卡**：开卡（银卡，试算原价 ¥199、优惠 -¥19.90、应付 ¥179.10、有效期 2027-12-20）→ 创建待收款订单（M20261220-001，门店订单）→ 确认收款选微信 → 生成会员卡 M0003（2026-12-20 至 2027-12-20）；升级（M0003 银卡 → 金卡，试算应付 ¥222.95、有效期 2027-12-20 不变）→ 创建并现金收款 → 新卡 M0004 金卡到期日 2027-12-20，原卡状态 `upgraded`。
9. **积分兑换核销**：待核销列表显示核销码 K735Y84S（宠物玩具球 100 积分）；手动输入核销码核销成功，待核销清零。
10. **客户与宠物**：列表/搜索/新建客户弹窗；王女士详情显示豆豆「默认美容师 美容师阿杰」「会员卡：金卡（至 2027-12-20）」；编辑咪咪设置默认美容师为小雨并保存成功。
11. **商品与库存**：手动输入条码查价（仅查询不写库存）；入库已建档条码（数量 5、进价 20、到期日 2027-06-30，库存 3→8、低库存解除）；未建档条码 `6999999000001` 现场新建商品“Test Toy Ball / M / 售价 25”并入库 6 件；盘点实盘 4 件（盘亏 2，库存 6→4）；报损出库 1 件（原因 damaged，库存 4→3）。

验收中发现并已修复的问题（修复后已复测）：

1. **视频压缩始终退回原视频**：media3 `Transformer.start()` 在无 Looper 的 IO 线程调用会触发线程校验异常被吞掉，页面显示「原视频（未能压缩）」。已改为在 `Dispatchers.Main.immediate` 创建并启动 Transformer、取消回调也在主线程；复测日志 `onCompleted`，页面显示「0.1 MB · 已压缩」，上传后 `size_bytes:84486`（原文件 61003 字节且重新编码为 H.264/AAC）。
2. **新建预约默认美容师只停在「自动默认」**：需求要求自动带出。去掉「自动默认」选项，改为直接高亮宠物默认美容师并显示提示（选「不指定」仍显式提交 null）。
3. **客户详情未返回默认美容师/会员卡**：服务端 `getCustomerDetail` 直接返回裸宠物行，App 显示「未设置」「无会员卡」。已改为使用 `decoratePet`，返回 `default_groomer` 与 `active_membership`（服务端全量 51 项测试通过）。
4. **演示种子规格无猫狗/体重区间**：全新安装的演示店里所有规格都算「匹配」。已在 `seed.js` 补齐 7 个规格的 `species` / 体重上下限，并给豆豆设置默认美容师阿杰，方便演示与验收。
5. **收银「开始下一单」后页面停在底部**：已增加滚动回顶部。
6. **库存扫码只有相机入口**：补充「无相机时手动输入条码」输入框与确认按钮，方便无相机设备与模拟器验收。

尚未在真机/本版验证，留待门店手机复核：

- [ ] 相机扫码（zxing `CaptureActivity`）：预约/库存/核销页的扫码按钮能正常拉起相机、授权后识别条码与核销二维码（模拟器无真实相机，仅验证按钮存在与手动条码路径）。
- [ ] 真机视频压缩：不同品牌 SoC 编码器下的压缩成功率与耗时（模拟器已通过；失败时应用会退回原视频上传，>150MB 原视频不接受）。
- [ ] 4G/弱网下视频播放拖动（Range 与缓冲表现）。
- [ ] 客户 PWA 线上会员卡订单（`source=pwa`）在 App 待收款列表中的「线上订单」标记与确认收款（接口与服务端测试已覆盖，App 界面未造线上单据实测）。
- [ ] 1.0.0 覆盖升级到 1.1.0（同一发布密钥，versionCode 2；需在装有 1.0.0 的手机上确认数据与登录态保留）。
- 3 天媒体清理、备份媒体包、退房 3 天后自动删媒体由服务端定时任务负责，服务端测试已覆盖。

自动化检查（2026-12-20）：服务端 `node --test test/` 51/51 通过；Android `:app:testDebugUnitTest` 通过、`:app:lintRelease` 0 错误（5 条既有警告）、`:app:assembleRelease` 成功；`apksigner verify` 通过（v2 签名，证书 SHA-256 `70B74835…D5CA`）；`release/zhuazhua-staff-1.1.0.apk` SHA-256 `6786B250EBDCC315E9BEF4B5E96ED450E07105BB8E8C18CA40CAE5BEDBAE30E4`。

## 真机实测记录（2026-12-20，v1.0.0）

设备：一加 PJD110（Android 17 / API 37，1440×3168，手势导航，USB 调试），安装 `release/zhuazhua-staff-1.0.0.apk`，连接测试服务器 `https://zhuazhua.aierliz.top:8443`，账号 `groom1`（美容师阿杰）。

首轮实测发现并已修复（重新打包后在同一台真机复验）：

1. **登录成功后闪退** `Cannot create an instance of class AppointmentsViewModel`：会话级 `ViewModelStoreOwner` 未实现 `HasDefaultViewModelProviderFactory`，`viewModel()` 退回无参反射构造。已改为 `SessionViewModelStoreOwner` 同时提供 `AndroidViewModelFactory.getInstance(app)` 与 `APPLICATION_KEY`。
2. **Android 15+ 全面屏（edge-to-edge）遮挡**：三页标题压在状态栏时钟上；登录页键盘弹起后「登录」被键盘遮住且无法滚动。已给三页头部加 `statusBarsPadding()`（渐变仍延伸到状态栏下方）、底部 `NavigationBar` 使用默认 `windowInsets`（自动让开手势条/三键栏）、登录页外层加 `imePadding()`。
3. **服务器地址校验过松**：`abc` 会被补成 `https://abc` 并接受。`isValidServerUrl` 现要求主机为带点域名/IP 或 `localhost`、端口 1..65535；`FormatTest` 补充断言。

真机复验通过：安装启动（应用名「爪爪宠物员工端」）、HTTPS 登录无明文警告、键盘弹起时输入并可滚动到「登录」、错误密码提示「用户名或密码错误」并保留已填内容、登录进入「我的预约」、强杀重开保持登录、日期切换（昨天/今天）、重叠提示、详情弹层与「拨打」拉起拨号盘（仅带号不拨出）、寄养在住列表、历史记录空态、写护理记录表单（键盘可滚动到按钮；「添加照片」拉起系统照片选择器后取消返回表单完好；未提交）、「我的」本月/上月/回到本月、切换服务器非法地址报错且不退出、退出登录回登录页且服务器地址保留、切后台回前台列表正常、全程崩溃缓冲区无本应用记录。

未在真机覆盖：状态流转按钮、真实选图上传（R2）、标记爽约二次确认、飞行模式断网、Token 过期自动回登录页、修改密码提交（仅验证空提交提示「请输入原密码」）。

## 真机验证清单

2026-12-20 已在一加 PJD110（Android 17）上完成首轮实测（见上节）。已核对项打勾；未打勾项请在门店手机上复核（建议至少一台 Android 8–10 旧机 + 一台 Android 13+ 新机，另测三键导航模式）：

- [x] 通过数据线安装 `release/zhuazhua-staff-1.0.0.apk`，打开后应用名「爪爪宠物员工端」正常。
- [x] 登录页填写正式 HTTPS 地址（`https://zhuazhua.aierliz.top:8443`），不出现 HTTP 明文警告；输入错误密码有中文报错「用户名或密码错误」；登录后杀掉 App 重开仍是登录态。
- [x] 「预约」：切换昨天/今天，数据与后台一致；时间重叠的预约卡片出现黄色提示；点卡片看详情，点「拨打」能拉起系统拨号盘并带出客户号码（未拨出）。
- [ ] 状态流转：待到店 → 到店签到 → 开始服务 → 完成服务，每一步后回到列表状态与颜色正确；后台「预约管理」看到同步结果（真机未点，避免改动测试服务器数据；模拟器与接口联调已验证）。
- [ ] 「标记爽约」会二次确认。
- [x] 回到前台（切到别的 App 再回来）列表正常显示（下拉刷新指示器未单独截图确认）。
- [ ] 「寄养」：在住宠物与后台一致；「写护理记录」选 1–6 张相册照片（试试竖拍照片方向是否正常），保存成功后列表「今日已记录」；关闭「对客户可见」保存后，历史记录里显示「仅内部可见」，且客户端 PWA 看不到该条（真机仅验证表单打开、键盘滚动与系统选图器拉起，未真实选图保存）。
- [ ] 「历史记录」照片能加载、点击放大、返回不丢位置（测试数据无记录，未验证）。
- [x] 「我的」：今日/本月业绩与后台「业绩报表」本人数据一致；切换月份查看按日明细（上月 ¥0.00、回到本月）。
- [x] 「切换服务器」填一个非法地址有中文报错且不退出登录。
- [ ] 「切换服务器」填正式地址确认后回到登录页并需重新登录。
- [ ] 「修改密码」：旧密码错误有报错；修改成功后用新密码可重新登录（建议用测试账号验证后改回；真机仅验证空提交提示「请输入原密码」）。
- [x] 「退出登录」确认后回到登录页，服务器地址仍在。
- [ ] 网络异常（开飞行模式）时列表显示「无法连接服务器，请检查服务器地址和网络」并可点「重试」；恢复网络后刷新正常。
- [ ] 长期使用：多日后打开，Token 过期时自动跳回登录页并提示「登录已过期，请重新登录」。
- [x] 刘海屏/挖孔屏/手势导航：顶部状态栏与底部导航栏不被遮挡，键盘弹出时输入框可见（一加 PJD110，Android 17）。
- [ ] 三键导航模式与 Android 8–13 旧机复核。

## v1.2.0 构建与发布记录（2026-12-20）

- 版本：`1.2.0` / versionCode 3（`android/app/build.gradle.kts`）；登录页与「我的」同步显示 v1.2.0。
- 新增/修改代码：新增 `ErrandsViewModel.kt`、`ErrandsScreen.kt`、`GoodsOrdersViewModel.kt`、`GoodsOrdersScreen.kt`；修改 `HomeViewModel.kt`/`HomeScreen.kt`（上门任务、线上商品订单磁贴与待办提醒、角标）、`AppRoot.kt`（新增两个全屏功能页入口）、`LoginScreen.kt`/`ProfileScreen.kt`（版本号文案）。
- 自动化检查：`:app:testDebugUnitTest` 通过（`FormatTest` 6/6）、`:app:lintRelease` 0 错误（5 条既有警告）、`:app:assembleRelease` 成功（BUILD SUCCESSFUL）。
- 发布包：`release/zhuazhua-staff-1.2.0.apk`（11,684,819 字节）；SHA-256 `3ec57a6628ed7420f91c0ee32aa3877c3456930ef7fb96b76b3b4de59543891d`（已追加到 `release/SHA256SUMS.txt`，保留旧行）。
- 签名验证：`apksigner verify --verbose --print-certs` 通过（v2 签名；证书 SHA-256 `70B74835C7B1A6EBF892AC3BE85901D1FD7DD0E3E97B43DCA532DB665828D5CA`，与 1.1.0 / 1.0.0 使用同一发布密钥，可覆盖升级）。
- 本批次未安装到模拟器/真机做点击验收（按要求不触碰测试服务器）；新页面请求/响应字段已按服务端实现（`server/src/services/errands.js`、`goods.js`）对齐，待有门店测试环境时复核：上门任务指派/完成与客户通知、商品订单收款（含库存不足提示）/取消/配送指派。

## 注意事项

- 正式环境必须是 HTTPS。App 默认只信任系统证书；`network_security_config.xml` 仅对 `10.0.2.2`、`localhost`、`127.0.0.1` 放开明文，供模拟器/本机联调，真机连正式地址时强制 HTTPS。
- 发布密钥库与口令请离线备份；更换密钥会导致老用户无法覆盖升级。
- 未开启代码混淆（`isMinifyEnabled false`），如需开启请保留 `app/proguard-rules.pro` 中 kotlinx.serialization 规则并重新回归。
- 无系统推送，所有提醒依赖 App 打开时的自动刷新。
