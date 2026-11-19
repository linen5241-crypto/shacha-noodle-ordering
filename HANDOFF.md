# 沙茶面点单小程序 — 进度与续做说明

> 更新时间：2026-11-03
> 当前：小程序双端流程（配送/自取）、取消流转、会员积分、支付接入、UI 优化均已完成并自动化验证。

---

## 1. 当前状态

| 模块 | 位置 | 状态 |
|---|---|---|
| 微信小程序 | miniprogram/ | 首页/搜索/购物车/结算/订单/会员/地址/我的 全部完成 |
| 后端 API | server/ | 运行中，端口 3000；会员、支付、订单、地址均可用 |
| 商家后台 | admin/ | 运行中，端口 5173；登录/统计/菜品/订单状态已验证 |
| 自动化 | automation/ | e2e.js（自取）、e2e2.js（配送+取消）均跑通 |

### 自动化实测结果
- 自取：选规格（大份+中辣 ¥18→¥24）→ 加购 → 结算自取 → 支付 → 订单详情（paid ¥24）
- 配送：新增地址 → 结算选地址 → 提交（商品 24 + 配送 4 = 28）→ 支付 → 订单详情（地址快照、+28 积分）
- 取消：订单详情点取消 → 自定义确认弹窗 → 状态 cancelled

### 截图
- automation/shots4/home-final.png（首页 + 搜索栏 + 新图标）
- automation/shots2/checkout-delivery.png（配送结算）
- automation/shots2/order-detail-delivery.png（配送订单详情）
- automation/shots3/profile.png（会员卡）
- automation/shots3/points.png（积分明细）
- automation/shots3/cart-empty.png（空购物车）

---

## 2. 本轮新增/完成

### 功能
1. 外卖配送分支：地址新增/选择、地址快照、配送费、起送校验。
2. 取消订单：自定义确认弹窗（可自动化），订单详情/列表都可取消。
3. 会员体系：积分（1元=1分）、等级（普通/银卡/金卡）、等级折扣（98/95折）、积分流水页。
4. 支付：模拟支付 + 微信支付 API v3 JSAPI 代码（配置后自动切换）。
5. 首页搜索：跨分类搜索菜品。
6. 待支付订单在详情页可再次支付。

### UI
- 首页：绿色搜索栏、分类高亮、菜品卡阴影、悬浮购物车栏、新 tabBar 图标（房子/订单/人像）
- 购物车：卡片式、数量控件、空状态、固定结算栏
- 结算：取餐方式卡片、地址卡、费用明细、固定提交栏
- 订单：状态徽章、时间格式化、取消按钮
- 订单详情：商品/优惠/配送费/积分/配送信息、自定义确认框
- 我的：渐变会员卡（积分/等级/升级进度）、菜单入口
- 地址：卡片列表、固定新增按钮、表单页
- 图片：菜品占位碗图、头像占位图、tabBar 图标均为绘制生成

---

## 3. 数据库变更

新增（server/scripts/migrate.js 已执行）：
- users.points / level / total_spent
- orders.discount_amount / points_earned / address_text
- points_log 表

新库直接用 server/sql/schema.sql；已有库执行：
~~~
cd server && node scripts/migrate.js
~~~

---

## 4. 支付接入（重要）

默认模拟支付。要切真实微信支付：
1. 在 server/.env 填 WX_APPID、WX_APP_SECRET、WXPAY_MCHID、WXPAY_SERIAL_NO、WXPAY_APIV3_KEY、WXPAY_PRIVATE_KEY_PATH、WXPAY_NOTIFY_URL。
2. 回调地址必须公网 HTTPS。
3. 上线前补：回调验签（当前仅解密未验签）。详见 PAY.md。

---

## 5. 启动与自动化

### 常规
~~~
cd server && npm run dev      # 3000
cd admin && npm run dev       # 5173
~~~
小程序导入 miniprogram/，BASE_URL 在 miniprogram/utils/config.js。

### 真机预览
- BASE_URL 改成电脑局域网 IP（当前 192.168.19.152），详见 PAY.md 第四节。
- 开发者工具需勾选「不校验合法域名」。

### 自动化
1. 工具已登录，服务端口已开启。
2. 启动自动化会话：
~~~
cd 'D:/Software/Tencent/微信web开发者工具'
HOME='C:/Users/Administrator' WECHAT_DEVTOOLS_CLI_TOKEN='<token>' cmd //c cli.bat auto --project 'F:\desktop\小程序\miniprogram' --auto-port 9420 --lang zh
~~~
3. 跑脚本：
~~~
cd automation
node e2e.js    # 自取流程
node e2e2.js   # 配送 + 取消
~~~
注意：不要 miniProgram.close()，不要加 nohup。

---

## 6. 待办 / 后续

1. 优惠券体系（满减券、新人券）。
2. 会员积分抵现、生日礼。
3. 微信支付回调验签 + 退款。
4. 商家后台增加会员/订单导出。
5. 评价、多门店、堂食桌号、骑手端。

---

## 7. 已知坑

1. 端口 3000 常被旧 node 进程占用，新代码不生效；用 netstat 找 PID -> taskkill //F //PID。
2. cart.js 的 cart 是模块级变量，清空请用购物车页「清空购物车」。
3. 后端未启动时首页会回退 mock 菜品（id 101/201/301/401），下单会 404；测试前先清空购物车。
4. glass-easel 下自动化看不到自定义组件内部节点，首页菜品卡已内联。
5. cli.bat 路径含中文，必须 cd 进目录再执行。
6. db:init 对 dishes 是纯 INSERT，重复执行会重复插入。
7. 服务端口 token、server/.env 已在 .gitignore 排除。

---

## 8. 2026-11-08 接手记录（新机器 D:\Desktop\DSH_Test）

### 8.1 本机环境

原开发机路径是 `F:\desktop\小程序`，本机为 `D:\Desktop\DSH_Test\shacha-noodle-ordering`。
本机原本没有 MySQL / Docker / 微信开发者工具，实际落地情况：

| 组件 | 本机方案 |
|---|---|
| 数据库 | **MariaDB 11.4.13 便携版**（免安装、无服务、无管理员权限） |
| 数据目录 | `D:\Desktop\DSH_Test\.local-mariadb\data` |
| 配置文件 | `D:\Desktop\DSH_Test\.local-mariadb\my.ini` |
| 启动命令 | `D:\Desktop\DSH_Test\.local-mariadb\mariadb-11.4.13-winx64\bin\mysqld.exe --defaults-file=D:\Desktop\DSH_Test\.local-mariadb\my.ini --console` |
| 连接 | `127.0.0.1:3306`，用户 `root`，密码见本机 `server/.env` |
| Node | v24.19.0 |

