// Flex-gap shim for engines that parse `gap` but do not lay it out in flexbox
// (Chromium < 84; the LG OLED the site is checked on behaves like Chromium 79).
// It reads each flex container's computed gap, direction and wrap, and adds the
// same space as margins on its children. Engines with flex gap return at once.
// Plain ES5 on purpose: this must run on the oldest engine in formal/engines/floor.json.
// Test hook: window.__flexGapShim === 'emulate' (tests/e2e/engine-floor.spec.ts)
// forces it on and reads gaps from --flexgap-* custom properties, which is where
// the floor emulation moves `gap` declarations.
(function () {
  var root = document.documentElement;
  var emulate = window.__flexGapShim === 'emulate';
  if (!emulate) {
    var probe = document.createElement('div');
    probe.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
    probe.appendChild(document.createElement('div'));
    probe.appendChild(document.createElement('div'));
    root.appendChild(probe);
    var supported = probe.scrollHeight === 1;
    root.removeChild(probe);
    if (supported) return;
  }
  root.setAttribute('data-flexgap-shim', '');

  var touched = [];
  function px(value) { var n = parseFloat(value); return isNaN(n) ? 0 : n; }
  function gapsOf(style) {
    if (!emulate) return [px(style.rowGap), px(style.columnGap)];
    var both = (style.getPropertyValue('--flexgap-gap') || '').trim().split(/\s+/);
    var row = style.getPropertyValue('--flexgap-row-gap') || both[0];
    var col = style.getPropertyValue('--flexgap-column-gap') || both[1] || both[0];
    return [px(row), px(col)];
  }
  function remember(el) {
    if (el.__flexGapSaved) return;
    el.__flexGapSaved = [el.style.marginTop, el.style.marginRight, el.style.marginBottom, el.style.marginLeft];
    touched.push(el);
  }
  function add(el, side, amount, base) {
    remember(el);
    el.style[side] = (px(base) + amount) + 'px';
  }
  function inFlow(el) {
    var s = getComputedStyle(el);
    return s.display !== 'none' && s.position !== 'absolute' && s.position !== 'fixed';
  }

  function apply() {
    var i;
    for (i = 0; i < touched.length; i++) {
      var saved = touched[i].__flexGapSaved;
      touched[i].style.marginTop = saved[0]; touched[i].style.marginRight = saved[1];
      touched[i].style.marginBottom = saved[2]; touched[i].style.marginLeft = saved[3];
      touched[i].__flexGapSaved = null;
    }
    touched = [];
    var all = document.body ? document.body.getElementsByTagName('*') : [];
    var jobs = [];
    for (i = 0; i < all.length; i++) {
      var style = getComputedStyle(all[i]);
      if (style.display !== 'flex' && style.display !== 'inline-flex') continue;
      var gaps = gapsOf(style);
      if (!gaps[0] && !gaps[1]) continue;
      var kids = [];
      for (var k = 0; k < all[i].children.length; k++) if (inFlow(all[i].children[k])) kids.push(all[i].children[k]);
      if (kids.length < 2) continue;
      jobs.push({ dir: style.flexDirection, wrap: style.flexWrap !== 'nowrap', row: gaps[0], col: gaps[1], kids: kids });
    }
    // Read every base margin first, then write, so one container's change cannot skew another's read.
    for (i = 0; i < jobs.length; i++) {
      var job = jobs[i];
      job.base = [];
      for (var b = 0; b < job.kids.length; b++) {
        var cs = getComputedStyle(job.kids[b]);
        job.base.push({ top: cs.marginTop, right: cs.marginRight, bottom: cs.marginBottom, left: cs.marginLeft });
      }
    }
    for (i = 0; i < jobs.length; i++) {
      var j = jobs[i];
      var horizontal = j.dir === 'row' || j.dir === 'row-reverse';
      var main = horizontal ? (j.dir === 'row' ? 'marginRight' : 'marginLeft') : (j.dir === 'column' ? 'marginBottom' : 'marginTop');
      var mainBase = horizontal ? (j.dir === 'row' ? 'right' : 'left') : (j.dir === 'column' ? 'bottom' : 'top');
      var mainGap = horizontal ? j.col : j.row;
      for (var n = 0; n < j.kids.length; n++) {
        if (n < j.kids.length - 1 && mainGap) add(j.kids[n], main, mainGap, j.base[n][mainBase]);
      }
      if (!j.wrap) continue;
      // Wrapped lines: space between lines. A line-end item keeps its main-axis margin:
      // removing it frees room, the lines re-flow, and items that wrapped with a real gap
      // would sit touching on one line (seen on /404 in a real Chromium 79).
      // Lines are read once, after the main-axis margins and before any cross-axis write moves them.
      var cross = horizontal ? j.row : j.col;
      if (!cross) continue;
      var line = [0];
      for (var w = 1; w < j.kids.length; w++) {
        var prev = j.kids[w - 1], cur = j.kids[w];
        var wrapped = horizontal ? cur.offsetTop > prev.offsetTop + 1 : cur.offsetLeft > prev.offsetLeft + 1;
        line.push(line[w - 1] + (wrapped ? 1 : 0));
      }
      for (var m = 0; m < j.kids.length; m++) {
        if (line[m] > 0) add(j.kids[m], horizontal ? 'marginTop' : 'marginLeft', cross, j.base[m][horizontal ? 'top' : 'left']);
      }
    }
  }

  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    (window.requestAnimationFrame || setTimeout)(function () { queued = false; apply(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule);
  else schedule();
  window.addEventListener('load', schedule);
  window.addEventListener('resize', schedule);
  if (window.MutationObserver) {
    new MutationObserver(schedule).observe(root, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'open', 'aria-expanded', 'data-open'] });
  }
  window.flexGapShim = { apply: apply };
})();
