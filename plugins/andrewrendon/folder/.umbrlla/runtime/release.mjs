// umbrlla U6.1: the base release (spec Part 3, "One package"): how a fix travels (amendment 12). Node built-ins only. No model, no network.
//   build({ version, out })                          one source, two bundles: out/claude (the plugin as Claude takes it) and out/muse
//   arrive({ bundle, root, repair? })                lays the release into a business folder (repair: doctor's, lays changed base files again)
//   back({ root })                                   puts back exactly what the last arrival replaced: the version before
//   node runtime/release.mjs build --version <3.x.y[-tag]> --out <dir>
//   node <bundle>/folder/.umbrlla/runtime/release.mjs arrive --bundle <bundle> --root <folder> [--repair]
//   node .umbrlla/runtime/release.mjs back --root <folder>
// Sources: plugin/ (the connector's address, its skills, its words) and runtime/ (the programs, the shelf, the templates), and the
// board format from server/. Both bundles hold the same shared files by digest. Each also holds its host's own files, listed in its
// manifest: Claude's plugin.json, INSTALL.md and its hook (hooks/, decision 8); Muse's MUSE.md. `folder/` is what a business folder gets: the programs under
// .umbrlla/ with their source layout kept (so every import resolves unchanged), .umbrlla/door.mjs as the one entry the gate knows, and
// the base skills under .agents/skills/. The connector is carried as published, byte for byte. Nothing is published here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCK_FILE, checkFolder, digest, listFiles } from './layout.mjs';

export const MANIFEST = 'umbrlla-release.json', FORMAT = 'umbrlla.release/1', PREVIOUS = '.umbrlla/release/previous.json', KEPT = '.umbrlla/release/kept.json';
const HERE = path.dirname(fileURLToPath(import.meta.url)), KIT = path.join(HERE, '..');
const refuse = (m) => { throw new Error(m); };
const VERSION = /^3\.\d+\.\d+(-[0-9A-Za-z.]+)?$/;
const DOOR_ENTRY = "// umbrlla: the door, as the owner runs it from the business folder: node .umbrlla/door.mjs see|yes|undo ...\nimport { cli } from './runtime/door.mjs';\ncli(process.argv.slice(2));\n";
const MUSE = (v) => `# umbrlla ${v} on the Muse app\n\nIf this folder came as a tar archive, unpack it with \`tar --no-same-owner -xzf <file>\`: the Muse shell cannot take the packer's owner.\n\n1. Lay the release into the business folder: \`node <this folder>/folder/.umbrlla/runtime/release.mjs arrive --bundle <this folder> --root <business folder>\`.\n2. Put the folder to work: \`node <business folder>/.umbrlla/runtime/muse-install.mjs on --home <home> --folder <business folder>\`. umbrlla schedules nothing of its own: Muse schedules the work its own way.\n3. The practice's connector is the address in \`.mcp.json\`, held through the custom-connector client. It needs no sign-in and keeps nothing. Two of its tools reach Andrew, \`send_numbers\` and \`ask_andrew\`, and only with the umbrlla code the owner gives once (\`node <business folder>/.umbrlla/runtime/care.mjs keep <code> --on <date>\`, run from the folder); with no code kept, nothing reaches him.\n\nTo go back: \`node <business folder>/.umbrlla/runtime/release.mjs back --root <business folder>\`.\n`;
const read = (p) => { try { return fs.readFileSync(p); } catch { return null; } };
const put = (p, data) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); };

// The shared files, as { <path in the bundle>: bytes }. A skill name used twice (plugin and runtime) is refused, not merged.
export function sources() {
  const files = {}, add = (rel, data) => { if (files[rel]) refuse(`${rel} would come from two sources`); files[rel] = data; };
  for (const f of ['.mcp.json', 'README.md', 'LICENSE']) add(f, read(path.join(KIT, 'plugin', f)) ?? refuse(`plugin/${f} is missing`));
  for (const from of ['plugin/skills', 'runtime/skills']) for (const p of listFiles(path.join(KIT, from))) {
    const data = fs.readFileSync(path.join(KIT, from, p));
    add('skills/' + p, data); add('folder/.agents/skills/' + p, data);
  }
  for (const p of listFiles(HERE).filter((p) => !p.startsWith('skills/'))) add('folder/.umbrlla/runtime/' + p, fs.readFileSync(path.join(HERE, p)));
  add('folder/.umbrlla/server/board-format.mjs', fs.readFileSync(path.join(KIT, 'server', 'board-format.mjs')));
  add('folder/.umbrlla/door.mjs', Buffer.from(DOOR_ENTRY));
  return files;
}

