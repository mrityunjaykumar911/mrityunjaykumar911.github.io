import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

// A phone number keeps out of everything the site publishes, PDFs included.
// The full CV with the number is built locally and sent directly, never served.
const phoneShape = /(?<![\d./])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g;

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]
  );

// Readable text only: markup, scripts and styles carry numeric attributes
// (SVG viewBoxes, KaTeX sizes) that are not contact details.
const visibleText = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ');

async function pdfText(path: string) {
  const doc = await getDocument({ data: new Uint8Array(readFileSync(path)), useSystemFonts: true }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
  }
  return pages.join('\n');
}

test('published site carries no phone number, PDFs included', async () => {
  const published = files('dist');
  const hits: string[] = [];

  for (const file of published.filter((f) => /\.(html|txt|md|xml|json|tla)$/.test(f))) {
    const raw = readFileSync(file, 'utf8');
    if (/href=["']tel:/i.test(raw)) hits.push(`${file}: tel: link`);
    const text = file.endsWith('.html') ? visibleText(raw) : raw;
    const count = text.match(phoneShape)?.length ?? 0;
    if (count) hits.push(`${file}: ${count} phone-shaped string(s)`);
  }

  const pdfs = published.filter((f) => f.endsWith('.pdf'));
  expect(pdfs.length, 'the CV PDF is part of the build').toBeGreaterThan(0);
  for (const file of pdfs) {
    const text = await pdfText(file);
    expect(text.length, `${file} has extractable text`).toBeGreaterThan(200);
    if (/\b(?:Mobile|Phone|Tel)\s*:/i.test(text)) hits.push(`${file}: phone label`);
    const count = text.match(phoneShape)?.length ?? 0;
    if (count) hits.push(`${file}: ${count} phone-shaped string(s)`);
  }

  // Report locations and counts only, never the matched digits.
  expect(hits).toEqual([]);
});
