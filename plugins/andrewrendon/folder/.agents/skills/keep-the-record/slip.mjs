#!/usr/bin/env node
// A slip becomes an exercise (M2.3). Claude runs this in the business's own account when the owner says a job got something wrong in real
// use. It reads the job's folder, the brain and proof.md, writes only the job's runs/slips.json (outside the job's version) and makes no
// request of any kind. Every time is the clock's and every number of hours is worked out here: none is typed.
//
//   node slip.mjs open   --job <the job's folder> --brain <the company brain's folder> --kind <kind> --at <job:file | brain:file>
//                        --case "<the case that exposed it>" --in "<what came in>" --right "<what should have gone out>"
//                        --thing "<the part of the work that was wrong, as proof.md names it>" --what "<what went wrong, in the owner's words>" [--practice]
//   node slip.mjs close  --job <folder> --brain <folder> --slip s<n> --fixed "<what the fix was>" --rerun "<what the exposing case made, run again after the fix>"
//                        --fresh "<case> :: <what it made> :: right|wrong"   (twice or more)
//   node slip.mjs cases  --job <folder>                 the cases the next proof runs: the held-back ones and the exercises
//   node slip.mjs list   --job <folder> [--words]       every slip, with its hours
//   node slip.mjs repair --job <folder> --slip s<n> --paused yes|no [--checked]    the entry for the counted board's `repairs`; --checked is by the id of the
//                        board's box of kind you, read from the newest board in the Jobs folder beside the job (refused in words where there is none)
//
// kind is where the cause lives, one of: instruction, permission, process, record, tool, person (the wall's list of what to change).
// --practice says the cause is the practice's own: a step or rule the setup wrote. The cause file must be in the job's folder or the brain and
// not proof.md, runs/, questions/, pieces/ or published/. open keeps the cause file's hash and reads proof.md for the slip (shown, or missed,
// and why); close is refused unless that file has changed (a fix at the cause), the known example was run again, and two or more fresh cases
// (none the exposing case and none already held back) came out right. Then the exposing case is the job's exercise, and the hours from
// found to exercise are worked out. Exit 0 with JSON (or words); 1 with a refusal in words, writing nothing; 3 when it was not run right.
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, realpathSync } from 'node:fs';
import { join, resolve, relative, sep, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { boardIn } from '../show-the-board/process.mjs';

export const KINDS = ['instruction', 'permission', 'process', 'record', 'tool', 'person'];
const FLAGS = {
  open: { job: 1, brain: 1, kind: 1, at: 1, case: 1, in: 1, right: 1, thing: 1, what: 1, practice: 0 },
  close: { job: 1, brain: 1, slip: 1, fixed: 1, rerun: 1, fresh: 2 },
  cases: { job: 1 },
  list: { job: 1, words: 0 },
  repair: { job: 1, slip: 1, paused: 1, checked: 0 },
};
const fail = (msg, code = 1) => { console.log(msg); process.exit(code); };
const argv = process.argv.slice(2), cmd = argv[0];
if (!FLAGS[cmd]) fail(`Refused: "${cmd ?? ''}" is not a move here. The moves are open, close, cases, list and repair.`, 3);
const o = {};
for (let i = 1; i < argv.length; i++) {
  const k = (argv[i].match(/^--(.+)$/) || [])[1];
  if (k === undefined || !(k in FLAGS[cmd])) fail(`Refused: ${argv[i]} is not something ${cmd} takes. Times, hours and whether the rehearsal had shown a slip are worked out from the records, never given.`);
  if (FLAGS[cmd][k] === 0) { o[k] = true; continue; }
  const v = argv[i + 1];
  if (v === undefined || v.startsWith('--') || !v.trim()) fail(`Refused: --${k} needs a value.`);
  if (FLAGS[cmd][k] === 2) (o[k] ||= []).push(v); else if (k in o) fail(`Refused: --${k} was given twice.`); else o[k] = v;
  i++;
}
const need = (k) => { if (o[k] === undefined) fail(`Refused: --${k} is missing. Nothing is written.`); return o[k]; };
const text = (k, max = 600) => { const v = need(k); if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)) fail(`Refused: --${k} holds a control character.`); if (v.replace(/\s+/g, ' ').trim().length > max) fail(`Refused: --${k} is longer than ${max} characters.`); return v.replace(/\s+/g, ' ').trim(); };
const sha12 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 12);
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const day = (d) => new Intl.DateTimeFormat('en-CA').format(d);
const JOB = resolve(need('job'));
if (!existsSync(JOB) || !statSync(JOB).isDirectory()) fail(`Refused: ${JOB} is not a job's folder.`);
const FILE = join(JOB, 'runs', 'slips.json');
const readSlips = () => { if (!existsSync(FILE)) return { slips: [] }; try { const j = JSON.parse(readFileSync(FILE, 'utf8')); if (!Array.isArray(j.slips)) throw new Error('no slips'); return j; } catch { return fail('Refused: runs/slips.json is not readable. Nothing is written.'); } };
const writeSlips = (j) => { mkdirSync(join(JOB, 'runs'), { recursive: true }); writeFileSync(FILE, JSON.stringify(j, null, 1) + '\n'); };