MariaDB 11.4 兼容本项目的 MySQL 8 用法（utf8mb4 / JSON / InnoDB / `FOR UPDATE`），
无需改代码即可直接跑 `npm run db:init`。

`server/.env` 本机已生成（含 JWT_SECRET 与数据库密码，已在 .gitignore 内）；
仓库里原先**缺少** README 提到的 `.env.example`，本轮已补上。

### 8.2 本轮修复的 3 个缺陷

1. **支付回调可被伪造（严重）** — `POST /api/v1/pay/notify` 原先既不鉴权也不验签，
   未配置微信支付时还直接把请求体里的 `out_trade_no` 当成已支付处理，任何人都能把
   任意订单刷成 paid 并白拿积分。
   修复：保留原始报文（`express.json({ verify })`），未配置支付时回调直接 403；
   配置支付后强制校验 `Wechatpay-*` 签名（RSA-SHA256 + 5 分钟时间戳窗口防重放）且
   必须走 AES-GCM 解密，验签失败不产生任何副作用。新增 `WXPAY_PLATFORM_CERT_PATH`。
2. **取消订单不回滚库存** — 下单扣了 `dishes.stock`，取消时没有归还，库存会一直泄漏。
   修复：`cancel` 改为事务 + `FOR UPDATE` 行锁，按订单明细归还库存并回退销量；
   并发重复取消不会重复归还。
3. **服务端不校验起送金额** — 起送价仅由小程序 `pages/checkout/index.js` 前端拦截，
   直接调接口或改前端即可下低于起送价的配送单。
   修复：`orderService.createOrder` 对 `delivery` 按商品金额校验 `store.min_order_amount`，
   返回 400「未达起送金额」。自取不受限制（与前端一致）。

附带修复（同一处改动，属于第 2 条的必然后果）：**已支付订单取消的钱和积分**。
原先取消后直接 `cancelled`，钱不退、积分照留，可以「下单→支付→取消」反复刷等级。
现在取消已支付订单会：
- 订单 `pay_status` 置为 `refund_pending`（不再静默吞掉已收的钱）；
- 回收本单积分、扣减 `total_spent` 并重算等级，写入一条 `type='refund'` 的负分流水；
- `points_earned` 归零，重复取消不会再扣。

> ⚠ 注意：`refund_pending` 目前只是**账目标记**，并没有真正调用微信退款接口，
> 小程序和商家后台也都还没显示这个状态。真实退款仍属待办（见 6.3）。

### 8.3 回归方式

新增两个脚本，均已在本机跑通：

```bash
cd server
npm run e2e     # 88 项端到端回归（登录/菜单/下单/支付/积分/取消/后台/越权/修复项）
npm test        # 验签单测(7 项) + 上面的 e2e
```

`npm run e2e` 每次用一个新用户，可反复运行；需要后端已启动且数据库已初始化。

### 8.4 仍未解决的已知问题

1. ~~**小程序端未验证**~~ — 已补验证（见 8.5），63 项端到端全绿。
2. **退款未实现** — `refund_pending` 只是标记，没有退款接口与对账。
3. `store.delivery_enabled` / `pickup_enabled` 服务端仍未校验，关店后仍可下对应类型订单。
4. 订单号 `ORD + Date.now() + random(0..999)` 高并发下可能撞号（有 UNIQUE 兜底但会 500）。
5. 接口无速率限制，`/auth/wx-login` 无任何防刷。
6. **地址表单 UI 未走自动化** — `pages/address-edit` 的表单保存只做了接口层验证
   （端到端里用同一用户 token 调 API 建地址），页面本身的表单交互没有脚本覆盖。

### 8.5 小程序端验证（2026-11-08）

微信开发者工具装在 `D:\Software\Tencent\微信web开发者工具`，CLI 已开服务端口
（首次 `cli.bat` 会问，输 `y` 即可），账号已登录，AppID `wx475e5fc77193271f`。

启动自动化会话：

