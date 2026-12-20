import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays, computeStreak, dailyTotals, dayKey, dayQualifies, formatClock, formatDuration,
  normalizeData, parseDay, sumRange, weekStart,
} from "../js/logic.js";

const settings = { minMinutes: 5, minPages: 1 };
const TODAY = "2026-12-20";

// pattern: string of chars ending at TODAY, oldest first.
// "R" = read enough, "s" = read 2 minutes only, "." = nothing logged
function totalsFrom(pattern, today = TODAY) {
  const sessions = [];
  [...pattern].forEach((c, i) => {
    const day = addDays(today, i - (pattern.length - 1));
    if (c === "R") sessions.push({ day, seconds: 600, pages: 0 });
    if (c === "s") sessions.push({ day, seconds: 120, pages: 0 });
  });
  return dailyTotals(sessions);
}
const streakOf = (p) => computeStreak(totalsFrom(p), settings, TODAY);

test("date helpers", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(weekStart("2026-12-20"), "2026-12-14"); // Sunday -> Monday before
  assert.equal(weekStart("2026-12-14"), "2026-12-14");
  assert.equal(dayKey(parseDay("2026-10-25")), "2026-10-25");
});

test("formatting", () => {
  assert.equal(formatClock(65_000), "01:05");
  assert.equal(formatClock(3_725_000), "1:02:05");
  assert.equal(formatDuration(0), "0 min");
  assert.equal(formatDuration(25 * 60), "25 min");
  assert.equal(formatDuration(299), "4 min");
  assert.equal(formatDuration(90 * 60), "1 h 30 min");
  assert.equal(formatDuration(120 * 60), "2 h");
});

test("a day counts with 5 minutes or 1 page", () => {
  assert.equal(dayQualifies({ seconds: 300, pages: 0, sessions: 1 }, settings), true);
  assert.equal(dayQualifies({ seconds: 60, pages: 1, sessions: 1 }, settings), true);
  assert.equal(dayQualifies({ seconds: 299, pages: 0, sessions: 1 }, settings), false);
  assert.equal(dayQualifies(undefined, settings), false);
  assert.equal(dayQualifies({ seconds: 1, pages: 0, sessions: 1 }, { minMinutes: 0, minPages: 0 }), true);
  assert.equal(dayQualifies({ seconds: 3600, pages: 0, sessions: 1 }, { minMinutes: 0, minPages: 3 }), false);
});

test("no data", () => {
  const s = computeStreak(new Map(), settings, TODAY);
  assert.equal(s.current, 0);
  assert.equal(s.longest, 0);
});

test("today not done yet keeps the streak alive", () => {
  const s = streakOf("RRR.");
  assert.equal(s.current, 3);
  assert.equal(s.doneToday, false);
  assert.equal(streakOf("RRRR").current, 4);
});

test("too little reading does not count", () => {
  assert.equal(streakOf("RRs.").current, 0); // missed yesterday, no freeze
  assert.equal(streakOf("RRRs").current, 3); // today in progress
});

test("a single miss without a freeze ends the streak", () => {
  assert.equal(streakOf("RRR.R").current, 1);
  assert.equal(streakOf("RRR.R").longest, 3);
});

test("a freeze is earned on day 7 and saves a single miss", () => {
  const s = streakOf("RRRRRRR.RR");
  assert.equal(s.current, 9);
  assert.equal(s.freezes, 0);
  assert.equal(s.frozenDays.size, 1);
  assert.ok(s.frozenDays.has(addDays(TODAY, -2)));
});

test("missing yesterday uses a freeze while today is still open", () => {
  const s = streakOf("RRRRRRR..");
  assert.equal(s.current, 7);
  assert.equal(s.freezes, 0);
  assert.ok(s.frozenDays.has(addDays(TODAY, -1)));
});

test("two misses in a row end the streak and keep the freeze", () => {
  const s = streakOf("RRRRRRR..R");
  assert.equal(s.current, 1);
  assert.equal(s.freezes, 1);
  assert.equal(s.frozenDays.size, 0);
  assert.equal(s.longest, 7);
});

test("freezes are capped at two", () => {
  const s = streakOf("R".repeat(28));
  assert.equal(s.current, 28);
  assert.equal(s.freezes, 2);
});

test("a freeze cannot cover two separate misses back to back", () => {
  // 14 days -> 2 freezes; R . R . R -> both single misses covered
  const s = streakOf("R".repeat(14) + ".R.R");
  assert.equal(s.current, 16);
  assert.equal(s.freezes, 0);
  assert.equal(s.frozenDays.size, 2);
});

test("future days are ignored", () => {
  const totals = dailyTotals([{ day: addDays(TODAY, 1), seconds: 600, pages: 0 }]);
  assert.equal(computeStreak(totals, settings, TODAY).current, 0);
});

test("range sums", () => {
  const totals = totalsFrom("RRs.");
  const r = sumRange(totals, addDays(TODAY, -2), TODAY);
  assert.equal(r.seconds, 720);
  assert.equal(r.days, 2);
});

test("normalizeData rejects foreign files and cleans bad rows", () => {
  assert.throws(() => normalizeData({ foo: 1 }));
  const d = normalizeData({
    books: [{ id: "b1", title: " Dune ", totalPages: 412, currentPage: 30, status: "reading" }, { id: "x" }],
    sessions: [
      { id: "s1", day: "2026-12-19", seconds: 600, pages: 5, bookId: "b1", source: "timer" },
      { id: "s2", day: "2026-13-40", seconds: 600 },
      { id: "s3", day: "2026-12-19", seconds: -5 },
    ],
    settings: { minMinutes: 10, minPages: "x" },
    currentBookId: "b1",
  });
  assert.equal(d.books.length, 1);
  assert.equal(d.books[0].title, "Dune");
  assert.equal(d.sessions.length, 1);
  assert.equal(d.settings.minMinutes, 10);
  assert.equal(d.settings.minPages, 1);
  assert.equal(d.currentBookId, "b1");
});
