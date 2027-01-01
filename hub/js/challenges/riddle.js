/**
 * riddle.js — کشف معما (+۳۰ امتیاز شخصی) — بررسی پاسخ در سمت سرور
 */

const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

const faNum = (value) => Number(value || 0).toLocaleString("fa-IR");

export function dailyRiddle() {
  return null;
}

export function init({ root, store, ui }) {
  let showHint = false;
  let feedback = "";
  let feedbackOk = false;
  let submitting = false;

  function render() {
    const riddle = store.getRiddle() || {};
    const solved = Boolean(riddle.solved);
    const savedAnswer = riddle.answer || "";
    const reward = Number(riddle.reward ?? 30);
    const galleons = Number(riddle.galleons ?? 3);

    root.innerHTML = `
      <article class="hub-card" aria-labelledby="riddleTitle">
        <div class="hub-card__head">
          <div class="hub-card__title-group">
            <span class="hub-card__icon" aria-hidden="true">🦁</span>
            <div>
              <h3 class="hub-card__title" id="riddleTitle">کشف معما</h3>
              <p class="hub-card__sub">معمای روزانه · پاسخ درست: +${faNum(reward)} امتیاز شخصی و +${faNum(galleons)} گالیون</p>
            </div>
          </div>
          <span class="hub-chip">${solved ? "حل شد ✨" : `+${faNum(reward)} امتیاز شخصی`}</span>
        </div>

        <p class="riddle__text">${escapeHtml(riddle.q || "در حال بارگذاری معمای امروز…")}</p>

        ${solved ? `
          <div class="spell__result">
            <strong>معما حل شد! 🦁</strong> پاسخ درست «${escapeHtml(riddle.canonicalAnswer || savedAnswer)}» بود و ${faNum(reward)} امتیاز شخصی اضافه شد.
          </div>
        ` : `
          <form class="riddle__form" id="riddleForm" autocomplete="off">
            <input class="hub-input" id="riddleInput" type="text" placeholder="پاسخ معما را بنویس…" value="${escapeHtml(savedAnswer)}" aria-label="پاسخ معما" ${submitting ? "disabled" : ""} />
            <button class="hub-btn" type="submit" ${submitting ? "disabled" : ""}>${submitting ? "در حال بررسی…" : "ثبت پاسخ"}</button>
          </form>
          ${feedback ? `<p class="riddle__feedback ${feedbackOk ? "is-ok" : "is-bad"}">${escapeHtml(feedback)}</p>` : ""}
          <button type="button" class="hub-btn hub-btn--ghost hub-btn--sm" id="riddleHintBtn" style="margin-top:9px">
            ${showHint ? "پنهان کردن راهنمایی" : "راهنمایی معما"}
          </button>
          ${showHint && riddle.hint ? `<p class="riddle__hint">💡 ${escapeHtml(riddle.hint)}</p>` : ""}
        `}
      </article>`;
  }

  root.addEventListener("submit", async (event) => {
    if (event.target.id !== "riddleForm" || submitting) return;
    event.preventDefault();
    const input = root.querySelector("#riddleInput");
    if (!input) return;
    const answer = input.value.trim();
    if (!answer) {
      feedback = "هنوز منتظر پاسخ هستی؛ پاسخی بنویس.";
      feedbackOk = false;
      render();
      return;
    }

    submitting = true;
    render();
    try {
      const result = await store.submitRiddleAnswer(answer);
      if (result.correct) {
        if (!result.alreadySolved) {
          const reward = Number(result.reward ?? 30);
          const galleons = Number(result.galleons ?? 3);
          ui.toast(`پاسخ درست! +${faNum(reward)} امتیاز شخصی و +${faNum(galleons)} گالیون 🦁`, "✨");
        }
        feedback = "";
      } else {
        feedback = "پاسخ هنوز درست نیست؛ دوباره تلاش کن.";
        feedbackOk = false;
      }
    } catch (err) {
      feedback = err.message || "بررسی پاسخ انجام نشد؛ دوباره تلاش کن.";
      feedbackOk = false;
    } finally {
      submitting = false;
      render();
    }
  });

  root.addEventListener("click", async (event) => {
    if (event.target.closest("#riddleHintBtn")) {
      showHint = !showHint;
      if (showHint && !store.getRiddle()?.hint) {
        await store.loadRiddle(true).catch(() => {});
      }
      render();
    }
  });

  store.subscribe(({ type }) => {
    if (["daily", "remoteSync"].includes(type)) render();
  });

  if (!store.getRiddle()?.q && window.HogwartsAuth?.canAccessProtected?.()) {
    store.loadRiddle(false).catch(() => {});
  }
  render();
  return { get riddle() { return store.getRiddle(); } };
}
