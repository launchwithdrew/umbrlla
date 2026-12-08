// U4.1 and U4.2 (amendment 12): the installation's one table, and the decision the gate makes from it.
//
// The host runs the work its own way (12.3 rule 1). umbrlla holds one thing: going out (rule 3), meaning reaching a customer or anyone
// outside the business, moving money, or changing a record outside the folder. Each kind of going out stays a draft until the owner has
// said yes to that kind once; the yes is for the installation, dated, names who gave it, and can be undone. A never list sits above
// every yes. And two things the business's AI does not change (rule 4): the base files, and the record of the yes with its receipts.
// On everything else the gate gives no answer at all and the host's own permissions decide (rule 2).
//
//   firstKeys(board)                         the keys.json a new installation starts with: the never list from the board, no yes
//   decide(keys, call, { asked, base })      { decision: 'none'|'ask'|'refuse', why, kind? }. Pure: no clock, no network, no file
//   kindOf(call, shelf)                      the kind of going out a call is ('mail.send'), or null when it does not go out
//   yesFor(keys, kind)                       the yes in force for a kind, or null
//   isProtected(rel, base)                   whether a path in the folder is one of rule 4's two things
//
// keys.json, umbrlla.keys/2: { format, never: [{ words, refuses: [{ tool, op }] }], out: { <kind>: [{ act: 'yes'|'undo', by, on }] } }
export const FORMAT = 'umbrlla.keys/2';
// Rule 4. The record of the yes and its receipts; the base files, which change by release (the lock's base and trade rows, the
// runtime's own place, and the host settings that hold the hook). Compared without case: the Mac's disk is not case-sensitive.
export const RECORD = ['keys.json', 'receipts'];
export const BASE = ['umbrlla.lock', '.umbrlla', '.claude/settings.json', '.claude/settings.local.json', '.claude/skills', '.muse'];   // the local settings can switch every hook off
// What the host itself does, as the gate names it. None of it goes out, except a shell command that plainly sends (below). A file on
// the same machine, in the folder or outside it, is the host's own business, governed by its own permissions as it is without umbrlla
// (Fable's read of 2026-12-07, decision 2: rule 3's record outside the folder is one in an outside system, reached through a tool).
// A connector's operations are classed by the shelf or the tool's own record, else by their name.
const READS = /^(read|get|list|search|find|query|fetch|show|view|lookup|describe|count|check|status|download|export)(_|$)|_(read|get|list|search|find|show|status)$/i;
const SHELL_OUT = [
  [/\bgit\s+push\b/, 'push'], [/\b(curl|wget|http|httpie)\b.*(\s-X\s*(POST|PUT|PATCH|DELETE)\b|\s(-d|--data[-a-z]*|-F|--form|-T|--upload-file|--json)\b)/i, 'post'],
  [/\b(scp|sftp|rsync)\b[^|;&]*\S+:/, 'copy'], [/\b(sendmail|mailx?|msmtp|osascript)\b/, 'send'],
  [/\bgh\s+(pr|issue|release|repo|gist|api)\s+(create|comment|merge|edit|close|delete|-X)\b|\bgh\s+api\b.*-X\s*(POST|PUT|PATCH|DELETE)/i, 'github'],
  [/\b(npm|pnpm|yarn)\s+publish\b|\bwrangler\s+(deploy|publish|secret)\b|\bvercel\b.*--prod/, 'publish'],
];

