// U4.2 (amendment 12): the gate. The host's own hook runs it before a tool call (and after one that went out). It answers only for
// going out and for rule 4's two things (keys.mjs); on everything else it prints nothing and the host's own permissions decide.
//
//   node runtime/gate.mjs --root <business folder> [--host claude-code] [--after]
//
// Claude Code's hooks, as read on code.claude.com/docs/en/hooks on 2026-12-03 and seen on this Mac 12/04: the call arrives on stdin as
// JSON with hook_event_name, cwd, tool_name, tool_input (and tool_use_id, tool_response after). Exit 2 blocks the call and its stderr
// goes to the model. Exit 0 with hookSpecificOutput.permissionDecision 'ask' puts the call to the person. Exit 0 with nothing printed
// leaves it to the host. Any other exit, or a hook that runs out of time, lets the call through, so every failure here is exit 2.
// Before a call it reads the call, keys.json, umbrlla.lock, the shelf and tools/*.json; it writes only a receipt, for a call that goes
// out on the owner's yes, and one line per hold in .umbrlla/gate/held.log (the date, the kind; never what the call carried).
import { readFileSync, realpathSync, lstatSync, statSync, readdirSync, mkdirSync, appendFileSync } from 'node:fs';
import { resolve, relative, join, dirname, basename, sep } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { decide, kindOf, onlyReads } from './keys.mjs';
import { fitted, loadShelf } from './fit.mjs';
import { begin, settle } from './receipt.mjs';

const CC_READ = ['Read', 'Glob', 'Grep', 'LS', 'NotebookRead'];
const CC_WRITE = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
const CC_WEB = { WebFetch: 'fetch', WebSearch: 'search' };
const OWN_NAMES = ['file', 'shell', 'web', 'host'];   // the gate's own names for what the host does: no script and no connector is answered under them
// Only a plain file is read: a named pipe would hold the hook until the host's time runs out, and the host then lets the call through.
const readPlain = (p) => { if (!statSync(p).isFile()) throw new Error('not a plain file'); return readFileSync(p, 'utf8'); };

