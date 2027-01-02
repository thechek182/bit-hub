# BiT Hub changelog

## 0.35.0 - 2027-01-02
- Shape the video now shows one tool: Story Board. Marker, Cutter and Assembler are still there and still open on their own, folded under "Story Board runs Marker, Cutter and Assembler for you". You shape the episode and press Make the video in one window.
- Story Board 0.14.1 finds the moments itself the first time it opens a project. Nobody has to open Marker first.

## 0.34.0 - 2027-01-01
- Clips are now cut on the picture, not on the words. Watcher 0.3.0 measures how much the screen changes, five times a second, for the whole recording (about five minutes for 80 minutes of footage; it carries on where it stopped if interrupted). It is a step in BiT Sense, and Story Board offers it if it has not been done.
- Story Board 0.14.0 uses it on every clip: the clip starts where the movement on screen starts (up to 8 seconds before the first word) and ends on the game's own cut if one comes just after. The words only stop a cut landing inside a sentence. Clips changed this way carry a blue "Cut on the picture" tag; click it to put that one clip back on the words. Edges you set yourself, and quick hits, are left alone.
- AI Handbook version 18: Claude never picks or cuts from the transcript alone.

## 0.33.0 - 2027-01-01
- Story Board 0.13.0 has a Review tab. Every join in the episode is checked before you make the video: does a clip start or stop partway through a line, does it start on a reaction that comes out of silence with nothing shown before it, does the video jump a long way with nothing to say where we are. Each finding has a one-click fix ("Start at the beginning of the line", "Let the line finish", "Start 6 seconds earlier") or "Fine as it is".
- "Play the join" plays the end of the clip before and the start of this one, straight from the recording. You hear any cut without making the video.
- "Take stills of every join, for Claude" has the Watcher take a still at the start and end of every clip. Tell your Claude chat to review the cut, and what it sees shows up in the same list.
- A "Next" line at the top of the board always says the one thing to do now, with a button that takes you there.
- AI Handbook version 17: how Claude reviews a cut.

## 0.32.0 - 2027-01-01
- The static is found. It is not the tools: it is the game's own sound, which by the end of the recording is as loud as your voices and very noisy. Assembler 0.4.0 now makes its own mix from the separate tracks: your voices at full, the game held well under them, clip by clip.
- Story Board 0.12.0: "Make the video" no longer breaks when you click away while it is working. The button says "Making the video...", and when it is done a green box says so and stays there, with the name, the length and a "Show the file" button.
- Every clip on the board can be made longer or shorter at either end, two seconds a click. "Start earlier" shows more of what led to a moment.
- AI Handbook version 16: a reaction needs its cause.

## 0.31.0 - 2027-01-01
From watching the first full episode.
- No more cuts in the middle of a word. Both voices are on the same sound, so a cut that was clean for one of you could chop the other. Every cut is now moved to the nearest moment when nobody is speaking, with a little air either side.
- Assembler 0.3.1: a very short fade at each end of every clip, so a join never clicks.
- Story Board 0.11.0: one button, "Make the video". It sends the board and has Assembler make the video right there, with progress, without opening the Cutter or Assembler. Sending to the Cutter to trim by hand first is still there as a link.
- Text Tool 0.2.0: "Where does it go?" lets you put a card straight into the outline, as a new scene after any section. No more card with nowhere to go.
- AI Handbook version 15: every section needs a way in, a short line that says where we are, before its first joke.

## 0.30.0 - 2026-12-31
- New tool, the first in the Create section: Text Tool 0.1.0. It makes a card: words on screen as a short video. Type the words, pick a style (Phosphor, Stamp or Plain), pick how it comes in (just there, slams in, types on) and how long it stays. What you see is exactly what gets made.
- Pick a scene to make from the project's Story Board and the card goes straight into it. Send the board again and Assembler puts it in the video. If the scene's notes have the words in quotes, they are filled in for you.
- Story Board: a scene to make has a "Make a card" button that opens Text Tool.

## 0.29.0 - 2026-12-31
The first step toward a finished episode: things that are not in the recording can now go into the video.
- Story Board 0.10.0: a scene to make can be given its video file. Open the section and press "Choose the file". It is copied into the project, and the section shows "has its file".
- The brand intro and the outro are chosen once. They are kept for the whole channel and every new episode uses them.
- Assembler 0.3.0 puts those files into the video at their place in the outline, between the parts from the recording. A file of any size or frame rate is fitted to the video, and one with no sound plays silent. A scene with no file yet is left out, as before.
- To make ticks a scene off by itself once it has its file.
- Not yet: sounds, title cards and overlays. Those are next.

