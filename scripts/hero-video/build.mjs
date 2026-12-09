#!/usr/bin/env node
/**
 * scripts/hero-video/build.mjs
 *
 * Produces the homepage hero background video from a real GitHub Actions run.
 * Every pixel comes from that run — nothing is staged, mocked or retyped.
 * The video is a build artifact reproducible from any green run ID.
 *
 * Usage:
 *   RUN_ID=47883697700 PR=47 npm run hero:build
 *
 * See docs/hero-video-seed.md for the full specification.
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, readFileSync, readdirSync,
  rmSync, writeFileSync, statSync,
} from 'node:fs';
import { join, resolve, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(__dirname, '../..');

// ── Configuration ──────────────────────────────────────────────────────

const REPO  = 'mrityunjaykumar911/mrityunjaykumar911.github.io';
const RUN_ID = process.env.RUN_ID ?? '47883697700';
const PR     = process.env.PR     ?? '47';
const AUTH   = process.env.AUTH
  ?? join(process.env.USERPROFILE ?? process.env.HOME ?? '', '.secrets', 'gh-auth.json');

const VIEWPORT      = { width: 1536, height: 864 };
const DEVICE_SCALE  = 1.25;          // 1536 × 1.25 = 1920, 864 × 1.25 = 1080
const FRAME_W       = VIEWPORT.width  * DEVICE_SCALE;   // 1920
const FRAME_H       = VIEWPORT.height * DEVICE_SCALE;   // 1080
const FPS           = 30;
const SHOT_SECONDS  = 6;
const SHOT_FRAMES   = FPS * SHOT_SECONDS;                // 180
const HOLD_START    = Math.round(FPS * 0.5);             //  15 frames
const SCROLL_LEN    = Math.round(FPS * 4.5);             // 135 frames
// HOLD_END is implicit: SHOT_FRAMES - HOLD_START - SCROLL_LEN = 30

const TRIM_S   = 5.0;    // trim each raw shot to 5 s before joining
const XFADE_S  = 0.5;    // crossfade duration between adjacent shots

const SCRATCH = resolve(ROOT, '.tmp-hero-build');
const OUTPUT  = resolve(ROOT, 'public', 'media', 'hero');

// Size limits from the spec (bytes).
const LIMITS = {
  'hero-1920.mp4':        2.5  * 1024 * 1024,
  'hero-1920.webm':       2    * 1024 * 1024,
  'hero-1080x1350.mp4':   1.2  * 1024 * 1024,
  'hero-poster-1920.webp': 120 * 1024,
  'hero-poster-1080.webp':  80 * 1024,
};

// ── Utilities ──────────────────────────────────────────────────────────

/** Run a command, return trimmed stdout. */
function sh(cmd, args, opts = {}) {
  const tag = `${cmd} ${args.slice(0, 4).join(' ')}`;
  console.log(`  $ ${tag}${args.length > 4 ? ' ...' : ''}`);
  return execFileSync(cmd, args, {
    encoding: 'utf8', maxBuffer: 50 * 1024 * 1024, ...opts,
  }).trim();
}

/** Run a command, return raw Buffer. */
function shBuf(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { maxBuffer: 50 * 1024 * 1024, ...opts });
}

