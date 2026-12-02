/* GridFlow – technológiánkénti kapacitás, tényleges termelés és kihasználtság (az Erőművek szakasz alapja).
   Tiszta számítások, Node-ban tesztelhetők (tests/test_gfcap.js). Csak az engineer.json meglévő mezőit használja:
   installed_mw (ENTSO-E 14.1.A, MW), generation (16.1.B&C, óránkénti MW), outages_gen (15.1.A&B), units / unit_capacity (16.1.A, 14.1.B).
   Elvek: a hiányzó érték nem nulla; a beépített teljesítmény, a rendelkezésre álló teljesítmény és a tényleges termelés három külön mennyiség;
   a kihasználtság = tényleges termelés / beépített teljesítmény (nem műszaki rendelkezésre állás); semmit nem találunk ki. */
(function (root) {
  "use strict";
  var C = {};

  // sorrend és magyar név: a felületen mindenhol ez
  C.GROUPS = [["nuclear", "Atomenergia"], ["gas", "Földgáz"], ["coal", "Szén és lignit"], ["solar", "Napenergia"], ["wind", "Szélenergia"], ["bio", "Biomassza"], ["hydro", "Vízenergia"], ["other", "Egyéb termelők"]];
  C.label = function (g) { for (var i = 0; i < C.GROUPS.length; i++) if (C.GROUPS[i][0] === g) return C.GROUPS[i][1]; return g; };

  function num(v) { return v != null && isFinite(v); }
  function norm(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  // Gyűjtő (szabályozási központ) és kódnevű tétel: nem egyedi erőmű (ugyanaz a szabály, mint a GFPlants.unitKind-ban).
  C.kind = function (name) {
    if (root.GFPlants && root.GFPlants.unitKind) return root.GFPlants.unitKind({ name: name });
    var n = norm(name).trim(), s = String(name == null ? "" : name).trim();
    if (/szabalyoz(o|asi)\s+kozpont/.test(n)) return "center";
    if (/^[^\s]+$/.test(s) && /[a-zA-ZÁÉÍÓÖŐÚÜŰ]/.test(s) && (s === s.toUpperCase() || /(uz|R|SZK)$/.test(s) || /\d/.test(s))) return "code";
    return "named";
  };

  // Az utolsó óra, amelyre legalább minReported csoport közölt termelést és nem a jövőben van (ts <= nowMs + 1 óra).
  C.lastIdx = function (E, nowMs, minReported) {
    if (!E || !E.hourly_ts || !E.generation) return -1;
    var ts = E.hourly_ts, lim = (nowMs == null ? Date.now() : nowMs) + 3600000, G = E.generation, min = minReported || 5;
    for (var i = ts.length - 1; i >= 0; i--) {
      if (Date.parse(ts[i]) > lim) continue;
      var c = 0;
      for (var g in G) if (G[g] && num(G[g][i])) c++;
      if (c >= min) return i;
    }
    return -1;
  };

  // A kiesés az adott pillanatban érvényes-e.
  function active(o, t) { return Date.parse(o.start) <= t && t < Date.parse(o.end); }

  // Van-e a csoportban névvel azonosítható egység (ekkor a bejelentett kiesésekből a rendelkezésre állás számolható)?
  function availKnown(E, g) {
    // a 16.1.A egységek (blokkszintű mérés) mind valódi termelőegységek, a kódnevű/gyűjtő tételt csak a 14.1.B listában szűrjük
    var us = (E.units || []).filter(function (u) { return u.group === g && C.kind(u.name) !== "center"; });
    var cs = (E.unit_capacity || []).filter(function (u) { return u.group === g && u.mw > 0 && C.kind(u.name) === "named"; });
    return us.length + cs.length > 0;
  }

  // A táblázat: egy sor csoportonként.
  C.table = function (E, opt) {
    opt = opt || {};
    var idx = C.lastIdx(E, opt.nowMs, 5);
    if (idx < 0) return null;
    // opt.atMs: a bejelentett kiesések erre a pillanatra érvényesek (pl. a holnapi árcsúcs idejére); a tényleges termelés mindig az utolsó közölt órára vonatkozik.
    var ts = E.hourly_ts, t = opt.atMs != null ? opt.atMs : Date.parse(ts[idx]), inst = E.installed_mw || {}, G = E.generation, rows = [];
    var outs = (E.outages_gen || []).filter(function (o) { return o.start && o.end && active(o, t); });
    C.GROUPS.forEach(function (gl) {
      var g = gl[0], gen = G[g] && num(G[g][idx]) ? G[g][idx] : null, ic = num(inst[g]) && inst[g] > 0 ? inst[g] : null;
      // 24 órás átlag: legalább 18 közölt órából
      var s = 0, n = 0;
      for (var k = Math.max(0, idx - 23); k <= idx; k++) if (G[g] && num(G[g][k])) { s += G[g][k]; n++; }
      var avg = n >= 18 ? s / n : null;
      var known = availKnown(E, g), un = null, list = [];
      if (known) {
        un = 0;
        outs.forEach(function (o) {
          if (o.group !== g || C.kind(o.name) !== "named" || !num(o.nominal_mw) || !num(o.avail_mw)) return;
          var d = Math.max(0, o.nominal_mw - o.avail_mw);
          if (d > 0) { un += d; list.push({ name: o.name, avail: o.avail_mw, nominal: o.nominal_mw, planned: !!o.planned, d: d }); }
        });
      }
      var util = gen != null && ic ? 100 * gen / ic : null;
      rows.push({
        group: g, label: gl[1], installed: ic, gen: gen, util: util, over: util != null && util > 100.5,
        avg24: avg, avg24n: n, util24: avg != null && ic ? 100 * avg / ic : null,
        unavailable: un, available: un != null && ic ? Math.max(0, ic - un) : null, availKnown: known, outages: list
      });
    });
    var all = rows.every(function (r) { return r.gen != null; });
    return {
      idx: idx, ts: ts[idx], rows: rows,
      totalGen: all ? rows.reduce(function (a, r) { return a + r.gen; }, 0) : null,
      totalInstalled: rows.every(function (r) { return r.installed != null; }) ? rows.reduce(function (a, r) { return a + r.installed; }, 0) : null
    };
  };

  // Egy csoport termelési görbéje az utolsó közölt óráig, legfeljebb hours órára visszamenőleg (hiány = null, nem nulla).
  C.series = function (E, g, idxEnd, hours) {
    var a = Math.max(0, idxEnd - (hours || 168) + 1), ts = [], v = [];
    for (var i = a; i <= idxEnd; i++) { ts.push(E.hourly_ts[i]); v.push(E.generation[g] && num(E.generation[g][i]) ? E.generation[g][i] : null); }
    return { ts: ts, values: v };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = C;
  root.GFCap = C;
})(typeof window !== "undefined" ? window : globalThis);
