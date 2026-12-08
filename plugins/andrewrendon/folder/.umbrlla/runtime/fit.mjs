// umbrlla U3.1: the tool shelf and the way a tool is fitted (spec 4.3). Node built-ins only. No model, no network, no clock
// (a date is always passed in; the command line fills in today only when it is not given).
//
//   loadShelf(file?)                         the shelf of proven tools (runtime/shelf/tools.json), checked
//   toKeysShelf(shelf)                       the shelf in the shape compileKeys takes: { <tool>: { ops: { <op>: class } } }
//   start(root, tool, { use, own? })         begin a fitting: tools/<tool>.json, using these ops. A fitted tool is a way the AI has, never the
//                                            only one, and fitting is offered, never required (amendment 12, U3.1)
//   step(root, tool, name, record)           record read_only, then copy, then pinned. Out of order is refused
//   fitted(root, tool, definition?)          { ok: true } or { ok: false, why }
//   again(root, tool)                        wipe the steps so the tool is proven again (the old yes is gone)
//   pinOf(definition)                        'sha256:...' of a definition (text, or JSON with its keys sorted)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const FORMAT = 'umbrlla.tool/1';
export const SHELF_FORMAT = 'umbrlla.tools/1';
export const STEPS = ['read_only', 'copy', 'pinned'];
export const CLASSES = ['read', 'draft', 'effect'];
const KINDS = ['connector', 'skill', 'script', 'host'];   // host: the host's own tool (web, or reading named places outside the folder)
const ID = /^[a-z][a-z0-9_-]{0,39}$/;
const EVIDENCE = /^[A-Za-z0-9_.\/:@#=+~-]{1,200}$/;   // a path or a provider's reference: one word, never customer words
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const refuse = (msg) => { throw new Error(msg); };
const canon = (v) => (Array.isArray(v) ? v.map(canon) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
export const pinOf = (definition) => 'sha256:' + crypto.createHash('sha256').update(typeof definition === 'string' ? definition : JSON.stringify(canon(definition))).digest('hex');

// ---- the shelf ----
export function loadShelf(file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shelf', 'tools.json')) {
  const s = JSON.parse(fs.readFileSync(file, 'utf8')), bad = [];
  if (s.format !== SHELF_FORMAT) bad.push('format is not ' + SHELF_FORMAT);
  if (!isObj(s.tools) || !Object.keys(s.tools).length) bad.push('no tools');
  for (const [t, d] of Object.entries(isObj(s.tools) ? s.tools : {})) {
    if (!ID.test(t)) bad.push(t + ': not a tool name');
    if (!KINDS.includes(d.kind)) bad.push(t + ': kind is not connector, skill, script or host');
    if (typeof d.grant !== 'string' || !d.grant) bad.push(t + ': no grant in plain words');
    if (!isObj(d.seen) || !Object.values(d.seen).every((v) => typeof v === 'boolean')) bad.push(t + ': seen is { host: true|false }');
    if (!isObj(d.ops) || !Object.keys(d.ops).length) bad.push(t + ': no operations');
    else for (const [o, v] of Object.entries(d.ops)) if (!CLASSES.includes(v?.class)) bad.push(t + '.' + o + ': class is not read, draft or effect');
  }
  if (bad.length) refuse('the tool shelf is not right:\n  ' + bad.join('\n  '));
  return s;
}
// compileKeys (runtime/keys.mjs) takes each op's class as a plain string; the shelf keeps it as { class } so an op can carry more later.
export const toKeysShelf = (shelf) => Object.fromEntries(Object.entries(shelf.tools).map(([t, d]) => [t, { ops: Object.fromEntries(Object.entries(d.ops).map(([o, v]) => [o, v.class])) }]));

// ---- the record ----
const file = (root, tool) => path.join(root, 'tools', tool + '.json');
function load(root, tool) {
  if (!ID.test(String(tool))) refuse(JSON.stringify(tool) + ' is not a tool name');
  let r; try { r = JSON.parse(fs.readFileSync(file(root, tool), 'utf8')); } catch (e) { refuse(e.code === 'ENOENT' ? `${tool} is not fitted here: there is no tools/${tool}.json` : `tools/${tool}.json cannot be read`); }
  if (!isObj(r) || r.format !== FORMAT || r.tool !== tool || !isObj(r.steps)) refuse(`tools/${tool}.json is not a ${FORMAT} record for ${tool}`);
  return r;
}
const save = (root, tool, r) => { fs.mkdirSync(path.join(root, 'tools'), { recursive: true }); fs.writeFileSync(file(root, tool), JSON.stringify(r, null, 2) + '\n'); return r; };

export function start(root, tool, opts = {}) {
  if (!ID.test(String(tool))) refuse(JSON.stringify(tool) + ' is not a tool name');
  const shelf = opts.shelf || loadShelf();
  const def = shelf.tools[tool] || opts.own;
  if (!def) refuse(`${tool} is not on the tool shelf, and it came with no classed operations of its own`);
  if (!KINDS.includes(def.kind)) refuse(`${tool}: kind is not connector, skill, script or host`);
  const classOf = (o) => (shelf.tools[tool] ? def.ops[o]?.class : def.ops?.[o]);
  if (!Array.isArray(opts.use) || !opts.use.length) refuse(`${tool}: say which operations are fitted`);
  for (const o of opts.use) if (!CLASSES.includes(classOf(o))) refuse(`${tool}.${o}: not an operation of this tool with a class (read, draft or effect)`);
  if (fs.existsSync(file(root, tool))) refuse(`tools/${tool}.json already exists. To prove it again, use again`);
  return save(root, tool, { format: FORMAT, tool, kind: def.kind, ops: [...new Set(opts.use)], classes: Object.fromEntries([...new Set(opts.use)].map((o) => [o, classOf(o)])), pin: null, steps: Object.fromEntries(STEPS.map((s) => [s, null])) });
}

const word = (v, what) => { if (typeof v !== 'string' || !EVIDENCE.test(v)) refuse(`${what} must be a path or a provider's reference, one word with no spaces`); return v; };
export function step(root, tool, name, record) {
  const r = load(root, tool), i = STEPS.indexOf(name);
  if (i < 0) refuse(`${name} is not a step (${STEPS.join(', ')})`);
  if (r.steps[name]) refuse(`${tool}: ${name} is already recorded`);
  const missing = STEPS.slice(0, i).filter((s) => !r.steps[s]);
  if (missing.length) refuse(`${tool}: ${name} cannot come before ${missing[0]}`);
  if (!isObj(record) || !isDate(record.on)) refuse(`${tool}.${name}: a real date (YYYY-MM-DD) is needed in "on"`);
  const last = STEPS.slice(0, i).map((s) => r.steps[s].on).sort().pop();
  if (last && record.on < last) refuse(`${tool}.${name}: dated ${record.on}, before the step ${last} that came first`);
  let out;
  if (name === 'read_only' || name === 'copy') {
    const ops = record.ops;
    if (!Array.isArray(ops) || !ops.length || !ops.every((o) => r.ops.includes(o))) refuse(`${tool}.${name}: "ops" is the operations run, and each must be one fitted (${r.ops.join(', ')})`);
    out = { ops, on: record.on, evidence: word(record.evidence, `${tool}.${name}: evidence`) };
    if (name === 'read_only') for (const o of ops) if (r.classes[o] !== 'read') refuse(`${tool}.read_only: ${o} is ${r.classes[o]}, not read. Read-only means only reads`);
    if (name === 'copy') {
      const need = r.ops.filter((o) => r.classes[o] !== 'read');
      if (need.some((o) => !ops.includes(o))) refuse(`${tool}.copy: every draft and effect operation must be run on the copy; not run: ${need.filter((o) => !ops.includes(o)).join(', ')}`);
      if (record.real !== false) refuse(`${tool}.copy: "real" must be false: the copy is a stand-in, and nothing real may be touched`);
      const effects = ops.filter((o) => r.classes[o] === 'effect').length;
      if (!Number.isInteger(record.recorded) || record.recorded < effects) refuse(`${tool}.copy: "recorded" is how many sends the stand-in recorded; it must be at least ${effects}`);
      out = { ...out, real: false, recorded: record.recorded };
    }
  } else if (name === 'pinned') {
    // U6.5: a host tool that reads outside the folder is pinned to the exact places named here (absolute, no pattern); they are its definition.
    if (r.kind === 'host' && record.places !== undefined) {
      if (!Array.isArray(record.places) || !record.places.length || record.places.length > 20 || !record.places.every((x) => typeof x === 'string' && /^\/[^*?[\]{}~\\]*[^/*?[\]{}~\\]$/.test(x) && !x.split('/').some((s) => s === '..' || s === '.'))) refuse(`${tool}.pinned: places are exact absolute paths, with no pattern and no .. (at most 20)`);
      r.places = [...record.places]; record.definition = { places: r.places };
    }
    if (record.definition === undefined || record.definition === '') refuse(`${tool}.pinned: the definition as proven is needed`);
    const offered = Array.isArray(record.definition?.tools) ? record.definition.tools.map((t) => t.name) : null;
    if (offered) for (const o of r.ops) if (!offered.includes(o)) refuse(`${tool}.pinned: the definition offers no operation named ${o}`);
    r.pin = pinOf(record.definition);
    if (record.file !== undefined) r.file = word(record.file, `${tool}.pinned: file`);   // a script: which file in the folder is the one pinned
    out = { pin: r.pin, on: record.on, evidence: word(record.evidence, `${tool}.pinned: evidence`) };
  }
  r.steps[name] = out;
  return save(root, tool, r);
}

// One judgement of a fitting: all three steps, and the pin still the one proven.
function proven(r, definition, steps = STEPS) {
  if (!isObj(r) || r.format !== FORMAT || !isObj(r.steps)) return { ok: false, why: `not a ${FORMAT} record` };
  const no = (why) => ({ ok: false, why: `${r.tool}: ${why}` });
  for (const s of steps) if (!r.steps[s]) return no(`the step ${s} is missing`);
  if (!r.pin || r.pin !== r.steps.pinned.pin) return no('the pin in the record is not the one that was proven. Prove it again');
  if (definition !== undefined && pinOf(definition) !== r.pin) return no('its definition has changed since it was pinned, so it is refused until it is proven again');
  if (r.places !== undefined && pinOf({ places: r.places }) !== r.pin) return no('its places have changed since they were pinned, so it is refused until it is proven again');
  return { ok: true, pinChecked: definition !== undefined, ops: r.ops };
}
export function fitted(root, tool, definition) {
  let r; try { r = load(root, tool); } catch (e) { return { ok: false, why: e.message }; }
  return proven(r, definition);
}

export function again(root, tool) {
  const r = load(root, tool);
  return save(root, tool, { ...r, pin: null, steps: Object.fromEntries(STEPS.map((s) => [s, null])) });
}

// ---- the command line ----
if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {   // the real path: run through a link, a plain compare does nothing
  const [cmd, ...a] = process.argv.slice(2), get = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined);
  const today = get('--today') || new Date().toISOString().slice(0, 10);
  const json = (v) => (v === undefined ? undefined : v.trim().startsWith('{') ? JSON.parse(v) : JSON.parse(fs.readFileSync(v, 'utf8')));
  const text = (f) => { if (f === undefined) return undefined; const t = fs.readFileSync(f, 'utf8'); try { return JSON.parse(t); } catch { return t; } };
  try {
    const root = get('--root'), tool = get('--tool');
    if (!root || !tool) refuse('Use: node runtime/fit.mjs start|step|fitted|again --root <folder> --tool <name> ...');
    if (cmd === 'start') { start(root, tool, { use: (get('--ops') || '').split(',').filter(Boolean), own: json(get('--own')) }); console.log(`started tools/${tool}.json`); }
    else if (cmd === 'step') { const rec = { on: today, ...(json(get('--record')) || {}) }; if (get('--definition')) rec.definition = text(get('--definition')); step(root, tool, get('--name'), rec); console.log(`${get('--name')} recorded`); }
    else if (cmd === 'again') { again(root, tool); console.log('steps cleared: prove it again, in order'); }
    else if (cmd === 'fitted') { const f = fitted(root, tool, text(get('--definition'))); console.log(f.ok ? `usable${f.pinChecked ? '' : ' (the pin was not checked: no definition given)'}` : 'refused: ' + f.why); process.exit(f.ok ? 0 : 1); }
    else refuse('Use: node runtime/fit.mjs start|step|fitted|again --root <folder> --tool <name> ...');
  } catch (e) { console.error(e.message); process.exit(1); }
}
