# BiT Hub AI Handbook

Version 4, 31 Dec 2026. For any Claude chat working on a BiT Hub project. Read all of it before touching anything.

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

## Shaping the video: the pool and the story board

Three tools decide what the video is. Understand the difference before changing anything.

- **Marker** finds moments. `layers\marks.json` lists them. A mark with `"decision": "keep"` is in the **pool**: good material, not yet a video. Marks can carry a `note` from the person ("Cut this down", "Needs its setup").
- **Story Board** turns the pool into a video. `layers\storyboard.json` is sections in order, each with clips.
- **Cutter** trims. Do not edit `plan.json`; Story Board writes it when the person clicks "Send to the Cutter".

When the person asks you to rework the video ("make it shorter", "open with the boss fight", "group the Stone Cold moments", "it does not flow"), you rewrite `layers\storyboard.json`. This is the main thing people will ask you for.

```json
{ "formatVersion": 1, "layer": "storyboard", "addedBy": "story board", "draftedBy": "claude",
  "summary": "Two sentences: what this video is and how it is laid out.",
  "sections": [ { "id": "s1", "title": "Meet the Baroness", "notes": ["Why this is here, or what to fix"], "bridge": null,
                  "clips": [ { "mark": "mark-2130", "start": 213.0, "end": 271.4, "why": ["6 laughs close together"], "note": null, "text": "the lines" } ] } ] }
```

Rules for a good board:

1. **It has to flow.** A viewer who never saw the recording must be able to follow it. If a clip depends on something earlier, put that earlier moment in, even if it is not in the pool. You may add a clip that is not a mark: leave `mark` as null and say why in the section's `notes`.
2. **Use context.** Read the scene log, the threads and the transcript around every clip. A reaction without what caused it is a random clip.
3. **Order is yours to choose.** Recording order is the default, not a rule. A strong moment can open the video. Moments from one thread can be grouped.
4. **Name the gaps.** Where the viewer needs help, set `bridge` on the section that follows: a line of voiceover, a title card, a cut to a reaction. Write the actual suggested line.
5. **Respect the person's notes** on marks, and their must-keeps.
6. **Start and end clips on whole lines** from the transcript, so no word is clipped.
7. Set `"draftedBy": "claude"`, write the `summary`, and tell the person in plain words what you changed and why. The old board is theirs: copy it to `storyboard.previous.json` before you overwrite.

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
