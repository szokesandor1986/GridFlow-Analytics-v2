/* GridFlow – Energiamérleg (Sankey-diagram) a Rendszerképhez: honnan jön és hová megy a villamos energia (teljesítmény, MW) az adott órában.
   Bal oldal: a hazai termelés technológiánként és az import határonként; jobb oldal: a hazai fogyasztás és az export határonként.
   Minden érték a GFSystem.model() mezőiből jön (ENTSO-E): termelés, fogyasztás, fizikai nettó határáramlás. A két oldal különbsége
   a „nem közölt rész” (számított: fogyasztás − közölt termelés − nettó import); ha hiányzik adat, a különbözet nem ismert, és az ábra ezt jelzi.
   A sáv szélessége a teljesítménnyel arányos. A tiszta rész (layout) Node-ban tesztelhető (tests/test_gfsankey.js). */
(function (root) {
  "use strict";
  var K = {}, NS = "http://www.w3.org/2000/svg";
  function num(v) { return v != null && isFinite(v); }

  // ------------------------------------------------------------ tiszta rész
  // Csomópontok: {id, side:"L"|"R", label, mw, color, kind}. A bal oldali összeg: termelés + import (+ nem közölt rész, ha pozitív);
  // a jobb oldali: fogyasztás + export (+ a nem közölt rész abszolút értéke, ha negatív).
  K.nodes = function (m) {
    var L = [], R = [];
    m.gen.forEach(function (g) { if (g.mw != null && g.mw > 0.5) L.push({ id: "g-" + g.key, side: "L", label: g.label, mw: g.mw, color: "var(--s-" + g.key + ")", kind: "gen" }); });
    m.borders.forEach(function (b) {
      if (b.net != null && b.net > 0.5) L.push({ id: "i-" + b.code, side: "L", label: "Import: " + b.name, mw: b.net, color: "var(--turq,#3f8fb8)", kind: "imp", short: b.name });
      if (b.net != null && b.net < -0.5) R.push({ id: "e-" + b.code, side: "R", label: "Export: " + b.name, mw: -b.net, color: "var(--borange,#c9a066)", kind: "exp", short: b.name });
    });
    R.unshift({ id: "load", side: "R", label: "Hazai fogyasztás", mw: m.load, color: "var(--ink2)", kind: "load", short: "Fogyasztás" });
    if (m.residual != null && Math.abs(m.residual) >= 1) {
      if (m.residual > 0) L.push({ id: "res", side: "L", label: "Nem közölt rész (számított)", mw: m.residual, color: "var(--muted)", kind: "res", short: "Nem közölt rész" });
      else R.push({ id: "res", side: "R", label: "Nem közölt rész (számított)", mw: -m.residual, color: "var(--muted)", kind: "res", short: "Nem közölt rész" });
    }
    L.sort(function (a, b) { return (a.kind === "res") - (b.kind === "res") || (a.kind === "imp") - (b.kind === "imp") || b.mw - a.mw; });
    R.sort(function (a, b) { return (a.kind === "load" ? -1 : 0) - (b.kind === "load" ? -1 : 0) || (a.kind === "res") - (b.kind === "res") || b.mw - a.mw; });
    var sumL = L.reduce(function (a, n) { return a + n.mw; }, 0), sumR = R.reduce(function (a, n) { return a + n.mw; }, 0);
    return { L: L, R: R, sumL: sumL, sumR: sumR, gap: Math.abs(sumL - sumR) };
  };

  // Elrendezés: egy közös lépték (px/MW); minden csomópont legalább 15 px magas sávot kap a feliratnak, a középső oszlop
  // a két oldal nagyobbikának magasságú, a kisebb oldal a közepén áll. Visszatérés: {w,h,k,nodes:[…],links:[…],mid:{x,y,h}}.
  K.layout = function (m, o) {
    o = o || {};
    var N = K.nodes(m), W = o.width || 1000, labelW = o.labelW || 250, nodeW = 14, padTop = 28, padBot = 12, minSlot = 17, gap = 4;
    var cnt = Math.max(N.L.length, N.R.length), Hmax = o.height || Math.max(360, cnt * 26 + 40);
    var T = Math.max(N.sumL, N.sumR, 1), avail = Hmax - padTop - padBot;
    function slots(list, k) { return list.reduce(function (a, n) { return a + Math.max(k * n.mw, minSlot - gap) + gap; }, 0) - gap; }
    var lo = 0, hi = avail / T, k;
    for (var it = 0; it < 40; it++) { k = (lo + hi) / 2; if (Math.max(slots(N.L, k), slots(N.R, k), k * T) <= avail) lo = k; else hi = k; }
    k = lo;
    var xL = labelW, xR = W - labelW - nodeW, xM1 = W / 2 - 8, xM2 = W / 2 + 8;
    var tot = Math.max(slots(N.L, k), slots(N.R, k), k * T), H = tot + padTop + padBot;
    var midH = k * T, midY = padTop + (tot - midH) / 2;
    function place(list, x, stackTop) {
      var y = padTop + (tot - slots(list, k)) / 2, sy = stackTop;
      list.forEach(function (n) {
        var h = Math.max(k * n.mw, 1.5), slot = Math.max(k * n.mw, minSlot - gap);
        n.x = x; n.w = nodeW; n.h = h; n.y = y + (slot - h) / 2; n.cy = y + slot / 2;
        n.fh = k * n.mw; n.sy = sy; sy += n.fh;      // a középső oszlopbeli rész kezdete
        y += slot + gap;
      });
    }
    var stackL = midY + (midH - k * N.sumL) / 2, stackR = midY + (midH - k * N.sumR) / 2;
    place(N.L, xL, stackL); place(N.R, xR, stackR);
    var links = [];
    N.L.forEach(function (n) { links.push({ node: n, side: "L", x0: n.x + n.w, y0: n.y + n.h / 2, x1: xM1, y1: n.sy + n.fh / 2, th: Math.max(n.fh, 1.5) }); });
    N.R.forEach(function (n) { links.push({ node: n, side: "R", x0: xM2, y0: n.sy + n.fh / 2, x1: n.x, y1: n.y + n.h / 2, th: Math.max(n.fh, 1.5) }); });
    return { w: W, h: H, k: k, L: N.L, R: N.R, sumL: N.sumL, sumR: N.sumR, gap: N.gap, links: links, mid: { x: xM1, w: xM2 - xM1, y: midY, h: midH }, stackL: stackL, stackR: stackR, nodeW: nodeW };
  };

  // ------------------------------------------------------------ rajzolás
  function el(tag, attrs, parent, txt) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var a in attrs) if (attrs[a] != null) e.setAttribute(a, attrs[a]);
    if (txt != null) e.textContent = txt;
    if (parent) parent.appendChild(e);
    return e;
  }
  var nf = function (v, d) { return window.GF && GF.nf ? GF.nf(v, d == null ? 0 : d) : String(Math.round(v)); };
  function curve(a, b, c, d) { var mx = (a + c) / 2; return "M" + a.toFixed(1) + " " + b.toFixed(1) + " C" + mx.toFixed(1) + " " + b.toFixed(1) + " " + mx.toFixed(1) + " " + d.toFixed(1) + " " + c.toFixed(1) + " " + d.toFixed(1); }

  // m: a GFSystem.model() eredménye. Visszatérés: az elrendezés (vagy null, ha nincs mit rajzolni).
  K.mount = function (host, m) {
    host.textContent = "";
    if (!m) return null;
    var compact = (host.clientWidth || (typeof window !== "undefined" ? window.innerWidth : 1000)) < 640;
    var lay = K.layout(m, { width: compact ? 520 : 1000, labelW: compact ? 168 : 250 });
    var svg = el("svg", { "class": "sk-svg", viewBox: "0 0 " + lay.w + " " + lay.h.toFixed(0), role: "img", "aria-label": "Energiamérleg: a hazai termelés és az import a hazai fogyasztásba és az exportba megy. A pontos értékek az ábra alatti táblázatban vannak." }, host);
    var gl = el("g", { "class": "sk-links" }, svg), gm = el("g", {}, svg), gn = el("g", {}, svg);
    // középső sáv (a két oldal nagyobbika magas)
    el("rect", { x: lay.mid.x, y: lay.mid.y, width: lay.mid.w, height: Math.max(lay.mid.h, 1), "class": "sk-mid" }, gm);
    el("text", { x: lay.w / 2, y: 14, "class": "sk-midt", "text-anchor": "middle" }, gm, compact ? "rendszer" : "magyar villamosenergia-rendszer");
    el("text", { x: lay.L.length ? lay.L[0].x + lay.nodeW : 0, y: 14, "class": "sk-midt", "text-anchor": "end" }, gm, compact ? "Források" : "Források: termelés és import");
    el("text", { x: lay.R.length ? lay.R[0].x : lay.w, y: 14, "class": "sk-midt", "text-anchor": "start" }, gm, compact ? "Felhasználás" : "Felhasználás: fogyasztás és export");
    lay.links.forEach(function (l) {
      var p = el("path", { d: curve(l.x0, l.y0, l.x1, l.y1), "class": "sk-link", "data-n": l.node.id, style: "stroke:" + l.node.color + ";stroke-width:" + l.th.toFixed(1) }, gl);
      el("title", null, p, l.node.label + ": " + nf(l.node.mw, 0) + " MW");
    });
    function drawNode(n, left) {
      var g = el("g", { "class": "sk-node", "data-n": n.id, tabindex: "0" }, gn);
      el("rect", { x: n.x, y: n.y, width: n.w, height: n.h, "class": "sk-bar", style: "fill:" + n.color }, g);
      var tx = left ? n.x - 8 : n.x + n.w + 8, anc = left ? "end" : "start";
      var t = el("text", { x: tx, y: n.cy, "class": "sk-t", "text-anchor": anc, "dominant-baseline": "middle" }, g);
      el("tspan", { "class": "sk-v" }, t, nf(n.mw, 0) + " MW");
      el("tspan", { dx: 6 }, t, compact && n.short ? n.short : (n.kind === "imp" || n.kind === "exp") ? n.label : n.label);
      el("title", null, g, n.label + ": " + nf(n.mw, 0) + " MW" + (n.kind === "res" ? " (számított különbözet)" : ""));
      var on = function () { svg.classList.add("sk-hl"); svg.querySelectorAll('[data-n="' + n.id + '"]').forEach(function (e) { e.classList.add("sk-on"); }); };
      var off = function () { svg.classList.remove("sk-hl"); svg.querySelectorAll(".sk-on").forEach(function (e) { e.classList.remove("sk-on"); }); };
      g.addEventListener("mouseenter", on); g.addEventListener("mouseleave", off); g.addEventListener("focus", on); g.addEventListener("blur", off);
    }
    lay.L.forEach(function (n) { drawNode(n, true); });
    lay.R.forEach(function (n) { drawNode(n, false); });
    return lay;
  };

  // szöveges összefoglaló (akadálymentes, kereshető): a két oldal összege és a különbözet
  K.rows = function (m) {
    var N = K.nodes(m), r = [];
    N.L.forEach(function (n) { r.push(["Forrás: " + n.label, nf(n.mw, 0) + " MW"]); });
    r.push(["Források összesen", nf(N.sumL, 0) + " MW"]);
    N.R.forEach(function (n) { r.push(["Felhasználás: " + n.label, nf(n.mw, 0) + " MW"]); });
    r.push(["Felhasználás összesen", nf(N.sumR, 0) + " MW"]);
    return r;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = K;
  root.GFSankey = K;
})(typeof window !== "undefined" ? window : globalThis);
