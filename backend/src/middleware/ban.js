import { AppError } from "../lib/errors.js";
import { getActiveBanForUser } from "../services/moderation.js";

export function requireNotBanned(channel) {
  return (req, _res, next) => {
    const ban = getActiveBanForUser(req.user?.id, channel);
    if (ban) {
      const label = channel === "chat" ? "چت" : "طومار";
      next(new AppError(403, `بن ${label} فعال است.`, { code: "BANNED", details: { ban } }));
      return;
    }
    next();
  };
}
