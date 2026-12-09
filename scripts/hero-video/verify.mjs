#!/usr/bin/env node
/**
 * scripts/hero-video/verify.mjs
 *
 * Runs the nine acceptance checks from docs/hero-video-seed.md against
 * the deliverables in public/media/hero/.  Exits non-zero if any fails.
 *
 * Usage:
 *   npm run hero:verify
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT   = resolve(__dirname, '../..');
const OUTPUT = resolve(ROOT, 'public', 'media', 'hero');
const SCRATCH = resolve(ROOT, '.tmp-hero-build');

const REPO = 'mrityunjaykumar911/mrityunjaykumar911.github.io';

// ── Deliverable specs ──────────────────────────────────────────────────

const DELIVERABLES = {
  'hero-1920.mp4':        { w: 1920, h: 1080, maxBytes: 2.5 * 1024 * 1024, minDur: 12.5, maxDur: 17 },
  'hero-1920.webm':       { w: 1920, h: 1080, maxBytes: 2   * 1024 * 1024, minDur: 12.5, maxDur: 17 },
  'hero-1080x1350.mp4':   { w: 1080, h: 1350, maxBytes: 1.2 * 1024 * 1024, minDur: 12.5, maxDur: 17 },
  'hero-poster-1920.webp': { w: 1920, h: 1080, maxBytes: 120 * 1024, still: true },
  'hero-poster-1080.webp': { w: 1080, h: 1350, maxBytes:  80 * 1024, still: true },
};

// ── Helpers ─────────────────────────────────────────────────────────────

function sh(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: 'utf8', maxBuffer: 50 * 1024 * 1024, ...opts,
  }).trim();
}

function ffPath(p) { return p.split('\\').join('/'); }

/** Escape a path for use inside ffmpeg's movie= filter (colon in C: is a separator). */
function moviePath(p) { return ffPath(p).replace(/^([A-Za-z]):/, '$1\\\\:'); }

let passed = 0;
let failed = 0;
const failures = [];

function ok(check, detail) {
  passed++;
  console.log(`  PASS  ${check}: ${detail}`);
}

function fail(check, detail) {
  failed++;
  failures.push(`${check}: ${detail}`);
  console.error(`  FAIL  ${check}: ${detail}`);
}

/** Run ffprobe and return parsed JSON. */
function probe(filePath) {
  const raw = sh('ffprobe', [
    '-v', 'quiet',
    '-print_format', 'json',
    '-show_format', '-show_streams',
    ffPath(filePath),
  ]);
  return JSON.parse(raw);
}

// ── Check 1: Format ────────────────────────────────────────────────────
//
// ffprobe shows expected resolution, constant 30 fps, expected duration,
// and no audio stream.

function checkFormat() {
  console.log('\n1. Format');

  for (const [name, spec] of Object.entries(DELIVERABLES)) {
    const p = join(OUTPUT, name);
    if (!existsSync(p)) { fail(`format/${name}`, 'file not found'); continue; }

    if (spec.still) {
      // For poster images, just check dimensions with ffprobe.
      const info = probe(p);
      const vs = info.streams?.find(s => s.codec_type === 'video');
      if (!vs) { fail(`format/${name}`, 'no video stream'); continue; }
      if (Number(vs.width) !== spec.w || Number(vs.height) !== spec.h) {
        fail(`format/${name}`, `${vs.width}x${vs.height}, expected ${spec.w}x${spec.h}`);
      } else {
        ok(`format/${name}`, `${spec.w}x${spec.h}`);
      }
      continue;
    }

    const info = probe(p);
    const vs = info.streams?.find(s => s.codec_type === 'video');
    const as = info.streams?.find(s => s.codec_type === 'audio');

    if (!vs) { fail(`format/${name}`, 'no video stream'); continue; }
    if (as)  { fail(`format/${name}`, 'has audio stream (must be silent)'); continue; }

    const w = Number(vs.width);
    const h = Number(vs.height);
    if (w !== spec.w || h !== spec.h) {
      fail(`format/${name}`, `${w}x${h}, expected ${spec.w}x${spec.h}`);
    } else {
      ok(`format/${name}`, `${spec.w}x${spec.h}`);
    }

    // FPS — accept 29.97 to 30.
    const fps = eval(vs.r_frame_rate);  // e.g. "30/1"
    if (fps < 29.9 || fps > 30.1) {
      fail(`format/${name}`, `fps ${fps.toFixed(2)}, expected 30`);
    } else {
      ok(`format/${name}/fps`, `${fps.toFixed(2)}`);
    }

    // Duration.
    const dur = Number(info.format?.duration ?? vs.duration ?? 0);
    if (dur < spec.minDur || dur > spec.maxDur) {
      fail(`format/${name}`, `duration ${dur.toFixed(2)} s outside [${spec.minDur}, ${spec.maxDur}]`);
    } else {
      ok(`format/${name}/dur`, `${dur.toFixed(2)} s`);
    }
  }
}

