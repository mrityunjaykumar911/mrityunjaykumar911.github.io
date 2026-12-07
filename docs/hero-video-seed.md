# Hero video: requirement seed

## Where the code goes

`scripts/hero-video/build.mjs` and `scripts/hero-video/verify.mjs`, run by `npm run hero:build` and `npm run hero:verify`. Scratch frames go in `.tmp-hero-build/` (gitignored). `verify` implements all nine acceptance checks below, and exits non-zero if any fails.

## Goal

Make the 10 to 15 second background video for the homepage hero of mrityunjaykumar911.github.io. It shows one real change moving through its proof: the code change, the browser tests, then the TLA+ check, all from one real GitHub Actions run. Every pixel of content comes from that run. Nothing is staged, mocked up or retyped.

The video is a build artifact. A script produces it from a run ID, so it can be made again for any later green run.

## Inputs

| Input | Default | Notes |
|---|---|---|
| `RUN_ID` | `47883697700` | Merge of PR #47, commit `582f440`. Or: the latest successful `deploy.yml` run on `master` (`gh run list -w deploy.yml -b master -s success -L 1`). |
| `PR` | `47` | The PR merged by that run. |
| `AUTH` | `%USERPROFILE%\.secrets\gh-auth.json` | A Playwright storage state for a signed-in GitHub session (Actions logs require sign-in). The user creates it once, outside the repo, with `npx playwright open --save-storage=%USERPROFILE%\.secrets\gh-auth.json https://github.com/login` and types the password themselves. It is a secret: never commit it, copy it into the repo or upload it, and agents never type credentials. |

## Shots

All three use the same page treatment (next section). For job and step IDs, read them from `gh api repos/{owner}/{repo}/actions/runs/{RUN_ID}/jobs` by step name, never hard-code them.

| File | Source page | Start state | Motion | End state |
|---|---|---|---|---|
| `shot1-agent.mp4` | `/pull/{PR}/files`, file `src/components/LatestStrip.astro` | Diff header at the top of the content area | Slow scroll down through the diff | Last added line on screen |
| `shot2-eval.mp4` | Job `test`, step "Run browser tests" | About 25 log lines above the Playwright summary | Slow scroll down | Summary lines (`N passed`) at the vertical centre of the content area |
| `shot3-tla.mp4` | Job `test`, step "Check formal models, overlay refinement and disclosure policy" | About 25 lines above the final line | Slow scroll down | Final passing lines on screen, held |

Timing for every shot: hold the first frame for 0.5 s, scroll for 4.5 s with ease-in-out (cubic), then hold the last frame for 1 s. Total is 6 s.

## Page treatment

Allowed, because it only changes presentation:
- Force dark mode: `html[data-color-mode=dark][data-dark-theme=dark]`.
- Hide the site header, the left job sidebar, the user avatar and notification dot, the "Re-run" and menu buttons, and the cursor.
- Centre the content panel, 960 px wide (50% of a 1920 px frame), so active text stays in the middle 50% of the width and in the top 55% of the height.
- Turn off CSS animations, transitions and the blinking caret.

Never allowed:
- Editing, retyping, reordering or hiding log lines or diff lines inside the captured range.
- Showing any GitHub page other than these three, or anything from Microsoft or other private repos.

## Capture method

This is deterministic frame capture, not a real-time screen recording, so no frame can be dropped.

1. Playwright Chromium, headless, with the `AUTH` storage state, a 1536×864 viewport and `deviceScaleFactor` 1.25. Each frame is 1920×1080 with crisp text.
2. Load the page, apply the treatment, expand the step, and wait until the log lines are in the DOM and fonts are loaded.
3. For each frame `i` of 180 (6 s at 30 fps), set the scroll position from the motion curve, wait two animation frames, then take a viewport PNG.
4. Encode with `ffmpeg -framerate 30 -i %04d.png -c:v libx264 -crf 16 -pix_fmt yuv420p -an shotN.mp4` (this is the raw master).
5. Write `manifest.json` (see Provenance).

## Edit and deliver

1. Cut the three shots to about 4.5 s each, joined with 0.5 s crossfades, for 13 to 14 s total. The video plays once with no loop, and its last frame is a calm end state.
2. Darken the bottom 40% of the frame with a gradient so it averages 20% luminance or less. The hero text sits there.
3. Recompose a 1080×1350 phone cut. Centre the content panel; don't just crop the sides.
4. Deliver to `public/media/hero/`:

| File | Spec |
|---|---|
| `hero-1920.mp4` | H.264 High, yuv420p, 30 fps, `+faststart`, no audio, ≤ 2.5 MB |
| `hero-1920.webm` | VP9, ≤ 2 MB |
| `hero-1080x1350.mp4` | H.264, ≤ 1.2 MB |
| `hero-poster-1920.webp` | First frame of the desktop cut, ≤ 120 KB |
| `hero-poster-1080.webp` | First frame of the phone cut, ≤ 80 KB |
| `hero-video.md` | One-sentence description for screen readers, shot list with timestamps, `RUN_ID`, commit SHA |

## Provenance

`manifest.json` records, for each shot: the page URL, `RUN_ID`, commit SHA, job and step names, the selectors that were hidden, and the scroll range in pixels. It also records `logSha256`: the sha256 of the log lines visible in the captured range, taken from the DOM. That hash must match the same lines in `gh run view {RUN_ID} --log`. This proves the video shows the real log, not an edited one.

## Acceptance checks

Run these on your own output before handing over. All must pass.

1. **Format:** `ffprobe` shows 1920×1080 (or 1080×1350), constant 30 fps, the expected duration, and no audio stream.
2. **Sizes:** each file is within the limits above.
3. **Dark:** every frame averages 25% luminance or less, and no bright region covers more than 2% of a frame (this catches a light-theme leak).
4. **Text zone:** the bottom 40% averages 20% luminance or less in every frame of the delivered cuts.
5. **Smooth:** scroll moves 12 px or less between frames, and every pair of neighbouring frames has an SSIM of 0.85 or more, except at the crossfades.
6. **Flashes:** no more than 3 large brightness jumps in any one-second window (WCAG 2.3.1).
7. **Framing:** in every frame, the visible log or diff lines sit inside x 25 to 75% and y 0 to 55% (measured from the DOM and logged in the manifest).
8. **Provenance:** every `logSha256` in the manifest matches `gh run view --log`.
9. **Privacy:** no avatar, username menu, email address or token appears in any frame. Check both the hidden-selector list and an OCR pass on the first, middle and last frames.

## Out of scope

No narration, captions, text overlays, logos or music. No cursor. No screen recorder. No sign-in by agents. No content from private repos.

## Open decisions (defaults in use)

1. **Run:** pinned to PR #47 (default), or always the latest green run. The latest-run option makes the video refresh itself.
2. **Shot 1:** the PR diff (default, shows the change), or the build log.
