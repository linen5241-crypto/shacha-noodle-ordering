const jwt = require('jsonwebtoken');

function getToken(req) {
  const header = req.headers.authorization || '';
  const parts = header.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') return null;
  return parts[1];
}

function verifyUser(req, res, next) {
  try {
    const token = getToken(req);
    if (!token) return res.status(401).json({ code: 401, message: 'Missing token' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (payload.role !== 'user') return res.status(403).json({ code: 403, message: 'Forbidden' });
    req.user = { id: payload.id, role: payload.role };
    next();
  } catch (err) {
    return res.status(401).json({ code: 401, message: 'Invalid token' });
  }
}

function verifyAdmin(req, res, next) {
  try {
    const token = getToken(req);
    if (!token) return res.status(401).json({ code: 401, message: 'Missing token' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (payload.role !== 'admin') return res.status(403).json({ code: 403, message: 'Forbidden' });
    req.admin = { id: payload.id, role: payload.role };
    next();
  } catch (err) {
    return res.status(401).json({ code: 401, message: 'Invalid token' });
  }
}

/** 可选身份：有合法 token 就挂上，没有也放行（用于「是否商家」这类判定） */
function optionalAuth(req, res, next) {
  try {
    const token = getToken(req);
    if (token) {
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      if (payload.role === 'user') req.user = { id: payload.id, role: 'user' };
      if (payload.role === 'admin') req.admin = { id: payload.id, role: 'admin' };
    }
  } catch (err) { /* 无效 token 视为游客 */ }
  next();
}

module.exports = { verifyUser, verifyAdmin, optionalAuth };
