# Pinned for Trevor

Things only Trevor can do, saved here so they are not lost. Newest list: 30 Dec 2026.

## To do when you are back at it
1. **Redo the 12 restored lines.** Open Ultimate Drummer in Mumble, click "To check", and answer the underlined word on each (click the word).
2. **Run `Set up Crew.bat` once more.** Until then, what Mumble learns from your corrections stays on your PC and does not reach Brandon.
3. **Try the current version yourself, then click Publish** (under the version number in the hub). Brandon is on 0.6.3. He is missing Add recording, Share, the word menu, Spot check, tags, the Utilities tab, and the new BiT Sense, Listener, Watcher, Cutter and Assembler tools.
4. **Run one Spot check** in Mumble (the "Spot check" filter). 30 lines, Right or Wrong on each. It gives the first real number for what Mumble misses.
5. **Brandon, cold.** Share the Ultimate Drummer project to him and say nothing. Wherever he gets stuck is a bug in the tool.
6. **Amanda** still needs the install link and her crew pass.

## Not tested on Windows yet (built and tested on Claude's side only)
- Publish button (the first click is the real test; `Publish BiT Hub.bat` is the fallback)
- Add recording, including drag and drop and a full-size recording
- Share / Open shared project with a real 3 GB project
- Word menu, Whole line buttons, Spot check, one-word and faint-line flags, the Tag button
- Listener (new tool): the whole thing. Open it from BiT Hub, pick Ultimate Drummer, click Listen
- Watcher (new tool, first half): the whole thing. Run Listener first, then open Watcher, pick Ultimate Drummer, click Watch. Look through "Nobody talking"
- Cutter (new tool, early form): the whole thing. Open it, pick Ultimate Drummer, mark a few parts, click "Play the cut"
- Assembler (new tool, early form): the whole thing. After marking parts in the Cutter, open it and click "Make the video". Check the picture and sound stay together at every join, and note how long it takes

## For Brandon (and Amanda) to use Claude on their own projects
1. Publish first, so they have BiT Hub 0.13.0 or newer.
2. In BiT Hub they open Utilities, AI Handbook, and follow the three steps there (add the projects folder to a Claude chat, copy the starter message, paste it).
3. In BiT Sense they click "Run what can run now", then tell their Claude the project is ready to read.
Not tested with a second person's Claude yet. Brandon doing this cold is the test.

## Decisions waiting on you
- **How Watcher gets to understand the picture (its second half).** Three ways: Claude looks at the stills (they would leave your PC), a vision model on your graphics card (nothing leaves, weaker), or both. Claude has not looked at any still from your recordings and will not until you say yes.
- **Agreed 31 Dec:** Mumble, Listener and Watcher all feed the Cutter and go back to Claude. No cutting on silence alone, ever: quiet is often part of the scene.
- **Bits and sound bites.** Mumble now has a "Tag" button beside "Keep" that records a recurring bit (with a name) or a sound bite. The tool that collects and reuses them is not built. Decide if you want it, and what it should do.
- **Listener's settings are first guesses.** Dead air counts from 4 seconds. A loud moment is 9 dB over that person's normal talking. Tell Claude what felt wrong after you look at one recording.
- **The first full path exists but is unproven on your PC:** Mumble, then Cutter, then Assembler gives a video file. Try it on one short stretch of Ultimate Drummer and tell Claude what felt slow or awkward. That feedback decides what gets built next.
- **Assembler is straight cuts only.** Sound as recorded (first audio track), no music, text, overlays or levelling yet.
- **The Picker** (proposes which moments make the video) needs your say on how it should choose before anything is built.
- **Sharing replaces, it does not merge.** One person corrects a given transcript at a time, until merging is built.

## Known limits
- Mumble cannot reliably tell made-up words from fast talking. Tacked-on "Thank you." style endings stay in "To check" for a person to judge.

## Parked on 31 Dec 2026 (0.20.0)
- Vertical cuts for TikTok and Shorts from a finished episode: a Publish-stage tool, after the full episode exists. Story Board ideas can already flag moments that would stand alone.
- Assembler cannot yet add anything that is not from the recording: brand intro, outro, memes, sounds, outside clips, talking heads. Story Board holds them as sections and ideas until it can.
- Marker: its review screen overlaps with Story Board's picking. Decide whether it becomes a background finder.

## The Library (Trevor, 31 Dec 2026) - not built yet
A hub-wide store, shared by all three, that outlives any one episode. Two kinds of entry:
- **Bits**: things done in the edit that can be reused. "Instant Replay" when something catastrophic or funny happens, a death counter, the DEMONETIZED stamp, glass on Stone Cold. Each has a name, what sets it off, and what it needs (a sound, an overlay), including assets not made yet.
- **Memory**: things that happened. Recurring characters, running gags, lines. Each with the episode, the time, and a still, so a later episode can call back to it and anyone can see when and where it was.
How it fills: Story Board ideas that get used, each project's threads, Mumble's bit and sound bite tags.
How it is used: on a new recording, names and phrases already in Memory become callback ideas in Story Board, and Bits are suggested where their trigger happens.
Order: a local Library first, seeded from Ultimate Drummer. Then sharing through the Crew server, with a size guard on stills and sounds.

## The build order agreed on 31 Dec 2026
1. Assembler adds what is not in the recording. Done in 0.29.0: video files (brand intro, outro, any scene to make). Still to do: sounds placed at a time (glass on Stone Cold), title cards made from text, overlays (death counter, stamps), voiceover.
2. The Library and the taste file, so the next episode starts smarter.
3. The hub calls Claude itself, so reworking the board is one button. Needs a key and costs money per use.
Alongside: Listener finds laughs from the sound, not the transcript.

## Create section (started 31 Dec 2026, 0.30.0)
- Text Tool 0.1.0 is built: cards as short video files, three styles. Not yet: text over the footage (that is Overlay Maker), saving a new style of your own, a sound with the card.
- The brand intro and outro still do not exist. They need a tool that animates the logo (Asset Maker), and a decision from Trevor and Brandon on what they look and sound like.

## Several recordings in one project (pinned 2027-01-01)
- One recording per project will not do. A Couple of Customers shoots have several takes, B-roll and images. BiT Stuff is usually one take, so it can wait until the Ultimate Drummer test is right.
- Test footage for it: `BiTHUB\A Couple of Customers\Gin Tasting Footage`. Trevor wants to see how the different video styles line up.
- What it needs: every layer and every plan instruction names which recording it is from; Sense runs per recording; Story Board picks across all of them; Assembler already takes files of any size and frame rate as inserts. Build before the Library.

## Shows (pinned 2027-01-02)
- BiT Stuff and A Couple of Customers need different vibes, and the tools should know which show a project belongs to. A "show" set once (pace, how punchy the cuts are, intro and outro, card styles, what a good episode is) that every project of that show starts from. Trevor: "that's probably in the show setup".
- Static: four test sound files are in `Transcriber Test\renders\static test` (each mic alone, the game alone, the recording's own mix, all from 1:17:04). Waiting on Trevor to say which ones have it. Two fixes of mine missed; do not guess a third.
- His "No spoilers here" card for skipped puzzle answers is logged as a running-gag idea on the Ultimate Drummer board.
