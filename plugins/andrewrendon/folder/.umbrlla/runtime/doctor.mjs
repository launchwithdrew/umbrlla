// N1 (amendment 12, rule 6): doctor, the connector's near end. It reads the installation, says in plain words what is wrong, repairs
// what a release can repair, and writes a report of numbers and pointers only: no word of the business is in it. Node built-ins only.
//
//   node .umbrlla/runtime/doctor.mjs --root <folder> --host <name> --model <id> [--today YYYY-MM-DD] [--repair] [--back]
//
// It reads: the release in force (umbrlla.lock), the host and model handed in (never guessed), the layout check, every base file
// against its lock row, the hook that holds going out, keys.json against the door's last write, the receipts' chain, the gate's holds of
// the last seven days, the standing-work note (runtime/skills/standing-work), the research shelf's old findings and the fitted tools' pins.
// --repair lays every changed or missing base file again from the release's own kept bytes (.umbrlla/release/kept.json), and puts the
// hook back on Claude Code; --back puts the release before back (runtime/release.mjs). Nothing of the business's own is ever changed.
// The report: .umbrlla/doctor/report.json (umbrlla.doctor/1) and the fingerprint it compares with next time, .umbrlla/doctor/last.json.
// What it prints is for the owner, in this folder: it names a standing-work line by its own words. The report names it by number only.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkFolder, digest, LOCK_FILE } from './layout.mjs';
import { wellFormed } from './keys.mjs';
import { untouched } from './door.mjs';
import { verify, state } from './receipt.mjs';
import { stale } from './shelf.mjs';
import { fitted, loadShelf } from './fit.mjs';
import { back, KEPT } from './release.mjs';
import { kept } from './care.mjs';

