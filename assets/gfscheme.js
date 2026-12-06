/* GridFlow – műszaki sémarajz-elemek: gépészeti (gáz) és villamos egyvonalas ábrákhoz.
   Csak rajzol: minden szám a hívó oldalról jön a már meglévő adatfájlokból; a hiányzó érték szaggatott, mozdulatlan, jelölt vezeték (hiányzó ≠ nulla).
   Szabályok, amelyeket az elemek betartanak:
   – a csővezeték / vezeték testének vastagsága állandó (a berendezés jelképe), a ráfutó mozgó vonal vastagsága a mennyiséggel nő (négyzetgyökös skála);
   – a mozgás sebessége csak szemléltet, a mérték a vastagság és a kiírt szám; az irányt a vonal közepén álló nyílhegy mindig mutatja (csökkentett mozgásnál is);
   – a szaggatott-pontozott futó vonal számított értéket jelent (mint a GFQ vonalstílusában a számított minőség), a folytonos-szaggatott mért értéket;
   – a szelep, a kompresszor, a megszakító és a szakaszoló jelképes elem: üzemállapotot nem mutat.
   A tiszta részek (width, secs, rows, split, polyLen, mid, pipe szövege) Node-ban tesztelhetők (tests/test_gfscheme.js). */
(function (root) {
  "use strict";
  var S = {};

  function num(v) { return v != null && typeof v !== "boolean" && isFinite(v); }
  function f1(v) { return (Math.round(v * 10) / 10).toString(); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // ---- tiszta számítások
  // A mozgó vonal vastagsága (px): 2 … 7, a maximumhoz viszonyított négyzetgyökkel nő; nincs vagy nulla érték: 0.
  S.width = function (v, maxV) {
    if (!num(v) || !num(maxV) || v <= 0 || maxV <= 0) return 0;
    return Math.max(2, Math.min(7, 2 + 5 * Math.sqrt(Math.min(1, v / maxV))));
  };
  // A szaggatott minta körbefutási ideje (s): nagyobb mennyiség, gyorsabb mozgás; 0 = nincs mozgás.
  S.secs = function (v, maxV) {
    if (!num(v) || !num(maxV) || v <= 0 || maxV <= 0) return 0;
    return Math.max(0.8, 4 - 3.2 * Math.sqrt(Math.min(1, v / maxV)));
  };
  S.maxOf = function (arr) { var m = 0; (arr || []).forEach(function (v) { if (num(v) && Math.abs(v) > m) m = Math.abs(v); }); return m; };
  // n sor függőleges középpontjai: top-tól pitch távolságra.
  S.rows = function (n, top, pitch) { var o = []; for (var i = 0; i < n; i++) o.push(top + pitch * i + pitch / 2); return o; };
  // Az országokat két oldalra osztja a megadott bal oldali lista szerint (a többi jobbra); a sorrendet a lista adja.
  S.split = function (codes, left, right) {
    var L = [], R = [];
    (left || []).forEach(function (c) { if (codes.indexOf(c) >= 0) L.push(c); });
    (right || []).forEach(function (c) { if (codes.indexOf(c) >= 0) R.push(c); });
    codes.forEach(function (c) { if (L.indexOf(c) < 0 && R.indexOf(c) < 0) (L.length <= R.length ? L : R).push(c); });
    return { left: L, right: R };
  };
  S.polyLen = function (pts) { var s = 0; for (var i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; };
  // A töröttvonal hosszfelező pontja és iránya (fok, 0 = jobbra, 90 = lefelé).
  S.mid = function (pts) {
    var half = S.polyLen(pts) / 2, acc = 0;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > 0 && acc + l >= half) { var t = (half - acc) / l; return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI }; }
      acc += l;
    }
    var p = pts[pts.length - 1]; return { x: p[0], y: p[1], ang: 0 };
  };
  function d(pts) { return pts.map(function (p, i) { return (i ? "L" : "M") + f1(p[0]) + " " + f1(p[1]); }).join(" "); }

  // ---- rajzelemek (SVG szövegek)
  // Nyílhegy a (x,y) pontban, ang fokban.
  S.arrow = function (x, y, ang, s, cls) {
    s = s || 7;
    return '<path class="sc-arr ' + (cls || "") + '" transform="translate(' + f1(x) + " " + f1(y) + ") rotate(" + f1(ang) + ')" d="M' + f1(s) + " 0 L" + f1(-s * 0.7) + " " + f1(-s * 0.85) + " L" + f1(-s * 0.7) + " " + f1(s * 0.85) + ' Z"/>';
  };
  // Vezeték/cső: pts a „pozitív” irányban (forrás → nyelő). v előjeles: negatív értéknél a pontsor megfordul.
  // o: {maxV, cls (pl. "sc-imp"), calc (számított), nodata, dash}
  S.flow = function (pts, v, o) {
    o = o || {};
    var h = "", nodata = o.nodata || !num(v);
    if (!nodata && v < 0) { pts = pts.slice().reverse(); v = -v; }
    h += '<path class="sc-wall' + (nodata ? " sc-nodata" : "") + '" d="' + d(pts) + '"/>';
    if (!nodata) h += '<path class="sc-bore" d="' + d(pts) + '"/>';
    if (nodata) return h;
    var w = S.width(v, o.maxV), sec = S.secs(v, o.maxV);
    if (w > 0) {
      var run = '<path class="sc-run ' + (o.cls || "") + (o.calc ? " sc-calc" : "") + (sec ? " sc-anim" : "") + '" d="' + d(pts) + '" style="stroke-width:' + f1(w) + "px;" + (sec ? "animation-duration:" + f1(sec) + 's' : "") + '"/>';
      h += run;
      var m = S.mid(pts); h += S.arrow(m.x, m.y, m.ang, 8, o.cls || "");
    }
    return h;
  };
  // Szelep (jelképes): két háromszög, vízszintes (ang=0) vagy függőleges (ang=90) csőben.
  S.valve = function (x, y, ang) {
    return '<g class="sc-sym" transform="translate(' + f1(x) + " " + f1(y) + ") rotate(" + f1(ang || 0) + ')"><path d="M-9 -8 L9 8 L9 -8 L-9 8 Z"/><path d="M0 0 L0 -13 M-5 -13 L5 -13"/></g>';
  };
  // Kompresszor (jelképes): kör, benne háromszög.
  S.compressor = function (x, y, ang) {
    return '<g class="sc-sym" transform="translate(' + f1(x) + " " + f1(y) + ") rotate(" + f1(ang || 0) + ')"><circle r="13"/><path d="M-6 -7 L8 0 L-6 7 Z"/></g>';
  };
  // Megszakító (jelképes): négyzet; szakaszoló: ferde vonal két ponttal.
  S.breaker = function (x, y) { return '<g class="sc-sym" transform="translate(' + f1(x) + " " + f1(y) + ')"><rect x="-8" y="-8" width="16" height="16"/></g>'; };
  S.disconnector = function (x, y) { return '<g class="sc-sym" transform="translate(' + f1(x) + " " + f1(y) + ')"><path d="M-9 0 L6 -8"/><circle class="sc-dot" cx="-9" cy="0" r="2"/><circle class="sc-dot" cx="9" cy="0" r="2"/></g>'; };
  // Tároló: lekerekített tartály, a töltöttség szintjével (pct 0..100 vagy null = nincs adat).
  S.vessel = function (id, x, y, w, h, pct) {
    var o = '<clipPath id="' + esc(id) + '"><rect x="' + f1(x) + '" y="' + f1(y) + '" width="' + f1(w) + '" height="' + f1(h) + '" rx="14"/></clipPath>';
    o += '<rect class="sc-tank" x="' + f1(x) + '" y="' + f1(y) + '" width="' + f1(w) + '" height="' + f1(h) + '" rx="14"/>';
    if (num(pct)) {
      var p = Math.max(0, Math.min(100, pct)), fh = h * p / 100;
      o += '<rect class="sc-level" clip-path="url(#' + esc(id) + ')" x="' + f1(x) + '" y="' + f1(y + h - fh) + '" width="' + f1(w) + '" height="' + f1(fh) + '"/>';
      o += '<line class="sc-levelline" x1="' + f1(x) + '" x2="' + f1(x + w) + '" y1="' + f1(y + h - fh) + '" y2="' + f1(y + h - fh) + '"/>';
    }
    return o;
  };
  // Doboz két-három sor szöveggel: lines = [[szöveg, osztály], …]; a szöveg a hívónál már szöveg (nem HTML), itt kerül escapelésre.
  S.box = function (x, y, w, h, lines, cls) {
    var o = '<rect class="sc-box ' + (cls || "") + '" x="' + f1(x) + '" y="' + f1(y) + '" width="' + f1(w) + '" height="' + f1(h) + '" rx="8"/>';
    var n = lines.length, lh = 18, y0 = y + h / 2 - (n - 1) * lh / 2 + 5;
    lines.forEach(function (l, i) { o += '<text class="sc-t ' + (l[1] || "") + '" x="' + f1(x + w / 2) + '" y="' + f1(y0 + i * lh) + '" text-anchor="middle">' + esc(l[0]) + "</text>"; });
    return o;
  };
  S.text = function (x, y, s, cls, anchor) {
    return '<text class="sc-t ' + (cls || "") + '" x="' + f1(x) + '" y="' + f1(y) + '" text-anchor="' + (anchor || "middle") + '">' + esc(s) + "</text>";
  };

  root.GFScheme = S;
  if (typeof module !== "undefined" && module.exports) module.exports = S;
})(typeof window !== "undefined" ? window : globalThis);
