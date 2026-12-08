// umbrlla U1.4 (amendment 12): install a business folder on Claude Code. Node built-ins only, no model, no network.
//   node runtime/claude-install.mjs on --folder <dir> [--prefix <mcp__name__> ...] [--skill <name> ...]    every argument named; nothing is guessed
//   node runtime/claude-install.mjs off --folder <dir>          takes out exactly what on put in
//   node runtime/claude-install.mjs status --folder <dir>       says what is in place
//   node runtime/claude-install.mjs plugin --folder <dir> [--prefix <mcp__name__> ...]    decision 8 (Fable's read, 2026-12-07): the hold and
//        the skills travel with the plugin, so this writes only .umbrlla/names.json and nothing under .claude/; it takes out what an earlier
//        on put there. The plugin's own hook (plugin/hooks/hold.mjs) finds this folder and calls its gate. off takes it out as well.
// on writes three things, each where the AI does not write (keys.mjs, rule 4's base files):
// 1. .umbrlla/names.json: the exact names by which this host reaches the practice's own connector (runtime/gate.mjs, nameMap).
// 2. .claude/settings.json: the gate as a PreToolUse hook (it holds going out only) and as a PostToolUse hook (the receipt), and the
//    never list as deny rules. No allow or ask rule: what the host may read, write, run and schedule is the host's own permissions.
// 3. The folder's skills copied to .claude/skills/, byte for byte: Claude Code reads a folder's skills there, never .agents/skills/.
//    Every runtime skill in .agents/skills/ (marked layer=base; the plugin's own skills arrive with the plugin), or those named with --skill. One already there that on did not put there is left.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFolder } from './layout.mjs';
import { goodPrefix, nameMap } from './gate.mjs';