```bash
cd 'D:\Software\Tencent\微信web开发者工具'
cmd /c "cli.bat auto --project `"D:\Desktop\DSH_Test\shacha-noodle-ordering\miniprogram`" --auto-port 9420 --lang zh"
```

跑端到端（另开一个 shell，**不要关掉上面的 auto 会话**）：

```bash
cd automation
npm install          # miniprogram-automator
node verify.js       # 63 项；截图落在 automation/shots/
```

`verify.js` 覆盖：首页分类/搜索、规格弹窗加价、购物车增减、结算自取、
提交支付、订单详情、订单列表、会员卡、配送地址与地址快照。
实测结果 63 通过 0 失败，截图见 `automation/shots/01-home.png`～`12-order-detail-delivery.png`。

注意：

- `automation/` 下原有的 `e2e.js` / `e2e2.js` 等是上一台机器的脚本，未在本机回归，
  以 `verify.js` 为准。
- 不要调用 `miniProgram.close()`，会关掉模拟器窗口。
- `miniprogram/utils/config.js` 的 `BASE_URL` 已改为模拟器可用的 `localhost`，
  真机调试把 `LAN_IP` 填成电脑局域网 IP 即可（原先硬编码的 `192.168.19.152` 已失效）。

---

## 9. 2026-11-08 UI 全量重构（对齐古茗点单）

### 9.1 做法

以古茗点单为视觉参考，先建设计系统再逐页应用：

- **`miniprogram/app.wxss` 重写**为设计系统：颜色/字号/圆角/间距/阴影全部走 CSS 变量，
  并提供按钮、卡片、胶囊标签、分段控件、状态徽章、弹窗、底部条等通用类。
  token 表与使用约定见仓库根目录 `DESIGN.md`。
- **9 个页面全部重做样式**（首页/购物车/结算/订单/订单详情/地址列表/地址编辑/我的/积分明细）。
- **交互层面的实质改动**（不只是换皮）：
  - 点单页新增门店信息栏与「到店自取 / 外卖配送」分段选择；
  - 该选择写入 storage，结算页读取后作为默认取餐方式（原先只能在结算页选）；
  - 点单页菜品卡增加招牌/可选规格/库存紧张/已售标签；
  - 「我的」页新增会员升级进度条（由 `points / (points + nextLevel.need)` 计算）；
  - 积分明细的扣减记录显示为红色负数（原来模板写死 `+`，退款分会显示成「+-30」）。
- **tabBar 与导航标题**：首页 → 点单。

### 9.2 过程中修掉的问题

- `app.wxss` 里新增的 `.price::before { content:'¥' }` 会和 WXML 里已写的 `¥` 叠加成
  「¥¥」。已从根上删除该伪元素，改为各页面 WXML 自带 `¥`，并清理了各页面临时补丁。
- 门店营业时间显示为 `09:00:00`，改为 `09:00`。
- 搜索条与分类栏的白底接缝，合并进同一个 header。

### 9.3 验证

- 小程序端到端：`node automation/verify.js` → **63 项全通过**，截图 `automation/shots/`。
- 后端回归：`cd server && node scripts/e2e-api.js` → **88 项全通过**。
- 单页截图工具：`node automation/shot.js /pages/cart/index shots/x.png`（快速迭代用）。

### 9.4 菜品图与首页营销位（2026-11-08 追加）

按需求补上图片、并把首页改成「营销图 + 点单/外送」：

- 8 个菜品图和 3 张营销图已抓取裁切落地，合计约 470 KB：
  - `miniprogram/images/dishes/*.jpg`（400×400）
  - `miniprogram/images/banners/*.jpg`（750×360）
  - 来源、规格、替换方法见 `miniprogram/images/README.md`
  - **这些都是公开图库的占位示意图，不是本店实拍**，商用前必须换成自有版权照片
- 抓取/裁切脚本：`automation/fetch-images.ps1`（用 System.Drawing，不需要 ImageMagick）
- 首页改为：营销轮播图 → 「点单 / 外送」分段 → 搜索 → 分类 + 菜品
- **不再显示门店名**（按需求），改为在分段右侧显示「起送 ¥15」或营业时间
- `server/sql/seed.sql` 的 dishes 改为**显式 id + ON DUPLICATE KEY UPDATE**，
  顺手修掉了原来「重复执行 `npm run db:init` 会重复插入 8 个菜品」的坑，
  且重复执行不会重置已有库存/销量。

### 9.5 仍未做 / 受限

1. **没有真实菜品照片** —— 现用占位示意图。拿到实拍后按
   `miniprogram/images/README.md` 替换即可，样式无需改动。
2. **订单卡没有门店名** —— `GET /orders` 只返回 orderNo/createdAt/itemsCount/totalAmount/status，
   没有门店字段，故订单卡主标题用订单号。要显示门店名需改后端接口 + WXML。
3. 地址编辑页的 switch 颜色是 WXML 里写死的 `#00A86B`（组件要求 `#rrggbb`），
   与 `--brand` `#00A85A` 有极轻微色差，CSS 无法覆盖。
4. 营销图是轮播占位，没有点击跳转目标（因为没有真实的营销落地页）。

---

## 10. 2026-11-08 取餐方式改为「堂食优先」（业务逻辑调整）

### 10.1 为什么改

沙茶面是快餐面馆，**走进去坐下吃是主场景**，照搬古茗的「自取/外卖」二选一不合适。
所以取餐方式改为：

| 方式 | 值 | 默认显示 | 说明 |
|---|---|---|---|
| 堂食 | `dinein` | ✅ 默认选中，排第一 | 必须填桌号；无配送费；不需要地址 |
| 外带自取 | `pickup` | ❌ 默认隐藏 | 后台能力保留，`utils/config.js` 的 `ENABLE_PICKUP` 改 `true` 即开放 |
| 外卖配送 | `delivery` | ✅ 排在右边 | 需要地址；收配送费；校验起送价 |

界面顺序即数组顺序（堂食在最左）。

### 10.2 桌号

- `orders` 表新增 `table_no VARCHAR(16)`；`fulfillment_type` 枚举加上 `dinein`。
- 顾客扫码进入时自动带入桌号（`miniprogram/app.js`）：
  - 小程序码 `scene`：`tableA12` / `table=A12`（URL 编码）
  - 普通链接 / 开发调试：`?table=A12`
  - 解析到后写入 storage，点单页和结算页都会预填；允许顾客手改。
- **开发调试怎么带参数**：微信开发者工具 → 编译模式 → 自定义编译条件 →
  启动参数填 `table=A12`。
- **生产环境生成桌牌码**：需要 AppID + AppSecret 调微信
  [`wxacode.getUnlimited`](https://developers.weixin.qq.com/miniprogram/dev/OpenApiDoc/qrcode-link/qr-code/getUnlimitedQRCode.html)
  接口，`scene` 传 `tableA12`（最长 32 字符），把返回的图片打印成桌牌即可。
  本项目目前**没有实现生成脚本**（缺商户 AppID/Secret），只实现了接收与解析。

### 10.3 商家后台

`admin/src/pages/Orders.jsx`：
- 订单列表新增「类型」「桌号」两列，桌号加粗——后厨一眼能看到哪桌。
- 订单详情修复了一个 bug：原来类型判断是 `delivery ? 外卖配送 : 到店自取`，
  堂食单会被错误显示为「到店自取」。现在三种类型分别显示。

### 10.4 数据库迁移

已有库执行：

```bash
cd server && npm run db:migrate
```

会自动把 `fulfillment_type` 枚举扩展为 `dinein/delivery/pickup` 并新增 `table_no`。
新库直接用 `server/sql/schema.sql`。

### 10.5 验证

- 小程序端到端：**70 项全通过**（新增堂食默认、桌号写入、类型显示等断言）。
- 后端回归：**88 项全通过**（`pickup` 仍可用，只是小程序端不展示）。
- 结算页断言改为：默认堂食、取餐方式 2 项、桌号必填、提交后订单 `fulfillmentType=dinein` 且 `tableNo=A12`。

### 10.6 注意

- 端到端脚本里手机号输入框必须用 `.phone-input` 定位——`checkout` 页现在有两个
  `.input`（桌号 + 手机号），用 `.input` 会选中桌号。
- `verify.js` 开头会清掉 `fulfillment` / `tableNo` 这两个 storage key，保证从默认态开始。

---

## 11. 2026-11-08 商家后台改为响应式（平板 / 手机可用）

### 11.1 做了什么

商家端仍是网页（`admin/`，React + Vite），但改成三档响应式：

| 宽度 | 形态 |
|---|---|
| ≥1024px | 桌面：左侧固定侧栏 220px |
| 768–1023px | 平板：侧栏收窄 168px，表单两列变一列 |
| <768px | 手机：侧栏变左侧滑出抽屉（顶栏汉堡打开），**表格变成带字段名的卡片列表**，按钮最小 44px 触摸区 |

实现方式：`styles.css` 里用 `@media` + `<td data-label="列名">` 配合
`.table td::before { content: attr(data-label) }`，手机端把每个单元格变成
「左边字段名、右边值」的一行。桌面端 `thead` 正常显示，`::before` 不生效。
为此给 `Orders / Dishes / Categories / Dashboard / Login` 的表格单元格补了 `data-label`。

### 11.2 同时修掉的三个真实 bug

做响应式的过程中发现后台有几处根本跑不通，一并修了：

1. **菜品页 / 分类页永远是空的** —— 前端调用 `GET /api/v1/admin/dishes`、
   `GET /api/v1/admin/categories`，但后端 `routes/admin.js` 只有 POST/PUT/DELETE，
   **没有这两个 GET**，所以两个页面必然 404。已在管理端补上 GET（复用 dishController / categoryController 的 list）。
2. **菜品上下架状态值不匹配，一下架就再也上不回来** —— 后台写 `available`/`unavailable`，
   而服务端和小程序只认 `on`/`off`（`orderService` 里 `status !== 'on'` 即拒绝下单）。
   后台点「下架」写入 `unavailable`，再点「上架」写入 `available`，永远不会回到 `on`。
   已统一为 `on`/`off`，界面显示「上架中 / 已下架」。
3. **界面中英混杂** —— `Dishes`/`Categories`/`Dashboard`/`Login` 原本是英文
   （"New dish"、"Delete this dish?"、"Sign in"），商家看不懂。已全部改为中文，
   并给概览页的统计项做了中文标签（今日订单 / 今日营业额 / 待接单）。

另外：菜品页的分类列原来显示的是分类 **ID**，现在显示分类名；删除分类时会提示该分类下还有多少个菜品。

### 11.3 怎么验证的

新增 `automation/shot-admin.js`：用 CDP 直接驱动 Edge（无第三方依赖，Node 自带 WebSocket），
把商家后台在指定宽度下截图到文件。

```bash
# 先登录拿 token
# 启动 Edge: msedge --headless=new --remote-debugging-port=9333 --user-data-dir=<临时目录> about:blank
cd automation
node shot-admin.js <admin_token> /orders shots/admin-mobile-orders.png 390 844
node shot-admin.js <admin_token> /orders shots/admin-desktop-orders.png 1280 900
```

实测截图（`automation/shots/`，已 gitignore）：
- `admin-mobile-orders.png`：390px 下订单卡片，桌号 A12 加粗可见
- `admin-mobile-dishes.png`：390px 下菜品表单单列 + 菜品卡片
- `admin-desktop-orders.png`：1280px 下表格布局未退化

后端回归 88 项全通过。

### 11.4 已知不足

- 菜品页在手机上「新增/编辑表单」占了首屏大半，列表要往下滑才看到。
  把表单做成可折叠（`<details>`）会更好，暂未做。
- 商家端没有离线/弱网提示；后台轮询 20 秒一次，手机息屏后会暂停（浏览器行为）。
- 订单详情抽屉在手机上全屏，但关闭按钮在底部，需要滚到底部才能关。

---

## 12. 2026-11-08 商家端进入小程序（双端同包）+ 新单推送

### 12.1 结构

同一个小程序同时承载顾客端和商家端，商家入口在「我的」页底部：

| 页面 | 作用 |
|---|---|
| `pages/merchant-login/index` | 商家登录：手机号 + 验证码，绑定当前微信 |
| `pages/merchant-orders/index` | 接单页：今日概况、待接单/制作中/待取餐/全部、订单卡片、状态推进、订单详情弹层 |

商家与顾客的 token 分开存（`token` / `merchantToken`），互不覆盖。
商家 token 的 role 是 `admin`，直接复用现有 `/api/v1/admin/*` 接口，不用另写一套。

### 12.2 商家登录流程

1. 手机号 + 验证码 → `POST /merchant/send-code` → `POST /merchant/login`
2. 登录成功后把当前微信 openid 绑到 `admins.openid`
3. 以后打开自动 `POST /merchant/auto-login`（用 `wx.login` 的 code 换 openid）→ 免登录

数据库：`admins` 增加 `phone` / `openid` / `name`，新增 `login_codes` 表存验证码（5 分钟有效、一次性）。

**当前商家账号**：`admin` / 手机号 `13900000001`（`server/sql/seed.sql` 里可改）。

### 12.3 ⚠ 免登录现在不生效（重要）

`WX_APPID` / `WX_APP_SECRET` 还是空的，所以 `wx.login` 的 code **换不到真实 openid**，
代码退化成「code 直接当 openid」。后果：

- 手机号+验证码登录能用；
- 但「绑定后免登录」**每次都会失败**并回落到登录页，因为每次 `wx.login` 的 code 都不一样。

**配好 AppSecret 后自动就好了**，不需要改代码。填在 `server/.env`：
```
WX_APPID=wx475e5fc77193271f
WX_APP_SECRET=（微信公众平台 → 开发管理 → 开发设置）
```

### 12.4 验证码短信

未接短信服务（`SMS_PROVIDER` 未配置）时，`send-code` 会把验证码直接放在响应的
`devCode` 字段里，登录页也会显示出来，方便内网/开发自测。
**上线前必须接短信服务**，否则任何人拿到商家手机号就能登录。
接入后在 `merchantController.sendCode` 里发送即可（已留 TODO）。

### 12.5 新单推送

`server/src/services/merchantNotify.js` 现在支持两个通道，**配置了哪个就走哪个，两个都配就都发**：

| 通道 | 环境变量 | 说明 |
|---|---|---|
| 企业微信/钉钉/飞书群机器人 | `MERCHANT_WEBHOOK_URL` | 已配置并实测可用 |
| PushPlus（推到微信） | `PUSHPLUS_TOKEN` | 不需要建群/企业微信；免费版有每日条数上限 |

实测推送内容（带桌号）：

```
【新订单】ORD1794117439482170
类型：堂食
桌号：B07
金额：¥18.00
电话：13900001111
商品：经典沙茶面 x1
备注：少辣，多加汤
```

**群机器人只能推文本，不能直接点开小程序**。要「点消息直达接单页」，
需要接企业微信自建应用（corpid + secret + agentid）发小程序卡片消息，目前没做。

### 12.6 验证

`automation/merchant-flow.js` 跑通 11 项：进入登录页 → 获取验证码（开发模式）→
登录 → 跳转接单页 → 概况加载 → 订单列表 22 条 → 点「接单」→ 状态推进（移出待接单）。

```bash
node automation/merchant-flow.js
```

截图：`shots/m1-login.png`、`m2-orders.png`、`m3-accepted.png`（已 gitignore）。

### 12.7 待办

1. **配 AppSecret**，否则免登录失效（见 12.3）。
2. **接短信服务**，否则验证码走开发模式（见 12.4）。
3. 商家端的菜品上下架还没搬进小程序（仍在网页后台）。
4. 订单状态推进没有确认弹窗（除「取消」外），误触会直接改状态。
5. 小程序空闲时不会收推送——群机器人/PushPlus 是兜底，小程序内是 15 秒轮询。

---

## 13. 2026-11-08 商家身份判定 + 放大入口 + 暂停接单

### 13.1 商家入口按身份显示

「我的」页不再对所有人显示同样的入口：

- **确认是商家账号** → 显示放大的深色卡片「商家接单台 / 店主 · 新订单 · 暂停接单」（`.merchant-card`，min-height 148rpx）
- **不是商家** → 只留一个小号文字链「商家入口」，用于首次登录

判定方式 `POST /api/v1/merchant/status`：
- 本地有 `merchantToken` → 直接算商家（不用请求）
- 否则用 `wx.login` 的 code 换 openid，后端查 `admins.openid`；命中即商家
- 同时兼容「顾客账号手机号 = 商家手机号」的情况（顾客带 user token 时后端会比对 `users.phone`）
- 注意：这里只是**决定显示什么**，不是授权。真正进场仍要手机号+验证码登录。

### 13.2 暂停接单

| 位置 | 行为 |
|---|---|
| 数据库 | `store.accepting_orders TINYINT(1) DEFAULT 1` |
| 接口 | `PUT /api/v1/admin/store/accepting {accepting}`（需商家身份） |
| 顾客 `GET /store` | 返回 `acceptingOrders` |
| 商家接单页 | 顶部开关，暂停时整条变琥珀底并显示「已暂停接单」 |
| 顾客点单页 | 进入时弹窗提示一次 + 顶部常驻提示条 |
| **服务端** | `orderService.createOrder` 直接 400「门店已暂停接单，请稍后再试」 |

关键点：**服务端必须自己拦**，不能只靠前端弹窗——否则绕过前端照样能下单。

### 13.3 验证

新增 `server/scripts/e2e-merchant.js`（已并入 `npm run e2e`），26 项断言覆盖：
商家登录全套（错误手机号/格式错/错误验证码/无 token/顾客 token 冒充 403/免登录成功与失败）、
身份判定（命中/未命中）、暂停接单（暂停 → 下单被拒且原因为暂停 → 恢复 → 下单成功 → 未登录不能改）。

小程序侧 `automation/pause-check.js` 8 项：暂停态首页弹窗+提示条、我的页放大入口、
接单页开关文案「已暂停接单」。

回归结果：后端 88 + 商家链路 26 全通过；小程序 70 项全通过。

### 13.4 还没做

- 商家端只能改订单状态，菜品上下架仍在网页后台。
- 暂停接单没有「自动恢复时间」，只能手动开关。

---

## 14. 2026-11-08 接入真实微信（含一个安全漏洞修复）

### 14.1 已配置

```
server/.env
WX_APPID=wx475e5fc77193271f
WX_APP_SECRET=***（已配，勿提交；`.env` 在 gitignore 里）
MOCK_OPENID=        # 留空 = 配了 AppSecret 就用真实模式
```

AppID/AppSecret 已用 `jscode2session` 探针验证有效（返回 `errcode: 40029 invalid code`，
说明凭证通过了，只是探针的 code 是假的）。

### 14.2 ⚠ 修掉的安全漏洞（重要）

改造前 `authController.wxLogin` 是这样的：

```js
let openid = code;
try { code2session(code) → 覆盖 openid } catch (e) { /* 保持 code 当 openid */ }
```

**这意味着：只要微信接口调用失败，调用方随便编一个字符串就能当 openid 登录。**
配了真实 AppSecret 之后这等于「任何人可以伪造任意用户身份」。

现在改为 fail-closed（`server/src/services/wxAuth.js`）：

```js
resolveOpenid(code):
  - MOCK_OPENID=1 或没配 AppSecret → 返回 code（仅本地开发）
  - 配了 AppSecret → 必须真的换到 openid，换不到返回 null
  → 调用方看到 null 直接 401，绝不兜底
