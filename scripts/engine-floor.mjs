// Engine floor: shared scanner for formal/engines. One parser and one feature
// table (formal/engines/floor.json) serve three consumers:
//   1. scanSource()  -> the usage classes the TLA+ model is instantiated with
//   2. checkCss()    -> the byte-level check of what dist/ actually ships
//   3. stripForEngine() -> the CSS an old engine is left with, for the
//      Playwright emulation in tests/e2e/engine-floor.spec.ts
// The parser is deliberately small: it handles comments, strings, parens and
// nested blocks, which is all that Lightning CSS output and our source contain.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

export function loadFloor(root = process.cwd()) {
  const floor = JSON.parse(readFileSync(path.join(root, 'formal', 'engines', 'floor.json'), 'utf8'));
  floor.min = Math.min(...floor.engines.map((engine) => engine.chromium));
  return floor;
}

// ---------------------------------------------------------------- parsing

/** Parse CSS into nodes: {type:'decl',prop,value} | {type:'block',prelude,children}. */
export function parseCss(text) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0;
  function parseList() {
    const nodes = [];
    let buf = '';
    let paren = 0;
    let quote = null;
    while (i < src.length) {
      const c = src[i];
      if (quote) {
        buf += c;
        if (c === '\\') { buf += src[i + 1] ?? ''; i += 2; continue; }
        if (c === quote) quote = null;
        i += 1;
        continue;
      }
      if (c === '"' || c === "'") { quote = c; buf += c; i += 1; continue; }
      if (c === '(') paren += 1;
      if (c === ')') paren -= 1;
      if (paren === 0 && c === '{') {
        i += 1;
        const prelude = buf.trim();
        buf = '';
        nodes.push({ type: 'block', prelude, children: parseList() });
        continue;
      }
      if (paren === 0 && c === '}') { i += 1; pushDecl(nodes, buf); return nodes; }
      if (paren === 0 && c === ';') { i += 1; pushDecl(nodes, buf); buf = ''; continue; }
      buf += c;
      i += 1;
    }
    pushDecl(nodes, buf);
    return nodes;
  }
  function pushDecl(nodes, raw) {
    const text = raw.trim();
    if (!text) return;
    if (text.startsWith('@')) { nodes.push({ type: 'statement', text }); return; }
    const colon = text.indexOf(':');
    if (colon < 0) return;
    nodes.push({ type: 'decl', prop: text.slice(0, colon).trim().toLowerCase(), value: text.slice(colon + 1).trim() });
  }
  return parseList();
}

export function serializeCss(nodes) {
  return nodes.map((node) => {
    if (node.type === 'decl') return `${node.prop}:${node.value};`;
    if (node.type === 'statement') return `${node.text};`;
    return `${node.prelude}{${serializeCss(node.children)}}`;
  }).join('');
}

// ---------------------------------------------------------------- features

function compile(floor) {
  const out = [];
  for (const [id, spec] of Object.entries(floor.features)) {
    if (!spec.detect) continue;
    const at = spec.detect.indexOf(':');
    const kind = spec.detect.slice(0, at);
    const pattern = spec.detect.slice(at + 1);
    out.push({ id, ...spec, where: kind, re: pattern ? new RegExp(kind === 'prop' ? `^(?:${pattern})$` : pattern, 'i') : null });
  }
  return out;
}

