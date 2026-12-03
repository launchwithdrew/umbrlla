#!/usr/bin/env node
// Which jobs rest on a change (M2.2). Claude runs this in the business's own account when the owner says a rule changed, a tool
// changed or the model changed. It reads the business's own records, prints, writes nothing and makes no request of any kind.
//
//   node rests-on.mjs --jobs <the "<business> - Jobs" folder, saved as files> (--rule E<n> --decisions <decisions.md> | --tool "<tool>" | --model <the model's name now>)
//                     [--decisions <decisions.md> --people <people.md>] [--words]
//
// One reference and nothing else: the entry of the ruling in the decisions document, a tool's name, or the model's name. A description of
// the change is refused, because the records already say it. Prints JSON, or with --words the same in plain words:
//   { change, rests: [{ job, name, why, after, pick, key?, takeBack? }], leftAlone: [{ job, name, why }], notRead: [{ job, why }] }
// notRead is every job folder with no facts.json (the boards folder is not a job): it is listed with why, never skipped in silence, so "never missed"
// is said only of the jobs it could read. A ruling whose Version cell names two documents (replaces <doc> ...; <doc> at document version ...) finds the
// jobs resting on either (change.documents; change.document is the first).
// What each kind reads, and nothing else:
//   rule    the ruling's Version cell in decisions.md names the brain document it changes (replaces <doc>, new in <doc>, settles ...; <doc>); a
//           job rests on it when its facts.json says `rests.documents` holds that document (build-the-job writes it). A job whose facts
//           say nothing of what it rests on is found, with that reason: never missed.
//   tool    a job rests on a tool when its settings.md has a row for that connector that is not Blocked. A job with no settings.md is found.
//   model   a job rests on the model when its proof.md says "Proved on model: <name>" with another name (the last such line counts). A
//           proof that names no model is found, with that reason. Beside the proof-again, the plain run is repeated.
// `after` is the board's word for the proof-again (policy, tool or model). With --decisions and --people, `key` is the job's key now
// (the board's own reading) and `takeBack` is true when it is above drafts: a found job is drafts until it is proven again.
// Exit 0 with the answer; 1 with a refusal in words and no answer; 3 when it was not run right.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { entriesOf, keysOf } from '../show-the-board/process.mjs';

const argv = process.argv.slice(2);
const fail = (msg, code = 1) => { console.log(msg); process.exit(code); };
const FLAGS = { jobs: true, decisions: true, people: true, rule: true, tool: true, model: true, words: false };
const o = {};
for (let i = 0; i < argv.length; i++) {
  const k = (argv[i].match(/^--(.+)$/) || [])[1];
  if (k === undefined || !(k in FLAGS)) fail(`Refused: ${argv[i]} is not something this takes. It takes one reference to the change (a ruling's entry, a tool's name or the model's name) and the records; the records already say the rest, so nothing is retold.`);
  if (!FLAGS[k]) { o[k] = true; continue; }
  const v = argv[i + 1];
  if (v === undefined || v.startsWith('--') || !v.trim()) fail(`Refused: --${k} needs a value.`);
  if (k in o) fail(`Refused: --${k} was given twice.`);
  o[k] = v.trim(); i++;
}
const refs = ['rule', 'tool', 'model'].filter((k) => o[k] !== undefined);
if (refs.length !== 1) fail(`Refused: give exactly one reference to the change: --rule <the ruling's entry>, --tool <a tool's name> or --model <the model's name>.${refs.length ? ` Got ${refs.map((r) => `--${r}`).join(' and ')}.` : ''}`);
if (!o.jobs || !existsSync(o.jobs) || !statSync(o.jobs).isDirectory()) fail('Refused: --jobs must be the jobs folder, saved as files.');
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
const jsonOf = (f) => { try { return JSON.parse(read(f)); } catch { return null; } };
const doc = (n) => String(n).trim().replace(/\.md$/i, '').toLowerCase();

const folders = readdirSync(o.jobs).filter((n) => !n.startsWith('.') && n !== 'boards' && statSync(join(o.jobs, n)).isDirectory()).sort();   // boards/ is the counted board, not a job
const jobs = folders.filter((n) => existsSync(join(o.jobs, n, 'facts.json')));
const notRead = folders.filter((n) => !jobs.includes(n)).map((n) => ({ job: n, why: 'it has no facts.json, so what it rests on cannot be read: look at it yourself, it is neither found nor left alone here' }));
const people = o.people ? read(o.people) : null, decisionsText = o.decisions ? read(o.decisions) : null;
if (o.decisions && decisionsText === null) fail(`Refused: ${o.decisions} is not there.`);
if (o.people && people === null) fail(`Refused: ${o.people} is not there.`);