```

配套：
- `/auth/wx-login` 换不到 openid → **401**（不再自动建号）
- `/merchant/login` 传了 wxCode 但换不到 → 400；**不传 wxCode 则只登录不绑定**（Web/测试可用）
- `/merchant/auto-login` 换不到 → 401
- 启动时打印 `微信身份解析: real（AppSecret 已配置）`；若仍是 mock 会打警告

### 14.3 验证结果

| 项目 | 结果 |
|---|---|
| 小程序 `wx.login` → 真实 openid | ✅ 得到 `ozRk3xs_qPyFEBwponipzdjGwECc` 这类 28 位真 openid |
| 伪造 code 登录 | ✅ **401 被拒**（漏洞已关） |
| 用过一次的 code 复用 | ✅ 401 |
| 商家绑定后免登录 | ✅ 清掉本地 token 重进，直接落到接单页 |
| 后端回归 88 项 | ✅ |
| 商家链路 27 项 | ✅ |
| 小程序 70 项 | ✅ |

### 14.4 后端回归现在需要 mock 服务

后端测试脚本原先用假 code 登录，真实模式下会被拒。现在支持 `E2E_BASE`：

```powershell
# 另起一个 mock 身份的测试服务（独立进程，端口 3100）
$env:PORT='3100'; $env:MOCK_OPENID='1'; node src/index.js

