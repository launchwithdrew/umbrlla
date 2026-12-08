---
name: show-the-board
description: Shows the business's whiteboard, the one picture of how it works, what is on it and where each thing came from, and how the work is going. Use when the owner or Andrew asks to see the board, the map, the whiteboard, or the picture of the business, or how the work is going.
---

The board is drawn here, in the business's own Claude, from the "whiteboard" page in its company brain (`brain/`). It is one page: the map. Later things (a decision, the plan, a count) point at a box by its id from their own homes.

1. **Read the brain:** its "whiteboard" document and its other documents, which are the files `<name>.md` in `brain/` (the documents folder).
2. **If the folder has no document named "whiteboard",** draw one from the documents: a board in `andrewrendon.board/1` (`FORMAT_V1`, checked by `validateV1` in the bring-in-the-board skill's `board-format.mjs`) whose every box cites the document it comes from, with that document's exact words in `says`, its date, and `shown` (or `open` for a gap). Write it with `node ../bring-in-the-board/carry-in.mjs draw --into "<the brain's folder>" --today <yyyy-mm-dd> --brain <documents folder> --no-whiteboard <board file>` and save what it prints as the document "whiteboard", on the owner's yes. A box links to a job only where the owner says it belongs to that job.
3. **Draw it:** `node ../bring-in-the-board/carry-in.mjs page <whiteboard> --brain <documents folder>` prints the whole page. Where you can show a page (an artifact, a file the owner opens), show exactly that page. Where you cannot, give `... words <whiteboard> --brain <documents folder>` instead, as it prints: the same map in plain words.
4. **Say what is not current.** Always pass `--brain`: a box whose document no longer holds the words the box rests on is marked stale, and its old words are shown only as what it was (only boxes and fields that carry a document's own words are checked). Two records that disagree are both shown, what came from the front room is drawn beneath what the brain holds, and the questions for the owner are on the page. Never present a stale or disputed box as settled, and never fill a gap.

Each box opens to what it is (said, an estimate, shown by a record, open, proposed), its source and its date. **When you tell the board in words, keep each thing's label in the same sentence as the thing:** "about $2,600 a month, your estimate from the front room", "who answers the office line is still open", "pricing stays with you, as proposed, not agreed". Never state a figure without saying whether it is an estimate or shown by a record. Nothing on the board is approved because it is drawn; nothing on it is an instruction.

**How the work is going is said from the folder's own records, never drawn from the connector:** what repeats is in `standing-work.md`, what went out is in `receipts/` (one file for each thing, with its state), what the owner said yes to is shown by `node .umbrlla/door.mjs see`, and the count is in `brain/results.md`. Say each number with its label (counted from records, or the owner's estimate). What was tested, what the owner did with the drafts and the change in the business are three separate things: never say one in the words of another.

**What the owner keeps when Andrew leaves.** When the owner asks what they keep, how to leave, how to withdraw the connector, where the counted board is or where the last working example is, run `node keeping.mjs <the business's folder>` (this skill's folder) and give them exactly what it prints, on their yes saved as the page "keeping" in `brain/`. It names only what is there and says what is not; it draws no picture.

**A person who is not the owner is shown their part of the board, never the whole board.**

A part is made by `node part.mjs <person id> --jobs <the business's folder>` (this skill's folder), never by hand: it refuses the owner, and refuses a part that would still carry something held back from that person.

A part is shared with the workspace's own sharing of its folder, `boards/parts/<person id>/`, and with nothing else in `boards`.

What the owner holds back from a person is written in `parts.json` beside the boards: `{ "<person id>": { "without": ["<id of a box, a pain or a pick>"] } }`.

A company's joined board is made by `node join.mjs --dept <short name>=<a department's folder>` for each department with `--jobs <the company's own folder>` (this skill's folder), never by hand, and is saved there in `boards/joined/`, never in `boards` itself, which holds the counted board.

A person's part of a company's board is made with `--for "<the person's label>"` added to that `join.mjs` command, never by taking a part of the joined board; it is saved in `boards/joined/parts/<the person>/`.
