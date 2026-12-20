import {
  MAX_FREEZES, FREEZE_EVERY, addDays, computeStreak, dailyTotals, dayKey, dayQualifies,
  daysToNextFreeze, emptyData, formatClock, formatDuration, isValidDayKey, monthStart,
  normalizeData, parseDay, sumRange, weekStart,
} from "./logic.js";

const VERSION = "1.0.0";
const KEY = "readingStreak.v1";
const INSTALL_KEY = "readingStreak.installDismissed";

// ---------- Small helpers ----------

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const fmtDay = (key, opts = { weekday: "short", day: "numeric", month: "short" }) => parseDay(key).toLocaleDateString("en-GB", opts);
const fmtTime = (ms) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const toInt = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
};

const ICONS = {
  flame: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.6 1.8c.4 3 2.3 4.7 3.9 6.5 1.5 1.7 2.7 3.5 2.7 6.2A7.2 7.2 0 0 1 12 21.7a7.2 7.2 0 0 1-7.2-7.2c0-2.6 1.1-4.6 2.9-6.3.1 1.9.8 3.3 2.2 4.1-.3-4.2 1.1-7.6 2.7-10.5Zm-.3 11.4c-1.6 1.4-2.6 2.7-2.6 4.3a2.3 2.3 0 0 0 4.6 0c0-1.5-.8-2.9-2-4.3Z"/></svg>',
  snow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 2.5L15 4M9 20l3-2.5 3 2.5M3.5 10.5l3.8-.6L6 6.4M20.5 13.5l-3.8.6 1.3 3.5M3.5 13.5l3.8.6L6 17.6M20.5 10.5l-3.8-.6L18 6.4"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  checkCircle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><path d="m7.5 12.3 3 3 6-6.3"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 6.5C9.5 4.8 6.5 4.5 3 5v13.5c3.5-.5 6.5-.2 9 1.5 2.5-1.7 5.5-2 9-1.5V5c-3.5-.5-6.5-.2-9 1.5ZM12 6.5V20"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 20.5h18M6.5 17v-5M12 17V6M17.5 17v-8"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 4.8v14.4c0 .8.9 1.3 1.6.8l11-7.2a1 1 0 0 0 0-1.6l-11-7.2c-.7-.5-1.6 0-1.6.8Z"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
};

// ---------- Data ----------

let data = load();
const ui = { view: "today", range: 7, calMonth: monthStart(dayKey()), selectedDay: null, historyLimit: 10, today: dayKey(), activeBar: null };

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    return raw ? normalizeData(JSON.parse(raw)) : emptyData();
  } catch {
    // Keep the unreadable copy instead of overwriting it.
    if (raw) try { localStorage.setItem(`${KEY}.unreadable-${Date.now()}`, raw); } catch { /* ignore */ }
    return emptyData();
  }
}

let persistAsked = false;
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    toast("Could not save. Your phone's storage may be full.");
  }
  if (!persistAsked && navigator.storage?.persist) {
    persistAsked = true;
    navigator.storage.persist().catch(() => {});
  }
}

function derive() {
  const today = dayKey();
  const totals = dailyTotals(data.sessions);
  const streak = computeStreak(totals, data.settings, today);
  const todayRow = totals.get(today) || { seconds: 0, pages: 0, sessions: 0 };
  return { today, totals, streak, todayRow };
}

const bookById = (id) => data.books.find((b) => b.id === id) || null;
const currentBook = () => {
  const b = bookById(data.currentBookId);
  return b && b.status === "reading" ? b : null;
};
const readingBooks = () => data.books.filter((b) => b.status === "reading");

function bookStats(bookId) {
  let seconds = 0;
  let pages = 0;
  let sessions = 0;
  for (const s of data.sessions) {
    if (s.bookId === bookId) {
      seconds += s.seconds;
      pages += s.pages;
      sessions += 1;
    }
  }
  return { seconds, pages, sessions };
}

function goalText(s = data.settings) {
  const parts = [];
  if (s.minMinutes > 0) parts.push(`${s.minMinutes} min`);
  if (s.minPages > 0) parts.push(plural(s.minPages, "page"));
  return parts.length ? parts.join(" or ") : "any reading";
}

// Fraction 0..1 of today's minimum, optionally with unsaved timer seconds.
function goalProgress(row, extraSeconds = 0) {
  const s = data.settings;
  const probe = { ...row, seconds: row.seconds + extraSeconds, sessions: row.sessions + (extraSeconds > 0 ? 1 : 0) };
  if (dayQualifies(probe, s)) return 1;
  let f = 0;
  if (s.minMinutes > 0) f = Math.max(f, probe.seconds / (s.minMinutes * 60));
  if (s.minPages > 0) f = Math.max(f, row.pages / s.minPages);
  return Math.min(1, f);
}

const timerElapsed = (t = data.timer, now = Date.now()) => (t ? t.accumulatedMs + (t.runningSince ? now - t.runningSince : 0) : 0);

// ---------- Rendering ----------

function render() {
  const d = derive();
  if (ui.view === "today") renderToday(d);
  if (ui.view === "progress") renderProgress(d);
  if (ui.view === "books") renderBooks();
  if (ui.view === "more") renderMore();
}

