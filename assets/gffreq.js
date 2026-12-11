/* GridFlow – „Mi történik, ha kiesik egy blokk?” (GFFreq): a frekvencia első percei és negyedórája egy hirtelen teljesítménykiesés után.
   Egytömegű (aggregált) modell a szinkronzónára: lengési egyenlet + primer szabályozás (FCR) + a terhelés önszabályozása + (választható) frekvencia-helyreállító tartalék (FRR).
     d(Δf)/dt = f0 / (2·E) · ( −ΔP + P_FCR + P_terhelés + P_FRR )
   E: a szinkron gépek mozgási energiája [GWs = GW·s]; ΔP: a kiesett teljesítmény [MW]; P_FCR: a primer szabályozás teljesítménye (holtsáv ±10 mHz, 200 mHz-nél teljes,
   elsőrendű késleltetéssel közelítve a 30 s-os teljes felfutást); P_terhelés = D·(−Δf): a fogyasztás frekvenciafüggése (feltevés: 1,5 %/Hz × 300 GW); P_FRR: az 30. s-tól 5 perc alatt
   lineárisan felfutó tartalék, amely a teljes kiesést kiváltja (szemléltető).
   A modell SZEMLÉLTETŐ: nincs hálózat (egy közös frekvencia), nincs szinkron-gép-szintű szabályozó, nincs szintetikus tehetetlenség, nincs automatikus fogyasztás-lekapcsolás,
   az FCR-t végtelen energiájúnak veszi. A kezdeti RoCoF a tiszta képlet (ΔP·f0/(2E)); a küszöbök az SO GL és az NC ER közölt értékei.
   A tiszta részek Node-ban tesztelhetők (tests/test_gffreq.js). */
