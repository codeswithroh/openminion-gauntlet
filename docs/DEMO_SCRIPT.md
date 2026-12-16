# Demo video script

About 1:30 after the edit. Record one talking-head take of the lines below; the screen recordings, animation, captions and sound are added in the edit. The cued version (what appears on screen under each line) is in the editing project, not here.

## Lines

Hi, I'm Rohit. Introducing Gauntlet.
It tests the OpenMinion SDK on the model you plan to ship with, and when a test fails, an agent tells you if the bug is new.
Here's why I built it.
An agent with no tools of its own still sent eight built-in tool schemas, almost forty-five thousand bytes, and Groq's free tier rejected it before the model read a word.
Nothing in my tests caught that, so Gauntlet has thirty-six probes across all ten building blocks.
Every check is mechanical: a canary token only a tool knows, a counter inside the tool, or a stopwatch.
No model grades prose, so the same suite runs on Groq, Gemini and Gemma 4.
When a probe fails, four OpenMinion agents triage it.
The investigator searches three hundred fifty-two OpenMinion issues, the classifier returns a typed verdict, and a reviewer subagent checks it.
The publisher wants to call save_bug_draft, a write tool, so the approval callback asks me first.
If the bug is already filed, like issue eleven-oh-four, it says so instead of writing a duplicate.
It found two new SDK bugs, and I sent a fix for each.
Compare Cortensor Portal with Groq, both serving gpt-oss-20b, and any split comes from the network, not the weights.
It's open source, runs offline in ten seconds with no key, and the dashboard is live.
Run it on your model before you ship.

## Recording tips

- Light in front of you at eye level, never only behind you.
- Phone camera (or iPhone as Continuity Camera) beats a laptop webcam. 16:9, landscape. Head and shoulders, centered.
- Quiet room. Earbud mic is fine.
- Hit record, **clap once** with your hands in frame, wait a second, then start. The clap syncs picture and voice and gets cut.
- One take. If you stumble, pause, then say the whole sentence again; the edit keeps the last attempt.
- Talk to one person, not an audience. Leave a second of silence at the start and end.
- Record a 5 second test first and send it; it gets checked for frame rate, light and sound before the real take.
- Send the raw file, untrimmed.
