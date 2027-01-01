/* admin.js — role-aware staff panel for the static Hogwarts Watchhouse site. */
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
  getScoreLog,
  addWarning,
  getWarnings,
  getReports,
  resolveReport,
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
const isHouseModerator = () => Boolean(account && account.role === "house" && HOUSE_IDS.includes(account.adminHouse));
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
    <div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(subtitle)}</p></div>
    <span class="admin-section-head__icon" aria-hidden="true">${icon}</span>
  </div>`;
}

function houseChip(id) {
  const color = HOUSE_COLORS[id] || "#e8ca82";
  return `<span class="admin-chip" style="color:${color};border-color:${color}55">${escapeHtml(houseName(id))}</span>`;
}

function visibleMembers() {
  const members = getMembers();
  return isFull() ? members : members.filter((member) => member.house === account.adminHouse);
}

function visibleReports() {
  return getReports(isFull() ? {} : { house: account.adminHouse });
}

function canAccess(section) {
  if (!NAV_ITEMS.some((item) => item.id === section)) return false;
  if (["challenges", "riddle", "bans"].includes(section)) return isFull();
  return Boolean(account && isStaff(account));
}

const NAV_ITEMS = [
  { id: "overview", icon: "🏰", label: "نمای کلی" },
  { id: "challenges", icon: "✨", label: "چالش‌های ۷ روز", full: true },
  { id: "riddle", icon: "🦁", label: "تنظیم معما", full: true },
  { id: "scores", icon: "⭐", label: "امتیاز اعضا و گروه‌ها" },
  { id: "reports", icon: "🦉", label: "گزارش‌های چت" },
  { id: "warnings", icon: "⚠️", label: "اخطارها" },
  { id: "bans", icon: "🚫", label: "مدیریت بن", full: true },
];

function renderNav() {
  const nav = $("adminNav");
  if (!nav) return;
  nav.innerHTML = NAV_ITEMS.filter((item) => !item.full || isFull()).map((item) => `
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
  activeSection = requested && canAccess(requested) ? requested : "overview";
  renderNav();
  content.innerHTML = '<div class="admin-card admin-empty">در حال بارگذاری اطلاعات پنل…</div>';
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
    toast("این بخش فقط برای دسترسی کامل در دسترس است.", "error");
    return;
  }
  activeSection = section;
  renderNav();
  renderSection(section);
  try { window.history.replaceState({}, "", `#${section}`); } catch { /* file preview */ }
  content.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderForbidden() {
  content.innerHTML = `${sectionHead("🔒", "دسترسی محدود", "این بخش برای نقش تو فعال نیست.")}
    <div class="admin-card admin-empty">فقط حساب با دسترسی کامل می‌تواند این تنظیمات را تغییر دهد.</div>`;
}