/** Cubic ease-in-out: t in [0, 1] -> [0, 1]. */
function easeInOut(t) {
  return t < 0.5
    ? 4 * t * t * t
    : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function ensureDir(dir) { mkdirSync(dir, { recursive: true }); }

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Convert a Windows path to forward-slash form for ffmpeg patterns. */
function ffPath(p) { return p.split('\\').join('/'); }

// ── Preflight ──────────────────────────────────────────────────────────

function preflight() {
  console.log('Preflight checks');

  for (const bin of ['ffmpeg', 'ffprobe']) {
    try { sh(bin, ['-version']); }
    catch { throw new Error(`${bin} not found on PATH`); }
  }
  try { sh('gh', ['--version']); }
  catch { throw new Error('gh not found on PATH'); }

  if (!existsSync(AUTH)) {
    console.log('  AUTH    (none — public repo, proceeding without sign-in)');
  }

  console.log(`  RUN_ID  ${RUN_ID}`);
  console.log(`  PR      ${PR}`);
  console.log(`  AUTH    ${AUTH}`);
  console.log(`  SCRATCH ${SCRATCH}`);
  console.log(`  OUTPUT  ${OUTPUT}`);
}

// ── GitHub API helpers ─────────────────────────────────────────────────

function fetchRunMeta() {
  console.log('\nFetching run metadata');
  const jobsRaw = sh('gh', [
    'api', `repos/${REPO}/actions/runs/${RUN_ID}/jobs`, '--paginate',
  ]);
  const { jobs } = JSON.parse(jobsRaw);

  const runRaw = sh('gh', ['api', `repos/${REPO}/actions/runs/${RUN_ID}`]);
  const run = JSON.parse(runRaw);
  const commitSha = run.head_sha;

  console.log(`  ${jobs.length} jobs, commit ${commitSha.slice(0, 7)}`);
  return { jobs, commitSha };
}

function findStep(jobs, jobName, stepName) {
  const job = jobs.find(j => j.name === jobName);
  if (!job) {
    throw new Error(
      `Job "${jobName}" not found. Available: ${jobs.map(j => j.name).join(', ')}`,
    );
  }
  const step = job.steps?.find(s => s.name === stepName);
  if (!step) {
    throw new Error(
      `Step "${stepName}" not in job "${jobName}". Available: ${job.steps?.map(s => s.name).join(', ')}`,
    );
  }
  return { jobId: job.id, stepNumber: step.number, jobName: job.name, stepName: step.name };
}

// ── Page treatment ─────────────────────────────────────────────────────
//
// Allowed: changing presentation (dark mode, hiding chrome, centering).
// Never allowed: editing, retyping, reordering or hiding log/diff lines.

const HIDDEN_SELECTORS = [
  '.AppHeader', '.js-header-wrapper', 'header[role="banner"]',
  '.Layout-sidebar',
  '.js-notification-indicator', '.notification-indicator',
  '.avatar:not(.file-info .avatar)', '.TimelineItem-avatar',
  '[data-testid="re-run-button"]', '[aria-label="Show options"]',
  '.gh-header-actions',
  '.js-flash-container', '.flash',
  '.pr-toolbar', '.diffbar',
  '.js-sticky-offset-scroll',
];

function treatmentCSS() {
  const hide = HIDDEN_SELECTORS.join(',\n  ');
  return `
/* Force dark mode */
html[data-color-mode="dark"][data-dark-theme="dark"] { color-scheme: dark; }

/* Hide site chrome */
${hide} { display: none !important; }

/* No cursor */
* { cursor: none !important; }

/* Centre the content panel at 960 px (50 % of 1920 px frame) */
.repository-content,
.Layout-main,
.container-xl,
.container-lg,
.js-diff-progressive-container,
.js-check-suite-details,
main .container-lg {
  max-width: 960px !important;
  margin-left: auto !important;
  margin-right: auto !important;
}

/* Kill all motion */
*, *::before, *::after {
  animation-duration:   0s !important;
  animation-delay:      0s !important;
  transition-duration:  0s !important;
  transition-delay:     0s !important;
  caret-color: transparent !important;
  scroll-behavior: auto !important;
}`;
}

async function applyTreatment(page) {
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-color-mode', 'dark');
    document.documentElement.setAttribute('data-dark-theme', 'dark');
  });
  await page.addStyleTag({ content: treatmentCSS() });
  await page.waitForTimeout(300);
}

// ── Shot definitions ───────────────────────────────────────────────────

