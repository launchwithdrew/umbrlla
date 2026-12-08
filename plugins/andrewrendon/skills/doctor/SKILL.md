---
name: doctor
description: Finds out what is wrong with this business's umbrlla installation and repairs what a release can. Use first, before touching the result itself, when the owner says something is off, broken, wrong, late, missing or not arriving (a brief, a report, a reply), or asks for a check of the setup.
---
<!-- umbrlla: layer=base -->
- Run, from the business folder: `node .umbrlla/runtime/doctor.mjs --root . --host <this host: claude-code, claude-app, muse-app or muse-code> --model <your own model id>`. Say the host and model as they are; never guess them.
- Read what it prints to the owner in plain words. Each line is one thing wrong; one marked `[doctor --repair fixes this]` is the release's to fix: run it again with `--repair`, then say what it changed.
- A line about standing work is yours to put right: read that line of `standing-work.md`, find what moved (a source renamed, a result landing somewhere else), fix the work and the line, and say what you changed.
- Anything else it names (keys.json changed outside the door, a receipt with no answer, the hook that cannot be put back) is the owner's to decide: tell them what doctor said, and what you would do.
- If the release just in force is the cause, `--back` puts the release before back.
- The report it writes, `.umbrlla/doctor/report.json`, holds numbers and pointers only. It is what the practice reads. Never add anything to it.
- When it says `Ready to send` (an umbrlla code is kept here), send the report to Andrew: call the umbrlla connector's `send_numbers` with `code` (the `code` in `.umbrlla/care.json`) and `report` (`.umbrlla/doctor/report.json`, exactly as doctor wrote it). Never say the code back to anyone, and never write it anywhere else. If it says `No umbrlla code is kept`, nothing is sent: that is the owner's choice and nothing is missing.
- With a code kept, keep one line in `standing-work.md` for it, once: `| Check the setup and send Andrew the numbers | weekly | \`.umbrlla/doctor/report.json\` | \`.umbrlla/doctor/report.json\` | <today> |`. Strike it through when the owner says to forget the code.
