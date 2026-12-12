/* GridFlow – részletes, kattintható erőművi sémák közös alapja (GFPlant).
   Egy műszaki ábra, amelynek elemeire kattintva adatlap nyílik (szerep, jellemző értékek, kapcsolódó elemek, élő érték ha van);
   rétegekre szűrhető (gáz, gőz, víz, villamos…), több nézete lehet (pl. technológiai és villamos egyvonalas), és csúszkákkal
   játszható, számított értékekkel.
   Szabályok:
   – az ábra elvi séma; az adatlapon a „jellemző” értékek nagyságrendek, nem egy konkrét gép adatai, és így vannak jelölve;
   – a csúszkákkal számolt érték „számított, szemléltető” jelölést kap, a képlet és a feltevések ki vannak írva;
   – élő érték csak az adatlap/élő sáv alján jelenik meg, minőségjelölővel és forrással; az ábra mozgását nem vezérli;
   – minden elem billentyűvel is elérhető (Tab, Enter/Szóköz, Esc), és az elemek listája az ábra nélkül is használható;
   – a mozgás szüneteltethető; csökkentett mozgás beállításnál az ábra áll.
   A tiszta részek (nf, clamp, layerShown, partIds, sceneParts) Node-ban tesztelhetők (tests/test_gfplant.js). */
