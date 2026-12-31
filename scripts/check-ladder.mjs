// Checks the ladder engine (supabase/functions/alex-api/ladder.ts): moves, the replay, days at
// the top and who may challenge whom, on small worked examples, then many random seasons
// (the order must always hold every player once, and a result must only move the two players
// and, for "jump above", those between them).
//
//   node scripts/check-ladder.mjs [--trials 300]
//
// Needs Node 22.18 or later (it imports the engine's TypeScript directly).

import {
  DEFAULT_RULES,
  addDays,
  applyWin,
  daysAtTop,
  eligibility,
  impactOf,
  orderOn,
  replay,
  topStreak,
} from "../supabase/functions/alex-api/ladder.ts";

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : def;
};
const TRIALS = arg("trials", 300);

let failures = 0;
function check(what, got, want) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) {
    failures++;
    console.log(`FAIL ${what}\n  got  ${g}\n  want ${w}`);
  }
}

const at = (date, hh = "12") => `${date}T${hh}:00:00.000Z`;
const member = (id, seed, joined = at("2027-01-01", "08")) => ({ playerId: id, seed, joinedAt: joined, name: id });
let n = 0;
const ch = (a, b, created, posted, sa, sb, rule = "leapfrog", extra = {}) => ({
  fixtureId: `f${++n}`, challengerId: a, defenderId: b, moveRule: rule, createdAt: created,
  playBy: addDays(created.slice(0, 10), 14), scoreA: sa, scoreB: sb, postedAt: posted, playedOn: null, awarded: false, ...extra,
});

// ---------- moves ----------
check("leapfrog 5th beats 2nd", applyWin(["A", "B", "C", "D", "E"], "E", "B", "leapfrog"), ["A", "E", "B", "C", "D"]);
check("swap 5th beats 2nd", applyWin(["A", "B", "C", "D", "E"], "E", "B", "swap"), ["A", "E", "C", "D", "B"]);
check("already above: no move", applyWin(["A", "E", "B"], "E", "B", "leapfrog"), ["A", "E", "B"]);

// ---------- replay ----------
const five = ["A", "B", "C", "D", "E"].map((id, i) => member(id, i + 1));
{
  const c1 = ch("E", "C", at("2027-01-02"), at("2027-01-05"), 3, 1);   // E: 5th -> 3rd
  const c2 = ch("D", "B", at("2027-01-03"), at("2027-01-04"), 0, 3);   // B defends (posted first)
  const r = replay(five, [c1, c2], "2027-01-01");
  check("replay order", r.order, ["A", "B", "E", "C", "D"]);
  check("replay moves", r.moves[c1.fixtureId], { challengerFrom: 5, challengerTo: 3, defenderFrom: 3, defenderTo: 4 });
  check("defence moves nobody", r.moves[c2.fixtureId], { challengerFrom: 4, challengerTo: 4, defenderFrom: 2, defenderTo: 2 });
  // Correct the old result: B now loses to D (posted 4 Jan), so E's later win is from 5th again.
  const r2 = replay(five, [c1, { ...c2, scoreA: 3, scoreB: 0 }], "2027-01-01");
  check("corrected replay", r2.order, ["A", "D", "B", "E", "C"]);
  check("open challenges don't move", replay(five, [ch("E", "D", at("2027-01-02"), null, null, null)], "2027-01-01").order, ["A", "B", "C", "D", "E"]);
}
{
  // A late joiner comes in at the bottom when added, whatever their seed.
  const first = ch("C", "A", at("2027-01-02"), at("2027-01-03"), 3, 0);
  const late = member("F", 1, at("2027-01-04"));
  const r = replay(five.concat(late), [first, ch("F", "E", at("2027-01-05"), at("2027-01-06"), 3, 2)], "2027-01-01");
  check("late joiner", r.order, ["C", "A", "B", "D", "F", "E"]);
  check("late joiner's start place", r.startPos.F, 6);
}

