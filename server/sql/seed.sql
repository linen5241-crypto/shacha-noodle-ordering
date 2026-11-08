INSERT INTO store (id, name, phone, address, open_time, close_time, delivery_fee, min_order_amount, delivery_enabled, pickup_enabled)
VALUES (1, '沙茶面小馆', '13800000000', '厦门市思明区沙茶面街1号', '09:00:00', '22:00:00', 4.00, 15.00, 1, 1)
ON DUPLICATE KEY UPDATE name=VALUES(name), phone=VALUES(phone), address=VALUES(address), open_time=VALUES(open_time), close_time=VALUES(close_time), delivery_fee=VALUES(delivery_fee), min_order_amount=VALUES(min_order_amount), delivery_enabled=VALUES(delivery_enabled), pickup_enabled=VALUES(pickup_enabled);

INSERT INTO categories (id, name, sort) VALUES
(1, '热销推荐', 1),
(2, '经典沙茶面', 2),
(3, '加料小食', 3),
(4, '饮品', 4)
ON DUPLICATE KEY UPDATE name=VALUES(name), sort=VALUES(sort);

INSERT INTO dishes (name, price, image, description, category_id, specs, stock, status) VALUES
('经典沙茶面', 18.00, '', '浓郁沙茶汤底，配菜丰富', 1, '[{"name":"面条","options":[{"name":"细面","priceDelta":0},{"name":"粗面","priceDelta":0},{"name":"米粉","priceDelta":0}]},{"name":"份量","options":[{"name":"标准","priceDelta":0},{"name":"大份","priceDelta":6}]},{"name":"辣度","options":[{"name":"不辣","priceDelta":0},{"name":"微辣","priceDelta":0},{"name":"中辣","priceDelta":0}]}]', 100, 'on'),
('海鲜沙茶面', 26.00, '', '鲜虾+花蛤+鱼丸', 2, '[{"name":"面条","options":[{"name":"细面","priceDelta":0},{"name":"粗面","priceDelta":0}]},{"name":"辣度","options":[{"name":"不辣","priceDelta":0},{"name":"微辣","priceDelta":0},{"name":"中辣","priceDelta":0}]}]', 80, 'on'),
('牛肉沙茶面', 22.00, '', '现切牛肉片', 2, '[{"name":"面条","options":[{"name":"细面","priceDelta":0},{"name":"米粉","priceDelta":0}]},{"name":"辣度","options":[{"name":"不辣","priceDelta":0},{"name":"微辣","priceDelta":0}]}]', 80, 'on'),
('加蛋', 3.00, '', '煎蛋/卤蛋', 3, '[]', 200, 'on'),
('加肉', 6.00, '', '牛肉片/猪肉片', 3, '[{"name":"类型","options":[{"name":"牛肉","priceDelta":0},{"name":"猪肉","priceDelta":-1}]}]', 200, 'on'),
('加海鲜', 8.00, '', '虾/花蛤', 3, '[]', 200, 'on'),
('古茗奶茶', 12.00, '', '古茗同款奶茶', 4, '[{"name":"规格","options":[{"name":"中杯","priceDelta":0},{"name":"大杯","priceDelta":3}]},{"name":"糖度","options":[{"name":"正常糖","priceDelta":0},{"name":"少糖","priceDelta":0},{"name":"无糖","priceDelta":0}]},{"name":"冰度","options":[{"name":"正常冰","priceDelta":0},{"name":"少冰","priceDelta":0},{"name":"去冰","priceDelta":0}]}]', 200, 'on'),
('柠檬水', 8.00, '', '鲜榨柠檬', 4, '[]', 200, 'on');

INSERT INTO admins (username, password_hash)
VALUES ('admin', '$2a$10$D7l9jniKJikDg8wmqM4/8.tQEgbHnAxTEh6Eu3HpyxZqIyiR50jsW')
ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash);