export const FORMAT = 'umbrlla.doctor/1';
const HERE = path.dirname(fileURLToPath(import.meta.url));
// Only a plain file is read: a named pipe would hold doctor until it is killed, as it would the gate.
const plainFile = (p) => fs.statSync(p).isFile();
const read = (p) => { try { return plainFile(p) ? fs.readFileSync(p) : null; } catch { return null; } };
const json = (p) => { try { return plainFile(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; } catch { return null; } };
const DAY = 86400000;

// standing-work.md: a Markdown table | What | When | Reads | Lands in | Since |. A struck line (~~...~~) is work that stopped.
export function standing(root, today) {
  const text = read(path.join(root, 'standing-work.md'));
  if (text === null) return { present: false, lines: [] };
  const lines = [];
  text.toString('utf8').split('\n').forEach((raw, i) => {
    if (!/^\s*\|/.test(raw) || /^\s*\|\s*-/.test(raw) || /^\s*\|\s*What\s*\|/i.test(raw)) return;
    const cells = raw.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const struck = cells.length > 0 && cells.every((c) => !c || /^~~.*~~$/.test(c));
    const l = { n: i + 1, what: cells[0] ?? '', struck, faults: [] };
    if (struck) return lines.push(l);
    if (cells.length !== 5 || cells.some((c) => !c)) l.faults.push('it does not have its five parts (what, when, reads, lands in, since)');
    else {
      const [, when, reads, lands, since] = cells;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) l.faults.push('its since is not a date');
      for (const p of pathsIn(reads)) if (!exists(root, p)) l.faults.push('it reads a place that is not there');
      const every = /daily|every day|each day|morning|evening|night/i.test(when) ? 1 : /weekday/i.test(when) ? 3 : /week|monday|tuesday|wednesday|thursday|friday|saturday|sunday/i.test(when) ? 7 : /month/i.test(when) ? 31 : null;
      const at = pathsIn(lands)[0], due = !today || Date.parse(since + 'T00:00:00Z') < Date.parse(today + 'T00:00:00Z') - (every ?? 1) * DAY;   // a line newer than its cadence has had no time to land
      if (at && !exists(root, at) && due) l.faults.push('nothing has landed where it says the result lands');
      else if (at && every && today) {
        const last = newest(path.resolve(root, expand(at))), age = Math.floor((Date.parse(today + 'T23:59:59Z') - last) / DAY);
        if (last && due && age > every) l.faults.push(`its result last landed ${age} days ago, and it runs about every ${every} day${every > 1 ? 's' : ''}`);
      }
    }
    lines.push(l);
  });
  return { present: true, lines };
}
const expand = (p) => (p.startsWith('~/') ? path.join(process.env.HOME || '', p.slice(2)) : p);
const pathsIn = (cell) => (cell.match(/`([^`]+)`/g) || []).map((x) => x.slice(1, -1)).filter((x) => !/:\/\//.test(x) && (/^(~\/|\/|\.{0,2}\/|[A-Za-z0-9_.-]+\/)/.test(x) || /\.[a-z]{1,5}$/.test(x)));
const exists = (root, p) => fs.existsSync(path.resolve(root, expand(p)));
function newest(p) {
  try { const st = fs.statSync(p); if (!st.isDirectory()) return st.mtimeMs; return Math.max(st.mtimeMs, ...fs.readdirSync(p).map((n) => { try { return fs.statSync(path.join(p, n)).mtimeMs; } catch { return 0; } })); } catch { return 0; }
}

export function examine(root, { host, model, today }) {
  if (!host || !model) throw new Error('doctor needs --host and --model, handed in by whoever runs it: they are never guessed');
  const lock = json(path.join(root, LOCK_FILE)), rows = lock?.files ?? {}, f = [];
  const add = (code, says, pointer = null, repair = null) => f.push({ code, says, pointer, repair });
  const release = lock?.base ?? null;
  // The fingerprint, against the last one doctor saw.
  const now = { model, host, release: release?.version ?? null }, last = json(path.join(root, '.umbrlla', 'doctor', 'last.json'));
  const changed = last ? ['model', 'host', 'release'].filter((k) => last[k] !== now[k]).map((k) => `the ${k} changed since doctor last looked`) : ['doctor has not looked here before'];
  // Base files: each against its lock row.
  if (!lock) add('no-lock', 'umbrlla.lock is missing or cannot be read: the release in force is not known', LOCK_FILE);
  const kept = json(path.join(root, KEPT))?.files ?? {};
  for (const [rel, r] of Object.entries(rows).filter(([, r]) => r.layer !== 'business')) {
    const cur = read(path.join(root, rel)), fixable = !!kept[rel] && digest(Buffer.from(kept[rel], 'base64')) === r.digest ? 'release' : null;
    if (cur === null) add('base-missing', 'a base file is missing', rel, fixable);
    else if (digest(cur) !== r.digest) add('base-changed', 'a base file was changed; it changes only by release', rel, fixable);
  }
  const chk = checkFolder(root), other = chk.problems.filter((p) => !Object.keys(rows).some((r) => rows[r].layer !== 'business' && p.includes(r)));
  if (other.length) add('layout', `${other.length} other thing${other.length > 1 ? 's do' : ' does'} not keep to the folder's layout`, null, null);
  // The hold. On Claude Code, the hook in the folder's settings, pointing at this folder's own gate; or, put to work for the plugin
  // (claude-install plugin, decision 8), the plugin's own hook, which finds this folder and calls the same gate: then the name map must be there.
  const mode = json(path.join(root, '.umbrlla', 'claude-install.json'))?.mode;
  if (host === 'claude-code' && mode === 'plugin') { if (!json(path.join(root, '.umbrlla', 'names.json'))) add('hook', 'the name map the plugin\'s hook reads is not in place, so the practice\'s connector is judged by its names alone', '.umbrlla/names.json', 'install'); }
  else if (host === 'claude-code') {
    const st = json(path.join(root, '.claude', 'settings.json')), has = (ev, after) => (st?.hooks?.[ev] ?? []).some((h) => (h.hooks ?? []).some((x) => /gate\.mjs/.test(x.command ?? '') && x.command.includes(root) && /--after/.test(x.command) === after));
    if (!has('PreToolUse', false) || !has('PostToolUse', true)) add('hook', 'the hook that holds going out is not in place, so going out is held by words only', '.claude/settings.json', 'install');
  }
  const keys = json(path.join(root, 'keys.json'));
  if (!wellFormed(keys)) add('keys', 'keys.json cannot be read, so nothing may go out', 'keys.json');
  else if (untouched(root) === false || (untouched(root) === null && Object.keys(keys.out).length)) add('keys-changed', 'keys.json was changed outside the door: the owner should look at it', 'keys.json');
  const chain = verify(path.join(root, 'receipts')), open = [...state(path.join(root, 'receipts')).values()].filter((e) => e.state === 'unknown').length;
  if (!chain.ok) add('receipts', 'the chain of receipts is broken', 'receipts/' + chain.broken);
  if (open) add('receipt-open', `${open} thing${open > 1 ? 's' : ''} went out with no answer recorded: read the provider before sending that kind again`, 'receipts/');
  // Holds of the last seven days, by kind; a kind named only when it is the practice's own vocabulary.
  const shelf = Object.keys(loadShelf().tools), held = {};
  for (const line of (read(path.join(root, '.umbrlla', 'gate', 'held.log')) ?? '').toString().split('\n')) {
    const [d, k] = line.split(' ');
    if (!k || !today || Date.parse(d) < Date.parse(today) - 7 * DAY) continue;
    const name = ['file', 'shell', 'web', 'host', 'umbrlla:door', 'umbrlla:care', ...shelf].includes(k.split('.')[0]) ? k : 'a tool of the business\'s own';
    held[name] = (held[name] ?? 0) + 1;
  }
  const sw = standing(root, today);
  if (!sw.present) add('standing-none', 'there is no standing-work.md: the AI has noted no work that repeats', 'standing-work.md');
  for (const l of sw.lines.filter((l) => l.faults.length)) for (const x of l.faults) add('standing', `standing work, line ${l.n}: ${x}`, `standing-work.md:${l.n}`);
  const old = today ? stale(root, today).length : 0;
  if (old) add('research-old', `${old} finding${old > 1 ? 's are' : ' is'} past ${old > 1 ? 'their' : 'its'} read-again date`, 'research/');
  let pins = 0; for (const n of fs.existsSync(path.join(root, 'tools')) ? fs.readdirSync(path.join(root, 'tools')).filter((n) => /^[a-z][a-z0-9_-]*\.json$/.test(n)) : []) if (!fitted(root, n.slice(0, -5)).ok) pins++;
  if (pins) add('tools', `${pins} fitted tool${pins > 1 ? 's no longer match their pin' : ' no longer matches its pin'}: fit again before relying on it`, 'tools/');
  const report = { format: FORMAT, on: today ?? null, release, host, model, changed, findings: f,
    counts: { standing: sw.lines.filter((l) => !l.struck).length, struck: sw.lines.filter((l) => l.struck).length, receipts: chain.files ?? 0, held, layout: chk.problems.length } };
  return { report, standing: sw, now };
}