function renderOverview() {
  const members = visibleMembers();
  const reports = visibleReports().filter((report) => report.status === "open");
  const bans = getActiveBans().filter((ban) => isFull() || ban.house === account.adminHouse);
  const houseIds = isFull() ? HOUSE_IDS : [account.adminHouse];
  const points = houseIds.reduce((sum, id) => sum + getHousePoints(id), 0);
  const quick = NAV_ITEMS.filter((item) => item.id !== "overview" && canAccess(item.id));
  const recentScores = getScoreLog().filter((entry) => isFull() || entry.house === account.adminHouse).slice(0, 5);

  content.innerHTML = `
    ${sectionHead("🏰", "نمای کلی پنل", isFull() ? "مدیریت کامل چالش‌ها، معما، امتیازها و بن‌ها" : `دسترسی ناظر گروه ${houseName(account.adminHouse)}`)}
    <div class="admin-grid admin-grid--three">
      <div class="admin-stat"><span class="admin-stat__icon">👥</span><div><strong>${faNum(members.length)}</strong><span>عضو در محدودهٔ دسترسی تو</span></div></div>
      <div class="admin-stat"><span class="admin-stat__icon">🦉</span><div><strong>${faNum(reports.length)}</strong><span>گزارش باز برای رسیدگی</span></div></div>
      <div class="admin-stat"><span class="admin-stat__icon">⭐</span><div><strong>${faNum(points)}</strong><span>امتیاز گروه‌های قابل مشاهده</span></div></div>
    </div>
    <div class="admin-card" style="margin-top:16px">
      <h3>دسترسی سریع</h3>
      <p>بخش موردنظر را انتخاب کن؛ فرم‌ها و فهرست‌ها همان‌جا به‌روز می‌شوند.</p>
      <div class="admin-quick-actions">
        ${quick.map((item) => `<button type="button" class="admin-quick-action" data-go="${item.id}"><strong>${item.icon} ${item.label}</strong><span>ورود به بخش ←</span></button>`).join("")}
      </div>
    </div>
    <div class="admin-grid admin-grid--three" style="margin-top:16px">
      ${houseIds.map((id) => `<div class="admin-card" style="margin:0"><h3>${houseChip(id)}</h3><strong style="color:${HOUSE_COLORS[id]};font-size:25px">${faNum(getHousePoints(id))}</strong><p>امتیاز فعلی گروه</p></div>`).join("")}
    </div>
    <div class="admin-card">
      <h3>آخرین تغییرات امتیاز</h3>
      ${recentScores.length ? `<div class="admin-list">${recentScores.map((entry) => `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(entry.targetName || entry.target)}</span><span class="admin-chip ${entry.delta >= 0 ? "admin-chip--success" : "admin-chip--danger"}">${entry.delta >= 0 ? "+" : ""}${faNum(entry.delta)}</span></div><div class="admin-list-item__meta">${escapeHtml(entry.actor)} · ${formatDateTime(entry.at)} · دلیل: ${escapeHtml(entry.reason || "بدون توضیح")}</div></div>`).join("")}</div>` : '<p class="admin-empty">هنوز تغییر امتیازی ثبت نشده است.</p>'}
    </div>
    <div class="admin-card">
      <h3>وضعیت بن‌های فعال</h3>
      ${bans.length ? `<div class="admin-list">${bans.slice(0, 4).map((ban) => `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(ban.targetName)}</span><span class="admin-chip admin-chip--danger">تا ${formatDateTime(ban.expiresAt)}</span></div><div class="admin-list-item__meta">${escapeHtml(CHANNEL_NAMES[ban.channel] || ban.channel)} · ${escapeHtml(ban.reason)}</div></div>`).join("")}</div>` : '<p class="admin-empty">بن فعالی در محدودهٔ دسترسی تو نیست.</p>'}
    </div>`;
}

function renderChallengeDay(date, index) {
  const configured = getConfiguredChallenge(date);
  const quests = getConfiguredQuestDefs(date, QUEST_DEFS);
  const title = configured && configured.title ? configured.title : `چالش ${formatDate(date)}`;
  const description = configured && configured.description ? configured.description : `مأموریت‌های روزانه برای ${formatDate(date)}`;
  return `<details class="admin-day" ${index === 0 ? "open" : ""}>
    <summary><span class="admin-day__number">${faNum(index + 1)}</span><span><span class="admin-day__title">${escapeHtml(title)}</span><br><span class="admin-day__date">${escapeHtml(formatDate(date))}</span></span></summary>
    <form data-form="challenge" data-date="${date}">
      <label class="admin-field"><span>عنوان چالش</span><input name="title" type="text" maxlength="180" value="${escapeHtml(title)}" required /></label>
      <label class="admin-field"><span>توضیح برای اعضا</span><textarea name="description" maxlength="1000">${escapeHtml(description)}</textarea></label>
      <div class="admin-quest-editor">
        ${quests.map((quest) => `<div class="admin-quest-row" data-quest-row data-quest-id="${escapeHtml(quest.id)}" data-step="${escapeHtml(quest.step || 1)}" data-icon="${escapeHtml(quest.icon || "✨")}">
          <div class="admin-quest-row__head"><strong>${escapeHtml(quest.icon || "✨")} ${escapeHtml(QUEST_NAMES[quest.id] || quest.id)}</strong><span>مأموریت</span></div>
          <label class="admin-field"><span>عنوان مأموریت</span><input data-field="title" type="text" maxlength="180" value="${escapeHtml(quest.title)}" required /></label>
          <div class="admin-field-row">
            <label class="admin-field"><span>هدف</span><input data-field="target" type="number" min="1" max="100000" value="${escapeHtml(quest.target)}" required /></label>
            <label class="admin-field"><span>واحد</span><input data-field="unit" type="text" maxlength="40" value="${escapeHtml(quest.unit || "")}" /></label>
            <label class="admin-field"><span>امتیاز</span><input data-field="reward" type="number" min="0" max="1000000" value="${escapeHtml(quest.reward)}" required /></label>
            <label class="admin-field"><span>گالیون</span><input data-field="galleons" type="number" min="0" max="1000000" value="${escapeHtml(quest.galleons)}" required /></label>
          </div>
        </div>`).join("")}
      </div>
      <div class="admin-form-actions"><button type="submit" class="admin-button">ذخیرهٔ چالش این روز</button><span class="admin-list-item__meta">تغییرات بلافاصله در داشبورد همان روز اعمال می‌شود.</span></div>
    </form>
  </details>`;
}