// ---- the change, from the records ----
const change = { kind: refs[0], ref: o[refs[0]] };
if (change.kind === 'rule') {
  if (!/^E\d+$/.test(change.ref)) fail(`Refused: ${change.ref} is not an entry of the decisions document (E, then a number).`);
  if (decisionsText === null) fail('Refused: --rule needs --decisions, the brain\'s decisions document, saved as a file.');
  const e = entriesOf(decisionsText).find((x) => x.entry === change.ref);
  if (!e) fail(`Refused: ${change.ref} is not in the decisions document.`);
  if (!/^ruling\b/.test(e.kind)) fail(`Refused: ${change.ref} is a ${e.kind || 'row'}, not a ruling: only a ruling changes a rule.`);
  const v = e.version || '', named = [...v.matchAll(/(?:^|; )replaces (\S+) "/g), ...v.matchAll(/(?:^|; )new in (\S+) at document version/g), ...v.matchAll(/; (\S+) at document version/g)].map((x) => x[1]), m = named.length ? named : null;
  if (!m) fail(`Refused: ${change.ref} does not name the document it changes, so the jobs that rest on it cannot be found from the records.`);
  change.documents = [...new Set(named.map(doc))]; change.document = change.documents[0]; change.when = e.when;
}

// ---- each job, read from its own folder ----
const toolsOf = (text) => {
  const out = [];
  for (const l of text.split('\n')) {
    const c = l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((x) => x.trim());
    if (c.length < 2 || !c[0].includes(':') || /^-+$/.test(c[0])) continue;
    out.push({ tool: c[0].slice(0, c[0].indexOf(':')).trim().toLowerCase(), on: !/^blocked/i.test(c[1]) });
  }
  return out;
};
const modelOf = (text) => { const m = [...text.matchAll(/^Proved on model:[ \t]*(.+?)[ \t]*$/gim)]; return m.length ? m.at(-1)[1] : null; };
const rests = [], leftAlone = [];
for (const slug of jobs) {
  const dir = join(o.jobs, slug), facts = jsonOf(join(dir, 'facts.json')) || {};
  const j = { job: slug, name: typeof facts.job === 'string' ? facts.job : slug };
  let hit = null, why = '';
  if (change.kind === 'rule') {
    const docs = facts.rests && Array.isArray(facts.rests.documents) ? facts.rests.documents.map(doc) : null;
    if (!docs) { hit = true; why = `its facts do not say which documents it rests on, so it is treated as resting on ${change.documents.join(' and ')}`; }
    else if (docs.some((d) => change.documents.includes(d))) { hit = true; why = `its facts say it rests on ${docs.filter((d) => change.documents.includes(d)).join(' and ')}`; }
    else why = `its facts name ${docs.join(', ')}, not ${change.documents.join(' or ')}`;
  } else if (change.kind === 'tool') {
    const s = read(join(dir, 'settings.md')), want = change.ref.slice(0, change.ref.includes(':') ? change.ref.indexOf(':') : undefined).trim().toLowerCase();
    if (s === null) { hit = true; why = 'it has no settings record, so it is treated as using the tool'; }
    else {
      const rows = toolsOf(s).filter((r) => r.tool === want);
      if (rows.some((r) => r.on)) { hit = true; why = `its settings record uses ${change.ref}`; }
      else if (rows.length) why = `its settings record has ${change.ref} Blocked: the job never uses it`;
      else why = `its settings record does not use ${change.ref}`;
    }
  } else {
    const p = read(join(dir, 'proof.md')), was = p === null ? null : modelOf(p);
    if (was === null) { hit = true; why = 'its proof does not name the model it was proved on, so it is treated as resting on the model'; }
    else if (was !== change.ref) { hit = true; why = `it was proved on ${was}, not ${change.ref}`; }
    else why = `it was already proved on ${change.ref}`;
  }
  j.why = why;
  if (!hit) { leftAlone.push(j); continue; }
  j.after = change.kind === 'rule' ? 'policy' : change.kind;
  if (typeof facts.pick === 'string') j.pick = facts.pick;
  if (decisionsText !== null && people !== null) {
    try { j.key = keysOf(decisionsText, people, { slug, jobdir: dir }).key; j.takeBack = j.key !== 'drafts'; } catch { /* the key stays unsaid */ }
  }
  rests.push(j);
}
const answer = { change, rests, leftAlone, notRead };
if (!o.words) { console.log(JSON.stringify(answer, null, 1)); process.exit(0); }

// ---- the same, in plain words ----
const head = change.kind === 'rule' ? `A rule changed (${change.ref}, in ${change.documents.join(' and ')}).` : change.kind === 'tool' ? `A tool changed: ${change.ref}.` : `The model changed: ${change.ref}.`;
const out = [head, ''];
if (!rests.length) out.push('No job rests on it. Nothing to prove again.');
else {
  out.push('These jobs rest on it. Each is proven again on held-back answered work, and is drafts until it is:');
  for (const r of rests) out.push(`- ${r.job} (${r.name}): ${r.why}. The proof-again goes on the board after: ${r.after}.${r.pick ? ` Its pick on the board: ${r.pick}.` : ' It has no pick on the board: keep the proof-again in its proof.md.'}${r.takeBack ? ` Its key is ${r.key}: take it back to drafts now.` : r.key ? ` Its key is ${r.key}.` : ''}`);
}
if (leftAlone.length) { out.push('', 'These do not rest on it and are left as they are:'); for (const r of leftAlone) out.push(`- ${r.job} (${r.name}): ${r.why}.`); }
if (change.kind === 'model' && rests.length) out.push('', 'The plain run is repeated too: run the same held-back cases again as plain Claude, with none of the owner\'s rules from the record, and show the owner both. A rule that plain Claude now follows by itself is taken out, on the owner\'s yes.');
if (notRead.length) { out.push('', 'These job folders could not be read, so they are neither found nor left alone, and the answer above says nothing of them:'); for (const r of notRead) out.push(`- ${r.job}: ${r.why}.`); }
console.log(out.join('\n'));