// ---------- the match date places a result ----------
{
  // Entered on the 10th for a match on the 4th: it moves the ladder on the 4th, before c1.
  const c1 = ch("E", "C", at("2027-01-02"), at("2027-01-05"), 3, 1);
  const c2 = ch("D", "B", at("2027-01-03"), at("2027-01-10"), 3, 0, "leapfrog", { playedOn: "2027-01-04" });
  const r = replay(five, [c1, c2], "2027-01-01");
  check("dated by the match", r.snapshots.map((s) => s.date), ["2027-01-01", "2027-01-04", "2027-01-05"]);
  check("replayed by the match date", r.order, ["A", "D", "B", "E", "C"]);
  const early = ch("B", "A", at("2027-01-02"), at("2027-01-03"), 3, 0, "leapfrog", { playedOn: "2026-12-20" });
  check("before the season: its first day", replay(five, [early], "2027-01-01").snapshots.map((s) => s.date), ["2027-01-01", "2027-01-01"]);
  // Dated before the late joiner was on the ladder: it still counts, on the day they joined.
  const first = ch("C", "A", at("2027-01-02"), at("2027-01-03"), 0, 3);
  const joinFx = ch("F", "E", at("2027-01-05"), at("2027-01-06"), 3, 0, "leapfrog", { playedOn: "2027-01-02" });
  const j = replay(five.concat(member("F", 6, at("2027-01-04"))), [first, joinFx], "2027-01-01");
  check("before a player joined", [j.order, j.snapshots.at(-1).date], [["A", "B", "C", "D", "F", "E"], "2027-01-04"]);
  const rules = { ...DEFAULT_RULES, protectDays: 7 };
  const def = [ch("D", "C", at("2027-01-05"), at("2027-01-12"), 1, 3, "leapfrog", { playedOn: "2027-01-06" })];
  check("protection from the match date", eligibility({ order: ["A", "B", "C", "D", "E"], rules, today: "2027-01-13", startsOn: null, endsOn: null, challenges: def }, "E", "C").ok, true);
}

// ---------- what a late or changed result rewrites ----------
{
  const rules = { ...DEFAULT_RULES, range: 1, protectDays: 0, againDays: 0, prizes: [{ name: "Top", date: "2027-01-06" }] };
  const season = { members: five, rules, seasonStart: "2027-01-01", startsOn: "2027-01-01", endsOn: "2027-03-31", today: "2027-01-10" };
  const impact = (before, after, more = {}) => {
    const r = impactOf({ ...season, ...more }, before, after);
    return { prizes: r.prizes.map((p) => [p.name, p.from, p.to]), challenges: r.challenges.map((c) => [c.challenge.fixtureId, c.reason.code]) };
  };
  const none = { prizes: [], challenges: [] };
  const open = ch("B", "A", at("2027-01-02"), null, null, null);
  const won = (playedOn) => ({ ...open, scoreA: 3, scoreB: 0, postedAt: at("2027-01-10"), playedOn });
  check("played today: nothing rewritten", impact([open], [won("2027-01-10")]), none);
  check("a decided prize changes hands", impact([open], [won("2027-01-05")]), { prizes: [["Top", "A", "B"]], challenges: [] });
  check("after the prize date: no change", impact([open], [won("2027-01-07")]), none);
  check("moved off the prize date", impact([won("2027-01-05")], [won("2027-01-08")]), { prizes: [["Top", "B", "A"]], challenges: [] });
  check("cleared", impact([won("2027-01-05")], [open]), { prizes: [["Top", "B", "A"]], challenges: [] });
  // D beat C on the 4th (entered late), so E's challenge to D on the 7th was out of range.
  const dc = ch("D", "C", at("2027-01-02"), null, null, null);
  const ed = ch("E", "D", at("2027-01-07"), null, null, null);
  const two = { rules: { ...rules, maxOpen: 2 } };
  const dcWon = { ...dc, scoreA: 3, scoreB: 0, postedAt: at("2027-01-10"), playedOn: "2027-01-04" };
  check("a challenge that could not have been made", impact([dc, ed], [dcWon, ed], two), { prizes: [], challenges: [[ed.fixtureId, "out-of-range"]] });
  check("played after that challenge: fine", impact([dc, ed], [{ ...dcWon, playedOn: "2027-01-08" }, ed], two), none);
  const lost = { ...dcWon, scoreA: 0, scoreB: 3 };
  const ec = ch("D", "C", at("2027-01-07"), null, null, null);
  check("protected at the time", impact([dc, ec], [lost, ec], { rules: { ...rules, maxOpen: 2, protectDays: 7 } }), { prizes: [], challenges: [[ec.fixtureId, "protected"]] });
  // Moving a played match later than the next challenge leaves it open when that one was made.
  const next = ch("D", "B", at("2027-01-06"), null, null, null);
  check("still open at the time", impact([dcWon, next], [{ ...dcWon, playedOn: "2027-01-09" }, next], { rules: { ...rules, range: 2 } }).challenges, [[next.fixtureId, "own-open"]]);
  // Once the season is over, its awards are decided too.
  check("most days after the season", impact([open], [won("2027-01-02")], { endsOn: "2027-01-08", rules: { ...rules, prizes: [] } }).prizes, [["Most days at the top", "A", "B"]]);
}

