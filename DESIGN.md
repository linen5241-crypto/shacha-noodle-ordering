# DESIGN.md — 沙茶面点单 · 设计系统

> v2，2026-11-08。方向：**暖纸底 + 暖墨文字 + 古铜色点缀**。
> 所有页面样式必须从 `miniprogram/app.wxss` 的 token 取值，不要在页面里写死颜色。

## 1. 为什么是这套颜色

参考古茗的**结构与信息密度**（分类侧栏、胶囊控件、卡片分层、底部固定条），
但**不照抄它的配色**。

选色过程：用 taste-skill 的调色板生成器按 `place`（餐饮）出方案，取第一个
`paper-grey-brass`（暖石底 + 黄铜），再为手机屏幕调整明度和层级。

理由：沙茶面是暖食（汤底、花生酱、香料），暖色调比冷绿更贴合品类；
也避免做成市面上千篇一律的绿色外卖 App。

## 2. 颜色

| Token | 值 | 用途 |
|---|---|---|
| `--paper` | `#F7F4EC` | 页面底色（暖纸） |
| `--surface` | `#FFFFFF` | 卡片、顶栏、底栏 |
| `--surface-2` | `#F2EEE4` | 内嵌填充（搜索框、输入框、次级按钮） |
| `--line` | `#E7E1D3` | 分隔线、描边 |
| `--line-2` | `#F2EDE2` | 极浅分隔 |
| `--ink` | `#1C1A15` | 主文字、主按钮底色 |
| `--ink-2` | `#55514A` | 次要文字 |
| `--ink-3` | `#7A756B` | 辅助说明（≥4.5:1，可做正文） |
| `--ink-4` | `#ADA79A` | 占位、装饰性线条（不可承载正文） |
| `--accent` | `#B87500` | 古铜点缀：选中态、tab 下划线、图标容器 |
| `--accent-deep` | `#8F5A00` | 承载白字的按钮/徽章（≥6:1） |
| `--accent-ink` | `#6B4300` | 会员卡渐变的深端 |
| `--accent-soft` | `#FCF2E0` | 点缀浅底（标签、选中背景） |
| `--accent-line` | `#EBD3A8` | 点缀描边 |
| `--price` | `#B4472A` | 金额、危险操作（赤陶色） |
| `--warn` / `--warn-soft` | `#B26A00` / `#FBF0DC` | 待处理状态 |
| `--info` / `--info-soft` | `#2F6E7E` / `#E7F0F2` | 配送中、已支付 |

**对比度规则**：
- 白字只能压在 `--ink`、`--accent-deep`、`--accent-ink`、`--price` 上。
- **不要**在 `--accent` (#B87500) 上放白字——只有约 4:1，不达标。`--accent` 仅用于纯图形（图标容器、下划线）和浅色底。
- 彩色底上的次要文字用该色系的半透明白，不要用灰色。

## 3. 字号 / 圆角 / 间距

- 字号：`--fs-xs` 22 · `--fs-sm` 24 · `--fs-md` 28（正文）· `--fs-lg` 32 · `--fs-xl` 40 · `--fs-2xl` 52
- 圆角：`--r-sm` 8（标签）· `--r-md` 16（输入/图片）· `--r-lg` 20（卡片）· `--r-xl` 28（弹窗）· `--r-pill` 999（胶囊）
- 间距：`--sp-1` 8 · `--sp-2` 12 · `--sp-3` 16 · `--sp-4` 24 · `--sp-5` 32 · `--sp-6` 40
- 卡片间距 `--sp-3`，卡片内边距 `--sp-4`

## 4. 图标

**禁止用 emoji 当图标**（craft floor 明确要求图标是一套绘制资源）。

图标是自绘的线性图标，生成脚本见 `automation/make-icons.ps1`：

| 文件 | 用途 |
|---|---|
| `images/home.png` / `order.png` / `profile.png`（+ `-active`） | tabBar，81×81 |
| `images/icons/search.png` | 搜索框 |
| `images/icons/close.png` | 清空搜索、删除 |
| `images/icons/cart.png` / `cart-white.png` | 空购物车 / 悬浮购物车（深底用白色） |
| `images/icons/pin.png` | 地址空状态 |
| `images/icons/box.png` / `store.png` | 外卖 / 自取 |
| `images/icons/chevron.png` | 列表箭头 |

**关键坑**：微信 WXSS 的 `background-image` **不支持本地文件路径**，只认网络地址或 base64。
所以图标必须用 `<image class="ic" src="/images/icons/xxx.png" mode="aspectFit" />`，
不要在 WXSS 里写 `url('/images/...')`（会静默不显示）。

## 5. 通用组件类（在 app.wxss）

- 按钮：`.btn-primary`（墨色实心）· `.btn-ghost` · `.btn-danger`
- 容器：`.card` · `.action-bar` · `.bar-spacer`
- 标签：`.chip` + `.chip-brand` `.chip-warn` `.chip-price` `.chip-line`
- 控件：`.segmented`（点单/外送）· `.type-btn`（结算页取餐方式）· `.spec-opt`
- 状态：`.status` + `.status-pending|unpaid|paid|accepted|preparing|ready|delivering|completed|cancelled|refund_pending`
- 弹窗：`.modal-mask` + `.spec-modal`（底部抽屉）/ `.confirm-modal`（居中）
- 数量：`.qty-ctrl` `.qty-btn` `.qty-num`

## 6. 明确不做的事

- 卡片/list 上不加彩色左竖条或右边框（用字重、留白、底色表达层级）。
- 不用 emoji 当图标。
- 不用大面积饱和色铺底；点缀色只出现在需要引导的地方。
- 金额一律 `font-variant-numeric: tabular-nums`。
- 可点区域 ≥88rpx；底部固定元素加 `env(safe-area-inset-bottom)`。

## 7. 已知缺口

- **没有真实菜品照片**。`dishes.image` 目前指向 `images/dishes/` 下的占位示意图
  （公开图库素材，非本店实拍），来源与替换方法见 `miniprogram/images/README.md`。
- tabBar 只有 3 个（点单/订单/我的），没有独立的营销首页。
- 营销图是轮播占位，没有点击跳转目标。
