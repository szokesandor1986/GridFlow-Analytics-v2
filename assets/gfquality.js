/* GridFlow – adatminőség-jelölések és mozgás (v3 vizuális nyelv).
   Tiszta függvények (Node-ban tesztelhetők) + néhány kis DOM-segéd. Külső könyvtár nincs.

   Szabályok (docs/03-ux-design.md):
   - mért = tömör · számított = 45°-os vonalkázás · becsült = pontozott · előrejelzett = szaggatott kontúr · hiányzik = megszakított görbe
   - a hiányzó adat nem nulla: a görbe megszakad, az összegben sem szerepel nullaként
   - a minőséget mindig szó is jelzi (nem csak szín vagy minta). */
(function (root) {
  "use strict";

  var Q = {
    measured:   { id: "measured",   label: "MÉRT",         word: "mért",         glyph: "■", desc: "közvetlenül mért vagy hivatalosan közölt érték" },
    calculated: { id: "calculated", label: "SZÁMÍTOTT",    word: "számított",    glyph: "▨", desc: "mért adatokból, közölt képlettel számolt érték" },
    estimated:  { id: "estimated",  label: "BECSÜLT",      word: "becsült",      glyph: "⋯", desc: "feltevésekre épülő becslés, a feltevések közölve" },
    forecast:   { id: "forecast",   label: "ELŐREJELZETT", word: "előrejelzett", glyph: "◇", desc: "még be nem következett időszakra szóló előrejelzés" },
    missing:    { id: "missing",    label: "NINCS ADAT",   word: "hiányzik",     glyph: "⌀", desc: "nincs érték – ez nem nulla" }
  };

  function describe(q) {
    var d = Q[q];
    if (!d) throw new Error("ismeretlen adatminőség: " + q);
    return d;
  }

  // Vonalstílus: a szaggatásmintát és a vonalvéget a kirajzoló SVG-attribútumként használja.
  // A kerek végű „0.1 4” minta pontsorozatot ad (becsült); a „7 5” hosszú szaggatás az előrejelzett.
  var LINES = {
    measured:   { dash: "",           cap: "butt",  width: 2 },
    calculated: { dash: "7 3 1.5 3",  cap: "butt",  width: 2 },
    estimated:  { dash: "0.1 4.2",    cap: "round", width: 2.4 },
    forecast:   { dash: "7 5",        cap: "butt",  width: 2 },
    missing:    null
  };
  function lineStyle(q) {
    describe(q);
    return LINES[q] ? { dash: LINES[q].dash, cap: LINES[q].cap, width: LINES[q].width } : null;
  }

  // SVG <pattern> definíciók színenként (a minták a sorozat színét használják, halvány alappal).
  // A szín CSS-érték is lehet (pl. "var(--s-gas)"), ezért style-attribútumként kerül a mintába: így a téma és a színpad váltásával együtt változik.
  function patternDefs(prefix, colors) {
    var out = "";
    Object.keys(colors).forEach(function (k) {
      var c = colors[k];
      out += '<pattern id="' + prefix + "-calculated-" + k + '" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
             '<rect width="6" height="6" style="fill:' + c + ';fill-opacity:.18"/><line x1="0" y1="0" x2="0" y2="6" style="stroke:' + c + ';stroke-width:2.2"/></pattern>';
      out += '<pattern id="' + prefix + "-estimated-" + k + '" width="6" height="6" patternUnits="userSpaceOnUse">' +
             '<rect width="6" height="6" style="fill:' + c + ';fill-opacity:.12"/><circle cx="3" cy="3" r="1.3" style="fill:' + c + '"/></pattern>';
    });
    return out;
  }

  // Területek/oszlopok kitöltése minőség szerint.
  function areaStyle(q, color, prefix, key) {
    describe(q);
    switch (q) {
      case "measured":   return { fill: color, stroke: "none", strokeWidth: 0, dash: "" };
      case "calculated": return { fill: "url(#" + prefix + "-calculated-" + key + ")", stroke: color, strokeWidth: 1, dash: "" };
      case "estimated":  return { fill: "url(#" + prefix + "-estimated-" + key + ")", stroke: color, strokeWidth: 1, dash: "1 3" };
      case "forecast":   return { fill: "none", stroke: color, strokeWidth: 1.6, dash: "5 3" };
      default:           return { fill: "none", stroke: "none", strokeWidth: 0, dash: "" };
    }
  }

  var isNum = function (v) { return typeof v === "number" && isFinite(v); };

  // Egybefüggő, érvényes értékű szakaszok [kezdő, záró] indexei; a null/undefined/NaN hiányzó adat.
  function segments(values) {
    var out = [], start = -1;
    for (var i = 0; i < values.length; i++) {
      if (isNum(values[i])) { if (start < 0) start = i; }
      else if (start >= 0) { out.push([start, i - 1]); start = -1; }
    }
    if (start >= 0) out.push([start, values.length - 1]);
    return out;
  }

  // SVG-útvonal megszakításokkal: a hiányzó pont (x vagy y nem szám) új „M” szakaszt indít, nem húz átkötő vonalat.
  function linePath(xs, ys) {
    var d = "", pen = false, n = Math.min(xs.length, ys.length);
    for (var i = 0; i < n; i++) {
      if (!isNum(xs[i]) || !isNum(ys[i])) { pen = false; continue; }
      var next = i + 1 < n && isNum(xs[i + 1]) && isNum(ys[i + 1]);
      var p = round2(xs[i]) + " " + round2(ys[i]);
      if (!pen) { d += (d ? " " : "") + "M" + p; pen = true; if (!next) d += " L" + p; }   // különálló pont: nulla hosszúságú szakasz (kerek véggel látszik)
      else d += " L" + p;
    }
    return d;
  }
  function round2(v) { return Math.round(v * 100) / 100; }

  // Elemenkénti összeg: ha bármelyik tag hiányzik, az összeg is hiányzik (nem nulla).
  function sumNullable(arrays) {
    if (!arrays.length) return [];
    var n = arrays[0].length, out = new Array(n);
    for (var i = 0; i < n; i++) {
      var s = 0, ok = true;
      for (var j = 0; j < arrays.length; j++) {
        var v = arrays[j][i];
        if (!isNum(v)) { ok = false; break; }
        s += v;
      }
      out[i] = ok ? s : null;
    }
    return out;
  }

  // Budapesti időállapot kiírása („2026-11-28 11:00 CET”): az adat UTC-ben tárolódik, a megjelenítés helyi idő, a zóna kiírva.
  function localTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    var f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Budapest", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "short" });
    var parts = {};
    f.formatToParts(d).forEach(function (p) { parts[p.type] = p.value; });
    var zone = (parts.timeZoneName || "").replace("GMT+1", "CET").replace("GMT+2", "CEST");
    var hh = parts.hour === "24" ? "00" : parts.hour;
    return parts.year + "-" + parts.month + "-" + parts.day + " " + hh + ":" + parts.minute + " " + zone;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }

  // Címke szövege (képernyőolvasóhoz és eszköztipphez is): „■ MÉRT · ENTSO-E · 2026-11-28 11:00 CET”.
  function label(q, source, timeText) {
    var d = describe(q), t = d.glyph + " " + d.label;
    if (source) t += " · " + source;
    if (timeText) t += " · " + timeText;
    return t;
  }

  // Címke HTML-je (a .gq osztályokat a gf.css adja). A forrás és az idő a címke mellé, külön elembe kerül.
  function chipHTML(q, source, timeText) {
    var d = describe(q);
    var h = '<span class="gq gq-' + d.id + '" title="' + esc(d.desc) + '"><span class="sw" aria-hidden="true"></span>' + esc(d.label) + "</span>";
    var extra = [];
    if (source) extra.push(esc(source));
    if (timeText) extra.push(esc(timeText));
    if (extra.length) h += '<span class="gqsrc">' + extra.join(" · ") + "</span>";
    return h;
  }

  // ---- mozgás ---------------------------------------------------------------------------------------
  function easeOutBack(t) {          // enyhe túllendülés a felfutás végén
    var c1 = 1.2, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  function reducedMotion() {
    return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  // A képernyőn kívüli elemek animációja szünetel (.offscreen); alacsony teljesítményű eszközön lassabb a folyás.
  function pauseOffscreen(scope) {
    var doc = root.document;
    if (!doc) return;
    var nav = root.navigator || {};
    if ((nav.hardwareConcurrency && nav.hardwareConcurrency <= 2) || (nav.deviceMemory && nav.deviceMemory <= 2)) doc.documentElement.classList.add("lowpower");
    var els = (scope || doc).querySelectorAll("[data-anim]");
    if (!("IntersectionObserver" in root)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { e.target.classList.toggle("offscreen", !e.isIntersecting); });
    }, { rootMargin: "80px" });
    for (var i = 0; i < els.length; i++) { els[i].classList.add("offscreen"); io.observe(els[i]); }
  }

  // Számfelfutás nulláról az értékig, egyszer, látható állapotban; csökkentett mozgásnál azonnali érték.
  function countUp(el, to, fmt, ms) {
    fmt = fmt || function (v) { return String(Math.round(v)); };
    if (reducedMotion() || !root.requestAnimationFrame) { el.textContent = fmt(to); return; }
    var t0 = null, dur = ms || 1700;
    function step(ts) {
      if (t0 === null) t0 = ts;
      var t = Math.min(1, (ts - t0) / dur);
      el.textContent = fmt(to * easeOutBack(t));
      if (t < 1) root.requestAnimationFrame(step); else el.textContent = fmt(to);
    }
    root.requestAnimationFrame(step);
  }

  root.GFQ = {
    Q: Q, describe: describe, lineStyle: lineStyle, patternDefs: patternDefs, areaStyle: areaStyle,
    segments: segments, linePath: linePath, sumNullable: sumNullable, localTime: localTime,
    label: label, chipHTML: chipHTML, easeOutBack: easeOutBack, easeOutCubic: easeOutCubic,
    reducedMotion: reducedMotion, pauseOffscreen: pauseOffscreen, countUp: countUp
  };
})(typeof window !== "undefined" ? window : this);