## 0.28.0 - 2026-12-31
Third polish pass, done against a real, full-size board.
- One way of writing times everywhere. Story Board, Marker and BiT Form wrote 81:06 where the video player, the Cutter and the other tools wrote 1:21:06. They all write 1:21:06 now, and times typed either way still work.
- Story Board: every section row stays one line high, however many tags it has. Idea cards line up, with the play buttons on one row and the choices on the next. An idea that names the same time twice gets one play button for it. A running gag the tool counted is hidden once someone has written a real idea about the same thing.
- Cutter: the rows of thread and scene filters fold away under one line, so the transcript starts near the top. The keyboard help folds away too. Times past an hour no longer wrap.
- AI Handbook version 13.

## 0.27.0 - 2026-12-31
Second polish pass: how the tools fit together, and what each one says when it has nothing to show.
- Fixed: the Cutter put the parts back into recording order, and dropped their section names, the moment you changed anything in it. An episode that opens on a tease from the end lost that order. The Cutter 0.5.0 now keeps Story Board's order and shows the parts under their section names. Start and Stop on a line trim or stretch the part they touch, in place.
- Story Board asks before sending again when parts were changed in the Cutter, because sending replaces that trimming.
- Marker's and Assembler's first screens describe how things work now: Story Board picks, and the video is made from what it sends.
- Checked every tool with no recording and with a recording that has not been worked on yet. Each one says what to do next.

## 0.26.0 - 2026-12-31
A polish pass over every tool. Nothing new, just things put right.
- BiT Sense and BiT Form: the right-hand side of each step had a stray dark panel behind it. Gone.
- Every tool: a button that cannot be pressed now looks dimmed, so "Nothing to run right now" no longer looks like something to click.
- Story Board: "Make a new draft" and "Send to the Cutter" no longer touch.
- Cutter: "What is on screen" sits on its own line under every scene heading.
- Watcher and BiT Sense: one of something is no longer written as "1 stretches" or "1 words".
- Mumble says in words whether it runs on the graphics card or the processor.
- Marker says what it is for now: Story Board picks from what it finds, so going through every moment is optional.
- Assembler says the video is made in Story Board's order.
- Utilities describes what Claude does today, including shaping the episode.

## 0.25.0 - 2026-12-31
- Story Board 0.8.0. A transition now shows in full, however long it is. Each join can hold several options: open it to see them, press "Use this" on the one you want, or write your own. New kind, "From the game", for when the game's own screen change carries it.
- Ideas can say how they will be used: Overlay, Sound, Video, Voiceover, Text on screen or Cut, plus your own words on what happens and where it comes back. That shows on the To make list.
- AI Handbook version 12: Claude offers choices for each transition, reaches for a hard cut or the game's own change first, and writes them plainly.

## 0.24.0 - 2026-12-31
- Story Board 0.7.0. Between every two sections of the outline there is now a transition: what carries the viewer from the end of one into the start of the next. Until one is written it shows the last words out and the first words in. Each is a hard cut, a voiceover line, a title card, a sound, or a scene to make.
- New tab, To make: everything the episode needs that is not in the recording. Scenes to shoot, cards, sounds, overlays, voiceover. Things land there when you add a scene to make, write a transition that is not a hard cut, or press "Use it" on an idea. Tick them off as they are made.
- "Add a scene to make": talking heads, an acted-out scene, an outside clip, a meme or a card, anywhere in the outline.
- Pace. An open section shows its rhythm as a strip of blocks, short for quick shots and long for where it breathes. A clip can be a "Quick hit", cut down to its punchline. A section with no quick shots is flagged.
- AI Handbook version 11: transitions, pace and things to make.

## 0.23.0 - 2026-12-31
- Story Board 0.6.0: the goals come first. A new board starts by asking what the episode is going to be, and the outline is made after that.
- The direction stays open. Add to it any time; the box clears and your entry joins the list. When it has changed since the board was shaped, a banner says so and gives you a message to copy to Claude, who reworks the outline, the picks and the ideas to match.
- Making a new draft no longer loses the direction.
- BiT Form 0.1.2 shows "Needs Claude" when the direction has moved on from the board.
- AI Handbook version 10: how Claude reworks a board when the direction changes.

