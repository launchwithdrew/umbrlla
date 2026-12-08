// What the owner keeps when Andrew leaves (M2.4, amendment 9; reworded to amendment 12, T3 of Fable's read, 2026-12-07). Prints the owner's
// keeping page as plain words from the business's own folder. It makes no picture: the board is drawn by the one drawing (W1, W5) and this
// page only points to it.
//   node keeping.mjs <the business's folder>
// It names a place only if it is there, says a missing one in a fixed sentence, and never reads a draft, a key or a customer's name
// (it lists names of files and folders, never their contents). It prints no local path and no time, and prints the same twice.
// There is no job of Andrew's to keep: work that repeats is a line of standing-work.md, kept by the owner's own Claude.
import fs from 'node:fs';
import path from 'node:path';

const [dir] = process.argv.slice(2);
if (!dir || process.argv.length > 3) { console.error('usage: node keeping.mjs <the business\'s folder>'); process.exit(2); }
const NAME = path.basename(path.resolve(dir));
const has = (...p) => fs.existsSync(path.join(dir, ...p));
const ls = (...p) => { try { return fs.readdirSync(path.join(dir, ...p), { withFileTypes: true }); } catch { return []; } };

const board = has('board.json');
const wb = has('brain', 'whiteboard.md');
const repeats = has('standing-work.md');
const FOLDER = [['brain', 'your brain\'s pages'], ['AGENTS.md', 'the instructions Claude reads first'], ['standing-work.md', 'the note of what repeats'], ['receipts', 'one receipt for each thing that went out'], ['research', 'what Claude researched'], ['tools', 'the tools Claude made']].filter(([n]) => has(n));
const newest = ls('receipts').filter((e) => e.isFile() && /^\d{6}\.json$/.test(e.name)).map((e) => e.name).sort().pop();

const out = ['# What you keep when Andrew leaves', '',
  'Everything on this page is in your own accounts and your own folder. Andrew has no login to any of it, and nothing here stops when he leaves.', ''];
out.push('## The board file', '');
out.push(board || wb
  ? `Your current board file is ${[board && `\`${NAME}/board.json\``, wb && `the page \`${NAME}/brain/whiteboard\``].filter(Boolean).join(' and ')}. Ask Claude to show you the board and it draws this file with the one drawing every board uses; a copy saved from the board opens again in any of the three doors.`
  : 'No board file yet.', '');
out.push('## The working job', '');
out.push(repeats ? `There is no job of Andrew's to keep. Each thing Claude has taken on that repeats is a line of \`${NAME}/standing-work.md\`, and "Scheduled" shows when each last ran.` : 'No work that repeats has been taken on yet.', '');
out.push('## Your accounts', '', 'Your Claude account, your Google account (Drive, Gmail and Calendar) and, if you use it, your ChatGPT account are yours. Andrew has no login to any of them. Removing Andrew removes nothing from them.', '');
out.push('## The operating steps', '');
if (!FOLDER.length) out.push('Nothing is in the folder yet.');
else out.push(`The folder \`${NAME}\` is yours, and it holds the steps:`, '', ...FOLDER.map(([n, w]) => `- \`${NAME}/${n}\`: ${w}.`));
out.push('', '## How to keep it running or stop it', '', 'Open `standing-work.md` to see what repeats, and "Scheduled" in the left sidebar. To keep the work running, leave it. To stop one, pause or delete its task there and strike its line from the note.', '');
out.push('## Where to see how it is going', '', 'Ask Claude to show you the board, or to run doctor on the folder: doctor says what is wrong in numbers and pointers only. What has gone out is in `receipts/`, one for each thing, and `node .umbrlla/door.mjs see` shows what you have said yes to.', '');
out.push('## How to withdraw the connector', '', 'In Claude, open "Customize", then "Connectors", click the Andrew Rendon connector and choose "Disconnect". In ChatGPT, open the page where you added it and remove it there. The work keeps running and the board can no longer be drawn. Nothing is deleted from your accounts.', '');
out.push('## The last working example', '');
out.push(newest ? `- \`${NAME}/receipts/${newest}\`: the newest receipt kept. It shows the last thing that went out working.` : 'No receipt has been kept yet.');
out.push('');
process.stdout.write(out.join('\n'));
