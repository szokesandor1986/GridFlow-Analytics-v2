/* GridFlow – lépésenként magyarázó, animált ábrák közös alapja (Hogyan működik?).
   A bal oldalon a lépések szövege, a jobb oldalon az SVG-ábra; a lépés kiemeli az ábra érintett elemeit (data-s attribútum), a többi halványul.
   Szabályok:
   – az ábrák az általános fizikai elvet mutatják; a rajzolt értékek szemléltetők, és az ábra alatt mindig ki vannak írva így;
   – az élő érték (ha van) külön, minőségjelölővel és forrással jelenik meg, az ábra mozgását nem vezérli (a mozgás szemléltet, nem mér);
   – szünet gomb mindig van; csökkentett mozgás beállításnál az ábra áll, és nem lép magától tovább; a lépések gombbal így is végigjárhatók;
   – a lépés szövege mozgás nélkül is teljes, az ábra a szöveg illusztrációja.
   A tiszta részek (parse, visible, nav, clamp, stepLabel) Node-ban tesztelhetők (tests/test_gfexplain.js). */
(function (root) {
  "use strict";
  var X = {};

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // ---- tiszta részek
  // A data-s attribútum értéke: "*" (mindig látszik) vagy szóközzel elválasztott 1-től induló lépésszámok és tartományok ("2 4-6").
  X.parse = function (s) {
    s = String(s == null ? "" : s).trim();
    if (s === "" ) return { all: false, set: [] };
    if (s === "*") return { all: true, set: [] };
    var set = [];
    s.split(/\s+/).forEach(function (p) {
      var m = /^(\d+)-(\d+)$/.exec(p);
      if (m) { for (var i = +m[1]; i <= +m[2]; i++) set.push(i); }
      else if (/^\d+$/.test(p)) set.push(+p);
    });
    return { all: false, set: set };
  };
  // Az elem az adott (1-től induló) lépésnél kiemelt?
  X.visible = function (s, step) { var p = X.parse(s); return p.all || p.set.indexOf(step) >= 0; };
  X.clamp = function (i, n) { i = Math.round(+i); if (!isFinite(i) || n < 1) return 1; return Math.max(1, Math.min(n, i)); };
  // Következő/előző lépés (1-től), körbeforduló.
  X.nav = function (i, n, dir) {
    if (!(n >= 1)) return 1;
    var k = X.clamp(i, n) + (dir < 0 ? -1 : 1);
    return k > n ? 1 : k < 1 ? n : k;
  };
  X.stepLabel = function (i, n) { return i + " / " + n; };

  // ---- megjelenítés
  var UID = 0;
  function reduced() { try { return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }

  // spec: {id, title, lead, variants:[{id,label}], variant, steps(variant)->[{t,x}], scene(variant)->SVG belső szöveg, viewBox, alt,
  //        live()->HTML vagy "", note, interval(ms)}
  X.mount = function (host, spec) {
    var uid = "ex" + (++UID), variant = spec.variant || (spec.variants && spec.variants[0] && spec.variants[0].id) || "", step = 1, playing = !reduced(), timer = null, steps = [], inView = true;
    var vb = spec.viewBox || "0 0 640 400";

    function build() {
      steps = spec.steps(variant);
      var h = '<section class="ex" id="' + uid + '" aria-labelledby="' + uid + 't">';
      h += '<header class="ex-head"><h3 id="' + uid + 't">' + esc(spec.title) + "</h3>";
      if (spec.lead) h += '<p class="ex-lead">' + esc(spec.lead) + "</p>";
      if (spec.variants && spec.variants.length > 1) {
        h += '<div class="ex-var" role="group" aria-label="Kivitel">' + spec.variants.map(function (v) { return '<button type="button" class="ex-chip" data-v="' + esc(v.id) + '" aria-pressed="' + (v.id === variant) + '">' + esc(v.label) + "</button>"; }).join("") + "</div>";
      }
      h += "</header>";
      h += '<div class="ex-body"><div class="ex-text"><p class="ex-count" aria-hidden="true"></p><h4 class="ex-st"></h4><p class="ex-sx"></p>';
      h += '<div class="ex-ctl"><button type="button" class="ex-btn ex-prev" aria-label="Előző lépés">‹</button><button type="button" class="ex-btn ex-play" aria-pressed="false"></button><button type="button" class="ex-btn ex-next" aria-label="Következő lépés">›</button></div>';
      h += '<div class="ex-dots" role="group" aria-label="Lépések">' + steps.map(function (s, i) { return '<button type="button" class="ex-dot" data-i="' + (i + 1) + '" aria-label="' + (i + 1) + ". lépés: " + esc(s.t) + '"></button>'; }).join("") + "</div></div>";
      h += '<div class="ex-fig"><svg class="ex-svg" viewBox="' + vb + '" role="img" aria-label="' + esc(spec.alt || spec.title) + '" preserveAspectRatio="xMidYMid meet">' + spec.scene(variant) + "</svg></div></div>";
      h += '<div class="ex-live"></div>';
      if (spec.note) h += '<p class="ex-note">' + spec.note + "</p>";
      h += "</section>";
      host.innerHTML = h;
    }

    function root_() { return host.querySelector("#" + uid); }

    function show() {
      var r = root_(); if (!r) return;
      step = X.clamp(step, steps.length);
      var s = steps[step - 1];
      r.querySelector(".ex-count").textContent = "Lépés " + X.stepLabel(step, steps.length);
      r.querySelector(".ex-st").textContent = s.t;
      r.querySelector(".ex-sx").textContent = s.x;
      r.querySelectorAll(".ex-dot").forEach(function (d) { var on = +d.getAttribute("data-i") === step; d.classList.toggle("on", on); d.setAttribute("aria-current", on ? "step" : "false"); });
      r.querySelectorAll("[data-s]").forEach(function (el) {
        var on = X.visible(el.getAttribute("data-s"), step);
        el.classList.toggle("ex-on", on); el.classList.toggle("ex-dim", !on);
      });
      r.setAttribute("data-step", step);
      var pb = r.querySelector(".ex-play"); pb.textContent = playing ? "❚❚ Szünet" : "▶ Lejátszás"; pb.setAttribute("aria-pressed", String(!playing));
      r.classList.toggle("ex-paused", !playing);
      // a szöveg magától csak akkor mondatható fel, ha nem fut az automata léptetés
      r.querySelector(".ex-text").setAttribute("aria-live", playing ? "off" : "polite");
    }

    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function go() { stop(); if (playing && inView && !document.hidden) timer = setInterval(function () { step = X.nav(step, steps.length, 1); show(); }, spec.interval || 7000); }

    function live() { var el = root_() && root_().querySelector(".ex-live"); if (!el) return; var t = spec.live ? spec.live() : ""; el.innerHTML = t || ""; el.hidden = !t; }

    function bind() {
      var r = root_();
      r.querySelector(".ex-prev").addEventListener("click", function () { step = X.nav(step, steps.length, -1); show(); go(); });
      r.querySelector(".ex-next").addEventListener("click", function () { step = X.nav(step, steps.length, 1); show(); go(); });
      r.querySelector(".ex-play").addEventListener("click", function () { playing = !playing; show(); go(); });
      r.querySelectorAll(".ex-dot").forEach(function (d) { d.addEventListener("click", function () { step = +d.getAttribute("data-i"); show(); go(); }); });
      r.querySelectorAll(".ex-chip").forEach(function (b) { b.addEventListener("click", function () { variant = b.getAttribute("data-v"); step = 1; stop(); build(); bind(); live(); show(); go(); var nb = root_().querySelector('.ex-chip[data-v="' + variant + '"]'); if (nb) nb.focus(); }); });
      r.addEventListener("keydown", function (e) {
        if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
        if (e.key === "ArrowRight") { step = X.nav(step, steps.length, 1); show(); go(); e.preventDefault(); }
        else if (e.key === "ArrowLeft") { step = X.nav(step, steps.length, -1); show(); go(); e.preventDefault(); }
      });
    }

    build(); bind(); live(); show(); go();
    if (root.IntersectionObserver) {
      new root.IntersectionObserver(function (es) { inView = es[0].isIntersecting; go(); }, { threshold: 0.15 }).observe(host);
    }
    document.addEventListener("visibilitychange", go);
    return { step: function (i) { if (i != null) { step = X.clamp(i, steps.length); show(); } return step; }, pause: function () { playing = false; show(); go(); }, play: function () { playing = true; show(); go(); }, refreshLive: live, variant: function () { return variant; }, count: function () { return steps.length; } };
  };

  // ---- közös rajzelemek (SVG szöveg); a koordináták az ábra saját koordinátái
  function f1(v) { return (Math.round(v * 10) / 10).toString(); }
  // Mozgó részecskesor egy töröttvonal mentén (szaggatott vonal, folyamatos eltolás); cls: szín-osztály, secs: körbeforduló idő.
  X.stream = function (pts, cls, secs) {
    var d = pts.map(function (p, i) { return (i ? "L" : "M") + f1(p[0]) + " " + f1(p[1]); }).join(" ");
    return '<path class="ex-pipe" d="' + d + '"/><path class="ex-run ' + (cls || "") + '" d="' + d + '" style="animation-duration:' + f1(secs || 2.5) + 's"/>';
  };
  X.label = function (x, y, s, cls, anchor) { return '<text class="ex-t ' + (cls || "") + '" x="' + f1(x) + '" y="' + f1(y) + '" text-anchor="' + (anchor || "middle") + '">' + esc(s) + "</text>"; };
  // Nyílhegy az (x,y) pontban, ang fokban (0 = jobbra, 90 = lefelé).
  X.arrow = function (x, y, ang, cls) { return '<path class="ex-arr ' + (cls || "") + '" transform="translate(' + f1(x) + " " + f1(y) + ") rotate(" + f1(ang || 0) + ')" d="M7 0 L-5 -5.5 L-5 5.5 Z"/>'; };
  // Elem a megadott lépésekhez kötve (data-s); s: "*", "2", "2-4 6".
  X.g = function (s, inner, cls, style) { return '<g data-s="' + esc(s) + '"' + (cls ? ' class="' + cls + '"' : "") + (style ? ' style="' + style + '"' : "") + ">" + inner + "</g>"; };
  X.esc = esc;

  root.GFExplain = X;
  if (typeof module !== "undefined" && module.exports) module.exports = X;
})(typeof window !== "undefined" ? window : globalThis);
