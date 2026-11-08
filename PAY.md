# 支付与会员接入说明

## 一、当前状态

- 默认使用**模拟支付**：调用 POST /api/v1/orders/:id/pay 后直接把订单标记为已支付，并赠送积分。
- 已内置**微信支付 API v3（JSAPI）**代码：只要在 server/.env 填好商户参数，同一接口会自动改为返回小程序支付参数，前端自动调起 wx.requestPayment。

---

## 二、真实微信支付需要的配置

在 server/.env 中填写：

~~~
WX_APPID=小程序AppID
WX_APP_SECRET=小程序AppSecret

WXPAY_MCHID=商户号
WXPAY_SERIAL_NO=商户API证书序列号
WXPAY_APIV3_KEY=APIv3密钥（32位）
WXPAY_PRIVATE_KEY_PATH=F:/path/to/apiclient_key.pem
# 或直接填 PEM：WXPAY_PRIVATE_KEY=-----BEGIN PRIVATE KEY-----\n...
WXPAY_NOTIFY_URL=https://your-domain.com/api/v1/pay/notify
~~~

### 商户平台需要做的事
1. 开通微信支付，绑定小程序 AppID。
2. 账户中心 -> API安全 -> 申请 API 证书，下载 apiclient_key.pem。
3. 账户中心 -> API安全 -> 设置 APIv3 密钥（32 位）。
4. 产品中心 -> 开发配置 -> 支付回调地址填 https://你的域名/api/v1/pay/notify（必须公网 HTTPS）。
5. 小程序后台 -> 开发管理 -> 服务器域名：把后端域名加入 request 合法域名。

### 代码位置
- server/src/services/wxpay.js：下单签名、JSAPI 支付参数、code2session、回调解密
- server/src/controllers/orderController.js：pay 与 notify
- miniprogram/pages/checkout/index.js、pages/order-detail/index.js：拿到 payParams 后调 wx.requestPayment

### 回调
POST /api/v1/pay/notify 已实现：
- 用 APIv3 密钥做 AES-256-GCM 解密
- 按 out_trade_no 找到订单，标记已支付并赠送积分
- 返回 {"code":"SUCCESS","message":"ok"}

**上线前必须补**：校验回调请求头 Wechatpay-Signature 的签名（当前仅解密，未验签）。生产环境请使用微信支付平台证书验签，否则存在伪造回调风险。

---

## 三、会员体系（已实现）

### 规则
| 等级 | 所需积分 | 折扣 |
|---|---|---|
| 普通会员 | 0 | 无 |
| 银卡会员 | 500 | 98 折 |
| 金卡会员 | 2000 | 95 折 |

- 每支付 1 元得 1 积分（向下取整，至少 1 分）
- 积分在订单支付成功时发放，记录到 points_log
- 下单时按当前等级自动计算会员优惠（只对商品金额打折，不含配送费）
- 订单详情显示本单获得积分；个人中心显示积分/等级/升级进度；积分明细页可查记录

### 接口
- GET /api/v1/member/summary：积分、等级、折扣、下一等级
- GET /api/v1/member/points：积分流水

### 数据库
- users.points、users.level、users.total_spent
- orders.discount_amount、orders.points_earned、orders.address_text
- points_log

迁移脚本：server/scripts/migrate.js（对已有库执行 node scripts/migrate.js；新库直接用 schema.sql）。

---

## 四、真机预览

1. 启动后端，确认手机与电脑在同一 Wi-Fi。
2. 把 miniprogram/utils/config.js 的 BASE_URL 改成电脑局域网地址，例如：
   ~~~
   BASE_URL: 'http://192.168.19.152:3000/api/v1'
   ~~~
   （用 ipconfig 查看当前 IPv4 地址）
3. 微信开发者工具 -> 详情 -> 本地设置 -> 勾选「不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书」。
4. 点「预览」，手机扫码；手机需与电脑同网段。
5. 如果连不上：检查 Windows 防火墙是否放行 3000 端口，或临时关闭防火墙测试。

> 正式发布必须使用已备案的 HTTPS 域名，并在微信后台配置 request 合法域名。