function renderChallenges() {
  if (!isFull()) return renderForbidden();
  content.innerHTML = `
    ${sectionHead("✨", "چالش‌های روزانهٔ ۷ روز آتی", "برای هر روز عنوان، توضیح و سه مأموریت موجود را ویرایش کن.")}
    <div class="admin-note">این تقویم از امروز شروع می‌شود. پس از ذخیره، مأموریت‌های همان تاریخ در بخش «مأموریت‌های روزانه» سایت با مقادیر تازه نمایش داده می‌شوند.</div>
    <div class="admin-days">${days.map(renderChallengeDay).join("")}</div>`;
}

function renderRiddle() {
  if (!isFull()) return renderForbidden();
  if (!days.includes(riddleDate)) riddleDate = days[0];
  const riddle = getConfiguredRiddle(riddleDate) || { q: "", hint: "", answers: [], reward: 30, galleons: 3 };
  const custom = Boolean(getConfiguredRiddle(riddleDate));
  content.innerHTML = `
    ${sectionHead("🦁", "تنظیم معما", "برای هر یک از هفت روز، پرسش، راهنمایی و پاسخ‌های پذیرفته‌شده را تعیین کن.")}
    <div class="admin-note ${custom ? "" : "admin-note--warning"}">${custom ? "معمای این روز با تنظیم مدیریت ذخیره شده است." : "برای این روز هنوز تنظیم اختصاصی نداری؛ معمأ پیش‌فرض سایت نمایش داده می‌شود."}</div>
    <div class="admin-riddle-layout">
      <div class="admin-date-list" aria-label="انتخاب روز معما">
        ${days.map((date) => `<button type="button" class="admin-date-button ${date === riddleDate ? "is-active" : ""}" data-riddle-date="${date}"><span>${escapeHtml(formatDate(date))}</span><span>${date === days[0] ? "امروز" : ""}</span></button>`).join("")}
      </div>
      <div class="admin-card">
        <h3>معمای ${escapeHtml(formatDate(riddleDate))}</h3>
        <form data-form="riddle" data-date="${riddleDate}">
          <label class="admin-field"><span>متن معما</span><textarea name="q" maxlength="1200" required>${escapeHtml(riddle.q)}</textarea></label>
          <label class="admin-field"><span>راهنمایی</span><textarea name="hint" maxlength="1000">${escapeHtml(riddle.hint || "")}</textarea></label>
          <label class="admin-field"><span>پاسخ‌های درست</span><textarea name="answers" maxlength="1800" required>${escapeHtml((riddle.answers || []).join("\n"))}</textarea><small>هر پاسخ را در یک خط بنویس؛ مقایسهٔ پاسخ بزرگ‌شوندهٔ فارسی و انگلیسی را نیز پشتیبانی می‌کند.</small></label>
          <div class="admin-field-row">
            <label class="admin-field"><span>امتیاز شخصی</span><input name="reward" type="number" min="0" max="1000000" value="${escapeHtml(riddle.reward ?? 30)}" required /></label>
            <label class="admin-field"><span>گالیون</span><input name="galleons" type="number" min="0" max="1000000" value="${escapeHtml(riddle.galleons ?? 3)}" required /></label>
          </div>
          <div class="admin-form-actions"><button type="submit" class="admin-button">ذخیرهٔ معما</button></div>
        </form>
      </div>
    </div>`;
}