function buildShots(jobs) {
  const step2 = findStep(jobs, 'test', 'Run browser tests');
  const step3 = findStep(
    jobs, 'test',
    'Check formal models, overlay refinement and disclosure policy',
  );

  return [
    // Shot 1 — PR diff (the code change)
    {
      name: 'shot1-agent',
      url: `https://github.com/${REPO}/pull/${PR}/files`,
      stepMeta: null,
      async setup(page) {
        // GitHub's authenticated view redirects /files to /changes (React SPA).
        // Wait for the diff content to render.
        await page.waitForSelector(
          '[data-testid="diff-content"], .file',
          { timeout: 30_000 },
        );
        // Extra wait for the React SPA to finish rendering diffs.
        await page.waitForTimeout(5000);

        // Locate the target file header (works with both old and new view).
        // New view: h3 with file name text. Old view: .file-header.
        const fileHeader = page.locator(
          '[class*="file-name"], .file-header',
        ).filter({ hasText: 'LatestStrip.astro' }).first();
        await fileHeader.waitFor({ timeout: 15_000 });

        await applyTreatment(page);
        await page.evaluate(() => document.fonts.ready);

        const pageY = await page.evaluate(() => window.scrollY);
        const hBox = await fileHeader.boundingBox();
        const scrollStart = Math.max(0, (hBox?.y ?? 0) + pageY - 20);

        // Find the last addition line in the diff.
        // New view uses div[class*="addition"], old view uses .blob-code-addition.
        const lastAdded = page.locator(
          '[class*="addition"], .blob-code-addition',
        ).last();
        await lastAdded.waitFor({ timeout: 10_000 });
        const lBox = await lastAdded.boundingBox();
        let scrollEnd = Math.max(
          scrollStart + 10,
          (lBox?.y ?? 0) + (lBox?.height ?? 0) + pageY - VIEWPORT.height + 60,
        );

        // Cap the scroll range so peak speed stays under 12 px/frame.
        // With cubic ease-in-out, peak = 3 × range / 135. For ≤ 12 px/frame: range ≤ 540.
        const maxRange = 540;
        if (scrollEnd - scrollStart > maxRange) {
          console.log(`  Capping scroll range from ${(scrollEnd - scrollStart).toFixed(0)} to ${maxRange} px`);
          scrollEnd = scrollStart + maxRange;
        }

        return { scrollStart, scrollEnd };
      },
    },

    // Shot 2 — browser test results (the eval)
    {
      name: 'shot2-eval',
      url: `https://github.com/${REPO}/actions/runs/${RUN_ID}/job/${step2.jobId}`,
      stepMeta: step2,
      async setup(page) {
        // Wait for step list to render.
        await page.waitForSelector('details.CheckStep', { timeout: 30_000 });

        // Expand the step — click the summary with force because
        // GitHub's <check-step> custom element intercepts pointer events.
        const step = page.locator('details.CheckStep')
          .filter({ hasText: 'Run browser tests' }).first();
        await step.locator('summary').click({ force: true });
        // The log is fetched asynchronously after expansion.
        await page.waitForTimeout(5000);

        // Wait for log content to appear inside the expanded step.
        const logContainer = step.locator('.js-checks-log-display');
        await logContainer.waitFor({ state: 'attached', timeout: 15_000 });

        await applyTreatment(page);
        await page.evaluate(() => document.fonts.ready);

        // Find the Playwright summary ("N passed") — search all text
        // inside the open step.
        const pageY = await page.evaluate(() => window.scrollY);
        let scrollStart, scrollEnd;

        const passedEl = step.locator('*').filter({ hasText: /\d+\s+passed/ }).last();
        if (await passedEl.count() > 0) {
          const sBox = await passedEl.boundingBox();
          scrollEnd = (sBox?.y ?? 0) + pageY - VIEWPORT.height / 2;
          scrollStart = Math.max(0, scrollEnd - 25 * 20);
        } else {
          console.warn('  Could not find "passed" summary — using fallback range');
          scrollStart = await page.evaluate(() => window.scrollY);
          scrollEnd = scrollStart + 500;
        }

        return { scrollStart, scrollEnd };
      },
    },

    // Shot 3 — TLA+ formal-model check
    {
      name: 'shot3-tla',
      url: `https://github.com/${REPO}/actions/runs/${RUN_ID}/job/${step3.jobId}`,
      stepMeta: step3,
      async setup(page) {
        await page.waitForSelector('details.CheckStep', { timeout: 30_000 });

        const step = page.locator('details.CheckStep')
          .filter({ hasText: 'Check formal models' }).first();
        await step.locator('summary').click({ force: true });
        await page.waitForTimeout(5000);

        const logContainer = step.locator('.js-checks-log-display');
        await logContainer.waitFor({ state: 'attached', timeout: 15_000 });

        await applyTreatment(page);
        await page.evaluate(() => document.fonts.ready);

        // Find the last visible element inside the expanded step.
        const allText = step.locator('.js-checks-log-display *').filter({ hasText: /.+/ });
        const last = allText.last();
        const lBox = await last.boundingBox();
        const pageY = await page.evaluate(() => window.scrollY);
        const scrollEnd =
          (lBox?.y ?? 0) + (lBox?.height ?? 0) + pageY - VIEWPORT.height + 60;
        const scrollStart = Math.max(0, scrollEnd - 25 * 20);

        return { scrollStart, scrollEnd };
      },
    },
  ];
}