function renderToday(d) {
  const { streak, todayRow, today } = d;
  $("#todayDate").textContent = parseDay(today).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  $("#installBanner").hidden = isStandalone() || localStorage.getItem(INSTALL_KEY) === "1";

  // Streak card
  const card = $("#streakCard");
  card.classList.toggle("lit", streak.doneToday);
  $("#flame").innerHTML = ICONS.flame;
  $("#streakNum").textContent = streak.current;
  const yesterdayFrozen = streak.frozenDays.has(addDays(today, -1));
  let msg;
  if (streak.doneToday) msg = streak.current > 1 ? "Today counts. See you tomorrow!" : "Day one done. Come back tomorrow!";
  else if (streak.current > 0 && yesterdayFrozen) msg = "A freeze saved your streak yesterday. Read today: two missed days in a row end it.";
  else if (streak.current > 0) msg = `Read ${goalText()} today to make it ${streak.current + 1}.`;
  else if (data.sessions.length) msg = `Start a new streak: read ${goalText()} today.`;
  else msg = `Your first day: read just ${goalText()}.`;
  $("#streakMsg").textContent = msg;

  // Last 7 days
  const first = data.sessions.reduce((m, s) => (m && m < s.day ? m : s.day), null);
  const strip = [];
  for (let i = 6; i >= 0; i--) {
    const k = addDays(today, -i);
    const row = d.totals.get(k);
    const ok = dayQualifies(row, data.settings);
    let cls = "missed";
    let icon = "";
    let label = "nothing read";
    if (ok) { cls = "done"; icon = ICONS.check; label = "minimum reached"; }
    else if (streak.frozenDays.has(k)) { cls = "frozen"; icon = ICONS.snow; label = "missed, saved by a streak freeze"; }
    else if (k === today) { cls = "today"; label = row ? "started, minimum not reached yet" : "not read yet"; }
    else if (row) { cls = "partial"; label = "read, but under the minimum"; }
    else if (!first || k < first) { cls = "before"; label = "before you started"; }
    if (k === today && ok) cls = "today done";
    const name = k === today ? "Today" : fmtDay(k, { weekday: "long" });
    strip.push(`<li class="${cls}${k === today ? " is-today" : ""}" aria-label="${esc(name)}: ${label}"><span class="dot">${icon}</span>${esc(fmtDay(k, { weekday: "narrow" }))}</li>`);
  }
  $("#weekStrip").innerHTML = strip.join("");

  const toNext = daysToNextFreeze(streak);
  const freezeNote = streak.freezes >= MAX_FREEZES ? "full" : `next in ${plural(toNext, "day")}`;
  $("#freezeChip").innerHTML = `${ICONS.snow}<span><b>${streak.freezes}</b> ${streak.freezes === 1 ? "freeze" : "freezes"} · ${freezeNote}</span>`;
  $("#freezeChip").setAttribute("aria-label", `${plural(streak.freezes, "streak freeze")}, ${freezeNote}. How freezes work`);
  $("#bestChip").innerHTML = `Best: <b>${plural(streak.longest, "day")}</b>`;

  // Today goal
  const prog = goalProgress(todayRow);
  const done = streak.doneToday;
  const pagesPart = todayRow.pages ? ` · ${plural(todayRow.pages, "page")}` : "";
  $("#todayValue").textContent = formatDuration(todayRow.seconds) + pagesPart;
  const status = $("#goalStatus");
  status.className = "goal-status" + (done ? " ok" : "");
  status.innerHTML = done ? `${ICONS.checkCircle}<span>Done</span>` : `<span>Goal: ${esc(goalText())}</span>`;
  $("#goalMeter").classList.toggle("ok", done);
  $("#goalMeter").setAttribute("aria-valuenow", Math.round(prog * 100));
  $("#goalFill").style.width = `${Math.round(prog * 100)}%`;
  let hint;
  if (done) hint = "Anything more is a bonus.";
  else if (data.settings.minMinutes > 0) {
    const left = Math.max(0, data.settings.minMinutes * 60 - todayRow.seconds);
    hint = `${formatClock(left * 1000)} of reading left for today.`;
  } else hint = `Read ${goalText()} to count today.`;
  if (data.timer && !done) hint += " Your running timer counts once you tap Finish.";
  $("#goalHint").textContent = hint;

  renderBookCard();
  renderTimer(d);
  renderMoment();
}

function renderBookCard() {
  const card = $("#bookCard");
  const book = currentBook();
  if (!book) {
    const hasReading = readingBooks().length > 0;
    card.innerHTML = `
      <div class="book-line">
        <div class="book-cover">${ICONS.book}</div>
        <div class="book-meta">
          <p class="book-title">${hasReading ? "Which book are you reading?" : "What are you reading?"}</p>
          <p class="book-author">${hasReading ? "Pick one to track pages and time." : "Add a book to track pages and time per book."}</p>
        </div>
        <button class="btn small primary" type="button" data-act="${hasReading ? "choose-book" : "add-book"}">${hasReading ? "Choose" : "Add"}</button>
      </div>`;
    return;
  }
  card.innerHTML = `
    <div class="book-line">
      <div class="book-cover">${ICONS.book}</div>
      <div class="book-meta">
        <p class="book-title">${esc(book.title)}</p>
        ${book.author ? `<p class="book-author">${esc(book.author)}</p>` : ""}
        ${bookProgressHTML(book)}
      </div>
      <button class="btn small secondary" type="button" data-act="choose-book">Change</button>
    </div>`;
}

function bookProgressHTML(book) {
  const st = bookStats(book.id);
  const time = st.seconds ? ` · ${formatDuration(st.seconds)} read` : "";
  if (book.totalPages) {
    const pct = Math.min(100, Math.round((book.currentPage / book.totalPages) * 100));
    return `<div class="progress" role="progressbar" aria-label="Book progress" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
      <p class="book-sub">Page ${book.currentPage} of ${book.totalPages} · ${pct}%${time}</p>`;
  }
  return `<p class="book-sub">${book.currentPage ? `On page ${book.currentPage}` : "Not started"}${time}</p>`;
}

const RING_C = 2 * Math.PI * 88;

function renderTimer(d = derive()) {
  const t = data.timer;
  $("#timerIdle").hidden = !!t;
  $("#timerRunning").hidden = !t;
  if (!t) {
    $("#startBtn .start-icon").innerHTML = ICONS.play;
    $("#startSub").textContent = data.settings.minMinutes > 0 ? `Just ${data.settings.minMinutes} minutes counts` : "Every page counts";
    return;
  }
  const book = bookById(t.bookId);
  $("#timerBook").textContent = book ? book.title : "";
  $("#pauseBtn").textContent = t.runningSince ? "Pause" : "Resume";
  $("#timerRunning").classList.toggle("paused", !t.runningSince);
  updateTimerDisplay(d);
}

function updateTimerDisplay(d = derive()) {
  const t = data.timer;
  if (!t) return;
  const ms = timerElapsed(t);
  const secs = Math.floor(ms / 1000);
  $("#timerTime").textContent = formatClock(ms);
  $("#timerState").textContent = t.runningSince ? "Reading" : "Paused";
  const prog = goalProgress(d.todayRow, secs);
  const fill = $("#ringFill");
  fill.style.strokeDashoffset = `${RING_C * (1 - prog)}`;
  const ok = prog >= 1;
  $(".ring-wrap").classList.toggle("ok", ok);
  const goalEl = $("#timerGoal");
  goalEl.classList.toggle("ok", ok);
  if (ok) {
    goalEl.innerHTML = `${ICONS.checkCircle}<span>${d.streak.doneToday ? "Today already counts. Enjoy!" : "Minimum reached! Finish to save it."}</span>`;
  } else if (data.settings.minMinutes > 0) {
    const left = data.settings.minMinutes * 60 - d.todayRow.seconds - secs;
    goalEl.textContent = `${formatClock(left * 1000)} to today's minimum`;
  } else {
    goalEl.textContent = `Log ${goalText()} to count today`;
  }
  if (ok && !t.goalAnnounced && !d.streak.doneToday) {
    t.goalAnnounced = true;
    save();
    toast("Minimum reached. Keep going, or tap Finish to save.");
    navigator.vibrate?.(180);
  }
}

function renderMoment() {
  const card = $("#momentCard");
  const m = data.settings.moment;
  card.innerHTML = m
    ? `<span class="moment-icon">${ICONS.clock}</span><div><p class="label">Your reading moment</p><p class="moment-text">${esc(m)}</p></div><button class="btn small ghost" type="button" data-act="moment">Edit</button>`
    : `<span class="moment-icon">${ICONS.clock}</span><div><p class="moment-text">Pick a reading moment</p><p class="hint">Same time, same place, every day.</p></div><button class="btn small secondary" type="button" data-act="moment">Pick</button>`;
}

