// umbrlla U1.3 (amendment 12): install a business folder on the Muse app. Changes nothing inside the folder: a marked block in <home>/AGENTS.md
// and one link per skill in <home>/workspace/custom-skills/. umbrlla adds no cron job of its own: Muse schedules the work its own way.
// On the Muse app no hook of ours runs before a tool call, so the hold on going out is held by words and Muse's own approvals (its card). Node built-ins only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { checkFolder } from './layout.mjs';

const A = process.argv.slice(2), flag = (n) => { const i = A.indexOf('--' + n); return i < 0 ? null : A[i + 1] || null; };
const out = (s) => console.log(s), die = (s, c = 1) => { console.error('refused: ' + s); process.exit(c); };
const lst = (p) => { try { return fs.lstatSync(p); } catch (e) { return null; } };
const [cmd, sub] = A;
if (!['on', 'off', 'status', 'connection'].includes(cmd)) die('usage: muse-install.mjs on|off|status --home <dir> --folder <dir>, or connection off|on --home <dir>', 2);
if (!flag('home')) die('--home is required. It is never defaulted: a default would be a silent guess at the real home.', 2);
const home = path.resolve(flag('home'));
if (!lst(home) || !fs.statSync(home).isDirectory()) die('--home ' + home + ' is not a folder');
const U = path.join(home, '.umbrlla'), SK = path.join(home, 'workspace', 'custom-skills');
const CON = path.join(home, 'workspace', 'custom-connectors', 'custom.kit'), HELD = path.join(U, 'held', 'custom.kit');
const rmEmpty = (d) => { try { fs.rmdirSync(d); } catch (e) { /* not empty or not there: leave it */ } };

if (cmd === 'connection') {
  if (!['on', 'off'].includes(sub)) die('usage: connection off|on --home <dir>', 2);
  if (sub === 'off') {
    if (lst(HELD)) die('a connection is already held aside at ' + HELD);
    if (!lst(CON)) die('there is no connection at ' + CON + ' to take off');
    fs.mkdirSync(path.dirname(HELD), { recursive: true }); fs.renameSync(CON, HELD); out('connection taken off: held at ' + HELD);
  } else {
    if (!lst(HELD)) die('no connection is held aside');
    if (lst(CON)) die('a connection is already in place at ' + CON);
    fs.renameSync(HELD, CON); rmEmpty(path.dirname(HELD)); rmEmpty(U); out('connection put back at ' + CON);
  }
  process.exit(0);
}

const folder = path.resolve(flag('folder') || die('--folder is required', 2));
const chk = lst(folder) ? checkFolder(folder) : { ok: false, problems: ['it does not exist'] };
if (!chk.ok) die('the business folder ' + folder + ' does not pass the layout check: ' + chk.problems.slice(0, 3).join('; '));
const id = crypto.createHash('sha256').update(folder).digest('hex').slice(0, 8), ST = path.join(U, id + '.json');
const AG = path.join(home, 'AGENTS.md'), BEGIN = '<!-- umbrlla:begin ' + folder + ' -->', END = '<!-- umbrlla:end ' + folder + ' -->';
const dirs = (d, ok) => (lst(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && ok(e.name)).map((e) => e.name).sort() : []);
const read = (p) => fs.readFileSync(p, 'utf8');
const skills = dirs(path.join(folder, '.agents', 'skills'), (n) => lst(path.join(folder, '.agents', 'skills', n, 'SKILL.md')));
const target = (n) => path.join(folder, '.agents', 'skills', n), safe = (n) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(n) && !n.includes('..');
const text = lst(AG) ? read(AG) : '', hasBlock = text.includes(BEGIN + '\n');

