const member = require('../services/memberService');

async function summary(req, res) {
  try {
    const data = await member.summary(req.user.id);
    return res.json({ code: 0, data, message: 'ok' });
  } catch (e) {
    return res.status(e.status || 500).json({ code: e.status || 500, message: e.message });
  }
}

async function points(req, res) {
  try {
    const list = await member.pointsList(req.user.id);
    return res.json({ code: 0, data: list, message: 'ok' });
  } catch (e) {
    return res.status(e.status || 500).json({ code: e.status || 500, message: e.message });
  }
}

module.exports = { summary, points };