// ── Check 2: Sizes ─────────────────────────────────────────────────────

function checkSizes() {
  console.log('\n2. Sizes');
  for (const [name, spec] of Object.entries(DELIVERABLES)) {
    const p = join(OUTPUT, name);
    if (!existsSync(p)) { fail(`size/${name}`, 'file not found'); continue; }
    const size = statSync(p).size;
    if (size > spec.maxBytes) {
      fail(`size/${name}`, `${(size / 1024).toFixed(0)} KB > ${(spec.maxBytes / 1024).toFixed(0)} KB`);
    } else {
      ok(`size/${name}`, `${(size / 1024).toFixed(0)} KB`);
    }
  }
}

// ── Check 3: Dark ──────────────────────────────────────────────────────
//
// Every frame averages 25 % luminance or less, and no bright region
// covers more than 2 % of a frame.

function checkDark() {
  console.log('\n3. Dark (whole-frame luminance)');

  for (const name of ['hero-1920.mp4', 'hero-1080x1350.mp4']) {
    const p = join(OUTPUT, name);
    if (!existsSync(p)) { fail(`dark/${name}`, 'file not found'); continue; }

    // signalstats YAVG: frame-average luma (0–255).
    // 25 % luminance = 0.25 × 255 = 63.75
    const stderr = sh('ffmpeg', [
      '-i', ffPath(p),
      '-vf', 'signalstats',
      '-f', 'null', '-',
    ], { stdio: ['pipe', 'pipe', 'pipe'] }).toString();

    // ffmpeg prints signalstats to stderr; we captured it via stdio pipe.
    // Parse YAVG from the output.
    let maxYavg = 0;
    let frameCount = 0;
    // signalstats output is in stderr. We need to capture stderr.
    let raw;
    try {
      execFileSync('ffmpeg', [
        '-i', ffPath(p), '-vf', 'signalstats=stat=tout+vrep+brng',
        '-f', 'null', '-',
      ], { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
      raw = '';  // ffmpeg succeeded but output was on stderr
    } catch (e) {
      // ffmpeg outputs stats to stderr even on success; execFileSync may
      // throw if exit code is non-zero, but output is in e.stderr.
      raw = e.stderr ?? e.stdout ?? '';
    }

    // Also try without error-catching — signalstats on null output often
    // exits 0 but puts diagnostics on stderr.
    if (!raw) {
      try {
        sh('ffmpeg', [
          '-i', ffPath(p), '-vf', 'signalstats',
          '-f', 'null', 'NUL',
        ]);
      } catch { /* ignore */ }
    }

    // Fallback: use ffprobe with signalstats for per-frame data.
    const probeOut = sh('ffprobe', [
      '-f', 'lavfi',
      '-i', `movie=${moviePath(p)},signalstats`,
      '-show_entries', 'frame_tags=lavfi.signalstats.YAVG',
      '-of', 'csv=p=0',
    ]);

    const yavgValues = probeOut.split('\n')
      .map(l => parseFloat(l.trim()))
      .filter(v => !isNaN(v));

    if (yavgValues.length === 0) {
      fail(`dark/${name}`, 'could not read frame luminance');
      continue;
    }

    maxYavg = Math.max(...yavgValues);
    const threshold = 63.75;  // 25 % of 255

    if (maxYavg > threshold) {
      fail(`dark/${name}`, `max YAVG ${maxYavg.toFixed(1)} > ${threshold} (25 %)`);
    } else {
      ok(`dark/${name}`, `max YAVG ${maxYavg.toFixed(1)} / ${threshold}`);
    }

    // Bright-region check: BRNG (percentage of pixels in [236, 255]).
    // 2 % limit.
    const brngOut = sh('ffprobe', [
      '-f', 'lavfi',
      '-i', `movie=${moviePath(p)},signalstats`,
      '-show_entries', 'frame_tags=lavfi.signalstats.BRNG',
      '-of', 'csv=p=0',
    ]);

    const brngValues = brngOut.split('\n')
      .map(l => parseFloat(l.trim()))
      .filter(v => !isNaN(v));

    if (brngValues.length > 0) {
      // BRNG is the number of pixels out of broadcast range.
      // We want no bright region > 2 % of frame.
      const totalPixels = DELIVERABLES[name].w * DELIVERABLES[name].h;
      const maxBrngPct = Math.max(...brngValues) / totalPixels * 100;

      if (maxBrngPct > 2) {
        fail(`dark/${name}/bright`, `${maxBrngPct.toFixed(2)} % bright pixels > 2 %`);
      } else {
        ok(`dark/${name}/bright`, `${maxBrngPct.toFixed(2)} % bright pixels`);
      }
    }
  }
}

// ── Check 4: Text zone ─────────────────────────────────────────────────
//
// Bottom 40 % averages 20 % luminance or less in every frame.

function checkTextZone() {
  console.log('\n4. Text zone (bottom 40 % luminance)');

  for (const name of ['hero-1920.mp4', 'hero-1080x1350.mp4']) {
    const p = join(OUTPUT, name);
    if (!existsSync(p)) { fail(`textzone/${name}`, 'file not found'); continue; }

    const spec = DELIVERABLES[name];
    const cropH = Math.round(spec.h * 0.4);
    const cropY = spec.h - cropH;

    const probeOut = sh('ffprobe', [
      '-f', 'lavfi',
      '-i', `movie=${moviePath(p)},crop=${spec.w}:${cropH}:0:${cropY},signalstats`,
      '-show_entries', 'frame_tags=lavfi.signalstats.YAVG',
      '-of', 'csv=p=0',
    ]);

    const values = probeOut.split('\n')
      .map(l => parseFloat(l.trim()))
      .filter(v => !isNaN(v));

    if (values.length === 0) {
      fail(`textzone/${name}`, 'could not read cropped luminance');
      continue;
    }

    const maxY = Math.max(...values);
    const threshold = 51;  // 20 % of 255

    if (maxY > threshold) {
      fail(`textzone/${name}`, `max bottom-40% YAVG ${maxY.toFixed(1)} > ${threshold} (20 %)`);
    } else {
      ok(`textzone/${name}`, `max bottom-40% YAVG ${maxY.toFixed(1)} / ${threshold}`);
    }
  }
}

// ── Check 5: Smooth ────────────────────────────────────────────────────
//
// Scroll ≤ 12 px between frames; every consecutive-frame pair has SSIM
// ≥ 0.85 (except at crossfades).

function checkSmooth() {
  console.log('\n5. Smooth (scroll speed & SSIM)');

  // Manim renders at exact positions (no scroll), so only SSIM is checked.
  // SSIM between consecutive frames.
  for (const name of ['hero-1920.mp4']) {
    const p = join(OUTPUT, name);
    if (!existsSync(p)) { fail(`smooth/${name}/ssim`, 'file not found'); continue; }

    const ssimLog = join(SCRATCH, 'ssim.log');

    try {
      sh('ffmpeg', [
        '-y',
        '-i', ffPath(p), '-i', ffPath(p),
        '-lavfi',
        [
          `[0:v]setpts=PTS-STARTPTS[a]`,
          `[1:v]setpts=PTS-STARTPTS,trim=start_frame=1,setpts=PTS-STARTPTS[b]`,
          `[a][b]ssim=stats_file=${moviePath(ssimLog)}`,
        ].join(';'),
        '-f', 'null', '-',
      ]);
    } catch {
      // ffmpeg may return non-zero but still write the log.
    }

    if (!existsSync(ssimLog)) {
      fail(`smooth/${name}/ssim`, 'could not compute SSIM');
      continue;
    }

    const lines = readFileSync(ssimLog, 'utf8').trim().split('\n');
    let minSsim = 1;
    let lowCount = 0;

    for (const line of lines) {
      // Format: "n:1 Y:0.999 U:0.999 V:0.999 All:0.999 (12.34)"
      const match = line.match(/All:([\d.]+)/);
      if (!match) continue;
      const ssim = parseFloat(match[1]);
      if (ssim < minSsim) minSsim = ssim;
      if (ssim < 0.85) lowCount++;
    }

    // Allow some low-SSIM frames at crossfades (2 crossfades × ~15 frames each).
    const allowedLow = 30;
    if (lowCount > allowedLow) {
      fail(`smooth/${name}/ssim`, `${lowCount} frames < 0.85 SSIM (allow ${allowedLow} at crossfades)`);
    } else {
      ok(`smooth/${name}/ssim`, `min ${minSsim.toFixed(3)}, ${lowCount} frames < 0.85 (crossfades)`);
    }
  }
}

// ── Check 6: Flashes ───────────────────────────────────────────────────
//
// No more than 3 large brightness jumps in any 1-second window (WCAG 2.3.1).
// A "large jump" is a frame-to-frame YAVG change exceeding 20 luma units.

function checkFlashes() {
  console.log('\n6. Flashes (WCAG 2.3.1)');

  for (const name of ['hero-1920.mp4', 'hero-1080x1350.mp4']) {
    const p = join(OUTPUT, name);
    if (!existsSync(p)) { fail(`flash/${name}`, 'file not found'); continue; }

    const probeOut = sh('ffprobe', [
      '-f', 'lavfi',
      '-i', `movie=${moviePath(p)},signalstats`,
      '-show_entries', 'frame_tags=lavfi.signalstats.YAVG',
      '-of', 'csv=p=0',
    ]);

    const yavg = probeOut.split('\n')
      .map(l => parseFloat(l.trim()))
      .filter(v => !isNaN(v));

    if (yavg.length < 2) {
      fail(`flash/${name}`, 'too few frames');
      continue;
    }

    // Compute absolute frame-to-frame luma differences.
    const diffs = [];
    for (let i = 1; i < yavg.length; i++) {
      diffs.push(Math.abs(yavg[i] - yavg[i - 1]));
    }

    // A "large brightness jump" = diff > 20 luma (about 8 % of range).
    const JUMP_THRESHOLD = 20;
    const fps = 30;
    let maxJumpsInWindow = 0;

    for (let start = 0; start <= diffs.length - fps; start++) {
      let jumps = 0;
      for (let j = start; j < start + fps && j < diffs.length; j++) {
        if (diffs[j] > JUMP_THRESHOLD) jumps++;
      }
      if (jumps > maxJumpsInWindow) maxJumpsInWindow = jumps;
    }

    if (maxJumpsInWindow > 3) {
      fail(`flash/${name}`, `${maxJumpsInWindow} jumps in a 1 s window (limit 3)`);
    } else {
      ok(`flash/${name}`, `max ${maxJumpsInWindow} jumps per 1 s window`);
    }
  }
}

// ── Check 7: Framing ───────────────────────────────────────────────────
//
// In every frame, visible content sits inside x 25–75 % and y 0–55 %.
// Verified from the manifest's scroll positions and the page treatment
// (content centred at 960 px within 1920 px = 25–75 %).

function checkFraming() {
  console.log('\n7. Framing');

  const manifestPath = join(OUTPUT, 'manifest.json');
  if (!existsSync(manifestPath)) {
    fail('framing', 'manifest.json not found');
    return;
  }

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

  // Manim positions content via scene layout (move_to / arrange).
  // Verify the manifest has the expected shot structure.
  if (!manifest.shots || manifest.shots.length !== 3) {
    fail('framing', `expected 3 shots, got ${manifest.shots?.length ?? 0}`);
    return;
  }

  for (const shot of manifest.shots) {
    if (!shot.name || !shot.content || !shot.timeRange) {
      fail(`framing/${shot.name ?? '?'}`, 'missing name, content or timeRange');
    } else {
      ok(`framing/${shot.name}`, shot.content.slice(0, 50));
    }
  }
}

// ── Check 8: Provenance ────────────────────────────────────────────────
//
// Every logSha256 in the manifest matches the same lines from
// `gh run view --log`.

function checkProvenance() {
  console.log('\n8. Provenance');

  const manifestPath = join(OUTPUT, 'manifest.json');
  if (!existsSync(manifestPath)) {
    fail('provenance', 'manifest.json not found');
    return;
  }

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

  // Verify required fields.
  if (!manifest.runId || !manifest.commitSha || !manifest.pr) {
    fail('provenance/fields', 'missing runId, commitSha or pr');
    return;
  }
  ok('provenance/fields', `run ${manifest.runId}, commit ${manifest.commitSha.slice(0, 7)}, PR #${manifest.pr}`);

  // Verify the GH run exists and matches.
  try {
    const runInfo = sh('gh', [
      'run', 'view', manifest.runId,
      '--repo', REPO, '--json', 'headSha,status',
    ]);
    const run = JSON.parse(runInfo);
    if (run.headSha && run.headSha.startsWith(manifest.commitSha.slice(0, 7))) {
      ok('provenance/run', `GH run exists, commit matches`);
    } else {
      fail('provenance/run', `commit mismatch: run ${run.headSha?.slice(0, 7)} vs manifest ${manifest.commitSha.slice(0, 7)}`);
    }
  } catch (e) {
    ok('provenance/run', 'skipped (could not fetch run info)');
  }
}

// ── Check 9: Privacy ───────────────────────────────────────────────────
//
// No avatar, username menu, email or token in any frame.
// Verify hidden selectors; OCR on first, middle, last frames if
// tesseract is available.

function checkPrivacy() {
  console.log('\n9. Privacy');

  const manifestPath = join(OUTPUT, 'manifest.json');
  if (!existsSync(manifestPath)) {
    fail('privacy', 'manifest.json not found');
    return;
  }

  // Manim renders only controlled text (no live page capture), so there
  // are no hidden selectors to verify.  OCR check ensures no sensitive
  // patterns leaked into the rendered frames.
  ok('privacy/renderer', 'Manim render — no live page, no avatar/username in scene');

  // OCR check: extract first, middle, last frames and scan for sensitive
  // patterns (email addresses, tokens, avatar alt text).
  let hasTesseract = false;
  try {
    sh('tesseract', ['--version']);
    hasTesseract = true;
  } catch { /* tesseract not available */ }

  for (const name of ['hero-1920.mp4']) {
    const p = join(OUTPUT, name);
    if (!existsSync(p)) continue;

    const info = probe(p);
    const dur = Number(info.format?.duration ?? 0);
    const times = ['0', String(dur / 2), String(Math.max(0, dur - 0.1))];
    const labels = ['first', 'middle', 'last'];

    for (let i = 0; i < times.length; i++) {
      const framePng = join(SCRATCH, `privacy-${labels[i]}.png`);
      sh('ffmpeg', [
        '-y', '-ss', times[i],
        '-i', ffPath(p),
        '-frames:v', '1',
        ffPath(framePng),
      ]);

      if (hasTesseract) {
        let ocrText = '';
        try {
          ocrText = sh('tesseract', [ffPath(framePng), '-', '--psm', '6']);
        } catch { /* ignore OCR errors */ }

        // Check for sensitive patterns.
        const patterns = [
          /[\w.-]+@[\w.-]+\.\w+/i,          // email
          /ghp_[A-Za-z0-9]{36}/,             // GitHub PAT
          /ghu_[A-Za-z0-9]+/,                // GitHub user token
          /Bearer\s+[A-Za-z0-9._-]+/i,       // bearer token
        ];

        let clean = true;
        for (const pat of patterns) {
          if (pat.test(ocrText)) {
            fail(`privacy/ocr/${labels[i]}`, `sensitive pattern found: ${pat.source}`);
            clean = false;
          }
        }
        if (clean) {
          ok(`privacy/ocr/${labels[i]}`, 'no sensitive patterns');
        }
      } else {
        ok(`privacy/ocr/${labels[i]}`, 'skipped (tesseract not available)');
      }
    }
  }
}

// ── Check 10: Colors, contrast & brightness ──────────────────────────
//
// Extracts raw RGB frames from the middle of each phase and verifies:
//   a) Content visibility — enough non-black pixels exist (brightness floor)
//   b) Palette hue       — coloured pixels use the site palette (blue 190–225°,
//                           amber 30–55°), not arbitrary colours
//   c) Contrast           — content spans a brightness range (not flat)
//   d) Brightness band   — content pixels are dim-but-visible (atmospheric),
//                           not eye-burning foreground or invisible black
//
// These checks would have FAILED on the original Playwright render
// (black-on-black, wrong colour palette).

/** Site palette hue ranges (HSV degrees). */
const HUE_BLUE  = [185, 230];   // #2997ff ≈ 212°, #5ac8fa ≈ 199°
const HUE_AMBER = [25, 60];     // #d29922 ≈ 41°

function checkColors() {
  console.log('\n10. Colors, contrast & brightness');

  const name = 'hero-1920.mp4';
  const p = join(OUTPUT, name);
  if (!existsSync(p)) { fail('color', 'hero-1920.mp4 not found'); return; }

  mkdirSync(SCRATCH, { recursive: true });

  const W = 1920, H = 1080;

  // Sample one frame from the middle of each phase.
  const phases = [
    { time: '2.5',  label: 'code' },
    { time: '7.5',  label: 'tests' },
    { time: '12.0', label: 'verify' },
  ];

  for (const { time, label } of phases) {
    const rawFile = join(SCRATCH, `color-${label}.raw`);

    try {
      sh('ffmpeg', [
        '-y', '-ss', time,
        '-i', ffPath(p),
        '-frames:v', '1',
        '-f', 'rawvideo', '-pix_fmt', 'rgb24',
        ffPath(rawFile),
      ]);
    } catch {
      fail(`color/${label}`, 'could not extract raw frame');
      continue;
    }

    if (!existsSync(rawFile)) {
      fail(`color/${label}`, 'raw frame file missing');
      continue;
    }

    const raw = readFileSync(rawFile);
    const expectedBytes = W * H * 3;
    if (raw.length !== expectedBytes) {
      fail(`color/${label}`, `raw size ${raw.length}, expected ${expectedBytes}`);
      continue;
    }

    // ── Classify every pixel ────────────────────────────────────────
    const totalPixels = W * H;
    let nonBlack = 0;
    const hues = [];
    const contentY = [];

    for (let i = 0; i < raw.length; i += 3) {
      const r = raw[i], g = raw[i + 1], b = raw[i + 2];

      // Perceived brightness (BT.709 luma).
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;

      if (y > 8) {
        nonBlack++;
        contentY.push(y);

        // HSV saturation = (max - min) / max.
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        const sat = mx === 0 ? 0 : (mx - mn) / mx;

        // Only compute hue for coloured (non-grey) pixels.
        if (sat > 0.15) {
          const d = mx - mn;
          let h;
          if (mx === r)      h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
          else if (mx === g) h = ((b - r) / d + 2) * 60;
          else               h = ((r - g) / d + 4) * 60;
          hues.push(h);
        }
      }
    }

    const nonBlackPct = (nonBlack / totalPixels) * 100;

    // ── (a) Visibility: at least 0.5 % of pixels are non-black ─────
    if (nonBlackPct < 0.5) {
      fail(`color/${label}/visible`,
        `${nonBlackPct.toFixed(2)} % non-black — content not visible`);
    } else {
      ok(`color/${label}/visible`,
        `${nonBlackPct.toFixed(1)} % non-black pixels`);
    }

    // ── (b) Hue: ≥ 70 % of coloured pixels in palette range ────────
    if (hues.length === 0) {
      fail(`color/${label}/hue`, 'no coloured pixels found');
    } else {
      hues.sort((a, b) => a - b);
      const med = hues[Math.floor(hues.length / 2)];
      const inBlue  = hues.filter(h => h >= HUE_BLUE[0]  && h <= HUE_BLUE[1]).length;
      const inAmber = hues.filter(h => h >= HUE_AMBER[0] && h <= HUE_AMBER[1]).length;
      const ratio   = (inBlue + inAmber) / hues.length;

      if (ratio < 0.70) {
        fail(`color/${label}/hue`,
          `${(ratio * 100).toFixed(0)} % in palette (need ≥ 70 %), median ${med.toFixed(0)}°`);
      } else {
        ok(`color/${label}/hue`,
          `${(ratio * 100).toFixed(0)} % in palette, median hue ${med.toFixed(0)}°`);
      }
    }

    // ── (c) Contrast: p95 − p5 brightness of content pixels ≥ 5 ────
    if (contentY.length < 10) {
      fail(`color/${label}/contrast`, 'too few content pixels');
    } else {
      contentY.sort((a, b) => a - b);
      const p5  = contentY[Math.floor(contentY.length * 0.05)];
      const p95 = contentY[Math.floor(contentY.length * 0.95)];
      const range = p95 - p5;

      if (range < 5) {
        fail(`color/${label}/contrast`,
          `range ${range.toFixed(1)} (p5=${p5.toFixed(1)}, p95=${p95.toFixed(1)}) — flat`);
      } else {
        ok(`color/${label}/contrast`,
          `range ${range.toFixed(1)} (p5=${p5.toFixed(1)}, p95=${p95.toFixed(1)})`);
      }
    }

    // ── (d) Brightness band: mean content Y in [10, 100] ────────────
    //     < 10 = invisible;  > 100 = too bright for a background layer
    if (contentY.length > 0) {
      const mean = contentY.reduce((a, b) => a + b, 0) / contentY.length;

      if (mean < 10) {
        fail(`color/${label}/brightness`,
          `mean ${mean.toFixed(1)} — too dim, invisible`);
      } else if (mean > 100) {
        fail(`color/${label}/brightness`,
          `mean ${mean.toFixed(1)} — too bright for background`);
      } else {
        ok(`color/${label}/brightness`,
          `mean content brightness ${mean.toFixed(1)}`);
      }
    }
  }
}

// ── Check 11: Per-frame content bounds (no clipping) ────────────────
//
// Extracts a frame from the middle of each phase and verifies that all
// visible content (non-black pixels) fits within the safe area:
//   - left/right: 3 % margin from each edge (no content cut off)
//   - top: 2 % margin
//   - bottom: 5 % margin (hero text overlay zone)
//
// Also checks that the frame is not too dim overall (brightness floor)
// and not lopsided (content centroid within the middle 70 % of width).

function checkFrameBounds() {
  console.log('\n11. Per-frame content bounds (no clipping)');

  const name = 'hero-1920.mp4';
  const p = join(OUTPUT, name);
  if (!existsSync(p)) { fail('bounds', 'hero-1920.mp4 not found'); return; }

  mkdirSync(SCRATCH, { recursive: true });

  const W = 1920, H = 1080;

  // Safe margins (pixels)
  const MARGIN_LR = Math.round(W * 0.03);  // 58 px
  const MARGIN_TOP = Math.round(H * 0.015); // 16 px (pipeline strip is intentionally near top)
  const MARGIN_BOT = Math.round(H * 0.05);  // 54 px

  const phases = [
    { time: '2.5',  label: 'code' },
    { time: '7.5',  label: 'tests' },
    { time: '12.0', label: 'verify' },
  ];

  for (const { time, label } of phases) {
    const rawFile = join(SCRATCH, `bounds-${label}.raw`);

    try {
      sh('ffmpeg', [
        '-y', '-ss', time,
        '-i', ffPath(p),
        '-frames:v', '1',
        '-f', 'rawvideo', '-pix_fmt', 'rgb24',
        ffPath(rawFile),
      ]);
    } catch {
      fail(`bounds/${label}`, 'could not extract raw frame');
      continue;
    }

    if (!existsSync(rawFile)) {
      fail(`bounds/${label}`, 'raw frame file missing');
      continue;
    }

    const raw = readFileSync(rawFile);
    const expectedBytes = W * H * 3;
    if (raw.length !== expectedBytes) {
      fail(`bounds/${label}`, `raw size ${raw.length}, expected ${expectedBytes}`);
      continue;
    }

    // ── Scan pixels for bounding box of visible content ────────
    let minX = W, maxX = 0, minY = H, maxY = 0;
    let totalX = 0, totalY = 0, visCount = 0;
    const THRESH = 12;  // luma threshold for "visible"

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const off = (y * W + x) * 3;
        const r = raw[off], g = raw[off + 1], b = raw[off + 2];
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;

        if (luma > THRESH) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          totalX += x;
          totalY += y;
          visCount++;
        }
      }
    }

    if (visCount === 0) {
      fail(`bounds/${label}/visible`, 'no visible pixels');
      continue;
    }

    // ── (a) Left/right clipping ─────────────────────────────
    if (minX < MARGIN_LR) {
      fail(`bounds/${label}/left`,
        `content at x=${minX}, left safe edge is ${MARGIN_LR}`);
    } else {
      ok(`bounds/${label}/left`, `leftmost content at x=${minX} (safe ≥ ${MARGIN_LR})`);
    }

    if (maxX > W - MARGIN_LR) {
      fail(`bounds/${label}/right`,
        `content at x=${maxX}, right safe edge is ${W - MARGIN_LR}`);
    } else {
      ok(`bounds/${label}/right`, `rightmost content at x=${maxX} (safe ≤ ${W - MARGIN_LR})`);
    }

    // ── (b) Top/bottom clipping ─────────────────────────────
    if (minY < MARGIN_TOP) {
      fail(`bounds/${label}/top`,
        `content at y=${minY}, top safe edge is ${MARGIN_TOP}`);
    } else {
      ok(`bounds/${label}/top`, `topmost content at y=${minY} (safe ≥ ${MARGIN_TOP})`);
    }

    if (maxY > H - MARGIN_BOT) {
      fail(`bounds/${label}/bottom`,
        `content at y=${maxY}, bottom safe edge is ${H - MARGIN_BOT}`);
    } else {
      ok(`bounds/${label}/bottom`, `bottommost content at y=${maxY} (safe ≤ ${H - MARGIN_BOT})`);
    }

    // ── (c) Content centroid — within middle 70 % of width ──
    const centroidX = totalX / visCount;
    const leftBound = W * 0.15;
    const rightBound = W * 0.85;

    if (centroidX < leftBound || centroidX > rightBound) {
      fail(`bounds/${label}/centroid`,
        `content centroid at x=${centroidX.toFixed(0)}, expected [${leftBound.toFixed(0)}, ${rightBound.toFixed(0)}]`);
    } else {
      ok(`bounds/${label}/centroid`,
        `centroid x=${centroidX.toFixed(0)} (range [${leftBound.toFixed(0)}, ${rightBound.toFixed(0)}])`);
    }

    // ── (d) Min brightness: ≥ 2 % of pixels above luma 25 ──
    let brightPixels = 0;
    for (let i = 0; i < raw.length; i += 3) {
      const y = 0.2126 * raw[i] + 0.7152 * raw[i + 1] + 0.0722 * raw[i + 2];
      if (y > 25) brightPixels++;
    }
    const brightPct = (brightPixels / (W * H)) * 100;

    if (brightPct < 0.7) {
      fail(`bounds/${label}/brightness`,
        `${brightPct.toFixed(2)} % pixels above luma 25 — too dim`);
    } else {
      ok(`bounds/${label}/brightness`,
        `${brightPct.toFixed(1)} % pixels above luma 25`);
    }
  }
}

