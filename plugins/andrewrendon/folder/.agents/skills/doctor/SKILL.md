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
