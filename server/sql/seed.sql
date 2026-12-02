INSERT INTO store (id, name, phone, address, open_time, close_time, delivery_fee, min_order_amount, delivery_enabled, pickup_enabled)
VALUES (1, '沙茶面小馆', '13800000000', '厦门市思明区沙茶面街1号', '09:00:00', '22:00:00', 0.00, 15.00, 1, 1)
ON DUPLICATE KEY UPDATE name=VALUES(name), phone=VALUES(phone), address=VALUES(address), open_time=VALUES(open_time), close_time=VALUES(close_time), delivery_fee=VALUES(delivery_fee), min_order_amount=VALUES(min_order_amount), delivery_enabled=VALUES(delivery_enabled), pickup_enabled=VALUES(pickup_enabled);

-- 分类：主分类 + 加料/配料分类
-- 注意：seed 只在「全新库」时执行（deploy.sh 会判断），不会覆盖商家改过的现网分类。
INSERT INTO categories (id, name, sort) VALUES
(1, '热销推荐', 1),
(2, '经典沙茶面', 2),
(3, '加料小食', 3),
(4, '饮品', 4),
(5, '丸子类', 5),
(6, '素菜', 6),
(7, '肉类', 7),
(8, '海鲜', 8),
(9, '加面', 9),
(10, '调料', 10),
(11, '汤面分装', 11)
ON DUPLICATE KEY UPDATE name=VALUES(name), sort=VALUES(sort);

-- 显式 id + ON DUPLICATE：重复执行 db:init 不会再重复插入菜品（原先是纯 INSERT）
-- image 为占位示意图，非本店实拍；拿到真实菜品照后直接替换同名字段即可
INSERT INTO dishes (id, name, price, image, description, category_id, specs, stock, status) VALUES
(1, '经典沙茶面', 18.00, '/images/dishes/noodle-classic.jpg', '浓郁沙茶汤底，配菜丰富', 1, '[{"name":"面条","options":[{"name":"细面","priceDelta":0},{"name":"粗面","priceDelta":0},{"name":"米粉","priceDelta":0}]},{"name":"份量","options":[{"name":"标准","priceDelta":0},{"name":"大份","priceDelta":6}]},{"name":"辣度","options":[{"name":"不辣","priceDelta":0},{"name":"微辣","priceDelta":0},{"name":"中辣","priceDelta":0}]}]', 100, 'on'),
(2, '海鲜沙茶面', 26.00, '/images/dishes/noodle-seafood.jpg', '鲜虾+花蛤+鱼丸', 2, '[{"name":"面条","options":[{"name":"细面","priceDelta":0},{"name":"粗面","priceDelta":0}]},{"name":"辣度","options":[{"name":"不辣","priceDelta":0},{"name":"微辣","priceDelta":0},{"name":"中辣","priceDelta":0}]}]', 80, 'on'),
(3, '牛肉沙茶面', 22.00, '/images/dishes/noodle-beef.jpg', '现切牛肉片', 2, '[{"name":"面条","options":[{"name":"细面","priceDelta":0},{"name":"米粉","priceDelta":0}]},{"name":"辣度","options":[{"name":"不辣","priceDelta":0},{"name":"微辣","priceDelta":0}]}]', 80, 'on'),
(4, '加蛋', 3.00, '/images/dishes/egg.jpg', '煎蛋/卤蛋', 3, '[]', 200, 'on'),
(5, '加肉', 6.00, '/images/dishes/meat.jpg', '牛肉片/猪肉片', 3, '[{"name":"类型","options":[{"name":"牛肉","priceDelta":0},{"name":"猪肉","priceDelta":-1}]}]', 200, 'on'),
(6, '加海鲜', 8.00, '/images/dishes/seafood.jpg', '虾/花蛤', 3, '[]', 200, 'on'),
(7, '古茗奶茶', 12.00, '/images/dishes/milk-tea.jpg', '古茗同款奶茶', 4, '[{"name":"规格","options":[{"name":"中杯","priceDelta":0},{"name":"大杯","priceDelta":3}]},{"name":"糖度","options":[{"name":"正常糖","priceDelta":0},{"name":"少糖","priceDelta":0},{"name":"无糖","priceDelta":0}]},{"name":"冰度","options":[{"name":"正常冰","priceDelta":0},{"name":"少冰","priceDelta":0},{"name":"去冰","priceDelta":0}]}]', 200, 'on'),
(8, '柠檬水', 8.00, '/images/dishes/lemonade.jpg', '鲜榨柠檬', 4, '[]', 200, 'on')
ON DUPLICATE KEY UPDATE
  name=VALUES(name), price=VALUES(price), image=VALUES(image), description=VALUES(description),
  category_id=VALUES(category_id), specs=VALUES(specs), status=VALUES(status);

INSERT INTO admins (username, password_hash, phone, name)
VALUES ('admin', '$2a$10$D7l9jniKJikDg8wmqM4/8.tQEgbHnAxTEh6Eu3HpyxZqIyiR50jsW', '13800000000', '店主')
-- 注意：ON DUPLICATE 里**故意不更新 password_hash**。
-- 部署脚本每次都会跑 initDb，如果这里回写密码，改过的后台密码会被重置回 admin123。
-- 改密码用：node scripts/set-admin-password.js admin '新密码'
ON DUPLICATE KEY UPDATE phone=VALUES(phone), name=VALUES(name);

-- 菜品排序：按 id 回填，保证老库升级后顺序不变
UPDATE dishes SET sort_order = id WHERE sort_order = 0;
