# BiT Hub - Ground Rules

Draft 0.1 - 2026-12-30 - for Trevor to approve or change before any tool is built.

These are the rules every tool follows, so that tool 31 fits without touching the first 30.

## 1. What BiT Hub is

One installed Windows app. Each tool is a separate module inside it, built and changed
one at a time, with one job. Tools share one video player, one look, one updater.

## 2. How it is built

- **Shell and every tool screen:** HTML, CSS and JavaScript inside an Electron window.
  Same skills as the DFS tools, but as a real installed app.
- **Heavy work (cutting, rendering, transcription, frame analysis):** a local engine
  the shell starts in the background. ffmpeg for video, Python for transcription and analysis,
  Blender for 3D assets.
- **Nothing heavy runs in the cloud.** Footage never leaves the PC.

## 3. A tool's contract

Every tool must have all of these, or it is not finished:

1. **One job**, stated in one sentence.
2. **Two doors.** A screen for a person, and a command Claude can run that does exactly
   the same thing with a settings file. Same code underneath.
3. **Reads and writes the edit plan** (section 5). It never renders video on its own,
   except the Assembler.
4. **A name, an icon and a version number.**
5. **A changelog entry** for every change. Version bumps on every change.
6. **Its own folder** under `tools/`, so it can be changed without touching another tool.

## 4. A project (one video)

Lives on one person's PC. Never synced.

```
My Video/
  project.json      who owns it, which profile, which recording
  source/           the raw recording (or a pointer to where it is)
  layers/           what the tools learned: transcript, screen log, audio events, markers
  plan.json         the edit plan
  decisions.json    every keep, kill and rejection, with who made it
  renders/          finished output
```

## 5. The edit plan

One file, `plan.json`. Tools add instructions to it. The video is rendered once, at the end,
from the original recording. Nothing is ever cut from an already-rendered file.

Every instruction records what it is, where it applies, and who or what added it:

```json
{
  "id": "seg-014",
  "type": "keep",
  "start": 250.0,
  "end": 272.4,
  "added_by": "picker",
  "decided_by": "trevor",
  "reason": "the falling-through-the-floor bit"
}
```

Other instruction types follow the same shape: `overlay`, `text`, `sound`, `music`,
`colour`, `caption`, `reframe`. Times are always seconds from the start of the original recording.

## 6. The attribution rule

**Nothing is saved without a name on it.** Every decision, reason, asset and voice sample
records who it came from: `trevor`, `brandon`, `amanda`, or the tool that proposed it.
This cannot be added later, so it applies from the first recording.

## 7. The library (shared by everyone)

The only thing the hub syncs between machines. Small files only.

```
library/
  assets/<name>/    recipe.json, source files, previews, exports
  styles/           fonts, colours, text styles
  sounds/           sound effects and cue groups
  profiles/         taste and voice, one per person
```

An asset is a **recipe**, not just a file. `recipe.json` says how it is made (which
source file, which settings, which words) so it can be remade with different text or colour.
"Our Chrome text" is a recipe.

## 8. Learning

- The learning lives in BiT Hub files, not in Claude. It can be read and corrected.
- Every tool that proposes something reads the taste and voice profiles first.
- Rejecting a proposal is one click. A typed reason is optional.
- The hub reports, per video, what share of proposals were kept.

## 9. Look and standards

- BiT Stuff art style throughout. Dark interface.
- Complete files, never patches. No fabricated data or placeholder results shown as real.
- Table columns centred, headers and cells.

## 10. Where things live

| What | Where |
|---|---|
| Code | GitHub, private: thechek182/bit-hub |
| Installer and updates | Cloudflare storage |
| Library | Cloudflare storage |
| Footage and finished videos | Google Drive, shared by hand |
| Projects | Each person's PC |

## Open questions for Trevor

1. Is Electron acceptable as the app shell? It needs Node.js installed on the dev PC only.
2. Where do projects live by default: `Videos\BiT Hub\`?
3. Names used for attribution: `trevor`, `brandon`, `amanda`, or channel handles?
