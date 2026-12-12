/* GridFlow – Rendszerkép: a magyar villamosenergia-rendszer összetevői egyetlen műszaki ábrán.
   Termelés (technológiánként) → átviteli hálózat → elosztóhálózat → fogyasztás; a határkeresztező kapcsolatok (import / export),
   a rendszeregyensúly (frekvencia, számított egyenleg, eltérési ár, szabályozási energia) és a tárolás.
   Minden szám az engineer.json / data.json / frequency.json meglévő mezőiből jön; a hiányzó érték „nincs adat”, nem nulla.
   A vonalvastagság a MW értékkel nő; a mozgás (szaggatott vonal) az energia irányát mutatja, csökkentett mozgásnál nyilak jelzik.
   A tiszta részek (model, strokeWidth, flowSeconds) Node-ban tesztelhetők (tests/test_gfsystem.js). */
(function (root) {
  "use strict";
  var S = {}, NS = "http://www.w3.org/2000/svg";

  // technológia: [kulcs, név]; a sorrend azonos az Erőművek szakaszéval
  S.TECH = [["nuclear", "Atomenergia"], ["gas", "Földgáz"], ["coal", "Szén és lignit"], ["solar", "Napenergia"], ["wind", "Szélenergia"], ["bio", "Biomassza"], ["hydro", "Vízenergia"], ["other", "Egyéb termelők"]];
  // határok az óramutató járása szerint északról
  S.BORDERS = [["SK", "Szlovákia"], ["UA", "Ukrajna"], ["RO", "Románia"], ["RS", "Szerbia"], ["HR", "Horvátország"], ["SI", "Szlovénia"], ["AT", "Ausztria"]];

  function num(v) { return v != null && isFinite(v); }

  // ------------------------------------------------------------ tiszta számítások
  // Vonalvastagság (px) a teljesítményből: a négyzetgyökkel nő, hogy 10 MW és 8000 MW is látszódjon.
  S.strokeWidth = function (mw) {
    if (!num(mw) || mw <= 0) return 0;
    return Math.min(16, 2 + Math.sqrt(mw) * 0.26);
  };
  // A szaggatott minta körbefutási ideje: nagyobb teljesítmény, gyorsabb mozgás (csak szemléltetés, a mérték a vastagság).
  S.flowSeconds = function (mw) {
    if (!num(mw) || mw <= 0) return 0;
    return Math.max(0.5, Math.min(3.5, 1000 / mw));
  };

  function lastIdx(arr, ok) { for (var i = (arr || []).length - 1; i >= 0; i--) if (ok(i)) return i; return -1; }
  function active(o, t) { return Date.parse(o.start) <= t && t < Date.parse(o.end); }

  // A pillanatkép órája: a legutóbbi óra, amelyre a fogyasztás, mind a 8 termelési csoport és minden (egyáltalán közlő) határ értéke megvan.
  // Ha ilyen nincs, a legutóbbi óra, amelyre a fogyasztás és legalább 5 csoport közölt; a hiányzó részeket az ábra jelzi (hiányzó ≠ nulla).
  S.pickIdx = function (E, nowMs) {
    if (!E || !E.hourly_ts || !E.load || !E.load.actual || !E.generation) return -1;
    var lim = (nowMs == null ? Date.now() : nowMs) + 3600000, fl = E.flows || {};
    var act = Object.keys(fl).filter(function (c) { var a = fl[c] && fl[c].phys_net; return a && a.some(num); });
    var best = -1;
    for (var i = E.hourly_ts.length - 1; i >= 0; i--) {
      if (Date.parse(E.hourly_ts[i]) > lim || !num(E.load.actual[i])) continue;
      var c = 0; for (var g in E.generation) if (E.generation[g] && num(E.generation[g][i])) c++;
      if (c < 5) continue;
      if (best < 0) best = i;
      if (c === Object.keys(E.generation).length && act.every(function (k) { return num(fl[k].phys_net[i]); })) return i;
      if (best - i > 6) break;       // legfeljebb 6 órával korábbi teljes órát keresünk
    }
    return best;
  };

  // A percenkénti frekvenciasor adott óra (tMs-től egy órán át) szerinti átlaga; null, ha kevesebb mint 30 mért perc van.
  S.hourMean = function (mn, tMs) {
    if (!mn || !mn.mean || !mn.t0) return null;
    var step = (mn.step || 60) * 1000, t0 = Date.parse(mn.t0), a = Math.ceil((tMs - t0) / step), b = Math.ceil((tMs + 3600000 - t0) / step) - 1, sum = 0, c = 0;
    for (var i = Math.max(0, a); i <= b && i < mn.mean.length; i++) if (num(mn.mean[i])) { sum += mn.mean[i]; c++; }
    return c >= 30 * 60000 / step ? { mean: sum / c, n: c } : null;
  };
  // Az időgép órái: legfeljebb az utolsó n óra, amelyre a fogyasztás és legalább 5 termelési csoport közölt (jövőbeli óra nincs).
  S.replayIdxs = function (E, nowMs, n) {
    var out = [];
    if (!E || !E.hourly_ts || !E.load || !E.load.actual || !E.generation) return out;
    var lim = (nowMs == null ? Date.now() : nowMs) + 3600000;
    for (var i = E.hourly_ts.length - 1; i >= 0 && out.length < (n || 48); i--) {
      if (Date.parse(E.hourly_ts[i]) > lim || !num(E.load.actual[i])) continue;
      var c = 0; for (var g in E.generation) if (E.generation[g] && num(E.generation[g][i])) c++;
      if (c >= 5) out.unshift(i);
    }
    return out;
  };

  // A teljes modell az ábrához. Visszatérés: null, ha nincs fogyasztási és termelési adat.
  S.K_HZ = 15000; // MW/Hz, a kontinentális szinkronövezet névleges frekvenciatényezője (ENTSO-E üzemi kézikönyv)
  S.model = function (o) {
    var E = o && o.E, D = o && o.D, F = o && o.F, idx = o && o.idx != null ? o.idx : S.pickIdx(E, o && o.nowMs);
    if (idx < 0 || !E || !E.hourly_ts || idx >= E.hourly_ts.length || !E.load || !num(E.load.actual && E.load.actual[idx])) return null;
    var ts = E.hourly_ts[idx], t = Date.parse(ts), m = { idx: idx, ts: ts };
    var G = E.generation, n = 0, tot = 0;
    m.gen = S.TECH.map(function (tk) {
      var v = G[tk[0]] && num(G[tk[0]][idx]) ? G[tk[0]][idx] : null;
      if (v != null) { n++; tot += v; }
      return { key: tk[0], label: tk[1], mw: v, installed: E.installed_mw && num(E.installed_mw[tk[0]]) ? E.installed_mw[tk[0]] : null };
    });
    m.genN = n; m.genComplete = n === S.TECH.length; m.genTotal = tot;
    m.gen.forEach(function (g) { g.share = g.mw != null && tot > 0 ? 100 * g.mw / tot : null; });
    m.load = E.load.actual[idx];
    m.loadForecast = E.load.forecast && num(E.load.forecast[idx]) ? E.load.forecast[idx] : null;
    // határok: fizikai nettó áramlás (pozitív: import). Előbb az engineer.json (azonos órarács), ennek hiányában a data.json.
    var di = D && D.hourly_ts ? D.hourly_ts.indexOf(ts) : -1;
    m.borders = S.BORDERS.map(function (b) {
      var v = null;
      if (E.flows && E.flows[b[0]] && E.flows[b[0]].phys_net && num(E.flows[b[0]].phys_net[idx])) v = E.flows[b[0]].phys_net[idx];
      else if (D && D.borders && di >= 0) {
        var x = D.borders.filter(function (y) { return y.code === b[0]; })[0];
        if (x && x.import_mw && x.export_mw && num(x.import_mw[di]) && num(x.export_mw[di])) v = x.import_mw[di] - x.export_mw[di];
      }
      return { code: b[0], name: b[1], net: v };
    });
    var known = m.borders.filter(function (b) { return b.net != null; });
    m.netKnown = known.length; m.netComplete = known.length === m.borders.length;
    m.net = known.length ? known.reduce(function (a, b) { return a + b.net; }, 0) : null;
    m.imp = known.reduce(function (a, b) { return a + (b.net > 0 ? b.net : 0); }, 0);
    m.exp = known.reduce(function (a, b) { return a + (b.net < 0 ? -b.net : 0); }, 0);
    // Határonkénti adat nélkül (történeti tár tartaléka) csak az összesített nettó import ismert (data.json, csak teljes órára).
    m.netOnly = false;
    if (!known.length && D && di >= 0 && D.net_import_mw && num(D.net_import_mw[di]) && (!D.complete || D.complete[di] !== false)) { m.net = D.net_import_mw[di]; m.netComplete = true; m.netOnly = true; }
    // Ha egy határ az egész időszakban nem közölt (nincs benne egyetlen érték sem), nem várjuk el az „teljes” egyenlegtől.
    if (!m.netOnly && E.flows) {
      var silent = m.borders.filter(function (b) { var a = E.flows[b.code] && E.flows[b.code].phys_net; return b.net == null && !(a && a.some(num)); });
      if (silent.length) { m.silent = silent.map(function (b) { return b.name; }); m.netComplete = known.length + silent.length === m.borders.length && known.length > 0; }
    }
    // egyenleg: fogyasztás − közölt termelés − nettó import = a nem közölt rész (kis termelők, háztartási napelemek) és a veszteség.
    // Csak akkor számoljuk, ha minden termelési csoport és minden határ közölt; különben nem tudjuk.
    m.residual = m.genComplete && m.netComplete ? m.load - m.genTotal - m.net : null;
    // frekvencia
    m.freq = null;
    var mn = F && F.minute;
    if (mn && mn.mean && mn.t0) {
      if (o.idx != null) {
        // visszajátszás: a kiválasztott óra percenkénti értékeinek átlaga (legalább 30 percnyi adat kell hozzá)
        var h = S.hourMean(mn, t);
        if (h) m.freq = { hz: h.mean, ts: ts, hourly: true };
      } else {
        var k = lastIdx(mn.mean, function (i) { return num(mn.mean[i]); });
        if (k >= 0) m.freq = { hz: mn.mean[k], ts: new Date(Date.parse(mn.t0) + k * (mn.step || 60) * 1000).toISOString() };
      }
    }
    // Teljesítmény-egyensúly: mennyi termelés hiányzik (vagy van többlet), hogy a frekvencia pontosan 50 Hz legyen.
    // Becslés: ΔP = (50 − f) · K, ahol K a szinkronövezet hálózati teljesítmény-frekvencia tényezője (ENTSO-E: kb. 15 000 MW/Hz).
    // Az egész kontinentális szinkronövezetre érvényes, nem csak Magyarországra; a pontossága nagyságrendi.
    m.balance = null;
    if (m.freq && num(m.freq.hz)) {
      var dev = 50 - m.freq.hz, bmw = Math.round(Math.abs(dev) * S.K_HZ / 10) * 10;
      m.balance = { mw: bmw, dir: bmw === 0 ? "ok" : dev > 0 ? "hiány" : "többlet", dev: dev };
    }
    // Tárolás: a közölt akkumulátoros telephelyek névleges teljesítménye (a töltés/kisütés nincs közölve).
    m.storage = null;
    var SP = o.P && o.P.plants ? o.P.plants.filter(function (x) { return x.kind === "storage" && num(x.mw); }) : null;
    if (SP && SP.length) m.storage = { n: SP.length, mw: SP.reduce(function (a, x) { return a + x.mw; }, 0) };
    // aktivált szabályozás: az adott órára, ennek hiányában nincs adat
    var I = E.imbalance || {}, B = E.balancing || {};
    m.imbalance = num(I.long && I.long[idx]) || num(I.short && I.short[idx]) ? { long: num(I.long && I.long[idx]) ? I.long[idx] : null, short: num(I.short && I.short[idx]) ? I.short[idx] : null } : null;
    m.afrr = num(B.afrr_up && B.afrr_up[idx]) || num(B.afrr_down && B.afrr_down[idx]) ? { up: num(B.afrr_up && B.afrr_up[idx]) ? B.afrr_up[idx] : null, down: num(B.afrr_down && B.afrr_down[idx]) ? B.afrr_down[idx] : null } : null;
    // átviteli hálózati elemek bejelentett kiesése az adott órában
    m.tx = (E.outages_tx || []).filter(function (x) { return x.start && x.end && active(x, t); });
    m.txCount = E.outages_tx ? m.tx.length : null;
    m.txUnplanned = m.tx.filter(function (x) { return !x.planned; }).length;
    return m;
  };

  // ------------------------------------------------------------ rajzolás
  var reduce = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function el(tag, attrs, parent, txt) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (txt != null) e.textContent = txt;
    if (parent) parent.appendChild(e);
    return e;
  }
  var nf = function (v, d) { return window.GF && GF.nf ? GF.nf(v, d == null ? 0 : d) : String(Math.round(v)); };
  var sg = function (v, d) { return (v > 0 ? "+" : v < 0 ? "−" : "") + nf(Math.abs(v), d); };

  function text(p, x, y, s, cls, extra) {
    var a = { x: x, y: y, "class": "rk-t " + (cls || "") }; if (extra) for (var k in extra) a[k] = extra[k];
    return el("text", a, p, s);
  }
  // több futamú szöveg (nagy szám + kis mértékegység) egy <text> elemben
  function text2(p, x, y, runs, attrs) {
    var t = el("text", Object.assign({ x: x, y: y, "class": "rk-t" }, attrs || {}), p);
    runs.forEach(function (r) { el("tspan", { "class": r[1] }, t, r[0]); });
    return t;
  }
  function box(p, x, y, w, h, o) {
    o = o || {};
    return el("rect", { x: x, y: y, width: w, height: h, rx: o.rx == null ? 10 : o.rx, "class": "rk-box" + (o.dashed ? " rk-dash" : ""), style: o.style || null }, p);
  }
  // áramlás-vonal: az út a haladás irányába van megrajzolva; a vastagság a MW; a szaggatott minta mozog; a végén nyílhegy.
  function flow(p, d, mw, o) {
    o = o || {};
    var w = S.strokeWidth(mw);
    if (!w) { el("path", { d: d, "class": "rk-wire" }, p); return; }
    var col = o.color || "var(--ink2)", dur = S.flowSeconds(mw);
    el("path", { d: d, "class": "rk-pipe", style: "stroke:" + col + ";stroke-width:" + w.toFixed(1) + ";opacity:.28" }, p);
    var a = el("path", { d: d, "class": "rk-run" + (reduce ? "" : " rk-anim"), style: "stroke:" + col + ";stroke-width:" + Math.max(1.6, w * 0.55).toFixed(1) + (reduce ? "" : ";animation-duration:" + dur.toFixed(2) + "s") }, p);
    if (o.head) {
      var h = o.head, s = Math.max(6, w * 0.9 + 4), x = h.x, y = h.y, pts;
      if (h.dir === "r") pts = [[x, y], [x - s, y - s * 0.6], [x - s, y + s * 0.6]];
      else if (h.dir === "l") pts = [[x, y], [x + s, y - s * 0.6], [x + s, y + s * 0.6]];
      else if (h.dir === "u") pts = [[x, y], [x - s * 0.6, y + s], [x + s * 0.6, y + s]];
      else pts = [[x, y], [x - s * 0.6, y - s], [x + s * 0.6, y - s]];
      el("polygon", { points: pts.map(function (q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join(" "), style: "fill:" + col }, p);
    }
    return a;
  }
  function shapeIcon(p, key, x, y, r) {
    var d = root.GFPlants && root.GFPlants.shape ? root.GFPlants.shape(key, r) : null;
    if (d) el("path", { d: d, transform: "translate(" + x + "," + y + ")", style: "fill:var(--s-" + key + ");stroke:var(--surface);stroke-width:1" }, p);
    else el("circle", { cx: x, cy: y, r: r, style: "fill:var(--s-" + key + ")" }, p);
  }
  function val(v, d) { return v == null ? "nincs adat" : nf(v, d); }

  // frekvencia-skála: 49,80–50,20 Hz, a ±50 mHz-es sáv kiemelve, a jelölő a legutóbbi percátlag
  function freqGauge(p, x, y, w, hz) {
    var lo = 49.8, hi = 50.2, X = function (v) { return x + w * Math.max(0, Math.min(1, (v - lo) / (hi - lo))); };
    el("rect", { x: x, y: y, width: w, height: 8, rx: 4, "class": "rk-gtrack" }, p);
    el("rect", { x: X(49.95), y: y, width: X(50.05) - X(49.95), height: 8, "class": "rk-gband" }, p);
    el("line", { x1: X(50), x2: X(50), y1: y - 3, y2: y + 11, "class": "rk-gmid" }, p);
    text(p, x, y + 22, "49,80", "rk-sm rk-mu"); text(p, x + w, y + 22, "50,20 Hz", "rk-sm rk-mu", { "text-anchor": "end" });
    if (hz != null) el("circle", { cx: X(hz), cy: y + 4, r: 6, "class": "rk-gdot" }, p);
  }

  // Az ábra tartalma egy .rk-tartó SVG-ben; compact = keskeny (álló) elrendezés.
  function draw(host, m, compact) {
    host.textContent = "";
    var W = compact ? 420 : 1100, H = compact ? 1330 : 700;
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "A magyar villamosenergia-rendszer összetevői: termelés technológiánként, átviteli és elosztóhálózat, fogyasztás, import és export, rendszeregyensúly, tárolás. Az értékek szövegesen az ábra alatt." }, host);
    svg.setAttribute("class", "rk-svg"); svg.style.cssText = "display:block;width:100%;height:auto";
    var g = el("g", null, svg);
    var gx = 12, gw = compact ? 252 : 272, rowH = 42, step = compact ? 44 : 50, y0 = 40;
    var busX = compact ? 288 : 372, busW = 18, busY = 30, busH = 8 * step + 14;
    var cx = busX + busW / 2;

    // --- termelés
    text(g, gx, 22, "Termelés", "rk-h");
    m.gen.forEach(function (t, i) {
      var y = y0 + i * step, yc = y + rowH / 2;
      box(g, gx, y, gw, rowH, { rx: 8 });
      el("rect", { x: gx, y: y + 6, width: 5, height: rowH - 12, rx: 2.5, style: "fill:var(--s-" + t.key + ")" }, g);
      shapeIcon(g, t.key, gx + 24, yc, 8);
      text(g, gx + 40, y + 18, t.label, "rk-n");
      text(g, gx + 40, y + 34, t.share != null ? nf(t.share, 0) + " % a közöltből" : "nincs közölt termelés", "rk-sm rk-mu");
      if (t.mw == null) text(g, gx + gw - 10, yc + 5, "nincs adat", "rk-sm rk-mu", { "text-anchor": "end" });
      else { text(g, gx + gw - 40, yc + 7, nf(t.mw, 0), "rk-v", { "text-anchor": "end" }); text(g, gx + gw - 10, yc + 7, "MW", "rk-sm rk-mu", { "text-anchor": "end" }); }
      flow(g, "M" + (gx + gw) + "," + yc + " H" + (busX - 6), t.mw, { color: "var(--s-" + t.key + ")", head: t.mw > 0 ? { x: busX, y: yc, dir: "r" } : null });
    });
    text(g, gx, y0 + 8 * step + 14, "Közölt termelés összesen", "rk-sm rk-mu");
    text(g, gx + gw, y0 + 8 * step + 14, (m.genComplete ? "" : "≥ ") + nf(m.genTotal, 0) + " MW", "rk-n", { "text-anchor": "end" });
    if (!m.genComplete) text(g, gx, y0 + 8 * step + 30, "Nem minden csoport közölt: az összeg alsó érték.", "rk-sm rk-mu");

    // --- átviteli hálózat (gerinc)
    el("rect", { x: busX, y: busY, width: busW, height: busH, rx: 9, "class": "rk-bus" }, g);
    text(g, cx, compact ? 18 : 18, "Átviteli hálózat", "rk-h", { "text-anchor": "middle" });
    var supply = m.load;       // az átvitt teljesítmény nagyságrendje: a fogyasztás

    // --- elosztóhálózat és fogyasztás
    var bx = compact ? 12 : 700, bw = compact ? 396 : 384;
    var dist, cons, bal, sto;
    if (!compact) { dist = { x: 470, y: 96, w: 150, h: 104 }; sto = { x: 470, y: 258, w: 150, h: 104 }; cons = { x: 700, y: 40, w: 384, h: 176 }; bal = { x: 700, y: 240, w: 384, h: 216 }; }
    else { cons = { x: 12, y: 470, w: 396, h: 176 }; dist = null; bal = { x: 12, y: 664, w: 396, h: 216 }; sto = { x: 12, y: 898, w: 396, h: 84 }; }

    // transzformátor-jelkép és elosztóhálózat
    if (!compact) {
      flow(g, "M" + (busX + busW) + "," + (dist.y + dist.h / 2) + " H" + dist.x, supply, { color: "var(--ink2)", head: { x: dist.x - 2, y: dist.y + dist.h / 2, dir: "r" } });
      el("circle", { cx: 422, cy: dist.y + dist.h / 2, r: 11, "class": "rk-tr" }, g); el("circle", { cx: 434, cy: dist.y + dist.h / 2, r: 11, "class": "rk-tr" }, g);
      text(g, 428, dist.y + dist.h / 2 - 20, "alállomás", "rk-sm rk-mu", { "text-anchor": "middle" });
      box(g, dist.x, dist.y, dist.w, dist.h, { dashed: true });
      text(g, dist.x + dist.w / 2, dist.y + 28, "Elosztóhálózat", "rk-h", { "text-anchor": "middle" });
      text(g, dist.x + dist.w / 2, dist.y + 50, "120 kV és alatta", "rk-sm rk-mu", { "text-anchor": "middle" });
      text(g, dist.x + dist.w / 2, dist.y + 76, "mérés nem közölt", "rk-sm rk-mu", { "text-anchor": "middle" });
      flow(g, "M" + (dist.x + dist.w) + "," + (dist.y + dist.h / 2) + " H" + (cons.x - 4), supply, { color: "var(--ink2)", head: { x: cons.x, y: dist.y + dist.h / 2, dir: "r" } });
    } else {
      flow(g, "M" + cx + "," + (busY + busH) + " V" + (cons.y - 6), supply, { color: "var(--ink2)", head: { x: cx, y: cons.y, dir: "d" } });
      text(g, cx - 14, busY + busH + 34, "alállomás, elosztóhálózat", "rk-sm rk-mu", { "text-anchor": "end" });
      text(g, cx - 14, busY + busH + 52, "120 kV és alatta, mérés nem közölt", "rk-sm rk-mu", { "text-anchor": "end" });
    }

    // --- fogyasztás
    box(g, cons.x, cons.y, cons.w, cons.h);
    text(g, cons.x + 16, cons.y + 26, "Fogyasztás", "rk-h");
    text2(g, cons.x + 16, cons.y + 72, [[nf(m.load, 0), "rk-big"], [" MW", "rk-n rk-mu"]]);
    var sub = m.loadForecast != null ? "day-ahead előrejelzés " + nf(m.loadForecast, 0) + " MW, eltérés " + sg(m.load - m.loadForecast, 0) + " MW" : "day-ahead előrejelzés: nincs adat";
    text(g, cons.x + 16, cons.y + 96, sub, "rk-sm rk-mu");
    // az ellátás forrása: közölt termelés + nettó import + nem közölt rész = fogyasztás
    var parts = [{ k: "Közölt termelés", v: m.genTotal, c: "var(--ink2)" }, { k: "Nettó import", v: m.net, c: "var(--turq)" }, { k: "Nem közölt rész", v: m.residual, c: "var(--muted)" }];
    var pos = parts.filter(function (q) { return q.v != null && q.v > 0; }), sum = pos.reduce(function (a, q) { return a + q.v; }, 0), bwid = cons.w - 32, xx = cons.x + 16, by = cons.y + 112;
    if (sum > 0) pos.forEach(function (q) { var w = bwid * q.v / sum; el("rect", { x: xx, y: by, width: Math.max(1, w - 2), height: 12, rx: 3, style: "fill:" + q.c + (q.k === "Nem közölt rész" ? ";opacity:.55" : "") }, g); xx += w; });
    var pv = function (q) { return q.k + " " + (q.v == null ? "nincs adat" : (q.k === "Közölt termelés" ? (m.genComplete ? "" : "≥ ") + nf(q.v, 0) : q.k === "Nem közölt rész" && q.v >= 0 ? nf(q.v, 0) : sg(q.v, 0)) + " MW"); };
    text(g, cons.x + 16, cons.y + 142, pv(parts[0]) + "  ·  " + pv(parts[1]), "rk-sm");
    text(g, cons.x + 16, cons.y + 162, pv(parts[2]) + " (számított)", "rk-sm");

    // --- rendszeregyensúly
    box(g, bal.x, bal.y, bal.w, bal.h);
    text(g, bal.x + 16, bal.y + 26, "Rendszeregyensúly", "rk-h");
    if (m.freq) text2(g, bal.x + 16, bal.y + 66, [[nf(m.freq.hz, 3), "rk-bigm"], [" Hz", "rk-n rk-mu"]]); else text(g, bal.x + 16, bal.y + 66, "nincs adat", "rk-n rk-mu");
    text(g, bal.x + 16, bal.y + 84, "hálózati frekvencia" + (m.freq && m.freq.hourly ? ", órás átlag" : m.freq && window.GF && GF.stamp ? ", " + (/(\d{1,2}:\d{2})/.exec(GF.stamp(m.freq.ts)) || [0, ""])[1] : ""), "rk-sm rk-mu");
    freqGauge(g, bal.x + 16, bal.y + 100, bal.w - 32, m.freq ? m.freq.hz : null);
    var ry = bal.y + 142;
    text(g, bal.x + 16, ry, "Teljesítmény-egyensúly", "rk-sm rk-mu");
    text(g, bal.x + bal.w - 16, ry, S.balanceText(m), "rk-sm", { "text-anchor": "end" });
    text(g, bal.x + 16, ry + 15, m.balance ? "nem magyar: az egész európai rendszerre (becslés)" : "", "rk-sm rk-mu");
    ry += 20;
    text(g, bal.x + 16, ry + 20, "Aktivált aFRR", "rk-sm rk-mu");
    text(g, bal.x + bal.w - 16, ry + 20, m.afrr ? "fel " + val(m.afrr.up, 0) + " · le " + val(m.afrr.down, 0) + " MW" : "nincs adat", "rk-sm", { "text-anchor": "end" });
    text(g, bal.x + 16, ry + 40, "Átviteli kiesés bejelentve", "rk-sm rk-mu");
    text(g, bal.x + bal.w - 16, ry + 40, m.txCount == null ? "nincs adat" : m.txCount + " elem" + (m.txUnplanned ? ", ebből nem tervezett: " + m.txUnplanned : ""), "rk-sm", { "text-anchor": "end" });

    // --- tárolás: a közölt akkumulátoros telephelyek névleges teljesítménye; a pillanatnyi töltés/kisütés nem mért
    box(g, sto.x, sto.y, sto.w, sto.h, { dashed: true });
    var st = m.storage;
    if (!compact) {
      text(g, sto.x + sto.w / 2, sto.y + 26, "Tárolás", "rk-h", { "text-anchor": "middle" });
      if (st) {
        text2(g, sto.x + sto.w / 2, sto.y + 58, [[nf(st.mw, 0), "rk-bigm"], [" MW", "rk-n rk-mu"]], { "text-anchor": "middle" });
        text(g, sto.x + sto.w / 2, sto.y + 76, "névleges, " + st.n + " tároló", "rk-sm rk-mu", { "text-anchor": "middle" });
        text(g, sto.x + sto.w / 2, sto.y + 92, "a töltés nem mért", "rk-sm rk-mu", { "text-anchor": "middle" });
      } else text(g, sto.x + sto.w / 2, sto.y + 54, "nincs adat", "rk-n rk-mu", { "text-anchor": "middle" });
      el("path", { d: "M" + (busX + busW) + "," + (sto.y + sto.h / 2) + " H" + sto.x, "class": "rk-wire rk-thin" }, g);
    } else {
      text(g, sto.x + 16, sto.y + 26, "Tárolás", "rk-h");
      text(g, sto.x + 16, sto.y + 50, st ? nf(st.mw, 0) + " MW névleges, " + st.n + " akkumulátoros tároló" : "nincs adat", "rk-n" + (st ? "" : " rk-mu"));
      text(g, sto.x + 16, sto.y + 70, st ? "a töltés és kisütés nem mért" : "", "rk-sm rk-mu");
    }

    // --- határkeresztező kapcsolatok
    var laneY = compact ? 1046 : 526;
    text(g, compact ? 12 : 16, laneY - (compact ? 24 : 40), "Határkeresztező kapcsolatok", "rk-h");
    text(g, compact ? 12 : (W - 16), laneY - (compact ? 6 : 40), "fizikai áramlás: + import, − export", "rk-sm rk-mu", compact ? null : { "text-anchor": "end" });
    if (!compact) {
      var nodeY = 600, nw = 124, nh = 64, nx0 = 14, nst = 158;
      // az út iránya: import esetén a sín felől a gerinc felé; export esetén fordítva
      var topY = busY + busH + 4, imp0 = m.net != null && m.net > 0;
      flow(g, imp0 ? "M" + cx + "," + (laneY - 2) + " V" + (topY + 2) : "M" + cx + "," + topY + " V" + (laneY - 4), m.net == null ? 0 : Math.abs(m.net), { color: imp0 ? "var(--turq)" : "var(--borange)", head: m.net ? { x: cx, y: imp0 ? topY : laneY, dir: imp0 ? "u" : "d" } : null });
      el("line", { x1: nx0 + nw / 2, x2: nx0 + 6 * nst + nw / 2, y1: laneY, y2: laneY, "class": "rk-lane" }, g);
      text(g, cx + 14, laneY - 14, m.net == null ? "nettó: nincs adat" : "nettó " + sg(m.net, 0) + " MW " + (m.net >= 0 ? "import" : "export") + (m.netComplete ? "" : " (nem minden határ közölt)"), "rk-sm");
      m.borders.forEach(function (b, i) {
        var x = nx0 + i * nst, mx = x + nw / 2;
        box(g, x, nodeY, nw, nh, { rx: 8 });
        text(g, mx, nodeY + 22, b.name, "rk-n", { "text-anchor": "middle" });
        text(g, mx, nodeY + 46, b.net == null ? "nincs adat" : sg(b.net, 0) + " MW", b.net == null ? "rk-sm rk-mu" : "rk-v2", { "text-anchor": "middle" });
        if (b.net != null && Math.abs(b.net) >= 1) {
          var imp = b.net > 0;
          flow(g, imp ? "M" + mx + "," + nodeY + " V" + (laneY + 4) : "M" + mx + "," + (laneY + 2) + " V" + (nodeY - 4), Math.abs(b.net), { color: imp ? "var(--turq)" : "var(--borange)", head: { x: mx, y: imp ? laneY : nodeY, dir: imp ? "u" : "d" } });
        }
      });
    } else {
      var yy = laneY + 4;
      m.borders.forEach(function (b, i) {
        var y = yy + i * 34;
        box(g, 12, y, 396, 28, { rx: 6 });
        text(g, 24, y + 19, b.name, "rk-n");
        text(g, 396, y + 19, b.net == null ? "nincs adat" : sg(b.net, 0) + " MW" + (b.net > 0 ? " import" : b.net < 0 ? " export" : ""), b.net == null ? "rk-sm rk-mu" : "rk-v2", { "text-anchor": "end" });
        if (b.net != null && Math.abs(b.net) >= 1) el("rect", { x: 128, y: y + 11, width: Math.min(110, 6 + Math.sqrt(Math.abs(b.net)) * 3.2), height: 6, rx: 3, style: "fill:" + (b.net > 0 ? "var(--turq)" : "var(--borange)") }, g);
      });
      text(g, 12, yy + 7 * 34 + 18, m.net == null ? "nettó: nincs adat" : "nettó " + sg(m.net, 0) + " MW " + (m.net >= 0 ? "import" : "export") + (m.netComplete ? "" : " (nem minden határ közölt)"), "rk-n");
    }
  }

  // „hiány ≈ 570 MW” / „többlet ≈ 570 MW”: az 50 Hz-es egyensúlyhoz hiányzó vagy felesleges teljesítmény (becslés)
  S.balanceText = function (m) {
    if (!m.balance) return "nincs adat";
    return m.balance.dir === "ok" ? "kiegyensúlyozott (< 5 MW)" : m.balance.dir + " ≈ " + nf(m.balance.mw, 0) + " MW";
  };

  // szöveges értékek az ábra alatt (akadálymentes és kereshető)
  S.textRows = function (m) {
    var r = [], f = nf;
    m.gen.forEach(function (t) { r.push([t.label, t.mw == null ? "nincs adat" : f(t.mw, 0) + " MW" + (t.share != null ? " (" + f(t.share, 0) + " %)" : "")]); });
    r.push(["Közölt termelés összesen", (m.genComplete ? "" : "legalább ") + f(m.genTotal, 0) + " MW"]);
    r.push(["Fogyasztás", f(m.load, 0) + " MW" + (m.loadForecast != null ? " (day-ahead előrejelzés " + f(m.loadForecast, 0) + " MW)" : "")]);
    m.borders.forEach(function (b) { r.push([b.name + ", fizikai nettó áramlás", b.net == null ? "nincs adat" : sg(b.net, 0) + " MW (" + (b.net >= 0 ? "import" : "export") + ")"]); });
    r.push(["Nettó import", m.net == null ? "nincs adat" : sg(m.net, 0) + " MW" + (m.netComplete ? "" : " (nem minden határ közölt)")]);
    r.push(["Nem közölt rész (számított)", m.residual == null ? "nincs adat" : sg(m.residual, 0) + " MW"]);
    r.push(["Hálózati frekvencia", m.freq ? f(m.freq.hz, 3) + " Hz" : "nincs adat"]);
    r.push(["Teljesítmény-egyensúly (becslés)", S.balanceText(m) + (m.balance ? " az 50 Hz-hez, az egész európai szinkronrendszerre (nem csak Magyarországra)" : "")]);
    r.push(["Tárolás", m.storage ? m.storage.n + " akkumulátoros tároló, összesen " + f(m.storage.mw, 0) + " MW névleges teljesítmény (töltés és kisütés nem mért)" : "nincs adat"]);
    return r;
  };

  // Betölti az ábrát a hostba; keskeny képernyőn álló elrendezés. Visszaadja a modellt (vagy null).
  S.mount = function (host, o) {
    var m = S.model(o);
    if (!m) { host.textContent = ""; var p = document.createElement("p"); p.className = "nodata"; p.textContent = "A rendszerábra most nem készíthető el: nincs elég közölt fogyasztási és termelési adat."; host.appendChild(p); return null; }
    var wide = null;
    function render() {
      var w = host.clientWidth || (typeof window !== "undefined" ? window.innerWidth : 1100), compact = w < 760;
      if (compact === wide) return;
      wide = compact; draw(host, m, compact);
    }
    render();
    if (typeof window !== "undefined") {
      if (host.__rkOff) host.__rkOff();
      var t, onR = function () { clearTimeout(t); t = setTimeout(render, 120); };
      window.addEventListener("resize", onR);
      host.__rkOff = function () { window.removeEventListener("resize", onR); clearTimeout(t); };
    }
    return m;
  };

  S.draw = draw;
  if (typeof module !== "undefined" && module.exports) module.exports = S;
  root.GFSystem = S;
})(typeof window !== "undefined" ? window : globalThis);
