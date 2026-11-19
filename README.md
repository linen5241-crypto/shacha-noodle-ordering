# 沙茶面点单系统

单店微信小程序点餐系统：**顾客扫码点单 + 商家小程序接单 + 网页后台管理**。
不依赖在线支付，顾客扫码付款、商家确认收款，因此**没有营业执照也能先跑起来**。

- 仓库：<https://github.com/linen5241-crypto/shacha-noodle-ordering>
- 线上 API：<https://api.lin11.top/api/v1>
- 商家后台：<https://api.lin11.top/>（与 API 同端口）

---

## 目录

- [1. 这是什么](#1-这是什么)
- [2. 功能一览](#2-功能一览)
- [3. 技术架构](#3-技术架构)
- [4. 目录结构](#4-目录结构)
- [5. 快速开始（本机）](#5-快速开始本机)
- [6. 部署上线](#6-部署上线)
- [7. 数据库](#7-数据库)
- [8. 关键业务流程](#8-关键业务流程)
- [9. 测试](#9-测试)
- [10. 当前状态与已知问题](#10-当前状态与已知问题)
- [11. 文档索引](#11-文档索引)

---

## 1. 这是什么

一家沙茶面小店的数字化点单工具，解决三件事：

1. **顾客坐下扫码就能点**，不用排队喊人，不用纸质菜单
2. **店主在手机上接单**，新订单推到企业微信，一键确认
3. **老板能在网页上改菜单**、上下架、暂停接单

### 为什么不做在线支付

微信支付要求：**服务商进件 → 小程序认证 → 餐饮类目审核**，个人/无执照基本走不通，
家宽也无法作为 ICP 备案的接入主体。所以第一版做成：

```
顾客下单 → 付款页展示收款码（长按识别）→ 顾客付款并备注对账码
        → 点「我已付款」→ 商家核对到账后「确认收款」→ 进入制作
```

资质到位后，把 `/orders/:id/pay` 接上真实微信支付即可，前端几乎不用改。

---

## 2. 功能一览

### 2.1 顾客端（小程序）

| 功能 | 说明 |
|---|---|
| 点单 | 分类侧栏 + 菜品卡片 + 搜索；堂食/外送切换 |
| 规格选择 | 面条类型、份量、辣度等多组规格，带加价 |
| 购物车 | 增删改数量、清空、金额实时计算 |
| 结算 | **堂食默认**（需填桌号，扫码可自动带入）/ 外卖配送（需地址、校验起送价） |
| 付款 | 展示应付金额 + 对账码 + 商家收款码，**长按识别付款** |
| 订单 | 列表 + 详情；状态跟踪；取消订单 |
| 会员 | 积分、等级折扣、升级进度条、积分明细 |
| 地址 | 增删改查、设为默认 |
| 暂停接单 | 门店暂停时弹窗提示 + 常驻提示条 |

### 2.2 商家端

**A. 小程序内（`pages/merchant-*`）**

- 手机号 + 验证码登录，绑定微信后免登录
- 接单台：今日订单/待接单/营业额、四个状态标签
- 订单卡片：**堂食显示大字桌号**、外卖显示类型、顾客已付款标记
- 状态推进：待收款 → 待接单 → 制作中 → 待取餐 → 已完成
- **暂停接单开关**

**B. 网页后台（`admin/`，响应式，手机可用）**

- 概览：今日订单、营业额、待接单数
- 菜品管理：新增/编辑/上下架/删除
- 分类管理：增删、显示各分类菜品数
- 订单管理：列表、详情、改状态、确认收款
- 门店设置：收款码、付款提示、暂停接单

### 2.3 通知

- **企业微信/钉钉/飞书群机器人**：新订单实时推送（含对账码、下单时间、类型、桌号、金额、电话、商品、备注）
- **PushPlus**：可选，推到微信
- 网页后台：桌面通知 + 提示音 + 未读角标

---

## 3. 技术架构

```
┌─────────────────┐   ┌──────────────────┐   ┌─────────────────┐
│  顾客（微信）    │   │ 店主（微信）      │   │ 店主（浏览器）   │
│  小程序          │   │ 小程序商家模式    │   │ 商家后台 React  │
└────────┬────────┘   └────────┬─────────┘   └────────┬────────┘
         │                     │                      │
         └─────────────────────┼──────────────────────┘
                               ▼
                    ┌──────────────────────┐
                    │  Nginx / Cloudflare  │  HTTPS
                    └──────────┬───────────┘
                               ▼
                    ┌──────────────────────┐
                    │ Node 24 + Express 4  │  :3000
                    │  · REST API          │
                    │  · 商家后台静态托管   │
                    └──────────┬───────────┘
                               ▼
                    ┌──────────────────────┐
                    │ MySQL / MariaDB      │
                    │ 10 张表              │
                    └──────────────────────┘
                               │
                    新订单 ─────┴──▶ 企业微信群机器人
```

**技术选型**

| 层 | 技术 |
|---|---|
| 小程序 | 微信原生（WXML/WXSS/JS），无框架 |
| 后端 | Node.js 24、Express 4、mysql2、JWT、bcryptjs |
| 数据库 | MySQL 8 / MariaDB 11.4 |
| 后台 | React 18 + Vite 5 |
| 鉴权 | JWT，role 分 `user` / `admin` |
| 公网 | **阿里云 ECS 59.110.41.32 + Nginx + Let's Encrypt**（已上线，不再依赖 Cloudflare 隧道） |

---

## 4. 目录结构

```
.
├── miniprogram/            微信小程序
│   ├── pages/
│   │   ├── home/           点单页
│   │   ├── cart/           购物车
│   │   ├── checkout/       结算
│   │   ├── pay/            付款（收款码 + 对账码）
│   │   ├── orders/         订单列表
│   │   ├── order-detail/   订单详情
│   │   ├── address-list/   地址列表
│   │   ├── address-edit/   地址编辑
│   │   ├── profile/       我的
│   │   ├── points/         积分明细
│   │   ├── merchant-login/ 商家登录
│   │   └── merchant-orders/接单台
│   ├── utils/              api / auth / cart / config / merchant / fulfillment
│   └── images/             菜品图、banner、图标、收款码
│
├── server/                 后端
│   ├── src/
│   │   ├── controllers/    auth / store / category / dish / order / member / admin / merchant
│   │   ├── routes/         同上（+ addresses）
│   │   ├── services/       orderService / memberService / merchantNotify / wxpay / wxAuth
│   │   └── middleware/     auth（verifyUser / verifyAdmin / optionalAuth）
│   ├── sql/               schema.sql / seed.sql
│   └── scripts/           initDb / migrate / e2e-api / e2e-merchant / test-notify-signature
│
├── admin/                 商家后台（React）
├── automation/            小程序端到端测试（miniprogram-automator）
├── deploy/                云服务器部署脚本
├── start-local.ps1        本机启动（MariaDB + API）
├── run-stack.ps1          后台常驻（+ Cloudflare 隧道，写入日志）
├── install-autostart.ps1  注册/卸载登录自启
└── setup-tunnel.ps1       建 Cloudflare 命名隧道并绑域名
```

---

## 5. 快速开始（本机）

### 5.1 准备

- Node.js ≥ 20（推荐 24）
- MySQL 8 或 MariaDB 11
- 微信开发者工具

### 5.2 后端

```bash
cd server
npm install
cp .env.example .env        # 填数据库密码、JWT_SECRET、WX_APP_SECRET 等
npm run db:init             # 建表 + 种子数据
npm run db:migrate          # 增量迁移（可重复执行）
npm run dev                 # 或 npm start
```

健康检查：<http://localhost:3000/api/v1/health>

### 5.3 商家后台

```bash
cd admin
npm install
npm run dev      # 开发：http://localhost:5173
npm run build    # 产物到 admin/dist，后端会自动托管
```

默认账号 `admin / admin123` —— **上线前必须改**。

### 5.4 小程序

1. 微信开发者工具导入 `miniprogram/`
2. 填写自己的 AppID
3. `miniprogram/utils/config.js` 配置后端地址：
   - `PROD_URL`：线上域名
   - `USE_PUBLIC_FOR_ALL = true` 时所有环境统一走线上地址
   - 临时调试可填 `API_OVERRIDE` 直连本机
4. 本地调试需勾选「不校验合法域名、HTTPS 证书」

### 5.5 一键启动（Windows）

```powershell
powershell -ExecutionPolicy Bypass -File .\start-local.ps1
```

---

## 6. 部署上线

详见 **[DEPLOY.md](DEPLOY.md)**，分三个阶段：

| 阶段 | 场景 |
|---|---|
| 一 | 本机临时运行（API + 后台同端口） |
| 二 | 迁移到另一台电脑 |
| 三 | 云服务器 + 备案域名 + HTTPS |

云服务器一键部署（跨发行版、幂等，含 Nginx / PM2 / 备份 / HTTPS / SELinux 处理）：

```bash
DOMAIN=api.lin11.top WX_APP_SECRET='...' LETSENCRYPT_EMAIL='...' bash deploy/deploy.sh
```

支持 Ubuntu / Debian（apt）与 Alibaba Cloud Linux / CentOS / Rocky / Alma（dnf）。
详细步骤、验收清单与故障排查见 **[deploy/README.md](deploy/README.md)**。

公网隧道（无公网 IP 时）：

```powershell
powershell -ExecutionPolicy Bypass -File .\setup-tunnel.ps1
```

---

## 7. 数据库

| 表 | 说明 |
|---|---|
| `users` | 顾客（openid、手机号、积分、等级） |
| `admins` | 商家账号（用户名、密码、手机号、绑定 openid） |
| `login_codes` | 商家登录验证码（5 分钟、一次性） |
| `store` | 门店（营业时间、配送费、起送价、**暂停接单**、**收款码**） |
| `categories` | 分类 |
| `dishes` | 菜品（价格、图片、规格 JSON、库存、销量、上下架） |
| `addresses` | 收货地址 |
| `orders` | 订单（履约类型、**桌号**、**对账码**、金额、状态、收款状态） |
| `order_items` | 订单明细（含规格快照） |
| `points_log` | 积分流水 |

订单状态流转：

```
pending(待支付) → paid(待接单) → accepted(已接单) → preparing(制作中)
                → ready(待取餐) → delivering(配送中) → completed(已完成)
任意未完成状态 → cancelled
```

收款状态（线下收款流程）：

```
unpaid(待付款) → claiming(顾客已声称付款) → paid(商家确认收款)
                                    ↘ refund_pending(退款处理中)
```

---

## 8. 关键业务流程

### 8.1 下单（堂食）

```
选菜 → 加购（选规格）→ 购物车 → 结算
  · 履约方式默认堂食，必填桌号（扫码进入可自动带入 ?table=A12）
  · 手机号必填
提交 → 生成订单（pay_status = unpaid）
     → 校验：门店是否暂停接单、库存、起送价（仅配送）
     → 扣库存、加销量（同一事务）
     → 推送企业微信
```

### 8.2 线下收款

```
付款页：应付金额 + 对账码（当日 3 位序号）+ 收款码
  · 顾客用同一台手机，所以是「长按识别」而不是「扫码」
  · 对账码可选填，主依据是桌号 + 金额 + 「我已付款」标记
顾客点「我已付款」→ claiming
商家在接单台「待收款」核对 → 确认收款 → paid，发积分
```

### 8.3 商家登录

```
手机号 + 验证码 → 绑定当前微信 openid → 签发 admin JWT
下次打开 → wx.login 的 code 换 openid → 命中则免登录
```

⚠️ 未配置 `WX_APP_SECRET` 时 openid 是假的，免登录失效。

---

## 9. 测试

### 9.1 后端：一条命令

```bash
cd server && npm test
```

`npm test` = 验签 7 + api 88 + 商家 27 + 边界/安全 74 = **196 项**。

三个 e2e 套件现在**自带受控服务**（`scripts/_test-env.js`）：不用再手工
`PORT=3100 MOCK_OPENID=1 node src/index.js`，也不用担心本机 `.env` 或数据库里
配了推送通道会把断言弄挂——子进程的推送/短信变量被显式置空，库里的配置也会被清掉，
跑完自动结束，不留孤儿进程。

单独跑某一套：

```bash
cd server
node scripts/e2e-api.js         # 88
node scripts/e2e-merchant.js    # 27
node scripts/e2e-edge.js        # 74
node scripts/test-notify-signature.js   # 7
```

想指定别的后端（例如已部署的测试环境）仍可 `E2E_BASE=...`，此时不再自起服务。

### 9.2 小程序界面冒烟

```bash
# 1) 本地后端 + 小程序指向它（避免污染生产库）
cd server && PORT=3020 MOCK_OPENID=1 node src/index.js
#    把 miniprogram/utils/config.js 的 API_OVERRIDE 设为 http://127.0.0.1:3020/api/v1
#    然后在开发者工具里点一次「编译」

# 2) 跑
cd automation && node ui-smoke.js
```

**断言数会随分支变化（41 或 45）**，不是 flaky：

| 分支 | 断言数 | 说明 |
|---|---|---|
| 微信已绑定商家 → 免登录直达 | 41 | 跳过登录页那 4 条 |
| 走账号密码登录 | 45 | 多验登录页、密码模式、两个输入框、登录按钮 |

脚本带**生产库防呆闸**：运行前解析 `API_OVERRIDE`，只要不指向 `127.0.0.1`/`localhost`
就直接拒绝执行（它真的会下单并确认收款）。确实要打生产库需显式 `ALLOW_PROD=1`。

### 9.3 其它脚本

```bash
cd automation
node merchant-flow.js && node autologin-check.js   # 商家登录/绑定/免登录
node real-wx-check.js                              # 真实微信登录
```

`verify.js`（76 项）与 `offline-pay-check.js`（21 项）是早期机器上的脚本，
覆盖面已被 `ui-smoke.js` + 后端四套取代，保留仅作参考。

当前状态（2026-11-19）：**后端 196 项全绿；界面冒烟 41/45 项全绿**。

---

## 10. 当前状态与已知问题

### 10.1 已完成

- [x] 顾客端完整点单流程（下单即弹收款码、桌号 A1–A9 下拉、手机号记住）
- [x] 商家小程序独立成店（接单 / 菜品 / 设置 三页，登录后不再出现顾客界面）
- [x] 菜品自助管理（拍照上传、改价、上下架、删除）
- [x] 网页后台（响应式，手机可用）
- [x] 线下收款 + 对账码（含「保存收款码 → 扫一扫」兜底）
- [x] 暂停接单、一键「已收款·开工」/「出餐·完成」
- [x] 会员积分与等级折扣
- [x] 新单推送（企业微信群机器人；配置存数据库，换机器不丢）
- [x] 商家登录：手机号+密码 / 手机号+验证码（验证码发企业微信群，不用短信）
- [x] 真实微信登录（AppSecret 已配置）
- [x] **公网 HTTPS 上线阿里云**（`https://api.lin11.top`，Let's Encrypt 自动续期）
- [x] 每日数据库备份（03:10，保留 14 天）、日志轮转、开机自启（pm2）
- [x] 体验版 1.0.1 已上传

### 10.2 已知问题

| 问题 | 影响 | 状态 |
|---|---|---|
| **小程序主体是个人、未认证** | 「餐饮服务 > 点餐」类目要求个体户/企业 + 食品经营许可证，**正式发布过不了** | 待办执照；期间用体验版（限 15 名成员） |
| **菜品图是公开图库占位图** | 不是本店实拍 | 需替换 `miniprogram/images/dishes/` |
| **收款码需商家自传** | 未传时付款页显示「请到柜台付款」 | 商家在「设置」上传；建议同时打印桌贴码 |
| **个人收款码不支持长按识别** | 顾客要「保存图片 → 扫一扫 → 相册」 | 已做兜底；想一步到位需微信支付（要资质） |
| **没有在线支付** | 顾客需手动付款 + 商家确认收款 | 需商户号，见第 1 节 |
| **顾客手机号是手填的** | 不等于微信验证的手机号 | 一键获取需主体认证 + 手机号组件 |

### 10.3 上线前必做

- [x] 服务器迁移（阿里云 ECS）+ HTTPS + 每日备份
- [x] 替换后台默认密码（`admin` 已改，见服务器 `/root/shacha-credentials.txt`）
- [x] 重新生成并配置 `JWT_SECRET`（部署脚本随机生成）
- [x] 新单推送 / 商家验证码不再依赖短信（走企业微信群）
- [x] 填写用户隐私保护指引（披露范围见 `docs/隐私保护指引-填报稿.md`）
- [ ] **办个体工商户执照 → 小程序主体变更 → 选餐饮类目**
- [ ] 替换全部菜品图为实拍、上传真实收款码
- [ ] 打印桌贴收款码（顾客直接扫码，体验最好）

---

## 11. 文档索引

| 文档 | 内容 |
|---|---|
| **README.md**（本文） | 项目总览、架构、快速开始 |
| [DEPLOY.md](DEPLOY.md) | 三阶段部署：本机 / 迁移 / 云服务器 |
| [api.md](api.md) | REST API 契约 |
| [DESIGN.md](DESIGN.md) | 设计系统（配色、字号、组件、图标规范） |
| [HANDOFF.md](HANDOFF.md) | 开发历程、每次改动的原因与踩坑记录 |
| [PAY.md](PAY.md) | 支付、会员、真机预览（早期版本） |
| [MERCHANT.md](MERCHANT.md) | 商家收款与订单提醒（早期版本） |
| `*-README.md` | 各模块说明（早期版本） |
| `项目文档.md` | 早期完整文档，**已过时，以本文件为准** |

---

## 关于图片素材

`miniprogram/images/dishes/` 与 `images/banners/` 下的图片来自公开图库
（TheMealDB / TheCocktailDB），**只是占位示意图，不是本店实拍**。
正式营业前必须替换，来源与替换方法见 [miniprogram/images/README.md](miniprogram/images/README.md)。