// ---------- days at the top ----------
{
  const c1 = ch("B", "A", at("2027-01-02"), at("2027-01-05"), 3, 0);
  const r = replay(five, [c1], "2027-01-01");
  check("days at the top", daysAtTop(r.snapshots, "2027-01-01", "2027-01-10"), { A: 4, B: 6 });
  check("top streak", topStreak(r.snapshots, "2027-01-01", "2027-01-10"), 6);
  check("top on a date before the change", orderOn(r.snapshots, "2027-01-04")[0], "A");
  check("top on the day of the change", orderOn(r.snapshots, "2027-01-05")[0], "B");
}

// ---------- who may challenge whom ----------
{
  const rules = { ...DEFAULT_RULES, range: 2, protectDays: 7, againDays: 28, maxOpen: 1 };
  const base = { order: ["A", "B", "C", "D", "E"], rules, today: "2027-01-10", startsOn: "2027-01-01", endsOn: "2027-03-31" };
  const el = (challenges, a, b, more = {}) => eligibility({ ...base, challenges, ...more }, a, b);
  check("in range", el([], "E", "C").ok, true);
  check("out of range", el([], "E", "B").code, "out-of-range");
  check("below", el([], "C", "E").code, "not-above");
  check("before the start", el([], "E", "D", { today: "2026-12-30" }).code, "not-started");
  check("after the end", el([], "E", "D", { today: "2027-04-01" }).code, "over");
  const open = [ch("D", "C", at("2027-01-09"), null, null, null)];
  check("challenger has one open", el(open, "D", "B").code, "own-open");
  check("defender has one open", el(open, "E", "C").code, "their-open");
  const defended = [ch("D", "C", at("2027-01-05"), at("2027-01-06"), 1, 3)];
  check("protected after a defence", el(defended, "E", "C"), { ok: false, code: "protected", date: "2027-01-12" });
  check("protection ends", el(defended, "E", "C", { today: "2027-01-13" }).ok, true);
  check("same pair again too soon", el(defended, "D", "C", { today: "2027-01-20" }), { ok: false, code: "again", date: "2027-02-03" });
  check("same pair again later", el(defended, "D", "C", { today: "2027-02-03" }).ok, true);
  const lost = [ch("D", "C", at("2027-01-05"), at("2027-01-06"), 3, 1)];   // C lost: no protection
  check("no protection after losing", el(lost, "E", "D", { order: ["A", "B", "D", "C", "E"] }).ok, true);
}

// ---------- random seasons ----------
let seasons = 0;
for (let t = 0; t < TRIALS; t++) {
  const size = 3 + Math.floor(Math.random() * 20);
  const ids = Array.from({ length: size }, (_, i) => `P${i}`);
  const members = ids.map((id, i) => member(id, i + 1));
  const challenges = [];
  let order = ids.slice();
  let day = "2027-01-02";
  for (let k = 0; k < 40; k++) {
    const ci = 1 + Math.floor(Math.random() * (size - 1));
    const di = Math.max(0, ci - 1 - Math.floor(Math.random() * 3));
    const rule = Math.random() < 0.5 ? "swap" : "leapfrog";
    const win = Math.random() < 0.5;
    const c = ch(order[ci], order[di], at(day, "10"), at(day, "20"), win ? 2 : 0, win ? 0 : 2, rule);
    challenges.push(c);
    const before = order.slice();
    const r = replay(members, challenges, "2027-01-01");
    order = r.order;
    const ok = order.length === size && new Set(order).size === size;
    if (!ok) { failures++; console.log("FAIL lost or doubled a player", before, order); break; }
    // Only the challenger, the defender and (jump above) those between may move.
    const lo = di;
    const hi = rule === "swap" ? di : ci;
    for (let i = 0; i < size; i++) {
      if (i >= lo && i <= hi) continue;
      if (rule === "swap" && i === ci) continue;
      if (before[i] !== order[i]) { failures++; console.log("FAIL moved a bystander", { rule, ci, di, before, order }); break; }
    }
    day = addDays(day, 1);
  }
  seasons++;
}

console.log(failures ? `${failures} check(s) failed.` : `All ladder checks passed (${seasons} random seasons).`);
process.exit(failures ? 1 : 0);
