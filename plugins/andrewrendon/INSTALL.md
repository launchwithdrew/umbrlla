# umbrlla for Claude

Adding the plugin is the whole install. There is no sign-in, no code to enter and no page to visit.

## Add it

1. In Claude (the desktop app or claude.ai), open "Customize", then "Plugins". Choose "Add", "Add marketplace", "Add from a repository", and enter `launchwithdrew/umbrlla`. Install the plugin it lists.
2. Claude asks you once to allow it, because the plugin runs one small check on your computer (the hold on what goes out, below). Allow it.

Its connector, umbrlla, shows as connected at once. It asks for nothing.

## Use it

Open a folder of your own in Claude (Cowork, or a Code session in the desktop app) and say:

> Set up umbrlla for my business.

Say what the business is and what hurts, in your own words. Claude makes the folder in a few seconds and gets to work on what you told it. If you drew a board at andrewrendon.com, attach the file and it starts from that instead.

From then on you talk to it as you would to Claude. It learns the business, keeps what it learns in the folder, takes on work, and notes what repeats. You are never asked to name, add or approve a job.

In a plain chat with no folder (claude.ai in a browser, or ChatGPT with the connector `https://umbrlla.andrewrendon.com/mcp`), you get the board and its moves. The folder, and everything kept in it, needs a Claude that can run code.

## What it reaches

- **On its own, nothing.** The plugin is skills (words that tell Claude how to do the work) and a connector that draws your board. The connector keeps nothing: the board lives in your conversation and in the file you save.
- **Your folder is yours.** Claude writes in it freely: the brain's pages, its findings, `standing-work.md`. It does not change `keys.json`, `receipts/` or the files that arrive with a release.
- **What Claude can read is what you connect.** Gmail, Drive, Calendar and anything else are your own connectors, added or removed by you in "Connectors".
- **Going out is held.** A message to anyone outside the business, money moved, or a change to a record in an outside system stays a draft until you have said yes to that kind once. Claude asks the first time its work calls for it. Each thing that goes out leaves one receipt in `receipts/`. You can take a yes back at any time: "stop sending that on its own".
- **How firmly it is held.** In Claude Code and in the desktop app's Code sessions and scheduled tasks, the plugin's check stops the call before it is made. In a plain chat it is held by Claude's own approval for each connector tool, and by the folder's instructions, which are words.

## If Andrew looks after your business

Andrew gives you an umbrlla code: three groups of four letters and numbers. Say it once, in a chat in the business's folder, as an ordinary sentence:

> My umbrlla code is ABCD-EFGH-JKLM.

Claude asks you to approve keeping it; that approval is your yes. The folder keeps the code and sends Andrew doctor's report with it, now and each week: numbers and pointers only (what is installed, what broke, how many), never your mail, your documents or your customers' names. If the code is wrong, Claude says so and nothing is sent.

To stop: "Forget my umbrlla code." Nothing goes to Andrew from then on, and everything else keeps working.

Without a code, everything on this page works the same. Andrew sees nothing of your business.

## To leave

1. Say "Forget my umbrlla code", if you gave one.
2. Open `standing-work.md`: it lists what Claude took on that repeats. Stop each one under "Scheduled" in Claude.
3. In "Plugins", remove the plugin, and remove the marketplace from its menu.

The folder and everything in it stay yours, with your drafts and your documents. Leaving deletes none of them, and Andrew has no login to any of it.

More about the plugin: [README](README.md).
