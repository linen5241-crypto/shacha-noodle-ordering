function ok(res, data, message = "ok") {
  return res.json({ code: 0, data, message });
}

function fail(res, status, message, code = status) {
  return res.status(status).json({ code, message });
}

module.exports = { ok, fail };