export function repair(root, report) {
  const done = [], kept = json(path.join(root, KEPT))?.files ?? {};
  for (const x of report.findings.filter((x) => x.repair === 'release')) { fs.mkdirSync(path.dirname(path.join(root, x.pointer)), { recursive: true }); fs.writeFileSync(path.join(root, x.pointer), Buffer.from(kept[x.pointer], 'base64')); done.push(`${x.pointer} laid again from release ${report.release?.version}`); }
  if (report.findings.some((x) => x.repair === 'install')) {
    const names = json(path.join(root, '.umbrlla', 'names.json'))?.andrewrendon ?? [];
    const r = spawnSync(process.execPath, [path.join(HERE, 'claude-install.mjs'), json(path.join(root, '.umbrlla', 'claude-install.json'))?.mode === 'plugin' ? 'plugin' : 'on', '--folder', root, ...names.flatMap((p) => ['--prefix', p])], { encoding: 'utf8' });
    done.push(r.status === 0 ? 'the hook put back' : 'the hook could not be put back');   // A13: the report carries doctor's words only, never a program's own message
    if (r.status !== 0) console.error('the hook could not be put back: ' + (r.stderr || '').trim().split('\n')[0]);
  }
  return done;
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), get = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined);
  try {
    const root = fs.realpathSync(get('--root') ?? '.'), today = get('--today') ?? new Date().toLocaleDateString('en-CA');
    if (a.includes('--back')) { const r = back({ root }); console.log(`put back: release ${r.to ? r.to.version : 'none'} is in force again (${r.files} files)`); }
    let { report, standing: sw, now } = examine(root, { host: get('--host'), model: get('--model'), today });
    const fixed = a.includes('--repair') ? repair(root, report) : [];
    if (fixed.length) ({ report, standing: sw } = examine(root, { host: now.host, model: now.model, today }));
    fs.mkdirSync(path.join(root, '.umbrlla', 'doctor'), { recursive: true });
    fs.writeFileSync(path.join(root, '.umbrlla', 'doctor', 'report.json'), JSON.stringify({ ...report, repaired: fixed }, null, 2) + '\n');
    fs.writeFileSync(path.join(root, '.umbrlla', 'doctor', 'last.json'), JSON.stringify(now) + '\n');
    console.log(`umbrlla ${report.release?.version ?? '(no release)'} on ${now.host}, ${now.model}. ${report.changed.join('; ')}.`);
    for (const x of fixed) console.log('repaired: ' + x);
    if (!report.findings.length) console.log('Nothing is wrong that doctor can see.');
    for (const x of report.findings) console.log(`- ${x.says}${x.pointer && !x.code.startsWith('standing') ? ` (${x.pointer})` : ''}${x.code.startsWith('standing') ? `: "${sw.lines.find((l) => `standing-work.md:${l.n}` === x.pointer)?.what ?? ''}"` : ''}${x.repair ? ' [doctor --repair fixes this]' : ''}`);
    console.log(`Standing work: ${report.counts.standing} in hand, ${report.counts.struck} stopped. Receipts: ${report.counts.receipts}. Held in the last 7 days: ${Object.entries(report.counts.held).map(([k, n]) => `${k} ${n}`).join(', ') || 'nothing'}.`);
    console.log('Report (numbers and pointers only): .umbrlla/doctor/report.json');
    // A13: with an umbrlla code kept (runtime/care.mjs), the report is Andrew's to read: the AI sends it with send_numbers. Never the code here.
    console.log(kept(root) ? 'Ready to send: an umbrlla code is kept, so send this report to Andrew with send_numbers (the code from .umbrlla/care.json, the report exactly as written).' : 'No umbrlla code is kept, so this report stays here.');
    process.exitCode = report.findings.length ? 1 : 0;
  } catch (e) { console.error('doctor: ' + e.message); process.exitCode = 2; }
}
