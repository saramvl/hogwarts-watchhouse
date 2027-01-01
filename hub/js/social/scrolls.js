/**
 * scrolls.js — طومار جادویی (تا ۳۰۰ کلمه، هشتگ‌های پویا فقط برای جست‌وجو، رنگ‌بندی گروهی بدون برچسب متن)
 */

import { HOUSES } from "../store.js";

const MAX_WORDS = 300;

const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const faNum = (n) => Number(n || 0).toLocaleString("fa-IR");
const initials = (name) => String(name || "?").trim().charAt(0);
const countWords = (text) => {
  const trimmed = String(text || "").trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
};

function houseVars(houseId) {
  const house = HOUSES[houseId] || HOUSES.gryffindor;
  return `style="--badge-main:${house.main};--badge-glow:${house.glow}"`;
}

function formatText(text) {
  return escapeHtml(text).replace(/(^|\s)(#[\p{L}\p{N}_\u200c]+)/gu, (_, pre, tag) =>
    `${pre}<span class="scroll-post__hashtag" data-tag="${tag}">${tag}</span>`);
}

export function init({ root, store, ui }) {
  let draft = "";
  let openReply = null;
  let filterTag = "";
  let searchQuery = "";
  let searchTags = [];
  let searchTimer = null;
  let banTimer = null;

  function renderPost(post) {
    const original = post.original || (post.repostOf ? store.getScrolls().find((p) => p.id === post.repostOf) : null);
    const body = original || post;
    return `
      <article class="scroll-post ${post.repostOf ? "is-repost" : ""}" data-post="${post.id}" data-house="${escapeHtml(body.house || "")}" ${houseVars(body.house)}>
        ${post.repostOf ? `<p class="scroll-post__repost-label">${escapeHtml(post.author)} بازنشر کرد</p>` : ""}
        <div class="scroll-post__head">
          <span class="scroll-post__avatar" aria-hidden="true">${initials(body.author)}</span>
          <div class="scroll-post__who">
            <span class="scroll-post__name">${escapeHtml(body.author)}</span>
            <time class="scroll-post__time">${escapeHtml(post.time)}</time>
          </div>
        </div>
        <p class="scroll-post__text">${formatText(body.text)}</p>
        ${body.grid && !body.text.includes(body.grid) ? `<div class="scroll-post__grid" aria-label="نتیجه حدس طلسم">${escapeHtml(body.grid)}</div>` : ""}
        <div class="scroll-post__actions">
          <button type="button" class="scroll-post__action ${body.liked ? "is-liked" : ""}" data-like="${body.id}" aria-pressed="${body.liked}">
            <span class="scroll-post__like-icon" aria-hidden="true">${body.liked ? "🔆" : "✨"}</span> لوموس ${faNum(body.likes)}
          </button>
          <button type="button" class="scroll-post__action ${body.reposted ? "is-liked" : ""}" data-repost="${body.id}" aria-pressed="${body.reposted}">
            <span aria-hidden="true">🦉</span> بازنشر ${faNum(body.reposts)}
          </button>
          <button type="button" class="scroll-post__action" data-reply="${body.id}">
            <span aria-hidden="true">💬</span> پاسخ ${faNum((body.replies || []).length)}
          </button>
        </div>
        ${(body.replies || []).length ? `
          <div class="scroll-post__replies">
            ${body.replies.map((r) => `<div class="scroll-post__reply" ${houseVars(r.house)}><strong>${escapeHtml(r.author)}</strong>: ${formatText(r.text)}</div>`).join("")}
          </div>` : ""}
        ${openReply === body.id && !post.repostOf ? `
          <form class="scroll-post__reply-form" data-reply-form="${body.id}" autocomplete="off">
            <input class="hub-input" type="text" maxlength="1000" placeholder="پاسخت را بنویس…" aria-label="متن پاسخ" />
            <button class="hub-btn hub-btn--sm" type="submit">ارسال</button>
          </form>` : ""}
      </article>`;
  }

  function renderFeed() {
    const posts = store.getScrolls();
    if (!posts.length) {
      return `<p class="hub-empty">${filterTag ? `طوماری با ${escapeHtml(filterTag)} پیدا نشد.` : "هنوز طوماری نوشته نشده."}</p>`;
    }
    return posts.map(renderPost).join("");
  }

  function render() {
    const user = store.getUser();
    const words = countWords(draft);
    const overLimit = words > MAX_WORDS;
    const ban = typeof store.getBanStatus === "function" ? store.getBanStatus("scrolls") : null;
    if (banTimer) {
      window.clearTimeout(banTimer);
      banTimer = null;
    }
    if (ban) {
      const delay = Math.max(0, Number(ban.expiresAt) - Date.now());
      banTimer = window.setTimeout(() => { banTimer = null; render(); }, Math.min(delay + 100, 2147483647));
    }
    const banDate = ban ? new Date(ban.expiresAt).toLocaleString("fa-IR", { dateStyle: "medium", timeStyle: "short" }) : "";

    root.innerHTML = `
      <article class="hub-card" aria-labelledby="scrollsTitle">
        <div class="hub-card__head">
          <div class="hub-card__title-group">
            <span class="hub-card__icon" aria-hidden="true">📜</span>
            <div>
              <h3 class="hub-card__title" id="scrollsTitle">طومار جادویی</h3>
            </div>
          </div>
          ${filterTag
            ? `<button type="button" class="hub-chip" data-clear-filter title="حذف فیلتر">${escapeHtml(filterTag)} ✕</button>`
            : ""}
        </div>

        <form class="scroll-search" id="scrollSearchForm" autocomplete="off">
          <div class="scroll-search__row">
            <input class="hub-input" id="scrollTagSearch" type="text" placeholder="جست‌وجوی هشتگ…" value="${escapeHtml(searchQuery)}" aria-label="جست‌وجوی هشتگ" />
            <button class="hub-btn hub-btn--ghost hub-btn--sm" type="submit">جست‌وجو</button>
          </div>
          ${searchTags.length ? `
            <div class="scroll-search__results">
              ${searchTags.map((item) => `<button type="button" class="scroll-search__chip" data-tag="${escapeHtml(item.tag)}">${escapeHtml(item.tag)}</button>`).join("")}
            </div>` : ""}
        </form>

        ${ban ? `<div class="scroll-ban" role="alert">بن طومار فعال است؛ تا ${banDate} نمی‌توانی طومار یا پاسخ بنویسی. دلیل: ${escapeHtml(ban.reason)}</div>` : ""}

        <form class="scroll-composer" id="scrollComposer" autocomplete="off">
          <div class="scroll-composer__row">
            <span class="scroll-composer__avatar" aria-hidden="true">${initials(user.name)}</span>
            <div class="scroll-composer__body">
              <textarea class="scroll-composer__textarea" id="scrollText" placeholder="چه چیزی در سر داری؟" aria-label="متن طومار" ${ban ? "disabled" : ""}>${escapeHtml(draft)}</textarea>
              <div class="scroll-composer__tools">
                <span class="scroll-composer__counter ${overLimit ? "is-over" : ""}" id="scrollCounter">${faNum(words)} / ${faNum(MAX_WORDS)} کلمه</span>
                <button class="hub-btn hub-btn--sm scroll-composer__publish" type="submit" style="margin:0" ${ban || overLimit ? "disabled" : ""}>ارسال</button>
              </div>
            </div>
          </div>
        </form>

        <div class="scrolls__feed" id="scrollsFeed">${renderFeed()}</div>
      </article>`;
  }

  function refreshFeed() {
    const feed = root.querySelector("#scrollsFeed");
    if (feed) feed.innerHTML = renderFeed();
    else render();
  }

  async function refreshTagSearch() {
    const q = searchQuery.trim();
    if (!q) {
      searchTags = [];
      return;
    }
    try {
      searchTags = await store.searchHashtags(q);
    } catch {
      searchTags = [];
    }
  }

  root.addEventListener("input", (event) => {
    if (event.target.id === "scrollText") {
      draft = event.target.value;
      const words = countWords(draft);
      const over = words > MAX_WORDS;
      const counter = root.querySelector("#scrollCounter");
      if (counter) {
        counter.textContent = `${faNum(words)} / ${faNum(MAX_WORDS)} کلمه`;
        counter.classList.toggle("is-over", over);
      }
      const btn = root.querySelector("#scrollComposer button[type='submit']");
      if (btn) btn.disabled = over;
    }
    if (event.target.id === "scrollTagSearch") {
      searchQuery = event.target.value;
      if (searchTimer) window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(async () => {
        await refreshTagSearch();
        render();
        const input = root.querySelector("#scrollTagSearch");
        if (input) {
          input.focus({ preventScroll: true });
          input.setSelectionRange(input.value.length, input.value.length);
        }
      }, 280);
    }
  });

  root.addEventListener("click", async (event) => {
    const like = event.target.closest("[data-like]");
    if (like) {
      const res = await store.toggleLike(like.dataset.like);
      if (res.ok && res.liked) ui.toast("لوموس!", "🔆");
      else if (!res.ok) ui.toast(res.message || "عملیات انجام نشد.", "🚫");
      return;
    }

    const repost = event.target.closest("[data-repost]");
    if (repost) {
      const res = await store.retweet(repost.dataset.repost);
      if (res.ok && res.reposted) ui.toast("بازنشر شد.", "🦉");
      else if (!res.ok) ui.toast(res.message || "عملیات انجام نشد.", "🚫");
      return;
    }

    const reply = event.target.closest("[data-reply]");
    if (reply) {
      openReply = openReply === reply.dataset.reply ? null : reply.dataset.reply;
      refreshFeed();
      root.querySelector(`[data-reply-form="${openReply}"] input`)?.focus({ preventScroll: true });
      return;
    }

    const hashtag = event.target.closest("[data-tag]");
    if (hashtag) {
      filterTag = hashtag.dataset.tag;
      searchQuery = "";
      searchTags = [];
      await store.loadScrolls(filterTag).catch(() => {});
      render();
      return;
    }

    if (event.target.closest("[data-clear-filter]")) {
      filterTag = "";
      await store.loadScrolls("").catch(() => {});
      render();
    }
  });

  root.addEventListener("submit", async (event) => {
    if (event.target.id === "scrollSearchForm") {
      event.preventDefault();
      if (searchTimer) window.clearTimeout(searchTimer);
      const q = searchQuery.trim();
      if (!q) {
        filterTag = "";
        searchTags = [];
        await store.loadScrolls("").catch(() => {});
        render();
        return;
      }
      filterTag = q.startsWith("#") ? q : `#${q}`;
      await refreshTagSearch();
      await store.loadScrolls(filterTag).catch(() => {});
      render();
      return;
    }

    if (event.target.id === "scrollComposer") {
      event.preventDefault();
      const textarea = root.querySelector("#scrollText");
      const text = (textarea?.value || "").trim();
      if (!text) {
        ui.toast("متن طومار خالی است.", "📜");
        return;
      }
      if (countWords(text) > MAX_WORDS) {
        ui.toast(`حداکثر ${faNum(MAX_WORDS)} کلمه مجاز است.`, "⚠️");
        return;
      }
      const btn = event.target.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      const res = await store.addScroll({ text });
      if (btn) btn.disabled = false;
      if (!res.ok) {
        ui.toast(res.message || "طومار ارسال نشد.", "🚫");
        render();
        return;
      }
      draft = "";
      filterTag = "";
      ui.toast("طومار ارسال شد.", "🦉");
      render();
      return;
    }

    const form = event.target.closest("[data-reply-form]");
    if (form) {
      event.preventDefault();
      const input = form.querySelector("input");
      const text = (input?.value || "").trim();
      if (!text) return;
      const res = await store.addReply(form.dataset.replyForm, text);
      if (!res.ok) {
        ui.toast(res.message || "پاسخ ارسال نشد.", "🚫");
        render();
        return;
      }
      openReply = null;
      refreshFeed();
    }
  });

  store.subscribe(({ type }) => {
    if (type === "ban") {
      ui.toast("بن طومار فعال شد.", "🚫");
      render();
    } else if (type === "scroll") {
      render();
    } else if (["remoteSync"].includes(type)) {
      if (!store.getScrolls().length && window.HogwartsAuth?.canAccessProtected?.()) {
        store.loadScrolls(filterTag).catch(() => {});
      }
      render();
    }
  });

  render();
  if (window.HogwartsAuth?.canAccessProtected?.()) store.loadScrolls("").catch(() => {});
  return { refresh: render };
}
