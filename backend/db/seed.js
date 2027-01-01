import { pathToFileURL } from "node:url";
import { config } from "../src/config.js";
import { hashPassword, randomToken } from "../src/lib/crypto.js";
import { HOUSE_META } from "../src/lib/normalize.js";
import { DEFAULT_SEED_MEMBERS, DEFAULT_STAFF_ACCOUNTS } from "../src/services/defaults.js";
import { getDb } from "./index.js";

export async function seedDatabase(db = getDb(), options = {}) {
  const now = new Date().toISOString();
  const quiet = Boolean(options.quiet);

  // 1. Seed houses
  const insertHouse = db.prepare(`
    INSERT INTO houses (id, name_fa, name_en, trait, points, updated_at)
    VALUES (?, ?, ?, ?, 0, ?)
    ON CONFLICT(id) DO UPDATE SET
      name_fa = excluded.name_fa,
      name_en = excluded.name_en,
      trait = excluded.trait
  `);
  for (const h of Object.values(HOUSE_META)) {
    insertHouse.run(h.id, h.fa, h.en, h.trait, now);
  }

  // 2. Seed 5 staff accounts (passwords from env or random dev fallback if missing)
  const insertStaff = db.prepare(`
    INSERT INTO users (
      id, username, email, password_hash, role, admin_house, house,
      display_name, galleons, personal_points, streak, is_seed, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?, ?)
    ON CONFLICT(username) DO UPDATE SET
      role = excluded.role,
      admin_house = excluded.admin_house,
      house = excluded.house,
      display_name = excluded.display_name,
      updated_at = excluded.updated_at
  `);
  const updateStaffPassword = db.prepare(`
    UPDATE users SET password_hash = ?, updated_at = ? WHERE username = ?
  `);

  for (const staff of DEFAULT_STAFF_ACCOUNTS) {
    const envPassword = options.staffPasswords?.[staff.passwordKey] || config.staffPasswords[staff.passwordKey];
    const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(staff.username);
    if (!existing) {
      const passwordToUse = envPassword || randomToken(18);
      const pwHash = await hashPassword(passwordToUse);
      insertStaff.run(
        `staff_${staff.passwordKey}`,
        staff.username,
        staff.email,
        pwHash,
        staff.role,
        staff.adminHouse,
        staff.house,
        staff.displayName,
        now,
        now
      );
      if (!quiet) {
        console.log(`[seed] staff created: ${staff.username} (${staff.role}${staff.role === "house" ? `:${staff.adminHouse}` : ""})`);
        if (!envPassword) {
          console.log(`[seed]   (generated password since env unset — set STAFF_PASSWORD_${staff.passwordKey.toUpperCase()} in .env)`);
        }
      }
    } else {
      insertStaff.run(
        `staff_${staff.passwordKey}`,
        staff.username,
        staff.email,
        "placeholder", // not used on conflict update
        staff.role,
        staff.adminHouse,
        staff.house,
        staff.displayName,
        now,
        now
      );
      if (options.resetStaffPasswords && envPassword) {
        updateStaffPassword.run(await hashPassword(envPassword), now, staff.username);
      }
    }
  }

  // 3. Seed iconic member profiles so chat, scrolls, and admin member list feel alive
  const insertMember = db.prepare(`
    INSERT OR IGNORE INTO users (
      id, username, email, password_hash, role, admin_house, house,
      display_name, galleons, personal_points, streak, is_seed, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'member', NULL, ?, ?, 42, 0, 3, 1, ?, ?)
  `);
  const lockedHash = await hashPassword(randomToken(32));
  for (const member of DEFAULT_SEED_MEMBERS) {
    insertMember.run(
      member.id,
      member.username,
      member.email,
      lockedHash,
      member.house,
      member.displayName,
      now,
      now
    );
  }

  // 4. Seed initial chat messages only when empty
  const chatCount = db.prepare("SELECT COUNT(*) AS count FROM chat_messages").get().count;
  if (chatCount === 0) {
    const insertMsg = db.prepare(`
      INSERT INTO chat_messages (id, channel, house, sender_id, recipient_id, body, created_at)
      VALUES (?, ?, ?, ?, NULL, ?, ?)
    `);
    const baseTime = Date.now() - 3600_000;
    const t = (minOffset) => new Date(baseTime + minOffset * 60_000).toISOString();
    const initialMessages = [
      ["msg_seed_g1", "global", null, "member_ron", "صبح بخیر همه! امروز مأموریت توییت را انجام دادید؟", t(0)],
      ["msg_seed_g2", "global", null, "member_hermione", "من پنج صفحه از کتاب امروز را خواندم 📖 اسم کتاب و یک جمله‌اش را هم ثبت کردم.", t(4)],
      ["msg_seed_g3", "global", null, "member_cedric", "امروز سه پیام در تالار بزرگ فرستادم، شما هم شرکت کنید 🦉", t(11)],
      ["msg_seed_g4", "global", null, "member_draco", "البته که اسلیترین امروز جام را پس می‌گیرد.", t(22)],
      ["msg_seed_hg1", "house", "gryffindor", "member_ginny", "گریفیندورها! مأموریت‌های تازه را فراموش نکنید، شجاعت یعنی شروع زودتر 😄", t(2)],
      ["msg_seed_hg2", "house", "gryffindor", "member_neville", "من پنج صفحه از کتاب خواندم و اسمش و یک جمله‌اش را ثبت کردم.", t(14)],
      ["msg_seed_hh1", "house", "hufflepuff", "member_cedric", "همه با هم مأموریت‌ها را تمام کنیم، وفاداری یعنی پیشرفت گروهی 🌻", t(5)],
      ["msg_seed_hr1", "house", "ravenclaw", "member_padma", "راهنمایی معمای امروز را در طومارها گذاشتم، فقط برای اعضای کنجکاو 🦅", t(8)],
      ["msg_seed_hs1", "house", "slytherin", "member_draco", "امروز سه پیام در تالار بزرگ می‌فرستم؛ پیروزی قطعی است.", t(9)],
    ];
    for (const row of initialMessages) insertMsg.run(...row);
  }

  // 5. Seed initial scrolls only when empty
  const scrollCount = db.prepare("SELECT COUNT(*) AS count FROM scrolls").get().count;
  if (scrollCount === 0) {
    const baseTime = Date.now() - 7200_000;
    const t = (minOffset) => new Date(baseTime + minOffset * 60_000).toISOString();
    const insertScroll = db.prepare(`
      INSERT INTO scrolls (id, author_id, house, body, grid, likes_count, reposts_count, replies_count, created_at)
      VALUES (?, ?, ?, ?, '', ?, ?, ?, ?)
    `);
    insertScroll.run(
      "scroll_seed_1",
      "member_hermione",
      "gryffindor",
      "امروز کشف معما واقعاً زیرکانه بود! یادآوری کرد که گاهی ساده‌ترین پاسخ، همانی است که جلوی چشممان پرواز می‌کند 🦉 #کشف_معما #هاگوارتز",
      14,
      3,
      1,
      t(40)
    );
    db.prepare(`
      INSERT INTO scroll_replies (id, scroll_id, author_id, house, body, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      "reply_seed_1",
      "scroll_seed_1",
      "member_ron",
      "gryffindor",
      "من سه بار جواب دادم تا بالاخره فهمیدم 😅",
      t(48)
    );
    insertScroll.run(
      "scroll_seed_2",
      "member_ginny",
      "gryffindor",
      "امروز پنج صفحه از یک کتاب خواندم؛ اسم کتاب و یک جمله‌اش را با شما به اشتراک می‌گذارم 📖 #کتاب",
      21,
      6,
      0,
      t(25)
    );
    insertScroll.run(
      "scroll_seed_3",
      "member_luna",
      "ravenclaw",
      "امروز سه پیام در تالار بزرگ فرستادم و با دوستانم گفت‌وگو کردم 🦉 #تالار_بزرگ",
      9,
      1,
      0,
      t(0)
    );
  }

  if (!quiet) console.log("[seed] database ready");
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  seedDatabase(getDb(), { resetStaffPasswords: process.argv.includes("--reset-staff") })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[seed] failed:", err);
      process.exit(1);
    });
}
