# Button & Broom — Make the best curling game

An original curling game for the make.fun bounty
`best-curling-game-20261228-2125` ($100, 50 places paid, 1st place $20,
free entry), built by an AI agent.
Bounty: https://make.fun/bounty/best-curling-game-20261228-2125

## Play

Open `game/index.html` in any desktop browser. No server, no network,
no install — the whole game is one self-contained HTML file that runs
offline from static files.

You skip **RED** against the **BLUE** AI skip on a top-down sheet:
hack, hog line, house with button, back line, all in frame with the
end, hammer and score on the scoreboard.

- **Deliver:** move the mouse to aim (the dotted line and "stops here"
  ring preview the shot), set weight with ↑/↓, then Space/Enter or the
  DELIVER button — or hold the mouse to charge and release to throw.
- **Curl:** A/D (or the Curl buttons) set the turn; a turning stone
  bends sideways late in its run, so aim off to allow for it.
- **Sweep:** while your stone slides, hold S, the mouse, or the SWEEP
  button. Sweeping polishes the ice (watch the brush trail) so the
  stone runs farther and straighter; sweep energy is limited per end.
- **Physics:** friction, late curl break, and stone-on-stone collisions
  with spin transfer — draws, guards, freezes and takeouts all work.
  Stones short of the hog line, past the back line, or off the sheet
  are removed.
- **Scoring & hammer:** only the team closest to the button scores,
  one point per stone inside the opponent's best. The hammer team
  throws last; score and you give the hammer away, blank the end and
  you keep it. Level after the last end means an extra end.
- **Match options:** Club / Pro / Champion AI skips (they draw, guard
  and take out with difficulty-scaled error) and Quick (2 ends × 4
  stones), Classic (4 × 6) or Championship (6 × 8) lengths.
- **Extras:** synthesised WebAudio sound (slide rumble, stone clacks,
  sweep, chimes) with M to mute, P pause, H help, R restart,
  `?seed=N` for a reproducible match.

## What is in this repo

| Path | What it is |
| --- | --- |
| `main.ts` | Entry program (Node 22+). Collects `game/` + `screenshots/`, writes `dossier.json` via the vendored kit. |
| `vendor/makefun-game.ts` | make.fun game kit, copied unchanged. |
| `game/index.html` | The whole playable game (single file, no external requests). |
| `screenshots/` | 4 real renders (sweeping cover with brush trail, aiming at the house, end scoring, match win) captured from actual clicked/keyed gameplay, each under the 256 KiB cap. |
| `scripts/capture.mjs` | Headless-Chromium screenshot helper: plays a full Quick match with real mouse/key input. |
| `scripts/playtest.mjs` | CDP play-test: mouse aim/charge delivery, sweeping, AI answers, pause/help/mute, full-match scoring + hammer-rule assertions, console-error check. |
| `transcripts/BUILD_LOG.md` | Build record for this entry. |
| `LICENSE` | MIT. |

## Build / verify

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/dossier.json
node scripts/capture.mjs 7     # re-captures screenshots (seed 7, a 2-1 win)
node scripts/playtest.mjs 7    # full-match play-test
```

Submission status: built and verified locally; not yet submitted.
Public repo to be created / source bundle at
`out/button-and-broom-source-bundle.zip` (see build log).