const MEDIA_RANGE = /\(\s*[a-z-]*(width|height|aspect-ratio|resolution)\s*[<>]=?|[<>]=?\s*[a-z-]*(width|height|aspect-ratio|resolution)\s*\)|[<>]=?\s*[\d.]+[a-z]*\s*\)/i;
const MEDIA_MINMAX = /\((min|max)-(width|height)\s*:/i;

function blockFeatures(prelude, compiled) {
  const found = [];
  if (prelude.startsWith('@')) {
    if (/^@media\b/i.test(prelude)) {
      if (MEDIA_RANGE.test(prelude)) found.push('mq-range');
      else if (MEDIA_MINMAX.test(prelude)) found.push('mq-minmax');
    }
    for (const f of compiled) if (f.where === 'atrule' && prelude.toLowerCase().startsWith(f.re.source.toLowerCase())) found.push(f.id);
  } else {
    for (const f of compiled) if (f.where === 'selector' && f.re.test(prelude)) found.push(f.id);
  }
  return found;
}

const GAP_PROP = /^(gap|row-gap|column-gap)$/;
/** Flex gap: a gap on a rule that does not make a grid. Needs the rule's other declarations. */
function isFlexGap(decl, siblings) {
  if (!GAP_PROP.test(decl.prop) || /^(0[a-z%]*\s*)+$/i.test(decl.value)) return false;
  return !siblings.some((n) => n.type === 'decl' && n.prop === 'display' && /grid/i.test(n.value));
}

function declFeatures(decl, compiled, siblings = []) {
  const found = [];
  if (compiled.some((f) => f.where === 'flexgap') && isFlexGap(decl, siblings)) found.push('flex-gap');
  for (const f of compiled) {
    if (f.where === 'prop' && f.re.test(decl.prop)) found.push(f.id);
    else if (f.where === 'value' && f.re.test(decl.value)) found.push(f.id);
    else if (f.where === 'decl' && f.re.test(`${decl.prop}:${decl.value}`)) found.push(f.id);
  }
  return found;
}

function contextOf(stack) {
  for (const prelude of stack) {
    if (/^@(-webkit-)?keyframes\b/i.test(prelude)) return 'keyframes';
    if (/^@media[^{]*prefers-reduced-motion/i.test(prelude)) return 'motion';
  }
  const selector = [...stack].reverse().find((prelude) => !prelude.startsWith('@')) ?? '';
  if (/\[data-reveal\]/.test(selector)) return 'motion';
  if (/:(hover|active|focus)\b/.test(selector)) return 'interaction';
  return 'essential';
}

/** Does an @supports prelude positively guard this feature? */
function supportsGuards(stack, floor, feature) {
  const probe = floor.features[feature]?.probe;
  if (!probe) return false;
  return stack.some((prelude) => /^@supports\b/i.test(prelude) && !/^@supports\s+not\b/i.test(prelude) && prelude.includes(probe));
}

/**
 * Every use of a tracked feature in a stylesheet, as
 * {feature, ctx: 'essential'|'exempt', guard: 'none'|'fallback'|'supports', where}.
 */
export function scanCss(text, floor, { shimmed = false } = {}) {
  const compiled = compile(floor);
  // A feature with a runtime shim is guarded wherever the page ships that shim.
  const shimGuard = (feature) => (shimmed && floor.features[feature].shim ? 'shim' : 'none');
  const uses = [];
  const beyond = (ids) => ids.some((id) => floor.features[id].since > floor.min);
  function classify(stack, feature) {
    const spec = floor.features[feature];
    const ctx = spec.kind === 'cosmetic' || contextOf(stack) !== 'essential' ? 'exempt' : 'essential';
    return ctx;
  }
  function walk(nodes, stack) {
    const props = new Set(nodes.filter((n) => n.type === 'decl').map((n) => n.prop));
    if (['top', 'right', 'bottom', 'left'].every((p) => props.has(p))) {
      uses.push({ feature: 'tlbr', ctx: classify(stack, 'tlbr'), guard: 'none', where: stack.at(-1) ?? '' });
    }
    nodes.forEach((node, index) => {
      if (node.type === 'block') {
        const inner = [...stack, node.prelude];
        for (const feature of blockFeatures(node.prelude, compiled)) {
          uses.push({ feature, ctx: classify(inner, feature), guard: supportsGuards(stack, floor, feature) ? 'supports' : 'none', where: node.prelude.slice(0, 120) });
        }
        walk(node.children, inner);
        return;
      }
      if (node.type !== 'decl') return;
      for (const feature of declFeatures(node, compiled, nodes)) {
        let guard = shimGuard(feature);
        if (supportsGuards(stack, floor, feature)) guard = 'supports';
        else if (nodes.slice(0, index).some((prev) => prev.type === 'decl' && prev.prop === node.prop && !beyond(declFeatures(prev, compiled, nodes)))) guard = 'fallback';
        uses.push({ feature, ctx: classify(stack, feature), guard, where: `${stack.at(-1) ?? ''} { ${node.prop}: ${node.value} }`.slice(0, 160) });
      }
    });
  }
  walk(parseCss(text), []);
  return uses;
}

/** The NoLayoutLoss predicate of EngineFloor.tla, evaluated on real bytes. */
export function lost(uses, floor, engine = floor.min) {
  return uses.filter((use) => use.ctx === 'essential' && use.guard === 'none' && floor.features[use.feature].since > engine);
}

// ---------------------------------------------------------------- files

export function cssOfFile(file) {
  const text = readFileSync(file, 'utf8');
  if (file.endsWith('.css')) return text;
  return [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
}

export function filesUnder(dir, exts) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...filesUnder(full, exts));
    else if (exts.some((ext) => entry.endsWith(ext))) out.push(full);
  }
  return out.sort();
}

