import { AppError } from "../lib/errors.js";

export function validate(schema, source = "body") {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      const field = first?.path?.[0] ? String(first.path[0]) : undefined;
      next(new AppError(400, first?.message || "ورودی نامعتبر است.", { field, code: "VALIDATION_ERROR" }));
      return;
    }
    req[source] = parsed.data;
    next();
  };
}