# 跑测试
$env:E2E_BASE='http://localhost:3100';            node scripts/e2e-api.js
$env:E2E_BASE='http://localhost:3100/api/v1';     node scripts/e2e-merchant.js
```

注意两个脚本的 `E2E_BASE` 约定不同（前者不含 `/api/v1`，后者含）。

### 14.5 新增验证脚本

- `automation/real-wx-check.js`：真实 `wx.login` → code2session → 断言拿到真 openid、伪造 code 被拒
- `automation/autologin-check.js`：清本地 token 后重进，断言免登录生效

### 14.6 提醒

`WX_APP_SECRET` 已经出现在聊天记录里。它等价于小程序的服务端身份凭证
（能调该小程序的全部服务端接口）。**如果在意，去公众平台重新生成一个，
更新 `.env` 后重启即可**，旧 secret 立即失效。

### 14.7 还没做

- 微信支付仍是模拟（`/orders/:id/pay` 直接标记已支付）。
- 顾客手机号绑定仍是 mock（`/auth/bind-phone` 固定 13800138000），需要认证后用手机号快速验证组件。
- 线上部署（HTTPS 域名、Nginx、PM2）还没做。

---

## 15. 2026-11-08 线下收款流程（不接微信支付也能用）

### 15.1 为什么这么做

个人/无营业执照走微信支付要过「服务商进件 → 小程序认证 → 类目审核」三道关，
每一步都不在自己手里。所以先做**不依赖在线支付**的版本，等资质下来再接自动支付。

### 15.2 流程

```
顾客下单 → 付款页（显示金额 + 对账码 + 商家收款码）
        → 顾客长按识别收款码付款（备注里填对账码）
        → 顾客点「我已经付款了」→ pay_status = claiming
        → 商家在接单台「待收款」看到「顾客点了已付款」
        → 商家核对到账后点「确认收款」→ pay_status = paid，订单进入待接单，发积分