// ---------- Progress view ----------

function renderProgress(d) {
  const { totals, today } = d;
  const all = sumRange(totals, "0000-01-01", today);
  const week = sumRange(totals, weekStart(today), today);
  const month = sumRange(totals, monthStart(today), today);
  const tiles = [
    ["Today", formatDuration(d.todayRow.seconds), d.todayRow.pages ? plural(d.todayRow.pages, "page") : ""],
    ["This week", formatDuration(week.seconds), `${plural(week.days, "day")} read`],
    ["This month", formatDuration(month.seconds), `${plural(month.days, "day")} read`],
    ["All time", formatDuration(all.seconds), `${plural(all.days, "day")} read`],
    ["Average", all.days ? formatDuration(all.seconds / all.days) : "0 min", "per reading day"],
    ["Pages read", all.pages.toLocaleString("en-GB"), `${plural(data.books.filter((b) => b.status === "finished").length, "book")} finished`],
  ];
  $("#stats").innerHTML = tiles
    .map(([l, v, s]) => `<div class="stat"><p class="label">${l}</p><p class="value">${esc(v)}</p>${s ? `<p class="sub">${esc(s)}</p>` : ""}</div>`)
    .join("");
  renderChart(d);
  renderCalendar(d);
  renderHistory();
}

function niceMax(v) {
  const steps = [10, 20, 30, 40, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720];
  return steps.find((s) => s >= v) || Math.ceil(v / 120) * 120;
}
const tickLabel = (m) => (m === 0 ? "0" : m < 60 ? `${m}m` : `${+(m / 60).toFixed(1)}h`);

function chartRows(d) {
  const n = ui.range;
  const rows = [];
  for (let i = n - 1; i >= 0; i--) {
    const k = addDays(d.today, -i);
    const r = d.totals.get(k);
    rows.push({ k, secs: r?.seconds || 0, pages: r?.pages || 0, min: (r?.seconds || 0) / 60 });
  }
  return rows;
}

