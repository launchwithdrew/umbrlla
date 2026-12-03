// What the owner keeps when Andrew leaves (M2.4, amendment 9). Prints the owner's keeping page as plain words from two folders of the
// owner's own account: the company brain and the jobs folder beside it. It makes no picture: the board is drawn by the one drawing
// (W1, W5) and this page only points to it.
//   node keeping.mjs <the brain's folder> <the jobs folder>
// It names a place only if it is there, says a missing one in a fixed sentence, and never reads a draft, a key or a customer's name
// (it lists names of files and folders, never their contents). It prints no local path and no time, and prints the same twice.
import fs from 'node:fs';
import path from 'node:path';
import { boardFiles } from './process.mjs';   // the one rule for the counted board's file names (newest by name; a second on a day ends -2)

const [brainDir, jobsDir] = process.argv.slice(2);
if (!brainDir || !jobsDir) { console.error('usage: node keeping.mjs <the brain\'s folder> <the jobs folder>'); process.exit(2); }
const BRAIN = path.basename(path.resolve(brainDir)), JOBS = path.basename(path.resolve(jobsDir));
const ls = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
const PACKAGE = ['steps.md', 'task-prompt.md', 'before-task.md', 'after-task.md', 'proof.md', 'settings.md', 'facts.json'];

const board = fs.existsSync(path.join(brainDir, 'whiteboard.md'));
// `boards` is where the counted board is kept (ruling J.1), not a job
const BOARDS = 'boards';
const jobs = ls(jobsDir).filter((e) => e.isDirectory() && e.name !== BOARDS).map((e) => e.name).sort().filter((j) => ls(path.join(jobsDir, j)).length);
const examples = jobs.map((j) => ({ j, run: ls(path.join(jobsDir, j, 'runs')).filter((e) => e.isDirectory() && /^\d{4}-\d{2}-\d{2}-r_[A-Za-z0-9]+$/.test(e.name)).map((e) => e.name).sort().pop() })).filter((x) => x.run);

const out = ['# What you keep when Andrew leaves', '',
  'Everything on this page is in your own accounts. Andrew has no login to any of it, and nothing here stops when he leaves.', ''];
out.push('## The board file', '');
out.push(board ? `Your current board file is the document \`${BRAIN}/whiteboard\`. Ask Claude to show you the board and it draws this file with the one drawing every board uses; a copy saved from the board opens again in any of the three doors.` : 'No board file yet.', '');
out.push('## The counted board', '');
const counted = boardFiles(path.join(jobsDir, BOARDS)).at(-1);
out.push(counted ? `Your counted board, the one that holds each job's starting number and every count taken since, is the newest file by name in \`${JOBS}/${BOARDS}\`: today that is \`${counted.file}\`. Each count is saved there as a new file; a file is never edited, so the older ones are the history of every count. Start from the newest one.` : 'No counted board yet.', '');
out.push('## The working job', '');
if (!jobs.length) out.push('No job has been built yet.');
else for (const j of jobs) {
  const have = PACKAGE.filter((f) => fs.existsSync(path.join(jobsDir, j, f)));
  out.push(`- \`${JOBS}/${j}\`: ${have.length ? 'holds ' + have.join(', ') + '.' : 'holds its folders.'}`);
}
out.push('', '## Your accounts', '', 'Your Claude account, your Google account (Drive, Gmail and Calendar) and, if you use it, your ChatGPT account are yours. The job, its scheduled tasks and its documents live in them. Removing Andrew removes nothing from them.', '');
out.push('## How to keep it running or stop it', '', 'Open "Scheduled" in the left sidebar. There is a task for each job (the one that makes drafts, the one just before it and the one after it that reports), and a weekly count. To keep the job running, leave them. To stop it, open each task and pause or delete it. The job\'s steps are the documents named above: change them and the job comes back for review.', '');
out.push('## Where to see how it is going', '', 'Ask Claude to show you the board: it draws each job beside its box with its latest numbers. "Scheduled" shows when each task last ran. The kept copies of each run are in the job\'s own folder.', '');
out.push('## How to withdraw the connector', '', 'In Claude, open "Customize", then "Connectors", click the Andrew Rendon connector and choose "Disconnect". In ChatGPT, open the page where you added it and remove it there. The jobs keep running on their schedules; they stop reporting their numbers to Andrew. Nothing is deleted from your accounts.', '');
out.push('## The last working example', '');
if (!examples.length) out.push('No run has been kept yet.');
else for (const x of examples) out.push(`- \`${JOBS}/${x.j}/runs/${x.run}\`: the newest run kept for this job. Run the job again against it to prove it still works.`);
out.push('');
process.stdout.write(out.join('\n'));
