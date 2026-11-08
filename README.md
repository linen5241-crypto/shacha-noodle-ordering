# 沙茶面点单小程序

> GitHub 私有仓库：https://github.com/linen5241-crypto/shacha-noodle-ordering

参考古茗点单流程与绿色主题的沙茶面外卖/自取点单系统。

## 代码位置（本文件夹）

- F:\desktop\小程序\miniprogram：微信原生小程序
- F:\desktop\小程序\server：Node.js + Express + MySQL 后端
- F:\desktop\小程序\admin：React + Vite 商家后台

## 文档索引（本文件夹）

- 项目文档.md：完整项目文档（总览、架构、功能、部署、测试、进度）
- api.md：API 契约
- PAY.md：支付、会员、真机预览
- MERCHANT.md：商家收款与订单提醒
- HANDOFF.md：进度与续做记录
- miniprogram-README.md：小程序模块说明
- server-README.md：后端模块说明
- admin-README.md：后台模块说明
- miniprogram-images-README.md：图片资源说明

## 快速启动

### 后端
~~~
cd server
npm install
cp .env.example .env
npm run db:init
npm run dev
~~~
端口 3000，健康检查 http://localhost:3000/health

### 商家后台
~~~
cd admin
npm install
npm run dev
~~~
端口 5173，默认账号 admin / admin123

### 小程序
1. 微信开发者工具导入 F:\desktop\小程序\miniprogram
2. 修改 miniprogram/utils/config.js 的 BASE_URL
3. 编译运行

## 真机预览
- BASE_URL 改为电脑局域网 IP，例如 http://192.168.19.152:3000/api/v1
- 开发者工具 → 详情 → 本地设置 → 勾选「不校验合法域名」
- 手机与电脑同一 Wi-Fi

## 支付与会员
见 PAY.md。

## 商家收款与订单提醒
见 MERCHANT.md。

## 当前状态
双端流程（配送/自取）、取消、会员积分、支付接入代码、UI 优化均已完成并通过自动化回归；真实微信支付待商户资质与回调验签。
