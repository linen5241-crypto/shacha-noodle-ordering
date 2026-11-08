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