function memberOptions(members, selected = "") {
  return members.map((member) => `<option value="${escapeHtml(member.id)}" ${selected === member.id ? "selected" : ""}>${escapeHtml(member.name)}${member.username ? ` (${escapeHtml(member.username)})` : ""} · ${escapeHtml(houseName(member.house))}</option>`).join("");
}

function renderScores() {
  const houseIds = isFull() ? HOUSE_IDS : [account.adminHouse];
  const canScoreMembers = isStaff(account);
  const members = visibleMembers();
  const warnings = getWarnings(isFull() ? {} : { house: account.adminHouse });
  const scoreLog = getScoreLog().filter((entry) => isFull() || entry.house === account.adminHouse).slice(0, 12);
  content.innerHTML = `
    ${sectionHead("⭐", "امتیاز اعضا و گروه‌ها", isFull() ? "امتیازدهی به اشخاص و گروه‌ها و مشاهدهٔ سابقه" : `مدیریت امتیاز اعضای ${houseName(account.adminHouse)} در محدودهٔ دسترسی تو`)}
    <div class="admin-grid admin-grid--three">
      ${houseIds.map((id) => `<div class="admin-card" style="margin:0"><h3>${houseChip(id)}</h3><strong style="color:${HOUSE_COLORS[id]};font-size:25px">${faNum(getHousePoints(id))}</strong><p>امتیاز گروه</p></div>`).join("")}
    </div>
    <div class="admin-score-forms${isFull() ? "" : " admin-score-forms--scoped"}" style="margin-top:16px">
      <div class="admin-card"><h3>افزودن امتیاز به عضو</h3><form class="admin-inline-form" data-form="award-member">
        <label class="admin-field"><span>عضو</span><select name="target" required ${members.length ? "" : "disabled"}>${memberOptions(members)}</select></label>
        <label class="admin-field"><span>مقدار امتیاز</span><input name="amount" type="number" min="1" max="1000000" value="10" required /></label>
        <label class="admin-field"><span>دلیل</span><input name="reason" type="text" maxlength="500" placeholder="مثلاً شرکت در چالش" required /></label>
        <button type="submit" class="admin-button" ${members.length ? "" : "disabled"}>ثبت امتیاز</button>
      </form></div>
      ${isFull() ? `<div class="admin-card"><h3>افزودن امتیاز به گروه</h3><form class="admin-inline-form" data-form="award-house">
        <label class="admin-field"><span>گروه</span><select name="target">${houseIds.map((id) => `<option value="${id}">${escapeHtml(houseName(id))}</option>`).join("")}</select></label>
        <label class="admin-field"><span>مقدار امتیاز</span><input name="amount" type="number" min="1" max="1000000" value="10" required /></label>
        <label class="admin-field"><span>دلیل</span><input name="reason" type="text" maxlength="500" placeholder="مثلاً پیروزی در رقابت" required /></label>
        <button type="submit" class="admin-button">ثبت امتیاز گروه</button>
      </form></div>` : ""}
    </div>${!isFull() ? `<div class="admin-note" style="margin-top:16px">می‌توانی امتیاز اعضای گروه خود را ثبت کنی؛ تغییر امتیاز گروه‌ها و افزودن عضو فقط در اختیار دسترسی کامل است.</div>` : ""}
    <div class="admin-card" style="margin-top:16px">
      <h3>فهرست اعضا و امتیازها <span class="admin-chip admin-chip--muted">${faNum(members.length)} نفر</span></h3>
      ${members.length ? `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>عضو</th><th>گروه</th><th>امتیاز</th><th>اخطارها</th>${canScoreMembers ? "<th>عملیات</th>" : ""}</tr></thead><tbody>
        ${members.map((member) => `<tr><td><span class="admin-table__name">${escapeHtml(member.name)}</span><br><span class="admin-table__username">${escapeHtml(member.username ? `@${member.username}` : "بدون نام کاربری")}</span></td><td>${houseChip(member.house)}</td><td><strong>${faNum(member.points)}</strong></td><td>${faNum(warnings.filter((warning) => warning.memberId === member.id).length)}</td>${canScoreMembers ? `<td><button type="button" class="admin-button admin-button--small admin-button--ghost" data-award-member="${escapeHtml(member.id)}">افزودن امتیاز</button></td>` : ""}</tr>`).join("")}
      </tbody></table></div>` : '<p class="admin-empty">عضوای در این گروه ثبت نشده‌اند.</p>'}
      ${isFull() ? `<details class="admin-member-form"><summary>＋ افزودن عضو جدید</summary><form data-form="member">
        <div class="admin-field-row">
          <label class="admin-field"><span>نام عضو</span><input name="name" type="text" maxlength="120" required /></label>
          <label class="admin-field"><span>نام کاربری (اختیاری)</span><input name="username" type="text" dir="ltr" maxlength="64" placeholder="username" /></label>
          <label class="admin-field"><span>گروه</span><select name="house">${HOUSE_IDS.map((id) => `<option value="${id}">${escapeHtml(houseName(id))}</option>`).join("")}</select></label>
          <label class="admin-field"><span>امتیاز اولیه</span><input name="points" type="number" min="0" max="1000000000" value="0" /></label>
        </div>
        <button type="submit" class="admin-button">افزودن به فهرست</button>
      </form></details>` : ""}
    </div>
    <div class="admin-card admin-score-log"><h3>سابقهٔ امتیازدهی</h3>${scoreLog.length ? `<div class="admin-list">${scoreLog.map((entry) => `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(entry.targetName || entry.target)}</span><span class="admin-chip ${entry.delta >= 0 ? "admin-chip--success" : "admin-chip--danger"}">${entry.delta >= 0 ? "+" : ""}${faNum(entry.delta)}</span></div><div class="admin-list-item__meta">${escapeHtml(entry.actor)} · ${formatDateTime(entry.at)}<br>${escapeHtml(entry.reason || "بدون دلیل")} · مجموع پس از تغییر: ${faNum(entry.after)}</div></div>`).join("")}</div>` : '<p class="admin-empty">هنوز سابقه‌ای ثبت نشده است.</p>'}</div>`;
}

