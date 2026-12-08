# Set up umbrlla for Claude

This page takes you from having Claude to having your business's AI running in a folder that is yours, with your board on screen. You do every step yourself, in your own accounts. Each step says what to do, what you will see when it worked, and how to undo it, and one list at the end, "To leave entirely", undoes everything in order.

**The plugin's address, for Step 3:** [to be filled in when the plugin is published]

**The names of Claude's own menus on this page** (the plans, "Customize", the Cowork tab, "Plugins", "Connectors", "Settings", "Scheduled") are from Claude's help pages as read on 2026-11-19; the pages are listed at the end. If yours differ, look for the item with the same purpose. Where two of those pages disagreed, the step gives both.

## What this reaches, before you grant anything

- On its own the plugin reaches nothing. It is skills (words telling Claude how to do the work) and a connector that draws your board. It reads nothing of yours until you connect it.
- What Claude can read is what you connect and what you put in the folder. The Google connectors (Gmail, Google Drive, Google Calendar), once you connect them, let your own Claude read your whole inbox, your whole Drive and your whole calendar. That is how it learns your business and how its work reads your mail.
- Claude writes freely in the business's folder: its brain pages, its findings, its note of what repeats. It does not change `keys.json`, `receipts/` or the files that arrive with a release.
- Anything that goes out stays a draft until you have said yes to that kind once: a message to anyone outside the business, money moved, a change to a record in an outside system (a CRM, a calendar, the books, a page). Claude asks you the first time its work calls for it, in plain words: what goes out, to whom, and that it will from now on. You can take a yes back at any time, and what you keep for yourself stays a draft whatever you have said yes to. Each thing that goes out leaves one receipt in the folder.
- How firmly that is held depends on where Claude runs. On Claude Code, with the plugin's hook installed, the hook stops a call that would go out before it is made. In the Claude app there is no such hook: it is held by Claude's own approval for each connector tool (in "Customize", open "Connectors", open a connector, and under Tool permissions choose for each tool Always allow, Needs approval or Blocked, or on the tool's row Always ask; read 2026-11-25 from Claude's own documentation: the connectors guide and the Cowork guide) and by the instructions in the folder, which are words. Set every tool that sends, books, posts, pays or changes anything to Needs approval or Blocked.
- Andrew's side receives numbers and references only (how many, whether something got better or worse), never your mail, your documents or your customers' names.

## Step 1. Check your plan and your Google sign-in

