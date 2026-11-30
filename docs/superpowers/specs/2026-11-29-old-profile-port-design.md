# Port the Stony Brook profile into the site

Status: draft, awaiting approval. Size: small change.

## Goal

Bring over what the old profile (www3.cs.stonybrook.edu/~mrkumar) has that the
site lacks, in the style MTS engineers at OpenAI and Anthropic use on their own
pages: short prose, stacked entries, links a reader can check. No new claims.

## What the audit found

- Experience at VMware, Talentica and MediaTek is already in `resume.yaml` and
  renders on latest.html. Nothing to port.
- `profile.pronunciation` ("MRIT-yen-jay koo-MARR") is in the data but no page
  renders it.
- The five projects sit in `research.notes` as bare titles beside the
  publications, with no description.
- The music recommender link (sbu-musicx.up.railway.app) is dead.

## Approaches

- A. Add to the current design (chosen). Small, keeps the Apple hero and PR #23.
- B. Rebuild the homepage as MTS-style prose. Rejected: undoes the hero work.

## Changes

1. Pronunciation: one line opening the Background section on both pages,
   rendered from `profile.pronunciation`.
2. Projects: new `projects` list in the schema and data; remove the five
   entries from `research.notes`. Render on latest.html after Research as
   stacked entries: title, one sentence from the old page, then course or lab.
   Section heading says these are Stony Brook coursework and lab projects.
   No links (none exist; the one that did is dead).
3. While on latest.html: drop the "03 / Background" numbered eyebrow.

## Not porting

Skills lists, awards, languages, Twitter and Quora links. None of the
reference MTS pages carry them, and they dilute the systems story.

## Tests

- site.spec: pronunciation renders once per page; the projects section has
  five entries, each with a description; projects no longer appear in the
  research index.
- Slop audit runs over latest.html at 1440 and 390 and stays green.
- No figures added, so the provenance test is unaffected.

## Delivery

Branch `old-profile-port` from master. Screenshots at 1440 and 390 before the
PR; PR carries them.
