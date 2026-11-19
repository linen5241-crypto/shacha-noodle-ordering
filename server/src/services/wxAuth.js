/**
 * 微信身份解析：wx.login 的 code → openid
 *
 * 安全约定（重要）：
 * - 配置了 WX_APPID + WX_APP_SECRET 后，code 必须真的能换到 openid；
 *   换不到就返回 null，调用方按登录失败处理，**绝不退化成「把 code 当 openid」**。
 *   否则任何人都能自己编一个字符串当 openid 登录。
 * - 只有在「没配 AppSecret」或显式 MOCK_OPENID=1 时才使用假的 openid，
 *   用于纯本地开发（开发者工具里也能跑，但身份不可信）。
 */
const wxpay = require('./wxpay');

function configured() {
  return Boolean(process.env.WX_APPID && process.env.WX_APP_SECRET);
}

function mockAllowed() {
  if (process.env.MOCK_OPENID === '1') return true;
  if (process.env.MOCK_OPENID === '0') return false;
  return !configured(); // 默认：没配 AppSecret 才允许 mock
}

async function resolveOpenid(code) {
  if (!code) return null;
  if (mockAllowed()) return String(code);

  const session = await wxpay.code2session(code).catch((e) => {
    console.error('[wxAuth] code2session 失败:', e.message);
    return null;
  });
  if (session && session.openid) return session.openid;
  return null;
}

function describeMode() {
  if (mockAllowed()) return 'mock（身份不可信，仅本地开发）';
  // MOCK_OPENID=0 但没配 AppSecret 时也是「非 mock」，此时所有微信登录都会 401，
  // 必须说清楚，否则日志看起来像已经配好了。
  if (!configured()) {
    const missing = [
      !process.env.WX_APPID && 'WX_APPID',
      !process.env.WX_APP_SECRET && 'WX_APP_SECRET'
    ].filter(Boolean).join('、');
    return `real 模式但缺少 ${missing} —— 微信登录会全部 401（fail-closed）`;
  }
  return 'real（AppSecret 已配置）';
}

module.exports = { resolveOpenid, configured, mockAllowed, describeMode };
