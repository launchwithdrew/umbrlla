#!/usr/bin/env node
// umbrlla for Claude: a board from andrewrendon.com (andrewrendon.board/2) made into this business's folder, in four steps, each by
// the release's own program: the compile (the board, and the brain if one is named, into AGENTS.md, CLAUDE.md, keys.json and the rest),
// the release laid (.umbrlla/), the folder put to work for the plugin (its name map; the plugin carries the hook and the skills, decision 8,
// so nothing is written under .claude/), and doctor. Nothing is sent
// anywhere and nothing is asked of Andrew's server. Run it from the plugin as released (its folder/ beside its skills/).
//
//   node set-up.mjs --board <board file> --into <folder> --model <the model running this> [--brain <folder of the business's documents>] [--today YYYY-MM-DD]
//
// A board with a proposed fix and nothing picked is the normal case: it is set up, and brain/what-matters-first.md says nothing is
// picked yet. Every figure stays the owner's own. Exit 0 set up; 2 refused with the reason (nothing more is done after a refusal).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), PLUGIN = path.resolve(HERE, '..', '..');
const a = process.argv.slice(2), get = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined);
const refuse = (m) => { console.error(m); process.exit(2); };
const boardFile = get('--board'), into = get('--into');
if (!boardFile || !into || !get('--model')) refuse('Use: node set-up.mjs --board <board file> --into <folder> --model <the model running this> [--brain <folder>] [--today YYYY-MM-DD]');
const RUNTIME = path.join(PLUGIN, 'folder', '.umbrlla', 'runtime');
if (!fs.existsSync(path.join(RUNTIME, 'compile.mjs')) || !fs.existsSync(path.join(PLUGIN, '.claude-plugin', 'plugin.json'))) refuse('This runs from the plugin as released (umbrlla 3), with its folder/ beside its skills/. It is not there here.');
let board; try { board = JSON.parse(fs.readFileSync(boardFile, 'utf8')); } catch { refuse(`${boardFile} cannot be read as a board file.`); }
if (board?.format !== 'andrewrendon.board/2') refuse(`${boardFile} is not a board from andrewrendon.com (andrewrendon.board/2)${board?.carry ? ': a board from before December goes into a company brain with carry-in.mjs' : ''}.`);
const root = path.resolve(into);
if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) refuse(`${root} is not a folder.`);
const brain = get('--brain') ? path.resolve(get('--brain')) : fs.mkdtempSync(path.join(os.tmpdir(), 'umbrlla-no-brain-'));

// The connector's name as Claude Code gives it in this plugin: mcp__plugin_<plugin>_<server>__ (the gate answers only those).
const pj = JSON.parse(fs.readFileSync(path.join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8'));
const servers = Object.keys(JSON.parse(fs.readFileSync(path.join(PLUGIN, '.mcp.json'), 'utf8')).mcpServers ?? {});
const prefixes = servers.map((s) => `mcp__plugin_${pj.name}_${s}__`);

const today = get('--today') ?? new Date().toLocaleDateString('en-CA');
const steps = [
  ['the board compiled into the folder', [path.join(RUNTIME, 'compile.mjs'), '--board', path.resolve(boardFile), '--brain', brain, '--out', root, '--write']],
  [`umbrlla ${pj.version} laid in .umbrlla/`, [path.join(RUNTIME, 'release.mjs'), 'arrive', '--bundle', PLUGIN, '--root', root]],
  ['put to work for the plugin (nothing written under .claude/)', () => [path.join(root, '.umbrlla', 'runtime', 'claude-install.mjs'), 'plugin', '--folder', root, ...prefixes.flatMap((p) => ['--prefix', p])]],
  ['doctor', () => [path.join(root, '.umbrlla', 'runtime', 'doctor.mjs'), '--root', '.', '--host', 'claude-code', '--model', get('--model'), '--today', today]],
];
for (const [what, args] of steps) {
  const r = spawnSync(process.execPath, typeof args === 'function' ? args() : args, { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) refuse(`Stopped at "${what}":\n${(r.stdout + r.stderr).trim()}`);
  console.log(`done: ${what}` + (what === 'doctor' ? `\n${r.stdout.trim()}` : ''));
}
const first = fs.readFileSync(path.join(root, 'brain', 'what-matters-first.md'), 'utf8').split('\n').slice(1).join('\n').trim();
console.log(`\nWhat matters first, as the folder has it now:\n${first}`);