function renderReports() {
  const all = visibleReports();
  const reports = all.filter((report) => reportFilter === "all" || report.status === reportFilter);
  content.innerHTML = `
    ${sectionHead("🦉", "گزارش‌های چت‌روم", isFull() ? "رسیدگی به همهٔ گزارش‌ها" : `رسیدگی به گزارش‌های مربوط به ${houseName(account.adminHouse)}`)}
    <div class="admin-quick-actions" style="margin-bottom:16px">
      ${[["all", "همه"], ["open", "باز"], ["resolved", "حل‌شده"], ["dismissed", "ردشده"]].map(([value, label]) => `<button type="button" class="admin-quick-action" data-report-filter="${value}" style="min-height:52px;${reportFilter === value ? "border-color:var(--admin-gold)" : ""}"><strong>${label}</strong><span>${faNum(all.filter((report) => value === "all" || report.status === value).length)} مورد</span></button>`).join("")}
    </div>
    ${reports.length ? `<div class="admin-list">${reports.map((report) => `<article class="admin-list-item">
      <div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(report.author)}</span><span class="admin-chip ${report.status === "open" ? "admin-chip--danger" : report.status === "resolved" ? "admin-chip--success" : "admin-chip--muted"}">${report.status === "open" ? "باز" : report.status === "resolved" ? "حل‌شده" : report.status === "dismissed" ? "ردشده" : "باز"}</span></div>
      <div class="admin-list-item__meta">${escapeHtml(CHANNEL_NAMES[report.channel] || report.channel)} · ${report.house ? houseChip(report.house) : "بدون گروه"} · ${formatDateTime(report.createdAt)}</div>
      <blockquote><strong>${escapeHtml(REPORT_REASONS[report.reason] || report.reason)}</strong><br>${escapeHtml(report.details || "توضیح تکمیلی ثبت نشده است.")}</blockquote>
      <div class="admin-list-item__meta">گزارش‌دهنده: ${escapeHtml(report.reporter)} · شناسهٔ پیام: ${escapeHtml(report.messageId)}</div>
      ${report.status === "open" ? `<form class="admin-report-form" data-report-form="${escapeHtml(report.id)}"><textarea class="admin-field" data-report-resolution="${escapeHtml(report.id)}" maxlength="1000" placeholder="نتیجهٔ رسیدگی یا یادداشت داخلی…" aria-label="یادداشت رسیدگی"></textarea><div class="admin-report-actions"><button type="button" class="admin-button admin-button--small" data-report-action="resolved" data-report-id="${escapeHtml(report.id)}">حل و بسته کردن</button><button type="button" class="admin-button admin-button--small admin-button--ghost" data-report-action="dismissed" data-report-id="${escapeHtml(report.id)}">رد گزارش</button></div></form>` : `<div class="admin-list-item__meta">رسیدگی توسط ${escapeHtml(report.handledBy || "مدیر")} · ${formatDateTime(report.resolvedAt)}${report.resolution ? `<br>یادداشت: ${escapeHtml(report.resolution)}` : ""}</div><div class="admin-report-actions"><button type="button" class="admin-button admin-button--small admin-button--ghost" data-report-action="open" data-report-id="${escapeHtml(report.id)}">ازسرگیری رسیدگی</button></div>`}
    </article>`).join("")}</div>` : '<div class="admin-card admin-empty">گزارشی در این فیلتر وجود ندارد. وقتی کاربری از دکمهٔ «گزارش» در چت استفاده کند، اینجا ظاهر می‌شود.</div>'}`;
}