export function build({ version, out }) {
  if (!VERSION.test(version ?? '')) refuse('a base release is a version 3 number, such as 3.0.0 or 3.0.0-candidate.1');
  const shared = sources(), shas = Object.fromEntries(Object.keys(shared).sort().map((p) => [p, digest(shared[p])]));
  const pj = JSON.parse(fs.readFileSync(path.join(KIT, 'plugin', '.claude-plugin', 'plugin.json'), 'utf8'));
  const own = { claude: { '.claude-plugin/plugin.json': Buffer.from(JSON.stringify({ ...pj, version }, null, 2) + '\n'), 'INSTALL.md': fs.readFileSync(path.join(KIT, 'plugin', 'INSTALL.md')), ...Object.fromEntries(listFiles(path.join(KIT, 'plugin', 'hooks')).map((p) => ['hooks/' + p, fs.readFileSync(path.join(KIT, 'plugin', 'hooks', p))])) }, muse: { 'MUSE.md': Buffer.from(MUSE(version)) } };
  const release = digest(JSON.stringify(shas));
  for (const host of ['claude', 'muse']) {
    const dir = path.join(out, host);
    if (fs.existsSync(dir)) refuse(`${dir} is already there: a bundle is built into an empty place`);
    for (const [p, d] of [...Object.entries(shared), ...Object.entries(own[host])]) put(path.join(dir, p), d);
    const ownShas = Object.fromEntries(Object.entries(own[host]).map(([p, d]) => [p, digest(d)]));
    put(path.join(dir, MANIFEST), JSON.stringify({ format: FORMAT, version, host, release, shared: shas, own: ownShas }, null, 2) + '\n');
  }
  return { version, release, shared: Object.keys(shas).length };
}

// A bundle as it is on disk, held to its manifest: every shared and own file present with its digest, and nothing else.
export function readBundle(dir) {
  const m = JSON.parse(read(path.join(dir, MANIFEST)) ?? refuse(`${dir} has no ${MANIFEST}`));
  if (m.format !== FORMAT || !VERSION.test(m.version) || digest(JSON.stringify(m.shared)) !== m.release) refuse(`${MANIFEST} in ${dir} is not a release manifest, or its digest does not match`);
  const want = { ...m.shared, ...m.own }, have = listFiles(dir).filter((p) => p !== MANIFEST);
  for (const p of have) if (!want[p]) refuse(`${p} is in the bundle and not in its manifest`);
  for (const [p, d] of Object.entries(want)) if (digest(read(path.join(dir, p)) ?? '') !== d) refuse(`${p} is not the file the manifest names`);
  return m;
}