## 0.22.0 - 2026-12-31
- Story Board 0.5.0, a rethink of the screen. The outline is now a strip of one-line sections: name, a bar showing length against its aim, and small tags for what is waiting. Click one to open it. A note about a clip sits on that clip, not in a pile above the list. Renaming, the stretch of recording and the length are behind "Change this section".
- Episode goals: the direction is now a running list anyone adds to. Claude's read is the first entry; type your own under it, and edit or remove any of them.
- Ideas: each is one line with play buttons right on it. A play button now plays the whole bit, not a few seconds, and "Play all" runs every bit an idea mentions back to back. Click the text to read all of it and see what is said.
- Less text everywhere. The details about the board are folded away under "About this board".
- Fixed: Story Board, Marker, BiT Sense and BiT Form did not show the "update is ready, restart" bar. They do now.

## 0.21.0 - 2026-12-31
- New: BiT Form 0.1.0, the conductor for the Shape section. It sits beside the "Shape the video" heading, like BiT Sense does for understanding. One checklist for an episode: outline, direction, moments, picking, ideas, sending, making. It runs what can run, and says what is waiting on you and what is waiting on Claude.
- It goes back and forth: new moments from Marker call for a new pick, and a changed board calls for sending again.
- AI Handbook version 8.

## 0.20.0 - 2026-12-31
- Story Board 0.4.0 has tabs: Episode goals, Outline, Ideas, Notes. No more one long column.
- New tab, Episode goals: what kind of episode this is, the point of it in a sentence, what to play up and what to play down. This is the direction everything else is picked to serve. Claude can leave its own read there for you to accept or rewrite.
- Every idea that mentions a time now has a play button for it, with the line said there.
- Every new board starts with a Brand intro section and an Outro section. Older boards get an idea offering to add them. New idea kinds: Outro, Talking heads, Foreshadow.
- A clip can carry a plain reason for being in the video, written by Claude when it picks by judgement.
- AI Handbook version 7: the direction comes first, picking is a judgement with a reason, and the order need not follow the recording.

## 0.19.0 - 2026-12-31
- Story Board 0.3.0 does the picking. Set the length you want for the episode and press "Fit to the goal": it shares the length out over the sections and picks the strongest moments for each one, from everything Marker found. Your keeps go first. Anything left out is listed under its section and can be put back with one click; anything you put in or take out stays that way.
- Story Board holds the notes and ideas that shape the episode. Notes for the whole episode and for each section. Ideas (intro, meme, sound bite, outside clip, voiceover, bridge, running gag) from the tool, from Claude, or typed in by you, each with "Use it" or "No".
- Add your own sections anywhere, including ones that are not from the recording (an intro, a meme, an outside clip). Each section's purpose, stretch of the recording and length can be changed on the board.
- A moment can only play once, even if two sections cover the same stretch of the recording.
- AI Handbook version 6: how Claude writes ideas and picks moments on the board.

## 0.18.0 - 2026-12-31
- Story Board 0.2.0 now comes first. It lays out the whole recording in sections, each with a purpose and a rough target length, before anything is picked. Kept moments from Marker then show up in the section they belong to, and empty sections say so. It sits before Marker in the hub.
- Marker 0.3.0, from Trevor's first 23 decisions (8 "needs its setup", every trim made a moment longer, several "cut this down"): a moment is now a whole exchange, from the pause before it to the pause after it, with a run-up of several seconds before a shout or a laugh (what caused it is often on screen, not said). No moment is shorter than 8 seconds, and long runs of laughter are split into parts. Moments you already decided, trimmed or noted are never replaced when Marker runs again.
- AI Handbook version 5: the board comes first.

## 0.17.0 - 2026-12-31
- The Shape section is now three tools with three different jobs. Marker: what is good material. Story Board: what the video is. Cutter: how tight each piece is. Picker and Wish List are gone; their jobs are covered.
- Marker 0.2.0: Keep now puts a moment in a pool. It no longer goes straight into the video. The preview plays only the moment you picked. Each moment can be lengthened or shortened, and can carry a note ("Cut this down", "Needs its setup", or your own words).
- New tool: Story Board 0.1.0. It lays the pool out as sections in order and points out what looks missing: a joke without its setup, a part that runs long, a jump that needs a bridge. Move sections, rename them, take clips out, then "Send to the Cutter".
- Assembler 0.2.0 makes the video in Story Board's order.
- AI Handbook version 4: how Claude reworks a story board when asked ("make it shorter", "open with the boss fight").

