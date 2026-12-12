/* GridFlow – Kiesések (GFOutage): az erőművek, az átviteli határkeresztező vezetékek és a földgáz-létesítmények közölt kiesései.
   Források: ENTSO-E átláthatósági platform (engineer.json: outages_gen, outages_tx) és a HUPX Inside Information Platform REMIT-közlései (hupx.json: items, gas).
   Szabályok: csak közölt adat. A „bejelentett” nem „mért”: a közlés időpontja és forrása mindig látszik.
   A két forrás részben ugyanazt a kiesést közli, de az egységeik nem párosíthatók, ezért az összegeket forrásonként külön adjuk, nem adjuk össze.
   A hiányzó MW-érték nem nulla: az ilyen közlés szerepel a listában, az összegben nem.
   Tiszta függvények (Node-ban tesztelhetők: tests/test_gfoutage.js) + a kirajzoló (O.mount, O.mountGas). */
(function (root) {
  "use strict";
  var O = root.GFOutage = root.GFOutage || {};

  var FUEL = { nuclear: "Atom", gas: "Földgáz", coal: "Szén, lignit", bio: "Biomassza, hulladék", hydro: "Víz", wind: "Szél", solar: "Nap", other: "Egyéb" };
  var FUEL_VAR = { nuclear: "--s-nuclear", gas: "--s-gas", coal: "--s-coal", bio: "--s-bio", hydro: "--s-hydro", wind: "--s-wind", solar: "--s-solar", other: "--s-other" };
  O.FUEL = FUEL;
  // A HUPX-közlés résztvevője alapján az erőmű azonosítója a plants3.json-ban (csak biztosan ismert megfeleltetések).
  O.ALIAS = [[/Paksi Atom/i, "paks"], [/M[áa]tra Energia/i, "matra"]];
  var STALE_H = 6;

  function num(v) { return v != null && v !== "" && isFinite(v); }
  function ms(s) { var t = Date.parse(s); return isFinite(t) ? t : null; }

  O.fuelKey = function (group, type) {
    var g = String(group || "").toLowerCase(), t = String(type || "").toLowerCase();
    if (FUEL[g]) return g;
    if (/nuclear/.test(t)) return "nuclear";
    if (/gas/.test(t)) return "gas";
    if (/coal|lignite|oil|peat/.test(t)) return "coal";
    if (/biomass|waste|biogas|geothermal/.test(t)) return "bio";
    if (/hydro|water/.test(t)) return "hydro";
    if (/wind/.test(t)) return "wind";
    if (/solar/.test(t)) return "solar";
    return "other";
  };

  // A jogi forma elhagyásával rövid szervezetnév (a teljes név a title-ben marad).
  O.shortOrg = function (s) {
    var t = String(s || "").replace(/(Zártkörűen Működő |Nyilvánosan Működő )?Részvénytársaság|Korlátolt Felelősségű Társaság|\bZrt\.?|\bKft\.?|\bSRL\b|\bS\.?A\.?\b|\bSC\b/gi, " ").replace(/\s+/g, " ").trim();
    var w = t.split(" "); if (w.length > 3) t = w.slice(0, 3).join(" ");
    return t;
  };

  function state(startMs, endMs, now) { return startMs <= now && endMs > now ? "active" : startMs > now ? "upcoming" : "ended"; }

  function label(src, name, participant) {
    name = String(name || "").trim();
    if (src === "ENTSO-E") return name || "ismeretlen egység";
    var org = O.shortOrg(participant);
    if (!name) return org || "ismeretlen egység";
    if (/^(unit|blokk|gép|\d+\.?\s*blokk|[a-z]{1,4}_)/i.test(name) || name.length <= 8) return (org ? org + " – " : "") + name;
    return name;
  }

  // Összevonás: azonos forrás, név, időszak és tervezettség = egy kiesés több közlése (pl. Paks két turbógenerátora), a MW-ok összeadódnak.
  function merge(list) {
    var by = {}, out = [];
    list.forEach(function (e) {
      var k = [e.src, e.name, e.startMs, e.endMs, e.planned].join("|"), g = by[k];
      if (!g) { by[k] = g = e; out.push(g); return; }
      g.n++;
      ["nominalMw", "availMw", "unavailMw"].forEach(function (f) { if (num(e[f])) g[f] = (num(g[f]) ? g[f] : 0) + e[f]; });
    });
    return out;
  }

  function genEvents(E, X, now) {
    var L = [];
    ((E && E.outages_gen) || []).forEach(function (o) {
      var s = ms(o.start), e = ms(o.end); if (s == null || e == null) return;
      var nom = num(o.nominal_mw) ? +o.nominal_mw : null, av = num(o.avail_mw) ? +o.avail_mw : null;
      L.push({ src: "ENTSO-E", kind: "gen", name: o.name || "", label: label("ENTSO-E", o.name), org: "", fuel: O.fuelKey(o.group, o.type), planned: o.planned == null ? null : !!o.planned,
        startMs: s, endMs: e, nominalMw: nom, availMw: av, unavailMw: nom != null && av != null ? Math.max(0, nom - av) : null, reason: "", n: 1 });
    });
    ((X && X.items) || []).forEach(function (i) {
      if (!/production|generation/i.test(String(i.event_type || ""))) return;
      var s = ms(i.start), e = i.open_end ? Infinity : ms(i.end); if (s == null || e == null) return;
      var nom = num(i.nominal_mw) ? +i.nominal_mw : null, av = num(i.avail_mw) ? +i.avail_mw : null;
      var un = num(i.unavail_mw) ? +i.unavail_mw : (nom != null && av != null ? Math.max(0, nom - av) : null);
      L.push({ src: "HUPX", kind: "gen", name: i.name || "", label: label("HUPX", i.name, i.participant), org: i.participant || "", fuel: O.fuelKey("", i.type), planned: i.planned == null ? null : !!i.planned,
        startMs: s, endMs: e, nominalMw: nom, availMw: av, unavailMw: un, reason: i.reason_hu || i.reason || "", n: 1 });
    });
    return merge(L).map(function (e) { e.state = state(e.startMs, e.endMs, now); return e; });
  }

  function txEvents(E, now) {
    var L = [];
    ((E && E.outages_tx) || []).forEach(function (o) {
      var s = ms(o.start), e = ms(o.end); if (s == null || e == null) return;
      L.push({ src: "ENTSO-E", kind: "tx", border: o.border || "", from: o.from || "", to: o.to || "", label: (o.from || "?") + " → " + (o.to || "?"), planned: o.planned == null ? null : !!o.planned,
        startMs: s, endMs: e, availMw: num(o.avail_mw) ? +o.avail_mw : null, state: state(s, e, now) });
    });
    return L;
  }

  var GAS_WHAT = [[/storage/i, "Tároló (munkagáz)"], [/injection/i, "Besajtolás"], [/withdrawal/i, "Kitermelés"], [/entry/i, "Betáplálási pont"], [/exit/i, "Kiadási pont"], [/compress/i, "Kompresszor"]];
  function gasWhat(t) { for (var i = 0; i < GAS_WHAT.length; i++) if (GAS_WHAT[i][0].test(t || "")) return GAS_WHAT[i][1]; return String(t || "közlés").replace(/ unavailability/i, ""); }

  function gasEvents(X, now) {
    var L = [];
    ((X && X.gas) || []).forEach(function (g) {
      var s = ms(g.start), e = g.open_end ? Infinity : ms(g.end); if (s == null) return; if (e == null) e = Infinity;
      L.push({ src: "HUPX", kind: "gas", facility: g.facility || g.name || "", what: gasWhat(g.event_type), type: String(g.event_type || ""), planned: g.planned == null ? null : !!g.planned,
        unit: g.unit || "", installed: num(g.installed) ? +g.installed : null, unavailable: num(g.unavailable) ? +g.unavailable : null, available: num(g.available) ? +g.available : null,
        startMs: s, endMs: e, reason: g.reason_hu || g.reason || "", state: state(s, e, now) });
    });
    return L;
  }

  // opt: {pastMs (az ennyi ideje véget ért kiesések még látszanak, alap 3 nap), aheadMs (alap 21 nap)}
  O.collect = function (E, X, nowMs, opt) {
    opt = opt || {}; var now = nowMs != null ? nowMs : Date.now(), past = opt.pastMs != null ? opt.pastMs : 3 * 864e5, ahead = opt.aheadMs != null ? opt.aheadMs : 21 * 864e5;
    var keep = function (e) { return e.state === "active" || (e.state === "upcoming" && e.startMs <= now + ahead) || (e.state === "ended" && e.endMs >= now - past); };
    var gen = genEvents(E, X, now).filter(keep), tx = txEvents(E, now).filter(keep), gas = gasEvents(X, now).filter(keep);
    var hx = X && X.generated_utc ? ms(X.generated_utc) : null;
    return { gen: gen, tx: tx, gas: gas, nowMs: now, hasE: !!(E && E.outages_gen), hasTx: !!(E && E.outages_tx), hasX: !!X, hupxAgeH: hx != null ? (now - hx) / 36e5 : null, hupxStale: hx != null && (now - hx) / 36e5 > STALE_H };
  };

  var byOrder = function (a, b) {
    var sa = a.state === "active" ? 0 : a.state === "upcoming" ? 1 : 2, sb = b.state === "active" ? 0 : b.state === "upcoming" ? 1 : 2;
    if (sa !== sb) return sa - sb;
    if (sa === 0) return (b.unavailMw || 0) - (a.unavailMw || 0) || a.endMs - b.endMs;
    return a.startMs - b.startMs;
  };
  O.sort = function (list) { return list.slice().sort(byOrder); };

  // Két forrás, egy erőmű: a megjelenítésben (nem az összegzésben) az azonos erőműre vonatkozó közléseket egy csoportba vonjuk.
  // A csoportból a nagyobb összeget közlő forrás sorai maradnak, a másik forrás közlése a kártyán „ugyanerről közli” sorként látszik.
  // Csak azonosítható erőműnél (Paks, Mátra) vonunk össze; ami nem azonosítható, külön marad. Az összegeket nem adjuk össze.
  var PLANT_KEY = [[/Paksi/i, "paks"], [/M[áa]trai|M[áa]tra Energia/i, "matra"]];
  function plantKey(e) { var t = (e.org || "") + " " + (e.name || ""); for (var i = 0; i < PLANT_KEY.length; i++) if (PLANT_KEY[i][0].test(t)) return PLANT_KEY[i][1]; return null; }
  O.dedupe = function (list) {
    var by = {};
    list.forEach(function (e) { var k = plantKey(e); if (k && e.state !== "ended") (by[k] = by[k] || []).push(e); });
    var drop = {}, out = [];
    Object.keys(by).forEach(function (k) {
      var g = by[k], tot = {}, srcs = [];
      g.forEach(function (e) { if (srcs.indexOf(e.src) < 0) srcs.push(e.src); if (e.state === "active") tot[e.src] = (tot[e.src] || 0) + (num(e.unavailMw) ? e.unavailMw : 0); });
      if (srcs.length < 2) return;
      var keep = srcs.slice().sort(function (a, b) { return (tot[b] || 0) - (tot[a] || 0) || (a === "HUPX" ? -1 : 1); })[0];
      var kept = g.filter(function (e) { return e.src === keep; }), lost = g.filter(function (e) { return e.src !== keep; });
      if (!kept.length) return;
      kept[0].also = lost.map(function (e) { return { src: e.src, unavailMw: e.unavailMw, startMs: e.startMs, endMs: e.endMs, planned: e.planned, state: e.state }; });
      lost.forEach(function (e) { drop[e.src + "|" + e.name + "|" + e.startMs + "|" + e.endMs + "|" + e.planned] = 1; });
    });
    list.forEach(function (e) { if (!drop[e.src + "|" + e.name + "|" + e.startMs + "|" + e.endMs + "|" + e.planned]) out.push(e); });
    return out;
  };

  // Egyetlen fő szám: a nagyobb összeget közlő forrás; a másik forrás összege mellette, összeadás nélkül.
  O.headline = function (sm) {
    var ks = Object.keys(sm); if (!ks.length) return null;
    var tot = function (k) { var s = sm[k]; return s.planned + s.unplanned + s.unknown; };
    ks.sort(function (a, b) { return tot(b) - tot(a); });
    return { main: sm[ks[0]], others: ks.slice(1).map(function (k) { return { src: k, mw: tot(k), count: sm[k].count }; }) };
  };

  // Összegzés a most érvényes termelői kiesésekből, forrásonként. Az ismeretlen tervezettségű vagy MW-érték nélküli közlés külön számláló.
  O.summary = function (gen) {
    var res = {};
    gen.filter(function (e) { return e.state === "active"; }).forEach(function (e) {
      var s = res[e.src] = res[e.src] || { src: e.src, planned: 0, unplanned: 0, unknown: 0, noMw: 0, count: 0, byFuel: {} };
      s.count++;
      if (!num(e.unavailMw)) { s.noMw++; return; }
      var k = e.planned === true ? "planned" : e.planned === false ? "unplanned" : "unknown";
      s[k] += e.unavailMw;
      var f = s.byFuel[e.fuel] = s.byFuel[e.fuel] || { planned: 0, unplanned: 0, unknown: 0 }; f[k] += e.unavailMw;
    });
    return res;
  };

  // Az erőműhöz rendelt közlések (térképjel, adatlap). matchName: GFPlants.matchName (ENTSO-E név szerint); a HUPX a résztvevő szerinti ALIAS-szal.
  O.byPlant = function (gen, plants, matchName) {
    var out = {};
    gen.forEach(function (e) {
      var id = null;
      if (e.src === "ENTSO-E" && matchName) { var m = matchName(plants, e.name, e.fuel); if (m && m.plant) id = m.plant.id; }
      if (!id && e.org) for (var i = 0; i < O.ALIAS.length; i++) if (O.ALIAS[i][0].test(e.org)) { id = O.ALIAS[i][1]; break; }
      if (!id) return;
      e.plantId = id;
      (out[id] = out[id] || []).push(e);
    });
    return out;
  };
  // A térképjel adatai egy erőműre: csak az éppen érvényes közlésekből; forrásonként külön, a nagyobbat mutatjuk (nem összeadjuk).
  O.markerFor = function (evs, nowMs) {
    var act = (evs || []).filter(function (e) { return e.startMs <= nowMs && e.endMs > nowMs; });
    if (!act.length) return null;
    var best = null, tot = {};
    act.forEach(function (e) { if (num(e.unavailMw)) tot[e.src] = (tot[e.src] || 0) + e.unavailMw; });
    Object.keys(tot).forEach(function (s) { if (!best || tot[s] > best.mw) best = { mw: tot[s], src: s }; });
    var unplanned = act.some(function (e) { return e.planned === false; });
    return { mw: best ? best.mw : null, src: best ? best.src : act[0].src, planned: !unplanned, n: act.length };
  };

  // Térképjelek egy lépésben: {erőmű-azonosító: jel} az éppen érvényes közlések alapján (csak azok az erőművek, amelyekhez a közlés biztosan hozzárendelhető).
  O.markers = function (E, X, nowMs, plants, matchName) {
    var C = O.collect(E, X, nowMs), bp = O.byPlant(C.gen, plants || [], matchName), out = {};
    Object.keys(bp).forEach(function (id) { var m = O.markerFor(bp[id], nowMs); if (m) out[id] = m; });
    return out;
  };
  // A térkép-súgó (tooltip) sora és a képernyőolvasós szöveg a jelből.
  O.markerText = function (m) {
    if (!m) return "";
    if (root.GFI18n?.language === "en") return "Reported outage: " +
      (num(m.mw) ? new Intl.NumberFormat("en-GB",{maximumFractionDigits:1}).format(m.mw) + " MW, " : "") +
      (m.planned ? "planned" : "unplanned") + " (" + m.src + ")";
    return "Közölt kiesés: " + (num(m.mw) ? NF0.format(m.mw) + " MW, " : "") + (m.planned ? "tervezett" : "nem tervezett") + " (" + m.src + ")";
  };

  // Határkeresztező közlések határonként (ENTSO-E 10.1.A/B): csak a most érvényes és a közelgők. Kulcs: a szomszéd országkódja.
  O.txGroups = function (tx) {
    var by = {};
    (tx || []).filter(function (e) { return e.state !== "ended"; }).forEach(function (e) {
      var b = e.border || (e.from === "HU" ? e.to : e.from); if (!b || b === "HU") return;
      (by[b] = by[b] || []).push(e);
    });
    Object.keys(by).forEach(function (k) { by[k].sort(function (a, b) { return a.startMs - b.startMs; }); });
    return by;
  };

  // ------------------------------------------------------------------ megjelenítés
  var NF0 = new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 0 }), NF1 = new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 1 });
  var DF = new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", month: "short", day: "numeric" });
  var DH = new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function mw(v) { return num(v) ? (Math.abs(v) < 10 && v % 1 ? NF1 : NF0).format(v) : "–"; }
  function dt(t) { return isFinite(t) ? DH.format(new Date(t)) : "határozatlan ideig"; }
  function dd(t) { return isFinite(t) ? DF.format(new Date(t)) : "nyitott"; }
  O.rel = function (t, now) {
    if (!isFinite(t)) return "a vége nem ismert";
    var h = (t - now) / 36e5;
    if (h <= 0) return "véget ért";
    if (h < 1) return "1 órán belül véget ér";
    if (h < 48) return "kb. " + Math.round(h) + " óra múlva véget ér";
    return "kb. " + Math.round(h / 24) + " nap múlva véget ér";
  };
  O.until = function (t, now) {
    if (!isFinite(t)) return "a vége nem ismert";
    var h = (t - now) / 36e5; return h < 48 ? "kb. " + Math.max(1, Math.round(h)) + " óra" : "kb. " + Math.round(h / 24) + " nap";
  };
  function unitLab(u) { return /^gwh$/i.test(u) ? "GWh" : /^mcm\/d$/i.test(u) ? "MCM/nap" : String(u || ""); }
  function kindWord(p) { return p === true ? "tervezett" : p === false ? "nem tervezett" : "a tervezettség nincs megadva"; }
  function cls(p) { return p === false ? "ou-u" : p === true ? "ou-p" : "ou-n"; }
  function fuelDot(f) { return '<i class="ou-fd" style="--k:var(' + FUEL_VAR[f] + ')"></i>'; }

  function sumTile(hl) {
    var s = hl.main, tot = s.planned + s.unplanned + s.unknown;
    var h = '<div class="ou-sum"><span class="ou-src">Most nem elérhető erőművi kapacitás</span>';
    h += '<span class="ou-big">' + mw(tot) + '<small> MW</small></span><span class="ou-sub">' + esc(s.src === "HUPX" ? "a HUPX REMIT-közlései szerint" : "az ENTSO-E közlései szerint") + ", " + s.count + " közlés";
    if (hl.others.length) h += "; " + hl.others.map(function (o) { return esc(o.src === "HUPX" ? "a HUPX" : "az ENTSO-E") + " " + mw(o.mw) + " MW-ot közöl"; }).join(", ") + " (részben ugyanazt, ezért nem adjuk össze)";
    h += "</span><span class=\"ou-split\">";
    h += '<span class="ou-chip ou-p">tervezett: <b>' + mw(s.planned) + " MW</b></span>";
    h += '<span class="ou-chip ou-u">nem tervezett: <b>' + mw(s.unplanned) + " MW</b></span>";
    if (s.unknown) h += '<span class="ou-chip ou-n">nincs megadva: <b>' + mw(s.unknown) + " MW</b></span>";
    h += "</span>";
    if (s.noMw) h += '<span class="ou-sub">' + s.noMw + " közlésnél nincs MW-érték, ezeket az összeg nem tartalmazza.</span>";
    return h + "</div>";
  }

  function activeItem(e, maxNom, now) {
    var nom = num(e.nominalMw) ? e.nominalMw : (num(e.unavailMw) ? e.unavailMw : null), w = nom != null && maxNom > 0 ? Math.max(8, Math.round(100 * nom / maxNom)) : 40;
    var un = num(e.unavailMw) ? e.unavailMw : null, pct = nom && un != null ? Math.min(100, Math.round(100 * un / nom)) : null;
    var h = '<li class="ou-it ' + cls(e.planned) + '"><div class="ou-h">';
    var nm = e.plantId ? '<button type="button" class="ou-nm" data-plant="' + esc(e.plantId) + '">' + esc(e.label) + "</button>" : '<b class="ou-nm" title="' + esc(e.org || e.name) + '">' + esc(e.label) + "</b>";
    h += nm + '<span class="ou-f">' + fuelDot(e.fuel) + esc(FUEL[e.fuel]) + '</span><span class="ou-kd">' + esc(kindWord(e.planned)) + "</span></div>";
    if (un != null) h += '<div class="ou-bar" style="width:' + w + '%" role="img" aria-label="' + esc(mw(un) + " MW nem elérhető" + (nom != null ? " a(z) " + mw(nom) + " MW-ból" : "")) + '"><i class="ou-un" style="width:' + (pct == null ? 100 : pct) + '%"></i></div>';
    h += '<p class="ou-d">' + (un != null ? "<b>" + mw(un) + " MW</b> nem elérhető" + (nom != null && nom !== un ? " a(z) " + mw(nom) + " MW-ból" : "") : "a közlés nem ad meg MW-értéket") +
      (e.n > 1 ? " (" + e.n + " közlés összevonva)" : "") + " · " + esc(dd(e.startMs)) + " – " + esc(dd(e.endMs)) + ", " + esc(O.rel(e.endMs, now)) + ' · <span class="ou-so">' + esc(e.src) + "</span></p>";
    (e.also || []).forEach(function (a) {
      h += '<p class="ou-al"><span class="ou-so">' + esc(a.src) + "</span> ugyanerről az erőműről: " + (num(a.unavailMw) ? "<b>" + mw(a.unavailMw) + " MW</b> nem elérhető, " : "") + esc(dd(a.startMs)) + " – " + esc(dd(a.endMs)) + " (más bontásban közli, nem adjuk össze)</p>";
    });
    if (e.reason) h += '<p class="ou-rs">Ok (a közlés szerint): ' + esc(e.reason) + "</p>";
    return h + "</li>";
  }

  // Idővonal: az aktív és a közelgő kiesések sávjai, „most” vonallal. W: a viewBox szélessége.
  function timeline(list, now, opt) {
    opt = opt || {}; var W = 960, LAB = 232, PR = 14, PT = 26, RH = 24, rows = list.slice(0, opt.max || 16), more = list.length - rows.length;
    var t0 = now - 2 * 864e5, t1 = now + 21 * 864e5, H = PT + rows.length * RH + 10;
    var X = function (t) { return LAB + (W - LAB - PR) * (Math.min(t1, Math.max(t0, t)) - t0) / (t1 - t0); };
    var s = '<svg class="ou-tl" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="A közölt erőmű-kiesések idővonala: két nappal ezelőttől három hétig"><defs>' +
      '<pattern id="ouHp" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--surface)"/><rect width="3" height="6" fill="var(--c1)"/></pattern></defs>';
    for (var d = Math.ceil(t0 / 864e5) * 864e5; d <= t1; d += 864e5) {
      var wk = new Date(d).getUTCDay() === 1, x = X(d);
      s += '<line class="ou-gl' + (wk ? " ou-wk" : "") + '" x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + (PT - 4) + '" y2="' + (H - 6) + '"/>';
      if (wk && Math.abs(x - X(now)) > 64) s += '<text class="ou-ax" x="' + (x + 3).toFixed(1) + '" y="' + (PT - 10) + '">' + esc(DF.format(new Date(d + 36e5))) + "</text>";
    }
    rows.forEach(function (e, i) {
      var y = PT + i * RH, x1 = X(e.startMs), x2 = Math.max(x1 + 3, X(isFinite(e.endMs) ? e.endMs : t1)), c = e.planned === false ? "var(--c2)" : e.planned === true ? "url(#ouHp)" : "var(--muted)";
      var tip = e.label + " – " + FUEL[e.fuel] + ", " + kindWord(e.planned) + ": " + (num(e.unavailMw) ? mw(e.unavailMw) + " MW nem elérhető" : "nincs MW-érték") + ", " + dt(e.startMs) + " – " + dt(e.endMs) + " (" + e.src + ")";
      s += '<g class="ou-row" tabindex="0" data-i="' + i + '" role="group" aria-label="' + esc(tip) + '"><title>' + esc(tip) + "</title>";
      s += '<rect class="ou-hit" x="0" y="' + y + '" width="' + W + '" height="' + RH + '"/>';
      var nm = e.label.length > 30 ? e.label.slice(0, 29) + "…" : e.label;
      s += '<text class="ou-lb" x="' + (LAB - 8) + '" y="' + (y + 16) + '" text-anchor="end">' + esc(nm) + "</text>";
      s += '<rect class="ou-bx ' + cls(e.planned) + '" x="' + x1.toFixed(1) + '" y="' + (y + 5) + '" width="' + (x2 - x1).toFixed(1) + '" height="14" rx="2" fill="' + c + '" stroke="' + (e.planned === true ? "var(--c1)" : "none") + '"/>';
      var lab = num(e.unavailMw) ? mw(e.unavailMw) + " MW" : "";
      if (lab) { var inside = x2 - x1 > 64; s += '<text class="ou-bl' + (inside && e.planned !== true ? " ou-in" : "") + '" x="' + (inside ? x1 + 6 : Math.min(W - 60, x2 + 5)).toFixed(1) + '" y="' + (y + 16) + '">' + esc(lab) + "</text>"; }
      s += "</g>";
    });
    var xn = X(now);
    s += '<line class="ou-now" x1="' + xn.toFixed(1) + '" x2="' + xn.toFixed(1) + '" y1="' + (PT - 6) + '" y2="' + (H - 6) + '"/><circle class="ou-nd" cx="' + xn.toFixed(1) + '" cy="' + (PT - 6) + '" r="4"/><text class="ou-nt" x="' + (xn + 7).toFixed(1) + '" y="' + (PT - 10) + '">most</text>';
    s += "</svg>";
    if (more > 0) s += '<p class="ou-more">+ ' + more + " további közlés nem fér ki az ábrára.</p>";
    return s;
  }

  function txList(tx, now) {
    var act = tx.filter(function (e) { return e.state !== "ended"; }).sort(function (a, b) { return a.startMs - b.startMs; });
    if (!act.length) return "";
    var h = '<h4 class="ou-h4">Határkeresztező vezetékek: bejelentett korlátozások</h4><ul class="ou-tx">';
    act.forEach(function (e) {
      h += '<li class="' + cls(e.planned) + '"><b>' + esc(e.from + " → " + e.to) + '</b> <span class="ou-kd">' + esc(kindWord(e.planned)) + "</span> " +
        (e.state === "active" ? '<span class="ou-now-t">most érvényes</span> ' : "<span>közelgő</span> ") + esc(dt(e.startMs)) + " – " + esc(dt(e.endMs)) +
        (num(e.availMw) ? ", a közölt rendelkezésre álló kapacitás <b>" + mw(e.availMw) + " MW</b>" : "") + ' · <span class="ou-so">ENTSO-E</span></li>';
    });
    return h + "</ul>";
  }

  // Kiesések térképen: a közölt kiesésű erőművek jelei és a határkeresztező korlátozások vonalai ugyanazon a hálózati térképen, mint a többi nézet.
  // A határkeresztező közlés határszintű (nem vezetéknevet ad), ezért a határ összes 220–750 kV-os vezetékét emeljük ki, és ezt ki is mondjuk.
  var BKV = { "400": 1, "220": 1, "750": 1 };
  function parsePts(d) { var m = String(d).replace(/[ML]/g, " ").trim().split(/\s+/), out = []; for (var i = 0; i + 1 < m.length; i += 2) out.push([+m[i], +m[i + 1]]); return out; }
  O.mountMap = function (host, S, X) {
    var G = root.GFMap, D = root.GFMapData, box = host.querySelector("#ouMap"), note = host.querySelector("#ouMapNote");
    if ((!box && !S.map) || !G || !D || !G.create) { var w = host.querySelector(".ou-mapw"); if (w) w.hidden = true; return; }
    var map = S.map || G.create(box, { label: "A közölt erőmű- és határvezeték-kiesések a magyar hálózati térképen", cities: false, counties: false, rivers: false, neighbours: true });
    if (!map) { host.querySelector(".ou-mapw").hidden = true; return; }
    if (S.map) note = S.mapNote || { textContent: "" };
    var byId = {}; X.plants.forEach(function (p) { byId[p.id] = p; });
    var pl = Object.keys(X.mk).filter(function (id) { return byId[id] && num(byId[id].lat) && num(byId[id].lon); }).map(function (id) {
      var p = byId[id], m = X.mk[id];
      return { id: id, name: p.name, kind: p.kind, mw: p.mw, lat: p.lat, lon: p.lon, label: p.name, st: { state: "nodata" }, out: { planned: !!m.planned, mw: m.mw, src: m.src } };
    });
    map.setPlants(pl, { onSelect: function (id) { if (S.onSelectPlant) S.onSelectPlant(id); }, tipHTML: function (p) {
      var evs = (X.bp[p.id] || []).filter(function (e) { return e.state === "active"; }), h = "<b>" + esc(p.name) + "</b>";
      h += '<span class="t2">' + (num(p.mw) ? "névleges kb. " + NF0.format(p.mw) + " MW · " : "") + esc(O.markerText(p.out)) + "</span>";
      evs.slice(0, 3).forEach(function (e) { h += '<span class="t2">' + esc(e.src) + ": " + (num(e.unavailMw) ? NF0.format(e.unavailMw) + " MW, " : "") + esc(dd(e.startMs)) + " – " + esc(dd(e.endMs)) + "</span>"; });
      return h + '<span class="t3">kattintásra az erőműnézet</span>';
    } });
    var nTx = Object.keys(X.tg).length;
    function paint() {
      var H = root.GFGridDataHU, layer = map.layers.flows, items = [], shown = 0;
      map.clear("flows");
      if (H && nTx) Object.keys(X.tg).forEach(function (b) {
        var evs = X.tg[b], un = evs.some(function (e) { return e.planned === false; }), act = evs.some(function (e) { return e.state === "active"; });
        var ls = (H.lines || []).filter(function (l) { return l.o === b && BKV[l.k]; });
        ls.forEach(function (l) {
          var e = map.el("path", { d: l.d, class: "ou-mtx " + (un ? "ou-u" : "ou-p") + (act ? " is-act" : ""), "vector-effect": "non-scaling-stroke" }, layer);
          items.push({ pts: parsePts(l.d), d: l.d, b: b, evs: evs, n: ls.length, kv: l.v }); shown++;
        });
      });
      if (G.lineHover) G.lineHover(map, { tag: "outtx", pri: 9, items: items, html: function (it) {
        var nm = (D.countries[it.b] && D.countries[it.b].name) || it.b;
        var h = "<b>" + esc(it.kv) + " kV határkeresztező vezeték, " + esc(nm) + "</b>";
        it.evs.slice(0, 4).forEach(function (e) {
          h += '<span class="t2">' + esc(e.from + " → " + e.to) + ": " + esc(kindWord(e.planned)) + ", " + (e.state === "active" ? "most érvényes" : "közelgő") + (num(e.availMw) ? ", rendelkezésre álló " + NF0.format(e.availMw) + " MW" : "") + "</span>" +
            '<span class="t3">' + esc(dt(e.startMs)) + " – " + esc(dt(e.endMs)) + "</span>";
        });
        return h + '<span class="t3">A közlés a határra szól, nem egy vezetékre: a határ ' + it.n + " vezetékét emeljük ki.</span>";
      } });
      var bits = [];
      bits.push(pl.length ? pl.length + " erőmű jele (pulzáló gyűrű: közölt kiesés)" : "");
      bits.push(nTx ? nTx + " határ korlátozása (kiemelt vonal; " + (shown ? "a határ összes vezetéke" : "a vezetékek helye nem elérhető") + ")" : "");
      note.textContent = bits.filter(Boolean).join(" · ") + ". Vidd az egeret a jelre vagy a vonalra az adatokért; erőműre kattintva az erőműnézet nyílik. A tervezett és a nem tervezett eltérő színű.";
    }
    if (S.map) { paint(); return; }   // közös térkép: a hálózati réteget és a szinteket a hívó állítja be
    var ready = map.setGrid ? map.setGrid(true) : Promise.resolve();
    Promise.resolve(ready).then(function () { try { map.setGridLevel("110", false); map.setGridLevel("220", false); } catch (e) { /* nem kötelező */ } paint(); });
    paint();
  };

  // host: a kirajzolás helye. S: {E, X, nowMs, onSelectPlant(id), plants?}
  O.mount = function (host, S) {
    var now = S.nowMs != null ? S.nowMs : Date.now(), C = O.collect(S.E, S.X, now), h = "";
    var plantsDoc = (S.P && S.P.plants) || [], mName = root.GFPlants && root.GFPlants.matchName, bp = plantsDoc.length && mName ? O.byPlant(C.gen, plantsDoc, mName) : {}, mk = {};
    Object.keys(bp).forEach(function (id) { var m = O.markerFor(bp[id], now); if (m) mk[id] = m; });
    var tg = O.txGroups(C.tx), hasMap = !!(Object.keys(mk).length || Object.keys(tg).length);
    var all = O.sort(O.dedupe(C.gen)), act = all.filter(function (e) { return e.state === "active"; }), sm = O.summary(C.gen);
    var upc = all.filter(function (e) { return e.state === "upcoming"; });
    if (!C.hasE && !C.hasX) { host.innerHTML = '<p class="hint">A kiesési adatok most nem érhetők el (engineer.json, hupx.json). A hiányzó adat nem azt jelenti, hogy nincs kiesés.</p>'; return; }
    var srcs = Object.keys(sm);
    var hl = O.headline(sm);
    h += '<div class="ou-top">' + (srcs.length ? sumTile(hl) : '<div class="ou-sum"><span class="ou-big">0<small> MW</small></span><span class="ou-sub">Egyik forrás sem közöl most érvényes kiesést' + (C.hasX ? "" : " (a HUPX-fájl nem érhető el)") + ".</span></div>") + "</div>";
    if (hasMap && !S.map) h += '<div class="ou-mapw"><div class="ou-map" id="ouMap"></div><p class="ou-mapnote" id="ouMapNote"></p></div>';
    if (C.hupxStale) h += '<p class="ou-warn">A HUPX-közlések fájlja ' + Math.round(C.hupxAgeH) + " órával régebbi: a lista nem biztosan friss.</p>";
    if (act.length) {
      var maxNom = act.reduce(function (m, e) { return Math.max(m, num(e.nominalMw) ? e.nominalMw : (num(e.unavailMw) ? e.unavailMw : 0)); }, 0);
      h += '<h4 class="ou-h4">Most nem elérhető kapacitás</h4><ul class="ou-list">' + act.map(function (e) { return activeItem(e, maxNom, now); }).join("") + "</ul>";
    }
    var tl = act.concat(upc);
    if (tl.length) h += '<h4 class="ou-h4">Mikor áll vissza? Idővonal két nappal ezelőttől három hétig</h4><div class="ou-tlw">' + timeline(tl, now) + "</div>" +
      '<ul class="ou-key" aria-label="Jelmagyarázat"><li><i class="ou-kb ou-u"></i>nem tervezett</li><li><i class="ou-kb ou-p"></i>tervezett</li><li><i class="ou-kb ou-n"></i>a tervezettség nincs megadva</li></ul>';
    h += txList(C.tx, now);
    h += '<p class="ou-note">A kiesés bejelentés, nem mérés: azt mutatja, mennyit közölt az üzemeltető vagy a piaci szereplő elérhetetlennek. A két forrás részben ugyanazt a kiesést közli, ezért az összegeket külön adjuk, nem adjuk össze. ' +
      "Ha egy forrás nem közöl kiesést, az nem bizonyíték arra, hogy nincs. Források: ENTSO-E átláthatósági platform (15.1.A/B, 10.1.A/B), HUPX Inside Information Platform (REMIT), a HUPX írásbeli engedélyével, forrásmegjelöléssel.</p>";
    host.innerHTML = h;
    if (hasMap && typeof host.querySelector === "function") { try { O.mountMap(host, S, { plants: plantsDoc, mk: mk, tg: tg, bp: bp, now: now }); } catch (err) { var mb = host.querySelector(".ou-mapw"); if (mb) mb.hidden = true; if (root.console) console.error("[gf] kiesési térkép:", err); } }
    host.addEventListener("click", function (e) { var b = e.target.closest("[data-plant]"); if (b && S.onSelectPlant) S.onSelectPlant(b.getAttribute("data-plant")); });
    return C;
  };

  // Földgáz-létesítmények kiesései (HUPX REMIT). A mennyiséget a közölt egységben mutatjuk (GWh vagy MCM/nap), átváltás nélkül.
  O.mountGas = function (host, S) {
    var now = S.nowMs != null ? S.nowMs : Date.now(), C = O.collect(S.E, S.X, now), L = C.gas.filter(function (e) { return e.state !== "ended"; });
    if (!C.hasX) { host.innerHTML = '<p class="hint">A HUPX-közlések most nem érhetők el.</p>'; return C; }
    if (!L.length) { host.innerHTML = '<p class="ou-sub">A HUPX nem közöl most érvényes vagy közelgő gázrendszeri kiesést. Ez nem bizonyítja, hogy nincs.</p>'; return C; }
    var fac = {}, order = [];
    L.forEach(function (e) { if (!fac[e.facility]) { fac[e.facility] = []; order.push(e.facility); } fac[e.facility].push(e); });
    order.sort(function (a, b) { return fac[b].length - fac[a].length || (a < b ? -1 : 1); });
    var h = '<div class="ou-gas">';
    order.forEach(function (f) {
      h += '<section class="ou-gf"><h4>' + esc(f) + "</h4><ul>";
      fac[f].sort(function (a, b) { return a.startMs - b.startMs; }).forEach(function (e) {
        var pct = e.installed && e.unavailable != null ? Math.min(100, Math.round(100 * e.unavailable / e.installed)) : null;
        h += '<li class="' + cls(e.planned) + '"><div class="ou-gh"><span>' + esc(e.what) + '</span><span class="ou-kd">' + esc(kindWord(e.planned)) + (e.state === "active" ? ", most érvényes" : ", közelgő") + "</span></div>";
        if (pct != null) h += '<div class="ou-bar" role="img" aria-label="' + esc(NF1.format(e.unavailable) + " " + unitLab(e.unit) + " nem elérhető a " + NF1.format(e.installed) + " " + unitLab(e.unit) + "-ból") + '"><i class="ou-un" style="width:' + pct + '%"></i></div>';
        h += '<p class="ou-d">' + (e.unavailable != null ? "<b>" + NF1.format(e.unavailable) + " " + esc(unitLab(e.unit)) + "</b> nem elérhető" + (e.installed != null ? " a(z) " + NF1.format(e.installed) + " " + esc(unitLab(e.unit)) + "-ból" : "") : "a közlés nem ad meg mennyiséget") +
          " · " + esc(dd(e.startMs)) + " – " + esc(dd(e.endMs)) + (e.reason ? " · Ok: " + esc(e.reason) : "") + "</p></li>";
      });
      h += "</ul></section>";
    });
    host.innerHTML = h + '</div><p class="ou-note">Forrás: HUPX Inside Information Platform (REMIT), a közölt egységben (átváltás nélkül); a GWh a tároló munkagáz-kapacitására, az MCM/nap (millió m³ naponta) a besajtolási és kitermelési teljesítményre vonatkozik.</p>';
    return C;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = O;
})(typeof window !== "undefined" ? window : globalThis);
