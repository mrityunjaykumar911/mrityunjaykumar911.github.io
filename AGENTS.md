# Instructions for coding agents

1. Read `FEATURES.md` first. It maps each feature to its files, data and tests, plus recipes
   for common requests. Open only the files it points to; do not read the whole repository.
2. For any visual change, read the Rules section of `DESIGN.md` (v4) before editing.
3. Most content lives in `src/data/resume.yaml`, validated by `src/data/schema.ts`.
4. Run the narrow test from the recipe first, then the full gates before pushing:
   `npm run test:tla`, `npm run test:e2e`, `npm run test:engine79`, `npm run test:method:vqa`.
5. If you add, move or rename a file, update `FEATURES.md` in the same commit;
   `npm run check:map` fails otherwise.
6. Never name the company being joined, never print the email address, keep the homepage free
   of uppercase and monospace text, and keep accent blue for links only.
