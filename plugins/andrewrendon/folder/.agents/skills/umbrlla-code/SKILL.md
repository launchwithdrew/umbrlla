---
name: umbrlla-code
description: Keeps or forgets the business's umbrlla code, the code Andrew Rendon gives a business in his care. Use when the owner says "my umbrlla code is ...", gives you a code from Andrew, or says to forget, remove or stop using their umbrlla code, or to stop sending Andrew their numbers.
---
The umbrlla code is how a business in Andrew's care lets him see its numbers. Without one, everything umbrlla does for the business works the same, and nothing reaches Andrew. With one, two things may reach him: doctor's report (numbers and pointers only, never a word of the business) and the reference of a question the owner asks him (its words stay in the business's own account).

**When the owner gives the code** ("my umbrlla code is ABCD-EFGH-JKLM"):
1. If the folder you are working in is not set up yet (it has no `keys.json` and no `.umbrlla/`), set it up first with the bring-in-the-board skill, then come back here.
2. Run, alone, from the business folder: `node .umbrlla/runtime/care.mjs keep <the code as they gave it> --on <today's date>`. The host puts it to the owner to approve: that approval is their yes for sending Andrew the numbers and their questions' references. If it is refused because nobody is there to approve it, say so and stop.
3. Right after it is kept, run doctor (`node .umbrlla/runtime/doctor.mjs --root . --host <this host> --model <your own model id>`) and send its report: call the umbrlla connector's `send_numbers` with `code` (the code in `.umbrlla/care.json`) and `report` (`.umbrlla/doctor/report.json`, exactly as doctor wrote it).
4. Add one line to `standing-work.md`, as the doctor skill says, so the numbers go to Andrew each week.
5. Tell the owner, in two lines: the code is kept, and Andrew now sees the business's numbers, never its words.

If `send_numbers` answers that the code is not one Andrew has open, tell the owner exactly that, and that nothing was sent: they should check the code with Andrew. Leave the code kept until they say to forget it or give the right one (keeping a new one replaces it).

**When the owner says to forget it** ("forget my umbrlla code"): run, alone, from the business folder, `node .umbrlla/runtime/care.mjs forget --on <today's date>`, strike the weekly line in `standing-work.md`, and tell them nothing goes to Andrew from here. `node .umbrlla/runtime/care.mjs status` says whether a code is kept.

Never say the code back, never write it anywhere but through `care.mjs`, and never put it in a message, a page, a file of the business or doctor's report.
