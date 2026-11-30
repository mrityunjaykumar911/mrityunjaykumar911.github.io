# Old Profile Port Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render the pronunciation that is already in the data, and give the five Stony Brook projects their own described section on latest.html.

**Architecture:** Data stays in `src/data/resume.yaml`, validated by Zod in `schema.ts`. `About.astro` gains a `pronunciation` prop. A new `Projects.astro` renders a new top-level `projects` array, and the five project entries move out of `research.notes`.

**Tech Stack:** Astro, Zod, YAML, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-old-profile-port-design.md`

## Global Constraints

- No new claims or figures. Project copy comes only from the old profile page.
- No em dashes in any published copy (an existing test enforces this).
- No eyebrows, no numbered markers, no cards, no arrows on links (the slop audit enforces this).
- Run tests with `PLAYWRIGHT_BROWSERS_PATH=/tmp/pwb`, after running `pkill -f "astro preview"`.
- Never print `site.spec.ts` output that could contain the email address. Report pass or fail counts only.

## Review Focus

1. Markdown export (`/resume.md`) loses the projects once they leave `research.notes`. Readers of the export expect them. Covered by the Task 2 test.
2. Projects section overflows at 390px. Covered by the Task 2 test.
3. The homepage gains the projects section and gets longer. Expected: it stays on latest.html only. Covered by the Task 2 test.
4. The pronunciation renders twice, or in the sr-only h1. Expected: exactly once, visible, inside Background. Covered by the Task 1 test.
5. The slop audit flags the new section (everything-in-cards, one-word-lines). Expected: green. Covered by the existing audit run in Task 3.

---

### Task 1: Pronunciation and Background eyebrow

**Files:**
- Modify: `src/components/About.astro`, `src/components/ResumePage.astro:181`
- Test: `tests/e2e/site.spec.ts`

**Interfaces:**
- Produces: `About` prop `pronunciation?: string`.

- [ ] **Step 1: Write the failing test** `'pronunciation renders once, visibly, in Background'`. For `'/'` and `'/latest.html'`, assert `page.locator('#about').getByText('My name is pronounced MRIT-yen-jay koo-MARR.')` has count 1 and is visible. Assert `page.getByText('MRIT-yen-jay koo-MARR')` has count 1 page-wide. On `/latest.html`, assert `#about` has no text matching `/\d{2}\s*\/\s*Background/`.
- [ ] **Step 2: Run it and confirm it fails.** Run `npx playwright test -g "pronunciation"`. Expected: FAIL, count 0.
- [ ] **Step 3: Implement.** Add the `pronunciation?: string` prop. When set, render `<p class="pronunciation">My name is pronounced {pronunciation}.</p>` as the first paragraph of both the compact and the full branch. Delete the `<p class="eyebrow">03 / Background</p>` line. Pass `pronunciation={profile.pronunciation}` from ResumePage. The style matches the existing body paragraphs, with no special treatment.
- [ ] **Step 4: Run it and confirm it passes.** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Render pronunciation in Background; drop numbered eyebrow`.

### Task 2: Graduate projects section

**Files:**
- Create: `src/components/Projects.astro`
- Modify: `src/data/schema.ts`, `src/data/resume.yaml:324-338`, `src/components/ResumePage.astro:180`, `src/lib/resume-markdown.ts:81`
- Test: `tests/e2e/site.spec.ts`

**Interfaces:**
- Produces: schema `project = z.object({ title: z.string(), summary: z.string(), context: z.string() })`, a top-level `projects: z.array(project).default([])`, and `export type Project`. Component `Projects` with props `{ id: string; projects: Project[] }`.

- [ ] **Step 1: Write the failing test** `'detailed resume lists graduate projects apart from publications'`.
  - On `/latest.html`, `#projects` has an h2 with text `Graduate projects` and exactly 5 `li`. Each `li` has an h3 and a non-empty `.project-summary`. `#projects a` has count 0.
  - `#research` contains none of the text `Raft`, `MapReduce`, `backup filesystem`.
  - At 390px width, `#projects` has `scrollWidth <= clientWidth`.
  - On `/`, `#projects` has count 0.
  - `request.get('/resume.md')` text contains `## Graduate Projects` and all 5 titles.
- [ ] **Step 2: Run it and confirm it fails.** Run `npx playwright test -g "graduate projects"`. Expected: FAIL, `#projects` not found.
- [ ] **Step 3: Implement the schema and data.** Delete the five project entries from `research.notes`, from "Systems project" through "Project". Add the following `projects:` block before `education:`. This is fixed copy:

  | title | summary | context |
  |---|---|---|
  | Fault-tolerant key-value store on Raft | A sharded, replicated key-value store built on the Raft consensus protocol. | CSE 535 Asynchronous Systems Lab, Stony Brook |
  | Distributed MapReduce library | A MapReduce library modeled on the original paper that recovers from worker failures. | CSE 535 Asynchronous Systems Lab, Stony Brook |
  | Versioned backup filesystem for the Linux kernel | A stackable filesystem that saves a backup on each successful write, delete, and rename, with queue-based versioning and a retention policy. | FSL, Stony Brook |
  | File encryption system call | A Linux system call that encrypts and decrypts files with AES through the kernel crypto API. | FSL, Stony Brook |
  | Mood- and activity-based music recommender | Recommends music from the listener’s mood and current activity. | Data Visualization Lab, Stony Brook |

- [ ] **Step 4: Implement the component.** `Projects.astro` contains:
  - `<section id={id} aria-labelledby>` with h2 `Graduate projects`.
  - One prose line: `Coursework and lab projects from my master’s at Stony Brook.`
  - An `<ol>` of `li`. Each `li` holds an h3 title, `p.project-summary`, and `p.project-context` in `--ink-soft`.
  - Section chrome copied from `Research.astro` (content width, top hairline, padding).
  - Stacked entries, with no cards and no grid.

  In ResumePage, render it after Research only when `!isPublicationHome`. In `resume-markdown.ts`, add a `## Graduate Projects` section after the research notes, with one `- **{title}:** {summary} ({context})` line per project.
- [ ] **Step 5: Run it and confirm it passes.** Run the same command. Expected: PASS.
- [ ] **Step 6: Commit.** Message: `Give graduate projects their own described section`.

### Task 3: Verify, screenshot, PR

- [ ] **Step 1: Run the full suite.** Run `pkill -f "astro preview"; npm run build && PLAYWRIGHT_BROWSERS_PATH=/tmp/pwb npx playwright test`. Expected: everything passes, including the slop audit on `/latest.html` at 1440 and 390, and the em dash test. The 2 Windows-only visual tests are skipped.
- [ ] **Step 2: Take screenshots.** Capture latest.html at 1440x900 and 390x844 (Background and Projects in view), and the homepage Background at 390. Look at each one, then send them to the user.
- [ ] **Step 3: Wait for the user's go-ahead.** Then commit the spec and plan, push with the hook, and open the PR through `gh api .../pulls` with the screenshots attached.