**Do:** Make sure you are signed in to Claude on a paid plan (Pro, Max, Ultra, Team or Enterprise); plugins and scheduled tasks are on every paid plan. Make sure you can sign in to the Google account your business uses for Drive, Gmail and Calendar. On a Team or Enterprise plan, an owner of your Claude organization has to switch on the Google connectors and plugins for the organization first (the owner does this in the organization's settings; if that is not you, send the owner this step and come back when they say it is done).
**You will see:** Your plan's name where Claude shows your account (it is not a Free plan), and your business's Google account signing in on Google's own page.
**To undo:** Nothing changed yet, so nothing to undo.

## Step 2. Open the Customize menu

**Do:** In the Claude desktop app or at claude.ai, open "Customize" in the left sidebar. If your app has a Cowork tab, open that first. If you do not see Customize at all, update the Claude app or use claude.ai in a browser; the plugins and connectors steps work in the web chat, the desktop chat and Cowork.
**You will see:** A page with "Plugins" and "Connectors" in it.
**To undo:** Close the page. Nothing is changed by looking.

## Step 3. Add the plugin

**Do:** In "Customize", open "Plugins". One help page says to click "Add", then "Add marketplace", then "Add from a repository"; another says to choose "Add marketplace" on the Plugins page directly. Use whichever your screen shows, and paste the plugin's address from the top of this page. You need a GitHub account only if Claude asks you to connect GitHub (it does this for a private repository); if it asks, connect it and give access to that one repository. Then open the plugin named "Andrew Rendon" and install it.
**If Claude cannot open the repository** (it says it is not found, or asks for access you cannot give): you have probably not been invited to it yet. The invitation goes to the GitHub account you connected, so look in that account's email and notifications and accept it, then try again. If there is no invitation, email andrew@andrewrendon.com with your GitHub username.
**You will see:** The plugin listed under "Plugins" with its eight skills: learn the business, find the first jobs, build the job, keep the record, count the results, review the month, show the board and bring in the board.
**To undo:** In "Plugins", open the plugin and choose "Remove", or choose "Disable plugin" to switch it off and keep it. To remove the marketplace too, use the menu button at the right of the marketplace and choose "Remove". To undo everything in this page, follow "To leave entirely" below.

## Step 4. Connect what Claude should read (the connectors)

**Do:** In "Customize", open "Connectors". Connect each one you want your business's AI to read, and sign in with your business's Google account:
- **Google Drive**, so Claude can read the documents the business already keeps.
- **Gmail**, so Claude can read your inbox and save drafts. Sending is going out: it stays a draft until you have said yes to that kind.
- **Google Calendar**, so Claude can see your visits and meetings.
**You will see:** Each of the three listed as connected, and Claude cites the email, event or document it used, with a link, when you ask it something about them. Google asks you to approve what each connector may do on its own sign-in page; if Google says an administrator of your Workspace has blocked it, that administrator has to allow it.
**To undo:** In "Customize", open "Connectors", click the connector, click "Disconnect" and confirm. To cut Claude off from your Google account entirely, remove the Claude connection in your Google account's connections page. Other things of yours may use these connectors too: see "To leave entirely".

## Step 5. Connect the Andrew Rendon connector

**Do:** In "Connectors" find the one named for the plugin and connect it. When its sign-in page asks, enter your one-time setup code (three groups of four letters and numbers, received when your Setup began). Treat the code like a key: it works once, for whoever enters it first, and it lasts seven days. Do not paste it into a chat, a shared document or an email to your staff; each person who needs to connect gets their own code.
**If your code is lost, expired or already used,** email andrew@andrewrendon.com and a new one will be sent. That is the way back; nothing else is lost.
**You will see:** The connector listed as connected after the sign-in page closes. It draws your board and carries numbers and references only: no customer's name, no price, no words from your business.
**To undo:** In "Connectors", click it and choose "Disconnect". Anything Claude has scheduled for your business keeps running in your Claude, because it does not need the connector; the board can no longer be drawn there. To stop what repeats, do step 1 of "To leave entirely".

## Step 6. Open your business's folder and let Claude learn the business

**Do:** Your business's folder is made at your Setup from the board you drew and the business's own documents. It is an ordinary folder you own: the pages of the brain in `brain/`, `standing-work.md`, and `keys.json` and `receipts/`, which Claude never changes. Open it in Claude, start a new chat there and say: "Learn my business and finish its brain." Claude reads what is there and what the business already has, and asks you for the rest in one sitting. It asks you to confirm every price, fee and policy before it writes it down as a fact.
**You will see:** The brain's pages filled in, a list of what is still open, and a to-do list for you, which Claude tells you in its last message.
**To undo:** Delete the pages it wrote. The documents are yours and live nowhere else.

## Step 7. Bring in a board from the front room, or start without one

**Do:** If you took a board from the front room (the chat on andrewrendon.com; its "Take this board with you" button saves a file), attach that file to a chat with Claude and say "Bring this board in." Claude shows you what it will write and writes it only after you say yes. If you have no file, say "Show me my board": Claude draws one from your brain's documents, each box naming the document it came from.
**You will see:** A document named "whiteboard" in your brain's folder, and, where your app can show a page, the board itself: boxes you can open with the keyboard, each opening to what it is (said, an estimate, shown by a record, open or proposed), where it came from and its date. Where your Claude app cannot display a page, you get the same map in plain words instead; both hold the same things.
**To undo:** Delete the "whiteboard" document. Nothing else depended on it.

## Step 8. Choose what to take on first

**Do:** In the same chat say: "What should we take on first?" Claude proposes work and why, each with what it would bring you. Pick one and say "Take that on."
**You will see:** A short list, each with what it would bring you. When you pick, Claude writes your pick in `brain/what-matters-first.md` in your words and starts. It does the work its own way in the folder; you do not name it, approve it or set it up. If the work repeats, Claude adds one line to `standing-work.md` and asks you nothing for it.
**To undo:** Say "Do not take that on", or delete the line in `standing-work.md` and stop what it names under "Scheduled".

## Step 9. Say yes to a kind of going out, when you are asked

**Do:** Nothing until Claude asks. The first time its work would send something out (a message to someone outside the business, money moved, a change to a record in an outside system), it keeps a draft and asks you in plain words what would go out, to whom, and that it would from now on. Say yes or no to that. Claude then records your yes; on Claude Code the host also asks you to approve the recording.
**You will see:** That kind of work going out from then on, each time with one receipt in `receipts/`. Ask Claude "what have I said yes to?" and it tells you from the folder.
**To undo:** Say "Stop sending that on its own." That kind is a draft again.

## When Andrew leaves: what you keep

Everything below is in your own accounts, and none of it stops when Andrew leaves. Ask Claude "what do I keep if Andrew leaves?" and it writes this as a "keeping" page (the show-the-board skill's `keeping.mjs`); it names only what is there.

- **The current board file:** the board you saved from andrewrendon.com, and `board.json` in your folder. It opens again in any door.
- **The working job:** there is no job of Andrew's to keep. Each thing Claude has taken on that repeats is a line of `standing-work.md`, and "Scheduled" shows when each last ran. Pause or delete one to stop it; leave it to keep it running.
- **Your own accounts:** your Claude, your Google (Drive, Gmail, Calendar) and, if you use it, your ChatGPT. Andrew has no login to any of them.
- **The operating steps:** the folder itself: your brain's pages, `AGENTS.md`, `standing-work.md`, and the research and tools Claude made. It is yours; Andrew has no login to it.
- **Where to see how it is going:** ask Claude to show you the board, or to run doctor on the folder; doctor says what is wrong in numbers and pointers only. What has gone out is in `receipts/`, one for each thing, and `node .umbrlla/door.mjs see` shows what you have said yes to.
- **How to withdraw the connector:** "Customize", "Connectors", click it, "Disconnect" (Step 5's undo). The work keeps running and the board can no longer be drawn.
- **The last working example:** the newest page each line of `standing-work.md` points to, and the newest receipt in `receipts/`.

## To leave entirely

Do these in order. Each says what you will see when it is done.

1. **Stop what repeats.** Open `standing-work.md` in your folder: it lists what Claude took on that repeats. Open "Scheduled" in the left sidebar and use each task's own controls to pause or delete it. *You will see:* none of them listed as running.
2. **Take back every yes.** Ask Claude to undo each kind you said yes to (`node .umbrlla/door.mjs undo <kind>`). *You will see:* every kind a draft again.
3. **Remove the Instructions line, if you pasted one.** In "Settings", "Your Claude", "Instructions", delete the sentence that names your brain, in every account that pasted it. *You will see:* the field without it.
4. **Disconnect the Andrew Rendon connector.** In "Customize", "Connectors", click it and choose "Disconnect". *You will see:* it no longer listed as connected. Nothing further reaches Andrew's side.
5. **Decide about each Google connector.** Gmail, Drive and Calendar are yours, and other things may use them: your own chats, other plugins, other scheduled tasks. Keeping them connected removes nothing; to cut Claude off from one, click it in "Connectors" and choose "Disconnect". *You will see:* it no longer listed; anything else that used it stops being able to read it.
6. **Remove the plugin.** In "Plugins", open it and choose "Remove", and remove the marketplace from its menu button. *You will see:* the plugin and its skills no longer listed.
7. **What stays yours, untouched:** the folder and everything in it, the drafts in Gmail, and all your own documents. Leaving deletes none of them.

## What this page could not confirm

The pages below show the menu names as of the day they were read; the app can change them. Where a page left something unsaid, it is listed here instead of guessed.

- The two plugin pages differ on whether "Add" comes before "Add marketplace"; Step 3 gives both.
- No page read says how a Claude app opens a folder on your computer for a chat; Step 6 says to open it in Claude and stops there.
- No page read says what a connected Google connector shows besides citing your emails, events and documents; Step 4 says only that.
- No page read says how to delete a scheduled task; the steps point to the task's own controls.
- The plugin's address in Step 3 is the one thing this page cannot know until the plugin is published.

## Pages read, and on what day

- Install plugins, claude.com/docs/cowork/guide/plugins, read 2026-11-19
- Use plugins in Claude, support.claude.com/en/articles/13837440, read 2026-11-19
- Use Google Workspace connectors, support.claude.com/en/articles/10166901, read 2026-11-19
- Get started with custom connectors using remote MCP, support.claude.com/en/articles/11175166, read 2026-11-19
- Schedule recurring tasks in Claude Cowork, support.claude.com/en/articles/13854387, read 2026-11-19
- Understanding Claude's personalization features, support.claude.com/en/articles/10185728, read 2026-11-19

More about the plugin: [README](README.md).
