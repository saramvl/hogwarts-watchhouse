import { Router } from "express";
import { z } from "zod";
import { getDb, withTransaction } from "../../db/index.js";
import { makeId } from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";
import { RESERVED_USERNAMES, cleanText, countWords, isStaffRole, normalizePhone } from "../lib/normalize.js";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { formatPublicUser } from "../services/sessions.js";

const router = Router();
router.use(requireAuth);

const profilePatchSchema = z.object({
  username: z.string().trim().min(3).max(64).optional(),
  email: z.string().trim().email("یک ایمیل معتبر وارد کن.").optional(),
  displayName: z.string().trim().min(1).max(120).optional(),
  age: z.union([z.number(), z.string(), z.null()]).optional(),
  phone: z.string().max(40).optional(),
  interests: z.string().max(4000).optional(),
  skills: z.string().max(4000).optional(),
});

const notebookPutSchema = z.object({
  pages: z.array(z.object({ text: z.string().max(4000) })).min(1, "حداقل یک صفحه لازم است.").max(20, "حداکثر ۲۰ صفحه می‌توانی داشته باشی."),
});

router.get("/profile", (req, res) => {
  res.json({ ok: true, account: formatPublicUser(req.user) });
});

router.patch("/profile", validate(profilePatchSchema), (req, res, next) => {
  try {
    const db = getDb();
    const user = req.user;
    const body = req.body;
    const staff = isStaffRole(user.role);

    let nextUsername = user.username;
    if (body.username !== undefined) {
      const candidate = body.username.trim();
      const pattern = staff ? /^[A-Za-z0-9_]{3,64}$/ : /^[A-Za-z0-9_]{3,24}$/;
      if (!pattern.test(candidate)) {
        throw new AppError(400, "نام کاربری معتبر نیست.", { field: "username" });
      }
      if (!staff && RESERVED_USERNAMES.has(candidate.toLowerCase())) {
        throw new AppError(400, "این نام کاربری رزرو شده است.", { field: "username" });
      }
      const conflict = db.prepare("SELECT id FROM users WHERE username = ? AND id != ?").get(candidate, user.id);
      if (conflict) {
        throw new AppError(409, "این نام کاربری قبلاً گرفته شده است.", { field: "username" });
      }
      nextUsername = candidate;
    }

    let nextEmail = user.email;
    if (body.email !== undefined) {
      const candidate = body.email.trim();
      const conflict = db.prepare("SELECT id FROM users WHERE email = ? AND id != ?").get(candidate, user.id);
      if (conflict) {
        throw new AppError(409, "این ایمیل قبلاً استفاده شده است.", { field: "email" });
      }
      nextEmail = candidate;
    }

    let nextAge = user.age;
    if (body.age !== undefined) {
      if (body.age === "" || body.age === null) {
        nextAge = null;
      } else {
        const parsed = Number.parseInt(String(body.age), 10);
        if (!Number.isFinite(parsed) || parsed < 5 || parsed > 120) {
          throw new AppError(400, "سن باید عددی بین ۵ تا ۱۲۰ باشد (یا خالی بماند).", { field: "age" });
        }
        nextAge = parsed;
      }
    }

    let nextPhone = user.phone || "";
    if (body.phone !== undefined) {
      const normalized = normalizePhone(body.phone);
      if (normalized !== "" && !/^\+?\d{7,15}$/.test(normalized)) {
        throw new AppError(400, "شماره تلفن معتبر نیست.", { field: "phone" });
      }
      nextPhone = normalized;
    }

    let nextInterests = user.interests || "";
    if (body.interests !== undefined) {
      if (countWords(body.interests) > 200) {
        throw new AppError(400, "علایق نباید بیشتر از ۲۰۰ کلمه باشد.", { field: "interests" });
      }
      nextInterests = body.interests;
    }

    let nextSkills = user.skills || "";
    if (body.skills !== undefined) {
      if (countWords(body.skills) > 150) {
        throw new AppError(400, "تخصص‌ها نباید بیشتر از ۱۵۰ کلمه باشند.", { field: "skills" });
      }
      nextSkills = body.skills;
    }

    const nextDisplayName = body.displayName !== undefined ? cleanText(body.displayName, 120) || nextUsername : (user.display_name || nextUsername);

    db.prepare(`
      UPDATE users
      SET username = ?, email = ?, display_name = ?, age = ?, phone = ?, interests = ?, skills = ?, updated_at = ?
      WHERE id = ?
    `).run(nextUsername, nextEmail, nextDisplayName, nextAge, nextPhone, nextInterests, nextSkills, new Date().toISOString(), user.id);

    const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
    res.json({ ok: true, account: formatPublicUser(updated) });
  } catch (err) {
    next(err);
  }
});

router.get("/notebook", (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT content FROM notebook_pages
    WHERE user_id = ?
    ORDER BY page_order ASC
  `).all(req.user.id);
  const pages = rows.length ? rows.map((r) => ({ text: r.content })) : [{ text: "" }];
  res.json({ ok: true, pages });
});

router.put("/notebook", validate(notebookPutSchema), (req, res, next) => {
  try {
    const pages = req.body.pages;
    for (let i = 0; i < pages.length; i += 1) {
      if (countWords(pages[i].text) > 80) {
        throw new AppError(400, `صفحهٔ ${i + 1} بیش از ۸۰ کلمه دارد.`, { field: "pages" });
      }
    }
    const db = getDb();
    const now = new Date().toISOString();
    withTransaction((tx) => {
      tx.prepare("DELETE FROM notebook_pages WHERE user_id = ?").run(req.user.id);
      const insert = tx.prepare(`
        INSERT INTO notebook_pages (id, user_id, page_order, content, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `);
      pages.forEach((page, index) => {
        insert.run(makeId("note"), req.user.id, index, String(page.text || ""), now);
      });
    }, db);
    res.json({ ok: true, pages: pages.map((p) => ({ text: p.text })) });
  } catch (err) {
    next(err);
  }
});

export default router;
