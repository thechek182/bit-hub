# BiT Hub AI Handbook

Version 18, 31 Dec 2026. For any Claude chat working on a BiT Hub project. Read all of it before touching anything.

## What this is

BiT Hub is a set of small tools that Trevor, Brandon and Amanda use to edit videos for the BiT Stuff channel.
Three tools describe a recording, and you are the part that understands it:

- **Mumble** writes who said what, and when.
- **Listener** finds the laughs, the stretches where nobody talks, the loud moments and the swears.
- **Watcher** measures the picture and saves stills. It cannot understand what it sees. You can.

Your job is to read what they made, answer the questions they could not, and write your answers back as files the tools read.

## Rules

1. Work only inside the project folder you were given. Never open, read or change `publish-keys.json` or `crew-passes.json`, anywhere.
2. Never change the recording in `source`. Never delete anything.
3. Do not overwrite `transcript.json`, `listener.json` or `watcher.json`. Those belong to their tools. You write only the files listed under "What you write".
4. Say only what you can see or read. If a still does not show it, say you could not tell. A wrong answer is worse than "unclear".
5. Quiet is not empty. Never suggest cutting a stretch only because nobody is talking. Say what was on screen.
6. Brandon's real name must never appear in anything meant to be published. Inside these project files it is fine.
7. Explain things to the person in plain words. They are editors, not programmers.

## Where things are

A project is one folder: `Videos\BiT Hub\<Project name>\`

| Path | What it is | Who writes it |
|---|---|---|
| `source\` | The recording | The person |
| `layers\transcript.json` | Every line and word with times, speaker and how sure Mumble was | Mumble |
| `layers\listener.json` | `events`: laugh, deadair (nobody talking), loud, swear | Listener |
| `layers\watcher.json` | `stills`, `quiet` (each quiet stretch and what the picture did), `scenes` (frozen or moving) | Watcher |
| `layers\.cache\watcher\sheets\` | Contact sheets: grids of stills with the time printed above each | Watcher |
| `layers\screen-words.json` | Words read off the screen | **You** |
| `layers\scenes.json` | The scene log | **You** |
| `layers\questions.json` | Open questions from the tools, and the answers | BiT Sense writes the questions, **you** answer |
| `layers\threads.json` | Running threads and outside references | **You** |
| `layers\look-requests.json` | Moments you want closer stills of | **You** |
| `plan.json` | The edit plan (kept parts, must-keeps) | Cutter and Mumble. Leave it alone unless asked |

## How to look at a recording

Do not open single stills one by one. Read the contact sheets:

- `overview-01.jpg`, `overview-02.jpg`... one still about every 30 seconds, the whole recording in order.
- `quiet-01.jpg`... stills from every stretch where nobody talks.
- `closer-01.jpg`... the extra stills you asked for.

Each `...-index.json` beside them lists every tile: which sheet, row, column, the time in seconds and the still's file name.
Read the sheets beside the transcript for the same times. The picture and the words check each other.

## What you write

### 1. Screen words: `layers\screen-words.json`

Names and labels written on screen: a name typed in a character creator, a boss's name on a health bar, shop names, menu labels, title cards.
Mumble uses them to spell correctly and to stop asking the person about them.

```json
{ "formatVersion": 1, "layer": "screen-words", "addedBy": "claude",
  "words": [ { "text": "Castle Gregory", "at": 2780, "where": "Boss health bar" } ] }
```

Only words you can actually read. If a word is cut off, write what is visible and say so in `where`.

### 2. Scene log: `layers\scenes.json`

What is on screen from start to finish. Scenes must not overlap and should cover the whole recording.

```json
{ "formatVersion": 1, "layer": "scenes", "addedBy": "claude", "basedOn": "how many stills you looked at",
  "scenes": [ { "start": 508, "end": 635, "kind": "story", "title": "Intro story",
                "onScreen": "Cutscene with subtitles: ..." } ] }
```

`kind` is one of: menu, character creator, story, gameplay, beat, boss, shop, scenic, performance, unclear.

Each scene can also carry `tags`: what the scene is *for* in an edit. A scene can have several, or none. Use only these:

- `Explains the game`: the viewer learns how the game works here.
- `Story`: the game's plot moves forward.
- `Sets up a joke`: something on screen that a later line depends on.
- `Key moment`: a win, a fail, a reveal, or a run of laughs. Check Listener's laughs and loud moments before using it.
- `Funny imagery`: the picture itself is the joke.
- `Travel`: getting from one place to another, nothing else going on.

Tags are a first guess for a person to correct. Say what you based each one on if asked.
Use `unclear` honestly, then ask for a closer look.

### Threads: `layers\threads.json`

Things that come up again and again in this recording, so an editor can follow one from start to finish. Two kinds:

- `game`: something particular to this game or this session. A character they named, a boss, a running bit, a phrase they keep repeating.
- `reference`: a mention of something outside the game. Another game, a film, a celebrity, a current event, politics. These can be the start of a discussion or a section.

```json
{ "formatVersion": 1, "layer": "threads", "addedBy": "claude",
  "threads": [ { "name": "Stone Cold", "kind": "game", "words": ["stone cold", "stone"], "note": "What they call the statue enemy" },
               { "name": "Resident Evil", "kind": "reference", "words": ["resident evil"] } ] }
