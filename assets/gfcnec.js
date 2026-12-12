/* GridFlow – Korlátozó hálózati elemek (GFCnec): a Core régió fluxus-alapú kapacitásszámításának egy órája (JAO Publication Tool).
   Forrás: jao_core.json (jao.py --core): a végleges tartományt meghatározó korlátozó elemek (CNEC, "presolved"), a Core zónák nettó pozíciója, a magyar határok MaxBex-e.
   Szabályok: ez NAPI ELŐRE SZÁMÍTOTT kapacitás (a piaci nap előtt közzétett számítás eredménye), nem mért terhelés. A RAM-azonosságot minden megjelenített soron ellenőrizzük:
   RAM = Fmax − FRM − F₀ + AMR − Fltn − CVA − IVA. Ha egy sorra nem teljesül, a lépcsős ábra nem készül el, csak a nyers számok látszanak.
   Tiszta függvények (Node-ban tesztelhetők: tests/test_gfcnec.js) + a kirajzoló (C.mount). */
(function (root) {
  "use strict";
  var C = root.GFCnec = root.GFCnec || {};

  function num(v) { return v != null && v !== "" && typeof v !== "boolean" && isFinite(v); }
  function ms(s) { var t = Date.parse(s); return isFinite(t) ? t : null; }

  // Magyar alállomásnevek ékezetes alakja (a JAO ékezet nélkül közli). Csak biztosan ismert nevek; a többi változatlan marad.
  var HU_NAMES = { Gonyu: "Gönyű", Gyor: "Győr", Gyoer: "Győr", God: "Göd", Oroszlany: "Oroszlány", Sandorfalva: "Sándorfalva", Martonvasar: "Martonvásár", Bekescsaba: "Békéscsaba",
    Felsozsolca: "Felsőzsolca", Heviz: "Hévíz", Jozsa: "Józsa", Kisvarda: "Kisvárda", Nadab: "Nádab", Ocsa: "Ócsa", Pecs: "Pécs", Sajoivanka: "Sajóivánka", Sajoszoged: "Sajószöged",
    Szabolcsbaka: "Szabolcsbáka", Szigetcsep: "Szigetcsép", Tiszalok: "Tiszalök", Toponar: "Toponár" };
  var TSO = { TENNETGMBH: "TenneT (DE)", TENNETBV: "TenneT (NL)", TRANSNETBW: "TransnetBW", TRANSELECTRICA: "Transelectrica", "50HERTZ": "50Hertz", NA: "nincs megadva" };
  var HUBS = { AT: "Ausztria", BE: "Belgium", CZ: "Csehország", DE: "Németország", FR: "Franciaország", HR: "Horvátország", HU: "Magyarország", NL: "Hollandia", PL: "Lengyelország", RO: "Románia", SI: "Szlovénia", SK: "Szlovákia" };
  var ETYPE = { Line: "távvezeték", TieLine: "határkeresztező távvezeték", Transformer: "transzformátor", PST: "fáziseltoló transzformátor" };
  C.HUBS = HUBS;

  // "X - Y X - Y" (a JAO néha kétszer írja) → "X - Y"; a végi szóközök nélkül.
  C.clean = function (s) {
    var t = String(s == null ? "" : s).replace(/\s+/g, " ").trim(), w = t.split(" ");
    if (w.length >= 2 && w.length % 2 === 0 && w.slice(0, w.length / 2).join(" ") === w.slice(w.length / 2).join(" ")) t = w.slice(0, w.length / 2).join(" ");
    return t;
  };
  C.place = function (s) {
    var t = C.clean(s).replace(/\bBicske Del\b/, "Bicske Dél");
    return t.replace(/[A-Za-z]+/g, function (w) { return HU_NAMES[w] || w; });
  };
  // "Gonyu - Gyor" → "Gönyű – Győr"
  C.pair = function (s) { return C.place(s).replace(/ - /g, " – "); };
  C.tsoName = function (t) { return TSO[t] || t || "—"; };
  C.typeName = function (t) { return ETYPE[t] || t || "elem"; };
  C.kv = function (u) { return !num(u) ? "—" : +u === 380 ? "380/400 kV" : u + " kV"; };

  // Irány: DIRECT = a "from → to" irány, OPPOSITE = fordítva.
  C.direction = function (r) {
    var a = C.place(r.substationFrom || ""), b = C.place(r.substationTo || "");
    if (!a || !b) return "";
    return r.direction === "OPPOSITE" ? b + " → " + a : a + " → " + b;
  };
  C.contingency = function (r) {
    var n = C.pair(r.contName || "");
    if (!n) return "alaphelyzet (N), nincs kiesett elem";
    return "N−1: kiesik a(z) " + n + " elem" + (r.contTso ? " (" + C.tsoName(r.contTso) + ")" : "");
  };
  C.margin = function (r) { return num(r.ram) && num(r.fmax) && r.fmax > 0 ? r.ram / r.fmax : null; };

  // A RAM-azonosság lépései és ellenőrzése. A nulla értékű Fltn, CVA, IVA tagot nem rajzoljuk.
  C.waterfall = function (r) {
    var f = function (k) { return num(r[k]) ? +r[k] : 0; };
    if (!num(r.fmax) || !num(r.ram)) return null;
    var steps = [{ k: "fmax", l: "Fmax", v: +r.fmax, total: true },
      { k: "frm", l: "−FRM", v: -f("frm") }, { k: "fcore", l: "−F₀", v: -f("fcore") }, { k: "amr", l: "+AMR", v: f("amr") }];
    if (f("fltn")) steps.push({ k: "fltn", l: "−Fltn", v: -f("fltn") });
    if (f("cva")) steps.push({ k: "cva", l: "−CVA", v: -f("cva") });
    if (f("iva")) steps.push({ k: "iva", l: "−IVA", v: -f("iva") });
    var calc = steps.reduce(function (s, x) { return s + x.v; }, 0);
    steps.push({ k: "ram", l: "RAM", v: +r.ram, total: true });
    return { steps: steps, calc: calc, ok: Math.abs(calc - r.ram) <= 1.5 };
  };

  C.hubIndex = function (J) {
    var np = J && J.net_pos; if (!np || !np.hours) return -1;
    var t = ms(J.mtu); if (t == null) return -1;
    for (var i = 0; i < np.hours.length; i++) if (ms(np.hours[i]) === t) return i;
    return -1;
  };
  C.netNow = function (J, hub) {
    var i = C.hubIndex(J), a = i >= 0 && J.net_pos.hubs && J.net_pos.hubs[hub];
    return a && num(a[i]) ? +a[i] : null;
  };

  // mode: "hu" (MAVIR elemei), "foreign" (más üzemeltetők elemei, amelyekre a magyar nettó pozíció érdemben hat: |PTDF(HU)| ≥ 0,05), "all".
  C.FOREIGN_PTDF = 0.05;
  C.rank = function (J, mode) {
    var L = ((J && J.cnec) || []).filter(function (r) { return C.margin(r) != null; });
    var hu = function (r) { return r.ptdf && num(r.ptdf.HU) ? Math.abs(r.ptdf.HU) : 0; };
    if (mode === "hu") L = L.filter(function (r) { return r.tso === "MAVIR"; });
    else if (mode === "foreign") L = L.filter(function (r) { return r.tso !== "MAVIR" && hu(r) >= C.FOREIGN_PTDF; });
    return L.slice().sort(function (a, b) { return C.margin(a) - C.margin(b) || hu(b) - hu(a); });
  };

  C.summary = function (J) {
    var c = (J && J.counts) || {}, mav = C.rank(J, "hu"), foreign = C.rank(J, "foreign");
    return { mtuMs: ms(J && J.mtu), genMs: ms(J && J.generated_utc), total: c.presolved != null ? c.presolved : ((J && J.cnec) || []).length, rows: c.total != null ? c.total : null,
      mavir: mav.length, foreign: foreign.length, tight: mav[0] || null, huNet: C.netNow(J, "HU") };
  };


  // ---------------------------------------------------------------- térképi elhelyezés
  // Csak biztosan ismert, valós helyű alállomások (szélesség, hosszúság). A magyar 400 kV-os alállomások a hálózati réteg (GFGridDataHU.subs) helyét kapják,
  // hogy a pont pontosan a rajzolt vezetékre essen. Ami itt nincs, azt nem rajzoljuk ki (nincs kitalált hely), csak felsoroljuk.
  var GEO = { albertirsa: [47.2478, 19.6119], oroszlany: [47.4817, 18.3139], bekescsaba: [46.6845, 21.0877], levice: [48.2167, 18.6], rsobota: [48.3833, 20.0],
    vkapusany: [48.5486, 22.0786], mukachevo: [48.4392, 22.7178] };
  C.GEO = GEO;
  // "Gönyű alállomás" / "Győr OVIT alállomás" / "Gyor" → "gonyu" / "gyor": ékezet, szóköz, pont és a szerepnév nélkül.
  C.nodeKey = function (name) {
    var t = C.place(name || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\balallomas\b|\bovit\b/g, "").replace(/[^a-z]/g, "");
    return t;
  };
  // locate: kulcs → [x, y] vagy null. subs: GFGridDataHU.subs; project(lat, lon) → [x, y].
  C.makeLocator = function (subs, project) {
    var idx = {};
    (subs || []).forEach(function (s) { if (s && s[3]) { var k = C.nodeKey(String(s[3])); if (k && !idx[k]) idx[k] = [s[0], s[1]]; } });
    return function (key) {
      if (idx[key]) return idx[key];
      if (GEO[key] && typeof project === "function") { var p = project(GEO[key][0], GEO[key][1]); return p && isFinite(p[0]) && isFinite(p[1]) ? [p[0], p[1]] : null; }
      return null;
    };
  };
  // Elemek → térképi szakaszok. Egy vezeték egyszer szerepel (a legszűkebb sora számít); kiválasztott: a kijelölt sor vezetéke.
  C.mapSegments = function (list, locate, selRow) {
    var by = {}, order = [], miss = {};
    (list || []).forEach(function (r) {
      var a = C.nodeKey(r.substationFrom), b = C.nodeKey(r.substationTo);
      if (!a || !b || a === b) return;
      var key = a < b ? a + "|" + b : b + "|" + a, m = C.margin(r);
      if (!by[key]) { by[key] = { key: key, na: C.place(r.substationFrom), nb: C.place(r.substationTo), ka: a, kb: b, m: m, n: 0, row: r }; order.push(key); }
      var o = by[key]; o.n++;
      if (m != null && (o.m == null || m < o.m)) { o.m = m; o.row = r; }
    });
    var segs = [], selKey = null;
    if (selRow) { var sa = C.nodeKey(selRow.substationFrom), sb = C.nodeKey(selRow.substationTo); selKey = sa < sb ? sa + "|" + sb : sb + "|" + sa; }
    order.forEach(function (k) {
      var o = by[k], pa = locate(o.ka), pb = locate(o.kb);
      if (!pa || !pb) { miss[o.na + " – " + o.nb] = 1; return; }
      segs.push({ row: o.row, key: k, a: pa, b: pb, na: o.na, nb: o.nb, ka: o.ka, kb: o.kb, m: o.m, tone: tone(o.m), n: o.n, sel: k === selKey });
    });
    var cont = null;
    if (selRow && selRow.contName) {
      var parts = C.clean(selRow.contName).split(" - ");
      if (parts.length === 2) { var ca = locate(C.nodeKey(parts[0])), cb = locate(C.nodeKey(parts[1])); if (ca && cb) cont = { a: ca, b: cb, name: C.pair(selRow.contName) }; }
    }
    return { segs: segs, miss: Object.keys(miss), cont: cont };
  };

  // ---------------------------------------------------------------- kirajzolás
  var NF0 = new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 0 }), NF1 = new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 1 }), NF3 = new Intl.NumberFormat("hu-HU", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  var DH = new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  var DD = new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", month: "short", day: "numeric", hour: "2-digit" });
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function mw(v) { return num(v) ? NF0.format(Math.round(v)).replace(/^-/, "−") + " MW" : "—"; }
  function pct(v) { return num(v) ? NF0.format(Math.round(100 * v)) + " %" : "—"; }
  function tone(m) { return m == null ? "n" : m < 0.5 ? "t" : m < 0.65 ? "m" : "l"; }
  var TONE_TXT = { t: "szűk", m: "közepes", l: "tágabb", n: "?" };

  function rowHtml(r, i, sel) {
    var m = C.margin(r), tn = tone(m), ref = num(r.fref) && num(r.fmax) && r.fmax > 0 ? Math.max(0, Math.min(1, r.fref / r.fmax)) : null;
    var nm = C.pair(r.cneName), cont = r.contName ? "N−1: " + C.pair(r.contName) : "alaphelyzet (N)";
    return '<li><button type="button" class="cn-row cn-' + tn + (sel ? " is-sel" : "") + '" data-i="' + i + '" aria-pressed="' + (sel ? "true" : "false") + '">' +
      '<span class="cn-nm"><b>' + esc(nm) + "</b><small>" + esc(C.typeName(r.elementType)) + " · " + esc(C.kv(r.u)) + " · " + esc(C.tsoName(r.tso)) + " · " + esc(cont) + "</small></span>" +
      '<span class="cn-bar" role="img" aria-label="' + esc("RAM " + mw(r.ram) + " az Fmax " + mw(r.fmax) + "-ból, " + pct(m) + ", " + TONE_TXT[tn]) + '"><i class="cn-ram" style="width:' + Math.max(0, Math.min(100, 100 * (m || 0))).toFixed(1) + '%"></i>' +
      (ref != null ? '<i class="cn-ref" style="left:' + (100 * ref).toFixed(1) + '%" title="Fref: ' + esc(mw(r.fref)) + '"></i>' : "") + "</span>" +
      '<span class="cn-v"><b>' + esc(pct(m)) + "</b><small>RAM " + esc(mw(r.ram)) + "</small></span></button></li>";
  }

  // Lépcsős (vízesés) ábra: Fmax → RAM. A lépések futó összegei adják a lebegő oszlopokat.
  function waterfall(r) {
    var W = C.waterfall(r); if (!W) return "";
    if (!W.ok) return '<p class="cn-warn">Ennél az elemnél a közölt tagok összege (' + esc(mw(W.calc)) + ") nem egyezik a RAM-mal (" + esc(mw(r.ram)) + "), ezért a lépcsős ábrát nem rajzoljuk.</p>";
    var run = 0, bars = W.steps.map(function (s) {
      var from = s.total ? 0 : run, to = s.total ? s.v : run + s.v;
      if (!s.total) run = to; else run = s.v;
      return { s: s, lo: Math.min(from, to), hi: Math.max(from, to) };
    });
    var mn = Math.min(0, Math.min.apply(null, bars.map(function (b) { return b.lo; }))), mx = Math.max.apply(null, bars.map(function (b) { return b.hi; })) * 1.12;
    var w = 640, h = 250, L = 8, R = 8, T = 22, B = 34, n = bars.length, bw = (w - L - R) / n, y = function (v) { return T + (h - T - B) * (1 - (v - mn) / (mx - mn)); };
    var g = '<svg class="cn-wf" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Az Fmax-ból a RAM-ig vezető lépések">';
    g += '<line class="cn-z" x1="' + L + '" x2="' + (w - R) + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '"/>';
    bars.forEach(function (b, i) {
      var x = L + i * bw + bw * 0.14, ww = bw * 0.72, cls = b.s.total ? (b.s.k === "ram" ? "cn-b-ram" : "cn-b-max") : b.s.v < 0 ? "cn-b-neg" : "cn-b-pos";
      var yt = y(b.hi), hh = Math.max(1.5, y(b.lo) - y(b.hi));
      g += '<rect class="' + cls + '" x="' + x.toFixed(1) + '" y="' + yt.toFixed(1) + '" width="' + ww.toFixed(1) + '" height="' + hh.toFixed(1) + '" rx="2"><title>' + esc(b.s.l + ": " + mw(b.s.v)) + "</title></rect>";
      if (i < bars.length - 1) { var lv = y(b.s.total ? b.s.v : (b.s.v < 0 ? b.lo : b.hi)); g += '<line class="cn-cn" x1="' + (x + ww).toFixed(1) + '" x2="' + (x + bw).toFixed(1) + '" y1="' + lv.toFixed(1) + '" y2="' + lv.toFixed(1) + '"/>'; }
      g += '<text class="cn-vl" x="' + (x + ww / 2).toFixed(1) + '" y="' + (yt - 5).toFixed(1) + '" text-anchor="middle">' + esc((b.s.total ? "" : b.s.v > 0 ? "+" : "") + NF0.format(Math.round(b.s.v)).replace(/^-/, "−")) + "</text>";
      g += '<text class="cn-xl" x="' + (x + ww / 2).toFixed(1) + '" y="' + (h - 12) + '" text-anchor="middle">' + esc(b.s.l) + "</text>";
    });
    return g + "</svg>";
  }

  var DEF = { fmax: "Fmax: a legnagyobb megengedett terhelés (MW) az elemen; az Imax-ból számolt hőterhelhetőség.", frm: "FRM: megbízhatósági tartalék – a számítás bizonytalanságára levont rész.",
    f0: "F₀: az elemen folyó teljesítmény, ha minden Core-zóna nettó pozíciója nulla (a hálózat „alapterhelése”).", amr: "AMR: a minimális RAM-szabály (minRAM) miatti kiigazítás, a JAO közlése szerint 70 %-os tényezővel.",
    ram: "RAM: az a margó, amelyet a piac ténylegesen felhasználhat az elemen." };

  function detail(r) {
    var m = C.margin(r), hp = r.ptdf && num(r.ptdf.HU) ? r.ptdf.HU : null, h = "";
    h += '<h4 class="cn-dh">' + esc(C.pair(r.cneName)) + ' <small>' + esc(C.typeName(r.elementType)) + " · " + esc(C.kv(r.u)) + " · " + esc(C.tsoName(r.tso)) + "</small></h4>";
    h += '<p class="cn-ds"><b>Irány:</b> ' + esc(C.direction(r)) + " · <b>Meghibásodási eset:</b> " + esc(C.contingency(r)) + "</p>";
    h += waterfall(r);
    h += '<ul class="cn-facts">' +
      "<li><b>Fmax " + esc(mw(r.fmax)) + "</b>" + (num(r.imax) ? " (Imax " + esc(NF0.format(r.imax)) + " A)" : "") + " – a legnagyobb megengedett terhelés.</li>" +
      (num(r.fref) ? "<li><b>Fref " + esc(mw(r.fref)) + "</b> – a referencia-terhelés a számított irányban; ez a számítás alapesete, nem a RAM része.</li>" : "") +
      "<li><b>RAM " + esc(mw(r.ram)) + "</b> – az Fmax " + esc(pct(m)) + "-a áll a piac rendelkezésére." + (num(r.minRamFactor) ? " A minimális RAM-szabály tényezője: " + esc(r.minRamFactor) + " %." : "") + "</li>" +
      (hp != null ? "<li><b>PTDF(HU) = " + esc(NF3.format(hp).replace(/^-/, "−")) + "</b> – ha a magyar nettó pozíció 100 MW-tal nő (több export, kevesebb import), az elem terhelése " + esc(NF1.format(100 * hp).replace(/^-/, "−")) + " MW-tal változik a számított irányban.</li>" : "") +
      (r.justification ? "<li>A JAO megjegyzése: " + esc(r.justification) + "</li>" : "") + "</ul>";
    return h;
  }

  // Nettó pozíciók: vízszintes osztott oszlopok a kiválasztott órára; a magyar sor kiemelve.
  function netChart(J) {
    var i = C.hubIndex(J); if (i < 0) return "";
    var items = Object.keys(HUBS).map(function (k) { var a = J.net_pos.hubs[k]; return { k: k, v: a && num(a[i]) ? +a[i] : null }; }).filter(function (x) { return x.v != null; });
    if (!items.length) return "";
    items.sort(function (a, b) { return b.v - a.v; });
    var mxv = Math.max.apply(null, items.map(function (x) { return Math.abs(x.v); })) || 1, w = 640, rowH = 24, lab = 140, val = 82, cw = w - lab - val, mid = lab + cw / 2, h = items.length * rowH + 10;
    var g = '<svg class="cn-np" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="A Core-zónák nettó pozíciója az adott órában">';
    g += '<line class="cn-z" x1="' + mid + '" x2="' + mid + '" y1="2" y2="' + (h - 4) + '"/>';
    items.forEach(function (x, n) {
      var y = 4 + n * rowH, len = Math.abs(x.v) / mxv * (cw / 2 - 6), x0 = x.v >= 0 ? mid : mid - len, hu = x.k === "HU";
      g += '<g class="cn-npr' + (hu ? " cn-hu" : "") + '"><rect class="cn-hit" x="0" y="' + y + '" width="' + w + '" height="' + (rowH - 2) + '"><title>' + esc(HUBS[x.k] + ": " + mw(x.v) + (x.v >= 0 ? " (nettó export)" : " (nettó import)")) + "</title></rect>";
      g += '<text class="cn-nl" x="' + (lab - 8) + '" y="' + (y + 15) + '" text-anchor="end">' + esc(HUBS[x.k]) + "</text>";
      g += '<rect class="' + (x.v >= 0 ? "cn-ex" : "cn-im") + '" x="' + x0.toFixed(1) + '" y="' + (y + 3) + '" width="' + Math.max(1.5, len).toFixed(1) + '" height="' + (rowH - 8) + '" rx="2"/>';
      g += '<text class="cn-nv" x="' + (w - 4) + '" y="' + (y + 15) + '" text-anchor="end">' + esc(mw(x.v)) + "</text></g>";
    });
    return g + "</svg>";
  }

  // A magyar nettó pozíció 48 órája (−24 h … +24 h az aktuális órához képest), a kiválasztott óra jelölve.
  function huSeries(J) {
    var np = J.net_pos, a = np && np.hubs && np.hubs.HU; if (!a || a.length < 3) return "";
    var pts = [], t0 = ms(np.hours[0]);
    a.forEach(function (v, i) { var t = ms(np.hours[i]); if (num(v) && t != null) pts.push([t, +v]); });
    if (pts.length < 3) return "";
    var w = 640, h = 130, L = 52, R = 10, T = 12, B = 22, tmin = pts[0][0], tmax = pts[pts.length - 1][0] + 36e5;
    var vmin = Math.min(0, Math.min.apply(null, pts.map(function (p) { return p[1]; }))), vmax = Math.max(0, Math.max.apply(null, pts.map(function (p) { return p[1]; })));
    if (vmax - vmin < 1) vmax = vmin + 1;
    var X = function (t) { return L + (w - L - R) * (t - tmin) / (tmax - tmin); }, Y = function (v) { return T + (h - T - B) * (1 - (v - vmin) / (vmax - vmin)); };
    var d = "", cur = ms(J.mtu);
    pts.forEach(function (p, i) { d += (i ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1) + "L" + X(p[0] + 36e5).toFixed(1) + " " + Y(p[1]).toFixed(1); });
    var g = '<svg class="cn-hs" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="A magyar nettó pozíció órás értékei">';
    g += '<line class="cn-z" x1="' + L + '" x2="' + (w - R) + '" y1="' + Y(0).toFixed(1) + '" y2="' + Y(0).toFixed(1) + '"/>';
    g += '<text class="cn-ax" x="' + (L - 6) + '" y="' + (Y(0) + 4).toFixed(1) + '" text-anchor="end">0</text>';
    g += '<text class="cn-ax" x="' + (L - 6) + '" y="' + (Y(vmin) + 4).toFixed(1) + '" text-anchor="end">' + esc(NF0.format(Math.round(vmin)).replace(/^-/, "−")) + "</text>";
    if (vmax > 0) g += '<text class="cn-ax" x="' + (L - 6) + '" y="' + (Y(vmax) + 4).toFixed(1) + '" text-anchor="end">' + esc(NF0.format(Math.round(vmax))) + "</text>";
    g += '<path class="cn-hl" d="' + d + '"/>';
    if (cur != null) { var hv = pts.filter(function (p) { return p[0] === cur; })[0]; g += '<line class="cn-nowl" x1="' + X(cur).toFixed(1) + '" x2="' + X(cur).toFixed(1) + '" y1="' + T + '" y2="' + (h - B) + '"/>' + (hv ? '<circle class="cn-dot" cx="' + (X(cur) + (X(cur + 36e5) - X(cur)) / 2).toFixed(1) + '" cy="' + Y(hv[1]).toFixed(1) + '" r="4"/>' : ""); }
    [0, 12, 24, 36, 47].forEach(function (k, n, arr) { var p = pts[Math.min(k, pts.length - 1)]; g += '<text class="cn-ax" x="' + X(p[0]).toFixed(1) + '" y="' + (h - 5) + '" text-anchor="' + (n === 0 ? "start" : n === arr.length - 1 ? "end" : "middle") + '">' + esc(DD.format(new Date(p[0]))) + "</text>"; });
    return g + "</svg>";
  }

  function bexTable(J) {
    var b = J.bex; if (!b) return "";
    var ns = ["AT", "SK", "RO", "HR", "SI"].filter(function (n) { return num(b[n + ">HU"]) || num(b["HU>" + n]); });
    if (!ns.length) return "";
    var mxv = Math.max.apply(null, ns.map(function (n) { return Math.max(b[n + ">HU"] || 0, b["HU>" + n] || 0); })) || 1;
    var h = '<table class="cn-bx"><thead><tr><th scope="col">Határ</th><th scope="col" class="r">Import Magyarországra</th><th scope="col" class="r">Export Magyarországról</th></tr></thead><tbody>';
    ns.forEach(function (n) {
      var im = b[n + ">HU"], ex = b["HU>" + n];
      h += "<tr><th scope=\"row\">" + esc(HUBS[n]) + '</th><td class="r">' + (num(im) ? '<span class="cn-mb" style="width:' + (100 * im / mxv).toFixed(1) + '%"></span><b>' + esc(mw(im)) + "</b>" : "—") +
        '</td><td class="r">' + (num(ex) ? '<span class="cn-mb" style="width:' + (100 * ex / mxv).toFixed(1) + '%"></span><b>' + esc(mw(ex)) + "</b>" : "—") + "</td></tr>";
    });
    return h + "</tbody></table>";
  }

  // S: {J, nowMs}. Visszaadja az összegzést.
  C.mount = function (host, S) {
    var J = S && S.J;
    if (!J || !J.cnec || !J.cnec.length) { host.innerHTML = '<p class="hint">A korlátozó hálózati elemek adata most nem érhető el (jao_core.json). A hiány nem azt jelenti, hogy nincs szűk keresztmetszet.</p>'; return null; }
    var now = S.nowMs != null ? S.nowMs : Date.now(), sm = C.summary(J), mode = sm.mavir ? "hu" : "all", selI = 0, list;
    var stale = sm.genMs != null && !S.demo && (now - sm.genMs) / 36e5 > 8;
    function draw() {
      list = C.rank(J, mode);
      var h = "";
      if (stale) h += '<p class="cn-warn">A gyűjtés ' + Math.round((now - sm.genMs) / 36e5) + " órával ezelőtti: a lista nem biztosan friss.</p>";
      h += '<div class="cn-top">' +
        tile("Magyar nettó pozíció", sm.huNet != null ? NF0.format(Math.round(sm.huNet)).replace(/^-/, "−") : "—", " MW", sm.huNet == null ? "az adott órára nincs érték" : sm.huNet < 0 ? "nettó import, a day-ahead piaci eredmény szerint" : "nettó export, a day-ahead piaci eredmény szerint") +
        tile("Korlátozó elem a Core-ban", NF0.format(sm.total), "", "ebből " + sm.mavir + " magyar (MAVIR)" + (sm.rows ? "; összesen " + NF0.format(sm.rows) + " figyelt elemből" : "")) +
        tile("Legszűkebb magyar elem", sm.tight ? pct(C.margin(sm.tight)) : "—", sm.tight ? " RAM/Fmax" : "", sm.tight ? C.pair(sm.tight.cneName) + " · " + (sm.tight.contName ? "N−1: " + C.pair(sm.tight.contName) : "alaphelyzet (N)") : "nincs magyar korlátozó elem") + "</div>";
      h += '<div class="cn-ctl"><div class="chips2" role="group" aria-label="Elemek szűrése">' +
        chip("hu", "Magyar elemek", sm.mavir) + chip("foreign", "Külföldi elemek, amelyek a magyar pozíciót is érintik", sm.foreign) + chip("all", "Mind", sm.total) + "</div></div>";
      h += '<div class="cn-grid' + (S.map ? " cn-one" : "") + '"><div class="cn-lw"><p class="cn-hint">Szűk → tágabb: a RAM és az Fmax aránya szerint. A függőleges jel a referencia-terhelés (Fref).</p><ul class="cn-list">' +
        (list.length ? list.slice(0, 40).map(function (r, i) { return rowHtml(r, i, i === selI); }).join("") : '<li class="cn-none">Ebben a szűrésben nincs elem.</li>') +
        "</ul>" + (list.length > 40 ? '<p class="cn-hint">A legszűkebb 40 elem látszik a(z) ' + list.length + "-ből.</p>" : "") + '</div><div class="cn-rw">' + (S.map ? '<p class="cn-hint" id="cnMapNote"></p>' : '<div class="cn-mapw"><div class="cn-map" id="cnMap"></div><p class="cn-hint" id="cnMapNote"></p></div><div class="cn-dw" id="cnDetail" aria-live="polite">' + (list[selI] ? detail(list[selI]) : "") + "</div>") + "</div></div>";
      h += '<h4 class="cn-h4">Nettó pozíciók a Core-régióban</h4><div class="cn-two"><div>' + (netChart(J) || '<p class="hint">A nettó pozíciók nem érhetők el.</p>') +
        '<p class="cn-hint">Pozitív: nettó export, negatív: nettó import. A kiválasztott óra: ' + esc(DH.format(new Date(sm.mtuMs))) + ".</p></div>" +
        "<div><h5 class=\"cn-h5\">A magyar nettó pozíció −24 és +24 óra között</h5>" + (huSeries(J) || '<p class="hint">Az órás sor nem érhető el.</p>') + '<p class="cn-hint">A függőleges vonal a kiválasztott óra; az órák a day-ahead piaci eredményből valók (a 15 perces értékek órás átlaga), nem mérések.</p></div></div>';
      var bx = bexTable(J);
      if (bx) h += '<h4 class="cn-h4">A magyar határok legnagyobb kétoldalú cseréje (MaxBex)</h4>' + bx +
        '<p class="cn-hint">A flow-based tartományból számolt elméleti felső érték egy határpárra; nem garantált kapacitás, és a határok nem egyszerre használhatók.</p>';
      h += '<details class="cn-how"><summary>Hogyan olvasd? Fogalmak</summary><dl><dt>Korlátozó elem (CNEC)</dt><dd>Egy vezeték vagy transzformátor egy adott meghibásodási esettel együtt. A számítás azt vizsgálja, hogy az adott elem kiesése mellett a többi mekkora terhelést viselne el.</dd>' +
        "<dt>N−1</dt><dd>Egy elem kiesése után sem léphet túl egyetlen másik elem sem a megengedett terhelésén. Az „alaphelyzet (N)” sor kiesés nélküli állapotot jelent.</dd>" +
        "<dt>" + esc("Fmax, FRM, F₀, AMR, RAM") + "</dt><dd>" + [DEF.fmax, DEF.frm, DEF.f0, DEF.amr, DEF.ram].map(esc).join(" ") + " A lépcsős ábra ezt az azonosságot mutatja: RAM = Fmax − FRM − F₀ + AMR − Fltn − CVA − IVA. Minden megjelenített sorra ellenőriztük.</dd>" +
        "<dt>PTDF</dt><dd>Mennyivel változik az elem terhelése, ha egy zóna nettó pozíciója 1 MW-tal nő. A magyar PTDF megmutatja, mennyire érzékeny az elem a magyar importra és exportra.</dd></dl></details>";
      h += '<p class="cn-note">Ez a Core-régió <b>napi előre számított</b> kapacitása (flow-based), nem mért terhelés. A piaci órát ' + esc(DH.format(new Date(sm.mtuMs))) + " mutatja" +
        (J.last_modified ? ", a JAO utolsó módosítása: " + esc(DH.format(new Date(ms(J.last_modified)))) : "") + ". Forrás: JAO Publication Tool (Core), forrásmegjelöléssel; a feldolgozás és a szűrés saját.</p>";
      host.innerHTML = h;
      setDetail();
      buildMap();
    }
    // ---- térkép: a korlátozó elemek a 400 kV-os távvezeték-hálózaton (a végpontokat egyenes vonal köti össze: ez séma, nem a tényleges nyomvonal)
    var cnMap = null, locate = null;
    var LY = S.map ? "cnec" : "flows";
    function setDetail() {
      var d = S.map ? S.detail : host.querySelector("#cnDetail"); if (!d) return;
      d.innerHTML = list[selI] ? detail(list[selI]) : '<p class="cn-hint">Válassz ki egy elemet a listából vagy a térképen.</p>';
    }
    function buildMap() {
      if (S.map) {
        cnMap = S.map; var H0 = root.GFGridDataHU;
        locate = C.makeLocator(H0 && H0.subs, function (la, lo) { return cnMap.project(la, lo); });
        paintMap(); return;
      }
      var mh = host.querySelector("#cnMap"); cnMap = null; locate = null;
      if (!mh) return;
      if (!root.GFMap || !root.GFMapData || !root.GFMap.create) { mh.parentNode.hidden = true; return; }
      var map = root.GFMap.create(mh, { label: "A korlátozó hálózati elemek a magyar 400 kilovoltos hálózaton", cities: false, counties: false, rivers: false, neighbours: true, zoomControls: true });
      if (!map) { mh.parentNode.hidden = true; return; }
      cnMap = map;
      var ready = map.setGrid ? map.setGrid(true) : Promise.resolve();
      Promise.resolve(ready).then(function () {
        if (cnMap !== map) return;
        try { map.setGridLevel("110", false); map.setGridLevel("220", false); } catch (e) { /* a réteg nem kötelező */ }
        var H = root.GFGridDataHU;
        locate = C.makeLocator(H && H.subs, function (la, lo) { return map.project(la, lo); });
        paintMap();
      });
    }
    function paintMap() {
      var map = cnMap; if (!map || !locate) return;
      var R = C.mapSegments(list, locate, list[selI] || null), layer = map.layers[LY];
      map.clear(LY);
      var nodes = {};
      function seg(a, b, cls, extra) { var e = map.el("path", { d: "M" + a[0].toFixed(1) + " " + a[1].toFixed(1) + "L" + b[0].toFixed(1) + " " + b[1].toFixed(1), class: cls, "vector-effect": "non-scaling-stroke" }, layer); if (extra) for (var k in extra) e.setAttribute(k, extra[k]); return e; }
      if (R.cont) seg(R.cont.a, R.cont.b, "cn-mc");
      R.segs.slice().sort(function (x, y) { return (x.sel ? 1 : 0) - (y.sel ? 1 : 0); }).forEach(function (g) {
        var e = seg(g.a, g.b, "cn-ms cn-ms-" + g.tone + (g.sel ? " is-sel" : ""), { "data-key": g.key });
        nodes[g.ka] = [g.a, g.na]; nodes[g.kb] = [g.b, g.nb];
      });
      if (root.GFMap.lineHover) root.GFMap.lineHover(map, { tag: "cnec", pri: 10, items: R.segs.map(function (g) { return { pts: [g.a, g.b], d: "M" + g.a.join(" ") + "L" + g.b.join(" "), g: g }; }),
        html: function (it) {
          var g = it.g, r = g.row;
          return "<b>" + esc(g.na + " – " + g.nb) + "</b><span class=\"t2\">" + esc(C.typeName(r.elementType)) + " · " + esc(C.kv(r.u)) + " · " + esc(C.tsoName(r.tso)) + "</span>" +
            "<span class=\"t2\">RAM " + esc(mw(r.ram)) + " az Fmax " + esc(mw(r.fmax)) + "-ból (" + esc(pct(g.m)) + ", " + TONE_TXT[g.tone] + ")</span>" +
            (num(r.fref) && num(r.fmax) && r.fmax > 0 ? "<span class=\"t2\">Referencia-terhelés (Fref): " + esc(mw(r.fref)) + " = " + esc(pct(Math.abs(r.fref) / r.fmax)) + " az Fmax-ból" + (Math.abs(r.fref) / r.fmax < 0.02 ? " – gyakorlatilag nem terhelt" : "") + "</span>" : "") +
            "<span class=\"t3\">" + (g.n > 1 ? g.n + " meghibásodási eset; a legszűkebb: " : "") + esc(C.contingency(r)) + " · kattintásra a részletek</span>";
        } });
      Object.keys(nodes).forEach(function (k) {
        var n = nodes[k], g = map.el("g", { transform: "translate(" + n[0][0].toFixed(1) + "," + n[0][1].toFixed(1) + ")" }, layer);
        map.el("circle", { r: 3.2, class: "cn-mn" }, g);
        var tx = map.el("text", { x: 6, y: 3.5, class: "cn-ml" }, g); tx.textContent = n[1];
      });
      var note = host.querySelector("#cnMapNote");
      if (note) note.textContent = R.segs.length ? "Egyenes vonal köti össze az elem két végpontját, a színe a RAM/Fmax aránya szerint szűk, közepes vagy tágabb; a szaggatott vonal a kiválasztott meghibásodási eset kiesett eleme." +
        (R.miss.length ? " Nem rajzolható (a végpont helye nem biztos): " + R.miss.join(", ") + "." : "") : "A listában szereplő elemek végpontjait nem tudjuk biztosan elhelyezni a térképen" + (R.miss.length ? ": " + R.miss.join(", ") + "." : ".");
    }
    function tile(t, big, unit, sub) { return '<div class="cn-tile"><span class="cn-tt">' + esc(t) + '</span><span class="cn-big">' + esc(big) + "<small>" + esc(unit) + '</small></span><span class="cn-sub">' + esc(sub) + "</span></div>"; }
    function chip(k, t, n) { return '<button type="button" data-mode="' + k + '" aria-pressed="' + (mode === k ? "true" : "false") + '">' + esc(t) + " (" + n + ")</button>"; }
    host.addEventListener("click", function (e) {
      var b = e.target.closest("[data-mode]"); if (b) { mode = b.getAttribute("data-mode"); selI = 0; draw(); return; }
      var r = e.target.closest("[data-i]"); if (r) { selI = +r.getAttribute("data-i"); [].forEach.call(host.querySelectorAll(".cn-row"), function (x) { var on = x === r; x.classList.toggle("is-sel", on); x.setAttribute("aria-pressed", on ? "true" : "false"); });
        setDetail(); paintMap(); if (S.map && S.map.host && S.map.host.getBoundingClientRect) { var rc = S.map.host.getBoundingClientRect(); if (rc.top < 60 || rc.bottom > (window.innerHeight || 800)) S.map.host.scrollIntoView({ behavior: "smooth", block: "center" }); } return; }
      var ms2 = e.target.closest && e.target.closest(".cn-ms"); if (ms2) {
        var kk = ms2.getAttribute("data-key"), hit = -1; list.some(function (r, ix) { var a = C.nodeKey(r.substationFrom), b = C.nodeKey(r.substationTo); if ((a < b ? a + "|" + b : b + "|" + a) === kk) { hit = ix; return true; } return false; });
        if (hit >= 0 && hit < 40) { selI = hit; draw(); var el = host.querySelector('.cn-row[data-i="' + hit + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" }); }
      }
    });
    draw();
    if (S.map && S.map.host && S.map.host.addEventListener) S.map.host.addEventListener("click", function (e) {
      var ms2 = e.target.closest && e.target.closest(".cn-ms"); if (!ms2) return;
      var kk = ms2.getAttribute("data-key"), hit = -1; list.some(function (r, ix) { var a = C.nodeKey(r.substationFrom), b = C.nodeKey(r.substationTo); if ((a < b ? a + "|" + b : b + "|" + a) === kk) { hit = ix; return true; } return false; });
      if (hit >= 0 && hit < 40) { selI = hit; draw(); }
    });
    return sm;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = C;
})(typeof window !== "undefined" ? window : globalThis);
