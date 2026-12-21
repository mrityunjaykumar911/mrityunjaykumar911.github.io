import { z } from 'zod';

/**
 * Shape of src/data/resume.yaml.
 *
 * Parsed at build time, so a renamed key, a missing required field or a
 * malformed URL fails `astro build` instead of shipping a broken page.
 * `.strict()` on the top level means a typo'd section name is an error too.
 */

/** Year-month ("2022-05") or bare year ("2020"). */
const yearMonth = z
  .string()
  .regex(/^\d{4}(-\d{2})?$/, 'expected "YYYY" or "YYYY-MM"');

/** Site-relative ("/cv/x.pdf"), absolute, or mailto. */
const href = z
  .string()
  .refine(
    (v) => v.startsWith('/') || /^(https?:|mailto:)/.test(v),
    'expected an absolute URL, a mailto: link, or a root-relative path'
  );

/** A flag name used to select optional résumé content. */
const flag = z.string().min(1).optional();

const profile = z.object({
  name: z.string(),
  pronunciation: z.string().optional(),
  /** Current job title — drives the hero eyebrow and the <title>. */
  role: z.string(),
  focus: z.string(),
  company: z.string(),
  location: z.string(),
  /** Years of experience, e.g. "10+". The one source for every "N years" line. */
  years: z.string().regex(/^\d+\+$/),
  email: z.string().email(),
  avatar: z.string(),
  resumePdf: z.string(),
  /** Large hero claim. Plain text. */
  headline: z.string(),
  /** Paragraph under the hero headline. */
  intro: z.string(),
  /**
   * Three published figures. On the homepage they sit on the raised card beside
   * the hero claim; on the detailed résumé they form the strip above experience.
   * Only figures already on the published résumé.
   */
  signals: z.array(z.object({
    value: z.string(),
    label: z.string(),
  })).length(3),
  /** Paragraphs for the About section. */
  about: z.array(z.string()).min(1),
  /** Spec rows beside the hero: short label, short value. Plain text. */
  facts: z.array(z.object({ label: z.string(), value: z.string() })).min(1).max(4).optional(),
  /** One line under the hero's spec rows: where I am now and next. Plain text. */
  status: z.string().optional(),
  /**
   * Seasonal teaser in the homepage hero: a gift that opens to `detail`, with snow behind the
   * hero and Trajectory wrapped as a gift. Optional; remove it and all of it goes. Plain text;
   * never the company's name or a start date.
   * `until` (YYYY-MM-DD) is the last day of the season: each visitor's browser checks its own
   * date, so the page returns to the everyday design the next day with no rebuild.
   */
  teaser: z
    .object({
      summary: z.string(),
      detail: z.string(),
      // YAML reads an unquoted 2026-12-26 as a date; accept both spellings.
      until: z.preprocess(
        (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v),
        z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'until must be YYYY-MM-DD'),
      ),
    })
    .optional(),
  /** The "Next" panel: where I am going. Plain text; the company stays unnamed. */
  next: z.object({ label: z.string(), title: z.string(), body: z.string() }).optional(),
  /** Heading for the closing contact section. */
  contactHeading: z.string(),
  /** Three proof points supporting the closing elevator pitch. */
  contactAreas: z.array(z.string()).length(3),
  /** <meta description> / OpenGraph / JSON-LD. Plain text. */
  tagline: z.string(),
  summary: z.string(),
});

const link = z.object({
  label: z.string(),
  handle: z.string(),
  href,
  icon: z.enum(['github', 'linkedin', 'mail', 'file', 'link']),
});

/** One cell of the About capability grid. */
const capability = z.object({
  label: z.string(),
  value: z.string(),
});

const skillGroup = z.object({
  group: z.string(),
  items: z.array(z.string()).min(1),
});

const bulletGroup = z.object({
  title: z.string().nullable().default(null),
  bullets: z.array(z.string()).min(1),
  flag,
});

const role = z.object({
  company: z.string(),
  role: z.string(),
  location: z.string(),
  start: yearMonth,
  /** null means the role is current. */
  end: yearMonth.nullable().default(null),
  /** The one-paragraph description shown in the Work list. */
  summary: z.string(),
  /** Short area labels rendered as mono tags. */
  tags: z.array(z.string()).default([]),
  /** Optional bullets under the paragraph (mostly used by the preview overlay). */
  lead: z.array(z.string()).default([]),
  /** Optional deeper breakdown behind a "Full detail" toggle. */
  detail: z.array(bulletGroup).default([]),
  /** Hide the whole role unless the flag is active. */
  flag,
});

const school = z.object({
  school: z.string(),
  degree: z.string(),
  location: z.string(),
  start: z.coerce.string(),
  end: z.coerce.string(),
});

/** One entry in the Research & Systems section. */
const researchNote = z.object({
  type: z.string(),
  title: z.string(),
  meta: z.string(),
  href: href.nullable().default(null),
  flag,
});

const research = z.object({
  feature: z.object({
    label: z.string(),
    title: z.string(),
    body: z.string(),
    link: z
      .object({ href, text: z.string() })
      .nullable()
      .default(null),
  }),
  notes: z.array(researchNote).min(1),
  /** The newest published item, shown in the strip above the homepage bar. Null hides the strip. */
  latest: z
    .object({ label: z.string(), title: z.string(), href })
    .nullable()
    .default(null),
});

/** A graduate coursework or lab project: title, one sentence, then course or lab. */
const project = z.object({
  title: z.string(),
  summary: z.string(),
  context: z.string(),
});

export const resumeSchema = z
  .object({
    profile,
    links: z.array(link).min(1),
    capabilities: z.array(capability).min(1),
    /** Not rendered directly — feeds JSON-LD `knowsAbout`. */
    skills: z.array(skillGroup),
    experience: z.array(role).min(1),
    research,
    projects: z.array(project).default([]),
    education: z.array(school),
  })
  .strict();

/**
 * Shape of the optional, git-ignored `src/data/resume.local.yaml`.
 *
 * Every key is optional. `profile` is shallow-merged over the public profile;
 * `experienceOverrides` is keyed by `company` and merged over that role.
 * Typically the whole overlay carries a single `flag`.
 */
export const localOverlaySchema = z
  .object({
    flag,
    profile: profile.partial().optional(),
    experienceOverrides: z
      .record(
        z.string(),
        z
          .object({
            role: z.string(),
            summary: z.string(),
            tags: z.array(z.string()),
            lead: z.array(z.string()),
            detail: z.array(bulletGroup),
            flag,
          })
          .partial()
      )
      .optional(),
  })
  .strict();

export type LocalOverlay = z.infer<typeof localOverlaySchema>;
export type Resume = z.infer<typeof resumeSchema>;
export type Role = z.infer<typeof role>;
export type BulletGroup = z.infer<typeof bulletGroup>;
export type ResearchNote = z.infer<typeof researchNote>;
export type Research = z.infer<typeof research>;
export type Project = z.infer<typeof project>;
export type Link = z.infer<typeof link>;
export type Capability = z.infer<typeof capability>;
export type SkillGroup = z.infer<typeof skillGroup>;
export type School = z.infer<typeof school>;
