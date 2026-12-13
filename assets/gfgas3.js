/* GridFlow Analytics – Földgáz fejezet (GFGas3): európai gáztárolók töltöttsége országonként időcsúszkával, a magyar határpontok áramlása nyilakkal,
   LNG-terminálok. A színezés, az időpont-keresés és az évek összevetése tiszta függvény (tests/test_gfgas3.js); semmit nem találunk ki:
   ahol nincs adat, „nincs adat" áll. Adat: gas.json (GIE AGSI+ és ALSI, ENTSOG), a gyűjtő a gas.py. */
(function (root) {
  "use strict";
  var G = {};
  function num(v) { return v != null && isFinite(v); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function tr(hu, en) { return root.GFI18n?.language === "en" ? en : hu; }
  var numbers = {};
  function f(v, digits) {
    if (!num(v)) return "–";
    digits = digits || 0;
    var locale = tr("hu-HU", "en-GB"), key = locale + digits;
    numbers[key] ||= new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return numbers[key].format(v);
  }
  var englishDate = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
  var englishRegions = new Intl.DisplayNames("en-GB", { type: "region", fallback: "none" });
  var MONTHS = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];
  G.dateLabel = function (iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "–";
    var p = iso.split("-");
    return p[0] + ". " + MONTHS[+p[1] - 1] + " " + (+p[2]) + ".";
  };
  function dateLabel(iso) {
    if (tr(true, false) || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return G.dateLabel(iso);
    return englishDate.format(new Date(iso + "T00:00:00Z"));
  }

  // ------------------------------------------------------------------ tiszta függvények
  // Közös szökőéves tengely, hogy március 1. minden gázévben ugyanoda kerüljön.
  G.gasYearDay = function (iso) {
    var month = +iso.slice(5, 7), day = +iso.slice(8, 10);
    return (Date.UTC(month >= 10 ? 2023 : 2024, month - 1, day) - Date.UTC(2023, 9, 1)) / 864e5;
  };
  G.gasYearDate = function (year, monthDay) {
    var date = (Number(monthDay.slice(0, 2)) >= 10 ? year : year + 1) + "-" + monthDay;
    return new Date(date + "T00:00:00Z").toISOString().slice(0, 10) === date ? date : null;
  };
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
  G.reportedTotal = function (values) {
    var total = 0, count = 0;
    values.forEach(function (v) { if (num(v)) { total += v; count++; } });
    return { value: count ? total : null, count: count };
  };
  // GWh/nap: hiányos határponti adatokból a belföldi felhasználás nem becsülhető.
  G.dayBalance = function (flows, fi, inj, wdr) {
    var points = flows?.points || [], parts = { entry: [], exit: [] };
    points.forEach(function (p) { parts[p.side].push(p.gwh[fi]); });
    var entry = G.reportedTotal(parts.entry), exit = G.reportedTotal(parts.exit);
    var n = entry.count + exit.count, net = num(inj) && num(wdr) ? wdr - inj : null;
    var use = n && n === points.length && net != null ? (entry.value || 0) - (exit.value || 0) + net : null;
    return { entry: entry.value, exit: exit.value, stNet: net, use: use, n: n };
  };
  // Egy útvonal vonalvastagsága és a mozgás ciklusideje az áramlás nagyságához (négyzetgyökös skála).
  G.routeStyle = function (v, vmax) { var r = num(v) && vmax > 0 ? Math.sqrt(Math.max(0, v) / vmax) : 0; return { w: 1.8 + 5.2 * r, dur: 2.6 - 1.6 * r }; };

  // A vezeték vonalvastagsága (képpont) az átmérőből és az üzemeltetői osztályból: a magyar átviteli vezeték vastagabb; az átmérő nélküli vonal vékony.
  G.pipeWidth = function (o) {
    var d = o && num(o.d) ? o.d : 0, base = d >= 600 ? 3.6 : d >= 400 ? 2.8 : d >= 200 ? 2 : 1.4;
    return o && o.c === "dist" ? Math.min(base, 1.3) : o && o.c === "tso" ? Math.min(base, 2.4) : base;
  };

  // ------------------------------------------------------------------ nézet
  var TABS = [
    ["storage", "Tárolók töltöttsége", "Storage fullness"],
    ["flows", "Magyar határpontok", "Hungarian border points"],
    ["lng", "LNG-terminálok", "LNG terminals"],
    ["pipes", "Hazai gázrendszer", "Hungarian gas network"]
  ];
  var HELP = {
    storage: ["A töltöttség az eltárolt munkagáz aránya a munkagáz-kapacitáshoz képest. Az időcsúszkával és a lejátszással követhető az évszakos változás.", "Fullness is the gas in storage as a share of working gas capacity. Use the timeline to follow seasonal changes."],
    flows: ["A nyíl iránya a behozatalt vagy a kivitelt jelzi, a vastagsága a közölt napi mennyiséget (GWh/nap).", "The arrows indicate imports or exports. Their width represents the reported daily volume (GWh/day)."],
    pipes: ["A mozgó jelölők a közölt határponti mennyiségeket az FGSZ-hálózat legrövidebb útvonalain szemléltetik. A vezeték adatlapján az OpenStreetMapben szereplő üzemeltető, átmérő és nyomás látható.", "Moving markers illustrate reported border volumes along shortest paths in the FGSZ network. Pipeline tooltips show the operator, diameter and pressure recorded in OpenStreetMap."],
    lng: ["A jel mérete az LNG-terminál névleges tárolókapacitását mutatja. A szín az aktuális töltöttséget jelzi.", "Symbol size represents nominal LNG storage capacity. Colour indicates the current fullness."]
  };
  function flowUnit() { return tr("GWh/nap", "GWh/day"); }
  function flowDirection(side) { return side === "entry" ? tr("behozatal", "import") : tr("kivitel", "export"); }
  function missing() { return tr("nincs adat", "no data"); }

  G.mount = function (host) {
    var unavailable = false;
    function message() {
      if (!host.isConnected) { document.removeEventListener("gf-language", message); return; }
      host.innerHTML = unavailable ? '<div class="panel wx-empty"><h3>' +
        tr("A gázadat nem érhető el", "Gas data is unavailable") + '</h3><p>' +
        tr('A <a href="?demo=1#gaz">demó nézet</a> szintetikus adatokkal működik.',
          'The <a href="?demo=1#gaz">demo view</a> uses synthetic data.') + '</p></div>' :
        '<p class="hint">' + tr("A gázadatok betöltése…", "Loading gas data…") + '</p>';
    }
    message();
    document.addEventListener("gf-language", message);
    var demo = /[?&]demo\b/.test(location.search);
    GF.getJson(demo ? "demo-gas.json" : "gas.json").catch(function () { return null; }).then(function (d) {
      if (!d?.agsi?.dates?.length || !d.agsi.series) { unavailable = true; message(); return; }
      document.removeEventListener("gf-language", message);
      if (host.isConnected) build(host, d, demo);
    });
  };

  function build(host, d, demo) {
    var M = root.GFMap, D = root.GFMapData, N = root.GFNow, A = d.agsi, dates = A.dates, names = Object.assign({}, d.lng && d.lng.names, A.names);
    host.setAttribute("data-i18n-ignore", "");
    function country(code, fallback) {
      return (tr(false, true) && /^[A-Z]{2}$/.test(code) ? englishRegions.of(code) : null) || fallback || names[code] || code;
    }
    var st = { tab: "storage", i: dates.length - 1, sel: "HU", playing: false }, huRings = M.parsePath(D.hu);
    var flows = d.flows?.days?.length && d.flows?.points?.length ? d.flows : null;
    var lng = d.lng?.fac_dates?.length && d.lng?.fac?.length ? d.lng : null;
    var theme = function () { return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark"; };
    var pipes = root.GFGasPipes && root.GFGasPipes.lines && root.GFGasPipes.lines.length ? root.GFGasPipes : null;
    var tabs = TABS.filter(function (t) { return t[0] === "storage" || (t[0] === "flows" && flows) || (t[0] === "lng" && lng) || (t[0] === "pipes" && pipes); });
    host.innerHTML =
      '<div class="wx gz">' +
      '<div class="panel wx-main"><div class="wx-bar"><div class="wx-seg" role="group" aria-label="Térképréteg">' + tabs.map(function (t, i) { return '<button type="button" data-t="' + t[0] + '" aria-pressed="' + (i === 0) + '">' + tr(t[1], t[2]) + '</button>'; }).join("") + '</div></div>' +
      '<div class="wx-mapbox"><div id="gzMap"></div><div class="wx-legend" id="gzLegend"></div>' + (demo ? '<span class="wx-demo">demo adat</span>' : "") + '</div>' +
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
      var s = A.series[c], ai = G.idxOf(dates, iso()), v = s ? G.valueAt(s.full, ai) : null, nmH = country(c, nm);
      if (st.tab !== "storage") return "<b>" + esc(nmH) + "</b>";
      return "<b>" + esc(nmH) + "</b>" + (num(v) ? '<span class="t2">' + tr("tároló töltöttség: ", "storage fullness: ") + '<b>' + f(v, 1) + " %</b></span>" + (s.gis ? '<span class="t3">' + f(G.valueAt(s.gis, ai), 1) + tr(" TWh a(z) ", " TWh of ") + f(G.valueAt(s.wgv, ai), 1) + tr(" TWh-ból · ", " TWh · ") + esc(dateLabel(dates[ai])) + "</span>" : "") : '<span class="t3">' + tr("Nincs tárolóadat ehhez az országhoz", "No storage data for this country") + '</span>');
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
        var lab = map.el("text", { x: (-ux * 10).toFixed(1), y: (-uy * 10 + 4).toFixed(1), "text-anchor": -ux > 0.3 ? "start" : -ux < -0.3 ? "end" : "middle", class: "fl" }, inner); lab.textContent = num(v) ? f(v, 0) + " " + flowUnit() : missing();
        var hit = map.el("circle", { cx: ((sx + hx) / 2).toFixed(1), cy: ((sy + hy) / 2).toFixed(1), r: Math.max(14, sz.len / 2), fill: "transparent", class: "gm-own" }, inner);
        hit.addEventListener("pointerenter", function (e) { map.tip.show("<b>" + esc(p.label.replace(/ \(DEMO\)$/, "")) + '</b><span class="t2">' + (flowDirection(p.side)) + " – " + esc(country(p.country)) + '</span><span class="t3">' + (num(v) ? f(v, 1) + " " + flowUnit() : missing()) + " · " + esc(dateLabel(iso())) + "</span>", e.clientX, e.clientY); });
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
        var tipf = function (e) { var b = e && e.clientX != null ? e : null, rect = g.getBoundingClientRect(); map.tip.show("<b>" + esc(fc.name.replace(/ \(DEMO\)$/, "")) + '</b><span class="t2">' + esc(country(fc.country)) + (fc.type === "FSRU" ? tr(", úszó terminál", ", floating terminal") : "") + '</span><span class="t3">' + tr("készlet: ", "inventory: ") + (num(fill) ? f(fill, 0) + " %" : "nincs adat") + (num(inv) ? " (" + f(inv / 1000, 2) + " TWh)" : "") + (li >= 0 && fc.send && num(fc.send[li]) ? tr(" · kiadás ", " · send-out ") + f(fc.send[li], 0) + " " + flowUnit() : "") + "</span>", b ? b.clientX : rect.left + rect.width / 2, b ? b.clientY : rect.top); };
        g.addEventListener("pointerenter", tipf); g.addEventListener("pointermove", tipf); g.addEventListener("pointerleave", map.tip.hide); g.addEventListener("focus", function () { tipf(null); }); g.addEventListener("blur", map.tip.hide);
        map.addFixed(inner);
      });
    }

    // ---- hazai vezetékrendszer (OpenStreetMap): a vonalak üzemeltető szerint, a vastagság az átmérő szerint
    var PCLS = { hu: tr("FGSZ (magyar átviteli rendszerüzemeltető)", "FGSZ (Hungarian transmission system operator)"), tso: tr("szomszédos országok átviteli vezetékei", "transmission pipelines in neighbouring countries"), dist: tr("elosztó, ipari vagy ismeretlen üzemeltető", "distribution, industrial or unknown operator") };
    function drawPipes() {
      if (!pipes) return; clearLayers(); var L = pipeG = map.el("g", { class: "gz-pipes" }, map.layers.flows);
      function pd(l) { return l.map(function (q, i) { var xy = map.project(q[1], q[0]); return (i ? "L" : "M") + xy[0].toFixed(1) + " " + xy[1].toFixed(1); }).join(""); }
      pipes.lines.forEach(function (o) {
        var d = pd(o.l), w = G.pipeWidth(o), g = map.el("g", { class: "gz-pp " + o.c }, L);
        map.el("path", { d: d, class: "ln", "stroke-width": w.toFixed(1), "vector-effect": "non-scaling-stroke" }, g);
        var hit = map.el("path", { d: d, class: "hit gm-own", "stroke-width": 12, "vector-effect": "non-scaling-stroke" }, g);
        var show = function (e) { map.tip.show("<b>" + esc(o.n || tr("Gázvezeték", "Gas pipeline")) + '</b><span class="t2">' + esc(o.o || tr("az üzemeltető nem ismert", "unknown operator")) + " · " + esc(PCLS[o.c]) + '</span><span class="t3">' + (o.d ? tr("átmérő: DN ", "diameter: DN ") + o.d + " mm" : tr("átmérő: nincs adat", "diameter: no data")) + " · " + (o.p ? tr("nyomás: ", "pressure: ") + f(o.p, 0) + " bar" : tr("nyomás: nincs adat", "pressure: no data")) + "</span>", e.clientX, e.clientY); };
        hit.addEventListener("pointerenter", show); hit.addEventListener("pointermove", show); hit.addEventListener("pointerleave", map.tip.hide);
      });
      (pipes.sites || []).forEach(function (s) {
        var xy = map.project(s.y, s.x), g = map.el("g", { class: "gz-site gm-own " + s.k, transform: "translate(" + xy[0].toFixed(1) + "," + xy[1].toFixed(1) + ")", tabindex: "0", role: "img", "aria-label": s.n }, L), inner = map.el("g", {}, g);
        if (s.k === "comp") map.el("path", { d: "M0 -7L7 0L0 7L-7 0Z", class: "sc" }, inner); else map.el("circle", { r: 6, class: "sc" }, inner);
        var tipf = function (e) { var b = e && e.clientX != null ? e : null, rect = g.getBoundingClientRect(); map.tip.show("<b>" + esc(s.n) + '</b><span class="t2">' + (s.k === "comp" ? tr("kompresszorállomás", "compressor station") : tr("tároló / gáztárolós létesítmény", "gas storage facility")) + (s.o ? " · " + esc(s.o) : "") + "</span>", b ? b.clientX : rect.left + rect.width / 2, b ? b.clientY : rect.top); };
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
        var show = function (e) { map.tip.show("<b>" + esc(title) + '</b><span class="t2"><b>' + f(v, 0) + " " + flowUnit() + "</b>" + tr(" · kb. ", " · approx. ") + f(rt.km, 0) + tr(" km a hazai hálózaton", " km on the domestic network") + '</span><span class="t3">'  + esc(sub) + "</span>", e.clientX, e.clientY); };
        hit.addEventListener("pointerenter", show); hit.addEventListener("pointermove", show); hit.addEventListener("pointerleave", map.tip.hide);
      }
      var sub = tr("szemléltető útvonal: a legrövidebb FGSZ-vezetéken; a valós szakaszáramlás nem nyilvános", "Illustrative shortest path through the FGSZ network. Actual pipeline flows are unavailable.");
      flows.points.forEach(function (p) {
        var xy = G.BORDER_XY[p.country], v = p.gwh[fi]; if (!xy) return; var nm = p.label.replace(/ \(DEMO\)$/, "");
        if (p.side === "entry") route(xy, hub, v, "in", nm + tr(" → a belföldi rendszer", " → domestic network"), tr("behozatal · ", "import · ") + sub);
        else route(hub, xy, v, "out", tr("a belföldi rendszer → ", "domestic network → ") + nm, tr("kivitel · ", "export · ") + sub);
        if (num(v)) {
          var q = map.project(xy[1], xy[0]), g = map.el("g", { class: "gz-bp " + (p.side === "entry" ? "in" : "out"), transform: "translate(" + q[0].toFixed(1) + "," + q[1].toFixed(1) + ")", "pointer-events": "none" }, R), inner = map.el("g", {}, g);
          map.el("circle", { r: 4.2, class: "dot" }, inner);
          var tx = map.el("text", { x: q[0] > hubXY[0] ? 8 : -8, y: 4, "text-anchor": q[0] > hubXY[0] ? "start" : "end", class: "bl" }, inner); tx.textContent = nm + " " + f(v, 0);
          map.addFixed(inner);
        }
      });
      // földalatti tárolók: a magyar tárolók közös nettó kivétele (vagy betáplálása), tárolónként azonos arányban (a tárolónkénti adat itt nincs)
      var hs = A.series.HU, ai = G.idxOf(dates, iso()), net0 = dates[ai] === iso() && hs?.inj && hs?.wdr ? G.dayBalance(null, -1, G.valueAt(hs.inj, ai, 0), G.valueAt(hs.wdr, ai, 0)).stNet : null;
      var stors = (pipes.sites || []).filter(function (x) { return x.k === "stor" && x.x > 16 && x.x < 23 && x.y > 45.6 && x.y < 48.7; });
      if (num(net0) && Math.abs(net0) >= 1 && stors.length) stors.forEach(function (s0) {
        var part = Math.abs(net0) / stors.length, nm = s0.n;
        if (net0 > 0) route([s0.x, s0.y], hub, part, "st", nm + tr(" → a belföldi rendszer", " → domestic network"), tr("tárolói kivétel, a magyar tárolók összes kivétele egyenlően elosztva · ", "withdrawal, Hungarian total split equally between mapped storage sites · ") + sub);
        else route(hub, [s0.x, s0.y], part, "st", tr("a belföldi rendszer → ", "domestic network → ") + nm, tr("tárolói betáplálás, a magyar tárolók összes betáplálása egyenlően elosztva · ", "injection, Hungarian total split equally between mapped storage sites · ") + sub);
      });
      var hg = map.el("g", { class: "gz-hub", transform: "translate(" + hubXY[0].toFixed(1) + "," + hubXY[1].toFixed(1) + ")", "pointer-events": "none" }, R), hi = map.el("g", {}, hg);
      map.el("circle", { r: 7, class: "hc" }, hi); var ht = map.el("text", { x: 0, y: -12, "text-anchor": "middle", class: "bl" }, hi); ht.textContent = tr("belföldi felhasználás", "domestic use"); map.addFixed(hi);
    }

    // ---- jelmagyarázat
    function legend() {
      var th = theme(), stops = [0, 25, 50, 75, 100].map(function (v) { return G.css(G.fillColor(v, th)) + " " + v + "%"; }).join(",");
      var key = $("#gzLegend");
      key.classList.toggle("gz-pipe-legend", st.tab === "pipes");
      if (st.tab === "pipes") {
        function item(tag, cls, label) {
          return '<span><' + tag + ' class="' + cls + '" aria-hidden="true"></' + tag + '>' + label + '</span>';
        }
        key.innerHTML = "<b>" + tr("Gázvezetékek (OpenStreetMap)", "Gas pipelines (OpenStreetMap)") +
          '</b><div class="gz-lg2">' + item("i", "hu", "FGSZ") +
          item("i", "tso", tr("Szomszédos átvitel", "Neighbouring transmission")) + item("i", "dist", tr("Egyéb", "Other")) +
          '</div><div class="gz-lg2">' + item("s", "c", tr("Kompresszorállomás", "Compressor station")) +
          item("s", "t", tr("Tároló", "Storage")) + '</div>' +
          (flows ? '<div class="gz-lg2">' + item("i", "rin", tr("Behozatal", "Imports")) +
            item("i", "rout", tr("Kivitel", "Exports")) + item("i", "rst", tr("Tárolói áramlás", "Storage flow")) + '</div>' : "");
        return;
      }
      if (st.tab === "storage" || st.tab === "lng") $("#gzLegend").innerHTML = "<b>" + (st.tab === "storage" ? tr("Tároló töltöttsége (%)", "Storage fullness (%)") : tr("Terminál készlete (% a névlegesből)", "Terminal inventory (% of nominal capacity)")) + '</b><span class="bar" style="background:linear-gradient(to right,' + stops + ')"></span><span class="ticks"><i>0</i><i>25</i><i>50</i><i>75</i><i>100</i></span>';
      else $("#gzLegend").innerHTML = '<b>' + tr("Gázáramlás a határon", "Cross-border gas flows") + '</b><span class="gz-lg"><i class="in"></i>' +
        flowDirection("entry") + '<i class="out"></i>' + flowDirection("exit") + '</span>';
    }

    // ---- idősor-diagram (a kiválasztott ország töltöttsége) és kurzor
    var CW = 640, CH = 118, PL = 6, PR = 6, PT = 10, PB = 20, NS = "http://www.w3.org/2000/svg", chartHost = $("#gzChart"), ccur = null;
    function xOf(i, n) { return PL + (CW - PL - PR) * i / Math.max(1, n - 1); }
    function chart() {
      var dd = days(), n = dd.length, vals, lbl, lo = 0, hi = 100, unit = "%";
      if (st.tab === "storage") { var s = A.series[st.sel]; vals = s ? s.full : []; lbl = (country(st.sel)) + tr(" – tároló töltöttsége", " – storage fullness"); }
      else if (st.tab === "flows" || st.tab === "pipes") {
        vals = dd.map(function (_, i) {
          var total = G.reportedTotal(flows.points.map(function (p) { return p.gwh[i]; }));
          return total.count === flows.points.length ? total.value : null;
        });
        lbl = tr("Teljes bruttó határforgalom (behozatal + kivitel)", "Total gross border flow (imports + exports)");
        hi = Math.max(1, Math.max.apply(null, vals.filter(num)) * 1.05); unit = flowUnit();
      } else {
        vals = dd.map(function (_, i) {
          var total = G.reportedTotal(lng.fac.map(function (fc) { return fc.inv?.[i]; }));
          return total.count === lng.fac.length ? total.value / 1000 : null;
        });
        lbl = tr("Az ábrázolt LNG-terminálok teljes készlete", "Total inventory of mapped LNG terminals");
        hi = Math.max(1, Math.max.apply(null, vals.filter(num)) * 1.05); unit = "TWh";
      }
      function yOf(v) { return PT + (CH - PT - PB) * (1 - (v - lo) / (hi - lo)); }
      var d0 = "", area = "", start = null, last = null;
      function closeArea() {
        if (start == null) return;
        area += "L" + xOf(last, n).toFixed(1) + " " + yOf(lo).toFixed(1) +
          "L" + xOf(start, n).toFixed(1) + " " + yOf(lo).toFixed(1) + "Z";
        start = null;
      }
      vals.forEach(function (v, i) {
        if (!num(v)) { closeArea(); return; }
        var cmd = (start == null ? "M" : "L") + xOf(i, n).toFixed(1) + " " + yOf(v).toFixed(1);
        d0 += cmd; area += cmd;
        if (start == null) start = i;
        last = i;
      });
      closeArea();
      var s2 = '<svg viewBox="0 0 ' + CW + " " + CH + '" class="wxc" role="img" aria-label="' + esc(lbl) + '">';
      for (var i = 1; i < n; i++) if (dd[i].slice(0, 4) !== dd[i - 1].slice(0, 4)) s2 += '<line class="day" x1="' + xOf(i, n).toFixed(1) + '" x2="' + xOf(i, n).toFixed(1) + '" y1="' + PT + '" y2="' + (CH - PB) + '"/><text class="dl" x="' + (xOf(i, n) + 4).toFixed(1) + '" y="' + (CH - 6) + '">' + dd[i].slice(0, 4) + "</text>";
      s2 += '<text class="dl" x="' + (PL + 2) + '" y="' + (CH - 6) + '">' + dd[0].slice(0, 4) + "</text>";
      s2 += '<path class="area" d="' + area + '"/><path class="pt" d="' + d0 + '"/>';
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
    function stopPlay() { st.playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; var b = $("#gzPlay"); b.textContent = "▶"; b.setAttribute("aria-label", tr("Lejátszás", "Play")); }
    function tick(ts) {
      if (!st.playing) return; var dt = Math.min(0.1, (ts - (lastT || ts)) / 1000); lastT = ts; acc += dt * (st.tab === "storage" ? 45 : 6); var step = Math.floor(acc); acc -= step;
      if (step) { var n = st.i + step; if (n >= days().length - 1) n = 0; setIdx(n); }
      raf = requestAnimationFrame(tick);
    }
    $("#gzPlay").addEventListener("click", function () { if (st.playing) { stopPlay(); return; } st.playing = true; lastT = 0; acc = 0; this.textContent = "❚❚"; this.setAttribute("aria-label", tr("Szünet", "Pause")); raf = requestAnimationFrame(tick); });

    // ---- oldalpanelek
    function panelRow(label, value, unit, hint, cls) {
      return '<li' + (cls ? ' class="' + cls + '"' : '') + '><span>' + label +
        (hint ? ' <small>' + hint + '</small>' : '') + '</span><b>' + value +
        (unit ? ' <small>' + unit + '</small>' : '') + '</b></li>';
    }
    function flowCoverage(count) {
      return count + '/' + flows.points.length + tr(" határpont közölt adatot.", " border points reported data.");
    }
    function selPanel() {
      var ai = G.idxOf(dates, iso()), el = $("#gzSel");
      if (st.tab === "flows") {
        var fi = G.idxOf(flows.days, iso()), B = G.dayBalance(flows, fi, null, null);
        var rows = flows.points.map(function (p) { return { p: p, v: p.gwh[fi] }; })
          .sort(function (a, b) { return (b.v ?? -1) - (a.v ?? -1); });
        el.innerHTML = '<h3>' + tr("Határpontok, ", "Border points, ") + esc(dateLabel(iso())) + '</h3><ul class="gz-pts">' +
          rows.map(function (r) {
            return panelRow(esc(r.p.label.replace(/ \(DEMO\)$/, "")), f(r.v, 0), flowUnit(),
              flowDirection(r.p.side) + ", " + esc(country(r.p.country)), r.p.side);
          }).join("") + '</ul><p class="hint">' +
          tr("Közölt behozatal: ", "Reported imports: ") + f(B.entry, 0) + " " + flowUnit() +
          tr(". Közölt kivitel: ", ". Reported exports: ") + f(B.exit, 0) + " " + flowUnit() + ". " + flowCoverage(B.n) + '</p>';
        return;
      }
      if (st.tab === "pipes") {
        var kmBy = pipes.km || {}, sites = pipes.sites || [];
        var comps = sites.filter(function (x) { return x.k === "comp" && x.o === "FGSZ"; });
        var stors = sites.filter(function (x) { return x.k === "stor"; }), bal = "";
        if (flows) {
          var fi2 = G.idxOf(flows.days, iso()), hs = A.series.HU, ai2 = dates[ai] === iso() ? ai : -1;
          var balance = G.dayBalance(flows, fi2, G.valueAt(hs?.inj || [], ai2, 0), G.valueAt(hs?.wdr || [], ai2, 0));
          bal = '<h4>' + esc(dateLabel(iso())) + tr(": napi mérleg", ": daily balance") + '</h4><ul class="gz-pts">' +
            panelRow(tr("Közölt behozatal", "Reported imports"), f(balance.entry, 0), flowUnit(), "", "entry") +
            panelRow(tr("Közölt kivitel", "Reported exports"), f(balance.exit, 0), flowUnit(), "", "exit") +
            panelRow(tr("Tárolók nettó kivétele", "Net storage withdrawal"), f(balance.stNet, 0), flowUnit(),
              tr("kivétel − betáplálás", "withdrawal − injection")) +
            panelRow(tr("Becsült belföldi felhasználás", "Estimated domestic use"), f(balance.use, 0), flowUnit(),
              tr("hazai kitermelés nélkül", "excluding domestic production")) +
            '</ul><p class="hint">' + flowCoverage(balance.n) + " " +
            tr("A mozgó jelölők a legrövidebb hálózati útvonalat szemléltetik. A valós szakaszáramlás nem áll rendelkezésre.",
              "Moving markers show an illustrative shortest route. Actual pipeline flows are unavailable.") + '</p>';
        }
        el.innerHTML = '<h3>' + tr("A magyar gázrendszer", "The Hungarian gas network") + '</h3>' + bal +
          '<h4>' + tr("A hálózat", "The network") + '</h4><p class="sub">OpenStreetMap · ' + esc(String(pipes.fetched || "")) +
          '</p><ul class="gz-pts">' +
          panelRow(tr("FGSZ-vezetékek az adatban", "Mapped FGSZ pipelines"), "~" + f(Math.round((kmBy.hu || 0) / 100) * 100, 0),
            "km", tr("alsó becslés", "lower estimate")) +
          panelRow(tr("FGSZ-kompresszorállomások", "FGSZ compressor stations"), comps.length, "",
            tr("a térképen jelölve", "shown on map")) +
          panelRow(tr("Gáztároló-létesítmények", "Gas storage sites"), stors.length, "",
            tr("a rajzolt területen", "in the mapped area")) +
          '</ul><h4>' + tr("Mire jó a kompresszorállomás?", "What does a compressor station do?") +
          '</h4><p class="gz-sm">' +
          tr("A súrlódás miatt a gáz nyomása csökken a vezetékben. A kompresszorok növelik a nyomást, hogy a gáz továbbhaladjon és eljusson a nagy fogyasztókhoz.",
            "Friction causes gas pressure to fall along a pipeline. Compressors raise the pressure so the gas can continue to large consumers.") +
          '</p><p class="hint">' + tr("© OpenStreetMap-közreműködők, ODbL.", "© OpenStreetMap contributors, ODbL.") + '</p>';
        return;
      }
      if (st.tab === "lng") {
        var li = G.idxOf(lng.fac_dates, iso()), inventory = G.reportedTotal(lng.fac.map(function (fc) { return fc.inv?.[li]; }));
        var top = lng.fac.slice().sort(function (a, b) { return (b.latest?.dtmi || 0) - (a.latest?.dtmi || 0); }).slice(0, 8);
        el.innerHTML = '<h3>' + tr("LNG-terminálok, ", "LNG terminals, ") + esc(dateLabel(iso())) + '</h3><p class="sub">' +
          tr("Közölt készlet: ", "Reported inventory: ") + '<b>' + f(inventory.count ? inventory.value / 1000 : null, 1) +
          ' TWh</b> · ' + inventory.count + '/' + lng.fac.length + tr(" terminál közölt adatot", " terminals reported data") +
          '</p><ul class="gz-pts">' + top.map(function (fc) {
            var inv = fc.inv?.[li], cap = fc.latest?.dtmi;
            return panelRow(esc(fc.name.replace(/ \(DEMO\)$/, "")), num(inv) && cap > 0 ? f(inv / cap * 100, 0) + " %" : "–",
              "", esc(country(fc.country)));
          }).join("") + '</ul>';
        return;
      }
      var s = A.series[st.sel], v = s ? G.valueAt(s.full, ai) : null, nm = country(st.sel);
      var same = s ? G.sameDay(dates, s.full, iso(), 4) : [];
      var hu = st.sel === "HU" && s?.inj ? '<div class="gz-ie"><div><dt>' + tr("Betáplálás", "Injection") + '</dt><dd>' +
        f(G.valueAt(s.inj, ai, 0), 0) + ' <small>' + flowUnit() + '</small></dd></div><div><dt>' +
        tr("Kivétel", "Withdrawal") + '</dt><dd>' + f(G.valueAt(s.wdr || [], ai, 0), 0) + ' <small>' +
        flowUnit() + '</small></dd></div></div>' : "";
      el.innerHTML = "<h3>" + esc(nm) + '</h3><p class="sub">' + esc(dateLabel(dates[ai])) + '</p><p class="gz-big"><b>' +
        f(v, 1) + '</b> <small>%</small></p><div class="gz-bar"><i style="width:' +
        (num(v) ? Math.min(100, v) : 0).toFixed(1) + '%"></i></div><p class="gz-sm">' +
        tr("Tárolt gáz: ", "Gas in storage: ") + f(G.valueAt(s?.gis || [], ai), 1) +
        tr(" TWh. Munkagáz-kapacitás: ", " TWh. Working gas capacity: ") + f(G.valueAt(s?.wgv || [], ai), 1) + " TWh.</p>" + hu +
        '<h4>' + tr("Ugyanezen a napon korábban", "Same date in previous years") +
        '</h4><ul class="gz-years">' + same.map(function (y) {
          return "<li><span>" + y.year + '</span><i style="width:' + (num(y.v) ? y.v : 0).toFixed(1) + '%"></i><b>' +
            (num(y.v) ? f(y.v, 0) + " %" : missing()) + "</b></li>";
        }).join("") + "</ul>";
    }
    function rankPanel() {
      var el = $("#gzRank"); if (st.tab !== "storage") { el.hidden = true; return; } el.hidden = false;
      var ai = G.idxOf(dates, iso()), rows = G.rank(A, ai);
      el.innerHTML = "<h3>" + tr("Országok töltöttségi sorrendje", "Countries ranked by storage fullness") + "</h3><ul class=\"gz-rk\">" + rows.map(function (r) { return '<li><button type="button" data-c="' + r.c + '"' + (r.c === st.sel ? ' aria-current="true"' : "") + "><span>" + esc(country(r.c)) + '</span><i style="width:' + (num(r.v) ? r.v : 0).toFixed(1) + '%"></i><b>' + (num(r.v) ? f(r.v, 0) + " %" : "–") + "</b></button></li>"; }).join("") + "</ul>";
    }
    $("#gzRank").addEventListener("click", function (e) { var b = e.target.closest("button[data-c]"); if (b) { st.sel = b.getAttribute("data-c"); update(); } });
    $("#gzRank").addEventListener("pointerover", function (e) { var b = e.target.closest("button[data-c]"); map.layers.europe.querySelectorAll("path.gz-hl").forEach(function (p) { p.classList.remove("gz-hl"); }); if (b) { var p = map.layers.europe.querySelector('path[data-c="' + b.getAttribute("data-c") + '"]'); if (p) p.classList.add("gz-hl"); } });
    $("#gzRank").addEventListener("pointerleave", function () { map.layers.europe.querySelectorAll("path.gz-hl").forEach(function (p) { p.classList.remove("gz-hl"); }); });

    function update() {
      if (st.tab === "pipes") { if (flows) { $("#gzWhen").textContent = dateLabel(iso()); $("#gzKind").textContent = demo ? "demo" : (st.i === days().length - 1 ? tr("a legutóbbi közölt nap", "latest reported day") : tr("múltbeli nap", "historical day")); chart(); } drawPipes(); selPanel(); rankPanel(); return; }
      $("#gzWhen").textContent = dateLabel(iso()); $("#gzKind").textContent = demo ? "demo" : (st.i === days().length - 1 ? tr("a legutóbbi közölt nap", "latest reported day") : tr("múltbeli nap", "historical day"));
      if (st.tab === "storage") paintCountries(); else if (st.tab === "flows") drawFlows(); else drawLng();
      chart(); selPanel(); rankPanel();
    }
    function setTab(t) {
      stopPlay(); var cur = iso(); st.tab = t; host.querySelectorAll(".wx-seg button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-t") === t)); });
      $("#gzHelp").textContent = tr(...HELP[t]); host.classList.toggle("gz-tab-flows", t === "flows" || t === "pipes"); host.classList.toggle("gz-tab-pipes", t === "pipes" && !flows); setSrc(); clearLayers(); legend();
      var dd = days(), i = G.idxOf(dd, cur); if (i < 0) i = 0; st.i = i; st.iso = dd[st.i]; $("#gzRange").max = dd.length - 1; $("#gzRange").value = st.i;
      euReady.then(function () { if (t === "flows" || t === "pipes") map.reset(); else map.europe(); paintCountries(); });
      update();
    }
    host.querySelector(".wx-seg").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) setTab(b.getAttribute("data-t")); });
    document.addEventListener("gf-theme", function () { legend(); update(); });
    function setSrc() {
      var source = st.tab === "pipes" ?
        tr("Vezetékadatok: © OpenStreetMap-közreműködők, ODbL 1.0. A lefedettség hiányos lehet.",
           "Pipeline data: © OpenStreetMap contributors, ODbL 1.0. Coverage may be incomplete.") :
        demo ? tr("Forrás: szintetikus demóadat.", "Source: synthetic demo data.") :
          tr("Forrás: GIE AGSI+ (tárolók) és ALSI (LNG), ENTSOG Transparency Platform (határponti áramlás).",
             "Sources: GIE AGSI+ (storage) and ALSI (LNG), ENTSOG Transparency Platform (border flows).");
      if (demo && st.tab === "pipes" && flows) {
        source += tr(" Áramlási értékek: szintetikus demóadat.", " Flow volumes: synthetic demo data.");
      }
      var fetched = st.tab === "pipes" ? pipes?.fetched : d.generated_utc;
      $("#gzSrc").textContent = source + (fetched ? tr(" Letöltve: ", " Downloaded: ") + fetched + "." : "");
    }
    function onLanguage() {
      if (!host.isConnected || !$("#gzRange")) {
        document.removeEventListener("gf-language", onLanguage);
        return;
      }
      var seg = $(".wx-seg");
      seg.setAttribute("aria-label", tr("Térképréteg", "Map layer"));
      tabs.forEach(function (t) { seg.querySelector('[data-t="' + t[0] + '"]').textContent = tr(t[1], t[2]); });
      $("#gzRange").setAttribute("aria-label", tr("Nap", "Gas day"));
      $("#gzPlay").setAttribute("aria-label", st.playing ? tr("Szünet", "Pause") : tr("Lejátszás", "Play"));
      if (demo) $(".wx-demo").textContent = tr("demó adat", "demo data");
      map.svg.setAttribute("aria-label", tr("Európai földgáztérkép", "European gas map"));
      [["in", "Nagyítás", "Zoom in"], ["out", "Kicsinyítés", "Zoom out"],
        ["reset", "Magyarország nézet", "Hungary view"], ["eu", "Európa nézet", "Europe view"]].forEach(function (z) {
        var button = $('#gzMap [data-z="' + z[0] + '"]');
        if (button) button.setAttribute("aria-label", tr(z[1], z[2]));
      });
      map.tip.hide();
      map.svg.querySelectorAll(".gm-cn[data-c]").forEach(function (label) {
        var code = label.dataset.c;
        label.textContent = country(code, D.countries[code]?.name);
      });
      $("#gzHelp").textContent = tr(...HELP[st.tab]);
      setSrc(); legend(); update();
    }
    document.addEventListener("gf-language", onLanguage);
    setTab("storage");
    onLanguage();
    euReady.then(function () { paintCountries(); });
  }

  root.GFGas3 = G;
  if (typeof module !== "undefined" && module.exports) module.exports = G;
})(typeof window !== "undefined" ? window : globalThis);
