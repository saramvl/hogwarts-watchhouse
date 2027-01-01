export class AppError extends Error {
  constructor(status, message, extras = {}) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = extras.code || undefined;
    this.field = extras.field || undefined;
    this.details = extras.details || undefined;
  }
}

export function notFoundHandler(_req, res) {
  res.status(404).json({ ok: false, message: "مسیر درخواستی پیدا نشد." });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    const payload = { ok: false, message: err.message };
    if (err.code) payload.code = err.code;
    if (err.field) payload.field = err.field;
    if (err.details) payload.details = err.details;
    res.status(err.status).json(payload);
    return;
  }

  if (err && err.type === "entity.parse.failed") {
    res.status(400).json({ ok: false, message: "قالب JSON نامعتبر است." });
    return;
  }

  if (err && typeof err.message === "string" && err.message.startsWith("CORS:")) {
    res.status(403).json({ ok: false, message: "دسترسی از این مبدأ مجاز نیست." });
    return;
  }

  console.error("[backend:error]", err);
  res.status(500).json({ ok: false, message: "خطای داخلی سرور؛ کمی بعد دوباره تلاش کن." });
}
