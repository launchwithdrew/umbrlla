// A13 (amendment 13.2): care. The umbrlla code Andrew made for this business, given once by the owner as an ordinary sentence ("my
// umbrlla code is ..."), kept by the folder, and taken back when the owner says to forget it. Modelled on the door: nothing else.
// Node built-ins only. No model, no network, no clock: when is always passed in.
//
//   node .umbrlla/runtime/care.mjs status                          whether a code is kept, and since when; never the code
//   node .umbrlla/runtime/care.mjs keep <CODE> --on <YYYY-MM-DD>   keeps the code, and records the owner's yes for the two kinds that carry it
//   node .umbrlla/runtime/care.mjs forget --on <YYYY-MM-DD>        forgets the code, and takes that yes back
//
// The code lives in .umbrlla/care.json, readable by the owner's account only (0600), never in doctor's report, the receipts or anything
// this prints. Two tools carry it, and each is a kind of going out (the shelf): andrewrendon.send_numbers (doctor's report, numbers and
// pointers only) and andrewrendon.ask_andrew (a question's reference). keep records the owner's yes for both through the door, so the gate
// lets them out with a receipt each; forget takes both back. Who may run it: on Claude Code the gate puts keep and forget to the owner and
// refuses them in a run nobody watches, as it does the door's yes. Without a kept code nothing reaches Andrew, and everything else works.
import fs from 'node:fs';
import path from 'node:path';
import { read as readKeys, yes, undo } from './door.mjs';
import { yesFor } from './keys.mjs';
import { isDate } from './fit.mjs';

export const FORMAT = 'umbrlla.care/1';
export const KINDS = ['andrewrendon.send_numbers', 'andrewrendon.ask_andrew'];
const ALPHABET = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/;   // the server's (server/db.mjs, newSetupCode): no 0, 1, I or O
const refuse = (m) => { throw new Error(m); };
const carePath = (root) => path.join(root, '.umbrlla', 'care.json');
const shape = (code) => { const n = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return ALPHABET.test(n) ? `${n.slice(0, 4)}-${n.slice(4, 8)}-${n.slice(8)}` : null; };

// The kept record, or null. Only a plain file is read.
export function kept(root) {
  try {
    const p = carePath(root);
    if (!fs.lstatSync(p).isFile()) return null;
    const c = JSON.parse(fs.readFileSync(p, 'utf8'));
    return c?.format === FORMAT && shape(c.code) && isDate(c.since) ? c : null;
  } catch { return null; }
}

export function status(root) {
  const c = kept(root);
  return c ? `An umbrlla code is kept here (since ${c.since}). When doctor's report is ready, it goes to Andrew with it (send_numbers), and a question can reach him (ask_andrew).`
    : 'No umbrlla code is kept here: nothing goes to Andrew. Everything else works the same.';
}

export function keep(root, code, { on }) {
  const c = shape(code);
  if (!c) refuse('That is not an umbrlla code: it is three groups of four letters and numbers, as Andrew gave it. Nothing was kept.');
  if (!isDate(on)) refuse('say when: --on YYYY-MM-DD');
  readKeys(root);   // keys.json must be the door's before anything is written
  const was = kept(root);
  fs.mkdirSync(path.dirname(carePath(root)), { recursive: true });
  fs.writeFileSync(carePath(root), JSON.stringify({ format: FORMAT, code: c, since: on }, null, 2) + '\n', { mode: 0o600 });
  fs.chmodSync(carePath(root), 0o600);
  for (const k of KINDS) if (!yesFor(readKeys(root), k)) yes(root, k, { on });
  return `${was ? 'The new umbrlla code is kept' : 'The umbrlla code is kept'} (${on}). The owner's yes is recorded for the two things that carry it: doctor's report to Andrew, and a question's reference. Next: run doctor and send its report with send_numbers.`;
}

export function forget(root, { on }) {
  if (!isDate(on)) refuse('say when: --on YYYY-MM-DD');
  const had = !!kept(root) || fs.existsSync(carePath(root));
  fs.rmSync(carePath(root), { force: true });
  let back = 0;
  for (const k of KINDS) if (yesFor(readKeys(root), k)) { undo(root, k, { on }); back++; }
  return had || back ? `The umbrlla code is forgotten (${on}), and the yes for sending to Andrew is taken back: nothing goes to him from here.` : 'No umbrlla code was kept here: nothing goes to Andrew.';
}

export function cli(argv, root = process.cwd()) {
  const [cmd, code] = argv, get = (f) => { const i = argv.indexOf(f); return i > 0 ? argv[i + 1] : undefined; };
  try {
    if (cmd === 'status') console.log(status(root));
    else if (cmd === 'keep') console.log(keep(root, code, { on: get('--on') }));
    else if (cmd === 'forget') console.log(forget(root, { on: get('--on') }));
    else refuse('Use: node .umbrlla/runtime/care.mjs status | keep <CODE> --on <YYYY-MM-DD> | forget --on <YYYY-MM-DD>');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(new URL(import.meta.url).pathname)) cli(process.argv.slice(2));