```

### 15.3 关键设计

**为什么是「长按识别」而不是「扫码」**：顾客用的就是这台手机，没法扫自己屏幕上的码。
小程序里展示收款码的标准做法是 `<image show-menu-by-longpress>`，长按弹出「识别图中二维码」。

**为什么加对账码**：光靠「金额 + 时间」对账不保险——同金额的多单很容易混。
每单有 3 位当日序号（`orders.short_code`，如 `007`）：

- 付款页大字显示「付款备注填 007」
- 企业微信推送里也带这个码和下单时间
- 顾客在微信付款时填进备注 → 商家在收款记录里一眼对上

**顾客点「我已付款」不算付款**：只把 `pay_status` 改成 `claiming`，真正算数的是商家确认。
否则顾客点一下就能白吃。

### 15.4 数据与接口

| 项 | 说明 |
|---|---|
| `store.payment_qr` | 收款码图片地址（本地路径或 https URL） |
| `store.payment_tip` | 付款提示文案 |
| `orders.short_code` | 当日序号，用于对账 |
| `POST /orders/:id/claim-paid` | 顾客声称已付款 → `claiming` |
| `PUT /admin/orders/:id/confirm-payment` | 商家确认收款 → `paid` + 发积分 |
| `PUT /admin/store/payment` | 商家设置收款码与提示 |

商家端：网页后台新增「设置」页配收款码；小程序接单台新增「待收款」标签和「确认收款」按钮。

### 15.5 收款码怎么放

- 后台「设置 → 线下收款码」填图片地址
- 想放进小程序包内：把图片放到 `miniprogram/images/pay/qr.png`，
  地址填 `/images/pay/qr.png`（**改图需要重新发布小程序**）
- 想随时换：传到自己服务器/图床，填 `https://...`（推荐，换码不用发版）
- 仓库里只有 `images/pay/qr-placeholder.png`（不可扫描的占位图），**上线前必须替换**

### 15.6 验证

`automation/offline-pay-check.js`：21 项，覆盖
下单 → 付款页（金额/对账码/收款码/提示）→ 声称已付款 → 商家识别 claiming 订单
→ 确认收款 → 积分发放 → 订单转待接单 → 顾客端同步显示「已收款」。

回归：后端 88 + 商家 27、小程序 76 项全通过。

### 15.7 注意

- 收款码默认是空的，此时付款页显示「请到柜台付款」，这是**安全默认**
  （避免展示了不可用的假码，顾客扫了付错账）。
- `verify.js` 的金额断言已改成按结算页数据推算，不再写死 24/28
  （测试账号会涨会员等级，折扣会让金额变化）。

---

## 16. 2026-11-19 商家接单流程减负（6 击 → 2 击）

### 16.1 为什么改

老板反馈「接单太麻烦」。实测原流程：

- 进接单台：「我的」→ 滑到底找小字「商家入口」→ 手机号 → 获取验证码 → 填码 → 6 步
- 处理一单堂食：确认收款(+弹窗) → 接单 → 开始制作 → 出餐 → 完成订单 = **6 次点击、4 个状态**

### 16.2 改了什么

1. **合并推进**（`pages/merchant-orders/index.js` 的 `ACTIONS`）
   - 待收款 →「已收款 · 开工」：一次点击连发 `confirm-payment` → `status=accepted` → `status=preparing`
   - 制作中 →「出餐 · 完成」：直接到 `completed`（另留「仅出餐」给需要分两步的店）
   - **状态仍按正常顺序落库**，后台/顾客端看到的状态不变
2. **入口直达**（`app.js` 的 `enterMerchantIfNeeded`）
   - 进过一次接单台就给这台手机打 `merchantPreferred` 标记，以后打开小程序**直接进接单台**
   - 带桌号参数（`table` / `scene=tableA12`）**优先当顾客**，绝不误跳
   - 也可用 `?merchant=1` 强制直达；接单台右上角「顾客端 ›」一键切回
3. **新单提醒**
   - 轮询 15s → **10s**；「待处理总数」增加时：`wx.vibrateLong()` + 播放 `assets/ding.wav` + 顶部红条
   - 红条显示「待收款 X 单 · 待接单 Y 单」，点一下跳到待收款页签
4. **后端 `/admin/stats`** 增加 `pendingPayment` / `pendingAccept` / `preparingCount`
   （原来的 `pendingCount` 其实是「待收款」不是「待接单」，标签也一并改成「待处理」）

### 16.3 验证

- 接口层：`/tmp/flow-test.js` 全流程 16 项通过（下单 → 认领付款 → 确认收款 → accepted → preparing → completed，
  以及重复确认收款的幂等性、三个计数 +1）
- 服务器回归：`e2e-api.js` **88 通过 / 0 失败**（改 stats 后无回归）
- 音量提醒：`assets/ding.wav` 为脚本生成的 0.26s 双音提示音（13 KB）

### 16.4 注意

- 默认页签从「待接单」改成「待收款」——钱没到比没接单更急
- 「商家入口」的深层入口仍然保留，新用户第一次还是要走手机号 + 验证码
- 验证码仍是开发模式（`devCode` 明文返回），上线前必须接短信

---

## 17. 2026-11-19 商家端独立成店 + 菜品自助上传

### 17.1 顾客侧：付款后不再被推回付款页

`order-detail` 里 `needPay` 原本包含 `claiming`，导致顾客点完「我已付款」后详情页仍显示
「去付款」——点一下又回到付款页，形成来回跳。现在：

- `needPay` 只在 `payStatus === 'unpaid'` 时为真
- `claiming` 时显示提示条「已通知店家，等店家确认收款后会自动变成「待接单」」

### 17.2 商家侧：登录后整站变商家端