function renderChart(d) {
  $$(".segmented button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.range) === ui.range)));
  const rows = chartRows(d);
  const n = rows.length;
  const total = rows.reduce((a, r) => a + r.secs, 0);
  const daysRead = rows.filter((r) => r.secs > 0 || r.pages > 0).length;
  $("#chartCaption").textContent = `${formatDuration(total)} in the last ${n} days · read on ${daysRead} of ${n} days`;

  const svg = $("#chartSvg");
  const W = Math.max(260, Math.round($("#chart").clientWidth || 320));
  const H = 190;
  const m = { t: 18, r: 6, b: 24, l: 30 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const goal = data.settings.minMinutes;
  const yMax = niceMax(Math.max(goal * 1.5, ...rows.map((r) => r.min), 10));
  const y = (v) => m.t + ih - (v / yMax) * ih;
  const slot = iw / n;
  const bw = Math.min(24, Math.max(4, slot * 0.62));
  const maxIdx = rows.reduce((best, r, i) => (r.min > rows[best].min ? i : best), 0);

  const parts = [];
  for (const v of [0, yMax / 2, yMax]) {
    const yy = Math.round(y(v)) + 0.5;
    parts.push(`<line class="${v === 0 ? "baseline" : "gridline"}" x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}"/>`);
    parts.push(`<text class="tick" x="${m.l - 6}" y="${yy + 4}" text-anchor="end">${tickLabel(v)}</text>`);
  }
  rows.forEach((r, i) => {
    const cx = m.l + slot * i + slot / 2;
    if (r.min > 0) {
      const top = y(r.min);
      const h = m.t + ih - top;
      const rad = Math.min(4, h, bw / 2);
      const x0 = cx - bw / 2;
      const x1 = cx + bw / 2;
      const yb = m.t + ih;
      parts.push(`<path class="bar" data-i="${i}" d="M${x0},${yb}V${top + rad}Q${x0},${top} ${x0 + rad},${top}H${x1 - rad}Q${x1},${top} ${x1},${top + rad}V${yb}Z"/>`);
    }
    const showLabel = n <= 7 || i % 7 === (n - 1) % 7;
    if (showLabel) {
      const lbl = n <= 7 ? (r.k === d.today ? "Today" : fmtDay(r.k, { weekday: "short" })) : fmtDay(r.k, { day: "numeric", month: "short" });
      parts.push(`<text class="tick" x="${cx}" y="${H - 6}" text-anchor="middle">${esc(lbl)}</text>`);
    }
  });
  if (rows[maxIdx].min > 0) {
    const cx = m.l + slot * maxIdx + slot / 2;
    parts.push(`<text class="value-label" x="${cx}" y="${y(rows[maxIdx].min) - 5}" text-anchor="middle">${Math.floor(rows[maxIdx].min)}m</text>`);
  }
  if (goal > 0) {
    const gy = Math.round(y(goal)) + 0.5;
    parts.push(`<line class="goal-line" x1="${m.l}" x2="${W - m.r}" y1="${gy}" y2="${gy}"/>`);
    parts.push(`<text class="goal-label" x="${W - m.r}" y="${gy - 5}" text-anchor="end">Goal ${goal} min</text>`);
  }
  rows.forEach((r, i) => {
    parts.push(`<rect class="hit" data-i="${i}" x="${m.l + slot * i}" y="${m.t}" width="${slot}" height="${ih + m.b}"/>`);
  });
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("aria-label", `Bar chart of minutes read per day, last ${n} days. ${formatDuration(total)} in total. Use the left and right arrow keys to read each day.`);
  svg.innerHTML = parts.join("");
  svg._geom = { m, slot, W, rows };
  showBar(ui.activeBar != null && ui.activeBar < n ? ui.activeBar : null);

  $("#chartTable").innerHTML = `<thead><tr><th>Day</th><th class="num">Minutes</th><th class="num">Pages</th></tr></thead><tbody>${rows
    .slice()
    .reverse()
    .map((r) => `<tr><td>${esc(fmtDay(r.k))}</td><td class="num">${Math.floor(r.min)}</td><td class="num">${r.pages}</td></tr>`)
    .join("")}</tbody>`;
}

function showBar(i) {
  ui.activeBar = i;
  const svg = $("#chartSvg");
  const tip = $("#chartTip");
  const wrap = $("#chart");
  $$(".bar", svg).forEach((b) => b.classList.toggle("active", Number(b.dataset.i) === i));
  wrap.classList.toggle("has-active", i != null);
  if (i == null || !svg._geom) {
    tip.hidden = true;
    return;
  }
  const { m, slot, W, rows } = svg._geom;
  const r = rows[i];
  tip.innerHTML = `<strong>${esc(formatDuration(r.secs))}</strong><span>${esc(fmtDay(r.k))}${r.pages ? ` · ${plural(r.pages, "page")}` : ""}</span>`;
  tip.hidden = false;
  const scale = wrap.clientWidth / W;
  const cx = (m.l + slot * i + slot / 2) * scale;
  const half = tip.offsetWidth / 2;
  tip.style.left = `${Math.min(Math.max(cx, half), wrap.clientWidth - half)}px`;
  tip.style.top = "-8px";
}

function renderCalendar(d) {
  const month = ui.calMonth;
  const first = parseDay(month);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  $("#calTitle").textContent = first.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  $("#calPrev").innerHTML = ICONS.left;
  $("#calNext").innerHTML = ICONS.right;
  $("#calNext").disabled = month >= monthStart(d.today);

  const cells = [];
  for (let i = 0; i < offset; i++) cells.push("<span></span>");
  for (let day = 1; day <= daysInMonth; day++) {
    const k = `${month.slice(0, 8)}${String(day).padStart(2, "0")}`;
    const row = d.totals.get(k);
    const future = k > d.today;
    const level = heatLevel(row);
    const frozen = d.streak.frozenDays.has(k);
    const cls = ["cal-day", `l${level}`];
    if (future) cls.push("future");
    if (k === d.today) cls.push("today");
    if (k === ui.selectedDay) cls.push("selected");
    let label = fmtDay(k, { weekday: "long", day: "numeric", month: "long" });
    if (row) label += `: ${formatDuration(row.seconds)}${row.pages ? `, ${plural(row.pages, "page")}` : ""}${dayQualifies(row, data.settings) ? ", minimum reached" : ", under the minimum"}`;
    else if (!future) label += ": no reading";
    if (frozen) label += ", saved by a streak freeze";
    cells.push(`<button type="button" class="${cls.join(" ")}" data-day="${k}" aria-label="${esc(label)}"${future ? " disabled" : ""}${k === ui.selectedDay ? ' aria-pressed="true"' : ""}>${day}${frozen ? `<span class="ice">${ICONS.snow}</span>` : ""}</button>`);
  }
  $("#calGrid").innerHTML = cells.join("");

  const g = data.settings.minMinutes;
  $("#calLegend").innerHTML = [
    ['var(--heat-0)', "None"],
    ['var(--heat-1)', "Under minimum"],
    ['var(--heat-2)', g > 0 && g < 15 ? `${g}–15 min` : "Minimum"],
    ['var(--heat-3)', "15–45 min"],
    ['var(--heat-4)', "45 min +"],
  ].map(([c, t]) => `<li><i style="background:${c}"></i>${t}</li>`).join("") + `<li>${ICONS.snow}Freeze used</li>`;

  renderDayDetail(d);
}

function heatLevel(row) {
  if (!row) return 0;
  if (!dayQualifies(row, data.settings)) return 1;
  const mins = row.seconds / 60;
  if (mins >= 45) return 4;
  if (mins >= 15) return 3;
  return 2;
}

function renderDayDetail(d) {
  const box = $("#dayDetail");
  const k = ui.selectedDay;
  if (!k) {
    box.hidden = true;
    return;
  }
  const row = d.totals.get(k);
  const sessions = data.sessions.filter((s) => s.day === k).sort((a, b) => a.start - b.start);
  box.hidden = false;
  box.innerHTML = `
    <div class="card-head">
      <div><h2>${esc(fmtDay(k, { weekday: "long", day: "numeric", month: "long" }))}</h2>
      <p class="hint">${row ? `${formatDuration(row.seconds)}${row.pages ? ` · ${plural(row.pages, "page")}` : ""} · ${dayQualifies(row, data.settings) ? "minimum reached" : "under the minimum"}` : "No reading logged"}${d.streak.frozenDays.has(k) ? " · freeze used" : ""}</p></div>
    </div>
    ${sessions.length ? `<ul class="list">${sessions.map(sessionItemHTML).join("")}</ul>` : ""}
    <button class="btn secondary" type="button" data-act="log-day" data-day="${k}">Add reading for this day</button>`;
}

function sessionItemHTML(s) {
  const book = bookById(s.bookId);
  const when = s.source === "timer" ? fmtTime(s.start) : "Logged by hand";
  return `<li><button class="list-btn" type="button" data-session="${s.id}">
    <span class="grow"><span class="t">${esc(fmtDay(s.day))}</span><br><span class="s">${esc(when)}${book ? ` · ${esc(book.title)}` : ""}</span></span>
    <span class="r">${esc(formatDuration(s.seconds))}${s.pages ? `<small>${plural(s.pages, "page")}</small>` : ""}</span>
  </button></li>`;
}

function renderHistory() {
  const sorted = data.sessions.slice().sort((a, b) => (b.day === a.day ? b.start - a.start : b.day < a.day ? -1 : 1));
  const shown = sorted.slice(0, ui.historyLimit);
  $("#history").innerHTML = shown.length ? shown.map(sessionItemHTML).join("") : `<li class="empty">No sessions yet. Tap “Start reading” on the Today screen.</li>`;
  $("#historyMore").hidden = sorted.length <= ui.historyLimit;
}

// ---------- Books view ----------

function renderBooks() {
  const groups = [
    ["reading", "Reading now"],
    ["finished", "Finished"],
    ["dropped", "Set aside"],
  ];
  const finished = data.books.filter((b) => b.status === "finished").length;
  $("#booksSummary").textContent = data.books.length ? `${plural(finished, "book")} finished` : "Your library";
  if (!data.books.length) {
    $("#booksLists").innerHTML = `<article class="card"><h2>No books yet</h2><p class="hint">Add the book you’re reading now. Tip: start with an easy, fun one. And if a book bores you, set it aside and pick another. A boring book is the fastest way to break a streak.</p><button class="btn primary" type="button" data-act="add-book">Add your first book</button></article>`;
    return;
  }
  $("#booksLists").innerHTML = groups
    .map(([status, title]) => {
      const list = data.books.filter((b) => b.status === status);
      if (!list.length) return "";
      if (status === "finished") list.sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));
      return `<h2 class="section-title">${title}</h2><div class="books-group">${list
        .map((b) => {
          const st = bookStats(b.id);
          const isCurrent = b.id === data.currentBookId && b.status === "reading";
          const sub = status === "reading"
            ? bookProgressHTML(b)
            : `<p class="book-sub">${status === "finished" && b.finishedAt ? `Finished ${esc(new Date(b.finishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }))} · ` : ""}${formatDuration(st.seconds)} read</p>`;
          return `<button class="book-item" type="button" data-book="${b.id}">
            <span class="book-cover">${ICONS.book}</span>
            <span class="book-meta"><span class="book-title">${esc(b.title)}</span>${isCurrent ? '<span class="badge">CURRENT</span>' : ""}
            ${b.author ? `<span class="book-author" style="display:block">${esc(b.author)}</span>` : ""}${sub}</span>
          </button>`;
        })
        .join("")}</div>`;
    })
    .join("");
}