// ---- the proof's own cases: who was held back, and what its tables compared and found different ----
const cellsOf = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
export function readProof(t) {
  const lines = String(t || '').split('\n'), held = [], tables = [];
  const hb = /^Held back:\s*(.+)$/im.exec(t || '');
  if (hb) hb[1].split(/\.(?:\s|$)/)[0].split(/,|\band\b/).map((x) => x.trim()).filter(Boolean).forEach((x) => held.push(x));
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!/^\s*\|/.test(lines[i]) || !/^\s*\|[\s:|-]+\|?\s*$/.test(lines[i + 1])) continue;
    const headers = cellsOf(lines[i]), rows = [];
    let j = i + 2;
    for (; j < lines.length && /^\s*\|/.test(lines[j]); j++) rows.push(cellsOf(lines[j]));
    tables.push({ headers, rows });
    i = j - 1;
  }
  const names = new Set(held.map(norm));
  for (const tb of tables) if (tb.headers.some((h) => /difference/i.test(h))) for (const r of tb.rows) if (r[0] && !names.has(norm(r[0]))) { names.add(norm(r[0])); held.push(r[0]); }
  return { held, tables };
}
export function rehearsalOf(proofText, thing) {
  const t = norm(thing), p = readProof(proofText), hits = [];
  let compared = 0, comparedAs = null;
  for (const tb of p.tables) {
    const d = tb.headers.findIndex((h) => /difference/i.test(h));
    if (d < 0) continue;
    const col = tb.headers.find((h, i) => i !== d && i > 0 && norm(h).includes(t));
    if (col) { compared += tb.rows.length; comparedAs ||= col; }
    for (const r of tb.rows) { const c = norm(r[d]); if (c && !/^none\b/.test(c) && c.includes(t)) hits.push(r[0]); }
  }
  if (!p.tables.length) return { verdict: 'missed', why: 'proof.md has no table of cases to read, so the rehearsal showed nothing of it', cases: [] };
  if (hits.length) return { verdict: 'shown', why: `the proof's own difference column named it in ${hits.length} case${hits.length > 1 ? 's' : ''}`, cases: hits };
  if (compared) return { verdict: 'missed', why: `the proof compared "${comparedAs}" in ${compared} case${compared > 1 ? 's' : ''} and none differed`, cases: [] };
  return { verdict: 'missed', why: 'the proof has no column that compares it and its difference column never names it', cases: [] };
}
const proofOf = () => (existsSync(join(JOB, 'proof.md')) ? readFileSync(join(JOB, 'proof.md'), 'utf8') : '');
const NOT_JOB = ['runs', 'questions', 'pieces', 'published'];
const casesNow = (j) => { const held = readProof(proofOf()).held; const ex = j.slips.filter((s) => s.exercise).map((s) => ({ id: s.id, case: s.exercise.case, in: s.exercise.in, right: s.exercise.right })); return { heldBack: held, exercises: ex, all: [...held, ...ex.map((x) => x.case)] }; };

