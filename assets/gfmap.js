/* GridFlow Analytics – hazai vezénylőtábla-térkép (GFMap).
   Klasszikus szkript; a gfmap-hu.js térképadatára (Natural Earth, közkincs) épül. Nincs külső kérés.
   A térkép vetítése (Lambert-féle kúpvetület) azonos a scripts/build_map.py-ban használttal, ezért a szélesség/hosszúság
   pontosan a térképre vetíthető.

   Elvek: egyetlen grafikai nyelv (vékony vonal, kevés szín); az erőműjel alakja és színe a típust, kitöltése az állapotot mutatja
   (teli: termel, üres gyűrű: 0 MW, halvány: csak beépített teljesítmény ismert); az állapotot mindig szöveg is kíséri.
   A tiszta részek (project, radius, shapePath, entry, flowSpeed) böngésző nélkül is tesztelhetők (tests/test_gfmap.js). */
(function (root) {
  "use strict";
  var NS = "http://www.w3.org/2000/svg", M = {};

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
    return '<ul class="gm-grid-legend" aria-label="Átviteli hálózat: feszültségszintek">' + M.GRID_CLASSES.map(function (c) { return '<li class="l-' + c.k + '" data-k="' + c.k + '" title="' + esc(c.note) + '" tabindex="0"><i aria-hidden="true"></i>' + esc(c.label) + "</li>"; }).join("") + "</ul>" +
      '<p class="gm-grid-src">Magyarország vezetékei: © OpenStreetMap-közreműködők (ODbL). Külföld: nem hivatalos ENTSO-E térkép-kivonat (GridKit, 2022. március), a feszültség a sáv alsó határa, a vonalvezetés vázlatos. Csak a 110 kV feletti átviteli és nagyfeszültségű hálózat; a vezetékek terhelését nem mutatjuk.</p>';
  };
  M.bindGridLegend = function (map, ul) {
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
    ["europe", "land", "water", "borders", "grid", "labels", "flows", "plants", "pins"].forEach(function (n) { L[n] = el("g", { class: "gm-l gm-l-" + n }, vp); });

    // alap: szomszédos országok, Magyarország, megyék, vizek, városok
    var hu = M.parsePath(D.hu);
    Object.keys(D.countries).forEach(function (k) { el("path", { d: D.countries[k].d, class: "gm-nb", "data-c": k }, L.land); });
    el("path", { d: D.hu, class: "gm-hu", "data-c": "HU" }, L.land);
    if (opts.counties !== false) D.counties.forEach(function (c) { el("path", { d: c.d, class: "gm-county" }, L.borders); });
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
      if (e.target.closest && e.target.closest(".gm-p")) return;
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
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
    svg.addEventListener("pointerup", endDrag); svg.addEventListener("pointercancel", endDrag);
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
    if (root.ResizeObserver) new ResizeObserver(rescale).observe(host); else root.addEventListener("resize", rescale);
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
      (H.subs || []).forEach(function (s) {
        var g = el("g", { class: "gm-sub gm-sg-" + s[2], transform: "translate(" + s[0] + "," + s[1] + ")" }, L.grid), inner = el("g", {}, g);
        el("circle", { r: 2.6, class: "gm-sub-c" }, inner); subEls.push(inner);
        g.addEventListener("pointerenter", function (e) { var cl = M.GRID_CLASSES.filter(function (c) { return c.k === s[2]; })[0]; showTip("<b>" + esc(s[3] || "Alállomás") + '</b><span class="t2">alállomás, ' + esc(cl ? cl.label : "") + "</span>", e.clientX, e.clientY); });
        g.addEventListener("pointerleave", hideTip);
      });
      rescale();
    }
    api.setEurope = function () { return loadScript("assets/gfgrid-eu.js").then(drawEurope).catch(function () {}); };
    api.setGrid = function (on) {
      gridOn = !!on; L.grid.style.display = gridOn ? "" : "none"; host.classList.toggle("gm-grid-on", gridOn);
      if (!gridOn) return Promise.resolve();
      var jobs = [loadScript("assets/gfgrid-hu.js").then(drawHU).catch(function () {})];
      if (world) jobs.push(api.setEurope().then(function () { return loadScript("assets/gfgrid-eu.js"); }));
      return Promise.all(jobs);
    };
    api.highlightGrid = function (k) {
      GRID_K.forEach(function (c) { svg.classList.remove("gm-hl-" + c); }); svg.classList.toggle("gm-hl", !!k);
      if (k) svg.classList.add("gm-hl-" + k);
    };
    var GRID_K = M.GRID_CLASSES.map(function (c) { return c.k; });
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