// ── Frame capture ──────────────────────────────────────────────────────

async function captureShot(browser, shot, shotDir) {
  console.log(`\nCapturing ${shot.name}`);
  ensureDir(shotDir);

  const ctxOpts = {
    viewport: VIEWPORT,
    deviceScaleFactor: DEVICE_SCALE,
    colorScheme: 'dark',
  };
  if (existsSync(AUTH)) ctxOpts.storageState = AUTH;
  const context = await browser.newContext(ctxOpts);
  const page = await context.newPage();

  await page.goto(shot.url, { waitUntil: 'load', timeout: 90_000 });
  const { scrollStart, scrollEnd } = await shot.setup(page);
  const range = scrollEnd - scrollStart;

  // Warn if max scroll-per-frame exceeds the 12 px acceptance limit.
  // For cubic ease-in-out the peak derivative is 3 × average.
  const maxPxPerFrame = 3 * range / SCROLL_LEN;
  if (maxPxPerFrame > 12) {
    console.warn(
      `  WARNING: peak scroll speed is ${maxPxPerFrame.toFixed(1)} px/frame (limit 12). ` +
      `Range ${range.toFixed(0)} px may be too large.`,
    );
  }

  console.log(
    `  Scroll ${scrollStart.toFixed(0)} -> ${scrollEnd.toFixed(0)} ` +
    `(${range.toFixed(0)} px, peak ${maxPxPerFrame.toFixed(1)} px/frame)`,
  );

  // Capture log text for provenance (shots 2 & 3 only).
  let logText = '';
  if (shot.stepMeta) {
    logText = await page.evaluate(() => {
      const open = document.querySelector('details[open].CheckStep');
      if (!open) return '';
      const container = open.querySelector('.js-checks-log-display');
      if (!container) return '';
      // Grab all leaf text nodes inside the log display.
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
      const lines = [];
      let node;
      while ((node = walker.nextNode())) {
        const t = node.textContent?.trim();
        if (t) lines.push(t);
      }
      return lines.join('\n');
    });
  }

  // Deterministic frame capture: no frame can be dropped.
  for (let i = 0; i < SHOT_FRAMES; i++) {
    let scrollY;
    if (i < HOLD_START) {
      scrollY = scrollStart;
    } else if (i < HOLD_START + SCROLL_LEN) {
      const t = (i - HOLD_START) / SCROLL_LEN;
      scrollY = scrollStart + range * easeInOut(t);
    } else {
      scrollY = scrollEnd;
    }

    await page.evaluate(y => window.scrollTo(0, y), scrollY);
    // Two rAFs: the first schedules layout, the second ensures paint.
    await page.evaluate(
      () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))),
    );

    const frame = join(shotDir, `${String(i).padStart(4, '0')}.png`);
    await page.screenshot({ path: frame, type: 'png' });

    if (i % 30 === 0) process.stdout.write(`  frame ${i}/${SHOT_FRAMES}\r`);
  }
  console.log(`  ${SHOT_FRAMES} frames captured`);

  await context.close();

  return {
    name: shot.name,
    url: shot.url,
    scrollStart: Math.round(scrollStart),
    scrollEnd: Math.round(scrollEnd),
    hiddenSelectors: HIDDEN_SELECTORS,
    logText,
    logSha256: logText ? sha256(logText) : null,
    stepMeta: shot.stepMeta,
  };
}