function renderWarnings() {
  const members = visibleMembers();
  const warnings = getWarnings(isFull() ? {} : { house: account.adminHouse });
  content.innerHTML = `
    ${sectionHead("⚠️", "اخطار اعضا", isFull() ? "ثبت اخطار برای هر عضو" : `ثبت اخطار فقط برای اعضای ${houseName(account.adminHouse)}`)}
    <div class="admin-card"><h3>ثبت اخطار جدید</h3>
      ${members.length ? `<form data-form="warning"><div class="admin-field-row">
        <label class="admin-field"><span>عضو</span><select name="target">${memberOptions(members)}</select></label>
        <label class="admin-field"><span>شدت اخطار</span><select name="severity"><option value="low">خفیف</option><option value="medium" selected>متوسط</option><option value="high">جدی</option></select></label>
      </div><label class="admin-field"><span>دلیل اخطار</span><textarea name="reason" maxlength="1000" placeholder="توضیح روشن برای ثبت در سابقه…" required></textarea></label><button type="submit" class="admin-button">ثبت اخطار</button></form>` : '<p class="admin-empty">برای ثبت اخطار، عضوی در محدودهٔ دسترسی تو باید در فهرست اعضا باشد.</p>'}
    </div>
    <div class="admin-card"><h3>سابقهٔ اخطارها <span class="admin-chip admin-chip--muted">${faNum(warnings.length)}</span></h3>
      ${warnings.length ? `<div class="admin-list">${warnings.map((warning) => `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(warning.targetName)}</span><span class="admin-chip ${warning.severity === "high" ? "admin-chip--danger" : "admin-chip--muted"}">${escapeHtml(SEVERITY_NAMES[warning.severity] || warning.severity)}</span></div><div class="admin-list-item__meta">${houseChip(warning.house)} · ${formatDateTime(warning.at)} · توسط ${escapeHtml(warning.actor)}</div><p>${escapeHtml(warning.reason)}</p></div>`).join("")}</div>` : '<p class="admin-empty">هنوز اخطاری ثبت نشده است.</p>'}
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
    ${sectionHead("🚫", "بن چت و طومار", "محدودیت زمانی برای یک عضو در چت، طومار یا هر دو بخش")}
    <div class="admin-note admin-note--warning">بن فقط برای دسترسی کامل فعال است. پس از انقضای مدت یا لغو دستی، محدودیت خودکار برداشته می‌شود.</div>
    <div class="admin-card"><h3>ایجاد بن جدید</h3>
      ${members.length ? `<form data-form="ban"><div class="admin-field-row">
        <label class="admin-field"><span>عضو</span><select name="target">${memberOptions(members)}</select></label>
        <label class="admin-field"><span>بخش</span><select name="channel"><option value="chat">چت‌روم</option><option value="scrolls">طومار / توییت</option><option value="both">هر دو</option></select></label>
        <label class="admin-field"><span>مدت</span><input name="duration" type="number" min="1" max="10000" value="24" required /></label>
        <label class="admin-field"><span>واحد مدت</span><select name="unit"><option value="hours">ساعت</option><option value="days">روز</option></select></label>
      </div><label class="admin-field"><span>دلیل بن</span><textarea name="reason" maxlength="1000" placeholder="دلیل محدودیت را بنویس…" required></textarea></label><button type="submit" class="admin-button">ثبت بن</button></form>` : '<p class="admin-empty">ابتدا از بخش امتیازها عضوی اضافه کن.</p>'}
    </div>
    <div class="admin-card"><h3>بن‌های فعال <span class="admin-chip admin-chip--danger">${faNum(active.length)}</span></h3>
      ${active.length ? `<div class="admin-list">${active.map((ban) => `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(ban.targetName)}</span><span class="admin-chip admin-chip--danger">فعال</span></div><div class="admin-list-item__meta">${escapeHtml(CHANNEL_NAMES[ban.channel])} · تا ${formatDateTime(ban.expiresAt)} · توسط ${escapeHtml(ban.actor)}</div><p>${escapeHtml(ban.reason)}</p><button type="button" class="admin-button admin-button--small admin-button--ghost" data-lift-ban="${escapeHtml(ban.id)}">لغو زودهنگام بن</button></div>`).join("")}</div>` : '<p class="admin-empty">بن فعالی ثبت نشده است.</p>'}
    </div>
    <details class="admin-card"><summary style="color:var(--admin-gold);cursor:pointer">تاریخچهٔ بن‌ها (${faNum(bans.length)})</summary><div class="admin-list" style="margin-top:14px">${bans.length ? bans.map((ban) => { const [label, kind] = banStatus(ban); return `<div class="admin-list-item"><div class="admin-list-item__head"><span class="admin-list-item__title">${escapeHtml(ban.targetName)}</span><span class="admin-chip admin-chip--${kind}">${label}</span></div><div class="admin-list-item__meta">${escapeHtml(CHANNEL_NAMES[ban.channel])} · ${formatDateTime(ban.createdAt)} تا ${formatDateTime(ban.expiresAt)}<br>${escapeHtml(ban.reason)}</div>${!ban.liftedAt && Number(ban.expiresAt) > Date.now() ? `<button type="button" class="admin-button admin-button--small admin-button--ghost" data-lift-ban="${escapeHtml(ban.id)}">لغو بن</button>` : ""}</div>`; }).join("") : '<p class="admin-empty">تاریخچه‌ای وجود ندارد.</p>'}</div></details>`;
}

