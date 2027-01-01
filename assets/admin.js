/* admin.js — Role-aware staff panel:
   - Dumbledore (full): challenges, riddles, scores, galleons, reports (chat + house heads), warnings, bans (minutes/hours/days).
   - House moderators (house): direct escalation report to Dumbledore + status of their sent reports. */
import {
  ADMIN_EVENT,
  HOUSE_IDS,
  HOUSE_LABELS,
  nextSevenDays,
  refreshAdminState,
  getConfiguredChallenge,
  getConfiguredQuestDefs,
  saveChallenge,
  getConfiguredRiddle,
  saveRiddle,
  getHousePoints,
  adjustHousePoints,
  getMembers,
  saveMember,
  adjustMemberPoints,
  grantAllGalleons,
  adjustMemberGalleons,
  getGalleonLog,
  getScoreLog,
  addWarning,
  getWarnings,
  getReports,
  resolveReport,
  getStaffReports,
  sendStaffReport,
  resolveStaffReport,
  addBan,
  getBans,
  getActiveBans,
  liftBan,
  syncHubScore,
} from "../hub/js/admin-store.js";
import { QUEST_DEFS } from "../hub/js/store.js";

const auth = window.HogwartsAuth;
const $ = (id) => document.getElementById(id);
const content = $("adminContent");
const loginView = $("adminLoginView");
const appView = $("adminAppView");
const days = nextSevenDays();

const HOUSE_COLORS = {
  gryffindor: "#ff7a66",
  hufflepuff: "#ffd94d",
  ravenclaw: "#7db8ff",
  slytherin: "#5fe08a",
};
const QUEST_NAMES = { tweet: "توییت", book: "کتاب", globalChat: "تالار بزرگ" };
const REPORT_REASONS = {
  spam: "تبلیغات یا اسپم",
  harassment: "توهین یا آزار",
  inappropriate: "محتوای نامناسب",
  other: "دلیل دیگر",
};
const CHANNEL_NAMES = { global: "تالار بزرگ", house: "هم‌گروهی‌ها", private: "خصوصی", chat: "چت", scrolls: "طومار", both: "چت و طومار" };
const SEVERITY_NAMES = { low: "خفیف", medium: "متوسط", high: "جدی" };

let account = null;
let activeSection = "overview";
let riddleDate = days[0];
let reportFilter = "all";

const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

const faNum = (value) => Number(value || 0).toLocaleString("fa-IR");
const isFull = () => Boolean(account && account.role === "full");
const isStaff = (value) => Boolean(value && (value.role === "full" || (value.role === "house" && HOUSE_IDS.includes(value.adminHouse))));
const actor = () => account ? account.username : "مدیر سایت";
const houseName = (id) => HOUSE_LABELS[id] || "بدون گروه";

function formatDate(date) {
  try {
    return new Date(`${date}T12:00:00`).toLocaleDateString("fa-IR", { weekday: "long", day: "numeric", month: "long" });
  } catch {
    return date;
  }
}

function formatDateTime(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString("fa-IR", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return String(value);
  }
}

function toast(message, type = "") {
  const stack = $("adminToastStack");
  if (!stack) return;
  const element = document.createElement("div");
  element.className = `admin-toast${type ? ` admin-toast--${type}` : ""}`;
  element.textContent = message;
  stack.appendChild(element);
  while (stack.children.length > 4) stack.firstElementChild.remove();
  window.setTimeout(() => element.remove(), 4200);
}

function sectionHead(icon, title, subtitle) {
  return `<div class="admin-section-head">
    <div><h2>${escapeHtml(title)}</h2>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}</div>
    <span class="admin-section-head__icon" aria-hidden="true">${icon}</span>
  </div>`;
}

function houseChip(id) {
  const color = HOUSE_COLORS[id] || "#e8ca82";
  return `<span class="admin-chip" style="color:${color};border-color:${color}55">${escapeHtml(houseName(id))}</span>`;
}

const FULL_NAV_ITEMS = [
  { id: "overview", icon: "🏰", label: "نمای کلی" },
  { id: "challenges", icon: "✨", label: "چالش‌های ۷ روز", full: true },
  { id: "riddle", icon: "🦁", label: "تنظیم معما", full: true },
  { id: "scores", icon: "⭐", label: "امتیاز اعضا و گروه‌ها", full: true },
  { id: "galleons", icon: "🪙", label: "مدیریت گالیون", full: true },
  { id: "reports", icon: "🦉", label: "گزارش‌ها", full: true },
  { id: "warnings", icon: "⚠️", label: "اخطارها", full: true },
  { id: "bans", icon: "🚫", label: "مدیریت بن", full: true },
];

const HOUSE_NAV_ITEMS = [
  { id: "escalate", icon: "🦉", label: "گزارش به دامبلدور" },
];

function currentNavItems() {
  return isFull() ? FULL_NAV_ITEMS : HOUSE_NAV_ITEMS;
}

function canAccess(section) {
  return currentNavItems().some((item) => item.id === section);
}

function renderNav() {
  const nav = $("adminNav");
  if (!nav) return;
  nav.innerHTML = currentNavItems().map((item) => `
    <button type="button" class="admin-nav-button ${activeSection === item.id ? "is-active" : ""}" data-go="${item.id}" ${activeSection === item.id ? 'aria-current="page"' : ""}>
      <span class="admin-nav-button__icon" aria-hidden="true">${item.icon}</span>
      <span class="admin-nav-button__label">${item.label}</span>
    </button>`).join("");
}

function showLogin(message = "") {
  account = null;
  delete document.documentElement.dataset.house;
  appView.hidden = true;
  loginView.hidden = false;
  const status = $("adminLoginStatus");
  status.textContent = message;
  status.classList.remove("is-success");
  $("adminPassword").value = "";
}

