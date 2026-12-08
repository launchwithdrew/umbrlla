// U5.2 (amendment 12): the door. The owner's yes for one kind of going out, and its undo. Nothing else.
// Node built-ins only. No model, no network, no clock: who and when are always passed in.
//
//   node .umbrlla/door.mjs see                                        the table: each kind of going out, draft or yes, who and when; the never list
//   node .umbrlla/door.mjs yes <kind> [--by <name>] --on <YYYY-MM-DD>     from now on that kind goes out, with a receipt each time
//   node .umbrlla/door.mjs undo <kind> [--by <name>] --on <YYYY-MM-DD>    that kind is a draft again
//
// Who gives it is the installation's own owner (the board's person of kind you, as board.json names them) when --by is not given: the
// owner is never asked for their name (Fable's read of 2026-12-07, decision 4). A board with no owner named records "the owner".
// A kind is <tool>.<op> as the gate names it (mail.send, calendar.create_event, shell.push). The yes is for the
// installation, not for a job (12.3 rule 3). keys.json keeps every yes and undo in order, so the record is its own history; the door
// also writes keys.json's digest to .umbrlla/door/keys.sha, so `doctor` can tell a keys.json the door did not write.
// Who may run it: on Claude Code the gate puts `yes` and `undo` to the owner and refuses them in a run nobody watches. On a host with
// no gate, the yes is held by the owner's word alone, and the host's card says so.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { wellFormed, yesFor, FORMAT } from './keys.mjs';
import { isDate } from './fit.mjs';

const KIND = /^[A-Za-z0-9_-]{1,60}\.[A-Za-z0-9_-]{1,60}$/;
const refuse = (m) => { throw new Error(m); };
const sha = (b) => 'sha256:' + createHash('sha256').update(b).digest('hex');
const keysPath = (root) => path.join(root, 'keys.json');
// Only a plain file is read: doctor reads through here, and a named pipe would hold it.
const readPlain = (p, enc) => { if (!fs.statSync(p).isFile()) throw new Error('not a plain file'); return fs.readFileSync(p, enc); };

export function read(root) {
  let k; try { k = JSON.parse(readPlain(keysPath(root), 'utf8')); } catch { refuse('keys.json cannot be read'); }
  if (!wellFormed(k)) refuse(`keys.json is not ${FORMAT}`);
  return k;
}
function write(root, k) {
  const text = JSON.stringify(k, null, 2) + '\n';
  fs.writeFileSync(keysPath(root), text);
  fs.mkdirSync(path.join(root, '.umbrlla', 'door'), { recursive: true });
  fs.writeFileSync(path.join(root, '.umbrlla', 'door', 'keys.sha'), sha(text) + '\n');
}
// Whether keys.json is the one the door last wrote (or the first one, never changed). null: the door has never written it.
export function untouched(root) {
  try { return readPlain(path.join(root, '.umbrlla', 'door', 'keys.sha'), 'utf8').trim() === sha(readPlain(keysPath(root))); } catch { return null; }
}

// The installation's own owner: the first person of kind you on the board this folder was compiled from, their label up to a comma.
export function ownerOf(root) {
  try {
    const p = path.join(root, 'board.json');
    if (!fs.statSync(p).isFile()) return 'the owner';
    const you = JSON.parse(fs.readFileSync(p, 'utf8'))?.people?.find?.((x) => x?.kind === 'you');
    const name = String(you?.label ?? '').split(',')[0].trim();
    return name && name.length <= 40 && !/^(you|me|owner|the owner|myself)$/i.test(name) ? name : 'the owner';   // the site's board labels the owner "You"
  } catch { return 'the owner'; }
}
function act(root, a, kind, { by, on }) {
  if (!KIND.test(String(kind))) refuse(`${JSON.stringify(kind)} is not a kind of going out (<tool>.<op>)`);
  if (by === undefined) by = ownerOf(root);
  if (typeof by !== 'string' || !by.trim() || by.length > 40) refuse('say who gives it: --by <name>');
  if (!isDate(on)) refuse('say when: --on YYYY-MM-DD');
  const k = read(root), y = yesFor(k, kind);
  if (a === 'yes' && y) refuse(`${kind} already goes out on ${y.by}'s yes of ${y.on}`);
  if (a === 'undo' && !y) refuse(`${kind} has no yes to take back`);
  k.out[kind] = [...(k.out[kind] ?? []), { act: a, by: by.trim(), on }];
  write(root, k);
  return a === 'yes' ? `${kind} goes out from now on, on ${by.trim()}'s yes (${on}); each time leaves a receipt` : `${kind} is a draft again (${by.trim()}, ${on})`;
}
export const yes = (root, kind, who) => act(root, 'yes', kind, who);
export const undo = (root, kind, who) => act(root, 'undo', kind, who);

export function see(root) {
  const k = read(root), kinds = Object.keys(k.out).sort();
  const lines = ['What goes out here, and on whose yes. Anything not listed stays a draft until the owner says yes to it once.'];
  for (const kind of kinds) { const y = yesFor(k, kind), last = k.out[kind].at(-1); lines.push(y ? `- ${kind}: goes out (yes by ${y.by}, ${y.on})` : `- ${kind}: draft (yes taken back by ${last.by}, ${last.on})`); }
  if (!kinds.length) lines.push('- nothing has a yes yet');
  if (k.never.length) lines.push('Never, whatever the yes:', ...k.never.map((n) => `- ${n.words}`));
  return lines.join('\n');
}

export function cli(argv, root = process.cwd()) {
  const [cmd, kind] = argv, get = (f) => { const i = argv.indexOf(f); return i > 0 ? argv[i + 1] : undefined; };
  try {
    if (cmd === 'see') console.log(see(root));
    else if (cmd === 'yes' || cmd === 'undo') console.log(act(root, cmd, kind, { by: get('--by'), on: get('--on') }));
    else refuse('Use: node .umbrlla/door.mjs see | yes <kind> --on <YYYY-MM-DD> | undo <kind> --on <YYYY-MM-DD> (--by <name> only when someone other than the owner gives it)');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
