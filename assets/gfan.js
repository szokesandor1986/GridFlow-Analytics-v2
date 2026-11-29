/* GridFlow Analytics – az elemzések közös számítási és megjelenítő rétege.
   Minden szám a history.json havi sorából (és a hist/ tárból) számolódik; kézzel beírt statisztika nincs.
   Klasszikus szkript, node-ban is betölthető (a számító rész nem használ DOM-ot). */
(function (root) {
  "use strict";
  var GR = ["nuclear", "gas", "coal", "solar", "wind", "bio", "hydro", "other"];
  var LAB = { nuclear: "Atom", gas: "Földgáz", coal: "Szén és lignit", solar: "Napenergia", wind: "Szél", bio: "Biomassza", hydro: "Víz", other: "Egyéb" };
  var MN = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];
  var A = (root.GFAn = { GROUPS: GR, LABEL: LAB });

  A.monthName = function (n) { return MN[n - 1]; };
  A.monthLong = function (k) { return k.slice(0, 4) + ". " + MN[+k.slice(5) - 1]; };

  // ---------------------------------------------------------------- számítás
  A.months = function (H) {
    if (!H || !H.months) return [];
    return Object.keys(H.months).sort().map(function (k) { var m = H.months[k]; return Object.assign({ k: k, y: +k.slice(0, 4), mo: +k.slice(5) }, m); });
  };
  A.closed = function (H) { return A.months(H).filter(function (m) { return !m.partial; }); };
  A.through = function (H) { var c = A.closed(H); return c.length ? c[c.length - 1].k : null; };
  // A nyolc csoport összege (GWh); ha bármelyik hiányzik, a hónap összege nincs (hiányzó ≠ nulla).
  A.genTotal = function (m) {
    var s = 0;
    for (var i = 0; i < GR.length; i++) { var v = m.gen && m.gen[GR[i]]; if (v == null) return null; s += v; }
    return s;
  };
  A.pct = function (arr, p) {
    var x = arr.filter(function (v) { return v != null && isFinite(v); }).sort(function (a, b) { return a - b; });
    if (!x.length) return null;
    var i = (x.length - 1) * p, lo = Math.floor(i), hi = Math.min(x.length - 1, lo + 1);
    return x[lo] + (x[hi] - x[lo]) * (i - lo);
  };
  A.share = function (num, den) { return num == null || den == null || !den ? null : 100 * num / den; };

  // Éves összesítés a lezárt hónapokból. o: {from: első év, upto: csak az 1..upto hónapok (azonos időszak)}.
  // Egy hónap a termelési összegbe csak akkor számít, ha mind a nyolc csoport és a fogyasztás megvan.
  A.yearly = function (H, o) {
    o = o || {}; var from = o.from || 2020, upto = o.upto || 12, by = {};
    A.closed(H).forEach(function (m) {
      if (m.y < from || m.mo > upto) return;
      var r = by[m.y] || (by[m.y] = { y: m.y, n: 0, nImp: 0, gen: {}, total: 0, load: 0, impLoad: 0, imp: 0, border: {}, months: [] });
      var t = A.genTotal(m);
      if (t != null && m.load_gwh != null) {
        r.n++; r.total += t; r.load += m.load_gwh; r.months.push(m.k);
        GR.forEach(function (g) { r.gen[g] = (r.gen[g] || 0) + m.gen[g]; });
      }
      if (m.imp_gwh != null && m.load_gwh != null) {
        r.nImp++; r.imp += m.imp_gwh; r.impLoad += m.load_gwh;
        Object.keys(m.border || {}).forEach(function (c) { r.border[c] = (r.border[c] || 0) + m.border[c]; });
      }
    });
    return Object.keys(by).sort().map(function (y) {
      var r = by[y]; r.complete = r.n === upto; r.impComplete = r.nImp === upto;
      r.share = {}; GR.forEach(function (g) { r.share[g] = r.n ? A.share(r.gen[g], r.total) : null; });
      r.impShare = r.nImp ? A.share(r.imp, r.impLoad) : null;
      return r;
    }).filter(function (r) { return r.n > 0 || r.nImp > 0; });
  };
  // Az utolsó 12 lezárt hónap (egymás utáni, hiány nélkül); ha nincs 12, null.
  A.last12 = function (H) {
    var c = A.closed(H).filter(function (m) { return m.imp_gwh != null && m.load_gwh != null; });
    if (c.length < 12) return null;
    var w = c.slice(-12), a = +w[0].k.slice(0, 4) * 12 + +w[0].k.slice(5), b = +w[11].k.slice(0, 4) * 12 + +w[11].k.slice(5);
    if (b - a !== 11) return null;
    var imp = 0, load = 0; w.forEach(function (m) { imp += m.imp_gwh; load += m.load_gwh; });
    return { from: w[0].k, to: w[11].k, imp: imp, load: load, share: 100 * imp / load };
  };
  // Gördülő 12 hónapos import-részarány (egymás utáni hónapokon; ahol a 12 nem teljes, null).
  A.rolling = function (ms) {
    return ms.map(function (m, i) {
      if (i < 11) return null;
      var imp = 0, load = 0, a = ms[i - 11].y * 12 + ms[i - 11].mo, b = m.y * 12 + m.mo;
      if (b - a !== 11) return null;
      for (var j = i - 11; j <= i; j++) { if (ms[j].imp_gwh == null || ms[j].load_gwh == null) return null; imp += ms[j].imp_gwh; load += ms[j].load_gwh; }
      return 100 * imp / load;
    });
  };
  // Ugyanazon hónap (pl. június) értékei évenként: az évszakhatás nem keveredik az évek közti változásba.
  A.sameMonth = function (H, mo, f) {
    return A.closed(H).filter(function (m) { return m.mo === mo; }).map(function (m) { return { y: m.y, v: f(m), k: m.k }; }).filter(function (x) { return x.v != null; });
  };
  // Fordulópont: az első év, amikor a technológia a másikat meghaladja (éves részarány alapján).
  A.crossYear = function (rows, a, b) {
    for (var i = 0; i < rows.length; i++) if (rows[i].share[a] != null && rows[i].share[b] != null && rows[i].share[a] > rows[i].share[b]) return rows[i].y;
    return null;
  };
  // Nyári (május–augusztus) átlag a havi mutatóból: csak akkor, ha mind a négy hónap lezárt és van értéke.
  A.summerAvg = function (H, field, minYear) {
    var by = {}, y0 = minYear || 2020;
    A.closed(H).forEach(function (m) { if (m.y >= y0 && m.mo >= 5 && m.mo <= 8 && m[field] != null) (by[m.y] = by[m.y] || []).push(m[field]); });
    return Object.keys(by).sort().filter(function (y) { return by[y].length === 4; }).map(function (y) { return { y: +y, v: by[y].reduce(function (a, b) { return a + b; }, 0) / 4 }; });
  };
  // A legutóbbi n nap (napi rámpa-sor: keys, series.ramp_eve.avg) statisztikája évenként.
  A.rampByYear = function (tier) {
    var s = tier && tier.series && tier.series.ramp_eve; if (!s) return [];
    var by = {};
    tier.keys.forEach(function (k, i) { var v = s.avg[i]; if (v == null) return; (by[k.slice(0, 4)] = by[k.slice(0, 4)] || []).push(v); });
    return Object.keys(by).sort().map(function (y) {
      var v = by[y]; return { y: +y, n: v.length, p50: A.pct(v, 0.5), p90: A.pct(v, 0.9), p99: A.pct(v, 0.99), max: Math.max.apply(null, v) };
    });
  };

  // ---------------------------------------------------------------- nap és szél: penetráció, komplementaritás
  var nn = function (v) { return v != null && isFinite(v); };
  // A technológia éves energiájának aránya a fogyasztáshoz (yearly sor: gen[g] és load GWh).
  A.shareOfLoad = function (r, g) { return r && r.gen && nn(r.gen[g]) && nn(r.load) && r.load > 0 ? 100 * r.gen[g] / r.load : null; };
  A.mean = function (a) { var s = 0, n = 0; a.forEach(function (v) { if (nn(v)) { s += v; n++; } }); return n ? s / n : null; };
  A.sd = function (a) { var m = A.mean(a), s = 0, n = 0; if (m == null) return null; a.forEach(function (v) { if (nn(v)) { s += (v - m) * (v - m); n++; } }); return n > 1 ? Math.sqrt(s / (n - 1)) : null; };
  // Pearson-korreláció azokon a helyeken, ahol mindkét érték megvan; legalább minN pár kell, különben null.
  A.pearson = function (x, y, minN) {
    var a = [], b = [], i; for (i = 0; i < x.length; i++) if (nn(x[i]) && nn(y[i])) { a.push(x[i]); b.push(y[i]); }
    if (a.length < (minN || 10)) return null;
    var ma = A.mean(a), mb = A.mean(b), sab = 0, saa = 0, sbb = 0;
    for (i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) * (a[i] - ma); sbb += (b[i] - mb) * (b[i] - mb); }
    return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : null;
  };
  // Középre igazított mozgóátlag (w páratlan). Ahol az ablak értékeinek kevesebb mint 80 %-a van meg, vagy a szél kilóg, null.
  A.movAvg = function (x, w) {
    var h = (w - 1) / 2;
    return x.map(function (_, i) {
      if (i - h < 0 || i + h >= x.length) return null;
      var s = 0, n = 0; for (var j = i - h; j <= i + h; j++) if (nn(x[j])) { s += x[j]; n++; }
      return n >= 0.8 * w ? s / n : null;
    });
  };
  // Az évszak és a lassú trend kivonása: érték mínusz a 31 napos mozgóátlag.
  A.detrend = function (x, w) { var m = A.movAvg(x, w || 31); return x.map(function (v, i) { return nn(v) && nn(m[i]) ? v - m[i] : null; }); };
  // Hónapok átlaga (naptári hónap szerint, 12 elem; ahol nincs adat, null). keys: "ÉÉÉÉ-HH-NN".
  A.monthOfYear = function (keys, v) {
    var s = new Array(12).fill(0), n = new Array(12).fill(0);
    keys.forEach(function (k, i) { if (nn(v[i])) { var m = +k.slice(5, 7) - 1; s[m] += v[i]; n[m]++; } });
    return s.map(function (x, i) { return n[i] ? x / n[i] : null; });
  };
  // Nap és szél kiegészítő jellege napi átlagokból.
  //  rSeason: a 12 naptári havi átlag korrelációja (évszakos kiegészítés);
  //  rDaily: az évszaktól és trendtől megtisztított napi értékek korrelációja (időjárási kiegészítés);
  //  smooth: 1 − sd(nap+szél) / (sd(nap)+sd(szél)) a megtisztított napi értékeken. 0: a két sor együtt ugyanúgy ingadozik, mint külön;
  //          pozitív: a kettő összege kevésbé ingadozik. Ha az egyik alig termel, az érték mechanikusan nulla közeli.
  A.complement = function (keys, sol, wnd) {
    var n = 0; keys.forEach(function (_, i) { if (nn(sol[i]) && nn(wnd[i])) n++; });
    if (n < 90) return { n: n, ok: false };
    var ms = A.monthOfYear(keys, sol), mw = A.monthOfYear(keys, wnd);
    var ds = A.detrend(sol), dw = A.detrend(wnd), a = [], b = [], c = [];
    keys.forEach(function (_, i) { if (nn(ds[i]) && nn(dw[i])) { a.push(ds[i]); b.push(dw[i]); c.push(ds[i] + dw[i]); } });
    var sa = A.sd(a), sb = A.sd(b), sc = A.sd(c);
    return { ok: true, n: n, nAnom: a.length, rSeason: A.pearson(ms, mw, 12), rDaily: A.pearson(a, b, 60), smooth: sa != null && sb != null && sc != null && sa + sb > 0 ? 1 - sc / (sa + sb) : null, sdS: sa, sdW: sb, sdSum: sc, mS: ms, mW: mw, avgS: A.mean(sol), avgW: A.mean(wnd) };
  };
  // Helyi (Europe/Budapest) naptári év és hónap egy epoch-másodpercből.
  var tzf = null;
  A.localYM = function (sec) {
    tzf = tzf || new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Budapest", year: "numeric", month: "2-digit" });
    var p = tzf.formatToParts(new Date(sec * 1000)), y = "", m = "";
    p.forEach(function (x) { if (x.type === "year") y = x.value; if (x.type === "month") m = x.value; });
    return { y: +y, m: +m };
  };
  // Az inverteres (nap + szél) termelés aránya az összes közölt termelésben, % (óránként). Ahol valamelyik hiányzik vagy a termelés ≤ 0: null.
  A.invShare = function (inv, gen) { return inv.map(function (v, i) { return nn(v) && nn(gen[i]) && gen[i] > 0 ? 100 * v / gen[i] : null; }); };
  // Évenkénti statisztika az óránkénti arányból. keys: epoch mp. thr: küszöbök (%), pl. [30,50,70].
  A.shareByYear = function (keys, share, thr) {
    var by = {};
    keys.forEach(function (k, i) {
      if (!nn(share[i])) return;
      var y = A.localYM(k).y, r = by[y] || (by[y] = { y: y, n: 0, v: [], max: -1, maxAt: null, over: {} });
      r.n++; r.v.push(share[i]); if (share[i] > r.max) { r.max = share[i]; r.maxAt = k; }
      thr.forEach(function (t) { if (share[i] >= t) r.over[t] = (r.over[t] || 0) + 1; });
    });
    return Object.keys(by).sort().map(function (y) { var r = by[y]; r.p50 = A.pct(r.v, 0.5); r.p95 = A.pct(r.v, 0.95); thr.forEach(function (t) { r.over[t] = r.over[t] || 0; }); delete r.v; return r; });
  };
  // Havi (helyi hónap) maximum és medián az óránkénti arányból.
  A.shareByMonth = function (keys, share) {
    var by = {};
    keys.forEach(function (k, i) { if (!nn(share[i])) return; var q = A.localYM(k), id = q.y + "-" + ("0" + q.m).slice(-2); (by[id] = by[id] || []).push(share[i]); });
    return Object.keys(by).sort().map(function (id) { var v = by[id]; return { k: id, n: v.length, max: Math.max.apply(null, v), p50: A.pct(v, 0.5) }; });
  };
  // Y értékek eloszlása az X szerinti sávokban (width széles, 0..100). Csak a legalább minN órás sáv kap értéket.
  A.binBy = function (x, y, width, minN) {
    var bins = [], nb = Math.ceil(100 / width), i;
    for (i = 0; i < nb; i++) bins.push({ lo: i * width, hi: (i + 1) * width, v: [] });
    x.forEach(function (xv, j) { if (nn(xv) && nn(y[j])) { var b = Math.min(nb - 1, Math.max(0, Math.floor(xv / width))); bins[b].v.push(y[j]); } });
    return bins.map(function (b) { var ok = b.v.length >= (minN || 24); return { lo: b.lo, hi: b.hi, n: b.v.length, p10: ok ? A.pct(b.v, 0.1) : null, p50: ok ? A.pct(b.v, 0.5) : null, p90: ok ? A.pct(b.v, 0.9) : null }; });
  };

  // ---------------------------------------------------------------- megjelenítés (böngészőben)
  A.load = function (demo, root_) {
    var r = root_ || "";
    return GF.getJson(r + (demo ? "demo-history.json" : "history.json")).then(function (H) { return { H: H, demo: demo }; });
  };
  var esc = function (t) { return root.GF ? GF.esc(t) : String(t); };
  var nf = function (v, d) { return GF.nf(v, d); };
  A.nodata = function (host, msg) { host.innerHTML = '<div class="nodata">' + esc(msg) + "</div>"; };
  // Kulcsszám: nagy érték, felirat, megjegyzés.
  A.key = function (host, o) {
    host.innerHTML = '<div class="an-keyn">' + (o.v == null ? '<span class="nodata">nincs adat</span>' : esc(o.v) + (o.u ? "<small>" + esc(o.u) + "</small>" : "")) + '</div><div class="an-keyl">' + esc(o.label) + "</div>" + (o.note ? '<p class="an-keynote">' + esc(o.note) + "</p>" : "");
  };
  // Időszak + frissesség + minőségjelzés fejléc. o: {period, through, source, kinds:[...]}
  A.meta = function (host, o) {
    var chips = (o.kinds || []).map(function (k) { return GFQ.chipHTML(k, "", ""); }).join(" ");
    host.innerHTML = '<span>Időszak: <b>' + esc(o.period) + "</b></span><span>Adatok állása: <b>" + esc(o.through ? A.monthLong(o.through) : "nincs adat") + "</b>" + (o.partialNote ? " · " + esc(o.partialNote) : "") + "</span><span>Forrás: " + esc(o.source) + "</span>" + (chips ? '<span class="an-chips">' + chips + "</span>" : "");
  };
  A.ticksYears = function (ms) { var t = []; ms.forEach(function (m, i) { if (m.mo === 1) t.push({ i: i, label: String(m.y) }); }); return t; };
  A.monthLabels = function (ms) { return ms.map(function (m) { return m.k.slice(0, 4) + "." + m.k.slice(5); }); };
  A.fmt = nf;
})(typeof window !== "undefined" ? window : globalThis);