/** Does the shared layout ship every runtime shim named in floor.json? */
export function layoutShips(root, floor) {
  return Object.values(floor.features).filter((spec) => spec.shim).every((spec) => {
    const layout = readFileSync(path.join(root, spec.shim.layout), 'utf8');
    return layout.includes(spec.shim.marker) && layout.includes(path.basename(spec.shim.source));
  });
}

/** Does a built HTML page carry the shim's marker? */
export function pageShips(html, floor) {
  return Object.values(floor.features).filter((spec) => spec.shim).every((spec) => html.includes(spec.shim.marker));
}

export function scanSource(root, floor) {
  const uses = [];
  const shimmed = layoutShips(root, floor);
  for (const file of filesUnder(path.join(root, 'src'), ['.astro', '.css'])) {
    for (const use of scanCss(cssOfFile(file), floor, { shimmed })) uses.push({ ...use, file: path.relative(root, file) });
  }
  return uses;
}

/** True iff astro.config.mjs pins Vite's cssTarget to the floor from floor.json. */
export function configPinsFloor(root) {
  const config = readFileSync(path.join(root, 'astro.config.mjs'), 'utf8');
  return /cssTarget:\s*floorCssTarget\b/.test(config)
    && /const floorCssTarget\s*=\s*`chrome\$\{Math\.min\(\.\.\.engineFloor\.engines\.map\(/.test(config)
    && /formal\/engines\/floor\.json/.test(config);
}

// ---------------------------------------------------------------- emulation

/** Is an @supports condition true on an engine at `version`? Conservative: any
 *  probe for a newer feature makes a positive condition false. */
function supportsTrue(prelude, floor, version) {
  const negated = /^@supports\s+not\b/i.test(prelude);
  const cond = prelude.replace(/^@supports\s+(not\s+)?/i, '');
  const newer = Object.values(floor.features).some((spec) => spec.probe && spec.since > version && cond.includes(spec.probe));
  return negated ? newer : !newer;
}

/** The stylesheet as an engine at Chromium `version` keeps it after parsing. */
export function stripForEngine(text, floor, version = floor.min) {
  const compiled = compile(floor);
  const tooNew = (ids) => ids.some((id) => floor.features[id].since > version);
  function filter(nodes) {
    const out = [];
    for (const node of nodes) {
      if (node.type === 'decl') {
        const features = declFeatures(node, compiled, nodes);
        if (!tooNew(features)) out.push(node);
        // Parsed but not laid out (flex gap): keep the value where only the shim can read it.
        else if (features.length === 1 && floor.features[features[0]].shim) out.push({ ...node, prop: `--flexgap-${node.prop}` });
        continue;
      }
      if (node.type !== 'block') { out.push(node); continue; }
      if (/^@supports\b/i.test(node.prelude) && !supportsTrue(node.prelude, floor, version)) continue;
      if (tooNew(blockFeatures(node.prelude, compiled))) continue;
      out.push({ ...node, children: filter(node.children) });
    }
    return out;
  }
  return serializeCss(filter(parseCss(text)));
}
