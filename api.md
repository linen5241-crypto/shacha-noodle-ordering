# 点餐小程序 API 契约 (v1)

Base URL: `https://<domain>/api/v1`
鉴权：`Authorization: Bearer <jwt>`（小程序用户端与商家端分别签发，payload 含 role: user|admin）

## 通用
- 响应：`{ code: 0, data, message }`；错误 `{ code: 非0, message }`
- 分页：`?page=1&pageSize=20`，返回 `{ list, total }`

## 认证 Auth
- POST /auth/wx-login  body:{code}  -> { token, user:{id,nickname,avatar,phone} }
- POST /auth/bind-phone body:{code}  -> { phone }
- GET  /auth/me -> user
- POST /admin/login body:{username,password} -> { token, admin:{id,username} }

## 门店 Store
- GET /store -> { id,name,phone,address,openTime,closeTime,deliveryFee,minOrderAmount,deliveryEnabled,pickupEnabled }

## 分类 & 菜品
- GET /categories -> [{id,name,sort}]
- GET /dishes?categoryId=&keyword= -> [{id,name,price,image,description,categoryId,specs:[{name,options:[{name,priceDelta}]}],stock,sales,status}]
- (admin) POST /admin/categories  body:{name,sort}
- (admin) PUT  /admin/categories/:id
- (admin) DELETE /admin/categories/:id
- (admin) POST /admin/dishes  body:{name,price,image,description,categoryId,specs,stock,status}
- (admin) PUT  /admin/dishes/:id
- (admin) DELETE /admin/dishes/:id
- (admin) PATCH /admin/dishes/:id/status body:{status}

## 地址 Address
- GET    /addresses -> list
- POST   /addresses body:{name,phone,address,detail,isDefault}
- PUT    /addresses/:id
- DELETE /addresses/:id

## 订单 Order
- POST /orders body:{ items:[{dishId,spec,qty,remark,price}], fulfillmentType:dinein|delivery|pickup, tableNo?, addressId?, pickupTime?, remark?, phone? } -> { orderId, orderNo, fulfillmentType, tableNo, totalAmount, deliveryFee, status:pending }
  - `dinein`（堂食，默认）：必须传 `tableNo`；不收配送费；不需要地址
  - `delivery`（外卖配送）：必须传 `addressId`；收配送费；按商品金额校验起送价
  - pickup（打包自提）：已开放，由 utils/config.js 的 ENABLE_PICKUP 控制是否展示
- 手机号规则：dinein 不需要（可不传）；pickup / delivery 必填且必须是 11 位（/^1[3-9]\d{9}$/），
  服务端 orders.phone 列已改为可空
- GET  /orders?status= -> [{orderId,orderNo,fulfillmentType,tableNo,totalAmount,status,createdAt,itemsCount}]
- GET  /orders/:id -> detail (含 items、tableNo)
- POST /orders/:id/cancel
- POST /orders/:id/pay  (模拟支付) -> { success:true, status:paid }
- (admin) GET  /admin/orders?status=&page= -> list（含 fulfillmentType、tableNo）
- (admin) GET  /admin/orders/:id -> detail
- (admin) PUT  /admin/orders/:id/status body:{status}  // accepted|preparing|ready|delivering|completed|cancelled
- (admin) GET  /admin/stats -> { todayOrders, todayRevenue, pendingCount }

## 状态流转
pending(待支付) -> paid(已支付/待接单) -> accepted(已接单) -> preparing(制作中) -> ready(待取餐/待配送) -> delivering(配送中) -> completed(已完成)
任意未完成状态可 -> cancelled

## 数据库表
users, admins, store, categories, dishes, addresses, orders, order_items