// ── Encode raw shots ───────────────────────────────────────────────────

function encodeRawShot(shotDir, outPath) {
  const pattern = ffPath(join(shotDir, '%04d.png'));
  sh('ffmpeg', [
    '-y', '-framerate', String(FPS),
    '-i', pattern,
    '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-an',
    ffPath(outPath),
  ]);
}

// ── Gradient overlay ───────────────────────────────────────────────────
//
// Bottom 40 % of the frame darkens to ~20 % luminance so the hero text
// is readable. We generate a raw RGBA buffer (black with alpha ramp),
// convert it to PNG through ffmpeg, then overlay.

function generateGradient(width, height, outPng) {
  const rawPath = outPng + '.raw';
  const buf = Buffer.alloc(width * height * 4);
  const startY = Math.floor(height * 0.6);
  const gradH = height - startY;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const off = (y * width + x) * 4;
      buf[off]     = 0; // R
      buf[off + 1] = 0; // G
      buf[off + 2] = 0; // B
      buf[off + 3] = y < startY
        ? 0
        : Math.min(255, Math.round(255 * ((y - startY) / gradH)));
    }
  }
  writeFileSync(rawPath, buf);

  sh('ffmpeg', [
    '-y',
    '-f', 'rawvideo', '-pixel_format', 'rgba',
    '-video_size', `${width}x${height}`,
    '-i', ffPath(rawPath),
    '-frames:v', '1',
    ffPath(outPng),
  ]);
}

function overlayGradient(videoIn, gradientPng, videoOut) {
  sh('ffmpeg', [
    '-y',
    '-i', ffPath(videoIn),
    '-i', ffPath(gradientPng),
    '-filter_complex', '[0:v][1:v]overlay=0:0:format=auto',
    '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-an',
    ffPath(videoOut),
  ]);
}

// ── Edit and deliver ───────────────────────────────────────────────────

function joinWithCrossfades(shots, outPath) {
  // Each raw shot is 6 s. Trim to TRIM_S, join with XFADE_S crossfades.
  // Final duration = 3 × TRIM_S − 2 × XFADE_S = 14 s.
  const off1 = TRIM_S - XFADE_S;                  // 4.5
  const off2 = 2 * TRIM_S - 2 * XFADE_S;          // 9.0

  sh('ffmpeg', [
    '-y',
    '-i', ffPath(shots[0]), '-i', ffPath(shots[1]), '-i', ffPath(shots[2]),
    '-filter_complex', [
      `[0:v]trim=0:${TRIM_S},setpts=PTS-STARTPTS[a];`,
      `[1:v]trim=0:${TRIM_S},setpts=PTS-STARTPTS[b];`,
      `[2:v]trim=0:${TRIM_S},setpts=PTS-STARTPTS[c];`,
      `[a][b]xfade=transition=fade:duration=${XFADE_S}:offset=${off1}[ab];`,
      `[ab][c]xfade=transition=fade:duration=${XFADE_S}:offset=${off2}[out]`,
    ].join(''),
    '-map', '[out]',
    '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-an',
    ffPath(outPath),
  ]);
}