function showApp(nextAccount) {
  account = nextAccount;
  document.documentElement.dataset.house = account.adminHouse;
  loginView.hidden = true;
  appView.hidden = false;
  $("adminUsernameLabel").textContent = account.username;
  const role = $("adminRoleBadge");
  role.textContent = isFull() ? "دسترسی کامل" : `ناظر ${houseName(account.adminHouse)}`;
  role.classList.toggle("admin-role-badge--house", !isFull());
  const requested = (window.location.hash || "").replace(/^#\/?/, "");
  const fallback = isFull() ? "overview" : "escalate";
  activeSection = requested && canAccess(requested) ? requested : fallback;
  renderNav();
  content.innerHTML = '<div class="admin-card admin-empty">در حال بارگذاری…</div>';
  refreshAdminState()
    .then(() => {
      if (account && !appView.hidden) {
        renderNav();
        renderSection(activeSection);
      }
    })
    .catch((err) => {
      toast(err.message || "بارگذاری اطلاعات پنل انجام نشد.", "error");
      renderSection(activeSection);
    });
}

function navigate(section) {
  if (!canAccess(section)) {
    toast("این بخش در دسترس نقش تو نیست.", "error");
    return;
  }
  activeSection = section;
  renderNav();
  renderSection(section);
  try { window.history.replaceState({}, "", `#${section}`); } catch { /* ignore */ }
  content.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderForbidden() {
  content.innerHTML = `${sectionHead("🔒", "دسترسی محدود", "این بخش برای نقش تو فعال نیست.")}
    <div class="admin-card admin-empty">فقط دامبلدور (دسترسی کامل) می‌تواند این تنظیمات را تغییر دهد.</div>`;
}

function memberOptions(members, selected = "") {
  return members.map((member) => `<option value="${escapeHtml(member.id)}" ${selected === member.id ? "selected" : ""}>${escapeHtml(member.name)}${member.username ? ` (${escapeHtml(member.username)})` : ""} · ${escapeHtml(houseName(member.house))}</option>`).join("");
}

function renderEscalate() {
  const sent = getStaffReports();
  content.innerHTML = `
    ${sectionHead("🦉", "گزارش مستقیم به دامبلدور", "فعلاً دسترسی سرگروه فقط برای ارسال گزارش پیام یا رفتار نامناسب به دامبلدور فعال است.")}
    <div class="admin-card">
      <h3>ارسال گزارش جدید</h3>
      <form data-form="staff-report">
        <div class="admin-field-row">
          <label class="admin-field"><span>نام یا آیدی کاربر (اختیاری)</span><input name="targetName" type="text" maxlength="120" placeholder="مثلاً @username" /></label>
          <label class="admin-field"><span>شناسه پیام (اختیاری)</span><input name="messageId" type="text" dir="ltr" maxlength="100" placeholder="msg_..." /></label>
          <label class="admin-field"><span>موضوع</span><select name="reason"><option value="inappropriate">محتوای نامناسب</option><option value="harassment">توهین یا آزار</option><option value="spam">تبلیغات یا اسپم</option><option value="other">دلیل دیگر</option></select></label>
        </div>
        <label class="admin-field"><span>توضیح کامل برای دامبلدور</span><textarea name="details" maxlength="1000" placeholder="متن پیام یا شرح اتفاق را بنویس…" required></textarea></label>
        <button type="submit" class="admin-button">ارسال مستقیم به دامبلدور</button>
      </form>
    </div>
    <div class="admin-card">
      <h3>گزارش‌های ارسال‌شده</h3>
      ${sent.length ? `<div class="admin-list">${sent.map((r) => `<article class="admin-list-item">
        <div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(r.targetName || REPORT_REASONS[r.reason] || r.reason)}</span><span class="admin-chip ${r.status === "open" ? "admin-chip--danger" : r.status === "resolved" ? "admin-chip--success" : "admin-chip--muted"}">${r.status === "open" ? "در انتظار بررسی" : r.status === "resolved" ? "رسیدگی شد" : "ردشده"}</span></div>
        <div class="admin-list-item__meta">${escapeHtml(REPORT_REASONS[r.reason] || r.reason)} · ${formatDateTime(r.createdAt)}${r.messageId ? ` · شناسه پیام: ${escapeHtml(r.messageId)}` : ""}</div>
        <p>${escapeHtml(r.details)}</p>
        ${r.resolution ? `<div class="admin-list-item__meta">پاسخ دامبلدور: ${escapeHtml(r.resolution)}</div>` : ""}
      </article>`).join("")}</div>` : '<p class="admin-empty">هنوز گزارشی ارسال نکرده‌ای.</p>'}
    </div>`;
}

function renderOverview() {
  const members = getMembers();
  const openChatReports = getReports({ status: "open" }).length;
  const openStaffReports = getStaffReports().filter((r) => r.status === "open").length;
  const bans = getActiveBans();
  const points = HOUSE_IDS.reduce((sum, id) => sum + getHousePoints(id), 0);
  const recentScores = getScoreLog().slice(0, 5);

  content.innerHTML = `
    ${sectionHead("🏰", "نمای کلی پنل", "")}
    <div class="admin-grid admin-grid--three">
      <div class="admin-stat"><span class="admin-stat__icon">👥</span><div><strong>${faNum(members.length)}</strong><span>اعضا</span></div></div>
      <div class="admin-stat"><span class="admin-stat__icon">🦉</span><div><strong>${faNum(openChatReports + openStaffReports)}</strong><span>گزارش باز</span></div></div>
      <div class="admin-stat"><span class="admin-stat__icon">⭐</span><div><strong>${faNum(points)}</strong><span>مجموع امتیاز گروه‌ها</span></div></div>
    </div>
    <div class="admin-card" style="margin-top:16px">
      <h3>دسترسی سریع</h3>
      <div class="admin-quick-actions">
        ${FULL_NAV_ITEMS.filter((item) => item.id !== "overview").map((item) => `<button type="button" class="admin-quick-action" data-go="${item.id}"><strong>${item.icon} ${item.label}</strong><span>ورود ←</span></button>`).join("")}
      </div>
    </div>
    <div class="admin-grid admin-grid--three" style="margin-top:16px">
      ${HOUSE_IDS.map((id) => `<div class="admin-card" style="margin:0"><h3>${houseChip(id)}</h3><strong style="color:${HOUSE_COLORS[id]};font-size:25px">${faNum(getHousePoints(id))}</strong></div>`).join("")}
    </div>
    <div class="admin-card">
      <h3>آخرین تغییرات امتیاز</h3>
      ${recentScores.length ? `<div class="admin-list">${recentScores.map((entry) => `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(entry.targetName || entry.target)}</span><span class="admin-chip ${entry.delta >= 0 ? "admin-chip--success" : "admin-chip--danger"}">${entry.delta >= 0 ? "+" : ""}${faNum(entry.delta)}</span></div><div class="admin-list-item__meta">${escapeHtml(entry.actor)} · ${formatDateTime(entry.at)} · ${escapeHtml(entry.reason || "—")}</div></div>`).join("")}</div>` : '<p class="admin-empty">تغییر امتیازی ثبت نشده.</p>'}
    </div>
    <div class="admin-card">
      <h3>بن‌های فعال</h3>
      ${bans.length ? `<div class="admin-list">${bans.slice(0, 4).map((ban) => `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(ban.targetName)}</span><span class="admin-chip admin-chip--danger">تا ${formatDateTime(ban.expiresAt)}</span></div><div class="admin-list-item__meta">${escapeHtml(CHANNEL_NAMES[ban.channel] || ban.channel)} · ${escapeHtml(ban.reason)}</div></div>`).join("")}</div>` : '<p class="admin-empty">بن فعالی وجود ندارد.</p>'}
    </div>`;
}

function renderChallengeDay(date, index) {
  const configured = getConfiguredChallenge(date);
  const quests = getConfiguredQuestDefs(date, QUEST_DEFS);
  const title = configured && configured.title ? configured.title : `چالش ${formatDate(date)}`;
  const description = configured && configured.description ? configured.description : "";
  return `<details class="admin-day" ${index === 0 ? "open" : ""}>
    <summary><span class="admin-day__number">${faNum(index + 1)}</span><span><span class="admin-day__title">${escapeHtml(title)}</span><br><span class="admin-day__date">${escapeHtml(formatDate(date))}</span></span></summary>
    <form data-form="challenge" data-date="${date}">
      <label class="admin-field"><span>عنوان چالش</span><input name="title" type="text" maxlength="180" value="${escapeHtml(title)}" required /></label>
      <label class="admin-field"><span>توضیح</span><textarea name="description" maxlength="1000">${escapeHtml(description)}</textarea></label>
      <div class="admin-quest-editor">
        ${quests.map((quest) => `<div class="admin-quest-row" data-quest-row data-quest-id="${escapeHtml(quest.id)}" data-step="${escapeHtml(quest.step || 1)}" data-icon="${escapeHtml(quest.icon || "✨")}">
          <div class="admin-quest-row__head"><strong>${escapeHtml(quest.icon || "✨")} ${escapeHtml(QUEST_NAMES[quest.id] || quest.id)}</strong></div>
          <label class="admin-field"><span>عنوان مأموریت</span><input data-field="title" type="text" maxlength="180" value="${escapeHtml(quest.title)}" required /></label>
          <div class="admin-field-row">
            <label class="admin-field"><span>هدف</span><input data-field="target" type="number" min="1" max="100000" value="${escapeHtml(quest.target)}" required /></label>
            <label class="admin-field"><span>واحد</span><input data-field="unit" type="text" maxlength="40" value="${escapeHtml(quest.unit || "")}" /></label>
            <label class="admin-field"><span>امتیاز</span><input data-field="reward" type="number" min="0" max="1000000" value="${escapeHtml(quest.reward)}" required /></label>
          </div>
        </div>`).join("")}
      </div>
      <div class="admin-form-actions"><button type="submit" class="admin-button">ذخیرهٔ چالش</button></div>
    </form>
  </details>`;
}

function renderChallenges() {
  if (!isFull()) return renderForbidden();
  content.innerHTML = `
    ${sectionHead("✨", "چالش‌های روزانهٔ ۷ روز آتی", "")}
    <div class="admin-days">${days.map(renderChallengeDay).join("")}</div>`;
}

function renderRiddle() {
  if (!isFull()) return renderForbidden();
  if (!days.includes(riddleDate)) riddleDate = days[0];
  const riddle = getConfiguredRiddle(riddleDate) || { q: "", hint: "", answers: [], reward: 30 };
  const custom = Boolean(getConfiguredRiddle(riddleDate));
  content.innerHTML = `
    ${sectionHead("🦁", "تنظیم معما", "")}
    <div class="admin-note ${custom ? "" : "admin-note--warning"}">${custom ? "معمای اختصاصی برای این روز ذخیره شده." : "معمای پیش‌فرض فعال است."}</div>
    <div class="admin-riddle-layout">
      <div class="admin-date-list" aria-label="انتخاب روز معما">
        ${days.map((date) => `<button type="button" class="admin-date-button ${date === riddleDate ? "is-active" : ""}" data-riddle-date="${date}"><span>${escapeHtml(formatDate(date))}</span><span>${date === days[0] ? "امروز" : ""}</span></button>`).join("")}
      </div>
      <div class="admin-card">
        <h3>معمای ${escapeHtml(formatDate(riddleDate))}</h3>
        <form data-form="riddle" data-date="${riddleDate}">
          <label class="admin-field"><span>متن معما</span><textarea name="q" maxlength="1200" required>${escapeHtml(riddle.q)}</textarea></label>
          <label class="admin-field"><span>راهنمایی</span><textarea name="hint" maxlength="1000">${escapeHtml(riddle.hint || "")}</textarea></label>
          <label class="admin-field"><span>پاسخ‌های درست</span><textarea name="answers" maxlength="1800" required>${escapeHtml((riddle.answers || []).join("\n"))}</textarea><small>هر پاسخ را در یک خط بنویس.</small></label>
          <label class="admin-field"><span>امتیاز شخصی</span><input name="reward" type="number" min="0" max="1000000" value="${escapeHtml(riddle.reward ?? 30)}" required /></label>
          <div class="admin-form-actions"><button type="submit" class="admin-button">ذخیرهٔ معما</button></div>
        </form>
      </div>
    </div>`;
}

function renderGalleons() {
  if (!isFull()) return renderForbidden();
  const members = getMembers();
  const logs = getGalleonLog();
  content.innerHTML = `
    ${sectionHead("🪙", "مدیریت گالیون", "اعطای دستی گالیون به همه اعضا (مناسبت‌ها و اخبار خاص) یا به یک عضو")}
    <div class="admin-score-forms">
      <div class="admin-card">
        <h3>اعطای گالیون به همه اعضا</h3>
        <form class="admin-inline-form" data-form="grant-all-galleons">
          <label class="admin-field"><span>تعداد گالیون</span><input name="amount" type="number" min="1" max="100000" value="35" required /></label>
          <label class="admin-field"><span>دلیل / مناسبت</span><input name="reason" type="text" maxlength="500" placeholder="مثلاً جشن سال نو" required /></label>
          <button type="submit" class="admin-button">افزودن به همه</button>
        </form>
      </div>
      <div class="admin-card">
        <h3>تغییر گالیون یک عضو</h3>
        <form class="admin-inline-form" data-form="grant-member-galleons">
          <label class="admin-field"><span>عضو</span><select name="target" ${members.length ? "" : "disabled"}>${memberOptions(members)}</select></label>
          <label class="admin-field"><span>مقدار (+/-)</span><input name="amount" type="number" min="-100000" max="100000" value="35" required /></label>
          <label class="admin-field"><span>دلیل</span><input name="reason" type="text" maxlength="500" placeholder="مثلاً هدیه ویژه" required /></label>
          <button type="submit" class="admin-button" ${members.length ? "" : "disabled"}>ثبت</button>
        </form>
      </div>
    </div>
    <div class="admin-card" style="margin-top:16px">
      <h3>موجودی فعلی اعضا</h3>
      ${members.length ? `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>عضو</th><th>گروه</th><th>گالیون</th></tr></thead><tbody>
        ${members.map((m) => `<tr><td><span class="admin-table__name">${escapeHtml(m.name)}</span><br><span class="admin-table__username">${escapeHtml(m.username ? `@${m.username}` : "")}</span></td><td>${houseChip(m.house)}</td><td><strong>🪙 ${faNum(m.galleons)}</strong></td></tr>`).join("")}
      </tbody></table></div>` : '<p class="admin-empty">عضوی ثبت نشده.</p>'}
    </div>
    <div class="admin-card">
      <h3>سابقهٔ گالیون</h3>
      ${logs.length ? `<div class="admin-list">${logs.slice(0, 30).map((entry) => `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(entry.targetName)}</span><span class="admin-chip ${entry.amount >= 0 ? "admin-chip--success" : "admin-chip--danger"}">${entry.amount >= 0 ? "+" : ""}${faNum(entry.amount)} 🪙</span></div><div class="admin-list-item__meta">${escapeHtml(entry.actor)} · ${formatDateTime(entry.at)} · ${escapeHtml(entry.reason)}</div></div>`).join("")}</div>` : '<p class="admin-empty">سابقه‌ای ثبت نشده.</p>'}
    </div>`;
}

function renderScores() {
  if (!isFull()) return renderForbidden();
  const members = getMembers();
  const warnings = getWarnings();
  const scoreLog = getScoreLog().slice(0, 12);
  content.innerHTML = `
    ${sectionHead("⭐", "امتیاز اعضا و گروه‌ها", "")}
    <div class="admin-grid admin-grid--three">
      ${HOUSE_IDS.map((id) => `<div class="admin-card" style="margin:0"><h3>${houseChip(id)}</h3><strong style="color:${HOUSE_COLORS[id]};font-size:25px">${faNum(getHousePoints(id))}</strong></div>`).join("")}
    </div>
    <div class="admin-score-forms" style="margin-top:16px">
      <div class="admin-card"><h3>افزودن امتیاز به عضو</h3><form class="admin-inline-form" data-form="award-member">
        <label class="admin-field"><span>عضو</span><select name="target" required ${members.length ? "" : "disabled"}>${memberOptions(members)}</select></label>
        <label class="admin-field"><span>مقدار امتیاز</span><input name="amount" type="number" min="1" max="1000000" value="10" required /></label>
        <label class="admin-field"><span>دلیل</span><input name="reason" type="text" maxlength="500" required /></label>
        <button type="submit" class="admin-button" ${members.length ? "" : "disabled"}>ثبت امتیاز</button>
      </form></div>
      <div class="admin-card"><h3>افزودن امتیاز به گروه</h3><form class="admin-inline-form" data-form="award-house">
        <label class="admin-field"><span>گروه</span><select name="target">${HOUSE_IDS.map((id) => `<option value="${id}">${escapeHtml(houseName(id))}</option>`).join("")}</select></label>
        <label class="admin-field"><span>مقدار امتیاز</span><input name="amount" type="number" min="1" max="1000000" value="10" required /></label>
        <label class="admin-field"><span>دلیل</span><input name="reason" type="text" maxlength="500" required /></label>
        <button type="submit" class="admin-button">ثبت امتیاز گروه</button>
      </form></div>
    </div>
    <div class="admin-card" style="margin-top:16px">
      <h3>فهرست اعضا</h3>
      ${members.length ? `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>عضو</th><th>گروه</th><th>امتیاز</th><th>اخطارها</th><th>عملیات</th></tr></thead><tbody>
        ${members.map((member) => `<tr><td><span class="admin-table__name">${escapeHtml(member.name)}</span><br><span class="admin-table__username">${escapeHtml(member.username ? `@${member.username}` : "")}</span></td><td>${houseChip(member.house)}</td><td><strong>${faNum(member.points)}</strong></td><td>${faNum(warnings.filter((warning) => warning.memberId === member.id).length)}</td><td><button type="button" class="admin-button admin-button--small admin-button--ghost" data-award-member="${escapeHtml(member.id)}">افزودن امتیاز</button></td></tr>`).join("")}
      </tbody></table></div>` : '<p class="admin-empty">عضوی ثبت نشده.</p>'}
      <details class="admin-member-form"><summary>＋ افزودن عضو جدید</summary><form data-form="member">
        <div class="admin-field-row">
          <label class="admin-field"><span>نام عضو</span><input name="name" type="text" maxlength="120" required /></label>
          <label class="admin-field"><span>نام کاربری (اختیاری)</span><input name="username" type="text" dir="ltr" maxlength="64" placeholder="username" /></label>
          <label class="admin-field"><span>گروه</span><select name="house">${HOUSE_IDS.map((id) => `<option value="${id}">${escapeHtml(houseName(id))}</option>`).join("")}</select></label>
          <label class="admin-field"><span>امتیاز اولیه</span><input name="points" type="number" min="0" max="1000000000" value="0" /></label>
        </div>
        <button type="submit" class="admin-button">افزودن</button>
      </form></details>
    </div>
    <div class="admin-card admin-score-log"><h3>سابقهٔ امتیازدهی</h3>${scoreLog.length ? `<div class="admin-list">${scoreLog.map((entry) => `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(entry.targetName || entry.target)}</span><span class="admin-chip ${entry.delta >= 0 ? "admin-chip--success" : "admin-chip--danger"}">${entry.delta >= 0 ? "+" : ""}${faNum(entry.delta)}</span></div><div class="admin-list-item__meta">${escapeHtml(entry.actor)} · ${formatDateTime(entry.at)}<br>${escapeHtml(entry.reason || "—")} · مجموع: ${faNum(entry.after)}</div></div>`).join("")}</div>` : '<p class="admin-empty">سابقه‌ای ثبت نشده.</p>'}</div>`;
}

function renderReports() {
  if (!isFull()) return renderForbidden();
  const all = getReports();
  const reports = all.filter((report) => reportFilter === "all" || report.status === reportFilter);
  const staffReports = getStaffReports().filter((report) => reportFilter === "all" || report.status === reportFilter);
  content.innerHTML = `
    ${sectionHead("🦉", "گزارش‌ها", "گزارش‌های چت و گزارش‌های مستقیم سرگروه‌ها")}
    <div class="admin-quick-actions" style="margin-bottom:16px">
      ${[["all", "همه"], ["open", "باز"], ["resolved", "حل‌شده"], ["dismissed", "ردشده"]].map(([value, label]) => `<button type="button" class="admin-quick-action" data-report-filter="${value}" style="min-height:48px;${reportFilter === value ? "border-color:var(--admin-gold)" : ""}"><strong>${label}</strong></button>`).join("")}
    </div>
    <div class="admin-card">
      <h3>گزارش‌های مستقیم سرگروه‌ها</h3>
      ${staffReports.length ? `<div class="admin-list">${staffReports.map((r) => `<article class="admin-list-item">
        <div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(r.reporter)} ${r.house ? houseChip(r.house) : ""}</span><span class="admin-chip ${r.status === "open" ? "admin-chip--danger" : r.status === "resolved" ? "admin-chip--success" : "admin-chip--muted"}">${r.status === "open" ? "باز" : r.status === "resolved" ? "حل‌شده" : "ردشده"}</span></div>
        <div class="admin-list-item__meta">${escapeHtml(REPORT_REASONS[r.reason] || r.reason)} · ${formatDateTime(r.createdAt)}${r.targetName ? ` · کاربر: ${escapeHtml(r.targetName)}` : ""}${r.messageId ? ` · پیام: ${escapeHtml(r.messageId)}` : ""}</div>
        <p>${escapeHtml(r.details)}</p>
        ${r.status === "open" ? `<div class="admin-report-form"><textarea class="admin-field" data-staff-resolution="${escapeHtml(r.id)}" maxlength="1000" placeholder="پاسخ یا یادداشت…"></textarea><div class="admin-report-actions"><button type="button" class="admin-button admin-button--small" data-staff-report-action="resolved" data-report-id="${escapeHtml(r.id)}">حل و بسته کردن</button><button type="button" class="admin-button admin-button--small admin-button--ghost" data-staff-report-action="dismissed" data-report-id="${escapeHtml(r.id)}">رد گزارش</button></div></div>` : `<div class="admin-list-item__meta">${escapeHtml(r.handledBy || "")} · ${formatDateTime(r.resolvedAt)}${r.resolution ? `<br>${escapeHtml(r.resolution)}` : ""}</div>`}
      </article>`).join("")}</div>` : '<p class="admin-empty">گزارشی از سرگروه‌ها ثبت نشده.</p>'}
    </div>
    <div class="admin-card">
      <h3>گزارش‌های چت‌روم</h3>
      ${reports.length ? `<div class="admin-list">${reports.map((report) => `<article class="admin-list-item">
        <div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(report.author)}</span><span class="admin-chip ${report.status === "open" ? "admin-chip--danger" : report.status === "resolved" ? "admin-chip--success" : "admin-chip--muted"}">${report.status === "open" ? "باز" : report.status === "resolved" ? "حل‌شده" : "ردشده"}</span></div>
        <div class="admin-list-item__meta">${escapeHtml(CHANNEL_NAMES[report.channel] || report.channel)} · ${report.house ? houseChip(report.house) : ""} · ${formatDateTime(report.createdAt)}</div>
        <blockquote><strong>${escapeHtml(REPORT_REASONS[report.reason] || report.reason)}</strong><br>${escapeHtml(report.details || "—")}</blockquote>
        <div class="admin-list-item__meta">گزارش‌دهنده: ${escapeHtml(report.reporter)} · پیام: ${escapeHtml(report.messageId)}</div>
        ${report.status === "open" ? `<form class="admin-report-form" data-report-form="${escapeHtml(report.id)}"><textarea class="admin-field" data-report-resolution="${escapeHtml(report.id)}" maxlength="1000" placeholder="نتیجهٔ رسیدگی…"></textarea><div class="admin-report-actions"><button type="button" class="admin-button admin-button--small" data-report-action="resolved" data-report-id="${escapeHtml(report.id)}">حل و بسته کردن</button><button type="button" class="admin-button admin-button--small admin-button--ghost" data-report-action="dismissed" data-report-id="${escapeHtml(report.id)}">رد گزارش</button></div></form>` : `<div class="admin-list-item__meta">${escapeHtml(report.handledBy || "مدیر")} · ${formatDateTime(report.resolvedAt)}${report.resolution ? `<br>${escapeHtml(report.resolution)}` : ""}</div><div class="admin-report-actions"><button type="button" class="admin-button admin-button--small admin-button--ghost" data-report-action="open" data-report-id="${escapeHtml(report.id)}">ازسرگیری</button></div>`}
      </article>`).join("")}</div>` : '<p class="admin-empty">گزارشی وجود ندارد.</p>'}
    </div>`;
}

function renderWarnings() {
  if (!isFull()) return renderForbidden();
  const members = getMembers();
  const warnings = getWarnings();
  content.innerHTML = `
    ${sectionHead("⚠️", "اخطار اعضا", "")}
    <div class="admin-card"><h3>ثبت اخطار جدید</h3>
      ${members.length ? `<form data-form="warning"><div class="admin-field-row">
        <label class="admin-field"><span>عضو</span><select name="target">${memberOptions(members)}</select></label>
        <label class="admin-field"><span>شدت</span><select name="severity"><option value="low">خفیف</option><option value="medium" selected>متوسط</option><option value="high">جدی</option></select></label>
      </div><label class="admin-field"><span>دلیل</span><textarea name="reason" maxlength="1000" required></textarea></label><button type="submit" class="admin-button">ثبت اخطار</button></form>` : '<p class="admin-empty">عضوی ثبت نشده.</p>'}
    </div>
    <div class="admin-card"><h3>سابقهٔ اخطارها</h3>
      ${warnings.length ? `<div class="admin-list">${warnings.map((warning) => `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(warning.targetName)}</span><span class="admin-chip ${warning.severity === "high" ? "admin-chip--danger" : "admin-chip--muted"}">${escapeHtml(SEVERITY_NAMES[warning.severity] || warning.severity)}</span></div><div class="admin-list-item__meta">${houseChip(warning.house)} · ${formatDateTime(warning.at)} · ${escapeHtml(warning.actor)}</div><p>${escapeHtml(warning.reason)}</p></div>`).join("")}</div>` : '<p class="admin-empty">اخطاری ثبت نشده.</p>'}
    </div>`;
}

function banStatus(ban) {
  if (ban.liftedAt) return ["لغو شده", "muted"];
  if (Number(ban.expiresAt) <= Date.now()) return ["منقضی", "muted"];
  return ["فعال", "danger"];
}

function renderBans() {
  if (!isFull()) return renderForbidden();
  const members = getMembers();
  const bans = getBans();
  const active = getActiveBans();
  content.innerHTML = `
    ${sectionHead("🚫", "مدیریت بن", "")}
    <div class="admin-card"><h3>ایجاد بن جدید</h3>
      ${members.length ? `<form data-form="ban"><div class="admin-field-row">
        <label class="admin-field"><span>عضو</span><select name="target">${memberOptions(members)}</select></label>
        <label class="admin-field"><span>بخش</span><select name="channel"><option value="chat">چت‌روم</option><option value="scrolls">طومار / توییت</option><option value="both">هر دو</option></select></label>
        <label class="admin-field"><span>مدت</span><input name="duration" type="number" min="1" max="10000" value="30" required /></label>
        <label class="admin-field"><span>واحد مدت</span><select name="unit"><option value="minutes">دقیقه</option><option value="hours" selected>ساعت</option><option value="days">روز</option></select></label>
      </div><label class="admin-field"><span>دلیل بن</span><textarea name="reason" maxlength="1000" required></textarea></label><button type="submit" class="admin-button">ثبت بن</button></form>` : '<p class="admin-empty">ابتدا عضوی اضافه کن.</p>'}
    </div>
    <div class="admin-card"><h3>بن‌های فعال</h3>
      ${active.length ? `<div class="admin-list">${active.map((ban) => `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(ban.targetName)}</span><span class="admin-chip admin-chip--danger">فعال</span></div><div class="admin-list-item__meta">${escapeHtml(CHANNEL_NAMES[ban.channel])} · تا ${formatDateTime(ban.expiresAt)} · ${escapeHtml(ban.actor)}</div><p>${escapeHtml(ban.reason)}</p><button type="button" class="admin-button admin-button--small admin-button--ghost" data-lift-ban="${escapeHtml(ban.id)}">لغو بن</button></div>`).join("")}</div>` : '<p class="admin-empty">بن فعالی نیست.</p>'}
    </div>
    <details class="admin-card"><summary style="color:var(--admin-gold);cursor:pointer">تاریخچهٔ بن‌ها</summary><div class="admin-list" style="margin-top:14px">${bans.length ? bans.map((ban) => { const [label, kind] = banStatus(ban); return `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(ban.targetName)}</span><span class="admin-chip admin-chip--${kind}">${label}</span></div><div class="admin-list-item__meta">${escapeHtml(CHANNEL_NAMES[ban.channel])} · ${formatDateTime(ban.createdAt)} تا ${formatDateTime(ban.expiresAt)}<br>${escapeHtml(ban.reason)}</div>${!ban.liftedAt && Number(ban.expiresAt) > Date.now() ? `<button type="button" class="admin-button admin-button--small admin-button--ghost" data-lift-ban="${escapeHtml(ban.id)}">لغو بن</button>` : ""}</div>`; }).join("") : '<p class="admin-empty">تاریخچه‌ای وجود ندارد.</p>'}</div></details>`;
}

function renderSection(section) {
  if (!account) return;
  if (!isFull()) {
    activeSection = "escalate";
    renderEscalate();
    return;
  }
  switch (section) {
    case "challenges": renderChallenges(); break;
    case "riddle": renderRiddle(); break;
    case "scores": renderScores(); break;
    case "galleons": renderGalleons(); break;
    case "reports": renderReports(); break;
    case "warnings": renderWarnings(); break;
    case "bans": renderBans(); break;
    default: activeSection = "overview"; renderOverview();
  }
}

function field(form, name) {
  const element = form.querySelector(`[name="${name}"]`);
  return element ? element.value : "";
}

function resultMessage(result, success) {
  if (!result.ok) {
    toast(result.message || "عملیات انجام نشد.", "error");
    return false;
  }
  toast(success, "success");
  return true;
}

async function handleChallenge(form) {
  const quests = Array.from(form.querySelectorAll("[data-quest-row]")).map((row) => ({
    id: row.dataset.questId,
    title: row.querySelector('[data-field="title"]').value,
    target: row.querySelector('[data-field="target"]').value,
    unit: row.querySelector('[data-field="unit"]').value,
    reward: row.querySelector('[data-field="reward"]').value,
    galleons: 0,
    step: row.dataset.step,
    icon: row.dataset.icon,
  }));
  const result = await saveChallenge(form.dataset.date, { title: field(form, "title"), description: field(form, "description"), quests });
  if (resultMessage(result, "چالش ذخیره شد.")) renderChallenges();
}

async function handleRiddle(form) {
  const result = await saveRiddle(form.dataset.date, {
    q: field(form, "q"),
    hint: field(form, "hint"),
    answers: field(form, "answers").split(/[\n,،]+/).map((s) => s.trim()).filter(Boolean),
    reward: field(form, "reward"),
    galleons: 0,
  });
  if (resultMessage(result, "معما ذخیره شد.")) renderRiddle();
}

async function handleWarning(form) {
  const result = await addWarning({ target: field(form, "target"), reason: field(form, "reason"), severity: field(form, "severity"), actor: actor() });
  if (resultMessage(result, "اخطار ثبت شد.")) renderWarnings();
}

async function handleBan(form) {
  const result = await addBan({ target: field(form, "target"), channel: field(form, "channel"), duration: field(form, "duration"), unit: field(form, "unit"), reason: field(form, "reason"), actor: actor() });
  if (resultMessage(result, "بن ثبت شد.")) renderBans();
}

content.addEventListener("submit", async (event) => {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  if (!account || !isStaff(account)) return;
  switch (form.dataset.form) {
    case "staff-report": {
      const result = await sendStaffReport({
        targetName: field(form, "targetName"),
        messageId: field(form, "messageId"),
        reason: field(form, "reason"),
        details: field(form, "details"),
      });
      if (resultMessage(result, "گزارش برای دامبلدور ارسال شد.")) renderEscalate();
      break;
    }
    case "challenge": if (isFull()) await handleChallenge(form); break;
    case "riddle": if (isFull()) await handleRiddle(form); break;
    case "warning": if (isFull()) await handleWarning(form); break;
    case "ban": if (isFull()) await handleBan(form); break;
    case "grant-all-galleons": {
      if (!isFull()) return;
      const result = await grantAllGalleons(field(form, "amount"), field(form, "reason"));
      if (resultMessage(result, `گالیون برای ${faNum(result.affected || 0)} عضو اضافه شد.`)) renderGalleons();
      break;
    }
    case "grant-member-galleons": {
      if (!isFull()) return;
      const result = await adjustMemberGalleons(field(form, "target"), field(form, "amount"), field(form, "reason"));
      if (resultMessage(result, "موجودی گالیون عضو به‌روز شد.")) renderGalleons();
      break;
    }
    case "award-member": {
      if (!isFull()) return;
      const result = await adjustMemberPoints(field(form, "target"), field(form, "amount"), { actor: actor(), reason: field(form, "reason") });
      if (resultMessage(result, "امتیاز عضو ثبت شد.")) { syncHubScore(result.member); renderScores(); }
      break;
    }
    case "award-house": {
      if (!isFull()) return;
      const result = await adjustHousePoints(field(form, "target"), field(form, "amount"), { actor: actor(), reason: field(form, "reason") });
      if (resultMessage(result, "امتیاز گروه ثبت شد.")) renderScores();
      break;
    }
    case "member": {
      if (!isFull()) return;
      const result = await saveMember({ name: field(form, "name"), username: field(form, "username"), house: field(form, "house"), points: field(form, "points") });
      if (resultMessage(result, "عضو جدید اضافه شد.")) renderScores();
      break;
    }
    default: break;
  }
});

content.addEventListener("click", async (event) => {
  const go = event.target.closest("[data-go]");
  if (go) { navigate(go.dataset.go); return; }
  const dateButton = event.target.closest("[data-riddle-date]");
  if (dateButton) { riddleDate = dateButton.dataset.riddleDate; renderRiddle(); return; }
  const filter = event.target.closest("[data-report-filter]");
  if (filter) { reportFilter = filter.dataset.reportFilter; renderReports(); return; }
  const award = event.target.closest("[data-award-member]");
  if (award) {
    const form = content.querySelector('form[data-form="award-member"]');
    const select = form && form.querySelector('[name="target"]');
    if (select) { select.value = award.dataset.awardMember; select.focus(); form.scrollIntoView({ behavior: "smooth", block: "center" }); }
    return;
  }
  const staffAction = event.target.closest("[data-staff-report-action]");
  if (staffAction && isFull()) {
    const id = staffAction.dataset.reportId;
    const textarea = Array.from(content.querySelectorAll("[data-staff-resolution]")).find((el) => el.dataset.staffResolution === id);
    const result = await resolveStaffReport(id, staffAction.dataset.staffReportAction, textarea ? textarea.value : "");
    if (resultMessage(result, "وضعیت گزارش سرگروه به‌روز شد.")) renderReports();
    return;
  }
  const reportAction = event.target.closest("[data-report-action]");
  if (reportAction && isFull()) {
    const id = reportAction.dataset.reportId;
    const textarea = Array.from(content.querySelectorAll("[data-report-resolution]")).find((element) => element.dataset.reportResolution === id);
    const result = await resolveReport(id, reportAction.dataset.reportAction, { handledBy: actor(), resolution: textarea ? textarea.value : "" });
    if (resultMessage(result, "وضعیت گزارش به‌روز شد.")) renderReports();
    return;
  }
  const lift = event.target.closest("[data-lift-ban]");
  if (lift && isFull()) {
    const result = await liftBan(lift.dataset.liftBan);
    if (resultMessage(result, "بن لغو شد.")) renderBans();
  }
});

$("adminNav").addEventListener("click", (event) => {
  const button = event.target.closest("[data-go]");
  if (button) navigate(button.dataset.go);
});

$("adminLoginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!auth) { $("adminLoginStatus").textContent = "سیستم احراز هویت بارگذاری نشد."; return; }
  const username = $("adminUsername").value.trim().replace(/^@/, "");
  const password = $("adminPassword").value;
  const status = $("adminLoginStatus");
  status.classList.remove("is-success");
  if (!username || !password) { status.textContent = "نام کاربری و رمز عبور را وارد کن."; return; }
  const button = $("adminLoginSubmit");
  button.disabled = true;
  button.textContent = "در حال بررسی…";
  status.textContent = "";
  try {
    const result = await auth.login({ username, password });
    if (!result.ok) { status.textContent = result.message || "ورود انجام نشد."; return; }
    if (!isStaff(result.account)) { status.textContent = "این حساب دسترسی مدیریت ندارد."; return; }
    status.textContent = "ورود موفق";
    status.classList.add("is-success");
    showApp(result.account);
  } catch {
    status.textContent = "ورود انجام نشد.";
  } finally {
    button.disabled = false;
    button.textContent = "ورود به پنل";
  }
});

$("adminLogout").addEventListener("click", () => {
  window.location.assign(auth ? auth.siteUrl("index.html") : "./index.html");
});

window.addEventListener("hogwarts:auth-changed", () => {
  if (!auth || !account) return;
  const current = auth.getCurrentAccount();
  if (!current || current.username.toLowerCase() !== account.username.toLowerCase()) showLogin("جلسهٔ مدیریت تغییر کرده است؛ دوباره وارد شو.");
});

window.addEventListener(ADMIN_EVENT, () => {
  if (account && !appView.hidden) renderSection(activeSection);
});

window.addEventListener("hashchange", () => {
  if (!account) return;
  const requested = (window.location.hash || "").replace(/^#\/?/, "");
  if (requested && requested !== activeSection && canAccess(requested)) navigate(requested);
});

async function boot() {
  if (!auth) { showLogin("سیستم احراز هویت در دسترس نیست."); return; }
  if (typeof auth.ready === "function") await auth.ready();
  const current = auth.getCurrentAccount();
  if (isStaff(current)) showApp(current);
  else showLogin(current ? "حساب فعلی دسترسی مدیریت ندارد." : "");
}

boot();