const layerOf = (rel) => (rel.startsWith('.umbrlla/runtime/templates/') ? 'trade' : 'base');
// repair: `doctor`'s use. A base file changed by hand or missing is laid again from the release; the business's own files are never touched.
export function arrive({ bundle, root, repair = false }) {
  const m = readBundle(bundle);
  const chk = checkFolder(root);
  if (!chk.ok && !repair) refuse('the business folder does not pass the layout check: ' + chk.problems.slice(0, 3).join('; '));
  const lockText = fs.readFileSync(path.join(root, LOCK_FILE), 'utf8'), lock = JSON.parse(lockText), rows = lock.files;
  const want = Object.fromEntries(Object.keys(m.shared).filter((p) => p.startsWith('folder/')).map((p) => [p.slice(7), p]));
  const ours = (rel) => rows[rel] && rows[rel].layer !== 'business';
  const problems = [], change = [];
  for (const rel of Object.keys(want).sort()) {
    const cur = read(path.join(root, rel)), d = m.shared[want[rel]];
    if (cur !== null && !ours(rel)) problems.push(`${rel} is the business's own, not a release's`);
    else if (cur !== null && digest(cur) !== rows[rel].digest && !repair) problems.push(`${rel} was changed by hand since the last release laid it`);
    else if (cur === null || digest(cur) !== d || digest(cur) !== rows[rel]?.digest) change.push(rel);
  }
  for (const rel of Object.keys(rows).filter((r) => ours(r) && !want[r])) {
    const cur = read(path.join(root, rel));
    if (cur !== null && digest(cur) !== rows[rel].digest && !repair) problems.push(`${rel} was changed by hand, and this release no longer carries it`);
    else change.push(rel);
  }
  if (problems.length) refuse('nothing was laid: ' + problems.join('; '));
  if (change.length || !lock.base || lock.base.release !== m.release) {
    const prev = { format: 'umbrlla.previous/1', from: lock.base ?? null, to: { version: m.version, release: m.release }, lock: lockText, files: {} };
    for (const rel of change) { const cur = read(path.join(root, rel)); prev.files[rel] = cur === null ? null : cur.toString('base64'); }
    put(path.join(root, PREVIOUS), JSON.stringify(prev, null, 1) + '\n');
    for (const rel of change) {
      if (want[rel]) { put(path.join(root, rel), read(path.join(bundle, want[rel]))); rows[rel] = { layer: layerOf(rel), generated: false, digest: m.shared[want[rel]], release: m.release }; }
      else { fs.rmSync(path.join(root, rel), { force: true }); delete rows[rel]; }
    }
    for (const rel of Object.keys(want)) if (rows[rel] && !change.includes(rel)) rows[rel] = { ...rows[rel], release: m.release };   // a file this release carries unchanged is this release's too: the layout check knows a release's own bytes by this id
    lock.base = { version: m.version, release: m.release };
    // The release's own bytes, kept in the folder, so `doctor` can lay a changed or missing base file again with no bundle at hand.
    keep(root, lock);
    lock.files = Object.fromEntries(Object.keys(rows).sort().map((p) => [p, rows[p]]));
    put(path.join(root, LOCK_FILE), JSON.stringify(lock, null, 2) + '\n');
  }
  return { version: m.version, changed: change };
}

export function back({ root }) {
  const prev = JSON.parse(read(path.join(root, PREVIOUS)) ?? refuse('there is no earlier release kept here to put back'));
  for (const [rel, b64] of Object.entries(prev.files)) {
    if (b64 === null) { fs.rmSync(path.join(root, rel), { force: true }); prune(root, path.dirname(rel)); }
    else put(path.join(root, rel), Buffer.from(b64, 'base64'));
  }
  put(path.join(root, LOCK_FILE), prev.lock);
  keep(root, JSON.parse(prev.lock));
  fs.rmSync(path.join(root, PREVIOUS)); prune(root, path.dirname(PREVIOUS));
  return { to: prev.from, files: Object.keys(prev.files).length };
}
function keep(root, lock) {
  const kept = { format: 'umbrlla.kept/1', version: lock.base?.version ?? null, files: {} };
  for (const [rel, row] of Object.entries(lock.files).filter(([, r]) => r.layer !== 'business').sort()) { const cur = read(path.join(root, rel)); if (cur !== null && digest(cur) === row.digest) kept.files[rel] = cur.toString('base64'); }
  put(path.join(root, KEPT), JSON.stringify(kept) + '\n');
}
function prune(root, rel) {   // empty folders a removed file leaves, up to the folder itself
  for (; rel && rel !== '.'; rel = path.dirname(rel)) { try { fs.rmdirSync(path.join(root, rel)); } catch { return; } }
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {   // the real path: run through a link, a plain compare does nothing
  const a = process.argv.slice(2), get = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined);
  try {
    if (a[0] === 'build') console.log(JSON.stringify(build({ version: get('--version'), out: path.resolve(get('--out') ?? refuse('--out is needed')) })));
    else if (a[0] === 'arrive') { const r = arrive({ bundle: path.resolve(get('--bundle') ?? refuse('--bundle is needed')), root: path.resolve(get('--root') ?? refuse('--root is needed')), repair: a.includes('--repair') }); console.log(`${r.version}: ${r.changed.length} file(s) laid or taken away`); }
    else if (a[0] === 'back') { const r = back({ root: path.resolve(get('--root') ?? refuse('--root is needed')) }); console.log(`put back: ${r.files} file(s); the release in force is ${r.to ? r.to.version : 'none'} again`); }
    else refuse('use: release.mjs build --version <v> --out <dir> | arrive --bundle <dir> --root <folder> ... | back --root <folder>');
  } catch (e) { console.error('release refused: ' + e.message); process.exitCode = 2; }
}
