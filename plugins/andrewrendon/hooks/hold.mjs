#!/usr/bin/env node
// umbrlla for Claude: the plugin's own hook (decision 8 of Fable's read, 2026-12-07). The hold travels with the plugin, not with a folder's
// .claude/: Claude Code guards that place, and reads a folder's hook only when a session starts there, so a sandboxed set-up could not
// write it and a scheduled task started in another folder never loaded it.
//
//   node hold.mjs [--after]     Claude Code runs it before each tool call (and with --after, after one), the call as JSON on stdin.
//
// It is silent everywhere except in a business's work. A call is the business's work when the session's folder is inside an installation
// (a folder holding keys.json and .umbrlla/runtime/gate.mjs), or when the session has read that installation's AGENTS.md (or CLAUDE.md)
// or written inside it: from then on, in that session, every call goes to that installation's own gate, which judges going out by its
// keys.json (rule 3). Rule 4's two things are held by path in any session: a call that names a path inside an installation goes to its
// gate too, which refuses a write to keys.json, receipts/ or a base file. Anywhere else it prints nothing and limits nothing (12.2).
// Which sessions are which business's work is kept by this hook alone, in <tmp>/umbrlla-sessions/; a call that names that place is refused.
// Where a folder still carries its own hook (claude-install on) and the session sits in that folder, that hook answers and this one stands
// down, so no call is judged twice. Every failure before a call is exit 2: Claude Code lets a call through on any other exit.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const AFTER = process.argv.includes('--after');
const MARKS = path.join(os.tmpdir(), 'umbrlla-sessions');
const WRITE = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
const refuse = (why) => { if (AFTER) process.exit(0); process.stderr.write(`umbrlla: ${why}\n`); process.exit(2); };
const lst = (p) => { try { return fs.lstatSync(p); } catch { return null; } };

let input; try { input = JSON.parse(fs.readFileSync(0, 'utf8')); } catch { refuse('the call could not be read, so it is not let through'); }
const ti = input && typeof input.tool_input === 'object' && input.tool_input ? input.tool_input : {};
const cwd = typeof input?.cwd === 'string' && input.cwd ? input.cwd : process.cwd();

// Where a path really is (links followed as far as the disk has them), and the installation it is in, if any.
const real = (p) => {
  const abs = path.resolve(cwd, p === '~' || p.startsWith('~/') ? path.join(os.homedir(), p.slice(1)) : p);
  let head = abs; const tail = [];
  for (;;) { if (lst(head)) break; tail.unshift(path.basename(head)); const up = path.dirname(head); if (up === head) break; head = up; }
  try { return path.join(fs.realpathSync(head), ...tail); } catch { return abs; }
};
const isInst = (d) => lst(path.join(d, 'keys.json'))?.isFile() && lst(path.join(d, '.umbrlla', 'runtime', 'gate.mjs'))?.isFile();
const instOf = (p) => { for (let d = p; ; d = path.dirname(d)) { if (isInst(d)) return d; if (path.dirname(d) === d) return null; } };

// The paths a call names: a tool's own path fields, and a shell command's words (a path glued to a flag too), as the gate reads them.
const words = (c) => { const w = String(c).replace(/["'\\]/g, '').split(/[\s;&|<>(){}=,]+/).filter(Boolean); return w.concat(w.map((x) => /^-[A-Za-z](.+)$/.exec(x)?.[1]).filter(Boolean)); };
const named = [ti.file_path, ti.notebook_path, ti.path].filter((x) => typeof x === 'string' && x)
  .concat(input?.tool_name === 'Bash' ? words(ti.command ?? '').filter((w) => w.includes('/') || w === '.' || w === '..' || w === '~') : []);
if (JSON.stringify(ti).includes('umbrlla-sessions')) refuse('the record of which sessions are a business\'s work is kept by umbrlla\'s hook alone');

const here = (() => { try { return instOf(fs.realpathSync(cwd)); } catch { return null; } })();
const touched = new Map();   // installation -> does this call make the session that business's work
for (const p of named) { const r = real(p), i = instOf(r); if (!i) continue;
  const reads = ['AGENTS.md', 'CLAUDE.md'].includes(path.relative(i, r)) && ['Read', 'Bash'].includes(input?.tool_name);
  const writes = WRITE.includes(input?.tool_name) || input?.tool_name === 'Bash';   // the shell's words cannot say read from write: naming the folder counts
  touched.set(i, (touched.get(i) ?? false) || reads || writes); }

// The session's marks: which installations' work it has become. Kept per session id, one root per line.
const sid = String(input?.session_id ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 100);
const markFile = sid ? path.join(MARKS, sid) : null;
let marked = []; try { marked = markFile ? fs.readFileSync(markFile, 'utf8').split('\n').filter((r) => r && isInst(r)) : []; } catch {}
const add = [here, ...[...touched].filter(([, m]) => m).map(([i]) => i)].filter((i) => i && !marked.includes(i));
if (add.length) {
  if (!markFile) refuse('the session has no id, so umbrlla cannot keep this business\'s work held');
  try { fs.mkdirSync(MARKS, { recursive: true, mode: 0o700 }); fs.appendFileSync(markFile, add.map((i) => i + '\n').join('')); }
  catch (e) { refuse(`the business's work could not be marked for this session (${e.code ?? e.message}), so the call is not let through`); }
  marked = marked.concat(add);
}

// Each installation this call answers to, unless its own folder hook answers it here.
const ownHook = (i) => { try { return fs.realpathSync(cwd) === i && /gate\.mjs/.test(fs.readFileSync(path.join(i, '.claude', 'settings.json'), 'utf8')); } catch { return false; } };
const judges = [...new Set([...marked, ...touched.keys()])].filter((i) => !ownHook(i));
let ask = null;
for (const i of judges) {
  const r = spawnSync(process.execPath, [path.join(i, '.umbrlla', 'runtime', 'gate.mjs'), '--root', i, '--host', 'claude-code', ...(AFTER ? ['--after'] : [])],
    { input: JSON.stringify(input), encoding: 'utf8', timeout: 30000 });
  if (AFTER) continue;
  if (r.status === 2) { process.stderr.write(r.stderr || 'umbrlla: held\n'); process.exit(2); }
  if (r.status !== 0) refuse(`the gate of ${path.basename(i)} could not decide (${r.error?.code ?? 'exit ' + r.status}), so the call is not let through`);
  if (!ask && r.stdout.trim()) ask = r.stdout.trim();
}
if (ask) process.stdout.write(ask + '\n');
process.exit(0);