// ---------- More view ----------

function renderMore() {
  const s = data.settings;
  if (document.activeElement !== $("#setMinutes")) $("#setMinutes").value = s.minMinutes;
  if (document.activeElement !== $("#setPages")) $("#setPages").value = s.minPages;
  if (document.activeElement !== $("#setMoment")) $("#setMoment").value = s.moment;
  $("#lastExport").textContent = s.lastExport
    ? `Last backup: ${new Date(s.lastExport).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`
    : "No backup yet.";
  $("#versionText").textContent = `Version ${VERSION}`;
  renderInstall();
}

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
let installPrompt = null;

function renderInstall() {
  const body = $("#installBody");
  if (isStandalone()) {
    body.innerHTML = `<p class="hint">Installed. It opens from your home screen and works without internet.</p>`;
    return;
  }
  const ios = `<ol class="rules"><li>Open this page in <strong>Safari</strong>.</li><li>Tap the <strong>Share</strong> button (square with an arrow).</li><li>Tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li></ol>`;
  const android = `<ol class="rules"><li>Open this page in <strong>Chrome</strong>.</li><li>Tap the <strong>⋮</strong> menu.</li><li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li></ol>`;
  body.innerHTML = `
    ${installPrompt ? `<button class="btn primary" type="button" data-act="install">Install app</button>` : ""}
    <p class="hint">After that it opens like an app and works offline. Open it once with internet, and it keeps working without.</p>
    ${isIOS() ? ios : `<p class="label">Android</p>${android}<p class="label">iPhone</p>${ios}`}`;
}

// ---------- Sheets (bottom dialogs) ----------

const sheet = $("#sheet");

function openSheet(title, bodyHTML, onMount) {
  sheet.innerHTML = `<div class="sheet-inner">
    <header class="sheet-head"><h2 id="sheetTitle">${title}</h2><button class="icon-btn" type="button" data-close aria-label="Close">${ICONS.close}</button></header>
    ${bodyHTML}
  </div>`;
  $$("[data-close]", sheet).forEach((b) => b.addEventListener("click", closeSheet));
  if (!sheet.open) sheet.showModal();
  onMount?.(sheet);
}
function closeSheet() {
  if (sheet.open) sheet.close();
}
sheet.addEventListener("click", (e) => {
  if (e.target === sheet) closeSheet();
});
sheet.addEventListener("close", () => {
  sheet.innerHTML = "";
  render();
});

function bookOptions(selectedId, { includeAll = false } = {}) {
  const list = includeAll ? data.books : readingBooks();
  const extra = selectedId && !list.some((b) => b.id === selectedId) && bookById(selectedId) ? [bookById(selectedId)] : [];
  return `<option value="">No book</option>${[...list, ...extra]
    .map((b) => `<option value="${b.id}"${b.id === selectedId ? " selected" : ""}>${esc(b.title)}</option>`)
    .join("")}`;
}

function wirePageField(root) {
  const sel = $("[name=book]", root);
  const field = $(".page-field", root);
  if (!sel || !field) return;
  const update = () => {
    const b = bookById(sel.value);
    field.hidden = !b;
    if (!b) return;
    const input = $("[name=page]", field);
    input.value = b.currentPage || "";
    input.placeholder = String(b.currentPage || 0);
    if (b.totalPages) input.max = b.totalPages;
    else input.removeAttribute("max");
    $("small", field).textContent = `You were on page ${b.currentPage}${b.totalPages ? ` of ${b.totalPages}` : ""}.`;
  };
  sel.addEventListener("change", update);
  update();
}

// Save after Finish
function openFinishSheet() {
  const t = data.timer;
  if (!t) return;
  if (t.runningSince) {
    t.accumulatedMs = timerElapsed(t);
    t.runningSince = null;
    save();
    render();
  }
  const ms = t.accumulatedMs;
  const initialMin = Math.floor(ms / 60000);
  const long = ms > 3 * 3600 * 1000;
  openSheet(
    "Save your reading",
    `<form class="sheet-form" id="finishForm">
      <p class="big-time">${formatClock(ms)}</p>
      ${long ? `<p class="warn">That’s a long session. If you forgot to stop the timer, change the minutes below.</p>` : ""}
      <label class="field">Minutes read<input name="minutes" type="number" inputmode="numeric" min="0" max="1440" value="${initialMin}" required></label>
      <label class="field">Book<select name="book">${bookOptions(t.bookId ?? data.currentBookId)}</select></label>
      <label class="field page-field">Which page are you on now?<input name="page" type="number" inputmode="numeric" min="0"><small></small></label>
      <div class="sheet-actions">
        <button class="btn ghost" type="button" id="discardTimer">Discard</button>
        <span class="spacer"></span>
        <button class="btn secondary" type="button" data-close>Keep reading</button>
        <button class="btn primary" type="submit">Save</button>
      </div>
    </form>`,
    (root) => {
      wirePageField(root);
      $("#discardTimer", root).addEventListener("click", () => {
        if (!confirm("Throw away this reading session?")) return;
        data.timer = null;
        save();
        closeSheet();
        toast("Session discarded.");
      });
      $("#finishForm", root).addEventListener("submit", (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const min = toInt(f.get("minutes"));
        if (min == null || min < 0) return;
        const seconds = min === initialMin ? Math.round(ms / 1000) : min * 60;
        const started = data.timer.startedAt;
        data.timer = null;
        addSession({
          day: dayKey(new Date(started)),
          start: started,
          seconds,
          bookId: f.get("book") || null,
          newPage: toInt(f.get("page")),
          source: "timer",
        });
        closeSheet();
      });
    },
  );
}

function openLogSheet(day = dayKey()) {
  const today = dayKey();
  openSheet(
    "Log reading",
    `<form class="sheet-form" id="logForm">
      <p class="hint">For reading you didn’t time, or forgot to log.</p>
      <label class="field">Day<input name="day" type="date" max="${today}" value="${day}" required></label>
      <label class="field">Minutes read<input name="minutes" type="number" inputmode="numeric" min="0" max="1440" placeholder="${data.settings.minMinutes || 10}" required></label>
      <label class="field">Book<select name="book">${bookOptions(data.currentBookId)}</select></label>
      <label class="field page-field">Which page are you on now?<input name="page" type="number" inputmode="numeric" min="0"><small></small></label>
      <div class="sheet-actions"><button class="btn secondary" type="button" data-close>Cancel</button><button class="btn primary" type="submit">Save</button></div>
    </form>`,
    (root) => {
      wirePageField(root);
      $("#logForm", root).addEventListener("submit", (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const k = String(f.get("day"));
        const min = toInt(f.get("minutes"));
        if (!isValidDayKey(k) || k > dayKey()) return toast("Pick a day up to today.");
        if (min == null || min < 0) return;
        addSession({
          day: k,
          start: k === dayKey() ? Date.now() : parseDay(k).getTime(),
          seconds: min * 60,
          bookId: f.get("book") || null,
          newPage: toInt(f.get("page")),
          source: "manual",
        });
        closeSheet();
      });
    },
  );
}

