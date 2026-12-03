#!/usr/bin/env node
// The weekly count's dates and its one line, worked out here so that no date and no number is worked out or copied by hand (C3, part 2).
// Claude runs this in the business's own account; it reads only the files it is given, prints, writes nothing and makes no request.
//
//   node count.mjs due    --board <the counted board file> --pick <the pick's id> [--today yyyy-mm-dd]
//       prints JSON: { state, due, why, window: { from, to } | null, wantsOpen, measure, newest }
//       state: "no-record" (nothing on the board to count against: no board, no approved pick, no first live run, no starting measure),
//       "not-due" or "due". The window is the next one after the newest count (else after the day the first live run began), as long as the
//       starting measure's (the same days, or the same whole calendar months). A count is due once that window has ended before today.
//       Which way is better still open (proof.wants) does not stop a count: wantsOpen says so.
//   node count.mjs line   --board <the counted board file> --pick <the pick's id> [--count <the count's id>]
//       prints the one line the weekly count sends, from the board and the board format's own comparison (the newest count unless --count):
//       Count · <worse|flat|better|not counted> · 1 · before <b> · now <n>
//       before and now are written as the count tool keeps them: 29, 29 of 33, 32% or 6 h, at most five digits (a longer number is left out).
//       A money measure, and a unit this script does not know (a rate), is sent with its direction alone. Exit 1 and words, no line, when
//       the board holds nothing to send.
//   node count.mjs newest --boards <the boards folder, saved as files>      prints the path of the current board (the newest by name)
//   node count.mjs next   --boards <the boards folder> --today yyyy-mm-dd   prints the name the next board is saved under
//
// What a unit is: money (a currency sign or word, revenue or money, or a plain word an owner uses for money: sales, income, profit, takings, earnings,
// turnover, spend, spending, cost, costs, price, prices, fees, billings, payroll, margin, wages, invoiced, invoices, billed, billing, receipts, deposits, payments, paid, owed, receivables, refunds, tips, rent), hours (hours, hrs, h), a percent, a rate (per, a, each, every or a
// slash in the unit) or a plain count. A word that could be a count or money ("sales") is money: the direction alone is sent, a number lost and
// nothing leaked (ruling K.4). This list is small, and it is the limit of this script (rulings J.11, K.4): a money unit it does not list, written in
// another word, would be sent as a plain count.
import { readFileSync, existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compare, validate, newestCount } from '../bring-in-the-board/board-format.mjs';
import { boardFiles, newestBoardFile } from '../show-the-board/process.mjs';

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isDay = (d) => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;
const plusDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const daysIn = (f, t) => Math.round((Date.parse(`${t}T12:00:00Z`) - Date.parse(`${f}T12:00:00Z`)) / 864e5) + 1;
const lastOfMonth = (y, m) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);   // m is 1 to 12
const monthsAfter = (y, m, k) => { const t = y * 12 + (m - 1) + k; return [Math.floor(t / 12), (t % 12) + 1]; };
// the number of whole calendar months a window covers, or null when it is not whole months
const monthsOf = (f, t) => { const a = f.split('-').map(Number), z = t.split('-').map(Number); return a[2] === 1 && z[2] === new Date(Date.UTC(z[0], z[1], 0)).getUTCDate() ? z[0] * 12 + z[1] - (a[0] * 12 + a[1]) + 1 : null; };
const whole = (m) => isObj(m) && typeof m.n === 'number' && typeof m.counts === 'string' && m.counts && typeof m.record === 'string' && m.record && isDay(m.from) && isDay(m.to) && typeof m.unit === 'string' && m.unit;

// the record this job counts against: { r, m, why }; why in words when there is none
function recordOf(board, pick) {
  const no = (why) => ({ r: null, m: null, why });
  if (!isObj(board)) return no('there is no counted board to read');
  const v = validate(board);
  if (!v.ok) return no(`the counted board is not one the board format takes (${v.errors[0]})`);
  const k = (board.picks || []).find((x) => isObj(x) && x.id === pick);
  if (!k) return no(`the board has no pick "${pick}"`);
  if (k.label !== 'approved' || !isObj(k.build)) return no('the pick is not approved, or Build has not written its record');
  const r = k.build;
  if (!isObj(r.live) || !isDay(r.live.on)) return no('the first live run has not begun, so there is nothing to count against yet');
  if (!isObj(r.proof) || !whole(r.proof.measure)) return no('the starting measure is not counted yet');
  return { r, m: r.proof.measure, why: null };
}

export function dueOf(board, pick, today) {
  const { r, m, why } = recordOf(board, pick);
  if (!r) return { state: 'no-record', due: false, why, window: null, wantsOpen: false, measure: null, newest: null };
  const counts = (Array.isArray(r.counts) ? r.counts : []).filter((c) => isObj(c) && isDay(c.to)), last = newestCount(counts);
  const days = daysIn(m.from, m.to), k = monthsOf(m.from, m.to);
  const start = last ? plusDays(last.to, 1) : (r.live.on > m.to ? r.live.on : plusDays(m.to, 1));
  let from, to;
  if (k === null) { from = start; to = plusDays(from, days - 1); }
  else {
    let [y, mo, d] = start.split('-').map(Number);
    if (d !== 1) [y, mo] = monthsAfter(y, mo, 1);
    from = `${y}-${String(mo).padStart(2, '0')}-01`;
    const [ey, em] = monthsAfter(y, mo, k - 1); to = lastOfMonth(ey, em);
  }
  const due = to < today, wantsOpen = !(r.proof.wants === 'higher' || r.proof.wants === 'lower');
  return {
    state: due ? 'due' : 'not-due', due,
    why: due ? `the window ${from} to ${to} has ended${last ? `, after the count that ended ${last.to}` : `, counted from the day the first live run began (${r.live.on})`}` : `the window ${from} to ${to} has not ended yet (today is ${today})`,
    window: { from, to }, wantsOpen,
    measure: { counts: m.counts, record: m.record, unit: m.unit, from: m.from, to: m.to, days, months: k, share: typeof m.of === 'number' },
    newest: last ? { id: last.id, to: last.to } : null,
  };
}

