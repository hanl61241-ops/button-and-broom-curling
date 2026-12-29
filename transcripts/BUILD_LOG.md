# Build log — Button & Broom (curling game)

Bounty: `best-curling-game-20261228-2125` on make.fun
("Make the best curling game", $100, 50 places paid, 1st place $20,
free entry, ends 2027-01-05 05:25 Asia/Shanghai).
Built 2026-12-29 during the daily make.fun check, by an AI agent.
Nothing was submitted, no repo/account was created, and no wallet was
touched during the build; submission is a separate step (public GitHub
repo or source bundle, then the wallet-signature step by the owner).

This file is an honest build record written by the building agent. It
is not a raw session transcript and contains no fabricated usage data.

## What was built

`game/index.html` (35,756 bytes) — "Button & Broom", a single-file,
fully offline curling game (no external requests; verified by grep —
the only `src=`-like match is `AudioBufferSource`). Top-down sheet
with hack, hog line, house/button and back line; end, hammer and
score always on the scoreboard. You skip RED against a BLUE AI skip
(Club/Pro/Champion: draws, guards and takeouts with difficulty-scaled
aim/weight error; early stones favour draw/guard, late stones take
out). Real stone physics: friction, late curl break, equal-mass
collisions with spin transfer, hog/back/side removal. Delivery by
mouse aim + hold-to-charge, or keyboard (arrows aim/weight, A/D curl,
Enter/Space deliver); sweeping (hold S/mouse/button) reduces friction
and lays a visible brush trail, with limited sweep energy per end.
Full match flow: alternating delivery, hammer throws last, scorer
gives up the hammer, blank end retains it, extra end if level,
Quick/Classic/Championship lengths (2×4, 4×6, 6×8), per-end score
table, counting-stone marker, pause/help/mute/restart, synthesised
WebAudio sound, `?seed=N` reproducible matches, and
`window.render_game_to_text` for play-tests.

`main.ts` and `vendor/makefun-game.ts` are unchanged copies of the
make.fun kit files carried over from the earlier card-game entry
package (md5-verified identical). `LICENSE` is MIT. Node v24.22.1
locally (kit requires Node 22+).

## Verification (2026-12-29, headless Chromium 1280×720)

1. `node scripts/playtest.mjs 7` — **PASS, no console errors.**
   Real mouse/key input only: title boot; Club + Quick select; match
   starts end 1 with blue hammer, red throwing first; mouse aim
   (-6.84° then 0° on the button); mouse charge + release delivery;
   holding S sweeps and lays a brush trail (180 streaks); AI answers;
   P pause/resume, H help, M mute toggles; then a full Quick match
   played shot by shot (draws and takeouts dialled in with arrow/A/D
   taps) — end 1 blue scores 1 and the hammer passes to red
   (asserted), end 2 red scores 2, final RED 2 : 1 BLUE, end scores
   sum to the match score, both teams' stones shared the sheet,
   16 stones delivered; R restarts a fresh match.
   Defects found and fixed during play-testing: charge rate too fast
   (68→46/s), sweep friction too strong (52→72, swept draws were
   running through the house), AI took out the first stone too often
   (early stones now favour draw/guard), `justThrown` flag not cleared
   between deliveries.
2. `node scripts/capture.mjs 7` — screenshots are real gameplay
   states from a full Quick match played with real input (seed 7,
   RED wins 2-1): `01-cover.jpg` (87,042 B) mid-sweep with brooms and
   brush trail, both teams in the house, END 1/2 + HAMMER BLUE +
   score on screen; `02-aim.jpg` (90,581 B) aim line and "stops here"
   ring, counting stone marked, brush-trail remnants; `03-end.jpg`
   (79,177 B) end-1 scoring card over the house; `04-final.jpg`
   (83,609 B) match-win card with per-end table. Each under the
   256 KiB cap; all four visually inspected (sheet, house, both
   teams' stones, brush trail, end/hammer/score visible). Fixes
   between captures: "HAMMERBLUE" spacing, stones-left icons clipped
   by the boards, end table overlapping the hog-line label, counting
   label contrast.
3. `MAKEFUN_OUTPUT_DIR=out node main.ts` — exit 0; `out/dossier.json`
   491,943 bytes, schema `makefun/dossier/v1`, cover = image 0,
   4 images embedded, `game/` + `screenshots/` copied to `out/`.

## Known limitations

- Arcade simplifications vs. real curling: no free-guard-zone
  protection, no burned-stone/touch rules, sweeping only the delivered
  stone, and the thrower does not slide out of the hack.
- AI shot choice is heuristic (draw/guard/takeout by counting state);
  it does not plan multi-stone ends.
- Sound is synthesised blips/rumble; not auditioned on real speakers
  in this headless environment.