| 位置 | 变化 |
|---|---|
| `app.js` | 本机有 `merchantToken` → 启动直接 reLaunch 商家页；**带桌号扫码仍优先当顾客**；`?merchant=1` 可强制直达 |
| `pages/merchant-orders` | 保留接单台，底部换成商家三页签导航 |
| `pages/merchant-dishes`（新） | 菜品管理：列表、新增、编辑、上下架、删除、拍照/相册上传图片 |
| `pages/merchant-settings`（新） | 线下收款码、接单开关、门店信息（只读）、复制手机号、**退出商家模式** |
| `components/merchant-nav`（新） | 接单 / 菜品 / 设置 三个页签，`reLaunch` 切换（不经过顾客 tabBar） |

商家登录成功即 `reLaunch`，顾客的 tabBar 页面不再出现在栈里；退出登录（设置页）后回到顾客点单。

### 17.3 后端：图片上传

- `POST /api/v1/admin/upload`（multer，字段名 `file`，限 5MB，仅 `image/*`）
- 落盘：`server/uploads/YYYYMM/<时间戳-随机>.<ext>`（已在 .gitignore）
- 返回 `{ url: '/uploads/...', fullUrl: 'https://api.lin11.top/uploads/...' }`
  —— 小程序把 `fullUrl` 直接存进 `dishes.image`，所以 WXML 不需要拼域名
- Nginx `location /uploads/` 静态直出（`root /srv/food/server`），Node 侧 `express.static` 兜底
- 新增 `.env` 项 `PUBLIC_BASE=https://api.lin11.top`

### 17.4 验证（服务器上实测）

```bash
# 公网 HTTPS 上传
curl -X POST https://api.lin11.top/api/v1/admin/upload -H "Authorization: Bearer <admin>" -F file=@x.jpg
# → {"url":"/uploads/202611/1795053863675-te9fn1.jpg","fullUrl":"https://api.lin11.top/uploads/...","size":49948}
curl -I https://api.lin11.top/uploads/202611/1793863675-te9fn1.jpg   # 200 image/jpeg
# 菜品 CRUD：新增 200(id=9) → 顾客端 /dishes 可见 → PATCH 下架 200 → DELETE 200
```

负向用例：未带 token → 401；上传 `.txt` → 400「只支持图片文件」；>5MB → 400。

### 17.5 注意

- 微信公众平台必须把域名同时加到 **uploadFile 合法域名**，否则 `wx.uploadFile` 报
  `url not in domain list`（request 域名只管 `wx.request`，两个是分开的）
- 小程序里暂不支持编辑「规格（面条/辣度等）」，改规格仍需网页后台
- 上传目录 `server/uploads` 不在 git 里，**迁移服务器时要单独搬**

---

## 18. 2026-11-19 顾客下单即弹收款码 / 桌号下拉 / 收款码直接上传

### 18.1 下单后立刻弹出收款码（不跳页）

`pages/checkout` 提交订单成功后不再 `redirectTo` 付款页，而是在当前页弹出居中弹层：

- 大字金额 + 对账码（「付款备注填 017」）
- 收款码图片 `show-menu-by-longpress` → 顾客**长按 → 识别图中二维码 → 直接付款**
- 两个按钮：「我已经付款了」（认领后跳订单详情）、「稍后付款」（关闭弹层跳订单详情）
- 没配收款码时弹层显示「请到柜台付款」

`pay` 页保留，用于订单列表里「去付款」的二次进入。

配套：`orderService.createOrder` 返回值补 `shortCode`（弹层要立刻显示对账码）。

### 18.2 桌号改下拉 A1–A9

`pages/checkout` 桌号由输入框改成 `picker`：

- 默认选项 `A1`–`A9`
- 扫桌面码带入其它桌号（如 `A12`）时，自动补进选项并按数字排序
- `tableFromScan` 标记来源，提示「扫码已带入 / 点击选择」

### 18.3 收款码直接上传

`pages/merchant-settings` 的「线下收款码」新增 **上传收款码图片** 按钮：

- `wx.chooseMedia` 选图/拍照 → `POST /admin/upload` → 存 `fullUrl` → 自动 `setPayment` 落库
- 保留手动粘贴 URL 的入口（兼容图床）
- 预览可点开大图

> 提醒：`wx.uploadFile` 需要微信后台配 **uploadFile 合法域名**（`https://api.lin11.top`）。

### 18.4 验证

- `createOrder` 返回 `shortCode: "017"`（本地 mock 实例实测）
- checkout / settings 页面结构、JS 语法校验通过
- 订单详情 claiming 状态、列表「待店家确认」沿用上一节改动

---

## 19. 2026-11-19 登录方式：商家密码登录 + 短信通道（阿里云）

### 19.1 现状盘点

| 角色 | 登录方式 | 是否需要用户操作 |
|---|---|---|
| 顾客 | `wx.login` 静默换 openid | **零操作**（结算时手填一个手机号做联系用） |
| 商家 | 手机号 + 验证码（开发模式下验证码直接显示） | 需要验证码 |
| 商家（已绑定微信） | `auto-login` | 零操作（打开即进接单台） |

### 19.2 新增：商家「密码登录」

`POST /api/v1/merchant/login-password {phone, password}`
→ 与 `admins.password_hash` 比对（就是网页后台那个密码），不需要短信、不需要外部服务。

小程序登录页顶部加「密码登录 / 验证码登录」切换，默认密码登录；
密码登录也进了 Nginx 严格限流档（5 次/分，burst 5）。

改密码：`ADMIN_PASSWORD='新密码' node scripts/set-admin-password.js admin`
（网页后台与小程序商家端共用一个密码）

### 19.3 短信通道（阿里云，写好待配置）

`server/src/services/sms.js`：手写阿里云 RPC 签名（HMAC-SHA1，不依赖 SDK），
`SMS_PROVIDER=aliyun` + 四项配置齐全才真的发；否则维持开发模式返回 `devCode`。

配置项（`.env`）：

```ini
SMS_PROVIDER=aliyun
SMS_ACCESS_KEY_ID=...
SMS_ACCESS_KEY_SECRET=...
SMS_SIGN_NAME=沙茶面            # 阿里云审核通过的签名
SMS_TEMPLATE_CODE=SMS_123456    # 模板内容需含 ${code}
SMS_TEMPLATE_PARAM_NAME=code
SMS_REGION=cn-hangzhou
```

注意：阿里云对**业务失败也返回 HTTP 200**，必须看响应里的 `Code`（`OK` 才算成功）；
发送失败时接口返回 502，且**不会**把验证码回给前端。

