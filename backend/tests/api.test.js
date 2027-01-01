import assert from "node:assert/strict";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import { closeDb, openDatabase, setDb } from "../db/index.js";
import { seedDatabase } from "../db/seed.js";
import { createApp } from "../src/app.js";
import { config } from "../src/config.js";
import { generateUnlockCode } from "../src/lib/crypto.js";

const STAFF_PASSWORDS = {
  dumbledore: "TestDumbledore@1",
  snape: "TestSnape@1",
  mcgonagall: "TestMcGonagall@1",
  flitwick: "TestFlitwick@1",
  sprout: "TestSprout@1",
};

let server;
let baseUrl;
let db;

async function req(path, { method = "GET", body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const rawSetCookie = res.headers.get("set-cookie");
  const nextCookie = rawSetCookie ? rawSetCookie.split(";")[0] : cookie;
  const json = await res.json().catch(() => null);
  return { status: res.status, json, cookie: nextCookie };
}

before(async () => {
  db = openDatabase(":memory:");
  setDb(db);
  await seedDatabase(db, { quiet: true, staffPasswords: STAFF_PASSWORDS, resetStaffPasswords: true });
  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api/v1`;
});

after(() => {
  if (server) server.close();
  closeDb();
});

describe("Hogwarts Watchhouse API", () => {
  let memberCookie = "";
  let memberId = "";
  let fullAdminCookie = "";
  let snapeCookie = "";
  let createdMsgId = "";
  let createdReportId = "";
  let createdScrollId = "";
  let createdBanId = "";
  const deviceId = "TESTDEV1";

  it("reports healthy status", async () => {
    const res = await req("/health");
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
  });

  it("completes sorting before registration, enforces 2 free attempts, and supports unlock codes", async () => {
    const answers = Array(25).fill(0);
    const first = await req("/sorting/submit", { method: "POST", body: { deviceId, answers } });
    assert.equal(first.status, 200);
    assert.equal(first.json.attempt, 1);
    assert.equal(first.json.status.freeLeft, 1);

    const second = await req("/sorting/submit", { method: "POST", body: { deviceId, answers } });
    assert.equal(second.status, 200);
    assert.equal(second.json.attempt, 2);
    assert.equal(second.json.status.canStart, false);

    // 3rd attempt blocked until code redeemed
    const blocked = await req("/sorting/submit", { method: "POST", body: { deviceId, answers } });
    assert.equal(blocked.status, 402);

    // Invalid code rejected
    const badCode = await req("/sorting/redeem", { method: "POST", body: { deviceId, code: "BADCODE1" } });
    assert.equal(badCode.status, 400);

    // Valid server-computed code accepted once
    const ref = second.json.status.paymentRef;
    const validCode = generateUnlockCode(config.sorting.secret, ref);
    const redeemed = await req("/sorting/redeem", { method: "POST", body: { deviceId, code: validCode } });
    assert.equal(redeemed.status, 200);
    assert.equal(redeemed.json.status.canStart, true);

    // Replay rejected
    const replay = await req("/sorting/redeem", { method: "POST", body: { deviceId, code: validCode } });
    assert.equal(replay.status, 409);

    // 3rd attempt succeeds with paid credit
    const third = await req("/sorting/submit", { method: "POST", body: { deviceId, answers } });
    assert.equal(third.status, 200);
    assert.equal(third.json.attempt, 3);
  });

  it("registers a member, claims pre-auth sorting house, updates profile and notebook", async () => {
    const reg = await req("/auth/register", {
      method: "POST",
      body: {
        username: "nev_student",
        password: "Password@1",
        email: "nev@watchhouse.local",
        deviceId,
      },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.json.account.house);
    assert.equal(reg.json.account.galleons, 50);
    memberCookie = reg.cookie;
    memberId = reg.json.account.id;

    // Duplicate username rejected
    const dup = await req("/auth/register", {
      method: "POST",
      body: {
        username: "nev_student",
        password: "Password@1",
        email: "other@watchhouse.local",
      },
    });
    assert.equal(dup.status, 409);

    // Update profile
    const patch = await req("/me/profile", {
      method: "PATCH",
      cookie: memberCookie,
      body: { age: 17, phone: "+989121234567", interests: "دفاع در برابر جادوی سیاه", skills: "پرواز" },
    });
    assert.equal(patch.status, 200);
    assert.equal(patch.json.account.profile.age, 17);

    // Notebook CRUD + word limit check
    const saveNote = await req("/me/notebook", {
      method: "PUT",
      cookie: memberCookie,
      body: { pages: [{ text: "یادداشت صفحه اول" }, { text: "صفحه دوم" }] },
    });
    assert.equal(saveNote.status, 200);
    const loadNote = await req("/me/notebook", { cookie: memberCookie });
    assert.equal(loadNote.json.pages.length, 2);

    const tooLong = await req("/me/notebook", {
      method: "PUT",
      cookie: memberCookie,
      body: { pages: [{ text: Array(85).fill("word").join(" ") }] },
    });
    assert.equal(tooLong.status, 400);
  });

  it("handles hub summary, book quest, and riddle grading without leaking answers", async () => {
    const summary = await req("/hub/summary", { cookie: memberCookie });
    assert.equal(summary.status, 200);
    assert.equal(summary.json.riddle.answers, undefined);

    const book = await req("/quests/book", {
      method: "POST",
      cookie: memberCookie,
      body: { title: "سنگ جادو", sentence: "جادو همیشه در کنار توست." },
    });
    assert.equal(book.status, 200);
    assert.equal(book.json.newlyCompleted, true);
    assert.equal(book.json.rewards.personalPoints, 20);

    const wrong = await req("/riddle/today/answer", {
      method: "POST",
      cookie: memberCookie,
      body: { answer: "پاسخ غلط" },
    });
    assert.equal(wrong.status, 200);
    assert.equal(wrong.json.correct, false);
  });

  it("supports scrolls 300-word limit, dynamic hashtags, like, repost, reply, and auto-completes tweet quest", async () => {
    const tooManyWords = await req("/scrolls", {
      method: "POST",
      cookie: memberCookie,
      body: { text: Array(305).fill("جادو").join(" ") },
    });
    assert.equal(tooManyWords.status, 400);

    const created = await req("/scrolls", {
      method: "POST",
      cookie: memberCookie,
      body: { text: "سلام هاگوارتز #کوئیدیچ #پاترهد" },
    });
    assert.equal(created.status, 201);
    createdScrollId = created.json.post.id;
    assert.equal(created.json.questUpdate.newlyCompleted, true);

    const tags = await req("/scrolls/hashtags?q=کوئیدیچ", { cookie: memberCookie });
    assert.equal(tags.status, 200);
    assert.ok(tags.json.hashtags.some((h) => h.tag === "#کوئیدیچ"));

    const liked = await req(`/scrolls/${createdScrollId}/like`, { method: "POST", cookie: memberCookie });
    assert.equal(liked.status, 200);
    assert.equal(liked.json.liked, true);

    const reposted = await req(`/scrolls/${createdScrollId}/repost`, { method: "POST", cookie: memberCookie });
    assert.equal(reposted.status, 200);
    assert.equal(reposted.json.reposted, true);

    const replied = await req(`/scrolls/${createdScrollId}/replies`, {
      method: "POST",
      cookie: memberCookie,
      body: { text: "چه عالی!" },
    });
    assert.equal(replied.status, 201);
  });

  it("supports chat messages, reports, and enforces staff RBAC + bans", async () => {
    // Member sends global chat + replies to it
    const sent = await req("/chat/messages", {
      method: "POST",
      cookie: memberCookie,
      body: { channel: "global", text: "سلام تالار بزرگ" },
    });
    assert.equal(sent.status, 201);
    createdMsgId = sent.json.message.id;

    const reply = await req("/chat/messages", {
      method: "POST",
      cookie: memberCookie,
      body: { channel: "global", text: "این یک پاسخ است", replyToId: createdMsgId },
    });
    assert.equal(reply.status, 201);
    assert.equal(reply.json.message.replyTo.id, createdMsgId);

    // Member searches user by ID & uses Saved Letters
    const search = await req("/chat/users/search?q=hermione", { cookie: memberCookie });
    assert.equal(search.status, 200);
    assert.ok(search.json.users.some((u) => u.username === "hermione_granger"));

    const saved = await req("/chat/messages", {
      method: "POST",
      cookie: memberCookie,
      body: { channel: "private", peerId: "saved", text: "نامه شخصی ذخیره شده" },
    });
    assert.equal(saved.status, 201);
    assert.equal(saved.json.message.saved, true);

    const contacts = await req("/chat/contacts", { cookie: memberCookie });
    assert.equal(contacts.json.contacts[0].id, "saved");

    // Member skips globalChat quest using 35 galleons (50 -> 15)
    const skip = await req("/quests/globalChat/skip", { method: "POST", cookie: memberCookie });
    assert.equal(skip.status, 200);
    assert.equal(skip.json.quest.skipped, true);
    assert.equal(skip.json.rewards.galleons, 15);

    // Register a second member with 50g, skip one quest (50->15), then 2nd skip fails with 400 (insufficient galleons)
    const reg2 = await req("/auth/register", {
      method: "POST",
      body: { username: "luna_test2", password: "Password@1", email: "luna2@watchhouse.local", deviceId: "DEVTEST2" },
    });
    assert.equal(reg2.status, 201);
    await req("/sorting/submit", { method: "POST", cookie: reg2.cookie, body: { deviceId: "DEVTEST2", answers: Array(25).fill(0) } });
    const skip1 = await req("/quests/book/skip", { method: "POST", cookie: reg2.cookie });
    assert.equal(skip1.status, 200);
    assert.equal(skip1.json.rewards.galleons, 15);
    const skipFail = await req("/quests/tweet/skip", { method: "POST", cookie: reg2.cookie });
    assert.equal(skipFail.status, 400);

    // Member reports message
    const rpt = await req("/chat/reports", {
      method: "POST",
      cookie: memberCookie,
      body: { messageId: createdMsgId, reason: "spam", details: "تست گزارش" },
    });
    assert.equal(rpt.status, 201);
    createdReportId = rpt.json.report.id;

    // Regular member forbidden from admin panel
    const denyMember = await req("/admin/state", { cookie: memberCookie });
    assert.equal(denyMember.status, 403);

    // House moderator (Snape - slytherin) logs in
    const snapeLogin = await req("/auth/login", {
      method: "POST",
      body: { username: "SeverusSnape", password: STAFF_PASSWORDS.snape },
    });
    assert.equal(snapeLogin.status, 200);
    snapeCookie = snapeLogin.cookie;

    // House mod can ONLY send direct reports to Dumbledore (not points/warnings/bans/resolve)
    const denyModPoints = await req(`/admin/members/${memberId}/points`, {
      method: "POST",
      cookie: snapeCookie,
      body: { amount: 10, reason: "test" },
    });
    assert.equal(denyModPoints.status, 403);

    const denyModWarn = await req("/admin/warnings", {
      method: "POST",
      cookie: snapeCookie,
      body: { target: memberId, severity: "low", reason: "test" },
    });
    assert.equal(denyModWarn.status, 403);

    const denyHousePts = await req("/admin/houses/slytherin/points", {
      method: "POST",
      cookie: snapeCookie,
      body: { amount: 50, reason: "test" },
    });
    assert.equal(denyHousePts.status, 403);

    const denyBan = await req("/admin/bans", {
      method: "POST",
      cookie: snapeCookie,
      body: { target: memberId, channel: "chat", duration: 10, unit: "minutes", reason: "test" },
    });
    assert.equal(denyBan.status, 403);

    const staffReport = await req("/admin/staff-reports", {
      method: "POST",
      cookie: snapeCookie,
      body: { targetName: "nev_student", messageId: createdMsgId, reason: "inappropriate", details: "نیازمند بررسی دامبلدور" },
    });
    assert.equal(staffReport.status, 201);

    // Full admin (Dumbledore) logs in
    const dumbledoreLogin = await req("/auth/login", {
      method: "POST",
      body: { username: "AlbusPercivalWulfricBrianDumbledore", password: STAFF_PASSWORDS.dumbledore },
    });
    assert.equal(dumbledoreLogin.status, 200);
    fullAdminCookie = dumbledoreLogin.cookie;

    // Dumbledore grants 40 galleons to ALL members
    const grantAll = await req("/admin/galleons/grant-all", {
      method: "POST",
      cookie: fullAdminCookie,
      body: { amount: 40, reason: "جشن هاگوارتز" },
    });
    assert.equal(grantAll.status, 200);
    assert.ok(grantAll.json.affected >= 1);

    // Dumbledore resolves Snape's staff report + chat report
    const resolvedStaff = await req(`/admin/staff-reports/${staffReport.json.report.id}`, {
      method: "PATCH",
      cookie: fullAdminCookie,
      body: { status: "resolved", resolution: "بررسی شد" },
    });
    assert.equal(resolvedStaff.status, 200);

    const resolved = await req(`/admin/reports/${createdReportId}`, {
      method: "PATCH",
      cookie: fullAdminCookie,
      body: { status: "resolved", resolution: "بررسی شد" },
    });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.json.report.status, "resolved");

    const housePts = await req("/admin/houses/gryffindor/points", {
      method: "POST",
      cookie: fullAdminCookie,
      body: { amount: 100, reason: "شجاعت" },
    });
    assert.equal(housePts.status, 200);
    assert.equal(housePts.json.points, 100);

    // Ban with MINUTES unit
    const banRes = await req("/admin/bans", {
      method: "POST",
      cookie: fullAdminCookie,
      body: { target: memberId, channel: "both", duration: 15, unit: "minutes", reason: "تست بن دقیقه‌ای" },
    });
    assert.equal(banRes.status, 201);
    createdBanId = banRes.json.ban.id;

    // Banned member blocked from global, house chat & scrolls — but ALLOWED in private & Saved Letters
    const blockedChat = await req("/chat/messages", {
      method: "POST",
      cookie: memberCookie,
      body: { channel: "global", text: "نباید ارسال شود" },
    });
    assert.equal(blockedChat.status, 403);
    assert.equal(blockedChat.json.code, "BANNED");

    const blockedHouseChat = await req("/chat/messages", {
      method: "POST",
      cookie: memberCookie,
      body: { channel: "house", text: "نباید در گروه ارسال شود" },
    });
    assert.equal(blockedHouseChat.status, 403);
    assert.equal(blockedHouseChat.json.code, "BANNED");

    const allowedPrivate = await req("/chat/messages", {
      method: "POST",
      cookie: memberCookie,
      body: { channel: "private", peerId: "member_hermione", text: "پیام خصوصی آزاد است" },
    });
    assert.equal(allowedPrivate.status, 201);

    const allowedSaved = await req("/chat/messages", {
      method: "POST",
      cookie: memberCookie,
      body: { channel: "private", peerId: "saved", text: "یادداشت شخصی آزاد است" },
    });
    assert.equal(allowedSaved.status, 201);

    const blockedScroll = await req("/scrolls", {
      method: "POST",
      cookie: memberCookie,
      body: { text: "نباید منتشر شود" },
    });
    assert.equal(blockedScroll.status, 403);

    // Lift ban -> member can post again
    const lift = await req(`/admin/bans/${createdBanId}/lift`, { method: "POST", cookie: fullAdminCookie });
    assert.equal(lift.status, 200);

    const unblockedChat = await req("/chat/messages", {
      method: "POST",
      cookie: memberCookie,
      body: { channel: "global", text: "پس از لغو بن" },
    });
    assert.equal(unblockedChat.status, 201);
  });

  it("lets full admin configure daily riddle and member solves it once", async () => {
    const today = new Date();
    const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const setRiddle = await req(`/admin/riddles/${key}`, {
      method: "PUT",
      cookie: fullAdminCookie,
      body: { q: "طلسم روشنایی چیست؟", hint: "با ل شروع می‌شود", answers: ["لوموس", "lumos"], reward: 30, galleons: 3 },
    });
    assert.equal(setRiddle.status, 200);

    const solve = await req("/riddle/today/answer", {
      method: "POST",
      cookie: memberCookie,
      body: { answer: "لوموس" },
    });
    assert.equal(solve.status, 200);
    assert.equal(solve.json.correct, true);
    assert.equal(solve.json.alreadySolved, false);

    // Repeat attempt does not award again
    const repeat = await req("/riddle/today/answer", {
      method: "POST",
      cookie: memberCookie,
      body: { answer: "لوموس" },
    });
    assert.equal(repeat.status, 200);
    assert.equal(repeat.json.alreadySolved, true);
  });
});
