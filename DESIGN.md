# DESIGN.md — 沙茶面点单 · 设计系统

> 建立于 2026-11-08。视觉参考古茗点单：卡片化、胶囊控件、清晰的层级与充足留白。
> 所有页面样式必须从 `miniprogram/app.wxss` 的 token 取值，不要在页面里写死颜色。

## 1. 设计原则

1. **一个系统**：颜色、圆角、间距、字号只有一套，全部来自变量。
2. **信息先行**：价格、状态、数量是用户真正要扫的东西，优先给对比度和位置。
3. **克制的表达**：品牌绿只用于主操作、选中态和强调，不做大面积铺色。
4. **不编造内容**：没有真实菜品照片就用占位图，不画假食物、不写假促销话术。

## 2. 颜色

| Token | 值 | 用途 |
|---|---|---|
| `--brand` | `#00A85A` | 主操作、选中态、加购按钮 |
| `--brand-dark` | `#008C4A` | 品牌色文字（保证对比度） |
| `--brand-soft` | `#E8F7EE` | 品牌色浅底（标签、选中背景） |
| `--brand-line` | `#C9EBD8` | 品牌色描边 |
| `--ink` | `#14181D` | 主文字、价格 |
| `--ink-2` | `#4A5259` | 次要文字 |
| `--ink-3` | `#8A9098` | 辅助说明、时间 |
| `--ink-4` | `#B9BEC4` | 占位、禁用、分隔 |
| `--bg` | `#F4F6F5` | 页面底色 |
| `--surface` | `#FFFFFF` | 卡片、顶栏 |
| `--line` / `--line-2` | `#EDEFF0` / `#F6F7F8` | 分隔线 / 浅底 |
| `--price` | `#FF3B30` | 仅用于优惠价、待退款等需要警示的金额 |
| `--warn` / `--warn-soft` | `#FF9500` / `#FFF6E5` | 待处理状态、库存紧张 |
| `--info` / `--info-soft` | `#2F7BFF` / `#EAF2FF` | 已支付/配送中状态 |

> 常规菜品价格用 `--ink`（深色），**不要**用红色；红色留给「到手价」「优惠」这类真正需要强调的金额。这与古茗一致。

## 3. 字号

| Token | rpx | 用途 |
|---|---|---|
| `--fs-xs` | 22 | 标签、辅助说明 |
| `--fs-sm` | 24 | 次要文字、状态 |
| `--fs-md` | 28 | 正文、按钮 |
| `--fs-lg` | 32 | 卡片标题、区块标题 |
| `--fs-xl` | 40 | 页面主标题 |

## 4. 圆角与间距

- 圆角：`--r-sm` 8（标签）· `--r-md` 16（输入框·图片）· `--r-lg` 24（卡片）· `--r-xl` 32（弹窗）· `--r-pill` 999（胶囊按钮）
- 间距：`--sp-1` 8 · `--sp-2` 12 · `--sp-3` 16 · `--sp-4` 24 · `--sp-5` 32 · `--sp-6` 40
- 卡片间距统一 `--sp-3`，卡片内边距 `--sp-4`

## 5. 通用组件类（在 app.wxss）

- 按钮：`.btn-primary`（主）· `.btn-ghost`（次）· `.btn-danger`（破坏性操作）
- 容器：`.card` · `.action-bar`（底部固定条）· `.bar-spacer`
- 标签：`.chip` 及 `.chip-brand` `.chip-warn` `.chip-price` `.chip-line`
- 控件：`.segmented` + `.segmented-item`（自取/外卖）· `.type-btn`（结算页大双栏）· `.spec-opt`（规格胶囊）
- 状态：`.status` + `.status-pending|unpaid|paid|accepted|preparing|ready|delivering|completed|cancelled|refund_pending`
- 弹窗：`.modal-mask` + `.spec-modal`（底部抽屉）/ `.confirm-modal`（居中确认）
- 数量：`.qty-ctrl` `.qty-btn` `.qty-num`

## 6. 交互约定

- 主按钮按下 `transform: scale(0.97~0.985)`，过渡 120ms。
- 卡片点击态降透明度或轻微缩放，不用阴影跳变。
- 数字金额一律 `font-variant-numeric: tabular-nums`，保证多行右对齐。
- 可点击区域高度不小于 88rpx。
- 底部固定元素必须加 `env(safe-area-inset-bottom)`。

## 7. 已知缺口

- **没有真实菜品照片**。`dishes.image` 为空，页面回退到 `images/placeholder.png`。
  这是当前离古茗观感差距最大的一处；拿到真实菜品照后只需填 `image` 字段，无需改样式。
- tabBar 只有 3 个（点单/订单/我的）。古茗有独立的营销首页，本项目没做——因为没有真实的
  活动/促销数据，做一个假 banner 属于编造内容。