> 未验证项：没有真实 AccessKey，签名/模板也没申请，所以只验证到「未配置时回退开发模式」。
> 配好后先点一次「获取验证码」，看短信是否收到，再跑 `e2e-merchant`。

### 19.4 微信手机号快速验证组件（暂不可用）

顾客结算时想「一键用微信手机号」需要 `getPhoneNumber` 组件，前提是**小程序主体已认证**
（个体户/企业营业执照），并按次计费（约 0.03 元/次）。当前是个人未认证主体，用不了。

---

## 20. 2026-11-19 全天：从本机搬到阿里云 + 商家端重构 + 测试体系

### 20.1 这一天做完的事（按时间顺序）

| 阶段 | 产出 |
|---|---|
| 接手 & 复核 | 克隆仓库，本机跑通 88 + 27 后端回归，写进度复核报告 |
| 上云 | `deploy/deploy.sh`（跨发行版/幂等/SELinux/限流/证书保活）、备份脚本、部署手册 |
| 服务器落地 | 阿里云 ECS（Alibaba Cloud Linux 3 / 2C2G）、MySQL 8、Node 24、PM2、Nginx |
| 域名与证书 | Cloudflare `api` 改 A 记录（灰云）→ Let's Encrypt 证书 + 301 + 自动续期 |
| 登录体系 | 商家「手机号+密码」、验证码走企业微信群（免短信）、商家自己改密码、账号统一开通脚本 |
| 商家端 | 独立三页（接单/菜品/设置）、菜品自助上传、一键「已收款·开工」、新单振动+响铃、入口直达 |
| 顾客端 | 下单即弹收款码、桌号 A1–A9、手机号记住、收款码「保存→扫一扫」兜底、隐私政策页 |
| 质量 | 新增 `e2e-edge.js`（74 项边界/安全）、`ui-smoke.js`（41 项界面冒烟）、web 隐私政策页 |
| 发布 | 体验版 **1.0.1** 上传（678.7 KB） |

### 20.2 关键数据

- 后端回归：**88 + 27 + 74 = 189 项全绿**（在服务器上跑，Node 24.22.3 / MySQL 8.0.46）
- 界面冒烟：**41 项全绿**（开发者工具自动化，9 张截图在 `automation/shots/`）
- 线上：`https://api.lin11.top`（证书 `verify=0`，TLS 1.2/1.3，HTTP→HTTPS 301）
- 数据库：10 张表；备份每天 03:10，保留 14 天

### 20.3 遇到的坑（都已修，细节见各节）

1. 原部署脚本是 **CRLF**，Linux 上 `set -euo pipefail` 直接报错
2. 只支持 apt，阿里云默认镜像是 **RHEL 系**（dnf）
3. 上传包里带了本机 `server/.env`（`DB_USER=root`）→ initDb 连错库；现在先验证 `.env` 能否连库
4. AppStream 的 nodejs 带 epoch，把 NodeSource 的 24 盖成 20.20.2 → 改官方 tarball
5. 重跑部署会把 certbot 加的 443 冲掉 → 检测到证书就 `certbot install` 装回
6. 限流 20 次/分太紧，店内顾客共用出口 IP 会被误伤 → 拆成 60 次/分（登录）与 5 次/分（验证码）
7. `bind-phone` 把手机号写死 `13800138000` → 改为 501，用户手填走 `/auth/phone`
8. 付款后订单详情仍显示「去付款」→ `claiming` 不再算 needPay，改提示「已通知店家」
9. 接单台把长提示塞进固定操作条，按钮被挤成一个字「取」→ 提示移到正文卡片
10. 企业微信对无效 webhook 返回 HTTP 200 + `errcode`，只看状态码会误报成功 → 解析 `errcode`
11. 移动端自动化：`cli.bat auto` 卡住是 IDE 有残留窗口（先 `cli quit`）；模拟器请求被拦是
    `project.private.config.json` 的 `urlCheck`

### 20.4 现在的阻塞：不是技术，是资质

- 小程序**主体是个人、未认证** → 「餐饮服务 > 点餐」类目要求个体户/企业 + 《食品经营许可证》
- 因此**正式发布走不通**，当前只能用体验版（限 15 名体验成员）
- 代码本身已具备发布条件：域名、证书、隐私指引填报稿、备份、日志、限流、回归全就绪

### 20.5 下一步（按优先级）

1. 办个体工商户执照 → 小程序主体变更 → 选类目 → 提审
2. 换实拍菜品图、上传真实收款码、打印桌贴码
3. 需要「无感支付」时接微信支付（`wx.requestPayment`，回调验签代码已就绪）

### 20.6 数据安全：哪些操作会动你的菜品数据（2026-11-19 补）

商家开始真实上架菜品后，最怕「部署一次把菜价打回原样」。核查结果与处置：

| 动作 | 会不会动数据 | 说明 |
|---|---|---|
| 上传/发布小程序版本（体验版→正式版） | **不动** | 小程序只是客户端，菜品/订单/图片都在 ECS 的 MySQL 里 |
| 重新部署（`deploy.sh`） | **以前会**，现在不会 | 旧脚本每次都跑 `db:init`，而 seed 对 id 1–8 是 `ON DUPLICATE KEY UPDATE name/price/image/status...` → 会把商家改过的这 8 个菜打回种子值。现已改为**只在全新库时灌种子**（判据：`admins` 表是否存在），日志会打印「数据库已初始化 → 跳过 initDb」 |
| 手工 `npm run db:init` | **会** | 仍会覆盖 id 1–8 的名称/价格/图片/状态（库存和销量不覆盖）。`initDb.js` 现在会先告警；只想升级表结构请用 `npm run db:migrate` |
| `npm run db:migrate` | 不动 | 只加列/改枚举，幂等 |

**菜品图片存在哪**：`/srv/food/server/uploads/YYYYMM/`，数据库里存的是完整 URL
（`PUBLIC_BASE` + 路径）。**将来换域名**要批量替换 `dishes.image` 里的前缀，否则图片挂掉。

**备份**：`/var/backups/shacha/`，每天 03:10，保留 14 天，`.sql.gz` + 一份 `.env`。
恢复：`gunzip -c <备份> | mysql -u foodapp -p food_order`。

**主体变更的影响**：走「主体变更」保留同一 AppID → 顾客 openid 不变，历史订单/积分都在；
若**重新注册新小程序（新 AppID）** → 顾客 openid 变了，老顾客看不到自己以前的订单
（商家端按手机号登录不受影响，菜品与订单记录本身都在库里）。