## 0.16.1 - 2026-12-31
- The "Look" section is renamed "Create": assets, intros, captions, text, overlays, colour and filters.

## 0.16.0 - 2026-12-31
- New tool: Marker 0.1.0. It finds the moments worth keeping and says why: runs of laughter, the loudest moments, mentions of things outside the game, anything marked in Mumble, and the setups later jokes depend on. Keep puts the moment in the Cutter. Drop records that you did not want it. Nothing is cut by itself. Every answer is recorded for it to learn from later.
- Marker moved to "Shape the video", next to the Cutter. It was planned as a hotkey while recording; it is now the tool that proposes what to keep.
- BiT Sense is now a button beside the "Understand the footage" heading, not a tile among the three tools it runs. It turns blue and says "Ready to be run" when it can do something for the current project.
- Wish List is re-described as working out the story of the video.

## 0.15.0 - 2026-12-31
- Remove a project. Each project has a "Remove" button. It asks whether to hide it (files stay on the PC, and "Show hidden projects" brings it back) or delete everything (the folder goes to the Recycle Bin, after a second "are you sure").
- Cutter 0.4.0: collapse and expand scenes (one at a time, or all at once) to move between them quickly.
- Cutter: threads. Follow one thing through the whole recording, such as every "Stone Cold" moment, or every time something outside the game is mentioned (another game, a film, a celebrity). Threads are specific to each recording.
- AI Handbook version 3: adds threads.

## 0.14.1 - 2026-12-31
- Scene tags. Each scene in the scene log can say what it is for in an edit: Explains the game, Story, Sets up a joke, Key moment, Funny imagery, Travel. Cutter 0.3.0 shows them on each scene heading and can show only the scenes with one tag. The longer "what is on screen" text is now tucked behind a click.
- Mumble 0.16.1: fixing a word in the word check now fixes the same word everywhere in that line ("he's candled, we're fully candled").
- AI Handbook version 2: adds the scene tags.

## 0.14.0 - 2026-12-31
- One project for every tool. Click a project's name on the Projects screen to work on it. Every tool opens on that project, and switching it in any tool switches the others.
- Mumble 0.16.0, mic bleed, from Trevor's second review:
  - Phrases are now cross-checked between the two mics. Three or more of the same words in order on both mics at the same moment is one person heard twice (the two of you repeating each other a second apart is left alone). The quieter copy is marked as bleed.
  - Bleed is graded, not on or off. A line where the other mic is far louder (25 dB) is marked as bleed without asking. A line where it is somewhat louder (10 to 25 dB) is only flagged, because most of those turned out to be real quiet talking.
  - On an underlined word there are two more choices: nothing was said from the start of the line to here, and nothing was said from here to the end.

## 0.13.0 - 2026-12-31
- New hub tab: Utilities, with the AI Handbook. It tells any Claude chat how to read a BiT Hub project and what to write back. Three steps to set Claude up, and a button that copies the starter message. The handbook is kept in the projects folder so Claude can read it there.
- BiT Sense 0.2.0: the question list. Everything the tools were unsure of, in one place. The tools answer each other where they can (a doubted word that is written on screen, a quiet stretch the scene log already explains). Claude answers the rest. Only what nobody can settle is marked for you.
- Closer looks. Claude can ask for more stills of any moment it is unsure about. BiT Sense shows the request and takes them with one button.
- Watcher 0.2.0 makes contact sheets itself (grids of stills with the time printed on each), so any Claude can read a recording without extra setup.

## 0.12.0 - 2026-12-31
- New: BiT Sense 0.1.0. One checklist for understanding a recording. It runs Watcher, Listener and Watcher again in the right order with one button, and shows which steps are done, which need you (tagging tracks in Mumble) and which need Claude (reading the screen, writing the scene log).
- BiT Sense has no engine of its own. Mumble, Listener and Watcher stay separate tools.
- Watcher's engine can now go back for a closer look: stills at any exact moments asked for, when a scene was not understood the first time. No button yet; Claude asks for them.

## 0.11.0 - 2026-12-31
- Scene log. A project can now have a scene log: what is on screen, start to finish (title screen, character creator, intro story, each boss, each shop...). For now Claude writes it by looking at Watcher's stills.
- Cutter 0.2.0 uses it: a coloured scene bar under the timeline, and a heading above each scene's lines saying what is on screen, with "Keep this scene".
- Watcher 0.1.1 uses it: each quiet stretch says which scene it is in and what was on screen.