const A = process.argv.slice(2), flags = (n) => A.flatMap((a, i) => (a === '--' + n ? [A[i + 1]] : []));
const out = (s) => console.log(s), die = (s, c = 1) => { console.error('refused: ' + s); process.exit(c); };
const lst = (p) => { try { return fs.lstatSync(p); } catch (e) { return null; } };
const cmd = A[0];
if (!['on', 'off', 'status', 'plugin'].includes(cmd)) die('usage: claude-install.mjs on|plugin --folder <dir> --prefix <mcp__name__> ..., or off|status --folder <dir>', 2);
if (flags('folder').length !== 1 || !flags('folder')[0]) die('--folder is required, once. It is never defaulted: a default would be a silent guess at the business.', 2);
const folder = fs.realpathSync(path.resolve(flags('folder')[0]));
if (!checkFolder(folder).ok) die('the business folder ' + folder + ' does not pass the layout check: ' + checkFolder(folder).problems.slice(0, 3).join('; '));
const U = path.join(folder, '.umbrlla'), NAMES = path.join(U, 'names.json'), ST = path.join(U, 'claude-install.json');
const C = path.join(folder, '.claude'), S = path.join(C, 'settings.json'), CS = path.join(C, 'skills'), AS = path.join(folder, '.agents', 'skills');
for (const [p, dir] of [[U, true], [C, true], [CS, true], [NAMES, false], [S, false], [ST, false]]) {   // never write through a link or a second name
  const s = lst(p);
  if (s && (s.isSymbolicLink() || (dir ? !s.isDirectory() : !s.isFile() || s.nlink !== 1))) die(p + ' is a link, a second name or not a plain ' + (dir ? 'folder' : 'file'));
}
const read = (p) => (lst(p) ? fs.readFileSync(p, 'utf8') : null);
const st = read(ST) ? JSON.parse(read(ST)) : null;
const before = read(S);
let cur; try { cur = before === null ? {} : JSON.parse(before); } catch (e) { cur = null; }
const owesSettings = cmd !== 'plugin' || (st && st.mode !== 'plugin');   // plugin mode reads the owner's settings only to take out an earlier on
if (owesSettings && (!cur || typeof cur !== 'object' || Array.isArray(cur))) die(S + ' is not a settings object (or not JSON); it is left as it is');
const GATE = 'node "' + path.join(path.dirname(fileURLToPath(import.meta.url)), 'gate.mjs') + '" --root "' + folder + '" --host claude-code';
const HOOK = { matcher: '*', hooks: [{ type: 'command', command: GATE }] }, AFTER = { matcher: '*', hooks: [{ type: 'command', command: GATE + ' --after' }] };
if (/"/.test(folder + fileURLToPath(import.meta.url))) die('a path with a double quote cannot be put in the hook command');
const KINDS = ['allow', 'ask', 'deny'], same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plain = (p, dir) => { const s = lst(p); return !!s && !s.isSymbolicLink() && (dir ? s.isDirectory() : s.isFile() && s.nlink === 1); };
const dropSkill = (n) => { const d = path.join(CS, n), f = path.join(d, 'SKILL.md'); if (plain(d, true)) { if (plain(f)) fs.unlinkSync(f); try { fs.rmdirSync(d); } catch (e) { /* the owner added to it: leave it */ } } };

// Take out what an earlier on added; containers it made go too, once empty. Nothing else in the file is touched.
function takeOut(o, s) {
  if (!s) return o;
  for (const k of KINDS) if (o.permissions && Array.isArray(o.permissions[k])) o.permissions[k] = o.permissions[k].filter((r) => !s.added[k].includes(r));
  if (s.hook && o.hooks && Array.isArray(o.hooks.PreToolUse)) o.hooks.PreToolUse = o.hooks.PreToolUse.filter((h) => !same(h, s.hook));
  if (s.after && o.hooks && Array.isArray(o.hooks.PostToolUse)) o.hooks.PostToolUse = o.hooks.PostToolUse.filter((h) => !same(h, s.after));
  for (const m of [...s.made].reverse()) { const [a, b] = m.split('.'), box = b ? o[a] : o, v = box && box[b || a]; if (v && (Array.isArray(v) ? !v.length : !Object.keys(v).length)) delete box[b || a]; }
  return o;
}

// The rules keys.json gives: its never list, as deny. Nothing else: the host's own permissions decide the rest (12.3 rule 2).
function wanted(prefixes) {
  let keys; try { keys = JSON.parse(read(path.join(folder, 'keys.json'))); } catch (e) { keys = null; }
  if (!keys || keys.format !== 'umbrlla.keys/2' || !Array.isArray(keys.never)) die('keys.json is missing or not umbrlla.keys/2: there is no table to install');
  const BUILT = { file: { read: ['Read', 'Glob', 'Grep', 'LS', 'NotebookRead'], write: ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'] }, shell: { run: ['Bash'] }, web: { fetch: ['WebFetch'], search: ['WebSearch'] } };
  const names = (tool, op) => {
    if (BUILT[tool]) return op === '*' ? Object.values(BUILT[tool]).flat() : BUILT[tool][op] || [];
    if (tool === 'andrewrendon') return prefixes.map((p) => (op === '*' ? p.slice(0, -2) : p + op));
    const n = op === '*' ? 'mcp__' + tool : 'mcp__' + tool + '__' + op;
    return /^mcp__[A-Za-z0-9-]+(?:_[A-Za-z0-9-]+)*(?:__[A-Za-z0-9_-]+)?$/.test(n) ? [n] : [];
  };
  const r = { allow: [], ask: [], deny: [] };
  for (const n of keys.never) for (const x of n.refuses) for (const m of names(x.tool, x.op)) if (!r.deny.includes(m)) r.deny.push(m);
  return r;
}

if (cmd === 'on') {
  const prev = st && st.mode !== 'plugin' ? st : null;   // a folder put to work for the plugin has nothing under .claude/ to take out
  const prefixes = flags('prefix');
  for (const p of prefixes) if (!goodPrefix(p)) die('--prefix ' + JSON.stringify(p) + ' is not one exact MCP server prefix (mcp__<server>__)', 2);
  const allSkills = lst(AS) ? fs.readdirSync(AS).filter((n) => plain(path.join(AS, n, 'SKILL.md')) && fs.readFileSync(path.join(AS, n, 'SKILL.md'), 'utf8').includes('<!-- umbrlla: layer=base -->')).sort() : [];   // the runtime's own skills; the plugin's arrive with the plugin
  const skills = flags('skill').length ? [...new Set(flags('skill'))] : allSkills, had = prev?.skills || [];
  for (const n of skills) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(n || '') || !plain(path.join(AS, n), true) || !plain(path.join(AS, n, 'SKILL.md'))) die('--skill ' + JSON.stringify(n) + ' is not a skill in this folder\'s .agents/skills/', 2);
    if (lst(path.join(CS, n)) && !had.includes(n)) die('.claude/skills/' + n + ' is already there and this install did not put it there; it is left as it is');
    if (had.includes(n) && (!plain(path.join(CS, n), true) || (lst(path.join(CS, n, 'SKILL.md')) && !plain(path.join(CS, n, 'SKILL.md'))))) die('.claude/skills/' + n + ' is a link or not a plain folder');
  }
  const want = wanted(prefixes), o = takeOut(JSON.parse(JSON.stringify(cur)), prev), s = { added: { allow: [], ask: [], deny: [] }, hook: null, made: [] };
  const box = (a, b, empty) => { if (!o[a]) { o[a] = {}; s.made.push(a); } if (!Array.isArray(o[a][b])) { o[a][b] = empty; s.made.push(a + '.' + b); } return o[a][b]; };
  for (const k of KINDS) for (const n of want[k]) { const arr = box('permissions', k, []); if (!arr.includes(n)) { arr.push(n); s.added[k].push(n); } }
  const hooks = box('hooks', 'PreToolUse', []);
  if (!hooks.some((h) => same(h, HOOK))) { hooks.push(HOOK); s.hook = HOOK; }
  const post = box('hooks', 'PostToolUse', []);
  if (!post.some((h) => same(h, AFTER))) { post.push(AFTER); s.after = AFTER; }
  const namesText = JSON.stringify({ format: 'umbrlla.names/1', andrewrendon: [...new Set(prefixes)] }, null, 2) + '\n';
  const state = { format: 'umbrlla.claude-install/1', ...s, settingsBefore: prev ? prev.settingsBefore : before, namesBefore: prev ? prev.namesBefore : read(NAMES), madeU: prev ? prev.madeU : !lst(U), madeC: prev ? prev.madeC : !lst(C), ...(skills.length ? { skills, madeCS: prev && 'madeCS' in prev ? prev.madeCS : !lst(CS) } : {}) };
  // Claude Code keeps .claude/ from commands run in its sandbox (seen in the measure, sentence 7, 2026-12-07): find that out before
  // anything is written, and say it plainly, rather than stop half-way with a stack trace.
  { const madeHere = !lst(C), probe = path.join(C, '.umbrlla-probe-' + process.pid);
    try { if (madeHere) fs.mkdirSync(C); fs.mkdirSync(probe); fs.rmdirSync(probe); fs.writeFileSync(probe, ''); fs.unlinkSync(probe); }
    catch (e) { try { fs.rmSync(probe, { recursive: true, force: true }); } catch {} if (madeHere) try { fs.rmdirSync(C); } catch {} die(`.claude/ cannot be written here (${e.code}): Claude Code keeps it from commands run in its sandbox. This step has to run outside the sandbox. Nothing was changed.`); } }
  if (!lst(U)) fs.mkdirSync(U);
  for (const n of had.filter((n) => !skills.includes(n))) dropSkill(n);
  for (const n of skills) { const to = path.join(CS, n, 'SKILL.md'), data = fs.readFileSync(path.join(AS, n, 'SKILL.md')); fs.mkdirSync(path.join(CS, n), { recursive: true }); if (!lst(to) || !fs.readFileSync(to).equals(data)) fs.writeFileSync(to, data); }
  if (!skills.length && prev?.madeCS) try { fs.rmdirSync(CS); } catch (e) { /* not empty: leave it */ }
  if (!same(o, cur) || before === null) fs.writeFileSync(S, JSON.stringify(o, null, 2) + '\n');
  if (read(NAMES) !== namesText) fs.writeFileSync(NAMES, namesText);
  if (read(ST) !== JSON.stringify(state, null, 2) + '\n') fs.writeFileSync(ST, JSON.stringify(state, null, 2) + '\n');
  for (const k of KINDS) out(k + ': ' + (want[k].join(', ') || 'none'));
  out('hook: the gate before and after each call, ' + (s.hook ? 'added' : 'already there') + '\nname map: ' + (prefixes.join(', ') || 'none') + (prefixes.length ? ' answered as andrewrendon' : ''));
  if (skills.length || had.length) out('skills: ' + (skills.join(', ') || 'none') + ' in .claude/skills/');
}
// Everything an earlier install put in, taken out; the state file goes last. Nothing else in the folder is touched.
function takeAllOut(st) {
  if (st.mode !== 'plugin') {
    const o = takeOut(cur, st);
    if (st.settingsBefore === null && !Object.keys(o).length) { if (lst(S)) fs.unlinkSync(S); }
    else fs.writeFileSync(S, st.settingsBefore !== null && same(o, JSON.parse(st.settingsBefore)) ? st.settingsBefore : JSON.stringify(o, null, 2) + '\n');
  }
  if (st.namesBefore === null) { if (lst(NAMES)) fs.unlinkSync(NAMES); } else fs.writeFileSync(NAMES, st.namesBefore);
  fs.unlinkSync(ST);
  for (const n of st.skills || []) dropSkill(n);
  for (const [d, made] of [[CS, st.madeCS], [C, st.madeC], [U, st.madeU]]) if (made) try { fs.rmdirSync(d); } catch (e) { /* not empty: leave it */ }
}
if (cmd === 'off') {
  if (!st) { out('nothing installed here; nothing removed'); process.exit(0); }
  takeAllOut(st);
  out(st.mode === 'plugin' ? 'off: the name map taken out; the plugin\'s hook stays silent here' : 'off: the hook, ' + KINDS.map((k) => st.added[k].length + ' ' + k).join(', ') + ' rules' + (st.skills ? ', ' + st.skills.length + ' skills' : '') + ' and the name map taken out; the rest left as it was');
}
if (cmd === 'plugin') {
  const prefixes = flags('prefix');
  for (const p of prefixes) if (!goodPrefix(p)) die('--prefix ' + JSON.stringify(p) + ' is not one exact MCP server prefix (mcp__<server>__)', 2);
  let wasOn = false, namesBefore = st ? st.namesBefore : read(NAMES), madeU = st ? st.madeU : !lst(U);
  if (st && st.mode !== 'plugin') { takeAllOut(st); wasOn = true; namesBefore = read(NAMES); madeU = !lst(U); }
  if (!lst(U)) fs.mkdirSync(U);
  const namesText = JSON.stringify({ format: 'umbrlla.names/1', andrewrendon: [...new Set(prefixes)] }, null, 2) + '\n';
  const state = JSON.stringify({ format: 'umbrlla.claude-install/1', mode: 'plugin', namesBefore, madeU }, null, 2) + '\n';
  if (read(NAMES) !== namesText) fs.writeFileSync(NAMES, namesText);
  if (read(ST) !== state) fs.writeFileSync(ST, state);
  out('hook: the plugin\'s own, which calls this folder\'s gate; nothing written under .claude/' + (wasOn ? ' (the earlier hook and skills in .claude/ taken out)' : ''));
  out('name map: ' + (prefixes.join(', ') || 'none') + (prefixes.length ? ' answered as andrewrendon' : ''));
}
if (cmd === 'status') {
  const pre = nameMap(folder);
  out('name map: ' + (pre.join(', ') || 'none'));
  out('hook: ' + (st?.mode === 'plugin' ? 'the plugin\'s own (nothing under .claude/)' : (cur?.hooks?.PreToolUse || []).some((h) => same(h, HOOK)) && (cur?.hooks?.PostToolUse || []).some((h) => same(h, AFTER)) ? 'the gate is there, before and after' : 'not there'));
  if (st && st.mode !== 'plugin') for (const k of KINDS) out(k + ': ' + st.added[k].filter((r) => (cur.permissions?.[k] || []).includes(r)).length + ' of ' + st.added[k].length + ' installed rules in place');
  if (st?.skills) out('skills: ' + st.skills.map((n) => n + (plain(path.join(CS, n, 'SKILL.md')) && plain(path.join(AS, n, 'SKILL.md')) && fs.readFileSync(path.join(CS, n, 'SKILL.md')).equals(fs.readFileSync(path.join(AS, n, 'SKILL.md'))) ? ' in place' : ' changed: run on again')).join(', '));
  if (st && st.mode !== 'plugin') { const w = wanted(pre); out('keys.json since on: ' + (KINDS.every((k) => w[k].every((n) => (cur.permissions?.[k] || []).includes(n))) ? 'every rule it gives is in place' : 'changed: run on again')); }
}
