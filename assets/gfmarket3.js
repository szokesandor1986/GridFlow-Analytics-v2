/* GridFlow Analytics – Piac fejezet (GFMarket3): az európai day-ahead villamosenergia-árak országonként, óránkénti animációval,
   az ár-különbség Magyarországhoz képest és a határkeresztező áramlások nyilakkal. A színezés, a zóna→ország összerendelés, az áramlások
   összegzése és az időpont-keresés tiszta függvény (tests/test_gfmarket3.js); semmit nem találunk ki: ahol nincs adat, „nincs adat" áll.
   Adat: europe.json (ENTSO-E Transparency Platform, a gyűjtő a collector.py). A nem euróban közölt árak (UA) kimaradnak. */
(function (root) {
  "use strict";
  var P = {};
  function num(v) { return v != null && isFinite(v); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  const tr = (hu, en) => root.GFI18n?.language === "en" ? en : hu;
  const translate = text => root.GFI18n?.t?.(text) ?? text;
  const locale = () => tr("hu-HU", "en-GB");
  var NFs = {};
  function f(v, d) {
    if (!num(v)) return "–";
    d = d || 0;
    const loc = locale(), key = loc + ":" + d;
    return (NFs[key] || (NFs[key] = new Intl.NumberFormat(loc,
      { minimumFractionDigits: d, maximumFractionDigits: d }))).format(v);
  }

  // ------------------------------------------------------------------ tiszta függvények
  // Az ország (ISO-2) és az ENTSO-E ajánlati zónák kapcsolata. A tőzsdei zóna nem mindig ország: Németország–Luxemburg egy zóna,
  // Olaszország, Norvégia, Svédország és Dánia több zónára oszlik. Ahol egy országhoz több zóna tartozik, a zónák egyszerű átlagát mutatjuk (és ezt kiírjuk).
  var SUBZONES = { IT: ["IT_NORD", "IT_CNOR", "IT_CSUD", "IT_SUD", "IT_CALA", "IT_SICI", "IT_SARD"], NO: ["NO_1", "NO_2", "NO_3", "NO_4", "NO_5"], SE: ["SE_1", "SE_2", "SE_3", "SE_4"], DK: ["DK_1", "DK_2"] };
  P.SUBZONES = SUBZONES;
  P.countryOf = function (zone) {
    if (zone === "DE_LU") return "DE";
    var m = /^([A-Z]{2})_/.exec(zone); return m ? m[1] : zone;
  };
  // Az i. órához tartozó ár egy országra: {v, n, of, zone}: v az érték, n a figyelembe vett zónák száma, of az ország összes zónája, zone az egyetlen zóna kódja.
  P.priceAt = function (E, country, i) {
    if (!E || !E.zones || i == null || i < 0) return null;
    var Z = E.zones, direct = country === "DE" || country === "LU" ? "DE_LU" : country;
    if (Z[direct] && num(Z[direct][i])) return { v: Z[direct][i], n: 1, of: 1, zone: direct };
    var subs = (SUBZONES[country] || []).filter(function (z) { return Z[z]; });
    if (!subs.length) return null;
    var vals = subs.map(function (z) { return Z[z][i]; }).filter(num);
    if (!vals.length) return null;
    return { v: vals.reduce(function (a, b) { return a + b; }, 0) / vals.length, n: vals.length, of: subs.length, zone: vals.length === 1 ? subs[0] : null };
  };
  // Az országok listája, amelyekhez van ár (ISO-2).
  P.countries = function (E) {
    var s = {}; Object.keys(E.zones || {}).forEach(function (z) { s[z === "DE_LU" ? "DE" : P.countryOf(z)] = 1; if (z === "DE_LU") s.LU = 1; });
    return Object.keys(s);
  };
  // Az ts (növekvő ISO-időpontok) listában a legutolsó nem későbbi elem indexe; az első elem előtt vagy üres listánál -1.
  P.idxOfTs = function (ts, ms) {
    if (!ts || !ts.length || ms < Date.parse(ts[0])) return -1;
    var lo = 0, hi = ts.length - 1; if (ms >= Date.parse(ts[hi])) return hi;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (Date.parse(ts[m]) <= ms) lo = m; else hi = m; }
    return lo;
  };
  // Árszínskála (€/MWh): negatív ár zöldeskék, a nulla közeli sötét, a magas ár borostyán, majd téglavörös. Világos témán halványabb alap.
  var RAMP = {
    dark: [[-60, [46, 118, 122]], [0, [30, 44, 56]], [60, [52, 84, 110]], [110, [112, 128, 138]], [160, [176, 150, 96]], [240, [196, 106, 72]], [360, [168, 64, 60]]],
    light: [[-60, [90, 170, 170]], [0, [226, 232, 238]], [60, [170, 192, 214]], [110, [200, 205, 205]], [160, [226, 196, 130]], [240, [220, 140, 100]], [360, [184, 80, 72]]]
  };
  P.RAMP = RAMP;
  function lerp(st, p) {
    if (p <= st[0][0]) return st[0][1].slice();
    for (var i = 1; i < st.length; i++) if (p <= st[i][0]) { var a = st[i - 1], b = st[i], t = (p - a[0]) / (b[0] - a[0]); return [0, 1, 2].map(function (k) { return Math.round(a[1][k] + (b[1][k] - a[1][k]) * t); }); }
    return st[st.length - 1][1].slice();
  }
  P.priceColor = function (v, theme) { return num(v) ? lerp(RAMP[theme === "light" ? "light" : "dark"], v) : null; };
  // Eltérés a magyar ártól: a drágább zóna téglavörös, az olcsóbb kék; a négyzetgyökös skála a kis eltéréseket is mutatja (±120 €/MWh-nál telít).
  var DRAMP = { dark: { neg: [58, 112, 168], zero: [38, 50, 62], pos: [200, 108, 72] }, light: { neg: [96, 140, 196], zero: [232, 236, 240], pos: [214, 128, 92] } };
  P.deltaColor = function (d, theme) {
    if (!num(d)) return null; var r = DRAMP[theme === "light" ? "light" : "dark"], t = Math.sqrt(Math.min(1, Math.abs(d) / 120)), to = d < 0 ? r.neg : r.pos;
    return [0, 1, 2].map(function (k) { return Math.round(r.zero[k] + (to[k] - r.zero[k]) * t); });
  };
  P.css = function (c) { return c ? "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")" : ""; };
  // A nettó áramlás összegzése országpárokra az i. órában. A pairs elemei {a, b, mw[]} (az a→b irány pozitív); az országon belüli párok (pl. NO_1–NO_2) kimaradnak,
  // az azonos országpár több zónapárja összeadódik. Eredmény: [{from, to, mw}] (mw > 0, a from → to irányban), csökkenő mw szerint; minMw alatti áramlás kimarad.
  P.aggregateFlows = function (pairs, i, minMw) {
    var acc = {}; minMw = minMw == null ? 1 : minMw;
    (pairs || []).forEach(function (p) {
      var ca = P.countryOf(p.a), cb = P.countryOf(p.b), v = p.mw && p.mw[i]; if (ca === cb || !num(v)) return;
      var flip = ca > cb, k = flip ? cb + ">" + ca : ca + ">" + cb; acc[k] = (acc[k] || 0) + (flip ? -v : v);
    });
    return Object.keys(acc).map(function (k) { var c = k.split(">"), v = acc[k]; return v >= 0 ? { from: c[0], to: c[1], mw: v } : { from: c[1], to: c[0], mw: -v }; })
      .filter(function (r) { return r.mw >= minMw; }).sort(function (x, y) { return y.mw - x.mw; });
  };
  // A nyíl vastagsága (képpont): négyzetgyökös skála, hogy a kisebb áramlások is látszanak.
  // Minél nagyobb az áramlás, annál sűrűbben „fut” a szaggatás (2,4 s … 0,9 s körönként): a mozgás is a teljesítményt mutatja.
  P.flowSpeed = function (mw, vmax) { var r = num(mw) && vmax > 0 ? Math.sqrt(Math.max(0, mw) / vmax) : 0; return 2.4 - 1.5 * r; };
  P.arrowWidth = function (mw, vmax) { var r = num(mw) && vmax > 0 ? Math.sqrt(Math.max(0, mw) / vmax) : 0; return 1.2 + 4.8 * r; };
  // Az áramlás-időtengely (flow_ts) indexe a piaci időponthoz (az ár-időtengely i. eleméhez).
  P.flowIdx = function (E, i) { return !E || !E.ts || i < 0 || !E.flow_ts ? -1 : (function () { var j = P.idxOfTs(E.flow_ts, Date.parse(E.ts[i])); return j >= 0 && E.flow_ts[j] === E.ts[i] ? j : -1; })(); };
  // Az utolsó óra (az ár-időtengelyen), amelyre a határáramlások legalább fele megvan. A fizikai áramlás mért adat: a legfrissebb órákra gyakran még hiányos,
  // a másnapi (előre kialkudott) órákra pedig egyáltalán nincs. Ha nincs ilyen óra: -1.
  P.lastFlowIdx = function (E) {
    var pairs = E && Array.isArray(E.flows) ? E.flows : [], ft = E && E.flow_ts; if (!pairs.length || !ft || !ft.length) return -1;
    for (var k = ft.length - 1; k >= 0; k--) {
      var c = 0; pairs.forEach(function (p) { if (p.mw && num(p.mw[k])) c++; });
      if (c >= pairs.length / 2) { var j = E.ts ? E.ts.indexOf(ft[k]) : -1; return j; }
    }
    return -1;
  };
  // Rangsor az i. órában: az országok ár szerint csökkenően, ár nélküliek nincsenek benne.
  P.rank = function (E, i) {
    return P.countries(E).map(function (c) { var p = P.priceAt(E, c, i); return p ? { c: c, v: p.v, n: p.n, of: p.of } : null; }).filter(Boolean).sort(function (a, b) { return b.v - a.v; });
  };
  // Egyszerű statisztika egy zóna napi (24 órás) görbéjéhez: legolcsóbb és legdrágább óra index szerint (null-ok kihagyva).
  P.extremes = function (vals, i0, i1) {
    var lo = null, hi = null; for (var i = i0; i <= i1 && i < vals.length; i++) { if (!num(vals[i])) continue; if (lo == null || vals[i] < vals[lo]) lo = i; if (hi == null || vals[i] > vals[hi]) hi = i; }
    return { lo: lo, hi: hi };
  };
  // Budapesti helyi idő szöveggel. A fixed formátum a tesztelhetőség miatt Intl-alapú, de a zónát kimondottan megadjuk.
  var DT = typeof Intl !== "undefined" ? new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : null;
  var HM = typeof Intl !== "undefined" ? new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", hour: "2-digit", minute: "2-digit", hour12: false }) : null;
  var DAY = typeof Intl !== "undefined" ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Budapest", year: "numeric", month: "2-digit", day: "2-digit" }) : null;
  P.whenLabel = function (iso) { return DT ? DT.format(new Date(iso)) : iso; };
  P.hourLabel = function (iso) { return HM ? HM.format(new Date(iso)) : iso; };
  P.dayKey = function (iso) { return DAY ? DAY.format(new Date(iso)) : String(iso).slice(0, 10); };
  P.dayStarts = function (ts) { var out = [], prev = null; ts.forEach(function (t, i) { var k = P.dayKey(t); if (k !== prev) { out.push({ i: i, key: k }); prev = k; } }); return out; };

  // Országok jellemző pontja (szélesség, hosszúság): az áramlás-nyilak végpontjai és a feliratok helye. Nem pontos földrajzi középpont,
  // hanem a szárazföldi, a hálózat szempontjából jellemző hely (pl. Norvégia: a dél, ahol a kábelek indulnak).
  P.ANCHOR = {
    HU: [47.2, 19.4], AT: [47.5, 14.3], SK: [48.7, 19.5], RO: [45.9, 24.9], HR: [45.3, 16.3], SI: [46.1, 14.8], RS: [44.0, 20.8], CZ: [49.8, 15.5], DE: [51.0, 10.3], PL: [52.0, 19.4],
    BG: [42.7, 25.2], IT: [44.0, 11.5], FR: [46.8, 2.5], CH: [46.8, 8.2], NL: [52.2, 5.5], BE: [50.6, 4.6], ES: [40.2, -3.7], GR: [39.4, 22.0], PT: [39.5, -8.0], DK: [55.9, 9.5],
    NO: [60.3, 8.6], SE: [59.6, 15.0], FI: [62.6, 26.0], EE: [58.7, 25.5], LV: [56.9, 24.9], LT: [55.3, 23.9], IE: [53.2, -8.0], BA: [44.2, 17.9], ME: [42.8, 19.3], MK: [41.6, 21.7],
    AL: [41.1, 20.0], XK: [42.6, 20.9], MD: [47.2, 28.5], UA: [49.0, 31.5], TR: [39.5, 32.5], MT: [35.9, 14.4], CY: [35.0, 33.2], GE: [42.2, 43.5], GB: [53.0, -1.6], BY: [53.6, 27.9], IS: [64.8, -18.5], LU: [49.8, 6.1]
  };

  // ------------------------------------------------------------------ nézet
  var TABS = [["price", "Ár", "Price"], ["delta", "Különbség a magyar ártól", "Difference from HU price"], ["flow", "Áramlás", "Physical flow"]];
  var HELP = {
    price: ["Az ország színe a kiválasztott piaci időszak másnapi aukciós árát mutatja.",
      "Country colours show the day-ahead auction prices for the selected interval."],
    delta: ["A szín az adott ország és Magyarország ára közötti különbséget mutatja. A fizikai áramlást és a piaci kapacitáskorlátokat külön adatokból lehet megállapítani.",
      "Colours show the price difference relative to Hungary. Physical flows and market constraints require separate data."],
    flow: ["A nyíl iránya és vastagsága a közölt nettó fizikai határáramlást mutatja MW-ban. Az árnézet külön adatforrási mutatót jelenít meg.",
      "Arrow direction and width show reported net physical flow in MW. The price view displays a separate metric."]
  };
  P.mount = function (host) {
    var demo = /[?&]demo\b/.test(location.search);
    return root.GF.getJson(demo ? "demo-europe.json" : "europe.json").catch(function () { return null; }).then(function (E) {
      if (!E || !E.ts || !E.ts.length || !E.zones || !E.zones.HU) return false;
      build(host, E, demo); return true;
    });
  };

  function build(host, E, demo) {
    var M = root.GFMap, ts = E.ts, n = ts.length, names = E.names || {}, pairs = Array.isArray(E.flows) ? E.flows : [];
    var nowMs = demo && E.generated_utc ? Date.parse(E.generated_utc) : Date.now(), i0 = P.idxOfTs(ts, nowMs); if (i0 < 0) i0 = 0;
    var st = { tab: "price", i: i0, sel: "HU", playing: false, now: i0 };
    var theme = function () { return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark"; };
    var cname = function (c) { return translate(c === "DE" ? "Németország" : c === "IT" ? "Olaszország" : c === "LU" ? "Luxemburg" : (names[c] || c)); };
    const dtEn = new Intl.DateTimeFormat("en-GB", {timeZone:"Europe/Budapest",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    const when = iso => tr(P.whenLabel(iso), dtEn.format(new Date(iso)));
    const priceDelta = d => Math.abs(d) < 0.5 ? tr("közel azonos a magyar árral", "close to the HU price") :
      f(Math.abs(d), 0) + " €/MWh " + (d < 0 ? tr("értékkel alacsonyabb a magyar árnál", "below the HU price") :
        tr("értékkel magasabb a magyar árnál", "above the HU price"));
    const zoneMean = p => p.n > 1 || p.of > 1 ? " · " + p.n + "/" + p.of +
      tr(" zóna átlaga"," zones included in mean") : "";
    var hasFlows = pairs.length > 0 && Array.isArray(E.flow_ts) && E.flow_ts.length > 0;
    var tabs = TABS.filter(function (t) { return t[0] !== "flow" || hasFlows; });
    host.innerHTML =
      '<div class="wx mk">' +
      '<div class="panel wx-main"><div class="wx-bar"><div class="wx-seg" role="group" aria-label="Térképnézet">' + tabs.map(function (t, k) { return '<button type="button" data-t="' + t[0] + '" aria-pressed="' + (k === 0) + '">' + tr(t[1],t[2]) + '</button>'; }).join("") + '</div><label class="wx-chk" id="pmOnlyW" hidden><input type="checkbox" id="pmOnly"> <span class="pm-only-label">Csak a magyar határok</span></label></div>' +
      '<div class="wx-mapbox"><div id="pmMap"></div><div class="wx-legend" id="pmLegend" aria-hidden="true"></div>' + (demo ? '<span class="wx-demo">demo adat</span>' : "") + '</div>' +
      '<div class="wx-time"><button type="button" class="wx-play" id="pmPlay" aria-label="Lejátszás">▶</button><div class="wx-chart" id="pmChart"></div><div class="wx-when"><b id="pmWhen"></b><small id="pmKind"></small></div></div>' +
      '<input type="range" class="wx-range" id="pmRange" min="0" max="' + (n - 1) + '" step="1" value="' + st.i + '" aria-label="Időpont">' +
      '<p class="wx-help" id="pmHelp"></p></div>' +
      '<aside class="wx-side"><section class="panel mk-sel" id="pmSel" aria-live="polite"></section><section class="panel mk-rank" id="pmRank"></section></aside></div>' +
      '<p class="wx-src" id="pmSrc"></p>';
    var $ = function (s) { return host.querySelector(s); };
    var map = M.create($("#pmMap"), { cities: false, counties: false, rivers: false, world: true, label: "Európa day-ahead villamosenergia-árai és határkeresztező áramlásai" });
    map.setGrid(false);
    var euReady = map.setEurope(), anchor = {}, flowG = null, labG = null;
    Object.keys(P.ANCHOR).forEach(function (c) { anchor[c] = map.project(P.ANCHOR[c][0], P.ANCHOR[c][1]); });
    var priced = P.countries(E);

    // ---- térkép: országok színezése az aktuális órára és nézetre
    function paint() {
      var th = theme(), hu = P.priceAt(E, "HU", st.i);
      map.svg.querySelectorAll("path[data-c]").forEach(function (p) {
        var c = p.getAttribute("data-c"), pr = P.priceAt(E, c, st.i), col = "";
        if (pr) {
          if (st.tab === "price") col = P.css(P.priceColor(pr.v, th));
          else if (st.tab === "delta") col = hu ? P.css(P.deltaColor(pr.v - hu.v, th)) : "";
          else col = P.css(P.priceColor(pr.v, th)).replace("rgb", "rgba").replace(")", ",.34)");
        }
        p.style.fill = col; p.classList.toggle("mk-sel", c === st.sel); p.classList.toggle("mk-hu", c === "HU");
      });
    }
    function tipHtml(c, nm) {
      var p = P.priceAt(E, c, st.i), hu = P.priceAt(E, "HU", st.i), h = "<b>" + esc(cname(c) || nm) + "</b>";
      if (!p) return h + '<span class="t3">' + (c === "UA" ? tr("Ukrán ár hrivnyában, az eurós összevetésből kihagyva","Ukrainian price in hryvnia, excluded from the euro comparison") : tr("Nincs day-ahead ár ehhez az országhoz","No day-ahead price available for this country")) + "</span>";
      h += '<span class="t2">' + tr("day-ahead ár","day-ahead price") + ': <b>' + f(p.v, 1) + " €/MWh</b></span>";
      if (c !== "HU" && hu) { var d = p.v - hu.v; h += '<span class="t3">' + priceDelta(d) + "</span>"; }
      if (zoneMean(p)) h += '<span class="t3">' + esc(zoneMean(p).slice(3)) + "</span>";
      return h + '<span class="t3">' + esc(when(ts[st.i])) + "</span>";
    }
    map.setCountryHover({ html: tipHtml, click: function (c) { if (P.priceAt(E, c, st.i) || priced.indexOf(c) >= 0) { st.sel = c; update(); } } });

    // ---- ország-feliratok (az ár számmal; a kis országoknál elhagyjuk, hogy ne ütközzenek)
    var TINY = { MT: 1, CY: 1, LU: 1, ME: 1, XK: 1, AL: 1, MK: 1, BA: 1, MD: 1, GE: 1, IS: 1, BY: 1, UA: 1 };
    function drawLabels() {
      if (labG) { labG.remove(); labG = null; } map.clearFixed(); if (st.tab === "flow") return;
      labG = map.el("g", { class: "mk-labs" }, map.layers.pins);
      priced.forEach(function (c) {
        if (TINY[c] || !anchor[c]) return; var pr = P.priceAt(E, c, st.i); if (!pr) return;
        var d = st.tab === "delta" && c !== "HU", hu = P.priceAt(E, "HU", st.i), val = d ? (hu ? pr.v - hu.v : null) : pr.v;
        var g = map.el("g", { transform: "translate(" + anchor[c][0].toFixed(1) + "," + anchor[c][1].toFixed(1) + ")", "pointer-events": "none" }, labG), inner = map.el("g", {}, g);
        var t = map.el("text", { x: 0, y: 0, "text-anchor": "middle", class: "mk-v" + (c === "HU" ? " hu" : "") }, inner); t.textContent = !num(val) ? "–" : d ? (val > 0 ? "+" : val < 0 ? "−" : "") + f(Math.abs(val), 0) : f(val, 0);
        var s = map.el("text", { x: 0, y: c === "HU" ? 15 : 12, "text-anchor": "middle", class: "mk-n" }, inner); s.textContent = c;
        map.addFixed(inner); inner.setAttribute("data-c", c);
      });
      declutter();
    }
    // Átfedő feliratok elrejtése (a magyar felirat előbb, utána a lista sorrendje); nagyításkor több fér ki, ezért újraszámoljuk.
    function declutter() {
      if (!labG) return; var els = [].slice.call(labG.querySelectorAll("g > g[data-c]")), kept = [];
      els.forEach(function (e) { e.style.display = ""; });
      els.sort(function (a, b) { return (b.getAttribute("data-c") === "HU") - (a.getAttribute("data-c") === "HU"); });
      els.forEach(function (e) {
        var r = e.getBoundingClientRect(); if (!r.width) return; var pad = 3;
        var hit = kept.some(function (k) { return !(r.right + pad < k.left || r.left - pad > k.right || r.bottom + pad < k.top || r.top - pad > k.bottom); });
        if (hit) e.style.display = "none"; else kept.push(r);
      });
    }
    var dcT = null; function declutterSoon() { clearTimeout(dcT); dcT = setTimeout(function () { declutter(); setTimeout(declutter, 650); }, 90); }
    ["wheel", "click", "dblclick", "pointerup"].forEach(function (ev) { map.svg.addEventListener(ev, declutterSoon); });
    if (host.addEventListener) host.addEventListener("click", declutterSoon);

    // ---- áramlás-nyilak
    function drawFlows() {
      if (flowG) { flowG.remove(); flowG = null; } if (st.tab !== "flow") return;
      var fi = P.flowIdx(E, st.i); flowG = map.el("g", { class: "mk-flows" }, map.layers.flows);
      if (fi < 0) return;
      var rows = P.aggregateFlows(pairs, fi, 80).filter(function (r) { return anchor[r.from] && anchor[r.to] && (!st.huOnly || r.from === "HU" || r.to === "HU"); }), vmax = rows.length ? rows[0].mw : 1;
      rows.forEach(function (r) {
        var a = anchor[r.from], b = anchor[r.to], w = P.arrowWidth(r.mw, vmax), hu = r.from === "HU" || r.to === "HU";
        var g = map.el("g", { class: "mk-arrow" + (hu ? " hu" : "") }, flowG);
        map.el("line", { x1: a[0].toFixed(1), y1: a[1].toFixed(1), x2: b[0].toFixed(1), y2: b[1].toFixed(1), "stroke-width": w.toFixed(1), class: "ln", "vector-effect": "non-scaling-stroke", style: "animation-duration:" + P.flowSpeed(r.mw, vmax).toFixed(2) + "s" }, g);
        var hit = map.el("line", { x1: a[0].toFixed(1), y1: a[1].toFixed(1), x2: b[0].toFixed(1), y2: b[1].toFixed(1), "stroke-width": 14, class: "hit gm-own", "vector-effect": "non-scaling-stroke" }, g);
        var ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        var hg = map.el("g", { transform: "translate(" + mid[0].toFixed(1) + "," + mid[1].toFixed(1) + ")", "pointer-events": "none" }, g), hi = map.el("g", {}, hg);
        map.el("path", { d: "M" + (4 + w * 0.5).toFixed(1) + " 0L" + (-3 - w * 0.4).toFixed(1) + " " + (-3 - w * 0.6).toFixed(1) + "L" + (-3 - w * 0.4).toFixed(1) + " " + (3 + w * 0.6).toFixed(1) + "Z", class: "hd", transform: "rotate(" + ang.toFixed(1) + ")" }, hi);
        map.addFixed(hi);
        var show = function (e) { map.tip.show("<b>" + esc(cname(r.from)) + " → " + esc(cname(r.to)) + '</b><span class="t2"><b>' + f(r.mw, 0) + ' MW</b> ' + tr("nettó fizikai áramlás","net physical flow") + '</span><span class="t3">' + esc(when(ts[st.i])) + "</span>", e.clientX, e.clientY); };
        hit.addEventListener("pointerenter", show); hit.addEventListener("pointermove", show); hit.addEventListener("pointerleave", map.tip.hide);
      });
    }

    // ---- jelmagyarázat
    function legend() {
      var th = theme(), el = $("#pmLegend"), stops, ticks;
      if (st.tab === "delta") {
        stops = [-120, -60, 0, 60, 120].map(function (d, k) { return P.css(P.deltaColor(d, th)) + " " + (k * 25) + "%"; }).join(",");
        el.innerHTML = "<b>" + tr('Eltérés a magyar ártól (€/MWh)','Difference from HU price (€/MWh)') + "</b>" + '<span class="bar" style="background:linear-gradient(to right,' + stops + ')"></span><span class="ticks"><i>' + tr('olcsóbb −120','−120 below') + '</i><i>0</i><i>' + tr('+120 drágább','+120 above') + '</i></span>'; return;
      }
      if (st.tab === "flow") {
        el.innerHTML = "<b>" + tr("Nettó fizikai áramlás","Net physical flow") +
          '</b><span class="mk-lg"><i class="a"></i>' + tr("Áramlási irány","Flow direction") +
          '<i class="b"></i>' + tr("Magyar határ","Hungarian border") + "</span>";
        return;
      }
      var vs = [-60, 0, 60, 120, 180, 240, 360]; stops = vs.map(function (v, k) { return P.css(P.priceColor(v, th)) + " " + Math.round(k / (vs.length - 1) * 100) + "%"; }).join(",");
      el.innerHTML = "<b>" + tr('Day-ahead ár (€/MWh)','Day-ahead price (€/MWh)') + "</b>" + '<span class="bar" style="background:linear-gradient(to right,' + stops + ')"></span><span class="ticks"><i>−60</i><i>0</i><i>60</i><i>120</i><i>180</i><i>240</i><i>360</i></span>';
    }

    // ---- idősor: a kiválasztott ország és Magyarország ára
    var CW = 640, CH = 126, PL = 6, PR = 6, PT = 12, PB = 22, NS = "http://www.w3.org/2000/svg", chartHost = $("#pmChart"), ccur = null;
    function xOf(i) { return PL + (CW - PL - PR) * i / Math.max(1, n - 1); }
    function series(c) { return ts.map(function (_, i) { var p = P.priceAt(E, c, i); return p ? p.v : null; }); }
    function chart() {
      var sv = series(st.sel), hv = series("HU"), all = sv.concat(hv).filter(num), lo = Math.min(0, Math.min.apply(null, all)), hi = Math.max.apply(null, all.concat([10])), pad = (hi - lo) * 0.06; lo = lo < 0 ? lo - pad : 0; hi += pad;
      function yOf(v) { return PT + (CH - PT - PB) * (1 - (v - lo) / (hi - lo)); }
      function path(vals) { var d = "", pen = false; vals.forEach(function (v, i) { if (!num(v)) { pen = false; return; } d += (pen ? "L" : "M") + xOf(i).toFixed(1) + " " + yOf(v).toFixed(1); pen = true; }); return d; }
      var s = '<svg viewBox="0 0 ' + CW + " " + CH + '" class="wxc" role="img" aria-label="Day-ahead ár ' + esc(cname(st.sel)) + ' és Magyarország szerint">';
      P.dayStarts(ts).forEach(function (d, k) { var x = xOf(d.i); if (k > 0) s += '<line class="day" x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + PT + '" y2="' + (CH - PB) + '"/>'; s += '<text class="dl" x="' + (x + 4).toFixed(1) + '" y="' + (CH - 7) + '">' + esc(P.whenLabel(ts[d.i]).replace(/,?\s*\d\d:\d\d.*$/, "")) + "</text>"; });
      if (lo < 0) s += '<line class="zero" x1="' + PL + '" x2="' + (CW - PR) + '" y1="' + yOf(0).toFixed(1) + '" y2="' + yOf(0).toFixed(1) + '"/>';
      var nowX = xOf(st.now); s += '<line class="nowl" x1="' + nowX.toFixed(1) + '" x2="' + nowX.toFixed(1) + '" y1="' + PT + '" y2="' + (CH - PB) + '"/>';
      if (st.sel !== "HU") s += '<path class="pt ref" d="' + path(hv) + '"/>';
      s += '<path class="pt" d="' + path(sv) + '"/>';
      s += '<text class="yl" x="' + (CW - PR) + '" y="' + (PT + 8) + '" text-anchor="end">' + f(hi, 0) + " €/MWh</text>";
      if (lo < 0) s += '<text class="yl" x="' + (CW - PR) + '" y="' + (CH - PB - 2) + '" text-anchor="end">' + f(lo, 0) + "</text>";
      s += '<g class="cur"><line x1="0" x2="0" y1="' + PT + '" y2="' + (CH - PB) + '"/><circle class="c2" r="3.4"/></g></svg>';
      s += '<div class="wxc-leg"><i class="k pt"></i> ' + esc(cname(st.sel)) + (st.sel !== "HU" ? ' <i class="k ref"></i> Magyarország' : "") + ' <i class="k nowk"></i> a most</div>';
      chartHost.innerHTML = s; chartHost._y = yOf; chartHost._v = sv; ccur = chartHost.querySelector(".cur"); cursor();
    }
    function cursor() {
      if (!ccur) return; var x = xOf(st.i), v = chartHost._v[st.i], l = ccur.querySelector("line"); l.setAttribute("x1", x.toFixed(1)); l.setAttribute("x2", x.toFixed(1));
      var c = ccur.querySelector(".c2"); c.style.display = num(v) ? "" : "none"; if (num(v)) { c.setAttribute("cx", x.toFixed(1)); c.setAttribute("cy", chartHost._y(v).toFixed(1)); }
    }
    var dragging = false;
    function scrub(e) { var r = chartHost.getBoundingClientRect(), u = (e.clientX - r.left) / r.width * CW; setIdx(Math.round((u - PL) / (CW - PL - PR) * (n - 1))); }
    chartHost.addEventListener("pointerdown", function (e) { dragging = true; if (chartHost.setPointerCapture) chartHost.setPointerCapture(e.pointerId); stopPlay(); scrub(e); });
    chartHost.addEventListener("pointermove", function (e) { if (dragging) scrub(e); });
    chartHost.addEventListener("pointerup", function () { dragging = false; }); chartHost.addEventListener("pointercancel", function () { dragging = false; });
    function setIdx(i) { st.i = Math.max(0, Math.min(n - 1, i)); $("#pmRange").value = st.i; update(true); }
    $("#pmRange").addEventListener("input", function () { stopPlay(); setIdx(+this.value); });

    // ---- lejátszás: óránként, másodpercenként ~5 óra; a végén elölről
    var raf = 0, lastT = 0, acc = 0;
    function stopPlay() { st.playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; var b = $("#pmPlay"); b.textContent = "▶"; b.setAttribute("aria-label", tr("Lejátszás","Play")); }
    function tick(t) {
      if (!st.playing) return; var dt = Math.min(0.1, (t - (lastT || t)) / 1000); lastT = t; acc += dt * 5; var step = Math.floor(acc); acc -= step;
      if (step) { var k = st.i + step; if (k > n - 1) k = 0; setIdx(k); }
      raf = requestAnimationFrame(tick);
    }
    $("#pmPlay").addEventListener("click", function () { if (st.playing) { stopPlay(); return; } st.playing = true; lastT = 0; acc = 0; this.textContent = "❚❚"; this.setAttribute("aria-label", tr("Szünet","Pause")); raf = requestAnimationFrame(tick); });

    // ---- oldalpanelek
    function selPanel() {
      var c = st.sel, p = P.priceAt(E, c, st.i), hu = P.priceAt(E, "HU", st.i), el = $("#pmSel");
      if (!p) { el.innerHTML = "<h3>" + esc(cname(c)) + '</h3><p class="hint">' + tr("Ehhez az országhoz nincs day-ahead ár az adatban.","No day-ahead price available for this country.") + '</p>'; return; }
      var d = c !== "HU" && hu ? p.v - hu.v : null, sv = series(c), dk = P.dayKey(ts[st.i]), a = -1, b = -1;
      ts.forEach(function (t, i) { if (P.dayKey(t) === dk) { if (a < 0) a = i; b = i; } });
      var ex = P.extremes(sv, a, b), fl = P.flowIdx(E, st.i);
      var note = p.v < 0 ? "Negatív day-ahead ár. Az okok vizsgálatához az ajánlatok és a piaci korlátok ismerete is szükséges." : p.v > 200 ? "Magas day-ahead ár. Az ár önmagában nem mutatja a termelési összetételt." : "";
      el.innerHTML = "<h3>" + esc(cname(c)) + '</h3><p class="sub">' + esc(when(ts[st.i])) + zoneMean(p) + '</p><p class="mk-big"><b>' + f(p.v, 1) + "</b> <small>€/MWh</small></p>" +
        (d != null ? '<p class="mk-d ' + (d < 0 ? "dn" : "up") + '">' + priceDelta(d) + "</p>" : "") +
        (ex.lo != null ? '<dl class="mk-ex"><div><dt>' + tr("Napi minimum","Daily minimum") +
          '</dt><dd>' + esc(P.hourLabel(ts[ex.lo])) + " · " + f(sv[ex.lo], 0) +
          " <small>€/MWh</small></dd></div><div><dt>" + tr("Napi maximum","Daily maximum") +
          "</dt><dd>" + esc(P.hourLabel(ts[ex.hi])) + " · " + f(sv[ex.hi], 0) +
          " <small>€/MWh</small></dd></div></dl>" : "") +
        (note ? '<p class="hint">' + esc(translate(note)) + "</p>" : "") +
        (c === "HU" && fl >= 0 ? hungaryFlows(fl) : "");
    }
    function hungaryFlows(fl) {
      var rows = P.aggregateFlows(pairs, fl, 1).filter(function (r) { return r.from === "HU" || r.to === "HU"; }), imp = 0, exp = 0;
      rows.forEach(function (r) { if (r.to === "HU") imp += r.mw; else exp += r.mw; });
      return '<h4>' + tr('Közölt magyar határáramlások','Reported flows at Hungarian borders') + '</h4><ul class="mk-bd">' + rows.map(function (r) { var o = r.from === "HU" ? r.to : r.from; return '<li class="' + (r.to === "HU" ? "in" : "out") + '"><span>' + esc(cname(o)) + " <small>" + (r.to === "HU" ? "import" : "export") + "</small></span><b>" + f(r.mw, 0) + " <small>MW</small></b></li>"; }).join("") +
        '</ul><p class="hint">' + tr("Megjelenített nettó behozatal: ","Displayed net imports: ") + f(imp, 0) + " MW · " + tr("megjelenített nettó kivitel: ","displayed net exports: ") + f(exp, 0) + " MW</p>";
    }
    function rankPanel() {
      var rows = P.rank(E, st.i), el = $("#pmRank"), hi = rows.length ? rows[0].v : 1, lo = rows.length ? Math.min(0, rows[rows.length - 1].v) : 0;
      el.innerHTML = "<h3>" + tr('Országok az ár szerint','Countries ranked by price') + "</h3><ul class=\"mk-rk\">" + rows.map(function (r) {
        var w = Math.max(2, (r.v - lo) / Math.max(1, hi - lo) * 100);
        return '<li><button type="button" data-c="' + r.c + '"' + (r.c === st.sel ? ' aria-current="true"' : "") + "><span>" + esc(cname(r.c)) + '</span><i style="width:' + w.toFixed(1) + '%"></i><b>' + f(r.v, 0) + "</b></button></li>";
      }).join("") + "</ul>";
    }
    $("#pmRank").addEventListener("click", function (e) { var b = e.target.closest("button[data-c]"); if (b) { st.sel = b.getAttribute("data-c"); update(); } });
    function clearHl() { map.layers.europe.querySelectorAll("path.mk-hl").forEach(function (p) { p.classList.remove("mk-hl"); }); }
    $("#pmRank").addEventListener("pointerover", function (e) { var b = e.target.closest("button[data-c]"); clearHl(); if (b) { var p = map.layers.europe.querySelector('path[data-c="' + b.getAttribute("data-c") + '"]'); if (p) p.classList.add("mk-hl"); } });
    $("#pmRank").addEventListener("pointerleave", clearHl);

    function update(timeOnly) {
      $("#pmWhen").textContent = when(ts[st.i]);
      $("#pmKind").textContent = st.tab === "flow" && P.flowIdx(E, st.i) < 0 ? tr("Nincs közölt áramlás erre az időszakra","No reported flow for this interval") : demo ? "DEMO" : (st.i > st.now ? tr("Jövőbeli piaci időszak","Future market interval") : st.i === st.now ? tr("Aktuális időszak","Current interval") : tr("Múltbeli időszak","Past interval"));
      paint(); drawLabels(); drawFlows(); if (timeOnly) cursor(); else chart(); selPanel(); rankPanel();
    }
    function setTab(t) {
      host.querySelectorAll(".wx-seg button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-t") === t)); });
      st.tab = t; $("#pmHelp").textContent = tr(...HELP[t]);
      if (t === "flow" && P.flowIdx(E, st.i) < 0 || t === "flow" && P.aggregateFlows(pairs, P.flowIdx(E, st.i), 30).length < 3) { var lf = P.lastFlowIdx(E); if (lf >= 0 && lf !== st.i) { st.i = lf; $("#pmRange").value = lf; } }
      $("#pmOnlyW").hidden = t !== "flow"; legend(); update();
    }
    $("#pmOnly").addEventListener("change", function () { st.huOnly = this.checked; update(true); });
    host.querySelector(".wx-seg").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) setTab(b.getAttribute("data-t")); });
    function labels() {
      const seg = host.querySelector(".wx-seg");
      seg.setAttribute("aria-label", tr("Térképnézet","Map view"));
      tabs.forEach(([id,hu,en]) => seg.querySelector('[data-t="' + id + '"]').textContent = tr(hu,en));
      $("#pmRange").setAttribute("aria-label", tr("Piaci időszak","Market interval"));
      $("#pmPlay").setAttribute("aria-label", st.playing ? tr("Szünet","Pause") : tr("Lejátszás","Play"));
      $(".pm-only-label").textContent = tr("Csak a magyar határok","Hungarian borders only");
      map.svg.setAttribute("aria-label", tr("Európai day-ahead árak és határáramlások","European day-ahead prices and cross-border flows"));
      $("#pmHelp").textContent = tr(...HELP[st.tab]);
      $("#pmSrc").textContent = tr(
        "Forrás: ENTSO-E Transparency Platform. Többzónás országnál a rendelkezésre álló zónák egyszerű átlaga látszik. A nyilak elhelyezése jelképes.",
        "Source: ENTSO-E Transparency Platform. For multi-zone countries, colours show the simple mean of available zones. Arrow positions are schematic.") +
        (E.price_excluded?.UA ? tr(" Az ukrán árat hrivnyában közlik.", " Ukrainian prices are published in hryvnia.") : "") +
        (E.generated_utc ? tr(" Letöltve: "," Downloaded: ") + E.generated_utc + "." : "");
    }
    function onLanguage() {
      if (!host.isConnected || !$("#pmRange")) {
        document.removeEventListener("gf-language", onLanguage);
        return;
      }
      labels();
      legend();
      update();
    }
    document.addEventListener("gf-theme", function () { if ($("#pmLegend")) { legend(); update(true); } });
    document.addEventListener("gf-language", onLanguage);
    labels();
    setTab("price");
    euReady.then(function () { map.europe(); paint(); drawLabels(); });
  }

  root.GFMarket3 = P;
  if (typeof module !== "undefined" && module.exports) module.exports = P;
})(typeof window !== "undefined" ? window : globalThis);
