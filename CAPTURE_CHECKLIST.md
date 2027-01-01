# Asset Capture & Quality Review Checklist

Every capture or visual pipeline change **must** pass all gates below before pushing to `main` or batching all 10 fighters.

## 1. Renderer & Graphics Configuration
- Always verify CLI flags with `melee_source.exe --help` before changing capture settings.
- Current baseline quality flags:
  - `--window 1440x1080 --aspect 4:3 --scale 4 --ssao 1` (4× internal GameCube resolution + ambient occlusion)
  - Melee Fixed Camera (`Camera_SetModeToFixed()`) enabled in `mu_tc_capture.c`
  - P2 (Human `2`) and sub-fighters (Nana at slot `0, 1`) hidden and locked in `ftCo_MS_Wait`
  - Guided 20-frame fall (`y = 23.5 -> 1.5`) so fighters never touch down early and trigger false missed-tech bursts

## 2. Resolution-Independent Framing (Never Hardcode Pixel Offsets)
- `melee_source.exe` may clamp `--window` to the host monitor resolution.
- All `ffmpeg` crops **must** use `iw` / `ih` relative expressions centered via `(iw - out_w) / 2`, strictly above `0.755 * ih` so stock icons and `%` HUD never appear.

## 3. Single-Fighter Gate (Fox First)
- Never batch all 10 fighters after a camera, crop, or graphics change.
- Run `python scripts/capture_all.py FOX` first.
- Automated checks built into `scripts/capture_all.py` must pass:
  - Exact output metadata: `1280x720`, `60/1` fps, `90` frames, H.264.
  - Empty-stage left/right symmetry check (catches off-center crops immediately).
  - Edge black-bar check (catches clamped window borders immediately).
- **Mandatory visual inspection** before deploying:
  - Open and inspect actual frames of `FOX_LEFT.mp4`, `FOX_RIGHT.mp4`, `FOX_INPLACE.mp4`, `FOX_MISTECH.mp4`, `FOX_empty.png`, and `FOX.png`.
  - Confirm: dead-center stage, zero stock/`%` HUD, zero lasers/Nana, authentic blue/white tech ring on techs, green impact burst only on missed tech, exact frame-20 cue, crisp 4× rendering.

## 4. Deploy & Cache-Busting
- Bump `BUILD_LABEL` and `ASSET_VERSION` in `src/data/characters.ts` and `public/fox-review.html` on every visible update.
- Always share `?b=<version>` links after GitHub Pages deploy succeeds so browser + CDN caches are bypassed immediately.
- Only after Fox is approved, batch the remaining 9 fighters (`FALCO MARTH SHEIK FALCON PEACH PUFF POPO SAMUS YOSHI`).