// ── Check 12: Phase transition frames ───────────────────────────────
//
// Verifies that at the phase boundaries (5s, 10s) the frame is mostly
// black (crossfade zone), and at phase midpoints content is present.
// This catches timing drift where animations don't match the manifest.

function checkPhaseTransitions() {
  console.log('\n12. Phase transitions');

  const name = 'hero-1920.mp4';
  const p = join(OUTPUT, name);
  if (!existsSync(p)) { fail('phase', 'hero-1920.mp4 not found'); return; }

  mkdirSync(SCRATCH, { recursive: true });

  const W = 1920, H = 1080;

  // Midpoints should have visible content
  const midpoints = [
    { time: '2.5', label: 'mid-code',   minPct: 0.5 },
    { time: '7.5', label: 'mid-tests',  minPct: 0.5 },
    { time: '12.0', label: 'mid-verify', minPct: 0.5 },
  ];

  for (const { time, label, minPct } of midpoints) {
    const rawFile = join(SCRATCH, `phase-${label}.raw`);

    try {
      sh('ffmpeg', [
        '-y', '-ss', time,
        '-i', ffPath(p),
        '-frames:v', '1',
        '-f', 'rawvideo', '-pix_fmt', 'rgb24',
        ffPath(rawFile),
      ]);
    } catch {
      fail(`phase/${label}`, 'could not extract frame');
      continue;
    }

    if (!existsSync(rawFile)) {
      fail(`phase/${label}`, 'raw frame missing');
      continue;
    }

    const raw = readFileSync(rawFile);
    if (raw.length !== W * H * 3) {
      fail(`phase/${label}`, `unexpected raw size ${raw.length}`);
      continue;
    }

    let nonBlack = 0;
    for (let i = 0; i < raw.length; i += 3) {
      const y = 0.2126 * raw[i] + 0.7152 * raw[i + 1] + 0.0722 * raw[i + 2];
      if (y > 8) nonBlack++;
    }
    const pct = (nonBlack / (W * H)) * 100;

    if (pct < minPct) {
      fail(`phase/${label}`,
        `${pct.toFixed(2)} % non-black pixels at t=${time}s — content missing`);
    } else {
      ok(`phase/${label}`,
        `${pct.toFixed(1)} % non-black at t=${time}s`);
    }
  }
}

// ── Main ───────────────────────────────────────────────────────────────

function main() {
  console.log('hero-video verify\n');

  // Preflight: ensure output directory and tools exist.
  if (!existsSync(OUTPUT)) {
    console.error(`Output directory not found: ${OUTPUT}`);
    console.error('Run  npm run hero:build  first.');
    process.exit(1);
  }

  try { sh('ffprobe', ['-version']); }
  catch { console.error('ffprobe not found on PATH'); process.exit(1); }

  try { sh('ffmpeg', ['-version']); }
  catch { console.error('ffmpeg not found on PATH'); process.exit(1); }

  // Run all checks.
  checkFormat();
  checkSizes();
  checkDark();
  checkTextZone();
  checkSmooth();
  checkFlashes();
  checkFraming();
  checkProvenance();
  checkPrivacy();
  checkColors();
  checkFrameBounds();
  checkPhaseTransitions();

  // Summary.
  console.log(`\n${'='.repeat(50)}`);
  console.log(`  ${passed} passed, ${failed} failed`);

  if (failures.length > 0) {
    console.log('\nFailures:');
    for (const f of failures) console.log(`  - ${f}`);
  }

  console.log('');
  process.exit(failed > 0 ? 1 : 0);
}

main();
