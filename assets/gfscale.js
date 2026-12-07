/* GridFlow – „Mennyi ez valójában?” (GFScale): a kulcsszámok hétköznapi léptékben.
   Minden sor a pillanatkép órájának (GFSystem.model) valós adatából számolt; ahol egy bemenet hiányzik, a sor kimarad (nem nulla).
   Az egyetlen külső állandó az átlagos magyar háztartás éves villamosenergia-fogyasztása; ez BECSÜLT, és a sorban közöljük.
   A modell tiszta függvény (Node-ban tesztelhető: tests/test_gfscale.js). */
(function (root) {
  "use strict";
  var S = root.GFScale = root.GFScale || {};
  function num(v) { return v != null && isFinite(v); }
  var NF0 = new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 0 });
  var NF1 = new Intl.NumberFormat("hu-HU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  function f0(v) { return NF0.format(Math.round(v)); }
  function f1(v) { return NF1.format(v); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // Átlagos magyar háztartás: kb. 2 523 kWh villamos energia évente (kormányzati közlés a KSH adataiból, 2022-ben); BECSÜLT.
  S.HOUSEHOLD_KWH_YEAR = 2523;
  S.PAKS_MW = 2000; // a paksi atomerőmű névleges teljesítménye (plants3.json): 4 blokk × 500 MW

  // m: GFSystem.model eredménye (vagy null); opts: {paksMw}. Kimenet: [{id, big, unit, text, q, note}] – csak a számolható sorok.
  S.model = function (m, opts) {
    var out = [];
    if (!m) return out;
    var paks = opts && num(opts.paksMw) && opts.paksMw > 0 ? opts.paksMw : S.PAKS_MW, block = paks / 4;
    function gen(key) { var g = (m.gen || []).filter(function (x) { return x.key === key; })[0]; return g && num(g.mw) ? g : null; }

    if (num(m.load) && m.load > 0) {
      var r = m.load / paks;
      out.push({ id: "paks", q: "calculated", big: f1(r) + "×", unit: "a paksi atomerőmű",
        text: "A mostani fogyasztás (" + f0(m.load) + " MW) a paksi atomerőmű teljes névleges teljesítményének (" + f0(paks) + " MW) " + f1(r) + "-szerese." });
      var years = m.load / (S.HOUSEHOLD_KWH_YEAR / 1000); // 1 óra alatt m.load MWh; ennyi háztartás éves fogyasztása
      out.push({ id: "household", q: "estimated", big: f0(years), unit: "háztartás éves fogyasztása",
        text: "Egyetlen óra alatt " + f0(m.load) + " MWh villamos energiát használunk fel. Ennyi egy átlagos magyar háztartás kb. " + f0(years) + " évnyi fogyasztása (átlag: kb. " + f0(S.HOUSEHOLD_KWH_YEAR) + " kWh évente).",
        note: "A háztartási átlag becsült érték, a fogyasztás mért." });
    }
    if (num(m.net) && num(m.load) && m.load > 0 && m.netComplete) {
      var sh = Math.abs(m.net) / m.load * 100, bl = Math.abs(m.net) / block;
      if (Math.abs(m.net) >= 1) {
        out.push({ id: "net", q: "calculated", big: f0(sh) + "%", unit: (m.net > 0 ? "nettó import" : "nettó export") + " a fogyasztáshoz képest",
          text: (m.net > 0 ? "A határokon át érkező nettó " + f0(m.net) + " MW a fogyasztás " + f0(sh) + "%-a" : "A határokon át távozó nettó " + f0(-m.net) + " MW a fogyasztás " + f0(sh) + "%-ának felel meg") +
            "; ez " + f1(bl) + " paksi blokknyi teljesítmény (1 blokk ≈ " + f0(block) + " MW)." });
      }
    }
    var nuc = gen("nuclear");
    if (nuc && m.genComplete && num(m.genTotal) && m.genTotal > 0) {
      var ns = nuc.mw / m.genTotal * 100;
      out.push({ id: "nuclear", q: "calculated", big: f0(ns) + "%", unit: "a hazai termelésből atom",
        text: "A mind a 8 csoportban közölt hazai termelésből (" + f0(m.genTotal) + " MW) az atomerőmű " + f0(nuc.mw) + " MW-tal, " + f0(ns) + "%-kal részesedik." });
    }
    ["solar", "wind"].forEach(function (k) {
      var g = gen(k); if (!g || !num(g.installed) || g.installed <= 0) return;
      var u = Math.max(0, Math.min(100, g.mw / g.installed * 100)), nm = k === "solar" ? "napelemek" : "szélerőművek";
      out.push({ id: k, q: "calculated", big: f0(u) + "%", unit: "a " + nm + " kihasználtsága",
        text: "A " + nm + " most " + f0(g.mw) + " MW-ot adnak a beépített " + f0(g.installed) + " MW-ból, vagyis névleges teljesítményük " + f0(u) + "%-án dolgoznak." });
    });
    return out;
  };

  S.html = function (items) {
    if (!items || !items.length) return "";
    var tag = function (q) { return root.GFQ && root.GFQ.chipHTML ? root.GFQ.chipHTML(q) : ""; };
    return '<h2>Mennyi ez valójában?</h2><p class="sc-lead">A fenti számok hétköznapi léptékben. Minden sor a pillanatkép órájának adatából számolt; ahol egy adat hiányzik, a sor nem jelenik meg.</p>' +
      '<ul class="sc-list">' + items.map(function (it) {
        return '<li class="sc-' + it.id + '"><span class="sc-big">' + esc(it.big) + '</span><span class="sc-unit">' + esc(it.unit) + "</span><p>" + esc(it.text) + "</p>" +
          '<span class="sc-q">' + tag(it.q) + (it.note ? '<span class="sc-note">' + esc(it.note) + "</span>" : "") + "</span></li>";
      }).join("") + "</ul>";
  };

  S.mount = function (el, m, opts) {
    if (!el) return;
    var items = S.model(m, opts), h = S.html(items);
    el.innerHTML = h; el.hidden = !h;
  };
  if (typeof module !== "undefined" && module.exports) module.exports = S;
})(typeof window !== "undefined" ? window : globalThis);