if (cmd === 'on') {
  const st = lst(ST) ? JSON.parse(read(ST)) : { made: [], agentsNew: false, agentsNl: false }, made = [];
  const mk = (d) => { if (!lst(d)) { mk(path.dirname(d)); fs.mkdirSync(d); made.push(d); } };
  let refused = 0;
  if (hasBlock) out('AGENTS.md block: already there');
  else {
    const nl = !!text && !text.endsWith('\n'); if (!lst(AG)) st.agentsNew = true; st.agentsNl = nl;
    const block = BEGIN + '\numbrlla business folder: ' + folder + '\nBefore any work for this business, read ' + folder + '/AGENTS.md first: on this host a folder\'s own AGENTS.md is not read at the start of a session. Work you take on that repeats goes on a line of ' + folder + '/standing-work.md. Anything that goes out stays a draft until the owner has said yes to that kind once (node ' + folder + '/.umbrlla/door.mjs see, run from the folder).\n' + END + '\n';
    try { fs.writeFileSync(AG, text + (nl ? '\n' : '') + block); out('AGENTS.md block: added'); }
    catch (e) {   // seen on Muse 2026-12-05: the shell may not write <home>/AGENTS.md (EPERM), the agent's own file tool may
      if (!['EPERM', 'EACCES', 'EROFS'].includes(e.code)) throw e;
      st.agentsNew = false; out('AGENTS.md block: NOT added, this shell may not write ' + AG + ' (' + e.code + '). Add these lines to the end of it with your own file tool, as they are:\n' + block);
    }
  }
  for (const n of skills) {
    const l = path.join(SK, n), s = lst(l);
    if (!safe(n)) { out('skill ' + n + ': refused, the name would not stay inside custom-skills'); refused++; }
    else if (!s) { mk(SK); fs.symlinkSync(target(n), l); out('skill ' + n + ': linked'); }
    else if (s.isSymbolicLink() && fs.readlinkSync(l) === target(n)) out('skill ' + n + ': already linked');
    else { out('skill ' + n + ': refused, ' + (s.isSymbolicLink() ? 'a link to somewhere else' : 'a real folder') + ' is already there; left alone'); refused++; }
  }
  mk(U); st.made = [...new Set([...st.made, ...made])]; fs.writeFileSync(ST, JSON.stringify(st));
  process.exit(refused ? 1 : 0);
}
if (cmd === 'off') {
  const st = lst(ST) ? JSON.parse(read(ST)) : { made: [] }, i = text.indexOf(BEGIN + '\n'), j = text.indexOf(END + '\n', i);
  if (hasBlock && j >= 0) {
    const t = text.slice(0, i - (st.agentsNl && text[i - 1] === '\n' ? 1 : 0)) + text.slice(j + END.length + 1);
    if (!t && st.agentsNew) fs.unlinkSync(AG); else fs.writeFileSync(AG, t);
    out('AGENTS.md block: removed');
  } else out('AGENTS.md block: none for this folder; nothing removed');
  for (const n of new Set([...skills, ...(lst(SK) ? fs.readdirSync(SK) : [])])) {
    const l = path.join(SK, n), s = lst(l);
    if (s && s.isSymbolicLink() && (fs.readlinkSync(l).startsWith(folder + '/.agents/skills/'))) { fs.unlinkSync(l); out('skill ' + n + ': unlinked'); }
    else if (s && skills.includes(n)) out('skill ' + n + ': kept, ' + (s.isSymbolicLink() ? 'a link to somewhere else' : 'a real folder') + ' that is not ours');
  }
  if (lst(ST)) fs.unlinkSync(ST);
  for (const d of [...(st.made || [])].reverse()) rmEmpty(d);
  out('the business folder was not touched; work Muse scheduled for it is Muse\'s own, listed in its cron.list');
}
if (cmd === 'status') {
  out('AGENTS.md block: ' + (hasBlock ? 'present' : 'not present'));
  for (const n of skills) { const s = lst(path.join(SK, n)); out('skill ' + n + ': ' + (!s ? 'not linked' : s.isSymbolicLink() && fs.readlinkSync(path.join(SK, n)) === target(n) ? 'linked' : 'something else is there')); }
  out('connection: ' + (lst(CON) ? 'in place' : lst(HELD) ? 'held aside' : 'none'));
}