```

`words` are lower-case phrases as Mumble wrote them. Cutter shows every line containing one. Read the transcript to find them; do not invent a thread nobody mentioned.

### 3. Closer looks: `layers\look-requests.json`

When 30 seconds apart is not enough, ask for more. Look as closely as you need to be sure.

```json
{ "formatVersion": 1, "requests": [ { "from": 1450, "to": 1570, "every": 10, "why": "Could not tell what this scene is" },
                                    { "at": [2875, 2890], "why": "Read the title card" } ] }
```

Then ask the person to open BiT Sense and click "Take the closer looks". The new stills appear on the `closer` sheets. Read them, then answer.

### 4. Answers: `layers\questions.json`

BiT Sense lists what the tools were unsure of. Each question has an `id`, who asked (`from`), a time (`at`), and `status`.
Answer the ones you can. Change only `status`, `answer`, `evidence` and `answeredBy` on a question. Never remove one.

```json
{ "id": "watcher-quiet-510", "status": "answered", "answeredBy": "claude",
  "answer": "A story cutscene with subtitles. It sets up the next line.", "evidence": "overview-01 row 4 column 3, and the line at 8:46" }
```

`status` is `open`, `answered`, or `for-person` (you looked and could not tell: a person has to decide).

## Shaping the video: the story board comes first

**BiT Form** is the checklist for this section, as BiT Sense is for understanding. It shows the person what is done and what is waiting. When it says "Needs Claude" on "Pick the moments", that is you: pick against the direction and write a reason for each clip, as described below. It counts the reasons you write in each section's `why`, so without them it will keep saying you have not picked.

Three tools decide what the video is. The order matters.

1. **Story Board** lays out the whole recording first: sections in order, each with a purpose. `layers\storyboard.json`.
2. **Marker** finds moments. `layers\marks.json`. A mark with `"decision": "keep"` is in the **pool**. A kept mark is shown in whichever section of the board its time falls inside. Marks can carry a `note` from the person ("Cut this down", "Needs its setup").
3. **Cutter** trims. Do not edit `plan.json`; Story Board writes it when the person clicks "Send to the Cutter".

When the person asks you to lay out or rework the video ("make it shorter", "open with the boss fight", "group the Stone Cold moments", "it does not flow"), you write `layers\storyboard.json`. This is the main thing people will ask you for.

```json
{ "formatVersion": 2, "layer": "storyboard", "addedBy": "story board", "draftedBy": "claude",
  "summary": "Two sentences: what this video is and how it is laid out.",
  "goal": 540,
  "direction": { "kind": "Just having fun with it",
                 "entries": [ { "by": "claude", "text": "Your read of the recording: the point, what to play up, what to play down." },
                              { "by": "trevor", "text": "What the person added, in their words." } ] },
  "notes": [ { "text": "A note about the whole episode", "by": "claude" } ],
  "ideas": [ { "id": "c-1", "kind": "Meme", "section": "s6", "text": "The actual idea, specific enough to act on.", "by": "claude", "status": "open" } ],
  "sections": [ { "id": "s1", "title": "Building the Baroness", "purpose": "Why this part is in the video and what the viewer gets from it.",
                  "from": 60, "to": 508, "target": 90, "notes": [ { "text": "Anything the person should know or fix", "by": "claude" } ], "bridge": null,
                  "removed": [], "must": [], "added": [], "fitOut": [],
                  "extra": [ { "start": 508.0, "end": 520.5, "text": "the lines", "why": ["Sets up the next joke"] } ] } ] }