function makePhoneCut(desktopIn, outPath) {
  // Crop the centred 960 px content panel, scale to 1080 px wide,
  // pad to 1080 × 1350 with black at bottom.
  sh('ffmpeg', [
    '-y', '-i', ffPath(desktopIn),
    '-vf', 'crop=960:1080:480:0,scale=1080:1215,pad=1080:1350:0:0:black',
    '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-an',
    ffPath(outPath),
  ]);
}

/**
 * Encode a final deliverable, re-encoding with higher CRF if the file
 * exceeds the size limit.
 */
function encodeFinal(srcPath, dstPath, codecArgs, limitBytes) {
  for (let crf = 24; crf <= 40; crf += 2) {
    const args = ['-y', '-i', ffPath(srcPath)];
    // Substitute CRF placeholder in codec args.
    for (const a of codecArgs) args.push(a.replace('{CRF}', String(crf)));
    args.push(ffPath(dstPath));
    sh('ffmpeg', args);

    const size = statSync(dstPath).size;
    if (size <= limitBytes) {
      console.log(`  ${dstPath.split(/[/\\]/).pop()}: ${(size / 1024).toFixed(0)} KB (crf ${crf})`);
      return;
    }
    console.log(
      `  ${(size / 1024).toFixed(0)} KB > ${(limitBytes / 1024).toFixed(0)} KB limit, retrying crf ${crf + 2}`,
    );
  }
  console.warn(`  WARNING: could not meet size limit for ${dstPath}`);
}

function extractPoster(videoPath, outPath, limitBytes) {
  for (let q = 80; q >= 20; q -= 10) {
    sh('ffmpeg', [
      '-y', '-i', ffPath(videoPath),
      '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(q),
      ffPath(outPath),
    ]);
    const size = statSync(outPath).size;
    if (size <= limitBytes) {
      console.log(`  ${outPath.split(/[/\\]/).pop()}: ${(size / 1024).toFixed(0)} KB (q ${q})`);
      return;
    }
  }
  console.warn(`  WARNING: could not meet size limit for ${outPath}`);
}

function editAndDeliver(rawShots) {
  console.log('\nEditing and delivering');
  ensureDir(OUTPUT);

  // 1. Join with crossfades
  const joined = join(SCRATCH, 'joined.mp4');
  joinWithCrossfades(rawShots, joined);

  // 2. Desktop gradient
  const gradDesktop = join(SCRATCH, 'gradient-1920x1080.png');
  generateGradient(FRAME_W, FRAME_H, gradDesktop);
  const desktopDark = join(SCRATCH, 'desktop-dark.mp4');
  overlayGradient(joined, gradDesktop, desktopDark);

  // 3. Phone cut from the un-darkened joined (we apply its own gradient)
  const phonePlain = join(SCRATCH, 'phone-plain.mp4');
  makePhoneCut(joined, phonePlain);
  const gradPhone = join(SCRATCH, 'gradient-1080x1350.png');
  generateGradient(1080, 1350, gradPhone);
  const phoneDark = join(SCRATCH, 'phone-dark.mp4');
  overlayGradient(phonePlain, gradPhone, phoneDark);

  // 4. Final deliverables
  console.log('\nEncoding final deliverables');

  encodeFinal(desktopDark, join(OUTPUT, 'hero-1920.mp4'), [
    '-c:v', 'libx264', '-profile:v', 'high',
    '-crf', '{CRF}', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', '-an',
  ], LIMITS['hero-1920.mp4']);

  encodeFinal(desktopDark, join(OUTPUT, 'hero-1920.webm'), [
    '-c:v', 'libvpx-vp9',
    '-crf', '{CRF}', '-b:v', '0',
    '-pix_fmt', 'yuv420p', '-an',
  ], LIMITS['hero-1920.webm']);

  encodeFinal(phoneDark, join(OUTPUT, 'hero-1080x1350.mp4'), [
    '-c:v', 'libx264',
    '-crf', '{CRF}', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', '-an',
  ], LIMITS['hero-1080x1350.mp4']);

  // 5. Posters (first frame of each cut)
  console.log('\nExtracting posters');
  extractPoster(
    join(OUTPUT, 'hero-1920.mp4'),
    join(OUTPUT, 'hero-poster-1920.webp'),
    LIMITS['hero-poster-1920.webp'],
  );
  extractPoster(
    join(OUTPUT, 'hero-1080x1350.mp4'),
    join(OUTPUT, 'hero-poster-1080.webp'),
    LIMITS['hero-poster-1080.webp'],
  );

  return { desktopDark, phoneDark };
}