function renderSection(section) {
  if (!account) return;
  switch (section) {
    case "challenges": renderChallenges(); break;
    case "riddle": renderRiddle(); break;
    case "scores": renderScores(); break;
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
    galleons: row.querySelector('[data-field="galleons"]').value,
    step: row.dataset.step,
    icon: row.dataset.icon,
  }));
  const result = await saveChallenge(form.dataset.date, { title: field(form, "title"), description: field(form, "description"), quests });
  if (resultMessage(result, "چالش روز ذخیره شد.")) renderChallenges();
}

async function handleRiddle(form) {
  const result = await saveRiddle(form.dataset.date, {
    q: field(form, "q"),
    hint: field(form, "hint"),
    answers: field(form, "answers").split(/[\n,،]+/).map((s) => s.trim()).filter(Boolean),
    reward: field(form, "reward"),
    galleons: field(form, "galleons"),
  });
  if (resultMessage(result, "معما ذخیره شد و در سایت اعمال شد.")) renderRiddle();
}

async function handleWarning(form) {
  const target = field(form, "target");
  if (!visibleMembers().some((member) => member.id === target)) {
    toast("عضو انتخاب‌شده در محدودهٔ دسترسی تو نیست.", "error");
    return;
  }
  const result = await addWarning({ target, reason: field(form, "reason"), severity: field(form, "severity"), actor: actor() });
  if (resultMessage(result, "اخطار در سابقهٔ عضو ثبت شد.")) renderWarnings();
}

