/* GridFlow – főoldali történet: görgetésre megjelenő elemek és mért értékhez kötött animációk (külső könyvtár nélkül).
   Szabályok: minden mozgás mért vagy számított értéket követ (nyíl sebessége ~ MW, tárcsa sebessége ~ GWs, görbe ~ Hz);
   hiányzó adatnál nincs ábra és nincs nulla, hanem „nincs adat” felirat; prefers-reduced-motion esetén minden statikus.
   A tiszta számítások (arrow, spinSeconds, freqPath, pickBorderIdx) Node-ban tesztelhetők. */
(function (root) {
  "use strict";
  var G = {}, NS = "http://www.w3.org/2000/svg";
  var reduce = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ------------------------------------------------------------ tiszta számítások
  // Nyíl: a nettó áramlás előjele az irányt, a nagysága a vastagságot és a mozgás sebességét adja.
  // net > 0: import (a szomszédtól Magyarország felé), net < 0: export. A sebesség csak szemléltetés, a mérték arányos.
  G.arrow = function (net) {
    if (net == null || !isFinite(net)) return null;
    var a = Math.abs(net);
    return { dir: net > 0 ? "in" : net < 0 ? "out" : "none", mw: a, width: a < 1 ? 0 : Math.min(14, 1.5 + Math.sqrt(a) * 0.32), seconds: a < 1 ? 0 : Math.max(0.45, Math.min(3, 900 / a)) };
  };
  // A forgó tömeg tárcsa fordulatideje másodpercben: a sebesség arányos az értékkel (ref GWs-nél refSec másodperc / fordulat).
  G.spinSeconds = function (v, ref, refSec) {
    if (v == null || !isFinite(v) || v <= 0) return null;
    return (refSec || 8) * (ref || 1000) / v;
  };
  // Frekvencia-görbe: a közölt percértékek x/y pontjai a [lo, hi] Hz sávban; hiány (null) megszakítja a vonalat.
  G.freqPath = function (vals, w, h, lo, hi) {
    var n = vals.length, d = "", pen = false, k;
    if (n < 2) return "";
    for (k = 0; k < n; k++) {
      var v = vals[k];
      if (v == null || !isFinite(v)) { pen = false; continue; }
      var x = (w * k / (n - 1)).toFixed(1), y = (h - h * Math.max(0, Math.min(1, (v - lo) / (hi - lo)))).toFixed(1);
      d += (pen ? "L" : "M") + x + " " + y; pen = true;
    }
    return d;
  };
  // Egy határ nettó értéke (import - export) az adott órában; ha bármelyik irány hiányzik, null.
  G.netAt = function (b, i) {
    if (!b || i == null || i < 0) return null;
    var im = b.import_mw && b.import_mw[i], ex = b.export_mw && b.export_mw[i];
    if (im == null || ex == null) return null;   // hiányzó irány nem nulla: a nettó érték ilyenkor ismeretlen
    return im - ex;
  };

  // ------------------------------------------------------------ DOM-segédek
  function el(tag, attrs, txt) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (txt != null) e.textContent = txt;
    return e;
  }
  function nodata(host, text) { host.textContent = ""; var p = document.createElement("p"); p.className = "nodata"; p.textContent = text || "nincs adat"; host.appendChild(p); }
  G.nodata = nodata;

  // Görgetésre megjelenő elemek: a JS nélküli és a csökkentett mozgású nézetben minden azonnal látszik.
  G.reveal = function (scope) {
    var els = (scope || document).querySelectorAll(".rv");
    if (reduce || !("IntersectionObserver" in window)) { for (var i = 0; i < els.length; i++) els[i].classList.add("rv-in"); return; }
    document.documentElement.classList.add("js-rv");
    var io = new IntersectionObserver(function (en) {
      en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("rv-in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    for (var j = 0; j < els.length; j++) io.observe(els[j]);
  };

  // ------------------------------------------------------------ hero: a mért hálózati frekvencia utolsó órái
  // F: frequency.json (F.minute: {t0, step, mean[]}). A tengely rögzített: 49,90–50,10 Hz, a 50 Hz vonala jelölt.
  G.heroFreq = function (host, F) {
    host.textContent = "";
    var m = F && F.minute, vals = m && m.mean;
    if (!vals || vals.length < 30) return false;
    var take = vals.slice(-180), has = take.filter(function (v) { return v != null; }).length;
    if (has < 30) return false;
    var W = 1000, H = 160, lo = 49.9, hi = 50.1;
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", "aria-hidden": "true", class: "hero-freq-svg" });
    svg.appendChild(el("line", { x1: 0, x2: W, y1: H / 2, y2: H / 2, class: "hf-axis" }));
    var p = el("path", { d: G.freqPath(take, W, H, lo, hi), class: "hf-line" + (reduce ? "" : " hf-draw"), fill: "none", "vector-effect": "non-scaling-stroke" });
    svg.appendChild(p);
    host.appendChild(svg);
    return { n: take.length, has: has };
  };

  // ------------------------------------------------------------ határok: nyilak, amelyek sebessége a MW értéket követi
  var POS = { AT: [90, 140], SK: [330, 50], UA: [570, 95], RO: [595, 250], RS: [410, 372], HR: [190, 372], SI: [70, 290] };
  var NAME = { AT: "Ausztria", SK: "Szlovákia", UA: "Ukrajna", RO: "Románia", RS: "Szerbia", HR: "Horvátország", SI: "Szlovénia" };
  // D: data.json. Az utolsó teljes óra (last_complete_ts) értékét használja; ami késik vagy nincs, azt „nincs adat”-nak jelöli.
  G.flowsSchem = function (host, D, opt) {
    opt = opt || {};
    host.textContent = "";
    var ts = D && D.hourly_ts, idx = ts && D.last_complete_ts ? ts.indexOf(D.last_complete_ts) : -1;
    if (!D || !D.borders || idx < 0) { nodata(host, "A határáramlások most nem érhetők el."); return null; }
    var W = 660, H = 420, cx = 330, cy = 215, R = 44;
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", class: "flow-svg", "aria-label": "Határkeresztező villamosenergia-áramlások az utolsó teljes órában" });
    var defs = el("defs"); svg.appendChild(defs);
    var sum = 0, shown = 0, missing = [], rows = [];
    D.borders.forEach(function (b) {
      var pos = POS[b.code]; if (!pos) return;
      var net = G.netAt(b, idx), lastOk = !b.last_ts || Date.parse(b.last_ts) >= Date.parse(D.last_complete_ts) - 3 * 3600000;
      if (!lastOk) net = null;
      var a = G.arrow(net), x = pos[0], y = pos[1];
      var dx = cx - x, dy = cy - y, L = Math.sqrt(dx * dx + dy * dy), ux = dx / L, uy = dy / L;
      var x1 = x + ux * 30, y1 = y + uy * 30, x2 = cx - ux * (R + 6), y2 = cy - uy * (R + 6);
      var g = el("g", { class: "fl-b" });
      if (!a) {
        g.appendChild(el("line", { x1: x1, y1: y1, x2: x2, y2: y2, class: "fl-none" }));
        missing.push(NAME[b.code] || b.code);
      } else if (a.dir === "none" || a.width === 0) {
        g.appendChild(el("line", { x1: x1, y1: y1, x2: x2, y2: y2, class: "fl-zero" }));
        shown++;
      } else {
        var from = a.dir === "in" ? [x1, y1] : [x2, y2], to = a.dir === "in" ? [x2, y2] : [x1, y1];
        var ln = el("line", { x1: from[0], y1: from[1], x2: to[0], y2: to[1], class: "fl-line " + (a.dir === "in" ? "fl-in" : "fl-out") + (reduce ? "" : " flow"), "stroke-width": a.width.toFixed(1) });
        if (!reduce) ln.style.animationDuration = a.seconds.toFixed(2) + "s";
        g.appendChild(ln);
        var ang = Math.atan2(to[1] - from[1], to[0] - from[0]) * 180 / Math.PI;
        g.appendChild(el("path", { d: "M-7 -6 L7 0 L-7 6 Z", class: a.dir === "in" ? "fl-head fl-in" : "fl-head fl-out", transform: "translate(" + to[0].toFixed(1) + " " + to[1].toFixed(1) + ") rotate(" + ang.toFixed(1) + ")" }));
        sum += net; shown++;
      }
      g.appendChild(el("circle", { cx: x, cy: y, r: 26, class: "fl-node" }));
      g.appendChild(el("text", { x: x, y: y + 4, class: "fl-code", "text-anchor": "middle" }, b.code));
      var lab = a ? (a.dir === "none" ? "0 MW" : GF.nf(a.mw, 0) + " MW " + (a.dir === "in" ? "import" : "export")) : "nincs adat";
      var ly = y < cy ? y - 36 : y + 46;
      g.appendChild(el("text", { x: x, y: ly, class: "fl-lab" + (a ? "" : " fl-lab-nd"), "text-anchor": "middle" }, lab));
      svg.appendChild(g);
      rows.push((NAME[b.code] || b.code) + ": " + lab);
    });
    svg.appendChild(el("circle", { cx: cx, cy: cy, r: R, class: "fl-hu" }));
    svg.appendChild(el("text", { x: cx, y: cy + 5, class: "fl-hu-t", "text-anchor": "middle" }, "HU"));
    svg.setAttribute("aria-label", "Határkeresztező áramlások az utolsó teljes órában. " + rows.join("; "));
    host.appendChild(svg);
    return { sum: shown ? sum : null, shown: shown, missing: missing, rows: rows };
  };

  // Országtérkép (hu-geo.json): a valódi határok, a határátlépési pontokon át vékony nyilak. Az import a szomszéd felől,
  // az export Magyarország felől mutat; a vastagság és a mozgás sebessége a MW értéket követi.
  G.flowsMap = function (host, D, geo) {
    host.textContent = "";
    var ts = D && D.hourly_ts, idx = ts && D.last_complete_ts ? ts.indexOf(D.last_complete_ts) : -1;
    if (!D || !D.borders || idx < 0 || !geo || !geo.zones || !geo.border) return null;
    var PADX = 24, PADY = 34, svg = el("svg", { viewBox: -PADX + " " + -PADY + " " + (geo.W + 2 * PADX) + " " + (geo.H + 2 * PADY), role: "img", class: "flow-svg" });
    var land = el("g"); svg.appendChild(land);
    land.appendChild(el("rect", { x: -PADX, y: -PADY, width: geo.W + 2 * PADX, height: geo.H + 2 * PADY, class: "map-base" }));
    if (geo.ctx) land.appendChild(el("path", { d: geo.ctx, class: "map-ctx" }));
    Object.keys(geo.zones).forEach(function (z) { land.appendChild(el("path", { d: geo.zones[z], class: z === "HU" ? "map-hu" : "map-neigh", "stroke-linejoin": "round" })); });
    var sum = 0, shown = 0, missing = [], rows = [];
    D.borders.forEach(function (b) {
      var g0 = geo.border[b.code]; if (!g0) return;
      var net = G.netAt(b, idx);
      if (b.last_ts && Date.parse(b.last_ts) < Date.parse(D.last_complete_ts) - 3 * 3600000) net = null;
      var a = G.arrow(net), out = g0.out, inn = g0.inn, g = el("g", { class: "fl-b" });
      if (!a) {
        g.appendChild(el("line", { x1: out[0], y1: out[1], x2: inn[0], y2: inn[1], class: "fl-none" }));
        missing.push(NAME[b.code] || b.code);
      } else if (a.dir === "none") {
        g.appendChild(el("line", { x1: out[0], y1: out[1], x2: inn[0], y2: inn[1], class: "fl-zero" })); shown++;
      } else {
        var from = a.dir === "in" ? out : inn, to = a.dir === "in" ? inn : out, w = Math.max(1.4, a.width * 0.55);
        var ln = el("line", { x1: from[0], y1: from[1], x2: to[0], y2: to[1], class: "fl-line " + (a.dir === "in" ? "fl-in" : "fl-out") + (reduce ? "" : " flow"), "stroke-width": w.toFixed(1) });
        if (!reduce) ln.style.animationDuration = a.seconds.toFixed(2) + "s";
        g.appendChild(ln);
        var ang = Math.atan2(to[1] - from[1], to[0] - from[0]) * 180 / Math.PI;
        g.appendChild(el("path", { d: "M-8 -5 L2 0 L-8 5 Z", class: a.dir === "in" ? "fl-head fl-in" : "fl-head fl-out", transform: "translate(" + to[0].toFixed(1) + " " + to[1].toFixed(1) + ") rotate(" + ang.toFixed(1) + ")" }));
        sum += net; shown++;
      }
      var lab = a ? (a.dir === "none" ? "0 MW" : GF.nf(a.mw, 0) + " MW") : "nincs adat";
      var left = out[0] < geo.W / 2, tx = out[0] + (left ? -6 : 6), anchor = out[0] < 90 ? "start" : out[0] > geo.W - 90 ? "end" : "middle";
      if (anchor === "start") tx = Math.max(4, out[0] - 30); else if (anchor === "end") tx = Math.min(geo.W - 4, out[0] + 30); else tx = out[0];
      var ty = out[1] < geo.H / 2 ? out[1] - 24 : out[1] + 22;
      g.appendChild(el("text", { x: tx, y: ty, class: "fl-mc", "text-anchor": anchor }, b.code));
      g.appendChild(el("text", { x: tx, y: ty + 17, class: "fl-mv" + (a ? "" : " fl-lab-nd"), "text-anchor": anchor }, lab));
      svg.appendChild(g);
      rows.push((NAME[b.code] || b.code) + ": " + lab + (a && a.dir === "in" ? " import" : a && a.dir === "out" ? " export" : ""));
    });
    svg.setAttribute("aria-label", "Határkeresztező áramlások az utolsó teljes órában. " + rows.join("; "));
    host.appendChild(svg);
    return { sum: shown ? sum : null, shown: shown, missing: missing, rows: rows };
  };
  // Elosztó: térkép, ha a hu-geo.json megvan, különben a sematikus vázlat.
  G.flows = function (host, D, geo) { return G.flowsMap(host, D, geo) || G.flowsSchem(host, D); };

  // ------------------------------------------------------------ inverteres arány: mérőléc a mért/számított értékkel
  G.gauge = function (host, o) {
    host.textContent = "";
    if (!o || o.value == null || !isFinite(o.value)) { nodata(host); return false; }
    var v = Math.max(0, Math.min(100, o.value));
    var box = document.createElement("div"); box.className = "gauge";
    var bar = document.createElement("div"); bar.className = "gauge-bar"; bar.setAttribute("role", "img");
    bar.setAttribute("aria-label", "Inverteres arány: " + GF.nf(o.value, 1) + " %" + (o.max != null ? "; az elmúlt időszak legmagasabb értéke " + GF.nf(o.max, 1) + " %" : ""));
    var fill = document.createElement("div"); fill.className = "gauge-fill"; fill.style.width = reduce ? v + "%" : "0%";
    bar.appendChild(fill);
    if (o.max != null && isFinite(o.max)) {
      var mk = document.createElement("div"); mk.className = "gauge-max"; mk.style.left = Math.max(0, Math.min(100, o.max)) + "%";
      var ml = document.createElement("span"); ml.textContent = "legmagasabb: " + GF.nf(o.max, 1) + " %"; mk.appendChild(ml); bar.appendChild(mk);
    }
    box.appendChild(bar);
    var sc = document.createElement("div"); sc.className = "gauge-scale"; sc.innerHTML = "<span>0 %</span><span>50 %</span><span>100 %</span>"; box.appendChild(sc);
    host.appendChild(box);
    if (!reduce) requestAnimationFrame(function () { requestAnimationFrame(function () { fill.style.width = v + "%"; }); });
    return true;
  };

  // ------------------------------------------------------------ szinkron generátor (metszet): állórész hornyokkal és háromfázisú tekercsekkel,
  // forgórész kiálló pólusokkal. A forgórész fordulatideje fordítottan arányos az értékkel (szemléltetés, nem fizikai fordulatszám).
  G.generator = function (host, o) {
    host.textContent = "";
    var sec = o ? G.spinSeconds(o.value, o.ref, o.refSec) : null;
    if (sec == null) { nodata(host); return false; }
    var svg = el("svg", { viewBox: "-100 -100 200 200", class: "gen-svg", "aria-hidden": "true" }), k, PH = ["var(--c1)", "var(--c4)", "var(--c5)"];
    svg.appendChild(el("circle", { r: 94, class: "gen-ring" }));
    for (k = 0; k < 36; k++) {
      var a = k * 10 * Math.PI / 180, s1 = Math.sin(a), c1 = -Math.cos(a);
      svg.appendChild(el("line", { x1: (s1 * 74).toFixed(2), y1: (c1 * 74).toFixed(2), x2: (s1 * 87).toFixed(2), y2: (c1 * 87).toFixed(2), class: "gen-slot", stroke: PH[k % 3] }));
    }
    svg.appendChild(el("circle", { r: 70, class: "gen-ring" }));
    svg.appendChild(el("circle", { r: 66, class: "gen-air" }));
    var rot = el("g", { class: "gen-rot" + (reduce ? "" : " gen-spin") });
    if (!reduce) rot.style.animationDuration = sec.toFixed(2) + "s";
    function sector(r1, r2, a1, a2) {
      var p = function (r, a) { return (r * Math.sin(a)).toFixed(2) + " " + (-r * Math.cos(a)).toFixed(2); };
      return "M" + p(r1, a1) + "L" + p(r2, a1) + "A" + r2 + " " + r2 + " 0 0 1 " + p(r2, a2) + "L" + p(r1, a2) + "A" + r1 + " " + r1 + " 0 0 0 " + p(r1, a1) + "Z";
    }
    rot.appendChild(el("circle", { r: 46, class: "gen-core" }));
    for (k = 0; k < 4; k++) {
      var c = k * Math.PI / 2, hw = 0.4;
      rot.appendChild(el("path", { d: sector(46, 63, c - hw, c + hw), class: k % 2 ? "gen-s" : "gen-n" }));
    }
    rot.appendChild(el("circle", { r: 12, class: "gen-hub" }));
    rot.appendChild(el("line", { x1: 0, y1: -12, x2: 0, y2: -4, class: "gen-key" }));
    svg.appendChild(rot);
    host.appendChild(svg);
    return true;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = G;
  root.GFHome = G;
})(typeof window !== "undefined" ? window : globalThis);