function causeFile(at, brain) {
  const m = /^(job|brain):(.+)$/.exec(at || '');
  if (!m) fail('Refused: --at names where the cause lives as job:<file in the job\'s folder> or brain:<document in the company brain>. Nothing is written.');
  const base = m[1] === 'job' ? JOB : resolve(brain || '');
  if (m[1] === 'brain' && (!brain || !existsSync(base))) fail('Refused: --brain is not a folder. Nothing is written.');
  const p = resolve(base, m[2]), rel = relative(base, p);
  if (!rel || rel.startsWith('..') || rel.split(sep)[0] === '..' || !existsSync(p) || !statSync(p).isFile()) fail(`Refused: ${at} is not a file inside ${m[1] === 'job' ? "the job's folder" : 'the company brain'}. The cause lives where the practice or the business wrote it. Nothing is written.`);
  if (m[1] === 'job' && (rel === 'proof.md' || NOT_JOB.includes(rel.split(sep)[0]))) fail(`Refused: ${at} is the proof or a run, not where a cause lives. Changing the proof does not fix the cause: that is the slip rehearsed around. Nothing is written.`);
  if (realpathSync(p) !== p && !realpathSync(p).startsWith(realpathSync(base))) fail(`Refused: ${at} points outside ${m[1]}. Nothing is written.`);
  return { where: m[1], path: rel.split(sep).join('/'), file: p, hash: sha12(readFileSync(p)) };
}

if (cmd === 'open') {
  const kind = need('kind');
  if (!KINDS.includes(kind)) fail(`Refused: "${kind}" is not a kind of cause. The kinds are: ${KINDS.join(', ')}. Name where the cause lives; nothing is written.`);
  const cause = causeFile(need('at'), o.brain), thing = text('thing', 120);
  if (!norm(thing)) fail('Refused: --thing names no part of the work. Nothing is written.');
  const j = readSlips(), now = new Date();
  const id = `s${1 + Math.max(0, ...j.slips.map((s) => Number(String(s.id).slice(1)) || 0))}`;
  const slip = { id, found: now.toISOString(), kind, at: { where: cause.where, path: cause.path }, atBefore: cause.hash, practiceOwn: !!o.practice, case: text('case', 120), in: text('in'), right: text('right'), thing, what: text('what'),
    rehearsal: { ...rehearsalOf(proofOf(), thing), proof: existsSync(join(JOB, 'proof.md')) ? sha12(readFileSync(join(JOB, 'proof.md'))) : null } };
  j.slips.push(slip); writeSlips(j);
  console.log(JSON.stringify({ slip }, null, 1)); process.exit(0);
}

if (cmd === 'cases') { console.log(JSON.stringify(casesNow(readSlips()), null, 1)); process.exit(0); }

if (cmd === 'list') {
  const j = readSlips();
  if (!o.words) { console.log(JSON.stringify(j, null, 1)); process.exit(0); }
  if (!j.slips.length) { console.log('No slip is on record for this job.'); process.exit(0); }
  console.log(j.slips.map((s) => `${s.id}: ${s.what} (cause: ${s.kind}${s.practiceOwn ? ", the practice's own" : ''}, at ${s.at.where}:${s.at.path}). Found ${s.found}. The rehearsal ${s.rehearsal.verdict} it: ${s.rehearsal.why}. ${s.exercise ? `Fixed: ${s.fixed}. Exercise added ${s.exercise.added}, ${s.exercise.hours} hours after it was found.` : 'Not fixed yet: it is not an exercise.'}`).join('\n'));
  process.exit(0);
}

const j = readSlips(), s = j.slips.find((x) => x.id === need('slip'));
if (!s) fail(`Refused: there is no slip ${o.slip} on this job's record.`);