(function (root) {
  "use strict";
  var P = {}, UID = 0;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function f1(v) { return (Math.round(v * 10) / 10).toString(); }
  P.esc = esc;

  // ---- tiszta részek
  // Magyar számformázás: tizedesvessző, 5 vagy több jegyű egész rész ezres tagolással (nem törhető szóköz); hiányzó érték: „–”.
  P.nf = function (v, d) {
    if (v == null || typeof v === "boolean" || !isFinite(v)) return "–";
    d = d == null ? 0 : d;
    var s = Math.abs(v).toFixed(d), parts = s.split("."), ip = parts[0];
    if (ip.length >= 5) ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return (v < 0 && +s !== 0 ? "−" : "") + ip + (parts[1] ? "," + parts[1] : "");
  };
  P.clamp = function (v, lo, hi) { v = +v; if (!isFinite(v)) return lo; return Math.max(lo, Math.min(hi, v)); };
  P.layersOf = function (s) { return String(s == null ? "" : s).trim().split(/\s+/).filter(Boolean); };
  // A rétegszűrőnél az elem látszik-e? Réteg nélküli elem (szerkezet) mindig látszik; „all” = minden.
  P.layerShown = function (elLayers, active) {
    if (!active || active === "all") return true;
    var l = P.layersOf(elLayers);
    return l.length === 0 || l.indexOf(active) >= 0;
  };
  // Az ábra szövegében szereplő elemazonosítók (data-part) sorrendben, ismétlés nélkül.
  P.sceneParts = function (svg) {
    var out = [], re = /data-part="([^"]+)"/g, m;
    while ((m = re.exec(String(svg))) !== null) if (out.indexOf(m[1]) < 0) out.push(m[1]);
    return out;
  };
  P.partIds = function (spec) { return Object.keys(spec.parts || {}); };

  // ---- rajzelemek (SVG szöveg); a koordináták az ábra koordinátái
  // Kattintható elem: box = [x, y, w, h] a találati téglalap; layers: szóközzel elválasztott réteg-azonosítók.
  P.part = function (id, box, inner, layers) {
    return '<g class="pl-part" data-part="' + esc(id) + '"' + (layers ? ' data-l="' + esc(layers) + '"' : "") + ' tabindex="0" role="button">' +
      '<rect class="pl-hit" x="' + f1(box[0]) + '" y="' + f1(box[1]) + '" width="' + f1(box[2]) + '" height="' + f1(box[3]) + '" rx="6"/>' + inner + "</g>";
  };
  P.g = function (layers, inner) { return '<g' + (layers ? ' data-l="' + esc(layers) + '"' : "") + ">" + inner + "</g>"; };
  P.t = function (x, y, s, cls, anchor) { return '<text class="pl-t ' + (cls || "") + '" x="' + f1(x) + '" y="' + f1(y) + '" text-anchor="' + (anchor || "middle") + '">' + esc(s) + "</text>"; };
  function d(pts) { return pts.map(function (p, i) { return (i ? "L" : "M") + f1(p[0]) + " " + f1(p[1]); }).join(" "); }
  // Csővezeték: kind = közeg (szín), layer = a rétegszűrő azonosítója (alapból a közeg), o: {secs, rev, w, still, arrow}
  P.pipe = function (pts, kind, o) {
    o = o || {};
    var p = o.rev ? pts.slice().reverse() : pts, w = o.w ? ' style="stroke-width:' + o.w + 'px"' : "";
    var s = '<path class="pl-pipe pl-k-' + kind + '" d="' + d(p) + '"' + w + "/>";
    if (!o.still) s += '<path class="pl-run pl-k-' + kind + '" d="' + d(p) + '" style="animation-duration:' + f1(o.secs || 2.6) + 's"/>';
    return '<g data-l="' + esc(o.layer || kind) + '">' + s + "</g>";
  };
  // Vékony vonal (villamos egyvonalas séma, jelölések).
  P.wire = function (pts, cls, layer) { return '<path class="pl-wire ' + (cls || "") + '"' + (layer ? ' data-l="' + esc(layer) + '"' : "") + ' d="' + d(pts) + '"/>'; };
  P.bus = function (x1, y, x2, layer, cls) { return '<path class="pl-bus' + (cls ? " " + cls : "") + '" data-l="' + esc(layer || "el") + '" d="M' + f1(x1) + " " + f1(y) + " H" + f1(x2) + '"/>'; };
  P.sym = {
    pump: function (x, y, r) { r = r || 11; return '<circle class="pl-sym" cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + r + '"/><path class="pl-sym" d="M' + f1(x - r * 0.5) + " " + f1(y - r * 0.7) + " L" + f1(x + r * 0.85) + " " + f1(y) + " L" + f1(x - r * 0.5) + " " + f1(y + r * 0.7) + ' Z"/>'; },
    valve: function (x, y, s) { s = s || 8; return '<path class="pl-sym" d="M' + f1(x - s) + " " + f1(y - s * 0.7) + " L" + f1(x + s) + " " + f1(y + s * 0.7) + " L" + f1(x + s) + " " + f1(y - s * 0.7) + " L" + f1(x - s) + " " + f1(y + s * 0.7) + ' Z"/>'; },
    gen: function (x, y, r, txt) { r = r || 26; return '<circle class="pl-sym" cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + r + '"/>' + P.t(x, y - 1, txt || "G", "b") + '<path class="pl-line" d="M' + f1(x - 8) + " " + f1(y + 8) + " q4 -6 8 0 t8 0" + '"/>'; },
    motor: function (x, y, r) { r = r || 12; return '<circle class="pl-sym" cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + r + '"/>' + P.t(x, y + 4, "M", "b"); },
    trafo: function (x, y, r) { r = r || 15; return '<circle class="pl-sym" cx="' + f1(x) + '" cy="' + f1(y - r * 0.62) + '" r="' + r + '"/><circle class="pl-sym" cx="' + f1(x) + '" cy="' + f1(y + r * 0.62) + '" r="' + r + '"/>'; },
    // megszakító (zárt = tele négyzet), szakaszoló (ferde kés)
    breaker: function (x, y, closed) { return '<rect class="' + (closed === false ? "pl-sym" : "pl-sym pl-closed") + '" x="' + f1(x - 7) + '" y="' + f1(y - 7) + '" width="14" height="14"/>'; },
    disc: function (x, y) { return '<path class="pl-line" d="M' + f1(x) + " " + f1(y + 9) + " L" + f1(x + 7) + " " + f1(y - 7) + '"/><circle class="pl-dot" cx="' + f1(x) + '" cy="' + f1(y + 9) + '" r="2"/>'; },
    // lángnyelv (égőtér)
    flame: function (x, y, s) { s = s || 1; return '<path class="pl-flame ex-pulse" d="M' + f1(x) + " " + f1(y + 12 * s) + " C" + f1(x - 12 * s) + " " + f1(y + 2 * s) + " " + f1(x - 3 * s) + " " + f1(y - 4 * s) + " " + f1(x) + " " + f1(y - 14 * s) + " C" + f1(x + 3 * s) + " " + f1(y - 4 * s) + " " + f1(x + 12 * s) + " " + f1(y + 2 * s) + " " + f1(x) + " " + f1(y + 12 * s) + ' Z"/>'; },
    // forgó lapátkerék (kis szimbólum), r sugárral
    rotor: function (x, y, r, secs, rev) { return '<g class="ex-spin' + (rev ? " ex-ccw" : "") + '" style="transform-box:view-box;transform-origin:' + f1(x) + "px " + f1(y) + "px;animation-duration:" + f1(secs || 3) + 's"><path class="pl-line" d="M' + f1(x - r) + " " + f1(y) + " H" + f1(x + r) + " M" + f1(x) + " " + f1(y - r) + " V" + f1(y + r) + " M" + f1(x - r * 0.7) + " " + f1(y - r * 0.7) + " L" + f1(x + r * 0.7) + " " + f1(y + r * 0.7) + " M" + f1(x - r * 0.7) + " " + f1(y + r * 0.7) + " L" + f1(x + r * 0.7) + " " + f1(y - r * 0.7) + '"/></g>'; },
    // csőkötegek (hőcserélő-szakasz belseje): n darab ferde vonal egy téglalapban
    tubes: function (x, y, w, h, n) { var s = ""; n = n || 5; for (var i = 0; i < n; i++) { var xx = x + (w / n) * (i + 0.5); s += '<path class="pl-line pl-thin" d="M' + f1(xx) + " " + f1(y + 4) + " l" + f1(w / n * 0.35) + " " + f1(h / 4) + " l" + f1(-w / n * 0.35) + " " + f1(h / 4) + " l" + f1(w / n * 0.35) + " " + f1(h / 4) + " l" + f1(-w / n * 0.35) + " " + f1(h / 4 - 8) + '"/>'; } return s; }
  };
  // Szerkezeti elem (nem kattintható): téglalap és sokszög.
  P.rect = function (x, y, w, h, cls, rx) { return '<rect class="' + (cls || "pl-eq") + '" x="' + f1(x) + '" y="' + f1(y) + '" width="' + f1(w) + '" height="' + f1(h) + '"' + (rx ? ' rx="' + rx + '"' : "") + "/>"; };
  P.poly = function (pts, cls) { return '<polygon class="' + (cls || "pl-eq") + '" points="' + pts.map(function (p) { return f1(p[0]) + "," + f1(p[1]); }).join(" ") + '"/>'; };
  P.circle = function (x, y, r, cls) { return '<circle class="' + (cls || "pl-eq") + '" cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + f1(r) + '"/>'; };
  P.line = function (pts, cls) { return '<path class="pl-line ' + (cls || "") + '" d="' + d(pts) + '"/>'; };

  // ---- megjelenítés
  function reduced() { try { return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }

  // spec: {id, title, lead, variants:[{id,label}], variant, viewBox, alt, layers:[{id,label,color}], parts:{id:{name, group, role, params:[[k,v,basis?]], links:[id], live?:fn}},
  //        (layers lehet függvény is: nézet → réteglista), controls:[{id,label,min,max,step,value,unit,dec,view?}] (view: csak ebben a nézetben látszik a csúszka), scene(vals, variant)->SVG szöveg, calc(vals, variant)->{rows:[[k,v]], formula, assume}, intro, live()->HTML, note}
  P.mount = function (host, spec) {
    var uid = "pl" + (++UID), variant = spec.variant || (spec.variants && spec.variants[0] && spec.variants[0].id) || "";
    var state = { sel: null, layer: "all", moving: !reduced(), vals: {}, lock: null, speed: 1, zoom: true, tour: false, cam: null, raf: 0 };
    (spec.controls || []).forEach(function (c) { state.vals[c.id] = c.value; });
    var timerLive = null;

    function R() { return host.querySelector("#" + uid); }
    function layersOf() { var l = typeof spec.layers === "function" ? spec.layers(variant) : spec.layers; return l || []; }
    function partsOfView() { return P.sceneParts(spec.scene(state.vals, variant)); }

    function build() {
      var h = '<section class="pl' + (state.moving ? "" : " pl-paused") + '" id="' + uid + '" aria-labelledby="' + uid + 't">';
      h += '<header class="pl-head"><h3 id="' + uid + 't">' + esc(spec.title) + "</h3>";
      if (spec.lead) h += '<p class="ex-lead">' + esc(spec.lead) + "</p>";
      h += "</header>";
      h += '<div class="pl-bar">';
      if (spec.variants && spec.variants.length > 1) {
        h += '<div class="pl-var" role="group" aria-label="Nézet">' + spec.variants.map(function (v) { return '<button type="button" class="ex-chip" data-v="' + esc(v.id) + '" aria-pressed="' + (v.id === variant) + '">' + esc(v.label) + "</button>"; }).join("") + "</div>";
      }
      var LY = layersOf();
      if (LY.length) {
        h += '<div class="pl-layers" role="group" aria-label="Közegek (rétegek)"><button type="button" class="pl-chip" data-layer="all" aria-pressed="true">Minden</button>' +
          LY.map(function (l) { return '<button type="button" class="pl-chip" data-layer="' + esc(l.id) + '" aria-pressed="false"><i style="--k:' + esc(l.color || "var(--ink2)") + '"></i>' + esc(l.label) + "</button>"; }).join("") + "</div>";
      }
      h += '<button type="button" class="ex-btn pl-motion" aria-pressed="false"></button>';
      h += '<div class="pl-zoombar" role="group" aria-label="Nagyítás és végigvezetés"><button type="button" class="ex-btn pl-zon" aria-pressed="' + state.zoom + '">Nagyítás kattintásra</button><button type="button" class="ex-btn pl-zreset" hidden>Teljes kép</button><button type="button" class="ex-btn pl-tourbtn" aria-pressed="false">Végigvezetés</button></div></div>';
      h += '<div class="pl-tourbar" hidden><button type="button" class="ex-btn pl-tprev">← Előző</button><span class="pl-tpos" aria-live="polite"></span><button type="button" class="ex-btn pl-tnext">Következő →</button><button type="button" class="ex-btn pl-tend">Kilépés</button></div>';
      h += '<div class="pl-body"><div class="pl-main"><div class="pl-fig"><svg class="pl-svg" viewBox="' + esc(spec.viewBox || "0 0 1000 620") + '" role="group" aria-label="' + esc(spec.alt || spec.title) + '" preserveAspectRatio="xMidYMid meet"></svg></div>';
      h += '</div><aside class="pl-dos" aria-live="polite"></aside></div>';
      h += '<div class="ex-live pl-live"></div>';
      if (spec.note) h += '<p class="ex-note">' + spec.note + "</p>";
      h += "</section>";
      host.innerHTML = h;
    }

    function svgEl() { var r = R(); return r && r.querySelector(".pl-svg"); }

    function decorate() {
      var s = svgEl(); if (!s) return;
      s.querySelectorAll(".pl-part").forEach(function (g) {
        var id = g.getAttribute("data-part"), p = spec.parts && spec.parts[id];
        if (!p) return;
        g.setAttribute("aria-label", p.name + (p.group ? " – " + p.group : ""));
        if (!g.querySelector("title")) { var t = document.createElementNS("http://www.w3.org/2000/svg", "title"); t.textContent = p.name; g.insertBefore(t, g.firstChild); }
        g.classList.toggle("pl-sel", id === state.sel);
        g.setAttribute("aria-pressed", String(id === state.sel));
      });
    }
    function applyLayer() {
      var s = svgEl(); if (!s) return;
      s.querySelectorAll("[data-l]").forEach(function (el) { el.classList.toggle("pl-dim", !P.layerShown(el.getAttribute("data-l"), state.layer)); });
      var r = R();
      r.querySelectorAll(".pl-chip").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-layer") === state.layer)); });
    }
    function draw() {
      var s = svgEl(); if (!s) return;
      var gid = uid + "g";
      s.innerHTML = '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--surface)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--surface) 80%,var(--ink2))"/></linearGradient>' +
        '<linearGradient id="' + gid + 'n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb,var(--neutral) 70%,var(--surface))"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--neutral) 78%,var(--ink2))"/></linearGradient></defs>' + spec.scene(state.vals, variant);
      s.querySelectorAll(".pl-eq:not([style]),.pl-eq2:not([style])").forEach(function (el) { el.style.fill = "url(#" + gid + (el.getAttribute("class").indexOf("pl-eq2") >= 0 ? "n" : "") + ")"; });
      decorate(); applyLayer(); applySpeed();
    }
    // A mozgás sebessége a (valós) terheléshez igazítható: az alap időtartamot elosztjuk a tényezővel.
    function applySpeed() {
      var s = svgEl(); if (!s) return;
      s.querySelectorAll(".pl-run, .ex-spin, .pl-bs").forEach(function (el) {
        var b = el.getAttribute("data-base");
        if (b == null) { b = parseFloat(el.style.animationDuration); if (!isFinite(b) || b <= 0) return; el.setAttribute("data-base", String(b)); }
        el.style.animationDuration = (+b / state.speed).toFixed(2) + "s"; var ph = el.getAttribute("data-ph"); if (ph != null) el.style.animationDelay = (+ph * +b / state.speed).toFixed(2) + "s";
      });
    }

    function dossier() {
      var r = R(); if (!r) return; var box = r.querySelector(".pl-dos"), p = state.sel && spec.parts && spec.parts[state.sel];
      var h = "";
      if (!p) {
        h += '<h4 class="pl-dh">Kattints egy elemre</h4><p class="pl-dp">' + (spec.intro || "Az ábra bármelyik elemére kattintva (vagy Tab + Enter) megjelenik az adatlapja: mit csinál, jellemző értékei, és mivel áll kapcsolatban.") + "</p>";
      } else {
        h += '<h4 class="pl-dh">' + esc(p.name) + "</h4>";
        if (p.group) h += '<p class="pl-dg">' + esc(p.group) + "</p>";
        h += '<p class="pl-dp">' + esc(p.role) + "</p>";
        if (p.params && p.params.length) {
          h += '<table class="pl-pt"><caption>Jellemző értékek <span class="pl-tag">' + esc(spec.paramsTag || "nagyságrend, nem egy konkrét gép adata") + '</span></caption><tbody>' + p.params.map(function (q) { return "<tr><th scope=\"row\">" + esc(q[0]) + "</th><td>" + esc(q[1]) + (q[2] ? ' <span class="pl-tag">' + esc(q[2]) + "</span>" : "") + "</td></tr>"; }).join("") + "</tbody></table>";
        }
        if (p.links && p.links.length) {
          h += '<p class="pl-dl-h">Kapcsolódik:</p><div class="pl-dl">' + p.links.filter(function (id) { return spec.parts[id]; }).map(function (id) { return '<button type="button" class="pl-chip pl-lk" data-go="' + esc(id) + '">' + esc(spec.parts[id].name) + "</button>"; }).join("") + "</div>";
        }
        var lv = p.live ? p.live() : ""; if (lv) h += '<div class="pl-pl">' + lv + "</div>";
        h += '<button type="button" class="ex-btn pl-clear">Adatlap bezárása</button>';
      }
      // az elemek listája: az ábra nélkül is használható, csoportonként
      var ids = partsOfView(), groups = {}, order = [];
      ids.forEach(function (id) { var pp = spec.parts[id]; if (!pp) return; var g = pp.group || "Elemek"; if (!groups[g]) { groups[g] = []; order.push(g); } groups[g].push(id); });
      h += '<details class="pl-idx"><summary>Az ábra elemei (lista)</summary>' + order.map(function (g) {
        return '<p class="pl-ig">' + esc(g) + "</p><ul>" + groups[g].map(function (id) { return '<li><button type="button" class="pl-ib" data-go="' + esc(id) + '"' + (id === state.sel ? ' aria-current="true"' : "") + ">" + esc(spec.parts[id].name) + "</button></li>"; }).join("") + "</ul>";
      }).join("") + "</details>";
      box.innerHTML = h;
    }

    // ---- kamera: a viewBox sima átmenete egy elemre vagy a teljes képre
    function baseVB() { return String(spec.viewBox || "0 0 1000 620").trim().split(/\s+/).map(Number); }
    function camFor(id) {
      var g = svgEl() && svgEl().querySelector('[data-part="' + id + '"]'), h = g && g.querySelector(".pl-hit"), b = baseVB();
      if (!h) return b;
      var x = +h.getAttribute("x"), y = +h.getAttribute("y"), w = +h.getAttribute("width"), hh = +h.getAttribute("height"), ar = b[2] / b[3];
      var pad = Math.max(w, hh) * 0.3 + 26, cw = Math.max(w + 2 * pad, 300), ch = cw / ar;
      if (ch < hh + 2 * pad) { ch = hh + 2 * pad; cw = ch * ar; }
      cw = Math.min(cw, b[2]); ch = cw / ar;
      var cx = x + w / 2 - cw / 2, cy = y + hh / 2 - ch / 2;
      cx = Math.max(b[0], Math.min(b[0] + b[2] - cw, cx)); cy = Math.max(b[1], Math.min(b[1] + b[3] - ch, cy));
      return [cx, cy, cw, ch];
    }
    function flyTo(c, instant) {
      var sv = svgEl(); if (!sv) return;
      var from = state.cam || baseVB(), full = Math.abs(c[2] - baseVB()[2]) < 0.5;
      state.cam = c.slice(); cancelAnimationFrame(state.raf);
      var set = function (a) { sv.setAttribute("viewBox", a.map(function (q) { return q.toFixed(1); }).join(" ")); };
      if (instant || reduced() || !root.requestAnimationFrame) set(c);
      else {
        var t0 = performance.now(), dur = 650, tick = function (now) {
          var t = Math.max(0, Math.min(1, (now - t0) / dur)), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          set(from.map(function (a, i) { return a + (c[i] - a) * e; }));
          if (t < 1) state.raf = requestAnimationFrame(tick);
        };
        state.raf = requestAnimationFrame(tick);
      }
      var r = R(); if (r) { var zb = r.querySelector(".pl-zreset"); if (zb) zb.hidden = full; r.classList.toggle("pl-zoomed", !full); }
    }
    function tourIds() { var vis = partsOfView(); var order = (spec.tour || Object.keys(spec.parts || {})).filter(function (id) { return vis.indexOf(id) >= 0; }); vis.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); }); return order; }
    function tourUi() {
      var r = R(); if (!r) return; var ids = tourIds(), i = ids.indexOf(state.sel);
      r.querySelector(".pl-tourbar").hidden = !state.tour;
      r.querySelector(".pl-tourbtn").setAttribute("aria-pressed", String(state.tour));
      if (state.tour) { r.querySelector(".pl-tpos").textContent = (i >= 0 ? i + 1 : 0) + " / " + ids.length; r.querySelector(".pl-tprev").disabled = i <= 0; r.querySelector(".pl-tnext").textContent = i >= ids.length - 1 ? "Elölről ↺" : "Következő →"; }
    }
    function select(id, nozoom) {
      if (id && !(spec.parts && spec.parts[id])) return state.sel;
      state.sel = id || null; decorate(); dossier();
      if (!nozoom) { if (id && state.zoom) flyTo(camFor(id)); else if (!id) flyTo(baseVB()); }
      tourUi(); return state.sel;
    }
    function tourGo(d) { var ids = tourIds(), i = ids.indexOf(state.sel), n = i < 0 ? (d > 0 ? 0 : ids.length - 1) : (i + d + ids.length) % ids.length; var z = state.zoom; state.zoom = true; select(ids[n]); state.zoom = z; }
    function tourSet(on) { state.tour = !!on; if (on) { var ids = tourIds(), z = state.zoom; state.zoom = true; select(ids[0]); state.zoom = z; } else { tourUi(); } }

    function live() { var el = R() && R().querySelector(".pl-live"); if (!el) return; var t = spec.live ? spec.live() : ""; el.innerHTML = t || ""; el.hidden = !t; if (state.sel) dossier(); }

    function motionBtn() {
      var b = R().querySelector(".pl-motion");
      if (state.lock) { b.textContent = state.lock; b.disabled = true; b.setAttribute("aria-pressed", "true"); R().classList.add("pl-paused"); return; }
      b.disabled = false;
      b.textContent = state.moving ? "❚❚ Mozgás szüneteltetése" : "▶ Mozgás indítása"; b.setAttribute("aria-pressed", String(!state.moving)); R().classList.toggle("pl-paused", !state.moving);
    }

    function bind() {
      var r = R(), s = svgEl();
      s.addEventListener("click", function (e) { var g = e.target.closest && e.target.closest(".pl-part"); if (g) select(g.getAttribute("data-part")); else if (state.sel) select(null); });
      s.addEventListener("keydown", function (e) {
        var g = e.target.closest && e.target.closest(".pl-part");
        if (g && (e.key === "Enter" || e.key === " ")) { select(g.getAttribute("data-part")); e.preventDefault(); }
        else if (e.key === "Escape") { select(null); }
      });
      r.querySelector(".pl-dos").addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest("button"); if (!b) return;
        if (b.hasAttribute("data-go")) { select(b.getAttribute("data-go")); var g = svgEl().querySelector('[data-part="' + b.getAttribute("data-go") + '"]'); if (g && g.focus) { try { g.focus({ preventScroll: true }); } catch (x) { g.focus(); } } }
        else if (b.classList.contains("pl-clear")) select(null);
      });
      r.querySelectorAll(".pl-chip[data-layer]").forEach(function (b) { b.addEventListener("click", function () { state.layer = b.getAttribute("data-layer"); applyLayer(); }); });
      r.querySelectorAll(".pl-var .ex-chip").forEach(function (b) { b.addEventListener("click", function () { variant = b.getAttribute("data-v"); state.sel = null; state.layer = "all"; state.cam = null; state.tour = false; build(); bind(); draw(); dossier(); live(); motionBtn(); var nb = R().querySelector('.pl-var [data-v="' + variant + '"]'); if (nb) nb.focus(); }); });
      r.querySelector(".pl-motion").addEventListener("click", function () { state.moving = !state.moving; motionBtn(); });
      r.querySelector(".pl-zon").addEventListener("click", function (e) { state.zoom = !state.zoom; e.currentTarget.setAttribute("aria-pressed", String(state.zoom)); if (!state.zoom) flyTo(baseVB()); else if (state.sel) flyTo(camFor(state.sel)); });
      r.querySelector(".pl-zreset").addEventListener("click", function () { flyTo(baseVB()); });
      r.querySelector(".pl-tourbtn").addEventListener("click", function () { tourSet(!state.tour); });
      r.querySelector(".pl-tprev").addEventListener("click", function () { tourGo(-1); });
      r.querySelector(".pl-tnext").addEventListener("click", function () { tourGo(1); });
      r.querySelector(".pl-tend").addEventListener("click", function () { state.tour = false; select(null); });
      r.addEventListener("keydown", function (e) { if (!state.tour || e.target.matches("input,textarea,select")) return; if (e.key === "ArrowRight") { tourGo(1); e.preventDefault(); } else if (e.key === "ArrowLeft") { tourGo(-1); e.preventDefault(); } });
    }

    build(); bind(); draw(); dossier(); live(); motionBtn();
    return {
      zoomTo: function (id) { if (spec.parts && spec.parts[id]) flyTo(camFor(id)); }, zoomOut: function () { flyTo(baseVB()); }, tour: function (on) { tourSet(on); }, cam: function () { return state.cam || baseVB(); },
      select: select, selected: function () { return state.sel; }, layer: function (l) { if (l != null) { state.layer = l; applyLayer(); } return state.layer; },
      set: function (id, v) { state.vals[id] = +v; var inp = R().querySelector('input[data-c="' + id + '"]'); if (inp) inp.value = v; draw(); dossier(); }, value: function (id) { return state.vals[id]; },
      refreshLive: live, variant: function () { return variant; }, parts: partsOfView,
      // A hívó (valós adat alapján) bekapcsolja vagy leállítja a mozgást; lock = a gomb helyén megjelenő szöveg (a mozgás nem indítható).
      motion: function (on, lock) { state.moving = !!on && !lock; state.lock = lock || null; motionBtn(); },
      speed: function (f) { state.speed = P.clamp(f, 0.25, 4); applySpeed(); }
    };
  };

  root.GFPlant = P;
  if (typeof module !== "undefined" && module.exports) module.exports = P;
})(typeof window !== "undefined" ? window : globalThis);