function addSession({ day, start, seconds, bookId, newPage, source }) {
  const before = derive().streak;
  const book = bookById(bookId);
  let pages = 0;
  if (book && newPage != null && newPage >= 0) {
    const page = book.totalPages ? Math.min(newPage, book.totalPages) : newPage;
    pages = Math.max(0, page - book.currentPage);
    book.currentPage = page;
    if (book.status === "reading") data.currentBookId = book.id;
  }
  data.sessions.push({ id: uid(), day, start, seconds, pages, bookId: book ? book.id : null, source });
  save();
  const after = derive().streak;
  let msg = `Saved ${formatDuration(seconds)}${pages ? ` and ${plural(pages, "page")}` : ""}.`;
  if (after.doneToday && !before.doneToday) msg = `Today counts! ${after.current}-day streak.`;
  else if (after.current > before.current && day !== dayKey()) msg = `Saved. Your streak is now ${plural(after.current, "day")}.`;
  if (after.freezes > before.freezes) msg += " You earned a streak freeze.";
  toast(msg);
  if (after.doneToday && !before.doneToday) navigator.vibrate?.([60, 40, 120]);
  render();
  if (book && book.totalPages && book.currentPage >= book.totalPages && book.status === "reading") {
    setTimeout(() => openFinishedBookSheet(book), 350);
  }
}

function openSessionSheet(id) {
  const s = data.sessions.find((x) => x.id === id);
  if (!s) return;
  const initialMin = Math.floor(s.seconds / 60);
  openSheet(
    "Edit session",
    `<form class="sheet-form" id="sessionForm">
      <label class="field">Day<input name="day" type="date" max="${dayKey()}" value="${s.day}" required></label>
      <div class="field-row">
        <label class="field">Minutes<input name="minutes" type="number" inputmode="numeric" min="0" max="1440" value="${initialMin}" required></label>
        <label class="field">Pages read<input name="pages" type="number" inputmode="numeric" min="0" max="5000" value="${s.pages}"></label>
      </div>
      <label class="field">Book<select name="book">${bookOptions(s.bookId, { includeAll: true })}</select></label>
      <p class="hint">Changing pages here doesn’t move your bookmark. Edit the book to change its current page.</p>
      <div class="sheet-actions">
        <button class="btn ghost" type="button" id="delSession" style="color:var(--danger)">Delete</button>
        <span class="spacer"></span>
        <button class="btn secondary" type="button" data-close>Cancel</button>
        <button class="btn primary" type="submit">Save</button>
      </div>
    </form>`,
    (root) => {
      $("#delSession", root).addEventListener("click", () => {
        if (!confirm("Delete this session?")) return;
        data.sessions = data.sessions.filter((x) => x.id !== id);
        save();
        closeSheet();
        toast("Session deleted.");
      });
      $("#sessionForm", root).addEventListener("submit", (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const k = String(f.get("day"));
        const min = toInt(f.get("minutes"));
        if (!isValidDayKey(k) || k > dayKey()) return toast("Pick a day up to today.");
        if (min == null || min < 0) return;
        if (k !== s.day) s.start = parseDay(k).getTime();
        s.day = k;
        if (min !== initialMin) s.seconds = min * 60;
        s.pages = Math.max(0, toInt(f.get("pages")) || 0);
        s.bookId = f.get("book") || null;
        save();
        closeSheet();
        toast("Session updated.");
      });
    },
  );
}

function openBookForm(book = null, { makeCurrent = false } = {}) {
  openSheet(
    book ? "Edit book" : "Add a book",
    `<form class="sheet-form" id="bookForm">
      <label class="field">Title<input name="title" type="text" maxlength="200" required autocomplete="off" value="${esc(book?.title || "")}"></label>
      <label class="field">Author <small>(optional)</small><input name="author" type="text" maxlength="120" autocomplete="off" value="${esc(book?.author || "")}"></label>
      <div class="field-row">
        <label class="field">Total pages<input name="total" type="number" inputmode="numeric" min="1" max="20000" value="${book?.totalPages || ""}" placeholder="optional"></label>
        <label class="field">I’m on page<input name="page" type="number" inputmode="numeric" min="0" max="20000" value="${book?.currentPage || 0}"></label>
      </div>
      <div class="sheet-actions">
        ${book ? `<button class="btn ghost" type="button" id="delBook" style="color:var(--danger)">Delete book</button><span class="spacer"></span>` : ""}
        <button class="btn secondary" type="button" data-close>Cancel</button>
        <button class="btn primary" type="submit">${book ? "Save" : "Add book"}</button>
      </div>
    </form>`,
    (root) => {
      if (!book) setTimeout(() => $("[name=title]", root).focus(), 50);
      $("#delBook", root)?.addEventListener("click", () => {
        if (!confirm(`Delete “${book.title}”? Your reading sessions stay, without the book.`)) return;
        data.books = data.books.filter((b) => b.id !== book.id);
        data.sessions.forEach((s) => { if (s.bookId === book.id) s.bookId = null; });
        if (data.currentBookId === book.id) data.currentBookId = readingBooks()[0]?.id || null;
        if (data.timer?.bookId === book.id) data.timer.bookId = null;
        save();
        closeSheet();
        toast("Book deleted.");
      });
      $("#bookForm", root).addEventListener("submit", (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const title = String(f.get("title")).trim();
        if (!title) return;
        const total = toInt(f.get("total"));
        let page = Math.max(0, toInt(f.get("page")) || 0);
        const totalPages = total && total > 0 ? total : null;
        if (totalPages) page = Math.min(page, totalPages);
        if (book) {
          Object.assign(book, { title, author: String(f.get("author")).trim(), totalPages, currentPage: page });
        } else {
          const nb = { id: uid(), title, author: String(f.get("author")).trim(), totalPages, currentPage: page, status: "reading", addedAt: Date.now(), finishedAt: null };
          data.books.push(nb);
          if (makeCurrent || !currentBook()) data.currentBookId = nb.id;
          if (data.timer && !data.timer.bookId) data.timer.bookId = nb.id;
        }
        save();
        closeSheet();
        toast(book ? "Book saved." : `Added “${title}”.`);
      });
    },
  );
}

