const CART_KEY = 'cart';

function load() {
  try {
    return wx.getStorageSync(CART_KEY) || [];
  } catch (e) {
    return [];
  }
}

let cart = load();

function save() {
  wx.setStorageSync(CART_KEY, cart);
}

function items() { return cart; }

function add(dish, spec, qty) {
  qty = qty || 1;
  const key = dish.id + '::' + (spec || '');
  const found = cart.find(i => i.key === key);
  if (found) {
    found.qty += qty;
  } else {
    cart.push({
      key,
      dishId: dish.id,
      name: dish.name,
      image: dish.image,
      price: dish.price,
      spec: spec || '',
      qty
    });
  }
  save();
  return cart;
}

function specPrice(dish, spec) {
  if (!spec || !dish.specs) return 0;
  for (const s of dish.specs) {
    const opt = (s.options || []).find(o => o.name === spec);
    if (opt) return opt.priceDelta || 0;
  }
  return 0;
}

function updateQty(key, qty) {
  const item = cart.find(i => i.key === key);
  if (item) {
    item.qty = qty;
    if (item.qty <= 0) remove(key);
  }
  save();
}

function remove(key) {
  cart = cart.filter(i => i.key !== key);
  save();
}

function clear() {
  cart = [];
  save();
}

function total() {
  return cart.reduce((s, i) => s + i.price * i.qty, 0);
}

function count() {
  return cart.reduce((s, i) => s + i.qty, 0);
}

module.exports = { items, add, updateQty, remove, clear, total, count, load };