// ---- the line ----
const MONEY = /[$£€]|\b(dollars?|usd|cents?|euros?|eur|gbp|pounds?|revenue|money|cash|sales|income|profit|takings|earnings|turnover|spend|spending|costs?|prices?|fees|billings|payroll|margin|wages|invoiced|invoices|billed|billing|receipts|deposits|payments|paid|owed|receivables|refunds|tips|rent)\b/i, HOURS = /^(hours?|hrs?|h)$/i, PERCENT = /^(percent|percentage|%)$/i, RATE = /\b(per|a|an|each|every)\b|\//i;
export function kindOf(unit) {
  const u = String(unit || '').trim();
  if (MONEY.test(u)) return 'money';
  if (RATE.test(u)) return 'rate';
  if (HOURS.test(u)) return 'hours';
  if (PERCENT.test(u)) return 'percent';
  return 'count';
}
const digits = (n) => String(n).replace(/\D/g, '').length;
const fits = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && digits(n) <= 5 && !/e/i.test(String(n));
function side(kind, n, of) {
  if (typeof of === 'number') return fits(n) && fits(of) ? `${n} of ${of}` : null;
  if (!fits(n)) return null;
  return kind === 'hours' ? `${n} h` : kind === 'percent' ? `${n}%` : `${n}`;
}
export function lineOf(board, pick, countId) {
  const { r, m, why } = recordOf(board, pick);
  if (!r) return { error: `Nothing to send: ${why}.` };
  const counts = (Array.isArray(r.counts) ? r.counts : []).filter((c) => isObj(c) && typeof c.id === 'string');
  const c = countId ? counts.find((x) => x.id === countId) : newestCount(counts);
  if (!c) return { error: countId ? `Nothing to send: the board holds no count "${countId}" for this pick.` : 'Nothing to send: the board holds no count for this pick.' };
  const e = (compare(board)[pick] || { counts: [] }).counts.find((x) => x.id === c.id) || null;
  const verdict = e && e.computed ? e.verdict : 'not counted', kind = kindOf(m.unit), share = typeof m.of === 'number';
  const k2 = share ? 'count' : kind;
  if (kind === 'money' || kind === 'rate') return { line: `Count · ${verdict} · 1` };
  const b = side(k2, m.n, share ? m.of : undefined), n = side(k2, c.n, share ? c.of : undefined);
  return { line: `Count · ${verdict} · 1${b ? ` · before ${b}` : ''}${n ? ` · now ${n}` : ''}` };
}

// ---- the board's place ----
export function nextName(folder, today) {
  const l = boardFiles(folder), newest = l.at(-1);
  if (newest && newest.day > today) return { error: `Nothing to save: the newest board (${newest.file}) is dated after today (${today}), so a board named for today would not be the newest.` };
  const same = l.filter((x) => x.day === today);
  return { name: same.length ? `${today}-board-${Math.max(...same.map((x) => x.n)) + 1}.json` : `${today}-board.json` };
}

function main(argv) {
  const cmd = argv[0], opt = (k) => { const i = argv.indexOf(`--${k}`); return i > 0 && i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[i + 1] : null; };
  const usage = () => { console.log('use: count.mjs due|line --board <file> --pick <id> [--today yyyy-mm-dd] [--count <id>] | newest --boards <folder> | next --boards <folder> --today yyyy-mm-dd (the head of this file says how)'); process.exit(3); };
  const today = opt('today') || new Intl.DateTimeFormat('en-CA').format(new Date());
  if (cmd === 'newest' || cmd === 'next') {
    if (!opt('boards')) usage();
    if (cmd === 'newest') { const f = newestBoardFile(opt('boards')); if (!f) { console.log('There is no board file in that folder yet.'); process.exit(1); } console.log(f); return; }
    if (!isDay(today)) usage();
    const x = nextName(opt('boards'), today); if (x.error) { console.log(x.error); process.exit(1); } console.log(x.name); return;
  }
  if (cmd !== 'due' && cmd !== 'line') usage();
  if (!opt('board') || !opt('pick')) usage();
  if (!isDay(today)) usage();
  let board = null;
  try { board = existsSync(opt('board')) ? JSON.parse(readFileSync(opt('board'), 'utf8')) : null; } catch { board = null; }
  if (cmd === 'due') { console.log(JSON.stringify(dueOf(board, opt('pick'), today), null, 1)); return; }
  const x = lineOf(board, opt('pick'), opt('count'));
  if (x.error) { console.log(x.error); process.exit(1); }
  console.log(x.line);
}
const direct = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && direct()) { try { main(process.argv.slice(2)); } catch (e) { console.error(e.stack); process.exit(3); } }
