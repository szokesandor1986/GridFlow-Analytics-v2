/* GridFlow Analytics – Földgáz fejezet (GFGas3): európai gáztárolók töltöttsége országonként időcsúszkával, a magyar határpontok áramlása nyilakkal,
   LNG-terminálok. A színezés, az időpont-keresés és az évek összevetése tiszta függvény (tests/test_gfgas3.js); semmit nem találunk ki:
   ahol nincs adat, „nincs adat" áll. Adat: gas.json (GIE AGSI+ és ALSI, ENTSOG), a gyűjtő a gas.py. */
(function (root) {
  "use strict";
  var G = {};
  function num(v) { return v != null && isFinite(v); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var NFs = {}; function f(v, d) { if (!num(v)) return "–"; d = d || 0; return (NFs[d] || (NFs[d] = new Intl.NumberFormat("hu-HU", { minimumFractionDigits: d, maximumFractionDigits: d }))).format(v); }
  var MONTHS = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];
  G.dateLabel = function (iso) { var p = String(iso).split("-"); return p.length === 3 ? p[0] + ". " + MONTHS[+p[1] - 1] + " " + (+p[2]) + "." : String(iso); };

  // ------------------------------------------------------------------ tiszta függvények
  // Az iso dátumhoz tartozó index a dates (növekvő ISO-dátumok) listában: a legutolsó nem későbbi nap; ha az első napnál korábbi, vagy üres a lista: -1.
  G.idxOf = function (dates, iso) {
    if (!dates || !dates.length || iso < dates[0]) return -1;
    var lo = 0, hi = dates.length - 1; if (iso >= dates[hi]) return hi;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (dates[m] <= iso) lo = m; else hi = m; }
    return lo;
  };
  // Töltöttség színe (0–100 %): sötét témán sötétkékből világoskék felé, világoson halványból mélykék felé. [r, g, b]
  var RAMP = { dark: [[0, [27, 37, 48]], [40, [44, 76, 103]], [70, [78, 124, 160]], [100, [143, 183, 214]]], light: [[0, [236, 240, 244]], [50, [160, 190, 215]], [100, [48, 96, 140]]] };
  G.fillColor = function (pct, theme) {
    var st = RAMP[theme === "light" ? "light" : "dark"]; if (!num(pct)) return null; var p = Math.max(0, Math.min(100, pct));
    for (var i = 1; i < st.length; i++) if (p <= st[i][0]) { var a = st[i - 1], b = st[i], t = (p - a[0]) / (b[0] - a[0]); return [0, 1, 2].map(function (k) { return Math.round(a[1][k] + (b[1][k] - a[1][k]) * t); }); }
    return st[st.length - 1][1].slice();
  };
  G.css = function (c) { return c ? "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")" : ""; };
  // Ugyanaz a naptári nap a korábbi években: [{year, v, date}] (legfeljebb n év, a legrégebbitől), a v lehet null.
  G.sameDay = function (dates, vals, iso, n) {
    var y = +iso.slice(0, 4), md = iso.slice(5), out = [];
    for (var k = (n || 4); k >= 1; k--) {
      var d = (y - k) + "-" + md; if (md === "02-29") d = (y - k) + "-02-28"; var i = G.idxOf(dates, d);
      out.push({ year: y - k, date: d, v: i >= 0 && dates[i] === d && num(vals[i]) ? vals[i] : null });
    }
    return out;
  };
  // Az utolsó érvényes érték az i. nap vagy az előtte lévő (legfeljebb back nappal) napokról; különben null.
  G.valueAt = function (vals, i, back) { back = back == null ? 3 : back; for (var k = 0; k <= back && i - k >= 0; k++) if (num(vals[i - k])) return vals[i - k]; return null; };
  // Országsorrend töltöttség szerint (csökkenő); adat nélküliek a végén.
  G.rank = function (A, i) {
    var rows = Object.keys(A.series).filter(function (k) { return k !== "EU"; }).map(function (k) { return { c: k, v: G.valueAt(A.series[k].full, i) }; });
    return rows.sort(function (a, b) { return (num(b.v) ? b.v : -1) - (num(a.v) ? a.v : -1); });
  };
  // A nyíl hossza és vastagsága (képpontban) az áramlás nagyságához: négyzetgyökös skála, hogy a kicsik is látszanak.
  G.arrowSize = function (v, vmax) { var r = num(v) && vmax > 0 ? Math.sqrt(Math.max(0, v) / vmax) : 0; return { len: 16 + 34 * r, w: 1.6 + 8 * r }; };

  // ------------------------------------------------------------------ vezetékháló és szemléltető útvonalak
  // A hazai (FGSZ) vezetékek pontjaiból gráfot építünk: az egymáshoz tol foknál közelebbi pontok egy csomópont. Csak a legnagyobb összefüggő rész számít,
  // a szétszórt OSM-töredékeken nem keresünk útvonalat. lines: [{l: [[lon, lat], ...]}].
  var KMLON = 74, KMLAT = 111;   // km / fok, ~47° szélességen
  function dkm(a, b) { return Math.hypot((a[0] - b[0]) * KMLON, (a[1] - b[1]) * KMLAT); }
  G.dkm = dkm;
  G.buildNet = function (lines, tol) {
    tol = tol || 0.02; var pts = [], cellOf = function (p) { return [Math.floor(p[0] / tol), Math.floor(p[1] / tol)]; }, cells = {}, par = [];
    (lines || []).forEach(function (ln) { (ln.l || []).forEach(function (q) { pts.push([q[0], q[1]]); }); });
    function find(a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; }
    pts.forEach(function (p, i) { par[i] = i; var c = cellOf(p), k = c[0] + "," + c[1]; (cells[k] || (cells[k] = [])).push(i); });
    pts.forEach(function (p, i) {
      var c = cellOf(p);
      for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) {
        var arr = cells[(c[0] + dx) + "," + (c[1] + dy)]; if (!arr) continue;
        for (var j = 0; j < arr.length; j++) { var k2 = arr[j]; if (k2 < i && Math.hypot(pts[k2][0] - p[0], pts[k2][1] - p[1]) <= tol) par[find(i)] = find(k2); }
      }
    });
    var nid = {}, nodes = [], sums = [];
    pts.forEach(function (p, i) { var r = find(i); if (nid[r] == null) { nid[r] = nodes.length; nodes.push([0, 0]); sums.push(0); } var n = nid[r]; nodes[n][0] += p[0]; nodes[n][1] += p[1]; sums[n]++; });
    nodes = nodes.map(function (n, i) { return [n[0] / sums[i], n[1] / sums[i]]; });
    var adj = nodes.map(function () { return []; }), idx = 0;
    (lines || []).forEach(function (ln) {
      var ids = (ln.l || []).map(function () { return nid[find(idx++)]; });
      for (var i = 1; i < ids.length; i++) { var a = ids[i - 1], b = ids[i]; if (a === b) continue; var w = dkm(nodes[a], nodes[b]); adj[a].push([b, w]); adj[b].push([a, w]); }
    });
    // legnagyobb összefüggő rész
    var comp = new Array(nodes.length).fill(-1), best = -1, bestN = 0, nc = 0;
    for (var s0 = 0; s0 < nodes.length; s0++) {
      if (comp[s0] >= 0) continue; var st = [s0], n = 0; comp[s0] = nc;
      while (st.length) { var u = st.pop(); n++; adj[u].forEach(function (e) { if (comp[e[0]] < 0) { comp[e[0]] = nc; st.push(e[0]); } }); }
      if (n > bestN) { bestN = n; best = nc; } nc++;
    }
    return { nodes: nodes, adj: adj, main: comp.map(function (c) { return c === best; }), size: bestN };
  };
  // A legközelebbi csomópont a fő részben; {id, km} vagy null, ha maxKm-nél messzebb van.
  G.snapNode = function (net, lon, lat, maxKm) {
    var b = -1, bd = Infinity; for (var i = 0; i < net.nodes.length; i++) { if (!net.main[i]) continue; var d = dkm(net.nodes[i], [lon, lat]); if (d < bd) { bd = d; b = i; } }
    return b >= 0 && (maxKm == null || bd <= maxKm) ? { id: b, km: bd } : null;
  };
  // Legrövidebb vezetéki útvonal (Dijkstra): {km, path: [csomópont-azonosítók]} vagy null, ha nincs.
  G.shortest = function (net, a, b) {
    var n = net.nodes.length, dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false); dist[a] = 0;
    for (;;) {
      var u = -1, ud = Infinity; for (var i = 0; i < n; i++) if (!done[i] && dist[i] < ud) { ud = dist[i]; u = i; }
      if (u < 0 || u === b) break; done[u] = true;
      net.adj[u].forEach(function (e) { if (ud + e[1] < dist[e[0]]) { dist[e[0]] = ud + e[1]; prev[e[0]] = u; } });
    }
    if (!isFinite(dist[b])) return null; var path = [], c = b; while (c >= 0) { path.push(c); c = prev[c]; } path.reverse(); return { km: dist[b], path: path };
  };
  // A szemléltető csomópont (a fogyasztás és az elosztás súlypontja) és a határpontok hozzávetőleges helye (hosszúság, szélesség).
  G.HUB = [19.04, 47.45];
  G.BORDER_XY = { AT: [17.27, 47.87], SK: [19.29, 48.07], UA: [22.55, 48.13], RO: [20.72, 46.25], RS: [20.03, 46.17], HR: [17.60, 45.85] };
  // A napi rendszerkép tiszta számítása: a határpontok napi értékeiből (GWh/nap), a tároló betáplálásából és kivételéből.
  // Kimenet: {entry, exit, stNet (kivétel − betáplálás), use (közelítő belföldi felhasználás hazai kitermelés nélkül), n}; ahol nincs adat, null.
  G.dayBalance = function (flows, fi, inj, wdr) {
    var e = 0, x = 0, n = 0; (flows && flows.points || []).forEach(function (p) { var v = fi >= 0 ? p.gwh[fi] : null; if (!num(v)) return; n++; if (p.side === "entry") e += v; else x += v; });
    var net = num(inj) && num(wdr) ? wdr - inj : null;
    return { entry: n ? e : null, exit: n ? x : null, stNet: net, use: n && net != null ? e - x + net : null, n: n };
  };
  // Egy útvonal vonalvastagsága és a mozgás ciklusideje az áramlás nagyságához (négyzetgyökös skála).
  G.routeStyle = function (v, vmax) { var r = num(v) && vmax > 0 ? Math.sqrt(Math.max(0, v) / vmax) : 0; return { w: 1.8 + 5.2 * r, dur: 2.6 - 1.6 * r }; };

  // A vezeték vonalvastagsága (képpont) az átmérőből és az üzemeltetői osztályból: a magyar átviteli vezeték vastagabb; az átmérő nélküli vonal vékony.
  G.pipeWidth = function (o) {
    var d = o && num(o.d) ? o.d : 0, base = d >= 600 ? 3.6 : d >= 400 ? 2.8 : d >= 200 ? 2 : 1.4;
    return o && o.c === "dist" ? Math.min(base, 1.3) : o && o.c === "tso" ? Math.min(base, 2.4) : base;
  };

  // ------------------------------------------------------------------ nézet
  var TABS = [["storage", "Tárolók töltöttsége"], ["flows", "Magyar határpontok"], ["lng", "LNG-terminálok"], ["pipes", "Hazai gázrendszer"]];
  var HELP = {
    storage: "A földalatti gáztárolók nyáron telnek, télen ürülnek. A töltöttség azt mutatja, mennyi tartalék van a hideg hónapokra; a villamosenergia-rendszer számára is fontos, mert a gázerőművek is ebből dolgoznak. Húzd az időcsúszkát, vagy indítsd el a lejátszást, és nézd, hogyan lélegzik a kontinens.",
    flows: "A határpontokon át érkezik és távozik a földgáz. A nyíl iránya mutatja, hogy az adott ponton be- vagy kifelé áramlik a gáz, a vastagsága a napi mennyiséget (GWh/nap).",
    pipes: "A gáz a határpontokon lép be a magyar szállítóhálózatba, és a kompresszorállomásokon át jut el a fogyasztókhoz, a tárolókhoz és a kivitel felé. A mozgó pöttyök az adott nap határponti áramlását mutatják az FGSZ-vezetékeken, a legrövidebb úton: minél vastagabb és gyorsabb, annál nagyobb a mennyiség. Húzd az idősávot vagy indítsd el a lejátszást, hogy lásd, hogyan változik a behozatal, a kivitel és a tárolók szerepe a hidegben. Vidd az egeret egy vezeték fölé az üzemeltetőért és az átmérőért.",
    lng: "A cseppfolyósított földgáz (LNG) tengeri terminálokon érkezik. A jelölés mérete a terminál névleges tárolókapacitását, a színe az aktuális töltöttségét mutatja."
  };
  G.mount = function (host) {
    host.innerHTML = '<p class="hint">A gázadatok betöltése…</p>';
    var demo = /[?&]demo\b/.test(location.search);
    GF.getJson(demo ? "demo-gas.json" : "gas.json").catch(function () { return null; }).then(function (d) {
      if (!d || !d.agsi || !d.agsi.dates || !d.agsi.series) { host.innerHTML = '<div class="panel wx-empty"><h3>A gázadat még nem érhető el</h3><p>A tárolók töltöttségét és a határpontok áramlását a GIE és az ENTSOG nyilvános adataiból töltjük le. Amint az első futás elkészül, itt jelenik meg. Addig a <a href="?demo=1#gaz">demo nézet</a> mutatja a működést (szintetikus adattal).</p></div>'; return; }
      build(host, d, demo);
    });
  };

  function build(host, d, demo) {
    var M = root.GFMap, D = root.GFMapData, N = root.GFNow, A = d.agsi, dates = A.dates, names = Object.assign({}, d.lng && d.lng.names, A.names);
    var st = { tab: "storage", i: dates.length - 1, sel: "HU", playing: false }, huRings = M.parsePath(D.hu);
    var flows = d.flows && d.flows.points && d.flows.points.length ? d.flows : null, lng = d.lng && d.lng.fac && d.lng.fac.length ? d.lng : null;
    var theme = function () { return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark"; };
    var pipes = root.GFGasPipes && root.GFGasPipes.lines && root.GFGasPipes.lines.length ? root.GFGasPipes : null;
    var tabs = TABS.filter(function (t) { return t[0] === "storage" || (t[0] === "flows" && flows) || (t[0] === "lng" && lng) || (t[0] === "pipes" && pipes); });
    host.innerHTML =
      '<div class="wx gz">' +
      '<div class="panel wx-main"><div class="wx-bar"><div class="wx-seg" role="group" aria-label="Térképréteg">' + tabs.map(function (t, i) { return '<button type="button" data-t="' + t[0] + '" aria-pressed="' + (i === 0) + '">' + t[1] + '</button>'; }).join("") + '</div></div>' +
      '<div class="wx-mapbox"><div id="gzMap"></div><div class="wx-legend" id="gzLegend" aria-hidden="true"></div>' + (demo ? '<span class="wx-demo">demo adat</span>' : "") + '</div>' +
      '<div class="wx-time"><button type="button" class="wx-play" id="gzPlay" aria-label="Lejátszás">▶</button><div class="wx-chart" id="gzChart"></div><div class="wx-when"><b id="gzWhen"></b><small id="gzKind"></small></div></div>' +
      '<input type="range" class="wx-range" id="gzRange" min="0" max="' + (dates.length - 1) + '" step="1" value="' + st.i + '" aria-label="Nap">' +
      '<p class="wx-help" id="gzHelp"></p></div>' +
      '<aside class="wx-side"><section class="panel gz-sel" id="gzSel" aria-live="polite"></section><section class="panel gz-rank" id="gzRank"></section></aside></div>' +
      '<p class="wx-src" id="gzSrc"></p>';
    var $ = function (s) { return host.querySelector(s); };
    var map = M.create($("#gzMap"), { cities: false, counties: false, rivers: false, world: true, label: "Európa földgázrendszere: tárolók, határpontok és LNG-terminálok" });
    map.setGrid(false);
    var euReady = map.setEurope();

    // ---- idő: a fül saját napjai szerint
    function days() { return (st.tab === "flows" || st.tab === "pipes") && flows ? flows.days : st.tab === "lng" && lng ? lng.fac_dates : dates; }
    function iso() { return st.iso || dates[dates.length - 1]; }

    // ---- térkép: országok színezése
    function paintCountries() {
      var th = theme(), A0 = A.series, ai = G.idxOf(dates, iso());
      map.svg.querySelectorAll("path[data-c]").forEach(function (p) {
        var c = p.getAttribute("data-c"), s = A0[c], v = s && ai >= 0 ? G.valueAt(s.full, ai) : null, col = st.tab === "storage" && num(v) ? G.css(G.fillColor(v, th)) : "";
        p.style.fill = col; p.classList.toggle("gz-sel", st.tab === "storage" && c === st.sel);
      });
    }
    map.setCountryHover({ html: function (c, nm) {
      var s = A.series[c], ai = G.idxOf(dates, iso()), v = s ? G.valueAt(s.full, ai) : null, nmH = names[c] || nm;
      if (st.tab !== "storage") return "<b>" + esc(nmH) + "</b>";
      return "<b>" + esc(nmH) + "</b>" + (num(v) ? '<span class="t2">tároló töltöttség: <b>' + f(v, 1) + " %</b></span>" + (s.gis ? '<span class="t3">' + f(G.valueAt(s.gis, ai), 1) + " TWh a(z) " + f(G.valueAt(s.wgv, ai), 1) + " TWh-ból · " + esc(G.dateLabel(dates[ai])) + "</span>" : "") : '<span class="t3">nincs tároló-adat ehhez az országhoz</span>');
    }, click: function (c) { if (A.series[c] && c !== "EU") { st.sel = c; update(); } } });

    // ---- határpont-nyilak és LNG-jelek
    var lngG = null, pipeG = null;
    function clearLayers() { map.clear("flows"); if (lngG) { lngG.remove(); lngG = null; } if (pipeG) { pipeG.remove(); pipeG = null; } map.clearFixed(); }
    function drawFlows() {
      var L = map.layers.flows, fi = flows ? G.idxOf(flows.days, iso()) : -1, vmax = 0;
      flows.points.forEach(function (p) { p.gwh.forEach(function (v) { if (num(v) && v > vmax) vmax = v; }); });
      L.innerHTML = ""; map.clearFixed();
      flows.points.forEach(function (p) {
        var v = fi >= 0 && flows.days[fi] === iso() ? p.gwh[fi] : null, nb = D.countries[p.country], anchor = nb && nb.lx != null ? [nb.lx, nb.ly] : null;
        var geo = anchor && N ? N.flowGeometry(huRings, anchor, 1) : null; if (!geo) return;
        var sz = G.arrowSize(v, vmax), g = map.el("g", { class: "gz-flow " + (p.side === "entry" ? "in" : "out"), transform: "translate(" + geo.entry[0].toFixed(1) + "," + geo.entry[1].toFixed(1) + ")" }, L), inner = map.el("g", {}, g);
        var ux = geo.u[0], uy = geo.u[1], tx = ux * sz.len, ty = uy * sz.len, hx = p.side === "entry" ? 0 : tx, hy = p.side === "entry" ? 0 : ty, sx = p.side === "entry" ? tx : 0, sy = p.side === "entry" ? ty : 0;
        var ang = Math.atan2(hy - sy, hx - sx), hw = 3 + sz.w * 0.9, hl = 6 + sz.w * 1.1;
        map.el("line", { x1: sx.toFixed(1), y1: sy.toFixed(1), x2: (hx - Math.cos(ang) * hl * 0.7).toFixed(1), y2: (hy - Math.sin(ang) * hl * 0.7).toFixed(1), "stroke-width": sz.w.toFixed(1), "stroke-linecap": "butt", class: "ln" }, inner);
        map.el("path", { d: "M" + hx.toFixed(1) + " " + hy.toFixed(1) + "L" + (hx - Math.cos(ang) * hl + Math.sin(ang) * hw).toFixed(1) + " " + (hy - Math.sin(ang) * hl - Math.cos(ang) * hw).toFixed(1) + "L" + (hx - Math.cos(ang) * hl - Math.sin(ang) * hw).toFixed(1) + " " + (hy - Math.sin(ang) * hl + Math.cos(ang) * hw).toFixed(1) + "Z", class: "hd" }, inner);
        var lab = map.el("text", { x: (-ux * 10).toFixed(1), y: (-uy * 10 + 4).toFixed(1), "text-anchor": -ux > 0.3 ? "start" : -ux < -0.3 ? "end" : "middle", class: "fl" }, inner); lab.textContent = num(v) ? f(v, 0) + " GWh/nap" : "nincs adat";
        var hit = map.el("circle", { cx: ((sx + hx) / 2).toFixed(1), cy: ((sy + hy) / 2).toFixed(1), r: Math.max(14, sz.len / 2), fill: "transparent", class: "gm-own" }, inner);
        hit.addEventListener("pointerenter", function (e) { map.tip.show("<b>" + esc(p.label.replace(/ \(DEMO\)$/, "")) + '</b><span class="t2">' + (p.side === "entry" ? "behozatal" : "kivitel") + " – " + esc(names[p.country] || p.country) + '</span><span class="t3">' + (num(v) ? f(v, 1) + " GWh/nap" : "nincs adat") + " · " + esc(G.dateLabel(iso())) + "</span>", e.clientX, e.clientY); });
        hit.addEventListener("pointerleave", map.tip.hide);
        map.addFixed(inner);
      });
    }
    function drawLng() {
      if (lngG) lngG.remove(); map.clearFixed(); var L = lngG = map.el("g", { class: "gz-lng-l" }, map.layers.pins); var li = lng ? G.idxOf(lng.fac_dates, iso()) : -1, cmax = 0;
      lng.fac.forEach(function (fc) { var m = fc.latest && fc.latest.dtmi; if (num(m) && m > cmax) cmax = m; });
      lng.fac.forEach(function (fc) {
        if (!num(fc.lat) || !num(fc.lon)) return; var xy = map.project(fc.lat, fc.lon), inv = li >= 0 && fc.inv ? fc.inv[li] : null, cap = fc.latest && fc.latest.dtmi, fill = num(inv) && num(cap) && cap > 0 ? Math.max(0, Math.min(100, inv / cap * 100)) : null;
        var r = 4 + 9 * Math.sqrt(num(cap) && cmax ? cap / cmax : 0.1), g = map.el("g", { class: "gz-lng gm-own", transform: "translate(" + xy[0].toFixed(1) + "," + xy[1].toFixed(1) + ")", tabindex: "0", role: "img", "aria-label": fc.name }, L), inner = map.el("g", {}, g);
        map.el("circle", { r: r.toFixed(1), class: "lc", style: "fill:" + (num(fill) ? G.css(G.fillColor(fill, theme())) : "none") }, inner);
        var tipf = function (e) { var b = e && e.clientX != null ? e : null, rect = g.getBoundingClientRect(); map.tip.show("<b>" + esc(fc.name.replace(/ \(DEMO\)$/, "")) + '</b><span class="t2">' + esc(names[fc.country] || fc.country) + (fc.type === "FSRU" ? ", úszó terminál" : "") + '</span><span class="t3">készlet: ' + (num(fill) ? f(fill, 0) + " %" : "nincs adat") + (num(inv) ? " (" + f(inv / 1000, 2) + " TWh)" : "") + (li >= 0 && fc.send && num(fc.send[li]) ? " · kiadás " + f(fc.send[li], 0) + " GWh/nap" : "") + "</span>", b ? b.clientX : rect.left + rect.width / 2, b ? b.clientY : rect.top); };
        g.addEventListener("pointerenter", tipf); g.addEventListener("pointermove", tipf); g.addEventListener("pointerleave", map.tip.hide); g.addEventListener("focus", function () { tipf(null); }); g.addEventListener("blur", map.tip.hide);
        map.addFixed(inner);
      });
    }

    // ---- hazai vezetékrendszer (OpenStreetMap): a vonalak üzemeltető szerint, a vastagság az átmérő szerint
    var PCLS = { hu: "FGSZ (magyar átviteli rendszerüzemeltető)", tso: "szomszédos országok átviteli vezetékei", dist: "elosztó, ipari vagy ismeretlen üzemeltető" };
    function drawPipes() {
      if (!pipes) return; clearLayers(); var L = pipeG = map.el("g", { class: "gz-pipes" }, map.layers.flows);
      function pd(l) { return l.map(function (q, i) { var xy = map.project(q[1], q[0]); return (i ? "L" : "M") + xy[0].toFixed(1) + " " + xy[1].toFixed(1); }).join(""); }
      pipes.lines.forEach(function (o) {
        var d = pd(o.l), w = G.pipeWidth(o), g = map.el("g", { class: "gz-pp " + o.c }, L);
        map.el("path", { d: d, class: "ln", "stroke-width": w.toFixed(1), "vector-effect": "non-scaling-stroke" }, g);
        var hit = map.el("path", { d: d, class: "hit gm-own", "stroke-width": 12, "vector-effect": "non-scaling-stroke" }, g);
        var show = function (e) { map.tip.show("<b>" + esc(o.n || "Gázvezeték") + '</b><span class="t2">' + esc(o.o || "az üzemeltető nem ismert") + " · " + esc(PCLS[o.c]) + '</span><span class="t3">' + (o.d ? "átmérő: DN " + o.d + " mm" : "átmérő: nincs adat") + " · " + (o.p ? "nyomás: " + f(o.p, 0) + " bar" : "nyomás: nincs adat") + "</span>", e.clientX, e.clientY); };
        hit.addEventListener("pointerenter", show); hit.addEventListener("pointermove", show); hit.addEventListener("pointerleave", map.tip.hide);
      });
      (pipes.sites || []).forEach(function (s) {
        var xy = map.project(s.y, s.x), g = map.el("g", { class: "gz-site gm-own " + s.k, transform: "translate(" + xy[0].toFixed(1) + "," + xy[1].toFixed(1) + ")", tabindex: "0", role: "img", "aria-label": s.n }, L), inner = map.el("g", {}, g);
        if (s.k === "comp") map.el("path", { d: "M0 -7L7 0L0 7L-7 0Z", class: "sc" }, inner); else map.el("circle", { r: 6, class: "sc" }, inner);
        var tipf = function (e) { var b = e && e.clientX != null ? e : null, rect = g.getBoundingClientRect(); map.tip.show("<b>" + esc(s.n) + '</b><span class="t2">' + (s.k === "comp" ? "kompresszorállomás" : "tároló / gáztárolós létesítmény") + (s.o ? " · " + esc(s.o) : "") + "</span>", b ? b.clientX : rect.left + rect.width / 2, b ? b.clientY : rect.top); };
        g.addEventListener("pointerenter", tipf); g.addEventListener("pointermove", tipf); g.addEventListener("pointerleave", map.tip.hide); g.addEventListener("focus", function () { tipf(null); }); g.addEventListener("blur", map.tip.hide);
        map.addFixed(inner);
      });
      if (flows) drawRoutes(L);
    }

    // ---- szemléltető útvonalak: a határpontok napi áramlása a hazai vezetékhálón, a legrövidebb vezetéki úton a „csomópontig"
    var net = null, routeMemo = {};
    function getNet() { if (!net && pipes) net = G.buildNet(pipes.lines.filter(function (l) { return l.c === "hu"; }), 0.02); return net; }
    function routeBetween(a, b, key) {
      if (routeMemo[key] !== undefined) return routeMemo[key];
      var n = getNet(), r = null, sa = n && G.snapNode(n, a[0], a[1], 45), sb = n && G.snapNode(n, b[0], b[1], 45);
      if (sa && sb) { var sp = G.shortest(n, sa.id, sb.id); if (sp) r = { km: sp.km, pts: [a].concat(sp.path.map(function (i) { return n.nodes[i]; })).concat([b]) }; }
      return (routeMemo[key] = r);
    }
    function pathD(pts) { return pts.map(function (q, i) { var xy = map.project(q[1], q[0]); return (i ? "L" : "M") + xy[0].toFixed(1) + " " + xy[1].toFixed(1); }).join(""); }
    function drawRoutes(L) {
      var fi = G.idxOf(flows.days, iso()); if (fi < 0 || flows.days[fi] !== iso()) return;
      var vmax = 0; flows.points.forEach(function (p) { p.gwh.forEach(function (v) { if (num(v) && v > vmax) vmax = v; }); });
      var R = map.el("g", { class: "gz-routes" }, L), hub = G.HUB, hubXY = map.project(hub[1], hub[0]);
      function route(a, b, v, cls, title, sub) {
        if (!num(v) || v < 0.5) return; var key = a.join(",") + ">" + b.join(","), rt = routeBetween(a, b, key); if (!rt) return;
        var sty = G.routeStyle(v, vmax), d = pathD(rt.pts), g = map.el("g", { class: "gz-rt " + cls }, R);
        map.el("path", { d: d, class: "bg", "stroke-width": (sty.w + 2).toFixed(1), "vector-effect": "non-scaling-stroke" }, g);
        map.el("path", { d: d, class: "mv", "stroke-width": sty.w.toFixed(1), style: "--d:" + sty.dur.toFixed(2) + "s", "vector-effect": "non-scaling-stroke" }, g);
        var hit = map.el("path", { d: d, class: "hit gm-own", "stroke-width": 14, "vector-effect": "non-scaling-stroke" }, g);
        var show = function (e) { map.tip.show("<b>" + esc(title) + '</b><span class="t2"><b>' + f(v, 0) + " GWh/nap</b> · kb. " + f(rt.km, 0) + ' km a hazai hálózaton</span><span class="t3">' + esc(sub) + "</span>", e.clientX, e.clientY); };
        hit.addEventListener("pointerenter", show); hit.addEventListener("pointermove", show); hit.addEventListener("pointerleave", map.tip.hide);
      }
      var sub = "szemléltető útvonal: a legrövidebb FGSZ-vezetéken; a valós szakaszáramlás nem nyilvános";
      flows.points.forEach(function (p) {
        var xy = G.BORDER_XY[p.country], v = p.gwh[fi]; if (!xy) return; var nm = p.label.replace(/ \(DEMO\)$/, "");
        if (p.side === "entry") route(xy, hub, v, "in", nm + " → a belföldi rendszer", "behozatal · " + sub);
        else route(hub, xy, v, "out", "a belföldi rendszer → " + nm, "kivitel · " + sub);
        if (num(v)) {
          var q = map.project(xy[1], xy[0]), g = map.el("g", { class: "gz-bp " + (p.side === "entry" ? "in" : "out"), transform: "translate(" + q[0].toFixed(1) + "," + q[1].toFixed(1) + ")", "pointer-events": "none" }, R), inner = map.el("g", {}, g);
          map.el("circle", { r: 4.2, class: "dot" }, inner);
          var tx = map.el("text", { x: q[0] > hubXY[0] ? 8 : -8, y: 4, "text-anchor": q[0] > hubXY[0] ? "start" : "end", class: "bl" }, inner); tx.textContent = nm + " " + f(v, 0);
          map.addFixed(inner);
        }
      });
      // földalatti tárolók: a magyar tárolók közös nettó kivétele (vagy betáplálása), tárolónként azonos arányban (a tárolónkénti adat itt nincs)
      var hs = A.series.HU, ai = G.idxOf(dates, iso()), net0 = hs && hs.inj && hs.wdr ? G.dayBalance(null, -1, G.valueAt(hs.inj, ai), G.valueAt(hs.wdr, ai)).stNet : null;
      var stors = (pipes.sites || []).filter(function (x) { return x.k === "stor" && x.x > 16 && x.x < 23 && x.y > 45.6 && x.y < 48.7; });
      if (num(net0) && Math.abs(net0) >= 1 && stors.length) stors.forEach(function (s0) {
        var part = Math.abs(net0) / stors.length, nm = s0.n;
        if (net0 > 0) route([s0.x, s0.y], hub, part, "st", nm + " → a belföldi rendszer", "tárolói kivétel, a magyar tárolók összes kivétele egyenlően elosztva · " + sub);
        else route(hub, [s0.x, s0.y], part, "st", "a belföldi rendszer → " + nm, "tárolói betáplálás, a magyar tárolók összes betáplálása egyenlően elosztva · " + sub);
      });
      var hg = map.el("g", { class: "gz-hub", transform: "translate(" + hubXY[0].toFixed(1) + "," + hubXY[1].toFixed(1) + ")", "pointer-events": "none" }, R), hi = map.el("g", {}, hg);
      map.el("circle", { r: 7, class: "hc" }, hi); var ht = map.el("text", { x: 0, y: -12, "text-anchor": "middle", class: "bl" }, hi); ht.textContent = "belföldi felhasználás"; map.addFixed(hi);
    }

    // ---- jelmagyarázat
    function legend() {
      var th = theme(), stops = [0, 25, 50, 75, 100].map(function (v) { return G.css(G.fillColor(v, th)) + " " + v + "%"; }).join(",");
      if (st.tab === "pipes") { $("#gzLegend").innerHTML = '<b>Gázvezetékek (OpenStreetMap)</b><span class="gz-lg2"><i class="hu"></i>FGSZ<i class="tso"></i>szomszédos átvitel<i class="dist"></i>egyéb</span><span class="gz-lg2"><s class="c"></s>kompresszorállomás<s class="t"></s>tároló</span>' + (flows ? '<span class="gz-lg2"><i class="rin"></i>behozatal<i class="rout"></i>kivitel<i class="rst"></i>tároló</span>' : ''); return; }
      if (st.tab === "storage" || st.tab === "lng") $("#gzLegend").innerHTML = "<b>" + (st.tab === "storage" ? "Tároló töltöttsége (%)" : "Terminál készlete (% a névlegesből)") + '</b><span class="bar" style="background:linear-gradient(to right,' + stops + ')"></span><span class="ticks"><i>0</i><i>25</i><i>50</i><i>75</i><i>100</i></span>';
      else $("#gzLegend").innerHTML = '<b>Gázáramlás a határon</b><span class="gz-lg"><i class="in"></i>behozatal<i class="out"></i>kivitel</span>';
    }

    // ---- idősor-diagram (a kiválasztott ország töltöttsége) és kurzor
    var CW = 640, CH = 118, PL = 6, PR = 6, PT = 10, PB = 20, NS = "http://www.w3.org/2000/svg", chartHost = $("#gzChart"), ccur = null;
    function xOf(i, n) { return PL + (CW - PL - PR) * i / Math.max(1, n - 1); }
    function chart() {
      var dd = days(), n = dd.length, vals, lbl, lo = 0, hi = 100, unit = "%";
      if (st.tab === "storage") { var s = A.series[st.sel]; vals = s ? s.full : []; lbl = (names[st.sel] || st.sel) + " – tároló töltöttsége"; }
      else if (st.tab === "flows" || st.tab === "pipes") { vals = flows.points.reduce(function (acc, p) { return p.gwh.map(function (v, i) { return (acc[i] || 0) + (num(v) ? v : 0); }); }, []); lbl = "összes határponti áramlás (kiegyenlítetlen összeg)"; hi = Math.max.apply(null, vals) * 1.05 || 1; unit = "GWh/nap"; }
      else { vals = dd.map(function (_, i) { return lng.fac.reduce(function (a, fc) { return a + (fc.inv && num(fc.inv[i]) ? fc.inv[i] : 0); }, 0) / 1000; }); lbl = "az LNG-terminálok összes készlete"; hi = Math.max.apply(null, vals) * 1.05 || 1; unit = "TWh"; }
      function yOf(v) { return PT + (CH - PT - PB) * (1 - (v - lo) / (hi - lo)); }
      var d0 = "", pen = false; vals.forEach(function (v, i) { if (!num(v)) { pen = false; return; } d0 += (pen ? "L" : "M") + xOf(i, n).toFixed(1) + " " + yOf(v).toFixed(1); pen = true; });
      var s2 = '<svg viewBox="0 0 ' + CW + " " + CH + '" class="wxc" role="img" aria-label="' + esc(lbl) + '">';
      for (var i = 1; i < n; i++) if (dd[i].slice(0, 4) !== dd[i - 1].slice(0, 4)) s2 += '<line class="day" x1="' + xOf(i, n).toFixed(1) + '" x2="' + xOf(i, n).toFixed(1) + '" y1="' + PT + '" y2="' + (CH - PB) + '"/><text class="dl" x="' + (xOf(i, n) + 4).toFixed(1) + '" y="' + (CH - 6) + '">' + dd[i].slice(0, 4) + "</text>";
      s2 += '<text class="dl" x="' + (PL + 2) + '" y="' + (CH - 6) + '">' + dd[0].slice(0, 4) + "</text>";
      s2 += '<path class="area" d="' + d0 + "L" + xOf(n - 1, n).toFixed(1) + " " + yOf(lo).toFixed(1) + "L" + xOf(0, n).toFixed(1) + " " + yOf(lo).toFixed(1) + 'Z"/><path class="pt" d="' + d0 + '"/>';
      s2 += '<text class="yl" x="' + (CW - PR) + '" y="' + (PT + 8) + '" text-anchor="end">' + f(hi, hi < 10 ? 1 : 0) + " " + unit + '</text><text class="yl" x="' + (CW - PR) + '" y="' + (CH - PB - 2) + '" text-anchor="end">0</text>';
      s2 += '<g class="cur"><line x1="0" x2="0" y1="' + PT + '" y2="' + (CH - PB) + '"/><circle class="c2" r="3.4"/></g></svg><div class="wxc-leg"><i class="k pt"></i> ' + esc(lbl) + "</div>";
      chartHost.innerHTML = s2; chartHost._y = yOf; chartHost._v = vals; chartHost._n = n; ccur = chartHost.querySelector(".cur"); cursor();
    }
    function cursor() {
      if (!ccur) return; var n = chartHost._n, i = st.i, x = xOf(i, n), v = chartHost._v[i]; ccur.querySelector("line").setAttribute("x1", x.toFixed(1)); ccur.querySelector("line").setAttribute("x2", x.toFixed(1));
      var c = ccur.querySelector(".c2"); c.style.display = num(v) ? "" : "none"; if (num(v)) { c.setAttribute("cx", x.toFixed(1)); c.setAttribute("cy", chartHost._y(v).toFixed(1)); }
    }
    var dragging = false;
    function scrub(e) { var r = chartHost.getBoundingClientRect(), u = (e.clientX - r.left) / r.width * CW, n = chartHost._n; setIdx(Math.round((u - PL) / (CW - PL - PR) * (n - 1))); }
    chartHost.addEventListener("pointerdown", function (e) { dragging = true; chartHost.setPointerCapture && chartHost.setPointerCapture(e.pointerId); stopPlay(); scrub(e); });
    chartHost.addEventListener("pointermove", function (e) { if (dragging) scrub(e); });
    chartHost.addEventListener("pointerup", function () { dragging = false; }); chartHost.addEventListener("pointercancel", function () { dragging = false; });
    function setIdx(i) { var dd = days(); st.i = Math.max(0, Math.min(dd.length - 1, i)); st.iso = dd[st.i]; $("#gzRange").value = st.i; update(); }
    $("#gzRange").addEventListener("input", function () { stopPlay(); setIdx(+this.value); });

    // ---- lejátszás
    var raf = 0, lastT = 0, acc = 0;
    function stopPlay() { st.playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; var b = $("#gzPlay"); b.textContent = "▶"; b.setAttribute("aria-label", "Lejátszás"); }
    function tick(ts) {
      if (!st.playing) return; var dt = Math.min(0.1, (ts - (lastT || ts)) / 1000); lastT = ts; acc += dt * (st.tab === "storage" ? 45 : 6); var step = Math.floor(acc); acc -= step;
      if (step) { var n = st.i + step; if (n >= days().length - 1) n = 0; setIdx(n); }
      raf = requestAnimationFrame(tick);
    }
    $("#gzPlay").addEventListener("click", function () { if (st.playing) { stopPlay(); return; } st.playing = true; lastT = 0; acc = 0; this.textContent = "❚❚"; this.setAttribute("aria-label", "Szünet"); raf = requestAnimationFrame(tick); });

    // ---- oldalpanelek
    function selPanel() {
      var ai = G.idxOf(dates, iso()), el = $("#gzSel");
      if (st.tab === "flows") {
        var fi = G.idxOf(flows.days, iso()), tot = { entry: 0, exit: 0 };
        var rows = flows.points.map(function (p) { var v = fi >= 0 ? p.gwh[fi] : null; if (num(v)) tot[p.side] += v; return { p: p, v: v }; }).sort(function (a, b) { return (b.v || 0) - (a.v || 0); });
        el.innerHTML = "<h3>Határpontok, " + esc(G.dateLabel(iso())) + '</h3><ul class="gz-pts">' + rows.map(function (r) { return '<li class="' + r.p.side + '"><span>' + esc(r.p.label.replace(/ \(DEMO\)$/, "")) + " <small>" + (r.p.side === "entry" ? "behozatal" : "kivitel") + ", " + esc(names[r.p.country] || r.p.country) + "</small></span><b>" + (num(r.v) ? f(r.v, 0) : "–") + ' <small>GWh/nap</small></b></li>'; }).join("") + '</ul><p class="hint">Összesen behozatal: ' + f(tot.entry, 0) + " GWh/nap, kivitel: " + f(tot.exit, 0) + " GWh/nap. A két összeg különbsége a hazai fogyasztás, a termelés és a tárolók változása.</p>";
        return;
      }
      if (st.tab === "pipes") {
        var kmBy = pipes.km || {}, comps = (pipes.sites || []).filter(function (x) { return x.k === "comp" && x.o === "FGSZ"; }), stors = (pipes.sites || []).filter(function (x) { return x.k === "stor"; });
        var bal = "";
        if (flows) {
          var fi2 = G.idxOf(flows.days, iso()), hs2 = A.series.HU, ai2 = G.idxOf(dates, iso());
          var B = G.dayBalance(flows, fi2, hs2 && hs2.inj ? G.valueAt(hs2.inj, ai2) : null, hs2 && hs2.wdr ? G.valueAt(hs2.wdr, ai2) : null);
          bal = '<h4>' + esc(G.dateLabel(iso())) + ': mennyi gáz mozog?</h4><ul class="gz-pts"><li class="entry"><span>Behozatal a határokon</span><b>' + f(B.entry, 0) + ' <small>GWh/nap</small></b></li><li class="exit"><span>Kivitel a határokon</span><b>' + f(B.exit, 0) + ' <small>GWh/nap</small></b></li><li><span>Tárolók nettó kivétele <small>kivétel − betáplálás</small></span><b>' + f(B.stNet, 0) + ' <small>GWh/nap</small></b></li><li><span>Közelítő belföldi felhasználás <small>hazai kitermelés nélkül</small></span><b>' + f(B.use, 0) + ' <small>GWh/nap</small></b></li></ul><p class="hint">A mozgó pöttyök az FGSZ-hálózat legrövidebb útján szemléltetik az áramlást; a valós szakaszáramlást és a nyomást az üzemeltető nem teszi közzé.</p>';
        }
        el.innerHTML = "<h3>A magyar gázrendszer működés közben</h3>" + bal + "<h4>A hálózat</h4><p class=\"sub\">OpenStreetMap-adat, " + esc(String(pipes.fetched || "")) + '</p><ul class="gz-pts"><li><span>FGSZ-vezetékek az adatban <small>alsó becslés: az adat hiányos lehet</small></span><b>~' + f(Math.round((kmBy.hu || 0) / 100) * 100, 0) + ' <small>km</small></b></li><li><span>FGSZ-kompresszorállomás <small>a térképen jelölve</small></span><b>' + comps.length + '</b></li><li><span>Gáztároló-létesítmény <small>a rajzolt területen</small></span><b>' + stors.length + "</b></li></ul>" +
          '<h4>Mire jó a kompresszorállomás?</h4><p class="gz-sm">A gáz a vezetékben a súrlódás miatt fokozatosan veszít a nyomásából. A kompresszorállomások újra megemelik, hogy a gáz a következő több száz kilométeren is haladjon, és a nagy fogyasztók (gázerőművek, ipar) elég nyomást kapjanak.</p><p class="hint">Az útvonal és az adatok nem hivatalosak, térképi tájékoztatásra szolgálnak. © OpenStreetMap-közreműködők, ODbL.</p>';
        return;
      }
      if (st.tab === "lng") {
        var li = G.idxOf(lng.fac_dates, iso()), t = 0; lng.fac.forEach(function (fc) { if (fc.inv && li >= 0 && num(fc.inv[li])) t += fc.inv[li]; });
        var top = lng.fac.slice().sort(function (a, b) { return ((b.latest && b.latest.dtmi) || 0) - ((a.latest && a.latest.dtmi) || 0); }).slice(0, 8);
        el.innerHTML = "<h3>LNG-terminálok, " + esc(G.dateLabel(iso())) + '</h3><p class="sub">Az ábrázolt ' + lng.fac.length + " terminál összes készlete: <b>" + f(t / 1000, 1) + " TWh</b></p><ul class=\"gz-pts\">" + top.map(function (fc) { var inv = li >= 0 && fc.inv ? fc.inv[li] : null, cap = fc.latest && fc.latest.dtmi; return "<li><span>" + esc(fc.name.replace(/ \(DEMO\)$/, "")) + " <small>" + esc(names[fc.country] || fc.country) + "</small></span><b>" + (num(inv) && num(cap) ? f(inv / cap * 100, 0) + " %" : "–") + "</b></li>"; }).join("") + "</ul>";
        return;
      }
      var s = A.series[st.sel], v = s ? G.valueAt(s.full, ai) : null, nm = names[st.sel] || st.sel;
      var same = s ? G.sameDay(dates, s.full, iso(), 4) : [];
      var hu = st.sel === "HU" && s && s.inj ? '<div class="gz-ie"><div><dt>Betáplálás</dt><dd>' + f(G.valueAt(s.inj, ai), 0) + ' <small>GWh/nap</small></dd></div><div><dt>Kivétel</dt><dd>' + f(G.valueAt(s.wdr, ai), 0) + " <small>GWh/nap</small></dd></div></div>" : "";
      el.innerHTML = "<h3>" + esc(nm) + '</h3><p class="sub">' + esc(G.dateLabel(dates[ai])) + '</p><p class="gz-big"><b>' + f(v, 1) + '</b> <small>%</small></p><div class="gz-bar"><i style="width:' + (num(v) ? Math.min(100, v) : 0).toFixed(1) + '%"></i></div>' +
        '<p class="gz-sm">' + f(s ? G.valueAt(s.gis, ai) : null, 1) + " TWh gáz a tárolókban, a munkagáz-kapacitás " + f(s ? G.valueAt(s.wgv, ai) : null, 1) + " TWh.</p>" + hu +
        '<h4>Ugyanezen a napon korábban</h4><ul class="gz-years">' + same.map(function (y) { return "<li><span>" + y.year + '</span><i style="width:' + (num(y.v) ? y.v : 0).toFixed(1) + '%"></i><b>' + (num(y.v) ? f(y.v, 0) + " %" : "nincs adat") + "</b></li>"; }).join("") + "</ul>";
    }
    function rankPanel() {
      var el = $("#gzRank"); if (st.tab !== "storage") { el.hidden = true; return; } el.hidden = false;
      var ai = G.idxOf(dates, iso()), rows = G.rank(A, ai);
      el.innerHTML = "<h3>Országok sorrendje</h3><ul class=\"gz-rk\">" + rows.map(function (r) { return '<li><button type="button" data-c="' + r.c + '"' + (r.c === st.sel ? ' aria-current="true"' : "") + "><span>" + esc(names[r.c] || r.c) + '</span><i style="width:' + (num(r.v) ? r.v : 0).toFixed(1) + '%"></i><b>' + (num(r.v) ? f(r.v, 0) + " %" : "–") + "</b></button></li>"; }).join("") + "</ul>";
    }
    $("#gzRank").addEventListener("click", function (e) { var b = e.target.closest("button[data-c]"); if (b) { st.sel = b.getAttribute("data-c"); update(); } });
    $("#gzRank").addEventListener("pointerover", function (e) { var b = e.target.closest("button[data-c]"); map.layers.europe.querySelectorAll("path.gz-hl").forEach(function (p) { p.classList.remove("gz-hl"); }); if (b) { var p = map.layers.europe.querySelector('path[data-c="' + b.getAttribute("data-c") + '"]'); if (p) p.classList.add("gz-hl"); } });
    $("#gzRank").addEventListener("pointerleave", function () { map.layers.europe.querySelectorAll("path.gz-hl").forEach(function (p) { p.classList.remove("gz-hl"); }); });

    function update() {
      if (st.tab === "pipes") { if (flows) { $("#gzWhen").textContent = G.dateLabel(iso()); $("#gzKind").textContent = demo ? "demo" : (st.i === days().length - 1 ? "a legutóbbi közölt nap" : "múltbeli nap"); chart(); } drawPipes(); selPanel(); rankPanel(); return; }
      $("#gzWhen").textContent = G.dateLabel(iso()); $("#gzKind").textContent = demo ? "demo" : (st.i === days().length - 1 ? "a legutóbbi közölt nap" : "múltbeli nap");
      if (st.tab === "storage") paintCountries(); else if (st.tab === "flows") drawFlows(); else drawLng();
      chart(); selPanel(); rankPanel();
    }
    function setTab(t) {
      stopPlay(); var cur = iso(); st.tab = t; host.querySelectorAll(".wx-seg button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-t") === t)); });
      $("#gzHelp").textContent = HELP[t]; host.classList.toggle("gz-tab-flows", t === "flows" || t === "pipes"); host.classList.toggle("gz-tab-pipes", t === "pipes" && !flows); setSrc(); clearLayers(); legend();
      var dd = days(), i = G.idxOf(dd, cur); if (i < 0) i = 0; st.i = i; st.iso = dd[st.i]; $("#gzRange").max = dd.length - 1; $("#gzRange").value = st.i;
      euReady.then(function () { if (t === "flows" || t === "pipes") map.reset(); else map.europe(); paintCountries(); });
      update();
    }
    host.querySelector(".wx-seg").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) setTab(b.getAttribute("data-t")); });
    document.addEventListener("gf-theme", function () { legend(); update(); });
    var srcBase = "Forrás: GIE AGSI+ (tárolók) és ALSI (LNG), ENTSOG Transparency Platform (határpontok fizikai áramlása); a nyilak helye hozzávetőleges, a határon való áthaladást jelzik. " + (d.generated_utc ? "Letöltve: " + esc(d.generated_utc) + "." : "");
    var srcPipes = "Forrás: OpenStreetMap-közreműködők (ODbL 1.0), az üzemeltető, az átmérő és a nyomás a térképezők megadása szerint; hiányos és nem hivatalos lehet. Letöltve: " + esc(String(pipes && pipes.fetched || "")) + ".";
    function setSrc() { $("#gzSrc").innerHTML = st.tab === "pipes" ? srcPipes : srcBase; }
    setTab("storage");
    euReady.then(function () { paintCountries(); });
  }

  root.GFGas3 = G;
  if (typeof module !== "undefined" && module.exports) module.exports = G;
})(typeof window !== "undefined" ? window : globalThis);