async function handleBan(form) {
  const result = await addBan({ target: field(form, "target"), channel: field(form, "channel"), duration: field(form, "duration"), unit: field(form, "unit"), reason: field(form, "reason"), actor: actor() });
  if (resultMessage(result, "بن با مدت مشخص ثبت شد.")) renderBans();
}

content.addEventListener("submit", async (event) => {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  if (!account || !isStaff(account)) return;
  switch (form.dataset.form) {
    case "challenge": if (isFull()) await handleChallenge(form); break;
    case "riddle": if (isFull()) await handleRiddle(form); break;
    case "warning": await handleWarning(form); break;
    case "ban": if (isFull()) await handleBan(form); break;
    case "award-member": {
      const target = field(form, "target");
      if (!visibleMembers().some((member) => member.id === target)) {
        toast("عضو انتخاب‌شده در محدودهٔ دسترسی تو نیست.", "error");
        return;
      }
      const result = await adjustMemberPoints(target, field(form, "amount"), { actor: actor(), reason: field(form, "reason") });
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
  const reportAction = event.target.closest("[data-report-action]");
  if (reportAction) {
    const id = reportAction.dataset.reportId;
    if (!visibleReports().some((report) => report.id === id)) {
      toast("این گزارش در محدودهٔ دسترسی تو نیست.", "error");
      return;
    }
    const textarea = Array.from(content.querySelectorAll("[data-report-resolution]")).find((element) => element.dataset.reportResolution === id);
    const result = await resolveReport(id, reportAction.dataset.reportAction, { handledBy: actor(), resolution: textarea ? textarea.value : "" });
    if (resultMessage(result, "وضعیت گزارش به‌روز شد.")) renderReports();
    return;
  }
  const lift = event.target.closest("[data-lift-ban]");
  if (lift) {
    if (!isFull()) return;
    const result = await liftBan(lift.dataset.liftBan, { actor: actor() });
    if (resultMessage(result, "بن لغو شد و محدودیت برداشته شد.")) renderBans();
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
    if (!isStaff(result.account)) { status.textContent = "این حساب دسترسی مدیریت ندارد؛ با حساب ناظر وارد شو."; return; }
    status.textContent = "ورود موفق؛ در حال باز کردن پنل…";
    status.classList.add("is-success");
    showApp(result.account);
  } catch (error) {
    status.textContent = "ورود انجام نشد؛ دوباره تلاش کن.";
  } finally {
    button.disabled = false;
    button.textContent = "ورود به پنل";
  }
});

$("adminLogout").addEventListener("click", () => {
  /* Leaving the staff panel must not end the member's account session.
     The shared navigation logout remains the explicit full-logout action. */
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
