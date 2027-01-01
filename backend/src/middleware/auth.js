import { config } from "../config.js";
import { AppError } from "../lib/errors.js";
import { isHouse, isStaffRole } from "../lib/normalize.js";
import { findSessionUser } from "../services/sessions.js";

export function attachAuth(req, _res, next) {
  const token = req.cookies?.[config.sessionCookieName];
  if (!token) {
    req.user = null;
    req.sessionId = null;
    next();
    return;
  }
  const found = findSessionUser(token);
  if (!found) {
    req.user = null;
    req.sessionId = null;
    next();
    return;
  }
  req.user = found.user;
  req.sessionId = found.sessionId;
  next();
}

export function effectiveHouse(user) {
  if (!user) return "";
  if (isStaffRole(user.role) && isHouse(user.admin_house)) return user.admin_house;
  return isHouse(user.house) ? user.house : "";
}

export function requireAuth(req, _res, next) {
  if (!req.user) {
    next(new AppError(401, "ابتدا وارد حساب خودت شو.", { code: "UNAUTHORIZED" }));
    return;
  }
  next();
}

export function requireHouse(req, _res, next) {
  if (!req.user) {
    next(new AppError(401, "ابتدا وارد حساب خودت شو.", { code: "UNAUTHORIZED" }));
    return;
  }
  if (!effectiveHouse(req.user)) {
    next(new AppError(403, "ابتدا باید در آزمون گروه‌بندی شرکت کنی.", { code: "HOUSE_REQUIRED" }));
    return;
  }
  next();
}

export function requireStaff(req, _res, next) {
  if (!req.user) {
    next(new AppError(401, "ابتدا وارد حساب مدیریت شو.", { code: "UNAUTHORIZED" }));
    return;
  }
  if (!isStaffRole(req.user.role)) {
    next(new AppError(403, "این حساب دسترسی مدیریت ندارد.", { code: "FORBIDDEN" }));
    return;
  }
  next();
}

export function requireFullAdmin(req, _res, next) {
  if (!req.user) {
    next(new AppError(401, "ابتدا وارد حساب مدیریت شو.", { code: "UNAUTHORIZED" }));
    return;
  }
  if (req.user.role !== "full") {
    next(new AppError(403, "این بخش فقط برای دسترسی کامل در دسترس است.", { code: "FORBIDDEN" }));
    return;
  }
  next();
}