(function (root) {
  "use strict";
  var F = root.GFFreq = root.GFFreq || {};
  function num(v) { return v != null && isFinite(v); }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function nf(d) { return new Intl.NumberFormat("hu-HU", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  var NF0 = nf(0), NF1 = nf(1), NF2 = nf(2), NF3 = nf(3);
  function f0(v) { return NF0.format(Math.round(v)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // Állandók. A „forrás” megjegyzés a küszöbök eredetét adja; a többi feltevés (BECSÜLT).
  F.K = {
    F0: 50,
    DEADBAND: 0.010,          // Hz, az FCR legfeljebb ennyi érzéketlenséggel (SO GL 154. cikk: legfeljebb ±10 mHz)
    FULL_AT: 0.200,           // Hz, ennél a (tartós) eltérésnél adja ki a teljes FCR-t a CE szinkronzónában
    T_FCR: 8,                 // s, az FCR elsőrendű késleltetése (≈ 98 % 30 s-ra)
    LOAD_MW: 300000,          // MW, a szinkronzóna átlagos fogyasztása (feltevés)
    DAMP: 1.5,                // %/Hz, a fogyasztás frekvenciafüggése (feltevés; jellemzően 1–2 %/Hz)
    FRR_DELAY: 30,            // s, az FRR megkezdi a felfutást
    FRR_RAMP: 300,            // s, teljes felfutás (az aFRR teljes aktiválási ideje a CE-ben 5 perc)
    STANDARD: 0.050,          // Hz, normál tartomány (± 50 mHz), SO GL III. melléklet
    MAX_STEADY: 0.200,        // Hz, megengedett tartós eltérés (± 200 mHz)
    MAX_INST: 0.800,          // Hz, megengedett pillanatnyi eltérés (± 800 mHz)
    ULFD: 1.000,              // Hz, az automatikus fogyasztás-lekapcsolás első foka: 49,0 Hz, a fogyasztás 5 %-a (NC ER melléklet)
    REF_INCIDENT: 3000,       // MW, a CE referencia-kiesés (SO GL 153. cikk)
    ROCOF_OK: 0.5, ROCOF_BAD: 1.0     // Hz/s, az ENTSO-E „Inertia and RoCoF” két küszöbe
  };
  F.LIMITS = { dp: [300, 5000], e: [800, 4000], fcr: [0, 5000] };

  // Kezdeti RoCoF [Hz/s]: ΔP·f0/(2E); E GWs, ΔP MW.
  F.rocof = function (e, dp) {
    if (!num(e) || e <= 0 || !num(dp)) return null;
    return dp / 1000 * F.K.F0 / (2 * e);
  };

  // A szimuláció. p: {dp, e, fcr, frr (bool), tend, dt}. Kimenet: rács (t) és sorozatok (df, f, fcr, load, frr, inertia) + statisztika.
  F.simulate = function (p) {
    var K = F.K, dp = num(p.dp) ? Math.max(0, p.dp) : 0, E = num(p.e) && p.e > 0 ? p.e : null;
    if (E === null) return null;
    var R = num(p.fcr) ? Math.max(0, p.fcr) : 0, tend = num(p.tend) ? p.tend : 900, dt = num(p.dt) ? p.dt : 0.05;
    var D = K.LOAD_MW * K.DAMP / 100;                    // MW/Hz
    var n = Math.round(tend / dt), keep = Math.max(1, Math.round(1 / dt / 2)); // a tárolt rács: 0,5 s
    var df = 0, pf = 0, pa = 0, out = { t: [], df: [], f: [], fcr: [], load: [], frr: [], inertia: [], dp: dp, e: E, fcrCap: R, frrOn: !!p.frr, tend: tend };
    var nad = 0, tNad = 0, at60 = null, atEnd = null, nadAt = null;
    for (var i = 0; i <= n; i++) {
      var t = i * dt;
      var load = -D * df;                                              // MW, df < 0 -> terhelés csökken -> többlet
      var net = -dp + pf + load + pa;                                  // MW, a mozgási energia fedezi a többit
      // a forgó tömegek által leadott teljesítmény: ΔP − (P_FCR + P_terhelés + P_FRR) = −net (pozitív, ha leadják)
      var giv = -net;
      if (i % keep === 0) {
        out.t.push(t); out.df.push(df); out.f.push(K.F0 + df); out.fcr.push(pf); out.load.push(load); out.frr.push(pa); out.inertia.push(giv);
      }
      if (df < nad) { nad = df; tNad = t; nadAt = { fcr: pf, load: load, frr: pa, inertia: giv }; }
      if (at60 === null && t >= 60 - 1e-9) at60 = df;
      // következő lépés
      var a = Math.max(0, Math.abs(df) - K.DEADBAND), tgt = R * Math.min(1, a / (K.FULL_AT - K.DEADBAND)) * (df < 0 ? 1 : -1);
      pf += (tgt - pf) * dt / K.T_FCR;
      if (p.frr && t >= K.FRR_DELAY) pa = Math.min(dp, pa + dp / K.FRR_RAMP * dt);
      df += K.F0 / (2 * E * 1000) * net * dt;
    }
    atEnd = df;
    out.stats = {
      rocof0: F.rocof(E, dp), nadir: K.F0 + nad, nadirDf: nad, tNadir: tNad, nadirParts: nadAt,
      f60: at60 === null ? null : K.F0 + at60, df60: at60, fEnd: K.F0 + atEnd, dfEnd: atEnd,
      settled: Math.abs(atEnd - nad) < 0.003,   // a frekvencia nem emelkedik vissza: a „mélypont” a beálló érték
      D: D
    };
    return out;
  };

  // Értékelés a közölt küszöbökhöz (Hz-ben mért eltérések abszolút értéke).
  F.assess = function (r) {
    var K = F.K, s = r.stats, nd = Math.abs(s.nadirDf), d60 = s.df60 == null ? null : Math.abs(s.df60), rc = s.rocof0;
    return {
      nadir: nd > K.ULFD ? "lekapcsolás" : nd > K.MAX_INST ? "túl" : "belül",
      steady: d60 == null ? null : (d60 > K.MAX_STEADY ? "túl" : "belül"),
      rocof: rc == null ? null : rc < K.ROCOF_OK ? "alatta" : rc <= K.ROCOF_BAD ? "köztes" : "felette",
      inStandard: d60 != null && d60 <= K.STANDARD
    };
  };

  // Értékek egy adott időpontban (a legközelebbi tárolt pontra).
  F.at = function (r, t) {
    if (!r || !r.t.length) return null;
    var lo = 0, hi = r.t.length - 1;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (r.t[m] <= t) lo = m; else hi = m; }
    var i = Math.abs(r.t[hi] - t) < Math.abs(r.t[lo] - t) ? hi : lo;
    return { i: i, t: r.t[i], f: r.f[i], fcr: r.fcr[i], load: r.load[i], frr: r.frr[i], inertia: r.inertia[i] };
  };

  // Magyarázó szöveg az eredményhez.
  F.explain = function (r) {
    var s = r.stats, A = F.assess(r), K = F.K, parts = s.nadirParts || {};
    if (r.dp <= 0) return "Nincs kiesés, a frekvencia 50 Hz marad.";
    var t = "Ha " + f0(r.dp) + " MW teljesítmény egyszerre kiesik egy olyan rendszerben, amelynek mozgási energiája " + f0(r.e) + " GWs, a frekvencia kezdetben " + NF3.format(s.rocof0) + " Hz/s sebességgel csökken (ΔP·f₀ / 2E): az első pillanatban a hiányt még teljes egészében a forgó tömegek mozgási energiája fedezi. ";
    if (s.settled) t += "A frekvencia nem emelkedik vissza, hanem " + NF2.format(s.nadir) + " Hz-re áll be: a kiesést a terhelés önszabályozása (" + f0(parts.load || 0) + " MW) fedezi" + (r.fcrCap > 0 ? ", az FCR (" + f0(parts.fcr || 0) + " MW) mellett. " : ", mert nincs primer tartalék. ");
    else t += "A mélypont " + NF2.format(s.nadir) + " Hz, " + NF0.format(s.tNadir) + " s-nál; itt a frekvencia már nem változik, a kiesést a primer szabályozás (FCR, " + f0(parts.fcr || 0) + " MW) és a terhelés önszabályozása (" + f0(parts.load || 0) + " MW) együtt fedezi. ";
    if (r.fcrCap <= 0) t += "Primer tartalék nélkül a frekvencia mélyebbre süllyed, mint a megengedett tartós eltérés. ";
    else if (!s.settled) t += "Az FCR 30 s körül éri el a teljes teljesítményét; 60 s-nál a frekvencia " + NF2.format(s.f60) + " Hz, azaz " + NF0.format(Math.abs(s.df60) * 1000) + " mHz az 50 Hz alatt. ";
    if (A.nadir === "lekapcsolás") t += "Ez már a 49,0 Hz-es lekapcsolási szint alatt van: a valóságban automatikusan fogyasztókat kapcsolnának le, ezt a modell nem számolja, ezért a görbe innen nem valósághű. ";
    else if (A.nadir === "túl") t += "A mélypont a megengedett 800 mHz-es pillanatnyi eltérésen kívül van. ";
    else t += "A mélypont a megengedett 800 mHz-es pillanatnyi eltérésen belül marad. ";
    if (A.steady === "túl" && A.nadir !== "lekapcsolás") t += "A tartós eltérés meghaladja a 200 mHz-et, ezért a rendszerirányítóknak azonnal további tartalékot kell mozgósítaniuk. ";
    if (r.frrOn) t += "A frekvencia-helyreállító tartalék (FRR) 30 s után kezd felfutni, 5 perc alatt kiváltja a kiesést; ekkor az FCR visszaengedi magát, és a frekvencia 15 percen belül " + NF2.format(s.fEnd) + " Hz-re tér vissza.";
    else t += "FRR nélkül a primer szabályozás tartósan terhelve marad, a frekvencia nem tér vissza 50 Hz-re.";
    return t;
  };

  // Kiinduló beállítás: az élő E (GWs) ha van.
  F.defaults = function (eLive) {
    var d = { dp: 3000, e: 2400, fcr: 3000, frr: true, view: 60, live: false };
    if (num(eLive) && eLive > 0) { d.e = clamp(Math.round(eLive / 50) * 50, F.LIMITS.e[0], F.LIMITS.e[1]); d.live = true; }
    return d;
  };

  F.PRESETS = [
    { id: "paks", label: "Paksi blokk kiesik (≈500 MW)", set: { dp: 500 } },
    { id: "big", label: "Legnagyobb blokk (1 600 MW)", set: { dp: 1600 } },
    { id: "ref", label: "Referencia-kiesés (3 000 MW)", set: { dp: 3000 } },
    { id: "low", label: "Kevés forgó tömeg", set: { dp: 3000, e: 1000 } },
    { id: "nofcr", label: "Primer tartalék nélkül", set: { dp: 3000, fcr: 0, frr: false } }
  ];

  // ------------------------------------------------------------------ nézet
  var W = 720, H1 = 230, H2 = 150, PL = 50, PR = 14, PT = 22, GAP = 42, PB = 34;
  function niceStep(span, target) {
    var raw = span / target, mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), n = raw / mag;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  }
  F.html = function () {
    function sl(id, label, unit, lim, step) { return '<label class="mf-sl"><span class="mf-l">' + label + '</span><input type="range" id="mf_' + id + '" min="' + lim[0] + '" max="' + lim[1] + '" step="' + step + '"><output id="mfo_' + id + '" for="mf_' + id + '"></output><span class="mf-u">' + unit + "</span></label>"; }
    var chip = root.GFQ && root.GFQ.chipHTML ? root.GFQ.chipHTML("calculated", "egytömegű szemléltető modell") : "";
    return '<div class="mf-top"><div class="mf-pre" role="group" aria-label="Kész példák">' + F.PRESETS.map(function (p) { return '<button type="button" data-p="' + p.id + '">' + esc(p.label) + "</button>"; }).join("") + '</div><div class="mf-chip">' + chip + "</div></div>" +
      '<div class="mf-ctl"><fieldset><legend>A zavar és a rendszer</legend>' +
      sl("dp", "Kiesett teljesítmény", "MW", F.LIMITS.dp, 100) + sl("e", "Mozgási energia", "GWs", F.LIMITS.e, 50) + sl("fcr", "Primer tartalék (FCR)", "MW", F.LIMITS.fcr, 100) + "</fieldset>" +
      '<fieldset><legend>Nézet</legend><label class="mf-ck"><input type="checkbox" id="mf_frr"> Frekvencia-helyreállító tartalék (FRR) is beavatkozik</label>' +
      '<div class="mf-view" role="group" aria-label="Időtáv"><button type="button" data-v="60" aria-pressed="true">Első 60 s</button><button type="button" data-v="900" aria-pressed="false">15 perc</button>' +
      '<button type="button" class="mf-play" id="mfPlay">▶ Lejátszás</button></div><p class="mf-src" id="mfSrc"></p></fieldset></div>' +
      '<div class="mf-stats" aria-live="polite">' +
      '<div class="mf-st"><span class="mf-sv" id="mfRoc">–</span><span class="mf-sl2">Kezdeti RoCoF, Hz/s</span></div>' +
      '<div class="mf-st"><span class="mf-sv" id="mfNad">–</span><span class="mf-sl2" id="mfNadL">Mélypont, Hz</span></div>' +
      '<div class="mf-st"><span class="mf-sv" id="mf60">–</span><span class="mf-sl2">Frekvencia 60 s-nál, Hz</span></div>' +
      '<div class="mf-st"><span class="mf-sv" id="mfEnd">–</span><span class="mf-sl2">Frekvencia 15 perc után, Hz</span></div></div>' +
      '<div class="mf-out"><p class="mf-rd" id="mfRd" aria-live="off"></p>' +
      '<svg class="mf-svg" id="mfSvg" viewBox="0 0 ' + W + " " + (PT + H1 + GAP + H2 + PB) + '" role="img" aria-labelledby="mfT"><title id="mfT">A frekvencia és a fedezeti teljesítmények alakulása a kiesés után</title></svg></div>' +
      '<p class="mf-ex" id="mfEx" aria-live="polite"></p>' +
      '<details class="mf-tab"><summary>Az ábra értékei táblázatban</summary><div id="mfTab"></div></details>' +
      '<p class="mf-note">Szemléltető modell, nem előrejelzés és nem a valós rendszer mérése. Egy közös frekvenciát számol a teljes szinkronzónára (hálózat, lengések, szintetikus tehetetlenség, a szabályozók részletei és az automatikus fogyasztás-lekapcsolás nélkül); az FCR felfutását elsőrendű késleltetéssel közelíti, a terhelés önszabályozása 1,5 %/Hz egy 300 GW-os rendszeren (feltevés). A „forgó tömeg” görbe negatív értéke azt jelenti, hogy a frekvencia visszaemelkedésekor a forgó tömegek energiát vesznek fel. A küszöbök: 3 000 MW referencia-kiesés (SO GL 153. cikk), ±50 mHz normál tartomány, 200 mHz tartós és 800 mHz pillanatnyi megengedett eltérés (SO GL III. melléklet), 49,0 Hz az automatikus lekapcsolás első foka (NC ER). A RoCoF 0,5 és 1 Hz/s küszöbei az ENTSO-E „Inertia and RoCoF” anyagából valók.</p>';
  };

  F.mount = function (host, opts) {
    if (!host || !root.document) return null;
    var doc = root.document, state = F.defaults(opts && opts.e), svg, res = null;
    host.innerHTML = F.html();
    svg = host.querySelector("#mfSvg");
    var qs = function (s) { return host.querySelector(s); };
    var ids = ["dp", "e", "fcr"], els = {}; ids.forEach(function (k) { els[k] = qs("#mf_" + k); });
    var reveal = 1, raf = null, cursor = null;
    var motionOk = !(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
    function svgEl(tag, attrs, par) { var e = doc.createElementNS("http://www.w3.org/2000/svg", tag); for (var k in attrs) e.setAttribute(k, attrs[k]); (par || svg).appendChild(e); return e; }
    qs("#mfSrc").textContent = state.live ? "A mozgási energia kiinduló értéke a legutóbbi becsült óra (BECSÜLT) a kontinentális-európai zónára." : "A mozgási energia kiinduló értéke jellemző érték (nincs élő becslés); állítsd a csúszkát.";
    function read() { ids.forEach(function (k) { state[k] = +els[k].value; }); state.frr = qs("#mf_frr").checked; }
    function write() { ids.forEach(function (k) { els[k].value = state[k]; qs("#mfo_" + k).textContent = f0(state[k]); }); qs("#mf_frr").checked = !!state.frr;
      Array.prototype.forEach.call(host.querySelectorAll(".mf-view button[data-v]"), function (b) { b.setAttribute("aria-pressed", +b.getAttribute("data-v") === state.view ? "true" : "false"); }); }
    function fit() { var cw = svg.parentNode ? svg.parentNode.clientWidth : 0; if (cw > 200) { W = Math.min(Math.round(cw), 1100); H1 = W < 520 ? 210 : 230; H2 = W < 520 ? 140 : 150; svg.setAttribute("viewBox", "0 0 " + W + " " + (PT + H1 + GAP + H2 + PB)); } }
    var T = function (v) { return NF1.format(v); };

    function draw() {
      fit();
      res = F.simulate({ dp: state.dp, e: state.e, fcr: state.fcr, frr: state.frr, tend: 900 });
      var s = res.stats, tmax = state.view, pw = W - PL - PR;
      var px = function (t) { return PL + t / tmax * pw; };
      // frekvencia-tengely
      var lo = Math.min(s.nadir, 49.8) - 0.06, hi = 50.06; lo = Math.max(lo, 47.8);
      var step = niceStep(hi - lo, 5); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
      var y1 = function (f) { return PT + (1 - (f - lo) / (hi - lo)) * H1; };
      // teljesítmény-tengely
      var pmin = 0, pmax = 0;
      res.t.forEach(function (t, i) { if (t > tmax) return; [res.fcr[i], res.load[i], res.frr[i], res.inertia[i]].forEach(function (v) { pmin = Math.min(pmin, v); pmax = Math.max(pmax, v); }); });
      pmax = Math.max(pmax, res.dp * 1.05, 100); var ps = niceStep(pmax - pmin, 4); pmin = Math.floor(pmin / ps) * ps; pmax = Math.ceil(pmax / ps) * ps;
      var yo = PT + H1 + GAP, y2 = function (v) { return yo + (1 - (v - pmin) / (pmax - pmin)) * H2; };
      svg.innerHTML = "";
      var defs = svgEl("defs", {}); var cp = svgEl("clipPath", { id: "mfClip" }, defs); var cr = svgEl("rect", { x: PL, y: 0, width: pw * reveal, height: PT + H1 + GAP + H2 + 4 }, cp);
      var g = svgEl("g", { "class": "mf-grid" });
      // normál sáv (±50 mHz) és küszöbök
      var inRange = function (f) { return f >= lo && f <= hi; };
      svgEl("rect", { x: PL, y: y1(50.05), width: pw, height: Math.max(1, y1(49.95) - y1(50.05)), "class": "mf-band" }, g);
      for (var f = Math.ceil(lo / step) * step; f <= hi + 1e-9; f += step) { svgEl("line", { x1: PL, x2: W - PR, y1: y1(f), y2: y1(f), "class": "gl" }, g); var yt = svgEl("text", { x: PL - 6, y: y1(f) + 4, "text-anchor": "end", "class": "ax" }, g); yt.textContent = NF2.format(f); }
      [[49.8, "tartós határ 49,8 Hz"], [49.2, "pillanatnyi határ 49,2 Hz"], [49.0, "lekapcsolás 49,0 Hz"]].forEach(function (L) { if (inRange(L[0])) { svgEl("line", { x1: PL, x2: W - PR, y1: y1(L[0]), y2: y1(L[0]), "class": "mf-lim" }, g); var tl = svgEl("text", { x: W - PR - 3, y: y1(L[0]) - 3, "text-anchor": "end", "class": "mf-limt" }, g); tl.textContent = L[1]; } });
      var tstep = tmax <= 60 ? 10 : 120;
      for (var t = 0; t <= tmax + 1e-9; t += tstep) { svgEl("line", { x1: px(t), x2: px(t), y1: PT, y2: yo + H2, "class": "gl gv" }, g); var tt = svgEl("text", { x: px(t), y: yo + H2 + 15, "text-anchor": t === 0 ? "start" : (t + tstep > tmax ? "end" : "middle"), "class": "ax" }, g); tt.textContent = tmax <= 60 ? NF0.format(t) + " s" : NF0.format(t / 60) + " perc"; }
      var hy = svgEl("text", { x: 4, y: 11, "class": "axt" }, g); hy.textContent = "Hz";
      for (var v = Math.ceil(pmin / ps) * ps; v <= pmax + 1e-9; v += ps) { svgEl("line", { x1: PL, x2: W - PR, y1: y2(v), y2: y2(v), "class": v === 0 ? "gl gz" : "gl" }, g); var yv = svgEl("text", { x: PL - 6, y: y2(v) + 4, "text-anchor": "end", "class": "ax" }, g); yv.textContent = NF0.format(v); }
      var py = svgEl("text", { x: 4, y: yo - 12, "class": "axt" }, g); py.textContent = "MW";
      // görbék (a lejátszás vágóútvonalán belül)
      var cg = svgEl("g", { "clip-path": "url(#mfClip)" });
      function line(xs, ys, cls) { var d = ""; for (var i = 0; i < xs.length; i++) { if (xs[i] > tmax + 1e-9) break; d += (d ? "L" : "M") + px(xs[i]).toFixed(1) + " " + ys(i).toFixed(1); } return svgEl("path", { d: d, "class": cls }, cg); }
      line(res.t, function (i) { return y1(res.f[i]); }, "mf-f");
      line(res.t, function (i) { return y2(res.inertia[i]); }, "mf-s mf-s-in");
      line(res.t, function (i) { return y2(res.fcr[i]); }, "mf-s mf-s-fcr");
      line(res.t, function (i) { return y2(res.load[i]); }, "mf-s mf-s-ld");
      if (state.frr) line(res.t, function (i) { return y2(res.frr[i]); }, "mf-s mf-s-frr");
      line([0, tmax], function () { return y2(res.dp); }, "mf-dp");
      // közvetlen feliratok a jobb szélen
      var last = F.at(res, tmax), lab = [["Forgó tömeg", last.inertia, "in"], ["FCR", last.fcr, "fcr"], ["Terhelés", last.load, "ld"]]; if (state.frr) lab.push(["FRR", last.frr, "frr"]);
      lab.sort(function (a, b) { return b[1] - a[1]; });
      var prev = -1e9; lab.forEach(function (L) { var yy = y2(L[1]); if (yy - prev < 12) yy = prev + 12; prev = yy; var tx = svgEl("text", { x: W - PR - 3, y: Math.min(yo + H2 - 2, yy + 4), "text-anchor": "end", "class": "mf-dl mf-d-" + L[2] }, g); tx.textContent = L[0]; });
      var dl = svgEl("text", { x: PL + 4, y: y2(res.dp) - 4, "class": "mf-dpt" }, g); dl.textContent = "kiesés " + f0(res.dp) + " MW";
      // mélypont jelölése
      if (!s.settled && s.tNadir <= tmax && s.nadirDf < -0.002) { var nx = px(s.tNadir), ny = y1(s.nadir); svgEl("circle", { cx: nx, cy: ny, r: 4, "class": "mf-nd", "clip-path": "url(#mfClip)" }, g); var nt = svgEl("text", { x: clamp(nx, PL + 60, W - PR - 60), y: ny + 18, "text-anchor": "middle", "class": "mf-ndt" }, g); nt.textContent = "mélypont " + NF2.format(s.nadir) + " Hz"; }
      // kurzor
      cursor = svgEl("line", { x1: 0, x2: 0, y1: PT, y2: yo + H2, "class": "mf-cur", style: "display:none" }, g);
      // statisztika
      qs("#mfRoc").textContent = s.rocof0 != null ? NF3.format(s.rocof0) : "–";
      qs("#mfNad").textContent = res.dp > 0 ? NF2.format(s.nadir) : "50,00";
      qs("#mfNadL").textContent = s.settled ? "Beálló érték, Hz" : "Mélypont, Hz (" + NF0.format(s.tNadir) + " s)";
      qs("#mf60").textContent = NF2.format(s.f60); qs("#mfEnd").textContent = NF2.format(s.fEnd);
      var A = F.assess(res);
      qs("#mfNad").parentNode.setAttribute("data-s", A.nadir === "belül" ? "ok" : "bad");
      qs("#mf60").parentNode.setAttribute("data-s", A.steady === "belül" ? "ok" : "bad");
      qs("#mfRoc").parentNode.setAttribute("data-s", A.rocof === "alatta" ? "ok" : "warn");
      qs("#mfEnd").parentNode.setAttribute("data-s", Math.abs(s.dfEnd) <= F.K.STANDARD ? "ok" : (Math.abs(s.dfEnd) <= F.K.MAX_STEADY ? "warn" : "bad"));
      qs("#mfEx").textContent = F.explain(res);
      showReadout(null);
      qs("#mfTab").innerHTML = '<table><thead><tr><th>Idő</th><th>Frekvencia, Hz</th><th>Forgó tömeg, MW</th><th>FCR, MW</th><th>Terhelés, MW</th><th>FRR, MW</th></tr></thead><tbody>' +
        [0, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600, 900].map(function (tt2) { var a = F.at(res, tt2); return "<tr><td>" + (tt2 >= 60 ? NF0.format(tt2 / 60) + " perc" : NF0.format(tt2) + " s") + "</td><td>" + NF3.format(a.f) + "</td><td>" + f0(a.inertia) + "</td><td>" + f0(a.fcr) + "</td><td>" + f0(a.load) + "</td><td>" + f0(a.frr) + "</td></tr>"; }).join("") + "</tbody></table>";
    }
    function showReadout(t) {
      var rd = qs("#mfRd"); if (!res) return;
      var a = F.at(res, t == null ? (res.stats.settled ? 60 : res.stats.tNadir) : t);
      rd.textContent = (t == null ? (res.stats.settled ? "60 s-nál: " : "Mélypont: ") + (res.stats.settled ? "" : NF1.format(a.t) + " s, ") : "t = " + T(a.t) + " s: ") + NF3.format(a.f) + " Hz · forgó tömeg " + f0(a.inertia) + " MW · FCR " + f0(a.fcr) + " MW · terhelés " + f0(a.load) + " MW" + (state.frr ? " · FRR " + f0(a.frr) + " MW" : "");
      if (t == null && cursor) cursor.style.display = "none";
    }
    function toT(ev) { var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * W; return clamp((x - PL) / (W - PL - PR), 0, 1) * state.view; }
    function onMove(ev) { if (!res) return; var t = toT(ev), x = PL + t / state.view * (W - PL - PR); cursor.setAttribute("x1", x); cursor.setAttribute("x2", x); cursor.style.display = ""; showReadout(t); }
    svg.addEventListener("pointermove", onMove); svg.addEventListener("pointerdown", onMove);
    svg.addEventListener("pointerleave", function () { showReadout(null); });
    function play() {
      if (raf) { cancelAnimationFrame(raf); raf = null; }
      if (!motionOk || !root.requestAnimationFrame) { reveal = 1; draw(); return; }
      var t0 = null, dur = state.view <= 60 ? 6000 : 9000; reveal = 0; draw();
      function frame(ts) { if (t0 === null) t0 = ts; reveal = clamp((ts - t0) / dur, 0, 1);
        var clip = svg.querySelector("#mfClip rect"); if (clip) clip.setAttribute("width", (W - PL - PR) * reveal);
        if (cursor) { var x = PL + reveal * (W - PL - PR); cursor.setAttribute("x1", x); cursor.setAttribute("x2", x); cursor.style.display = reveal < 1 ? "" : "none"; }
        showReadout(reveal < 1 ? reveal * state.view : null);
        if (reveal < 1) raf = root.requestAnimationFrame(frame); else raf = null; }
      raf = root.requestAnimationFrame(frame);
    }
    function redraw() { if (raf) { cancelAnimationFrame(raf); raf = null; } reveal = 1; draw(); }
    ids.forEach(function (k) { els[k].addEventListener("input", function () { read(); write(); redraw(); }); });
    qs("#mf_frr").addEventListener("change", function () { read(); redraw(); });
    Array.prototype.forEach.call(host.querySelectorAll(".mf-view button[data-v]"), function (b) { b.addEventListener("click", function () { state.view = +b.getAttribute("data-v"); write(); redraw(); }); });
    qs("#mfPlay").addEventListener("click", play);
    Array.prototype.forEach.call(host.querySelectorAll(".mf-pre button"), function (b) { b.addEventListener("click", function () {
      var p = F.PRESETS.filter(function (q) { return q.id === b.getAttribute("data-p"); })[0]; if (!p) return;
      var base = F.defaults(opts && opts.e); for (var k in base) if (k !== "live" && k !== "view") state[k] = base[k]; for (var s2 in p.set) state[s2] = p.set[s2];
      Array.prototype.forEach.call(host.querySelectorAll(".mf-pre button"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      write(); play(); }); });
    var rt = null; if (root.addEventListener) root.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(redraw, 150); });
    write(); draw();
    return { state: state, redraw: redraw, result: function () { return res; } };
  };
  if (typeof module !== "undefined" && module.exports) module.exports = F;
})(typeof window !== "undefined" ? window : globalThis);
