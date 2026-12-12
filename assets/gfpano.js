/* GridFlow – a nyitóoldal fejlécének élő panorámája (GFPano): szélerőművek, napelemek, gáz- és atomerőmű, távvezeték.
   Szemléltető rajz, nem térkép: az elemek mozgása a pillanatkép órájának (GFSystem.model) valós termeléséhez igazodik.
   A modell tiszta függvény (GFPano.model), a rajz a legendával együtt szöveggel is megadja a számokat. Hiányzó adatnál az elem szürke és áll, nem nulla. */
(function (root) {
  "use strict";
  var P = root.GFPano = root.GFPano || {};
  function num(v) { return v != null && isFinite(v); }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  var NF0 = new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 0 });
  function f0(v) { return NF0.format(Math.round(v)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // m: GFSystem.model eredménye. Kimenet elemenként: {mw, frac (0..1 vagy null), on (termel-e), known}
  P.model = function (m) {
    var out = { known: !!m, kinds: {}, grid: { net: null, dir: null, dur: null } };
    var keys = ["wind", "solar", "gas", "nuclear"];
    keys.forEach(function (k) {
      var g = m && m.gen ? m.gen.filter(function (x) { return x.key === k; })[0] : null, mw = g && num(g.mw) ? g.mw : null;
      var inst = g && num(g.installed) && g.installed > 0 ? g.installed : null;
      out.kinds[k] = { mw: mw, installed: inst, known: mw != null, on: mw != null && mw > 0.5, frac: mw != null && inst ? clamp(mw / inst, 0, 1) : (mw != null && mw > 0.5 ? 0.5 : (mw != null ? 0 : null)) };
    });
    if (m && num(m.net)) {
      out.grid.net = m.net; out.grid.dir = Math.abs(m.net) < 1 ? null : m.net > 0 ? "import" : "export";
      out.grid.dur = clamp(3.4 - Math.sqrt(Math.abs(m.net)) * 0.07, 0.9, 3.4);
    }
    return out;
  };
  // a rotor körülfordulási ideje (s): minél nagyobb a kihasználtság, annál gyorsabb; áll, ha nem termel
  P.spinSeconds = function (k) { if (!k || !k.on) return null; return clamp(9.5 - 8 * Math.pow(k.frac == null ? 0.5 : k.frac, 0.7), 1.6, 9.5); };

  function turbine(x, k, i) {
    var d = P.spinSeconds(k), cls = d ? "pano-spin" : "pano-spin still", s = "";
    s += '<path class="pl" d="M' + (x - 3.2) + ' 150 L' + (x - 1.4) + ' 72 L' + (x + 1.4) + ' 72 L' + (x + 3.2) + ' 150 Z"/>';
    s += '<g class="' + cls + '" style="transform-origin:' + x + 'px 70px;' + (d ? "--rs:" + d.toFixed(2) + "s;animation-delay:-" + (i * 1.3).toFixed(1) + 's' : "") + '">';
    for (var a = 0; a < 360; a += 120) s += '<path class="pb" transform="rotate(' + a + " " + x + ' 70)" d="M' + x + " 70 L" + (x - 2.4) + " 46 L" + x + " 35 L" + (x + 2.4) + ' 46 Z"/>';
    return s + '</g><circle class="pl" cx="' + x + '" cy="70" r="3.2"/>';
  }
  function solar(k) {
    var s = "", i, o = k.known ? 0.10 + 0.55 * (k.frac || 0) : 0.04;
    for (i = 0; i < 5; i++) { var x = 418 + i * 40; s += '<path class="pl" style="fill:var(--pc);fill-opacity:' + o.toFixed(2) + '" d="M' + x + " 140 L" + (x + 32) + " 140 L" + (x + 38) + " 122 L" + (x + 6) + ' 122 Z"/><path class="pl" d="M' + (x + 16) + ' 140 V150"/>'; }
    var so = k.known ? 0.2 + 0.8 * (k.frac || 0) : 0.2;
    s += '<g class="ps' + (k.on ? "" : " off") + '" style="opacity:' + so.toFixed(2) + '"><circle class="pl" cx="612" cy="62" r="13"/>';
    for (i = 0; i < 8; i++) { var an = i * Math.PI / 4; s += '<path class="pl" d="M' + (612 + Math.cos(an) * 19).toFixed(1) + " " + (62 + Math.sin(an) * 19).toFixed(1) + " L" + (612 + Math.cos(an) * 25).toFixed(1) + " " + (62 + Math.sin(an) * 25).toFixed(1) + '"/>'; }
    return s + "</g>";
  }
  function gas(k) {
    var s = '<path class="pl" d="M676 150 V114 H742 V150"/><path class="pl" d="M686 128 H732 M686 138 H732"/>';
    s += '<path class="pl" d="M748 150 V80 H757 V150"/><path class="pl" d="M766 150 V92 H774 V150"/>';
    if (k.on) {
      var o = 0.25 + 0.6 * (k.frac || 0.4), j;
      for (j = 0; j < 3; j++) s += '<circle class="pp" r="6" cx="' + (j % 2 ? 770 : 752) + '" cy="' + (j % 2 ? 90 : 78) + '" style="--po:' + o.toFixed(2) + ";animation-delay:-" + (j * 1.4).toFixed(1) + 's"/>';
    }
    return s;
  }
  function nuclear(k) {
    var o = k.known ? 0.10 + 0.6 * (k.frac || 0) : 0.04;
    return '<path class="pl" d="M860 150 V108 H934 V150"/><path class="pl" d="M870 108 a22 22 0 0 1 44 0"/>' +
      '<path class="pl" style="fill:var(--pc);fill-opacity:' + o.toFixed(2) + '" d="M868 124 H926 V132 H868 Z"/><path class="pl" d="M944 150 V74 H952 V150"/>';
  }
  function grid(g) {
    var xs = [1030, 1105, 1180], s = "", i, d = g.dir;
    xs.forEach(function (x) { s += '<path class="pl" d="M' + (x - 10) + " 150 L" + x + " 74 L" + (x + 10) + ' 150"/><path class="pl" d="M' + (x - 19) + " 86 H" + (x + 19) + " M" + (x - 13) + " 102 H" + (x + 13) + '"/>'; });
    var segs = [[xs[0], xs[1]], [xs[1], xs[2]]];
    segs.forEach(function (sg) {
      [[86, 19, 106], [102, 13, 120]].forEach(function (r) {
        var a = sg[0] + r[1], b = sg[1] - r[1], mid = (a + b) / 2, path = "M" + a + " " + r[0] + " Q" + mid + " " + r[2] + " " + b + " " + r[0];
        s += '<path class="pw" d="' + path + '"/>';
      });
      if (d) {
        var a2 = sg[0] + 19, b2 = sg[1] - 19, mid2 = (a2 + b2) / 2, p2 = d === "import" ? "M" + b2 + " 86 Q" + mid2 + " 106 " + a2 + " 86" : "M" + a2 + " 86 Q" + mid2 + " 106 " + b2 + " 86";
        s += '<path class="pf" style="--fd:' + g.dur.toFixed(2) + 's" d="' + p2 + '"/>';
      }
    });
    s += '<path class="pw" d="M' + (xs[0] - 19) + " 86 Q" + (xs[0] - 60) + " 108 " + (xs[0] - 150) + ' 118" style="opacity:.5"/>';
    return s;
  }

  P.html = function (m, opts) {
    opts = opts || {};
    var M = P.model(m), K = M.kinds, g = M.grid, i;
    var svg = '<svg class="pano-svg' + (M.known ? "" : " nodata") + '" viewBox="0 0 1200 170" preserveAspectRatio="xMidYMax slice" data-anim role="img" aria-label="' + esc(P.alt(M)) + '">';
    svg += '<path class="ph" d="M0 128 C120 96 220 122 330 112 S560 84 700 114 S950 98 1200 122"/><path class="ph b" d="M0 142 C160 124 300 140 470 132 S800 122 1200 138"/>';
    svg += '<path class="gnd" d="M0 150 H1200"/>';
    svg += '<g class="pk pk-wind' + (K.wind.known ? "" : " off") + '">' + [110, 200, 290].map(function (x, j) { return turbine(x, K.wind, j); }).join("") + "</g>";
    svg += '<g class="pk pk-solar' + (K.solar.known ? "" : " off") + '">' + solar(K.solar) + "</g>";
    svg += '<g class="pk pk-gas' + (K.gas.known ? "" : " off") + '">' + gas(K.gas) + "</g>";
    svg += '<g class="pk pk-nuclear' + (K.nuclear.known ? "" : " off") + '">' + nuclear(K.nuclear) + "</g>";
    svg += '<g class="pk pk-grid' + (g.net == null ? " off" : "") + '">' + grid(g) + "</g></svg>";
    var items = [["wind", "Szél", K.wind], ["solar", "Nap", K.solar], ["gas", "Földgáz", K.gas], ["nuclear", "Atom", K.nuclear]].map(function (r) {
      var k = r[2];
      return '<li class="pk-' + r[0] + '"><i aria-hidden="true"></i>' + r[1] + " <b>" + (k.known ? f0(k.mw) + " MW" : "nincs adat") + "</b>" + (k.known && k.installed != null ? '<small>' + f0(100 * k.mw / k.installed) + " %</small>" : "") + "</li>";
    });
    items.push('<li class="pk-grid"><i aria-hidden="true"></i>' + (g.dir === "export" ? "Nettó export" : "Nettó import") + " <b>" + (g.net != null ? f0(Math.abs(g.net)) + " MW" : "nincs adat") + "</b><small>" + (g.dir === "import" ? "← a határról" : g.dir === "export" ? "a határra →" : "") + "</small></li>");
    return svg + '<ul class="pano-leg" aria-label="A panoráma értékei">' + items.join("") + "</ul>" +
      '<p class="pano-note">Szemléltető rajz, nem térkép. A gépek forgása, a nap fénye és a füst a pillanatkép órájának termeléséhez igazodik' + (opts.when ? " (" + esc(opts.when) + ")" : "") + '; a százalék a közölt beépített teljesítményhez viszonyít; az animáció szemléltető, nem gépfordulatszám-mérés. Hiányzó adatnál az elem szürke és áll.</p>';
  };
  P.alt = function (M) {
    var K = M.kinds, t = function (k) { return k.known ? Math.round(k.mw) + " MW" : "nincs adat"; };
    return "Szemléltető panoráma. Szél: " + t(K.wind) + ", nap: " + t(K.solar) + ", földgáz: " + t(K.gas) + ", atom: " + t(K.nuclear) + ", nettó import: " + (M.grid.net != null ? Math.round(M.grid.net) + " MW" : "nincs adat") + ".";
  };
  P.mount = function (el, m, opts) { if (el) el.innerHTML = P.html(m, opts); };
})(typeof window !== "undefined" ? window : globalThis);
