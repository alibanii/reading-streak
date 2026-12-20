// Pure logic: dates, daily totals, streaks and freezes. No DOM access here,
// so everything in this file can be tested with Node (see tests/).

export const MAX_FREEZES = 2;
export const FREEZE_EVERY = 7; // earn one freeze on every 7th day of a streak

// ---------- Dates (always local time, keyed as "YYYY-MM-DD") ----------

const pad = (n) => String(n).padStart(2, "0");

export function dayKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDay(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12); // noon avoids DST edge cases
}

export function addDays(key, n) {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

export function daysBetween(a, b) {
  return Math.round((parseDay(b) - parseDay(a)) / 86400000);
}

// Monday-based week start
export function weekStart(key) {
  const d = parseDay(key);
  const offset = (d.getDay() + 6) % 7;
  return addDays(key, -offset);
}

export function monthStart(key) {
  return key.slice(0, 8) + "01";
}

export function isValidDayKey(key) {
  return typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key) && dayKey(parseDay(key)) === key;
}

// ---------- Formatting ----------

export function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatDuration(seconds) {
  // Rounded down, so the shown minutes never look like more than was read.
  const mins = Math.floor((seconds || 0) / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

// ---------- Daily totals ----------

// Returns Map<dayKey, { seconds, pages, sessions }>
export function dailyTotals(sessions) {
  const map = new Map();
  for (const s of sessions) {
    const row = map.get(s.day) || { seconds: 0, pages: 0, sessions: 0 };
    row.seconds += s.seconds || 0;
    row.pages += s.pages || 0;
    row.sessions += 1;
    map.set(s.day, row);
  }
  return map;
}

// A day counts when it has at least one session and meets either minimum.
// A minimum of 0 switches that rule off; with both off, any session counts.
export function dayQualifies(row, settings) {
  if (!row || row.sessions === 0) return false;
  const minMin = Number(settings.minMinutes) || 0;
  const minPages = Number(settings.minPages) || 0;
  if (minMin <= 0 && minPages <= 0) return true;
  return (minMin > 0 && row.seconds >= minMin * 60) || (minPages > 0 && row.pages >= minPages);
}

// ---------- Streaks ----------
// Rules:
//  * Every qualifying day adds 1 to the streak.
//  * On every 7th streak day you earn a freeze (you can hold MAX_FREEZES).
//  * A single missed day uses a freeze automatically and the streak survives.
//  * Two missed days in a row always end the streak ("never miss twice").
//  * Today never counts as missed: you still have time to read.
export function computeStreak(totals, settings, today = dayKey()) {
  const days = [...totals.keys()].filter((k) => k <= today).sort();
  const result = {
    current: 0,
    longest: 0,
    freezes: 0,
    frozenDays: new Set(),
    doneToday: false,
    streakStart: null,
  };
  if (!days.length) return result;

  const q = (k) => dayQualifies(totals.get(k), settings);
  let streak = 0;
  let freezes = 0;
  let start = null;

  const countDay = (k) => {
    if (streak === 0) start = k;
    streak += 1;
    if (streak % FREEZE_EVERY === 0) freezes = Math.min(MAX_FREEZES, freezes + 1);
    result.longest = Math.max(result.longest, streak);
  };

  for (let k = days[0]; k < today; k = addDays(k, 1)) {
    if (q(k)) {
      countDay(k);
      continue;
    }
    const next = addDays(k, 1);
    const nextAlsoMissed = next < today && !q(next);
    if (streak > 0 && freezes > 0 && !nextAlsoMissed) {
      freezes -= 1;
      result.frozenDays.add(k);
    } else {
      streak = 0;
      start = null;
    }
  }

  result.doneToday = q(today);
  if (result.doneToday) countDay(today);

  result.current = streak;
  result.freezes = freezes;
  result.streakStart = streak > 0 ? start : null;
  return result;
}

// Days until the next freeze is earned (counting today if it is not done yet).
export function daysToNextFreeze(streak) {
  const rem = streak.current % FREEZE_EVERY;
  return FREEZE_EVERY - rem;
}

// ---------- Range totals ----------

export function sumRange(totals, fromKey, toKey) {
  let seconds = 0;
  let pages = 0;
  let days = 0;
  for (const [k, row] of totals) {
    if (k >= fromKey && k <= toKey) {
      seconds += row.seconds;
      pages += row.pages;
      if (row.sessions) days += 1;
    }
  }
  return { seconds, pages, days };
}

// ---------- Data validation (for backups) ----------

const isNum = (n) => typeof n === "number" && Number.isFinite(n);

export function emptyData() {
  return {
    version: 1,
    settings: { minMinutes: 5, minPages: 1, moment: "", lastExport: null },
    books: [],
    currentBookId: null,
    sessions: [],
    timer: null,
  };
}

// Cleans up data from storage or an imported file. Throws if it is not ours.
export function normalizeData(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.sessions) || !Array.isArray(raw.books)) {
    throw new Error("This file is not a Reading Streak backup.");
  }
  const base = emptyData();
  const s = raw.settings || {};
  const settings = {
    minMinutes: isNum(s.minMinutes) && s.minMinutes >= 0 ? Math.min(240, s.minMinutes) : base.settings.minMinutes,
    minPages: isNum(s.minPages) && s.minPages >= 0 ? Math.min(500, s.minPages) : base.settings.minPages,
    moment: typeof s.moment === "string" ? s.moment.slice(0, 120) : "",
    lastExport: isNum(s.lastExport) ? s.lastExport : null,
  };
  const books = raw.books
    .filter((b) => b && typeof b.id === "string" && typeof b.title === "string" && b.title.trim())
    .map((b) => ({
      id: b.id,
      title: b.title.trim().slice(0, 200),
      author: typeof b.author === "string" ? b.author.trim().slice(0, 120) : "",
      totalPages: isNum(b.totalPages) && b.totalPages > 0 ? Math.round(b.totalPages) : null,
      currentPage: isNum(b.currentPage) && b.currentPage > 0 ? Math.round(b.currentPage) : 0,
      status: ["reading", "finished", "dropped"].includes(b.status) ? b.status : "reading",
      addedAt: isNum(b.addedAt) ? b.addedAt : Date.now(),
      finishedAt: isNum(b.finishedAt) ? b.finishedAt : null,
    }));
  const bookIds = new Set(books.map((b) => b.id));
  const sessions = raw.sessions
    .filter((x) => x && typeof x.id === "string" && isValidDayKey(x.day) && isNum(x.seconds) && x.seconds >= 0)
    .map((x) => ({
      id: x.id,
      day: x.day,
      start: isNum(x.start) ? x.start : parseDay(x.day).getTime(),
      seconds: Math.round(x.seconds),
      pages: isNum(x.pages) && x.pages > 0 ? Math.round(x.pages) : 0,
      bookId: typeof x.bookId === "string" ? x.bookId : null,
      source: x.source === "timer" ? "timer" : "manual",
    }));
  let timer = null;
  const t = raw.timer;
  if (t && isNum(t.startedAt) && isNum(t.accumulatedMs)) {
    timer = {
      startedAt: t.startedAt,
      accumulatedMs: Math.max(0, t.accumulatedMs),
      runningSince: isNum(t.runningSince) ? t.runningSince : null,
      bookId: typeof t.bookId === "string" && bookIds.has(t.bookId) ? t.bookId : null,
      goalAnnounced: !!t.goalAnnounced,
    };
  }
  const currentBookId = typeof raw.currentBookId === "string" && bookIds.has(raw.currentBookId) ? raw.currentBookId : null;
  return { version: 1, settings, books, currentBookId, sessions, timer };
}