function openBookSheet(id) {
  const b = bookById(id);
  if (!b) return;
  const st = bookStats(b.id);
  const isCurrent = b.id === data.currentBookId && b.status === "reading";
  const actions = [];
  if (b.status === "reading" && !isCurrent) actions.push(`<button class="btn primary" type="button" data-bact="current">Read this one now</button>`);
  if (b.status === "reading") actions.push(`<button class="btn secondary" type="button" data-bact="finish">I finished it</button>`);
  if (b.status === "reading") actions.push(`<button class="btn secondary" type="button" data-bact="drop">Set it aside</button>`);
  if (b.status !== "reading") actions.push(`<button class="btn secondary" type="button" data-bact="resume">${b.status === "finished" ? "Read it again" : "Pick it up again"}</button>`);
  actions.push(`<button class="btn secondary" type="button" data-bact="edit">Edit details</button>`);
  openSheet(
    esc(b.title),
    `<div class="sheet-form">
      ${b.author ? `<p class="hint">${esc(b.author)}</p>` : ""}
      ${b.status === "reading" ? bookProgressHTML(b) : ""}
      <div class="stats">
        <div class="stat"><p class="label">Time read</p><p class="value">${formatDuration(st.seconds)}</p></div>
        <div class="stat"><p class="label">Sessions</p><p class="value">${st.sessions}</p></div>
        <div class="stat"><p class="label">Pages logged</p><p class="value">${st.pages}</p></div>
        <div class="stat"><p class="label">Avg session</p><p class="value">${st.sessions ? formatDuration(st.seconds / st.sessions) : "–"}</p></div>
      </div>
      ${b.status === "reading" ? `<p class="hint">Not enjoying it? Setting it aside is fine. Pick something you want to read.</p>` : ""}
      <div class="action-list">${actions.join("")}</div>
    </div>`,
    (root) => {
      $$("[data-bact]", root).forEach((btn) =>
        btn.addEventListener("click", () => {
          const a = btn.dataset.bact;
          if (a === "edit") return openBookForm(b);
          if (a === "current") { data.currentBookId = b.id; toast(`Now reading “${b.title}”.`); }
          if (a === "finish") return markFinished(b);
          if (a === "drop") {
            b.status = "dropped";
            if (data.currentBookId === b.id) data.currentBookId = readingBooks()[0]?.id || null;
            toast("Set aside. Pick something you’ll enjoy!");
          }
          if (a === "resume") {
            if (b.status === "finished") b.currentPage = 0;
            b.status = "reading";
            b.finishedAt = null;
            data.currentBookId = b.id;
            toast(`Now reading “${b.title}”.`);
          }
          save();
          closeSheet();
        }),
      );
    },
  );
}

function markFinished(b) {
  b.status = "finished";
  b.finishedAt = Date.now();
  if (b.totalPages) b.currentPage = b.totalPages;
  if (data.currentBookId === b.id) data.currentBookId = readingBooks()[0]?.id || null;
  save();
  closeSheet();
  const n = data.books.filter((x) => x.status === "finished").length;
  toast(`Finished! That’s ${plural(n, "book")}. 🎉`);
  navigator.vibrate?.([60, 40, 60, 40, 160]);
}

function openFinishedBookSheet(b) {
  openSheet(
    "Last page!",
    `<div class="sheet-form">
      <p>You reached the last page of <strong>${esc(b.title)}</strong>. Mark it as finished?</p>
      <div class="sheet-actions"><button class="btn secondary" type="button" data-close>Not yet</button><button class="btn primary" type="button" id="yesFinished">Yes, finished!</button></div>
    </div>`,
    (root) => $("#yesFinished", root).addEventListener("click", () => markFinished(b)),
  );
}

function openChooseBook() {
  const list = readingBooks();
  openSheet(
    "Which book?",
    `<div class="sheet-form">
      ${list.length ? `<div class="radio-list">${list
        .map((b) => `<label><input type="radio" name="cb" value="${b.id}"${b.id === data.currentBookId ? " checked" : ""}><span><span class="book-title" style="font-size:16px">${esc(b.title)}</span>${b.author ? `<br><span class="hint">${esc(b.author)}</span>` : ""}</span></label>`)
        .join("")}</div>` : `<p class="hint">No books yet.</p>`}
      <button class="btn secondary" type="button" id="cbAdd">Add a new book</button>
    </div>`,
    (root) => {
      $$("input[name=cb]", root).forEach((r) =>
        r.addEventListener("change", () => {
          data.currentBookId = r.value;
          if (data.timer) data.timer.bookId = r.value;
          save();
          closeSheet();
        }),
      );
      $("#cbAdd", root).addEventListener("click", () => openBookForm(null, { makeCurrent: true }));
    },
  );
}

function openMomentSheet() {
  const ideas = ["After dinner, on the sofa", "In bed, before I check my phone", "With my morning coffee", "On the train or bus", "During lunch break"];
  openSheet(
    "Your reading moment",
    `<form class="sheet-form" id="momentForm">
      <p class="hint">Reading right after something you already do every day makes it automatic.</p>
      <label class="field">When and where<input name="moment" type="text" maxlength="120" value="${esc(data.settings.moment)}" placeholder="After dinner, on the sofa" autocomplete="off"></label>
      <div class="suggestions">${ideas.map((i) => `<button type="button" data-idea="${esc(i)}">${esc(i)}</button>`).join("")}</div>
      <div class="sheet-actions"><button class="btn secondary" type="button" data-close>Cancel</button><button class="btn primary" type="submit">Save</button></div>
    </form>`,
    (root) => {
      $$("[data-idea]", root).forEach((b) => b.addEventListener("click", () => { $("[name=moment]", root).value = b.dataset.idea; }));
      $("#momentForm", root).addEventListener("submit", (e) => {
        e.preventDefault();
        data.settings.moment = String(new FormData(e.target).get("moment")).trim().slice(0, 120);
        save();
        closeSheet();
      });
    },
  );
}

function openFreezeInfo() {
  const { streak } = derive();
  openSheet(
    "Streak freezes",
    `<div class="sheet-form">
      <p>You have <strong>${plural(streak.freezes, "freeze")}</strong> (you can keep ${MAX_FREEZES}).</p>
      <ul class="rules">
        <li>You earn one on every ${FREEZE_EVERY}th day of your streak.</li>
        <li>Miss one day and a freeze is used for you, so your streak survives.</li>
        <li>Two missed days in a row end the streak, even with freezes left. <strong>Never miss twice.</strong></li>
      </ul>
      <div class="sheet-actions"><button class="btn primary" type="button" data-close>Got it</button></div>
    </div>`,
  );
}

// ---------- Timer actions ----------

function startTimer() {
  const now = Date.now();
  data.timer = { startedAt: now, accumulatedMs: 0, runningSince: now, bookId: currentBook()?.id || null, goalAnnounced: false };
  save();
  render();
}

function togglePause() {
  const t = data.timer;
  if (!t) return;
  if (t.runningSince) {
    t.accumulatedMs = timerElapsed(t);
    t.runningSince = null;
  } else {
    t.runningSince = Date.now();
  }
  save();
  renderTimer();
}

// ---------- Backup ----------

