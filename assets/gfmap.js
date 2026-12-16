/* GridFlow Analytics – hazai vezénylőtábla-térkép (GFMap).
   Klasszikus szkript; a gfmap-hu.js térképadatára (Natural Earth, közkincs) épül. Nincs külső kérés.
   A térkép vetítése (Lambert-féle kúpvetület) azonos a scripts/build_map.py-ban használttal, ezért a szélesség/hosszúság
   pontosan a térképre vetíthető.

   Elvek: egyetlen grafikai nyelv (vékony vonal, kevés szín); az erőműjel alakja és színe a típust, kitöltése az állapotot mutatja
   (teli: termel, üres gyűrű: 0 MW, halvány: csak beépített teljesítmény ismert); az állapotot mindig szöveg is kíséri.
   A tiszta részek (project, radius, shapePath, entry, flowSpeed) böngésző nélkül is tesztelhetők (tests/test_gfmap.js). */
(function (root) {
  "use strict";
  var M = {};
  const tr = (hu,en) => root.GFI18n?.language === "en" ? en : hu;
  M.subName = function (sub) {
    return (sub[3] || tr("Alállomás","Substation")).replace(/ alállomás$/i, tr(" alállomás"," substation"));
  };
  var NS = "http://www.w3.org/2000/svg";

  // ------------------------------------------------------------------ vetítés
  // Gömbi Lambert-féle kúpvetület két alapparalellel; a nézet: vx=(x-ox)*s, vy=(oy-y)*s (km -> nézetpont).
  M.project = function (lat, lon, D) {
    D = D || root.GFMapData; var c = D.lcc, rad = Math.PI / 180;
    var p1 = c.phi1 * rad, p2 = c.phi2 * rad, p0 = c.phi0 * rad, l0 = c.lam0 * rad, ph = lat * rad, la = lon * rad;
    var n = Math.log(Math.cos(p1) / Math.cos(p2)) / Math.log(Math.tan(Math.PI / 4 + p2 / 2) / Math.tan(Math.PI / 4 + p1 / 2));
    var F = Math.cos(p1) * Math.pow(Math.tan(Math.PI / 4 + p1 / 2), n) / n;
    var rho = F / Math.pow(Math.tan(Math.PI / 4 + ph / 2), n), rho0 = F / Math.pow(Math.tan(Math.PI / 4 + p0 / 2), n);
    var x = c.R * rho * Math.sin(n * (la - l0)), y = c.R * (rho0 - rho * Math.cos(n * (la - l0)));
    return [(x - D.ox) * D.s, (D.oy - y) * D.s];
  };

  // Jelméret képpontban a teljesítményből: a terület nagyjából a teljesítménnyel nő, de szűk sávban marad (olvasható és kattintható).
  M.radius = function (mw) {
    if (mw == null || !(mw > 0)) return 4;
    return Math.max(4, Math.min(14, 4 + 0.26 * Math.sqrt(mw)));
  };

  // Jelalakok típusonként (a szín mellett második kódolás: színvakság, nyomtatás). r: sugár, kimenet: SVG path d.
  function poly(n, rot, r) { var a = []; for (var i = 0; i < n; i++) { var t = rot + 2 * Math.PI * i / n; a.push((r * Math.cos(t)).toFixed(2) + "," + (r * Math.sin(t)).toFixed(2)); } return "M" + a.join("L") + "Z"; }
  M.shapePath = function (kind, r) {
    switch (kind) {
      case "nuclear": return poly(6, 0, r * 1.08);
      case "coal": return poly(4, Math.PI / 4, r * 1.25);
      case "solar": return poly(4, 0, r * 1.2);
      case "wind": return poly(3, -Math.PI / 2, r * 1.25);
      case "hydro": return poly(3, Math.PI / 2, r * 1.25);
      case "bio": return poly(5, -Math.PI / 2, r * 1.12);
      case "storage": { var q = r * 0.95; return "M" + (-q) + "," + (-q) + "H" + q + "V" + q + "H" + (-q) + "Z"; }
      case "other": return poly(5, Math.PI / 2, r * 1.12);
      default: return "M" + (-r) + ",0a" + r + "," + r + " 0 1,0 " + (2 * r) + ",0a" + r + "," + r + " 0 1,0 " + (-2 * r) + ",0Z";   // gáz: kör
    }
  };

  // Típusszínek: a többi grafikonnal azonos, rögzített szerep → sorozatszín (--s-*, lásd gf.css); a térkép és a diagramok ugyanazt a színt használják.
  M.KIND_VAR = { nuclear: "--s-nuclear", gas: "--s-gas", coal: "--s-coal", solar: "--s-solar", wind: "--s-wind", bio: "--s-bio", hydro: "--s-hydro", other: "--s-other", storage: "--ink2" };

  // Sokszög (a path d-ből) – pont-sokszögben teszt és belépési pont (az áramlási nyilak a határon kezdődnek).
  M.parsePath = function (d) {
    var rings = [], cur = null, nums = String(d).match(/[MLZmlz]|-?\d*\.?\d+/g) || [], i = 0;
    while (i < nums.length) {
      var t = nums[i];
      if (t === "M" || t === "m") { cur = []; rings.push(cur); i++; }
      else if (t === "L" || t === "l") { i++; }
      else if (t === "Z" || t === "z") { i++; }
      else { if (cur) cur.push([parseFloat(nums[i]), parseFloat(nums[i + 1])]); i += 2; }
    }
    return rings;
  };
  M.inside = function (rings, x, y) {
    var c = false;
    rings.forEach(function (r) {
      for (var i = 0, j = r.length - 1; i < r.length; j = i++) {
        var xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
      }
    });
    return c;
  };
  // Az (ax,ay) külső pontból a (bx,by) belső pont felé haladva az első belső pont: [x,y] vagy null.
  M.entry = function (rings, ax, ay, bx, by) {
    var N = 400;
    for (var k = 0; k <= N; k++) { var t = k / N, x = ax + (bx - ax) * t, y = ay + (by - ay) * t; if (M.inside(rings, x, y)) return [x, y]; }
    return null;
  };
  // Az áramlási nyíl szaggatott vonalának körbefutási ideje (s): nagyobb teljesítmény, gyorsabb mozgás; 0 vagy ismeretlen: nincs mozgás (null).
  M.flowSpeed = function (mw) {
    if (mw == null || !(mw > 0)) return null;
    return Math.max(0.9, Math.min(5, 5.2 - 1.6 * Math.log10(Math.max(mw, 1))));
  };

  // A vetítés inverze: nézetpont (vx, vy) -> [szélesség, hosszúság] fokban (ugyanazzal a Lambert-féle kúpvetülettel).
  M.unproject = function (vx, vy, D) {
    D = D || root.GFMapData; var c = D.lcc, rad = Math.PI / 180;
    var p1 = c.phi1 * rad, p2 = c.phi2 * rad, p0 = c.phi0 * rad, l0 = c.lam0 * rad;
    var n = Math.log(Math.cos(p1) / Math.cos(p2)) / Math.log(Math.tan(Math.PI / 4 + p2 / 2) / Math.tan(Math.PI / 4 + p1 / 2));
    var F = Math.cos(p1) * Math.pow(Math.tan(Math.PI / 4 + p1 / 2), n) / n, rho0 = F / Math.pow(Math.tan(Math.PI / 4 + p0 / 2), n);
    var X = (vx / D.s + D.ox) / c.R, Y = (D.oy - vy / D.s) / c.R, dy = rho0 - Y;
    var rho = (n >= 0 ? 1 : -1) * Math.sqrt(X * X + dy * dy), th = Math.atan2(n >= 0 ? X : -X, n >= 0 ? dy : -dy);
    var lat = 2 * Math.atan(Math.pow(F / rho, 1 / n)) - Math.PI / 2, lon = l0 + th / n;
    return [lat / rad, lon / rad];
  };

  // Szakaszindex vonalas elemekre (a mutatóhoz): lines = [{pts: [[x,y],...], ...}], cell: a rács mérete nézetpontban.
  // Vonalas mutató (hover/kattintás) bármely térképen: items: [{pts:[[x,y],...], d:"M..L..", ...tetszőleges adat}]. o: {tag, pri, html(item), click(item, ev), r}
  M.lineHover = function (api, o) {
    var items = o.items || [], idx = M.buildSegIndex(items, 24);
    api.removeHover(o.tag);
    if (!items.length) return;
    api.addHover({ tag: o.tag, pri: o.pri || 9, r: o.r || 8, on: o.on || function () { return !(api.__hide && api.__hide[o.tag]); },
      test: function (x, y, k) { var h = M.nearestSeg(idx, x, y, 10 * k); return h ? { d: h.d / k, data: items[h.li] } : null; },
      same: function (a, b) { return a === b; }, html: o.html, hl: function (it) { return it.d; }, hlClass: "gm-hov-l", click: o.click });
  };
  M.buildSegIndex = function (lines, cell) {
    cell = cell || 24; var map = {};
    lines.forEach(function (ln, li) {
      for (var i = 0; i + 1 < ln.pts.length; i++) {
        var a = ln.pts[i], b = ln.pts[i + 1], x0 = Math.floor(Math.min(a[0], b[0]) / cell), x1 = Math.floor(Math.max(a[0], b[0]) / cell), y0 = Math.floor(Math.min(a[1], b[1]) / cell), y1 = Math.floor(Math.max(a[1], b[1]) / cell);
        for (var cx = x0; cx <= x1; cx++) for (var cy = y0; cy <= y1; cy++) { var k = cx + "," + cy; (map[k] || (map[k] = [])).push(li, i); }
      }
    });
    return { cell: cell, map: map, lines: lines };
  };
  // A (x,y) ponthoz legközelebbi szakasz r (nézetpont) sugáron belül: {li, d} vagy null.
  M.nearestSeg = function (idx, x, y, r, enabled) {
    var c = idx.cell, best = null, seen = {};
    for (var cx = Math.floor((x - r) / c); cx <= Math.floor((x + r) / c); cx++) for (var cy = Math.floor((y - r) / c); cy <= Math.floor((y + r) / c); cy++) {
      var arr = idx.map[cx + "," + cy]; if (!arr) continue;
      for (var q = 0; q < arr.length; q += 2) {
        var li = arr[q], i = arr[q + 1], key = li + ":" + i; if (seen[key]) continue; seen[key] = 1;
        if (enabled && !enabled(idx.lines[li])) continue;
        var a = idx.lines[li].pts[i], b = idx.lines[li].pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
        var t = L2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)) : 0, d = Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
        if (d <= r && (!best || d < best.d)) best = { li: li, d: d };
      }
    }
    return best;
  };
  // Egy vonal hossza km-ben a nézetpont-sorból (s: nézetpont/km).
  M.polyKm = function (pts, s) { var L = 0; for (var i = 0; i + 1 < pts.length; i++) L += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); return L / (s || 1); };

  // ------------------------------------------------------------------ Európa-nézet és átviteli hálózat (tiszta részek)
  // Feszültségosztályok a hálózati rétegben: kulcs = a kirajzolt osztály, felirat a jelmagyarázathoz. A rétegek (assets/gfgrid-*.js) ugyanabban a vetületben készülnek.
  M.GRID_CLASSES = [
    { k: "750", label: "500–750 kV", note: "a legnagyobb feszültségszint (főleg kelet-európai)" },
    { k: "400", label: "400 kV", note: "az ENTSO-E térképén 380–420 kV; a magyar gerinchálózat" },
    { k: "330", label: "300–330 kV", note: "keleti és északi országokban" },
    { k: "220", label: "220 kV", note: "régi gerinc- és regionális szint" },
    { k: "110", label: "110–150 kV", note: "Magyarországon 120 kV, nagyfeszültségű elosztóhálózat" }
  ];
  // A világ téglalapja nézetpontban (a pásztázás határa Európa-nézetben): szél. 32–72°, hossz. –26–48°.
  M.worldBounds = function (D) {
    var xs = [], ys = [];
    [[32, -26], [32, 48], [72, -26], [72, 48], [32, 10], [72, 10], [52, -26], [52, 48]].forEach(function (p) { var q = M.project(p[0], p[1], D); xs.push(q[0]); ys.push(q[1]); });
    return { x0: Math.min.apply(null, xs), y0: Math.min.apply(null, ys), x1: Math.max.apply(null, xs), y1: Math.max.apply(null, ys) };
  };
  // Az Európa-nézet: középpont 14° K / 50° É, a magasság kb. 3100 km. Kimenet: {k, x, y} (a nagyítócsoport transzformációja).
  M.euView = function (D) {
    var c = M.project(50, 14, D), k = D.h / (3100 * D.s);
    return { k: k, x: D.w / 2 - c[0] * k, y: D.h / 2 - c[1] * k };
  };
  // A nézet korlátozása: a látható téglalap nem hagyhatja el a határt (b); ha nagyobb nála, középre kerül. Z: {k, x, y}; kimenet új objektum.
  M.clampZ = function (Z, D, b) {
    var vw = D.w / Z.k, vh = D.h / Z.k, left = -Z.x / Z.k, top = -Z.y / Z.k, bw = b.x1 - b.x0, bh = b.y1 - b.y0;
    left = vw >= bw ? b.x0 - (vw - bw) / 2 : Math.min(b.x1 - vw, Math.max(b.x0, left));
    top = vh >= bh ? b.y0 - (vh - bh) / 2 : Math.min(b.y1 - vh, Math.max(b.y0, top));
    return { k: Z.k, x: -left * Z.k, y: -top * Z.k };
  };

  // Az átviteli hálózat jelmagyarázata (HTML) és forrásmegjelölése; a feszültségszint fölé állva a térkép kiemeli a szintet.
  M.gridLegendHTML = function () {
    return '<ul class="gm-grid-legend" aria-label="Átviteli hálózat: feszültségszintek">' + M.GRID_CLASSES.map(function (c) { return '<li class="l-' + c.k + (c.k === "110" ? " off" : "") + '" data-k="' + c.k + '" role="button" aria-pressed="' + (c.k === "110" ? "false" : "true") + '" title="' + esc(c.note) + ' – kattintásra be/ki" tabindex="0"><i aria-hidden="true"></i>' + esc(c.label) + "</li>"; }).join("") + "</ul>" +
      '<p class="gm-grid-src">Vezetékek: az ENTSO-E „Interconnected Network of ENTSO-E 2024” térképének rajzából kiolvasva (© ENTSO-E); a vonalvezetés a térkép rajzának pontosságával követi a valóságot, nem hivatalos adatállomány. A magyarországi 110–150 kV-os réteg és az alállomások neve: © OpenStreetMap-közreműködők (ODbL). Egyenáramú vezetékeket nem rajzolunk; a vezetékek terhelését nem mutatjuk.</p>';
  };
  M.bindGridLegend = function (map, ul) {
    function tog(li) { var k = li.getAttribute("data-k"), off = !li.classList.contains("off"); li.classList.toggle("off", off); li.setAttribute("aria-pressed", String(!off)); map.setGridLevel(k, !off); }
    [].forEach.call(ul.querySelectorAll("li[data-k]"), function (li) { if (li.classList.contains("off")) map.setGridLevel(li.getAttribute("data-k"), false); });
    ul.addEventListener("click", function (e) { var li = e.target.closest && e.target.closest("li[data-k]"); if (li) tog(li); });
    ul.addEventListener("keydown", function (e) { var li = e.target.closest && e.target.closest("li[data-k]"); if (li && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); tog(li); } });
    function on(e) { var li = e.target.closest && e.target.closest("li[data-k]"); map.highlightGrid(li ? li.getAttribute("data-k") : null); }
    ul.addEventListener("pointerover", on); ul.addEventListener("focusin", on);
    ul.addEventListener("pointerleave", function () { map.highlightGrid(null); }); ul.addEventListener("focusout", function () { map.highlightGrid(null); });
  };

  // ------------------------------------------------------------------ DOM-segéd
  function el(n, a, p) { var e = document.createElementNS(NS, n); if (a) for (var k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // ------------------------------------------------------------------ térkép
  // opts: {rivers, counties, neighbours, cities ("all"|"major"|false), zoomControls, label (aria-label)}
  M.create = function (host, opts) {
    opts = opts || {};
    var D = root.GFMapData;
    if (!D) { host.innerHTML = '<p class="hint">A térképalap nem érhető el.</p>'; return null; }
    host.classList.add("gm");
    host.innerHTML = "";
    var svg = el("svg", { viewBox: "0 0 " + D.w + " " + D.h, class: "gm-svg", role: "group", "aria-label": opts.label || "Magyarország térképe", preserveAspectRatio: "xMidYMid meet" });
    var vp = el("g", { class: "gm-vp" }, svg);                     // nagyítható/húzható csoport
    var L = {};
    ["europe", "land", "field", "water", "borders", "grid", "labels", "cnec", "flows", "plants", "pins"].forEach(function (n) { L[n] = el("g", { class: "gm-l gm-l-" + n }, vp); });

    // alap: szomszédos országok, Magyarország, megyék, vizek, városok
    var hu = M.parsePath(D.hu);
    Object.keys(D.countries).forEach(function (k) { el("path", { d: D.countries[k].d, class: "gm-nb", "data-c": k }, L.land); });
    el("path", { d: D.hu, class: "gm-hu", "data-c": "HU" }, L.land);
    if (opts.counties === true) D.counties.forEach(function (c) { el("path", { d: c.d, class: "gm-county" }, L.borders); });
    el("path", { d: D.hu, class: "gm-hu-line" }, L.borders);
    if (opts.rivers !== false) {
      D.lakes.forEach(function (l) { el("path", { d: l.d, class: "gm-lake" }, L.water); });
      D.rivers.forEach(function (r) { el("path", { d: r.d, class: "gm-river" + (r.major ? " gm-major" : "") }, L.water); });
    }
    if (opts.neighbours !== false) Object.keys(D.countries).forEach(function (k) {
      var c = D.countries[k]; if (c.lx == null) return;
      var t = el("text", { x: c.lx, y: c.ly, class: "gm-cn", "data-c": k, "text-anchor": "middle" }, L.labels); t.textContent = c.name;
    });
    var cityMode = opts.cities === undefined ? "major" : opts.cities;
    var cityEls = [];
    if (cityMode) D.cities.forEach(function (c) {
      if (cityMode === "major" && !c.cap && c.pop < 90000) return;
      var g = el("g", { class: "gm-city" + (c.cap ? " gm-cap" : ""), "data-n": c.name }, L.labels);
      var ci = el("circle", { cx: c.x, cy: c.y, r: c.cap ? 2.6 : 1.6 }, g);
      var t = el("text", { x: c.x + 5, y: c.y + 3.2 }, g); t.textContent = c.name; cityEls.push({ g: g, c: c, ci: ci, t: t });
    });
    host.appendChild(svg);

    // ---- nagyítás és húzás (viewBox helyett a csoport transzformációja; a jelek mérete állandó marad)
    // opts.world: Európa-nézet is elérhető (kicsinyítés a magyar keret alá, pásztázás az egész kontinensen).
    var world = !!opts.world, WB = world ? M.worldBounds(D) : { x0: 0, y0: 0, x1: D.w, y1: D.h }, EU = M.euView(D);
    var KMIN = world ? EU.k * 0.8 : 1, KMAX = world ? 24 : 14;
    var Z = { k: 1, x: 0, y: 0 }, listeners = [], anim = null;
    var reduce = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function applyZ() {
      var c = M.clampZ(Z, D, WB); Z.x = c.x; Z.y = c.y;
      vp.setAttribute("transform", "translate(" + Z.x.toFixed(2) + "," + Z.y.toFixed(2) + ") scale(" + Z.k.toFixed(5) + ")");
      host.classList.toggle("gm-zoomed", Z.k > 1.05);
      host.classList.toggle("gm-eu-view", world && Z.k < 0.7);
      host.classList.toggle("gm-z3", Z.k >= 2.5);
      listeners.forEach(function (f) { f(Z); });
      svg.style.setProperty("--gm-k", (1 / Z.k).toFixed(4));
      svg.style.setProperty("--gm-gk", Z.k < 0.35 ? "0.55" : Z.k < 0.8 ? "0.8" : "1");
    }
    function pxScale() { var r = svg.getBoundingClientRect(); return r.width ? D.w / r.width : 1; }   // nézetpont / képpont
    function zoomAt(k2, cx, cy) {            // cx, cy: nézetpont a szülő koordinátarendszerben
      k2 = Math.max(KMIN, Math.min(KMAX, k2)); var wx = (cx - Z.x) / Z.k, wy = (cy - Z.y) / Z.k;
      Z.k = k2; Z.x = cx - wx * k2; Z.y = cy - wy * k2; applyZ();
    }
    // Sima átmenet egy új nézetre: a k nagyítás és a (cx, cy) világpont a képernyő közepén. Csökkentett mozgásnál azonnal.
    function goTo(k2, cx, cy, instant) {
      k2 = Math.max(KMIN, Math.min(KMAX, k2));
      if (anim) cancelAnimationFrame(anim);
      if (instant || reduce || !root.requestAnimationFrame) { Z.k = k2; Z.x = D.w / 2 - cx * k2; Z.y = D.h / 2 - cy * k2; applyZ(); return; }
      var k0 = Z.k, c0x = (D.w / 2 - Z.x) / Z.k, c0y = (D.h / 2 - Z.y) / Z.k, t0 = null, dur = 520;
      (function step(t) {
        if (t0 == null) t0 = t;
        var u = Math.min(1, (t - t0) / dur), e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        Z.k = Math.exp(Math.log(k0) + (Math.log(k2) - Math.log(k0)) * e);
        var qx = c0x + (cx - c0x) * e, qy = c0y + (cy - c0y) * e; Z.x = D.w / 2 - qx * Z.k; Z.y = D.h / 2 - qy * Z.k; applyZ();
        if (u < 1) anim = root.requestAnimationFrame(step);
      })(performance.now());
    }
    function zoomBy(f) { zoomAt(Z.k * f, D.w / 2, D.h / 2); }
    function reset() { goTo(1, D.w / 2, D.h / 2); }
    function europe() { goTo(EU.k, (D.w / 2 - EU.x) / EU.k, (D.h / 2 - EU.y) / EU.k); }
    // nézet egy téglalapra (nézetpontokban): x0,y0,x1,y1
    function fit(x0, y0, x1, y1) {
      var k = Math.min(D.w / (x1 - x0), D.h / (y1 - y0)) * 0.9; k = Math.max(1, Math.min(KMAX, k));
      goTo(k, (x0 + x1) / 2, (y0 + y1) / 2);
    }
    var drag = null, ptrs = {}, pinch = null;
    function ptrList() { return Object.keys(ptrs).map(function (k) { return ptrs[k]; }); }
    function vbOf(clientX, clientY) { var r = svg.getBoundingClientRect(), s = D.w / r.width; return [(clientX - r.left) * s, (clientY - r.top) * s]; }
    svg.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "touch" && e.target.closest && e.target.closest(".gm-p")) return;
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (e.pointerType === "touch") { try { svg.setPointerCapture(e.pointerId); } catch (_) {} }
      var l = ptrList();
      if (l.length === 2) {            // két ujj: csípéses nagyítás
        var d = Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) || 1; pinch = { d: d, k: Z.k }; drag = null;
      } else drag = { x: e.clientX, y: e.clientY, zx: Z.x, zy: Z.y, id: e.pointerId, moved: false };
    });
    svg.addEventListener("pointermove", function (e) {
      if (ptrs[e.pointerId]) { ptrs[e.pointerId].x = e.clientX; ptrs[e.pointerId].y = e.clientY; }
      var l = ptrList();
      if (pinch && l.length >= 2) {
        var d = Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) || 1, m = vbOf((l[0].x + l[1].x) / 2, (l[0].y + l[1].y) / 2);
        zoomAt(pinch.k * d / pinch.d, m[0], m[1]); return;
      }
      if (!drag || (Z.k <= 1.001 && !world)) return;
      var s = pxScale(), dx = (e.clientX - drag.x) * s, dy = (e.clientY - drag.y) * s;
      if (Math.abs(dx) + Math.abs(dy) > 2) { drag.moved = true; svg.setPointerCapture && svg.setPointerCapture(drag.id); }
      Z.x = drag.zx + dx; Z.y = drag.zy + dy; applyZ();
    });
    function endDrag(e) { if (e && e.pointerId != null) delete ptrs[e.pointerId]; if (Object.keys(ptrs).length < 2) pinch = null; if (!Object.keys(ptrs).length) drag = null; }
    svg.addEventListener("pointerup", endDrag); svg.addEventListener("pointercancel", endDrag); svg.addEventListener("lostpointercapture", endDrag);
    svg.addEventListener("dblclick", function (e) { var q = vbOf(e.clientX, e.clientY); zoomAt(Z.k * 1.8, q[0], q[1]); });
    var hintT = null, hint = document.createElement("div"); hint.className = "gm-hint"; hint.hidden = true; hint.textContent = "Nagyítás: Ctrl + görgő, dupla kattintás vagy a +/− gombok"; host.appendChild(hint);
    svg.addEventListener("wheel", function (e) {
      if (!(e.ctrlKey || e.metaKey)) {            // sima görgetés az oldalt görgeti; Ctrl+görgő nagyít
        hint.hidden = false; clearTimeout(hintT); hintT = setTimeout(function () { hint.hidden = true; }, 1400); return;
      }
      e.preventDefault(); var q = vbOf(e.clientX, e.clientY);
      zoomAt(Z.k * (e.deltaY < 0 ? 1.25 : 0.8), q[0], q[1]);
    }, { passive: false });
    host.setAttribute("tabindex", "0");
    host.addEventListener("keydown", function (e) {
      if (e.target !== host) return;
      var step = 40, h = true;
      if (e.key === "+" || e.key === "=") zoomBy(1.4); else if (e.key === "-" || e.key === "_") zoomBy(1 / 1.4); else if (e.key === "0") reset(); else if (e.key === "e" && world) europe();
      else if (e.key === "ArrowLeft") { Z.x += step; applyZ(); } else if (e.key === "ArrowRight") { Z.x -= step; applyZ(); }
      else if (e.key === "ArrowUp") { Z.y += step; applyZ(); } else if (e.key === "ArrowDown") { Z.y -= step; applyZ(); } else h = false;
      if (h) e.preventDefault();
    });
    if (opts.zoomControls !== false) {
      var ctl = document.createElement("div"); ctl.className = "gm-zoom";
      ctl.innerHTML = '<button type="button" data-z="in" aria-label="Nagyítás">+</button><button type="button" data-z="out" aria-label="Kicsinyítés">−</button>' +
        (world ? '<button type="button" data-z="reset" class="gm-txt" aria-label="Magyarország nézet">HU</button><button type="button" data-z="eu" class="gm-txt" aria-label="Európa nézet">EU</button>' : '<button type="button" data-z="reset" aria-label="Teljes ország">⌂</button>');
      ctl.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; var z = b.getAttribute("data-z"); if (z === "in") zoomBy(1.5); else if (z === "out") zoomBy(1 / 1.5); else if (z === "eu") europe(); else reset(); });
      host.appendChild(ctl);
    }

    // ---- tooltip
    var tip = document.createElement("div"); tip.className = "gm-tip"; tip.setAttribute("role", "status"); tip.hidden = true; host.appendChild(tip);
    function showTip(html, x, y) {
      tip.innerHTML = html; tip.hidden = false;
      var hr = host.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
      var left = Math.max(4, Math.min(hr.width - tw - 4, x - hr.left + 12)), top = y - hr.top - th - 12; if (top < 4) top = y - hr.top + 16;
      tip.style.left = left + "px"; tip.style.top = top + "px";
    }
    function hideTip() { tip.hidden = true; }

    // ---- erőműjelek
    var plantEls = {}, sel = null, fixedEls = [];
    var api = { svg: svg, host: host, layers: L, zoomBy: zoomBy, reset: reset, fit: fit, tip: { show: showTip, hide: hideTip }, hu: hu, onZoom: function (f) { listeners.push(f); } };
    api.project = function (lat, lon) { return M.project(lat, lon, D); };
    // plants: [{id, name, kind, mw, lat, lon, st:{state, mw, frac}, label}]; o: {onSelect, tipHTML(p)}
    api.setPlants = function (plants, o) {
      o = o || {}; L.plants.innerHTML = ""; plantEls = {};
      plants.slice().sort(function (a, b) { return (b.mw || 0) - (a.mw || 0); }).forEach(function (p) {      // a nagyok alul, a kicsik fölül maradnak kattinthatók
        var xy = api.project(p.lat, p.lon), r = M.radius(p.mw);
        var g = el("g", { class: "gm-p gm-k-" + p.kind + " gm-s-" + ((p.st && p.st.state) || "nodata"), transform: "translate(" + xy[0].toFixed(1) + "," + xy[1].toFixed(1) + ")", tabindex: "0", role: "button",
          "data-id": p.id, "aria-label": p.label || p.name }, L.plants);
        var inner = el("g", { class: "gm-pi" }, g);                                // ez skálázódik a nagyítással, a mérete állandó képpont
        el("circle", { r: Math.max(12, r + 5), class: "gm-hit" }, inner);          // érintésbarát találati terület
        if (p.st && p.st.state === "producing") el("path", { d: M.shapePath(p.kind, r + 3.2), class: "gm-ring" }, inner);
        if (p.out) { g.classList.add("gm-out"); if (p.out.planned) g.classList.add("gm-op"); el("circle", { r: r + 7, class: "gm-outpulse" }, inner); el("path", { d: M.shapePath(p.kind, r + 6), class: "gm-outring" }, inner); }
        el("path", { d: M.shapePath(p.kind, r), class: "gm-sym" }, inner);
        var go = function () { if (o.onSelect) o.onSelect(p.id); };
        g.addEventListener("click", function (e) { e.stopPropagation(); go(); });
        g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
        g.addEventListener("pointerenter", function (e) { if (e.pointerType === "touch") return; showTip(o.tipHTML ? o.tipHTML(p) : "<b>" + esc(p.name) + "</b>", e.clientX, e.clientY); });
        g.addEventListener("pointermove", function (e) { if (e.pointerType === "touch") return; showTip(o.tipHTML ? o.tipHTML(p) : "<b>" + esc(p.name) + "</b>", e.clientX, e.clientY); });
        g.addEventListener("pointerleave", hideTip);
        g.addEventListener("focus", function () { var b = g.getBoundingClientRect(); showTip(o.tipHTML ? o.tipHTML(p) : "<b>" + esc(p.name) + "</b>", b.left + b.width / 2, b.top); });
        g.addEventListener("blur", hideTip);
        plantEls[p.id] = { g: g, inner: inner, xy: xy, r: r };
      });
      rescale();
    };
    function rescale() {        // a jelek képpontmérete állandó: a nézetpont/képpont arányt és a nagyítást is figyelembe vesszük
      var s = pxScale() / Z.k, t = "scale(" + s.toFixed(4) + ")";
      var pf = Math.max(0.6, Math.min(1, (host.clientWidth || 800) / 800)), tp = "scale(" + (s * pf).toFixed(4) + ")";   // keskeny képernyőn kisebb jelek
      Object.keys(plantEls).forEach(function (id) { plantEls[id].inner.setAttribute("transform", tp); });
      fixedEls.forEach(function (g) { g.setAttribute("transform", t); });
      cityEls.forEach(function (o) {      // a városjel és a felirat képpontmérete állandó
        var k = pxScale() / Z.k, fs = 11.5 * Math.max(0.85, pf);
        o.g.setAttribute("style", "font-size:" + (fs * k).toFixed(3) + "px");
        o.ci.setAttribute("r", ((o.c.cap ? 3.4 : 2.2) * Math.max(0.85, pf) * k).toFixed(3));
        o.t.setAttribute("x", (o.c.x + 6 * k).toFixed(2)); o.t.setAttribute("y", (o.c.y + 4 * k).toFixed(2));
      });
      var cs = pxScale() / Z.k; L.labels.style.setProperty("--gm-fs", (11 * cs).toFixed(2) + "px");
    }
    listeners.push(rescale);
    const resize = root.ResizeObserver ? new ResizeObserver(rescale) : null;
    if (resize) resize.observe(host); else root.addEventListener("resize", rescale);
    api.destroy = function () {
      resize?.disconnect();
      root.removeEventListener("resize", rescale);
      clearTimeout(api._tt);
      clearTimeout(hintT);
    };
    api.select = function (id, zoom) {
      if (sel && plantEls[sel]) plantEls[sel].g.classList.remove("gm-sel");
      sel = id && plantEls[id] ? id : null;
      if (!sel) return;
      plantEls[sel].g.classList.add("gm-sel"); plantEls[sel].g.parentNode.appendChild(plantEls[sel].g);
      if (zoom) { var xy = plantEls[sel].xy, w = D.w / 6; fit(xy[0] - w, xy[1] - w * D.h / D.w, xy[0] + w, xy[1] + w * D.h / D.w); }
    };
    api.setVisible = function (fn) { Object.keys(plantEls).forEach(function (id) { plantEls[id].g.style.display = fn(id) ? "" : "none"; }); };
    // hívó által rajzolt réteg (pl. áramlási nyilak): a nézetpont-koordináták a térkép saját rendszerében vannak
    api.clear = function (layer) { L[layer].innerHTML = ""; };
    api.el = el;
    // képpontméretű elem (nyílhegy, felirat): a g tartalma képpontban értendő, a térkép nagyításától függetlenül
    api.addFixed = function (g) { fixedEls.push(g); rescale(); return g; };
    api.clearFixed = function () { fixedEls = []; };
    api.pxScale = function () { return pxScale() / Z.k; };

    // ---- átviteli hálózat és Európa (késve töltődő adat: assets/gfgrid-hu.js, assets/gfgrid-eu.js)
    var loaded = {}, gridOn = false, euDrawn = false, huDrawn = false, subEls = [], gHU = null, gEU = null;
    function loadScript(src) {
      if (loaded[src]) return loaded[src];
      loaded[src] = new Promise(function (res, rej) { var sc = document.createElement("script"); sc.src = src; sc.async = true; sc.onload = res; sc.onerror = function () { rej(new Error(src)); }; document.head.appendChild(sc); });
      return loaded[src];
    }
    function drawLevels(levels, g) { levels.slice().reverse().forEach(function (l) { el("path", { d: l.d, class: "gm-gl gm-g-" + l.k, "vector-effect": "non-scaling-stroke" }, g); }); }   // a nagyobb feszültség fölül
    function drawEurope() {
      if (euDrawn || !window.GFGridDataEU) return; euDrawn = true; host.classList.add("gm-has-eu");
      var E = window.GFGridDataEU;
      Object.keys(E.countries).forEach(function (k) {
        var c = E.countries[k];
        el("path", { d: c.d, class: "gm-eu" + (k === "HU" ? " gm-eu-hu" : ""), "data-c": k }, L.europe);
        if (c.lx == null) return;
        var t = el("text", { x: c.lx, y: c.ly, class: "gm-eun" + (k === "HU" ? " gm-eun-hu" : ""), "text-anchor": "middle" }, L.labels); t.textContent = c.n;
      });
      gEU = el("g", { class: "gm-grid-eu" }, L.grid); L.grid.insertBefore(gEU, L.grid.firstChild);
      drawLevels(E.levels, gEU);
    }
    function drawHU() {
      if (huDrawn || !window.GFGridDataHU) return; huDrawn = true;
      var H = window.GFGridDataHU;
      gHU = el("g", { class: "gm-grid-hu" }, L.grid); drawLevels(H.levels, gHU);
      (H.subs || []).forEach(function (s, index) {
        var g = el("g", { "data-sub-index":index, class: "gm-sub gm-sg-" + s[2], transform: "translate(" + s[0] + "," + s[1] + ")" }, L.grid), inner = el("g", {}, g);
        el("circle", { r: 2.6, class: "gm-sub-c" }, inner); subEls.push(inner);
        g.addEventListener("pointerenter", function (e) { var cl = M.GRID_CLASSES.filter(function (c) { return c.k === s[2]; })[0]; showTip("<b>" + esc(M.subName(s)) + '</b><span class="t2">' + tr("Feszültségosztály: ","Voltage class: ") + esc(cl ? cl.label : "") + "</span>", e.clientX, e.clientY); });
        g.addEventListener("pointerleave", hideTip);
      });
      gridHover(H);
      rescale();
    }
    // vezetékenkénti mutató: a 110 kV-nál nagyobb szakaszok és a határkeresztezők metaadatával (GFGridDataHU.lines)
    var gridSel = null, gridSub = null, SEL_PATH = el("path", { class: "gm-sel", "vector-effect": "non-scaling-stroke", d: "" }, L.pins);
    SEL_PATH.style.display = "none";
    function parsePts(d) { var m = String(d).replace(/[ML]/g, " ").trim().split(/\s+/), out = []; for (var i = 0; i + 1 < m.length; i += 2) out.push([+m[i], +m[i + 1]]); return out; }
    function gridHover(H) {
      var lines = (H.lines || []).map(function (ln, index) { var o = {index:index}; for (var k in ln) o[k] = ln[k]; o.pts = parsePts(ln.d); return o; });
      var idx = M.buildSegIndex(lines, 24);
      api.addHover({ tag: "grid", pri: 5, r: 7,
        on: function () { return gridOn; },
        test: function (x, y, k) { var h = M.nearestSeg(idx, x, y, 9 * k, l => !lvlOff[l.k]); return h && !lvlOff[lines[h.li].k] ? { d: h.d / k, data: lines[h.li] } : null; },
        same: function (a, b) { return a === b; },
        html: function (ln) {
          var cl = M.GRID_CLASSES.filter(function (c) { return c.k === ln.k; })[0], km = ln.l;
          var kind = ln.o && ln.o !== "HU" ? tr("határkeresztező távvezeték (","cross-border transmission line (") + esc(ln.o) + ")" : tr("távvezeték","transmission line");
          return "<b>" + esc(ln.v) + " kV " + kind + "</b>" +
            '<span class="t2">' + esc(cl ? cl.label : "") + (ln.c ? " · " + ln.c + tr(" áramkör",ln.c === 1 ? " circuit":" circuits") : "") + (km ? tr(" · a kivágaton "," · within extent: ") + String(km).replace(".", tr(",",".")) + " km" : "") + "</span>" +
            '<span class="t3">' + (ln.s === "osm" ? tr("forrás: OpenStreetMap","source: OpenStreetMap") : ln.s === "entsoe" ? tr("forrás: ENTSO-E 2024-es hálózati térkép (a rajzból kiolvasva)","source: ENTSO-E 2024 map extract") : tr("forrás: ENTSO-E térkép-kivonat (nem hivatalos)","source: unofficial ENTSO-E map extract")) + "</span>";
        },
        hl: function (ln) { return ln.d; }, hlClass: "gm-hov-l",
        click: function (ln) { api.selectGrid("line", gridSel?.index === ln.index ? -1 : ln.index); }
      });
    }
    api.selectGrid = function (type, index) {
      const data = root.GFGridDataHU;
      const line = type === "line" && data?.lines[index];
      const sub = type === "sub" && data?.subs[index];
      if (gridSub) {
        gridSub.node.classList.remove("gm-active");
        gridSub.node.setAttribute("aria-pressed","false");
      }
      gridSub = gridSel = null;
      let detail = null;
      if (gridOn && line && !lvlOff[line.k]) {
        gridSel = {index, k:line.k};
        detail = {type, line, index};
      } else if (gridOn && sub && !lvlOff[sub[2]]) {
        const node = subEls[index].parentNode;
        gridSub = {node, k:sub[2]};
        node.classList.add("gm-active");
        node.setAttribute("aria-pressed","true");
        detail = {type, sub, index};
      }
      SEL_PATH.setAttribute("d", gridSel ? line.d : "");
      SEL_PATH.style.display = gridSel ? "" : "none";
      host.dispatchEvent(new CustomEvent("gm:select", {detail}));
    };
    api.clearSelection = function () { api.selectGrid(null, -1); hideTip(); };
    api.setEurope = function () { return loadScript("assets/gfgrid-eu.js").then(drawEurope).catch(function () {}); };
    api.setGrid = function (on) {
      gridOn = !!on; L.grid.style.display = gridOn ? "" : "none"; host.classList.toggle("gm-grid-on", gridOn);
      if (!gridOn) { api.clearSelection(); return Promise.resolve(); }
      var jobs = [loadScript("assets/gfgrid-hu.js").then(drawHU).catch(function () {})];
      if (world) jobs.push(api.setEurope().then(function () { return loadScript("assets/gfgrid-eu.js"); }));
      return Promise.all(jobs);
    };
    var lvlOff = {};
    api.setGridLevel = function (k, on) { lvlOff[k] = !on; svg.classList.toggle("gm-gh-" + k, !on); if (!on && (gridSel?.k === k || gridSub?.k === k)) api.clearSelection(); };
    api.highlightGrid = function (k) {
      GRID_K.forEach(function (c) { svg.classList.remove("gm-hl-" + c); }); svg.classList.toggle("gm-hl", !!k);
      if (k) svg.classList.add("gm-hl-" + k);
    };
    var GRID_K = M.GRID_CLASSES.map(function (c) { return c.k; });
    // ---- általános mutató (hover) és kattintás: bármely réteg regisztrálhat találati tesztet (nincs külön DOM-elem minden vezetékhez)
    // item: {pri, r (px), on(): aktív-e, test(x, y, k) -> {d (px), data} | null, html(data), hl(data) -> path d | null, click(data, ev)}
    var hov = [], hovCur = null, hlEl = el("path", { class: "gm-hov", "vector-effect": "non-scaling-stroke", d: "" }, L.pins), downAt = null;
    hlEl.style.display = "none";
    function toVb(cx, cy) { var m = vp.getScreenCTM(); if (!m) return null; var pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy; var q = pt.matrixTransform(m.inverse()); return [q.x, q.y]; }
    api.vp = vp; api.toVb = toVb; api.unproject = function (x, y) { return M.unproject(x, y, D); };
    api.addHover = function (item) { hov.push(item); hov.sort(function (a, b) { return (b.pri || 0) - (a.pri || 0); }); return item; };
    api.removeHover = function (tag) { hov = hov.filter(function (h) { return h.tag !== tag; }); hoverOff(); };
    function pick(cx, cy) {
      var q = toVb(cx, cy); if (!q) return null; var k = pxScale() / Z.k, best = null;
      for (var i = 0; i < hov.length; i++) {
        var h = hov[i]; if (h.on && !h.on()) continue;
        var r = h.test(q[0], q[1], k); if (!r || r.d > (h.r == null ? 8 : h.r)) continue;
        var sc = (h.pri || 0) * 1000 - r.d; if (!best || sc > best.sc) best = { h: h, r: r, sc: sc, q: q };
      }
      return best;
    }
    function hoverOff() { if (hovCur && hovCur.h.leave) hovCur.h.leave(hovCur.r.data); hovCur = null; hlEl.style.display = "none"; hideTip(); host.classList.remove("gm-hov-on"); }
    function hoverShow(b, e) {
      hovCur = b; var html = b.h.html ? b.h.html(b.r.data, b.q) : "";
      if (html) showTip(html, e.clientX, e.clientY);
      var d = b.h.hl ? b.h.hl(b.r.data) : null;
      if (d) { hlEl.setAttribute("d", d); hlEl.style.display = ""; hlEl.setAttribute("class", "gm-hov" + (b.h.hlClass ? " " + b.h.hlClass : "")); } else hlEl.style.display = "none";
      host.classList.toggle("gm-hov-on", !!b.h.click);
    }
    svg.addEventListener("pointermove", function (e) {
      if (e.pointerType === "touch" || !hov.length) return;
      if (e.buttons && downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 4) { hoverOff(); return; }
      if (e.target.closest && e.target.closest(".gm-own")) { if (hovCur && hovCur.h.leave) hovCur.h.leave(hovCur.r.data); hovCur = null; hlEl.style.display = "none"; host.classList.remove("gm-hov-on"); return; }   // a saját tippet kezelő elem (nyíl, jelölő, vezeték): az ország-tipp nem írja felül
      if (e.target.closest && e.target.closest(".gm-p, .gm-sub, .gm-zoom")) { if (hovCur && hovCur.h.leave) hovCur.h.leave(hovCur.r.data); hovCur = null; hlEl.style.display = "none"; host.classList.remove("gm-hov-on"); return; }   // a jel saját tippje marad (a mozgás nem oltja el)
      var b = pick(e.clientX, e.clientY); if (!b) { hoverOff(); return; }
      if (hovCur && hovCur.h === b.h && b.h.same && b.h.same(hovCur.r.data, b.r.data)) { if (b.h.html) showTip(b.h.html(b.r.data, b.q), e.clientX, e.clientY); hovCur.q = b.q; return; }
      hoverOff(); hoverShow(b, e);
    });
    svg.addEventListener("pointerleave", hoverOff);
    svg.addEventListener("pointerdown", function (e) { downAt = [e.clientX, e.clientY]; });
    svg.addEventListener("click", function (e) {
      if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 4) return;
      if (e.target.closest && e.target.closest(".gm-p, .gm-sub, .gm-zoom, .gm-own")) return;
      var b = pick(e.clientX, e.clientY); if (!b) return;
      if (b.h.click) b.h.click(b.r.data, e, b.q);
      else if (b.h.html) { showTip(b.h.html(b.r.data, b.q), e.clientX, e.clientY); clearTimeout(api._tt); api._tt = setTimeout(hideTip, 3500); }   // érintésnél nincs hover: koppintásra rövid időre megjelenik
    });
    // országok: a mutató alatti ország (Magyarország, szomszédok, Európa-nézetben a többi is)
    var ctryRings = {};
    function ringsOf(key, d) { return ctryRings[key] || (ctryRings[key] = M.parsePath(d)); }
    function boundsOf(rings) { var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; rings.forEach(function (r) { r.forEach(function (p) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }); }); return [x0, y0, x1, y1]; }
    var ctryB = {};
    function countryAt(x, y) {
      var cands = [["HU", D.hu, "Magyarország"]];
      Object.keys(D.countries).forEach(function (k) { cands.push([k, D.countries[k].d, D.countries[k].name || k]); });
      var E = window.GFGridDataEU; if (E && host.classList.contains("gm-has-eu")) Object.keys(E.countries).forEach(function (k) { if (k !== "HU" && !D.countries[k]) cands.push([k, E.countries[k].d, E.countries[k].n || k]); });
      for (var i = 0; i < cands.length; i++) {
        var c = cands[i], rg = ringsOf("c:" + c[0], c[1]); var b = ctryB[c[0]] || (ctryB[c[0]] = boundsOf(rg));
        if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
        if (M.inside(rg, x, y)) return { iso: c[0], name: c[2], d: c[1] };
      }
      return null;
    }
    api.countryAt = countryAt;
    // opts: {html(iso, name, q) -> HTML, click(iso, name), pri}
    api.setCountryHover = function (o) {
      api.removeHover("country");
      if (!o) return;
      api.addHover({ tag: "country", pri: o.pri || 0, r: 1e9, on: o.on,
        test: function (x, y) { var c = countryAt(x, y); return c ? { d: 0, data: c } : null; },
        same: function (a, b) { return a.iso === b.iso; },
        html: function (c, q) { return o.html ? o.html(c.iso, c.name, q) : "<b>" + esc(c.name) + "</b>"; },
        hl: function (c) { return c.d; }, hlClass: "gm-hov-c", click: o.click ? function (c) { o.click(c.iso, c.name); } : null });
    };
    api.europe = europe; api.goTo = goTo;
    if (world) api.setEurope();          // az országhatárok az Európa-nézethez kellenek, a vezetékek a hálózat-réteggel jönnek
    listeners.push(function () { if (world && Z.k < 0.95 && gridOn) loadScript("assets/gfgrid-eu.js").then(drawEurope); });
    listeners.push(function () { var s = pxScale() / Z.k; subEls.forEach(function (g) { g.setAttribute("transform", "scale(" + s.toFixed(4) + ")"); }); });
    rescale();
    return api;
  };

  root.GFMap = M;
  if (typeof module !== "undefined" && module.exports) module.exports = M;
})(typeof window !== "undefined" ? window : globalThis);