## 0.10.1 - 2026-12-31
- Mumble 0.15.0: the first link between tools. Words read off the screen for a project (names typed in a character creator, a boss's name on a health bar, menu labels) are handed to Mumble. It listens for them when transcribing, spells them the way the screen does, and stops asking about them in the word check.

## 0.10.0 - 2026-12-31
- New tool: Watcher 0.1.0 (first half). It looks at the picture of the whole recording: where the screen is moving, where it is frozen, and it saves a still of every stretch where nobody talks, every laugh and every loud moment. For each quiet stretch it shows the stills with what was said just before and after, so you can see whether something was happening.
- Watcher measures the picture. It does not understand it yet. That is the second half, still to be decided.
- Listener 0.1.1: "Dead air" is renamed "Nobody talking". Quiet mics do not mean nothing is happening (Trevor, 31 Dec).
- Dropped: any plan to cut on silence alone.

## 0.9.0 - 2026-12-31
- New tool: Assembler 0.1.0 (early form). One button, "Make the video". It joins the parts kept in the Cutter, in order, into one new video file in the project's renders folder. It uses the graphics card when there is one. The recording is never changed.
- With this the first full path works: Mumble (transcript), Cutter (what to keep), Assembler (the video file).
- Early-form limits: straight cuts only, the sound as recorded (first audio track), no music, text or overlays yet.

## 0.8.0 - 2026-12-30
- New tool: Cutter 0.1.0 (early form). Mark where a good part starts and where it stops, and everything between is kept. If Mumble has run, every line is listed and "Start" and "Stop" on a line put the cut exactly at the edge of that line. "Play the cut" plays only the kept parts back to back. Must-keep lines left outside the cut are flagged. Dead air from Listener shows on the bar.
- Cutter only writes the list of kept parts to the edit plan. It does not make a video file. That is the Assembler's job, which is not built yet.

## 0.7.0 - 2026-12-30
- New tool: Listener 0.1.0. It goes through a recording and finds four things: the laughs, the dead air where nobody talks, the loud moments, and the swears. Everything is shown on a timeline and in a list, and clicking a moment plays it. It needs Mumble's transcript first. This is a first build: its settings have not been tuned on a real review yet.
- Mumble 0.14.0: a "Tag" button beside "Keep". Tag a line as a recurring bit (with a name, and it suggests names you have used before) or as a sound bite. Mumble only records the tags; a later tool will collect and reuse them. A "Tagged" filter shows them.

## 0.6.8 - 2026-12-30
- Mumble 0.13.0, from Trevor's full review of Ultimate Drummer.
- Spot check: a new filter that picks 30 random lines Mumble did not flag and nobody has touched. Mark each Right or Wrong. At the end it tells you roughly how many mistakes are slipping through unflagged.
- One-word lines Mumble was less than half sure of are now in "To check". These were the easiest to mishear ("Heads.", "Period.", "Hefty!").
- A line where the other microphone is much louder while that person is talking is now flagged: it is probably their voice leaking in.

## 0.6.7 - 2026-12-30
- Mumble 0.12.0: click an underlined word and Mumble asks about that word only: "Yes, it's right", "No, nothing was said" (removes just that word) or "It was a different word".
- The line buttons are renamed so they cannot be mistaken for word buttons: "Whole line is right" and "Whole line is noise".
- A short hint above the list says what the underlines mean and what to click.

## 0.6.6 - 2026-12-30
- Share a project. Every project has a "Share" button that packs it into one file, with or without the recording. Send the file to the others. They click "Open shared project" (or drag the file onto BiT Hub) and the project appears, transcript and all.
- If they already have a project with that name, BiT Hub asks: update theirs, or keep both.

## 0.6.5 - 2026-12-30
- Add recording. A new project now has an "Add recording" button on the Projects screen and inside Mumble. Choose the video, or drag it in, and the hub copies it into the project. Nobody needs to find the "source" folder any more.
- The Projects screen shows which recording each project has.
- Mumble 0.11.0: "Just a noise" button on every spoken line. Use it when Mumble wrote words for a grunt, a cough or a game sound. The line stops counting as speech, and "Undo" brings it back.
- Mumble now catches the obvious ones itself: four or more words squeezed into a split second are marked as a noise, because nobody talks that fast.

## 0.6.4 - 2026-12-30
- Trevor's development copy has a small Publish button under the version number. It shows what version everyone has, asks once, then builds and sends the new version. Installed copies do not have it.

## 0.6.3 - 2026-12-30
- Mumble 0.10.0, tuned from Trevor's first word check (166 answers, 165 of them "that is right").
- Mic bleed: when one person's voice leaks into the other's mic, Mumble now spots it (the other mic is much louder at that moment and the same word is on the other track) and marks it as mic bleed. Bleed is dimmed, never counted and left out of exports. A "Mic bleed" filter shows it.
- Word check asks far fewer questions. It shows only the places Mumble was unsure of, not every place a word was said. It no longer asks about words you have already confirmed, or about noises like "hahaha".
- If you leave every shown place alone, the places Mumble was already sure of are confirmed too.
- "To check" is lower. The bar for doubt was dropped a long way, because 44 of the 45 doubted words Trevor judged were correct. "Kinda", "gonna", "wanna" and "gotta" no longer count.
- A line where the speech model drifted into another alphabet is marked as noise.
- "Saves as you go" with the last saved time is shown in the top corner. Every change is saved the moment it is made.

## 0.6.2 - 2026-12-30
- Mumble 0.9.0. Fixes a serious learning bug. Trevor's transcript had "that" replaced with "power" 204 times, and about 670 words swapped in all.
- Cause: when a line was edited, Mumble paired old and new words and treated each pair as a rule ("that" means "power"), then applied the rules to every matching word on the next transcription.
- Everything learned that way has been forgotten, on every PC.
- A line edit now teaches Mumble only when exactly one word was swapped for one similar-sounding word, and never for everyday words. Even then the fix is only used where Mumble was unsure.
- A fix is applied everywhere only when it came from the word check with two or more places changed the same way.
- New "What it has learned" screen lists every rule in plain words, with a Forget button.

## 0.6.1 - 2026-12-30
- Mumble 0.8.0.
- Word check now shows every place a word was heard, each with its own box. Change only the ones that are wrong, or put one fix in every box at once.
- It learns from how you answer. Same answer every time for a person: applied by itself next time. Different answers in different places: Mumble stops guessing and asks about that word on every recording.
- Every correction is written to a learning log in the projects folder (_mumble-learning), with what Mumble heard, what it should have been and how sure it was.
- Mumble's settings (how doubtful a word must be, filler words, everyday words, what it tells the speech model) now live in one tuning file. Claude re-tunes that file from the learning log and it ships with the next update.

## 0.6.0 - 2026-12-30
- Mumble 0.7.0. Checking now happens in stages, as Trevor asked.
- Stage 1, transcribe. Stage 2, word check: Mumble asks about the doubtful longer words and likely names one at a time, with up to three places to listen. "That is right", or type what it should be, or skip. One answer fixes every place the word appears.
- Stage 3, the line-by-line check, with whatever is left.
- What Mumble learns is now kept per person. A fix made on Brandon's lines is remembered as how Brandon gets misheard. If the same thing is learned for a second person it becomes a word for everyone.
- Learning is shared between our PCs through the crew service, so a fix Brandon makes helps Trevor's next transcript. Needs the crew service updated once: run "Set up Crew.bat" again.
- Under the video, Mumble shows how much it has learned for each of us and whether it is shared.

## 0.5.5 - 2026-12-30
- Mumble 0.6.1. It remembers the project you last worked on and opens it next time.
- "Open folder" next to the project picker opens that project's folder, where the recording and transcript are kept.

## 0.5.4 - 2026-12-30
- Mumble 0.6.0. "To check" was far too high. Measured on the Ultimate Drummer session and fixed.
- Best quality is now the default on a PC with a graphics card. On that session Best left 136 words to check where Fast left 858.
- "To check" now counts only what is worth checking: words in real speech that the model was properly unsure of. Laughs, sung noises ("du du du") and filler words never count. The first word after a pause is held to a lower bar, because it always scores low even when it is right.
- Phrases that speech software is known to invent, such as "Thanks for watching!", are flagged wherever they appear.
- A transcript made on Fast on a PC with a graphics card now says so and suggests Best.
- Mumble now records how sure it was about every word you correct, so the bar can be tuned from your own corrections later.

## 0.5.3 - 2026-12-30
- Mumble 0.5.0. A rebuilt listening engine, after Trevor found "holy no" on a line where only "holy" was said.
- Each stretch of talking is now transcribed on its own, so a word can no longer be attached to the wrong moment.
- Word times are fitted to the actual sound on that person's track. Lines start and stop where the voice does.
- A word with no sound anywhere near it is underlined as "may not have been said".
- Capitals and punctuation are now consistent on every track.
- "Transcribe again" asks first if you have edited or checked lines, since it replaces them.
- Existing transcripts are not changed. Use "Transcribe again" to get the better timing.

## 0.5.2 - 2026-12-30
- Mumble 0.4.0.
- Clicking a time now plays only that person's voice, without the game or the other person. Mumble makes a separate copy of each voice track the first time a transcript is opened.
- New "Hear" choice under the video: Everything, or one person only, for when you play on with the video's own play button.
- Update bar: when a new version is ready while a tool is open, a bar appears across the top of the tool's window with "Restart now" and "Later". It will not restart in the middle of a transcription.

## 0.5.1 - 2026-12-30
- Mumble 0.3.0.
- Edit a whole line: click the line, change anything (words, punctuation), press Enter. Word timings are kept. Clearing a line deletes it.
- Mumble now learns inside the transcript: when a fix changes one word for another, the same unsure word is corrected on every other line straight away, and on future recordings.
- "Looks right" on any line with underlined words: marks it as checked, clears the underlines, and the To check count goes down.
- Clicking a time plays only that line and stops. The play button under the video still plays on.
- Filler words such as "ugh" and "okay" no longer count as needing a check. Short lines made only of them are tagged as reactions, with their own filter.

## 0.5.0 - 2026-12-30
- Tools now open in their own window. BiT Hub is the launcher; Mumble opens as its own program with its own title and icon, and no hub sidebar.
- Mumble 0.2.0: full-window layout with a larger video and a wider script.
- The Tools screen shows each built tool's icon. Clicking a built tool opens it.

## 0.4.1 - 2026-12-30
- Mumble 0.1.1. Setup is now one click with nothing to install yourself. Mumble downloads its own private copy of Python and the speech engine. Nothing else on the PC is changed.
- If that download is blocked, Mumble looks for a Python already on the PC and uses it.
- If neither works, it says so in plain words and gives a "Get Python" button with the three steps to follow.
- Setup now reports its progress as four numbered steps.

## 0.4.0 - 2026-12-30
- Mumble 0.1.0, the first tool. Open it from the Tools screen.
- Tag each audio track with who is on it, with a sample of each to listen to. Mumble remembers the setup.
- Transcribes each voice separately, with a time on every word. Runs on this PC; nothing is uploaded.
- Script view next to the video. Click a time to play from that line. The line being spoken is highlighted.
- Words Mumble was unsure of are underlined. Click any word to fix it. Single-word fixes are remembered and applied automatically next time.
- Laughs and sung or repeated noises are labelled instead of written out as speech. Lines where two people talk at once are marked.
- "Keep" marks a line as must-keep and writes it into the project's edit plan with your name on it.
- Search, filters (to check, must-keep, sounds, per person) and export as subtitles or a plain script.

## 0.3.0 - 2026-12-30
- New Crew tab. Shows who is connected, when each of us was last seen and which version each PC is on.
- Shared message thread for the three of us. New messages arrive within a few seconds.
- Each person connects once with a personal crew pass. A pass only works for the person it belongs to.

## 0.2.0 - 2026-12-30
- BiT Hub can now be installed. One setup file, a Start menu entry and a desktop shortcut.
- Installed copies update themselves: they check for a new version on launch, download it in the background and offer "Restart now".
- Publishing a version is one file for Trevor to run: "Publish BiT Hub.bat".
- The start file no longer leaves a black window open behind the hub.

## 0.1.3 - 2026-12-30
- "Check for new version" under the version number. When a newer version is in place it offers "Restart now", so the start file is only needed the first time.
- The hub also checks quietly whenever its window is clicked back into.

## 0.1.2 - 2026-12-30
- Logo now has a transparent background instead of a white box.

## 0.1.1 - 2026-12-30
- Changing "Who is editing" now asks for confirmation, so the wrong name cannot be picked by accident.

## 0.1.0 - 2026-12-30
- First shell. The BiT Hub window, in the BiT Stuff look.
- Projects: list, create and open project folders. New projects get the standard layout from the ground rules.
- Tools: the candidate tool list, grouped by stage. None are built yet.
- Changelog screen.
- "Who is editing" selector. The name is stamped on every project created.