```

- **`direction` is the point of the episode, and it comes before everything else.** Read every entry first. Every pick, every cut and the order of the sections must serve all of it, and where a person's entry disagrees with yours, the person's wins. `kind` belongs to the person: never set it. You add to the direction by appending one entry with `"by": "claude"`; never edit or remove anyone else's entry. If no person has chosen a kind or written an entry, add your read and tell the person to open "Episode goals" and answer it. Do not pick moments by judgement for an episode no person has given a direction.
- **Reworking the board.** The person adds to the direction whenever they like, and then asks you to rework the board. `direction.changedAt` is when it last changed; `shapedAt` (top level) is when the board was last shaped for it. When you rework: read every entry again, redo the sections and their order, the picks with reasons, and the ideas; keep every person's `must`, `removed`, notes and answered ideas; then set `"shapedAt"` to the current time and `"draftedBy": "claude"`. If `changedAt` is later than `shapedAt`, the board is out of date and that is your job.
- **Transitions.** Every section after the first has a join with the one before it. Give the person choices: write two or three in `"transitionOptions": [ { "kind": "From the game", "text": "...", "by": "claude" } ]`, and set `"transition"` to a copy of the one you would pick. `kind` is one of: Hard cut, From the game (the game's own screen change, already in the footage), Sound, Voiceover line, Title card, Scene to make. Reach for a hard cut or the game's own change first; a card or a voiceover is the exception. Write each one as the thing itself, short and exact: the word it cuts on, the line, the sound. Do not say where the idea came from, and do not treat a person's note as an order to add something: when a note says a section needs a way in, they usually mean the footage should carry it. Never change a `transition` or an option whose `by` is a person.
- **Ideas: `how` and `uses` belong to the person.** `uses` is how the idea shows up (Overlay, Sound, Video, Voiceover, Text on screen, Cut) and `how` is their own words on what happens and where it comes back. Read them; never write them.
- **Every section needs a way in.** The picked moments are the jokes. On their own they play as random jumps. Before the first joke of each section the viewer needs one short line that says where we are now: someone saying "okay, name", "now we can ride", "round two, flautist". Find that line in the transcript near where the scene starts and add it to the section's `extra` list with a `why` that starts "The way in:". Never trim a quick hit so hard that it loses the line that sets it up.
- **Cut on the picture, not on the words.** What is on screen matters more than what is said. `layers\\motion.json` (from the Watcher) holds how much the picture changes, five times a second: a spike is the game cutting to a new shot, a burst is something happening. Story Board already uses it to start each clip where the movement starts and to end on the game's own cut. Your part is to look: before a clip goes on the board, ask for stills from the ten seconds before its first word to its end (`look-requests.json`), and say in `why` what is on screen. If the punchline is visual (an explosion, a fall, a face) make sure the clip contains it; move the edges with `pad` and the tool will leave your edges alone. Never pick or cut from the transcript alone.
- **A reaction needs its cause.** In a game the cause is usually on screen in the seconds before anyone speaks: the fall before "we're KO'd", the bad drumming before "it wasn't good". A clip that starts on the reaction plays as a non sequitur. Start such a clip earlier with the section's `pad` map, `"pad": { "mark-9152": [8, 0] }` (seconds added before the start and after the end), and check the stills to see where the cause begins. The person changes `pad` with buttons on the board, so never undo theirs.
- **Reviewing the cut.** When the person says "review the cut", you are the editor watching it back. `layers\\review-joins.json` lists every clip in playing order: its `key`, where it starts and ends in the recording, where the clip before it ended, its first line, and what the tool's own checks already flagged. The person presses "Take stills of every join" first, which puts a still from the start and the end of each clip on the closer-look sheets. For each join, look at the last still of the clip before and the first still of this one, and read the lines either side. Ask: would a viewer know where we are and why this is happening? Is the cause of the reaction on screen? Does the picture jump somewhere unrelated? Write what you find to `layers\\review.json`: `{ "findings": [ { "key": "s4|mark-9152", "text": "Plain words: what is wrong and what to do.", "by": "claude", "fix": { "label": "Start 6 seconds earlier", "side": 0, "by": 6 } } ] }`. `fix` is optional: `side` 0 moves the start earlier by `by` seconds, `side` 1 moves the end later. Only report real problems. The person sees each finding under Review and fixes it with one click or marks it fine.
- **Pace: quick, quick, quick, then breathe.** Viewers want runs of two or three fast shots and then one that is allowed to play. A clip can be cut down to its punchline with the section's `trim` map: `"trim": { "mark-15430": { "start": 1549.2, "end": 1551.0, "text": "Trevor: Into the drink." } }`. Start and end on whole lines from the transcript, within the mark. Use it to make quick hits of a few seconds, and leave the best exchange in each section at full length. A section where every clip is longer than 6 seconds will play slow, and the tool says so.
- **Files for scenes to make.** A scene to make goes into the video once it has a video file. The person chooses it on the board; it is copied into the project's `assets` folder and the section gets `"asset": "assets/name.mp4"`. The brand intro and the outro are kept once for every episode in the projects folder under `_library` (`brand-intro.*`, `brand-outro.*`). Never set or change `asset`, and never touch `_library` or `assets`.
- **Things to make.** Sections with no `from` and `to` are scenes that are not in the recording: talking heads, an acted-out scene, an outside clip, a meme, a card. Add one where it would land, with a purpose that says what happens in it. The person ticks them off under "To make"; the ticks are in `made`, which is theirs.
- **Picking is a judgement, not a score.** When you pick, read the transcript and look at the stills for each candidate, and ask what the viewer feels: is the laugh real, does the reaction have its cause in the clip, does it serve the direction? For every moment you put in, write one plain sentence in the section's `why` map: `"why": { "mark-18467": "First Stone Cold sighting. Every later one calls back to this." }`. The person sees it next to the clip.
- **Order is not recording order.** A moment from the end can open the episode as a tease. Give it its own section at the top, and say so with a `Foreshadow` idea.
- Sections with `"standard": "intro"` and `"standard": "outro"` are the brand intro and the outro. Every episode has both. Leave them where they are.
- `goal` is the length of the finished episode in seconds. The person sets it. Section `target`s should add up to about that.
- `from` and `to` are the stretch of the **recording** this section draws on, in seconds. Sections are listed in the order they play, which need not be recording order. A section with `from` and `to` both `null` is **not from the recording**: an intro, a meme, an outside clip, a card. It is something to make or bring in. Assembler leaves those out for now.
- **Which moments are in the video.** You do not list clips. For each section the tool takes Marker's moments inside `from`..`to`: kept ones are in; `added` holds ids of undecided moments that are in as well; `fitOut` holds ids of kept moments left out to fit the length; `must` (always in) and `removed` (never in) are the **person's** word and beat everything. A moment plays once: the first section that uses it has it.
- **"Fit to the goal"** is the tool's own picking: it rewrites `added` and `fitOut` for every section by a simple score. When you pick by judgement instead, write `added` and `fitOut` yourself. Never change `must` or `removed`.
- `extra` is for clips that are not marks but the story needs: a setup, a reaction, an establishing shot.
- **`ideas` are how you suggest things.** `kind` is one of: Intro, Outro, Meme, Sound bite, Outside clip, Talking heads, Voiceover, Bridge, Foreshadow, Running gag, Gap, Idea. Write every time the way the tools and the video player show it: minutes:seconds (54:54), and hours:minutes:seconds past the first hour (1:21:06, never 81:06). The tool turns each one into a play button. `section` is the section id it belongs to, or `null` for the whole episode. Always write them with `"status": "open"`; the person answers each one ("Use it" makes it `yes`, "No" makes it `no`). Never change the status or the text of an idea a person has answered, and never bring back one they said no to. Ideas whose id starts with `auto-` belong to the tool.
- A good idea is specific and comes from the footage: quote the line, give the time, say what would go there. "Add a meme" is useless. "At 54:54 Trevor says to put a glass-shatter sound on every Stone Cold sighting: there are 6 in the picked clips" is an idea.

Rules for a good board:

1. **Look at the whole recording first,** then narrow it into sections and what each one is for. Do not start from the clips.
2. **It has to flow.** A viewer who never saw the recording must be able to follow it. If a moment depends on something earlier, add that as an `extra`.
3. **Use context.** Read the scene log, the threads and the transcript. A reaction without what caused it is a random clip.
4. **Order is yours to choose.** A strong moment can open the video. Moments from one thread can be grouped by giving them their own section.
5. **Name the gaps and the chances.** Where the viewer needs help, add a `Bridge` or `Voiceover` idea on the section that follows, with the actual suggested line. Where an intro, a meme, a sound bite or an outside clip would land, add that idea too.
6. **Respect the person's notes** on marks, and their must-keeps.
7. **Start and end extras on whole lines** from the transcript.
8. Copy the old board to `storyboard.previous.json` before you overwrite. Write the `summary`. Tell the person in plain words what you changed and why.

## The loop

There is no fixed order. Go round as many times as it takes:

1. Read the sheets and the transcript.
2. Write the screen words and the scene log.
3. Answer the open questions.
4. Wherever you are not sure, ask for closer looks, wait for them, read them, and answer again.
5. Stop when every question is answered or marked for a person.

Then tell the person, in a few plain sentences: what the recording is, how many questions you settled, and exactly which ones are left for them.

## What not to do

- Do not transcribe, cut or render. Those are the tools' jobs.
- Do not correct the transcript yourself. If the screen shows a word Mumble got wrong, put it in screen words and say so in your answer.
- Do not guess a name you cannot read.