async function exportData() {
  data.settings.lastExport = Date.now();
  const json = JSON.stringify({ app: "reading-streak", exportedAt: new Date().toISOString(), ...data }, null, 2);
  const name = `reading-streak-backup-${dayKey()}.json`;
  const file = new File([json], name, { type: "application/json" });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: "Reading Streak backup" });
      save();
      renderMore();
      return;
    }
  } catch (e) {
    if (e?.name === "AbortError") {
      data.settings.lastExport = load().settings.lastExport;
      return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  save();
  renderMore();
  toast("Backup saved.");
}

async function importData(file) {
  try {
    const parsed = normalizeData(JSON.parse(await file.text()));
    if (!confirm(`Replace everything on this phone with this backup?\n\n${plural(parsed.sessions.length, "session")}, ${plural(parsed.books.length, "book")}.`)) return;
    if (data.timer) parsed.timer = { ...data.timer, bookId: parsed.books.some((b) => b.id === data.timer.bookId) ? data.timer.bookId : null };
    data = parsed;
    save();
    ui.selectedDay = null;
    render();
    toast("Backup restored.");
  } catch (e) {
    toast(e instanceof SyntaxError ? "That file isn’t a backup." : e.message || "Could not read that file.");
  }
}

// ---------- Navigation ----------

function go(view, scrollId) {
  ui.view = view;
  for (const v of ["today", "progress", "books", "more"]) $(`#view-${v}`).hidden = v !== view;
  $$(".tabbar button").forEach((b) => (b.dataset.view === view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  render();
  if (scrollId) $(`#${scrollId}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  else window.scrollTo(0, 0);
}

// ---------- Toast ----------

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

// ---------- Events ----------

function wire() {
  $$(".tabbar button").forEach((b) => {
    b.querySelector(".tab-icon").innerHTML = ICONS[b.dataset.icon || b.querySelector(".tab-icon").dataset.icon];
    b.addEventListener("click", () => go(b.dataset.view));
  });
  $("#startBtn").addEventListener("click", startTimer);
  $("#pauseBtn").addEventListener("click", togglePause);
  $("#finishBtn").addEventListener("click", openFinishSheet);
  $("#logManual").addEventListener("click", () => openLogSheet());
  $("#freezeChip").addEventListener("click", openFreezeInfo);
  $("#dismissInstall").addEventListener("click", () => {
    localStorage.setItem(INSTALL_KEY, "1");
    render();
  });
  $("#addBook").addEventListener("click", () => openBookForm());

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act], [data-goto], [data-session], [data-book], [data-day]");
    if (!el || sheet.contains(el) && !el.matches("[data-act]")) return;
    if (el.dataset.goto) return go(el.dataset.goto, el.dataset.scroll);
    if (el.dataset.session) return openSessionSheet(el.dataset.session);
    if (el.dataset.book) return openBookSheet(el.dataset.book);
    const act = el.dataset.act;
    if (act === "add-book") return openBookForm(null, { makeCurrent: true });
    if (act === "choose-book") return openChooseBook();
    if (act === "moment") return openMomentSheet();
    if (act === "log-day") return openLogSheet(el.dataset.day);
    if (act === "install" && installPrompt) {
      installPrompt.prompt();
      installPrompt.userChoice.finally(() => { installPrompt = null; renderInstall(); });
      return;
    }
    if (el.dataset.day && el.classList.contains("cal-day")) {
      ui.selectedDay = ui.selectedDay === el.dataset.day ? null : el.dataset.day;
      renderCalendar(derive());
      if (ui.selectedDay) $("#dayDetail").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });

  // Progress: range, calendar, history
  $$(".segmented button").forEach((b) => b.addEventListener("click", () => {
    ui.range = Number(b.dataset.range);
    ui.activeBar = null;
    renderChart(derive());
  }));
  $("#calPrev").addEventListener("click", () => { ui.calMonth = monthStart(addDays(ui.calMonth, -1)); renderCalendar(derive()); });
  $("#calNext").addEventListener("click", () => { ui.calMonth = monthStart(addDays(ui.calMonth, 31)); renderCalendar(derive()); });
  $("#historyMore").addEventListener("click", () => { ui.historyLimit += 20; renderHistory(); });

  // Chart hover, tap and keyboard
  const svg = $("#chartSvg");
  const pick = (e) => {
    const g = svg._geom;
    if (!g) return;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * g.W;
    const i = Math.floor((x - g.m.l) / g.slot);
    showBar(i >= 0 && i < g.rows.length ? i : null);
  };
  svg.addEventListener("pointermove", pick);
  svg.addEventListener("pointerdown", pick);
  svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") showBar(null); });
  svg.addEventListener("blur", () => showBar(null));
  svg.addEventListener("keydown", (e) => {
    const n = svg._geom?.rows.length || 0;
    if (!n) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const cur = ui.activeBar ?? (e.key === "ArrowLeft" ? n : -1);
      showBar(Math.min(n - 1, Math.max(0, cur + (e.key === "ArrowRight" ? 1 : -1))));
    }
    if (e.key === "Escape") showBar(null);
  });
  document.addEventListener("pointerdown", (e) => { if (!$("#chart").contains(e.target) && ui.activeBar != null) showBar(null); });

  // Settings
  const num = (el, key, max) => el.addEventListener("change", () => {
    const v = toInt(el.value);
    data.settings[key] = v == null ? 0 : Math.min(max, Math.max(0, v));
    el.value = data.settings[key];
    save();
    toast(data.settings.minMinutes || data.settings.minPages ? `A day now counts with ${goalText()}.` : "Any logged reading now counts.");
  });
  num($("#setMinutes"), "minMinutes", 240);
  num($("#setPages"), "minPages", 500);
  $("#setMoment").addEventListener("change", (e) => { data.settings.moment = e.target.value.trim().slice(0, 120); save(); });
  $("#exportBtn").addEventListener("click", exportData);
  $("#importInput").addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    if (f) importData(f);
    e.target.value = "";
  });
  $("#resetBtn").addEventListener("click", () => {
    if (!confirm("Delete all your reading data from this phone? This can’t be undone.")) return;
    if (!confirm("Are you sure? Consider saving a backup first.")) return;
    data = emptyData();
    save();
    ui.selectedDay = null;
    render();
    toast("All data deleted.");
  });

  // Stay in sync
  window.addEventListener("storage", (e) => { if (e.key === KEY) { data = load(); render(); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
  let resizeT;
  window.addEventListener("resize", () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => { if (ui.view === "progress") renderChart(derive()); }, 150);
  });
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installPrompt = e;
    if (ui.view === "more") renderInstall();
  });

  setInterval(() => {
    if (dayKey() !== ui.today) {
      ui.today = dayKey();
      render();
    } else if (data.timer && ui.view === "today" && !document.hidden) {
      updateTimerDisplay();
    }
  }, 1000);
}

wire();
go("today");

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