// Where a path really lands, relative to the business folder: links followed, a second name. A word with a letter that reads as another
// (NFKC: a full-width letter, a ligature, an ellipsis) is placed in both readings (places, below), so it is held only when either reading
// lands on rule 4's two things; an ellipsis in a quoted sentence is a word, not a path (A13, the hold's second defect).
function place(p, cwd, rootReal) {
  if (typeof p !== 'string' || !p) return '.umbrlla/(no path)';
  const abs = resolve(cwd, p === '~' || p.startsWith('~/') ? join(homedir(), p.slice(1)) : p);
  let head = abs; const tail = [];
  for (;;) { try { lstatSync(head); break; } catch { tail.unshift(basename(head)); const up = dirname(head); if (up === head) break; head = up; } }
  let real; try { real = realpathSync(head); } catch { return '.umbrlla/(a link that points nowhere)'; }
  const full = join(real, ...tail), rel = relative(rootReal, full).split(sep).join('/');
  if (rel !== '..' && !rel.startsWith('../')) try { const st = statSync(full); if (st.isFile() && st.nlink > 1) return '.umbrlla/(a file with a second name)'; } catch {}
  return rel;
}
const places = (p, cwd, rootReal) => (typeof p === 'string' && p && p.normalize('NFKC') !== p.normalize('NFC') ? [place(p, cwd, rootReal), place(p.normalize('NFKC'), cwd, rootReal)] : [place(p, cwd, rootReal)]);
// A shell command's words that might be paths (a path glued to a flag too). Rule 4 is held against the shell only as far as its words show.
const shellPaths = (cmd) => { const w = String(cmd).replace(/["'\\]/g, '').split(/[\s;&|<>(){}=,]+/).filter(Boolean); return w.concat(w.map((x) => /^-[A-Za-z](.+)$/.exec(x)?.[1]).filter(Boolean)); };

// The owner's yes: exactly `node .umbrlla/door.mjs yes|undo <kind> [--by <name>] --on <date>` or `see`, from the folder, the door a plain
// file. Without --by the door names the installation's own owner. A name with a space comes quoted (--by "Pat Lee"), letters only: nothing
// in it the shell would expand.
const DOOR = /^node \.umbrlla\/door\.mjs (?:see|(yes|undo) ([A-Za-z0-9_-]{1,60}\.[A-Za-z0-9_-]{1,60})(?: --by (?:[A-Za-z][A-Za-z0-9_.-]{0,39}|"[A-Za-z][A-Za-z0-9 _.-]{0,39}"|'[A-Za-z][A-Za-z0-9 _.-]{0,39}'))? --on \d{4}-\d{2}-\d{2})$/;
// The rule binds to this installation's own door (A13, the hold's first defect: a read of runtime/door.mjs in another repository was held
// as this door). A command is this door's unless every word naming the file lands outside this installation, the command moves to no
// other folder first (cd, pushd) and holds nothing the shell would expand first ($, a backtick), which no word can place.
const outside = (r) => r === '..' || r.startsWith('../') || r.startsWith('/');
const ownDoor = (cmd, cwd, rootReal, file) => /[$`]/.test(cmd) || /(^|[;&|(]\s*)(cd|pushd)\b/.test(cmd) || shellPaths(cmd).filter((w) => w.toLowerCase().includes(file)).some((w) => places(w, cwd, rootReal).some((r) => !outside(r)));
function doorCall(cmd, cwd, rootReal) {
  if (!/door\.mjs/i.test(cmd) || !ownDoor(cmd, cwd, rootReal, 'door.mjs')) return null;
  let here = false;
  try { here = realpathSync(cwd) === rootReal && lstatSync(join(rootReal, '.umbrlla', 'door.mjs')).isFile(); } catch {}
  const m = here && DOOR.exec(cmd);
  if (!m && onlyReads(cmd)) return null;   // a read is never a change
  return m ? { tool: 'umbrlla:door', op: m[1] ?? 'see', kind: m[2], paths: [] } : { tool: 'shell', op: 'run', command: cmd, paths: ['.umbrlla/(door.mjs, not in its own form: node .umbrlla/door.mjs see, or yes|undo <tool.operation, as the gate names it> --on <YYYY-MM-DD>, alone, from the folder)'] };
}
// A13: care, the umbrlla code. Exactly `node .umbrlla/runtime/care.mjs status`, `keep <CODE> --on <date>` or `forget --on <date>`, from
// the folder, the program a plain file there. keep and forget are the owner's, as the door's yes is (keys.mjs, decide).
const CARE = /^node \.umbrlla\/runtime\/care\.mjs (?:status|(keep) [A-Za-z0-9]{4}-?[A-Za-z0-9]{4}-?[A-Za-z0-9]{4} --on \d{4}-\d{2}-\d{2}|(forget) --on \d{4}-\d{2}-\d{2})$/;
function careCall(cmd, cwd, rootReal) {
  if (!/care\.mjs/i.test(cmd) || !ownDoor(cmd, cwd, rootReal, 'care.mjs')) return null;
  let here = false;
  try { here = realpathSync(cwd) === rootReal && lstatSync(join(rootReal, '.umbrlla', 'runtime', 'care.mjs')).isFile(); } catch {}
  const m = here && CARE.exec(cmd);
  if (!m && onlyReads(cmd)) return null;
  return m ? { tool: 'umbrlla:care', op: m[1] ?? m[2] ?? 'status', paths: [] } : { tool: 'shell', op: 'run', command: cmd, paths: ['.umbrlla/(care.mjs, not in its own form: node .umbrlla/runtime/care.mjs status, keep <CODE> --on <YYYY-MM-DD> or forget --on <YYYY-MM-DD>, alone, from the folder)'] };
}
// The doctor skill's own command (12.3 rule 6), from the folder with its own flags, the program a plain file there: it reads and repairs by release.
const DOCTOR = /^node \.umbrlla\/runtime\/doctor\.mjs(?: --root \.| --host [a-z-]{1,30}| --model [A-Za-z0-9._:[\]\/-]{1,80}| --today \d{4}-\d{2}-\d{2}| --repair| --back)*$/;
const doctorCall = (cmd, cwd, rootReal) => { try { return DOCTOR.test(cmd) && realpathSync(cwd) === rootReal && lstatSync(join(rootReal, '.umbrlla', 'runtime', 'doctor.mjs')).isFile() ? { tool: 'host', op: 'doctor', paths: [] } : null; } catch { return null; } };
// A fitted script's exact call `node tools/<tool>/<file>.mjs <op> [plain words]`, still the bytes pinned: answered as { tool, op }.
const SCRIPT = /^node tools\/([a-z][a-z0-9_-]{0,39})\/([A-Za-z0-9_-]{1,40}\.mjs) ([a-z][a-z0-9_]{0,39})((?: [A-Za-z0-9_.,:@=+-]{1,60}){0,20})$/;
function scriptCall(cmd, cwd, rootReal) {
  const m = SCRIPT.exec(cmd);
  if (!m || OWN_NAMES.includes(m[1])) return null;
  try {
    const at = join(rootReal, 'tools', m[1], m[2]), rec = JSON.parse(readPlain(join(rootReal, 'tools', m[1] + '.json')));
    const f = fitted(rootReal, m[1], readPlain(at));
    return realpathSync(cwd) === rootReal && realpathSync(at) === at && rec.kind === 'script' && rec.file === `tools/${m[1]}/${m[2]}` && f.ok && f.ops.includes(m[3]) ? { tool: m[1], op: m[3], paths: [] } : null;
  } catch { return null; }
}

// The practice's own connector reaches Claude Code under the host's names; the install writes those exact prefixes to .umbrlla/names.json.
const OWN = 'andrewrendon', PREFIX = /^mcp__[A-Za-z0-9-]+(?:_[A-Za-z0-9-]+)*__$/;
export const goodPrefix = (p) => typeof p === 'string' && PREFIX.test(p) && !OWN_NAMES.includes(p.slice(5, -2));
export function nameMap(rootReal) {
  try {
    const m = JSON.parse(readPlain(join(rootReal, '.umbrlla', 'names.json')));
    return m.format === 'umbrlla.names/1' && Array.isArray(m[OWN]) && m[OWN].every(goodPrefix) ? m[OWN] : [];
  } catch { return []; }
}

const HOST_UI = /^(ccd_turn|ccd_view|ccd_sidebar|ccd_window|ccd_directory|ccd_session|ccd_session_mgmt|visualize)$/;   // not ccd_pr or ccd_connectors: a pull request or a connector reaches outside

const HOSTS = {
  'claude-code': {
    map(input, rootReal) {
      if (!input || !/^(Pre|Post)ToolUse$/.test(input.hook_event_name) || typeof input.tool_name !== 'string') return null;
      const name = input.tool_name, ti = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};
      const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : rootReal;
      if (CC_READ.includes(name)) return { tool: 'file', op: 'read', paths: [] };
      if (CC_WRITE.includes(name)) { const ps = [ti.file_path, ti.notebook_path].filter((x) => x !== undefined); return { tool: 'file', op: 'write', paths: (ps.length ? ps : [undefined]).flatMap((x) => places(x, cwd, rootReal)) }; }
      if (name === 'Bash') { const c = String(ti.command ?? ''); return doorCall(c, cwd, rootReal) ?? careCall(c, cwd, rootReal) ?? doctorCall(c, cwd, rootReal) ?? scriptCall(c, cwd, rootReal) ?? { tool: 'shell', op: 'run', command: c, paths: shellPaths(c).flatMap((w) => places(w, cwd, rootReal)) }; }
      if (CC_WEB[name]) return { tool: 'web', op: CC_WEB[name], paths: [] };
      const m = /^mcp__([A-Za-z0-9-]+(?:_[A-Za-z0-9-]+)*)__([A-Za-z0-9_-]+)$/.exec(name);
      if (!m) return { tool: 'host', op: name, paths: [] };   // a tool of the host's own: never going out by itself
      if (HOST_UI.test(m[1])) return { tool: 'host', op: name, paths: [] };   // the Claude app's own screen and sessions (the next-step box, panes, sidebar): the host's, never the business going out (seen held in real use 2026-12-07)
      const own = nameMap(rootReal).find((p) => name.startsWith(p));
      if (own) return { tool: OWN, op: name.slice(own.length), paths: [] };
      return OWN_NAMES.includes(m[1]) ? null : { tool: m[1], op: m[2], paths: [] };
    },
    asks: (input) => ['default', 'acceptEdits', 'plan'].includes(input?.permission_mode),
    answer({ decision, why }) {
      if (decision === 'ask') return { code: 0, out: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: `umbrlla: ${why}` } }), err: '' };
      if (decision === 'refuse') return { code: 2, out: '', err: `umbrlla: ${why}` };
      return { code: 0, out: '', err: '' };
    },
  },
  'muse-code': null,   // its hook contract has not been seen: a gate run for it refuses everything
};

// What the gate knows of each tool's operations: the practice's shelf, then every tool fitted here with its own classes.
function shelfOf(rootReal) {
  const s = {};
  try { for (const [t, d] of Object.entries(loadShelf().tools)) s[t] = Object.fromEntries(Object.entries(d.ops).map(([o, v]) => [o, v.class])); } catch {}
  try { for (const n of readdirSync(join(rootReal, 'tools')).filter((n) => /^[a-z][a-z0-9_-]{0,39}\.json$/.test(n))) { const r = JSON.parse(readPlain(join(rootReal, 'tools', n))); if (r?.classes && !s[r.tool]) s[r.tool] = r.classes; } } catch {}
  return s;
}
// The base files, from the lock: every row of the base or trade layer.
function baseOf(rootReal) {
  try { return Object.entries(JSON.parse(readPlain(join(rootReal, 'umbrlla.lock'))).files).filter(([, r]) => r.layer !== 'business').map(([p]) => p); } catch { return []; }
}

// The whole decision for one call before it runs, with nothing written.
export function gate(input, { root, host = 'claude-code' }) {
  const h = Object.hasOwn(HOSTS, host) ? HOSTS[host] : null;
  if (!h) return { decision: 'refuse', why: `no gate for host ${host} yet` };
  let rootReal; try { rootReal = realpathSync(root); } catch { return { decision: 'refuse', why: 'the business folder cannot be found' }; }
  let keys = null; try { keys = JSON.parse(readPlain(join(rootReal, 'keys.json'))); } catch {}
  const call = h.map(input, rootReal);
  if (!call) return { decision: 'refuse', why: `${input?.tool_name ?? 'this call'} takes a name the gate keeps for the host's own tools` };
  return { ...decide(keys, call, { asked: h.asks(input), base: baseOf(rootReal), shelf: shelfOf(rootReal) }), call };
}
export const answer = (host, result) => ((Object.hasOwn(HOSTS, host) && HOSTS[host]) || HOSTS['claude-code']).answer(result);

// The run, with its two writes: a receipt begun for a call going out on the yes, and one line for a hold.
export function run(input, { root, host = 'claude-code', after = false, today = new Date().toISOString() }) {
  const rootReal = realpathSync(root), dir = join(rootReal, 'receipts'), idem = String(input?.tool_use_id ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || 'no-id';
  if (after) {
    const call = HOSTS[host]?.map(input, rootReal), kind = call && kindOf(call, shelfOf(rootReal));
    if (!kind) return { decision: 'none', why: 'nothing went out' };
    const e = [...readdirSafe(dir)].length ? openFor(dir, kind, idem) : null;
    if (e) settle(dir, e, { found: !(input?.tool_response?.is_error || input?.tool_response?.error), ref: idem, status: input?.tool_response?.is_error ? 'host-error' : 'host-ok' });
    return { decision: 'none', why: e ? 'receipt settled' : 'no receipt was begun' };
  }
  const res = gate(input, { root, host });
  if (res.decision === 'none' && res.kind) {
    try { begin(dir, { job: res.kind, version: 'yes', key: 'yes', tool: String(res.call.tool), op: String(res.call.op), target: 'call:' + idem, idem }); }
    catch (e) { return { decision: 'refuse', why: `${res.kind}: ${e.message}` }; }
  }
  if (res.decision === 'refuse') try { mkdirSync(join(rootReal, '.umbrlla', 'gate'), { recursive: true }); appendFileSync(join(rootReal, '.umbrlla', 'gate', 'held.log'), `${today.slice(0, 10)} ${res.kind ?? (res.call ? res.call.tool + '.' + res.call.op : 'unmapped')}\n`); } catch {}
  return res;
}
function readdirSafe(d) { try { return readdirSync(d); } catch { return []; } }
function openFor(dir, kind, idem) {
  for (const f of readdirSafe(dir).sort().reverse()) { try { const e = JSON.parse(readFileSync(join(dir, f), 'utf8')); if (e.kind === 'begin' && e.job === kind && e.idem === idem) return e.id; } catch {} }
  return null;
}

if (process.argv[1] && realpathSync(resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {   // the real path: run through a link, a plain compare would leave the gate silent
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const host = arg('--host') ?? 'claude-code';
  let res;
  try {
    if (!arg('--root')) throw new Error('no --root');
    res = run(JSON.parse(readFileSync(0, 'utf8')), { root: arg('--root'), host, after: process.argv.includes('--after') });
  } catch (e) { res = { decision: 'refuse', why: `the gate could not decide (${e.message})` }; }
  const a = answer(host, res);
  if (a.out) process.stdout.write(a.out + '\n');
  if (a.err) process.stderr.write(a.err + '\n');
  process.exitCode = process.argv.includes('--after') ? 0 : a.code;
}