// ── Manifest & screen-reader description ───────────────────────────────

function writeManifest(shotMetas, commitSha) {
  const manifest = {
    runId: RUN_ID,
    pr: PR,
    commitSha,
    generatedAt: new Date().toISOString(),
    fps: FPS,
    shots: shotMetas.map(m => ({
      name: m.name,
      url: m.url,
      scrollStart: m.scrollStart,
      scrollEnd: m.scrollEnd,
      hiddenSelectors: m.hiddenSelectors,
      logSha256: m.logSha256,
      stepMeta: m.stepMeta
        ? { jobName: m.stepMeta.jobName, stepName: m.stepMeta.stepName }
        : null,
    })),
  };

  const manifestPath = join(SCRATCH, 'manifest.json');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  // Also copy to output for the verify script.
  writeFileSync(join(OUTPUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`\nManifest written to ${manifestPath}`);

  // Screen-reader description
  const md = [
    '# Hero video',
    '',
    'Background video showing one real code change moving through its proof:',
    'the diff, the browser tests, then the TLA+ formal-model check,',
    `all from GitHub Actions run ${RUN_ID} (commit ${commitSha.slice(0, 7)}).`,
    '',
    '## Shots',
    '',
    `| # | Content | Time |`,
    `|---|---------|------|`,
    `| 1 | PR #${PR} diff — LatestStrip.astro | 0 s – ~5 s |`,
    `| 2 | Browser-test results ("N passed") | ~5 s – ~9.5 s |`,
    `| 3 | TLA+ formal-model check (passing) | ~9.5 s – 14 s |`,
    '',
    `Run ID: \`${RUN_ID}\`  `,
    `Commit: \`${commitSha}\``,
  ].join('\n');

  writeFileSync(join(OUTPUT, 'hero-video.md'), md);
}

// ── Main ───────────────────────────────────────────────────────────────

async function main() {
  const t0 = Date.now();
  console.log('hero-video build\n');

  preflight();

  // Clean scratch directory for a fresh build.
  if (existsSync(SCRATCH)) rmSync(SCRATCH, { recursive: true, force: true });
  ensureDir(SCRATCH);

  const { jobs, commitSha } = fetchRunMeta();
  const shots = buildShots(jobs);

  // Launch one browser instance; each shot gets its own context.
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });

  const shotMetas = [];
  const rawPaths = [];

  try {
    for (const shot of shots) {
      const shotDir = join(SCRATCH, shot.name);
      const meta = await captureShot(browser, shot, shotDir);
      shotMetas.push(meta);

      // Encode raw shot to mp4.
      const rawMp4 = join(SCRATCH, `${shot.name}.mp4`);
      console.log(`  Encoding raw ${shot.name}`);
      encodeRawShot(shotDir, rawMp4);
      rawPaths.push(rawMp4);
    }
  } finally {
    await browser.close();
  }

  editAndDeliver(rawPaths);
  writeManifest(shotMetas, commitSha);

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\nDone in ${elapsed} s`);
  console.log(`Deliverables in ${OUTPUT}`);
  console.log('Run  npm run hero:verify  to check acceptance criteria.');
}

main().catch(err => {
  console.error('\nBuild failed:', err.message);
  process.exit(1);
});