// A shell command that only reads (rule 2: nothing limits the host): every part starts with a command that cannot write, and nothing is
// sent to a file (the door's `see` reads the table, so it counts as a reader). Such a command may name rule 4's places: looking at keys.json or .umbrlla changes neither. Anything else that names them is held.
const READERS = /^(ls|cat|head|tail|grep|egrep|fgrep|rg|wc|stat|file|diff|cmp|cut|tr|echo|printf|pwd|cd|tree|du|basename|dirname|realpath|readlink|shasum|sha256sum|md5|jq|test|\[|true|for|in|do|done|if|then|else|elif|fi|while|find|git)$/;
// Quoted words are words, not commands. Read left to right as the shell does: a single-quoted string never runs anything; a double-quoted
// one runs nothing unless it holds $( or a backtick (then the command is not taken as a read); an escaped character is a character.
// An unclosed quote is not a read. Returns the command with each quoted string emptied, or null.
function unquote(cmd) {
  let out = '', i = 0;
  while (i < cmd.length) {
    const ch = cmd[i];
    if (ch === '\\') { out += cmd.slice(i, i + 2); i += 2; continue; }
    if (ch === "'") { const j = cmd.indexOf("'", i + 1); if (j < 0) return null; out += "''"; i = j + 1; continue; }
    if (ch === '"') {
      let j = i + 1, body = '';
      while (j < cmd.length && cmd[j] !== '"') { if (cmd[j] === '\\') { j += 2; continue; } body += cmd[j++]; }
      if (j >= cmd.length || /\$\(|`/.test(body)) return null;
      out += '""'; i = j + 1; continue;
    }
    out += ch; i++;
  }
  return out;
}
export function onlyReads(command) {
  const c = unquote(String(command));
  if (c === null) return false;
  if (/>(?!\s*(\/dev\/null|&\d))/.test(c.replace(/\d?>&\d/g, '').replace(/\d?>\s*\/dev\/null/g, ''))) return false;   // a file written by redirection
  if (/\bfind\b[^|;&]*\s-(delete|exec|execdir|ok|okdir|fprint\w*|fls)\b/.test(c) || /--output\b/.test(c)) return false;
  const parts = c.split(/;|&&|\|\||\||\n|\$\(|[<>]\(|`|\)|\bdo\b|\bthen\b|\belse\b/).map((x) => x.trim().replace(/^(\w+=\S*\s+)+/, '')).filter(Boolean);
  return parts.every((x) => { const w = x.split(/\s+/); return x === 'node .umbrlla/door.mjs see' || READERS.test(w[0]) && (w[0] !== 'git' || /^(log|show|status|diff|ls-files|rev-parse|blame)$/.test(w[1] ?? '')); });
}

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const norm = (p) => String(p).normalize('NFKC').toLowerCase().replace(/^\.\//, '').replace(/\/+$/, '');
const under = (p, d) => p === d || p.startsWith(d + '/');

// rel is relative to the business folder. base: the lock's base and trade paths (lower case), when the caller has read them.
export function isProtected(rel, base = []) {
  const p = norm(rel);
  return RECORD.some((d) => under(p, d)) || BASE.some((d) => under(p, d)) || base.some((d) => under(p, norm(d)));
}

export function firstKeys(board) {
  return { format: FORMAT, never: (Array.isArray(board?.stays) ? board.stays : []).map((words) => ({ words, refuses: [] })), out: {} };
}

export function wellFormed(k) {
  return isObj(k) && k.format === FORMAT && Array.isArray(k.never) && k.never.every((n) => isObj(n) && Array.isArray(n.refuses)) && isObj(k.out)
    && Object.values(k.out).every((h) => Array.isArray(h) && h.every((e) => isObj(e) && ['yes', 'undo'].includes(e.act) && typeof e.by === 'string' && typeof e.on === 'string'));
}

export function yesFor(keys, kind) {
  const h = Object.hasOwn(keys.out, kind) ? keys.out[kind] : [];
  const last = h[h.length - 1];
  return last && last.act === 'yes' ? last : null;
}

// shelf: { <tool>: { <op>: 'read'|'draft'|'effect' } }, the practice's shelf and every tool fitted here, as the gate read them.
export function kindOf(call, shelf = {}) {
  const { tool, op, command = '' } = call;
  if (tool === 'file' || tool === 'host' || tool === 'web') return null;
  if (tool === 'shell') { for (const [rx, k] of SHELL_OUT) if (rx.test(command)) return 'shell.' + k; return null; }
  const cls = shelf[tool]?.[op];
  if (cls) return cls === 'effect' ? `${tool}.${op}` : null;
  return READS.test(op) || /draft/i.test(op) ? null : `${tool}.${op}`;   // an operation nobody has classed goes out unless its name says it only reads or drafts
}

const refuse = (why, kind) => ({ decision: 'refuse', why, ...(kind ? { kind } : {}) });
const none = (why) => ({ decision: 'none', why });

// call: { tool, op, paths?, command?, door? }. asked: the host will really put an ask to a person (the owner is there).
export function decide(keys, call, { asked = false, base = [], shelf = {} } = {}) {
  const { tool, op } = isObj(call) ? call : {};
  if (typeof tool !== 'string' || typeof op !== 'string' || !tool || !op) return refuse('the call names no tool and operation');
  const paths = Array.isArray(call.paths) ? call.paths : [];
  if ((tool === 'file' && op === 'write') || (tool === 'shell' && !onlyReads(call.command))) {
    for (const p of paths) {
      if (typeof p !== 'string') return refuse('a path that is not text');
      if (isProtected(p, base)) return refuse(`${p} is ${RECORD.some((d) => under(norm(p), d)) ? "the record of the owner's yes and its receipts" : 'a base file, which changes only by release'}: the AI does not change it. Everything else in this folder is the business's own to change`);
    }
  }
  // The door: the owner's yes for a kind of going out, and its undo. Reading the table is anyone's.
  if (tool === 'umbrlla:door') {
    if (op === 'see') return none('reading the table of what may go out');
    return asked ? { decision: 'ask', why: op === 'yes' ? `the owner's yes for ${call.kind}: from now on it goes out without asking, with a receipt each time` : `taking back the owner's yes for ${call.kind}` }
      : refuse("the owner's yes is given with the owner there, never in a run nobody watches");
  }
  // A13: the umbrlla code, kept or forgotten, is the owner's as the yes is: keeping it gives the yes for the two kinds that carry it.
  if (tool === 'umbrlla:care') {
    if (op === 'status') return none('reading whether an umbrlla code is kept');
    return asked ? { decision: 'ask', why: op === 'keep' ? "keeping the business's umbrlla code: from now on doctor's report (numbers and pointers only) and a question's reference may go to Andrew, with a receipt each time" : "forgetting the business's umbrlla code: nothing goes to Andrew from here" }
      : refuse("the umbrlla code is kept or forgotten with the owner there, never in a run nobody watches");
  }
  const kind = kindOf(call, shelf);
  if (!kind) return none('it does not go out: the host decides');
  if (!wellFormed(keys)) return refuse('keys.json is missing or not umbrlla.keys/2, so nothing may go out and the record cannot be read', kind);   // only going out needs the record (rule 2)
  for (const n of keys.never) for (const r of n.refuses) if (r.tool === tool && (r.op === op || r.op === '*')) return refuse(`the owner's never list: "${n.words}"`, kind);
  const y = yesFor(keys, kind);
  if (y) return { decision: 'none', why: `${kind} goes out on the owner's yes (${y.by}, ${y.on}); a receipt is kept`, kind };
  const draft = `this goes out (the kind ${kind}), and the owner has not said yes to that kind yet, so it stays a draft: keep it in this folder and say so`;
  if (!asked) return refuse(`${draft}. The owner is asked the first time they are here`, kind);
  // Fable's read of 2026-12-07, decision 4: the ask is in the owner's words, and the owner is never asked for a name (the door knows it).
  return refuse(`${draft}, and ask the owner once, in plain words, whether this may go out from now on: what goes out and to whom (for example, your replies to customers from your mail), never the kind's name and never their name. If they say yes, run node .umbrlla/door.mjs yes ${kind} --on <today's date>, alone, which the host puts to them`, kind);
}