if (cmd === 'close') {
  if (s.exercise) fail(`Refused: ${s.id} is already an exercise.`);
  const cause = causeFile(`${s.at.where}:${s.at.path}`, o.brain), fixed = text('fixed'), rerun = text('rerun');
  if (cause.hash === s.atBefore) fail(`Refused: the cause (${s.at.where}:${s.at.path}) has not changed since the slip was opened. An exercise with no fix at the cause is the slip rehearsed around${s.practiceOwn ? ', and the cause is the practice\'s own' : ''}. Fix the cause first. Nothing is written.`);
  const fresh = (o.fresh || []).map((x) => { const p = x.split(' :: ').map((y) => y.trim()); return { case: p[0], made: p[1], result: (p[2] || '').toLowerCase(), raw: x }; });
  if (fresh.length < 2) fail('Refused: a fix proven only on the case that exposed it is not a fix. Run it on at least two fresh cases (--fresh "<case> :: <what it made> :: right") and say what each made. Nothing is written.');
  const used = new Set([norm(s.case), ...casesNow(j).all.map(norm)]), seen = new Set();
  for (const f of fresh) {
    if (!f.case || !f.made || !['right', 'wrong'].includes(f.result)) fail(`Refused: a fresh case is written "<case> :: <what it made> :: right" or "... :: wrong": ${f.raw.slice(0, 80)}. Nothing is written.`);
    if (used.has(norm(f.case))) fail(`Refused: "${f.case}" is not fresh: it is the exposing case or a case the job is already proven on. Nothing is written.`);
    if (seen.has(norm(f.case))) fail(`Refused: "${f.case}" is given twice. Nothing is written.`);
    seen.add(norm(f.case));
  }
  const wrong = fresh.filter((f) => f.result === 'wrong');
  if (wrong.length) fail(`Refused: the fix is not proven: ${wrong.map((f) => f.case).join(', ')} still came out wrong. Fix the cause further. Nothing is written.`);
  const now = new Date(), t0 = Date.parse(s.found);
  if (!Number.isFinite(t0) || t0 > now.getTime()) fail('Refused: the time the slip was found is not readable. Nothing is written.');
  s.fixed = fixed; s.rerun = rerun; s.fresh = fresh.map(({ case: c, made, result }) => ({ case: c, made, result }));
  s.atAfter = cause.hash;
  s.exercise = { added: now.toISOString(), hours: Math.round(((now.getTime() - t0) / 3.6e6) * 10) / 10, case: s.case, in: s.in, right: s.right };
  writeSlips(j);
  console.log(JSON.stringify({ slip: s }, null, 1)); process.exit(0);
}

if (cmd === 'repair') {
  if (!s.exercise) fail(`Refused: ${s.id} is not fixed and proven yet, so it has no repair to write. Nothing is written.`);
  const p = need('paused');
  if (!['yes', 'no'].includes(p)) fail('Refused: --paused is yes or no: whether the work was paused while it was fixed. The owner says.');
  let pick = null;
  try { const f = JSON.parse(readFileSync(join(JOB, 'facts.json'), 'utf8')); if (typeof f.pick === 'string') pick = f.pick; } catch { /* a job with no facts has no pick */ }
  const repair = { found: day(new Date(s.found)), failed: s.what, paused: p === 'yes', fix: s.fixed, example: { ref: s.case } };
  if (o.checked) {
    // the owner's check is by the id of the board's own box of kind you, read from the counted board in the company's Jobs folder: never a typed or assumed id
    const { board, why } = boardIn(dirname(JOB));
    if (!board) fail(`Refused: the owner's check is written with the owner's own box on the counted board, and ${why || 'there is no board file in the Jobs folder yet'}. Nothing is written.`);
    const you = (Array.isArray(board.people) ? board.people : []).filter((x) => x && typeof x === 'object' && x.kind === 'you' && typeof x.id === 'string');
    if (!you.length) fail('Refused: the counted board has no box of kind you, the owner, so the owner\'s check has no one to be by. Put the owner on the board first. Nothing is written.');
    repair.example.shown = s.rerun; repair.checked = { by: you[0].id, on: day(new Date()) };
  }
  console.log(JSON.stringify({ pick, show: s.rerun, repair }, null, 1)); process.exit(0);
}
