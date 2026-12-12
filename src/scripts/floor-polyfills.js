// Runtime APIs newer than the engine floor (formal/engines/floor.json, Chromium 79).
// Build targets lower syntax (?. ??) but cannot add missing functions, so each one a
// bundled library calls is defined here, only where it is absent. Every entry was
// found by loading the site in a real Chromium 79 (HeadlessChrome/79.0.3945.0).
// Plain ES5, so this file itself runs on the floor engine.
(function () {
  function define(target, name, value) {
    if (!(name in target)) Object.defineProperty(target, name, { value: value, writable: true, configurable: true });
  }
  // Chromium 93. Mermaid (studies/eval-pipeline).
  define(Object, 'hasOwn', function (object, key) {
    return Object.prototype.hasOwnProperty.call(Object(object), key);
  });
  // Chromium 92. Mermaid (studies/eval-pipeline).
  function at(index) {
    var n = Math.trunc(index) || 0;
    if (n < 0) n += this.length;
    return n < 0 || n >= this.length ? undefined : this[n];
  }
  define(Array.prototype, 'at', at);
  define(String.prototype, 'at', at);
  if (typeof Int8Array !== 'undefined') define(Object.getPrototypeOf(Int8Array.prototype), 'at', at);
})();
