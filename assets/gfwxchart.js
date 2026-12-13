/* GridFlow – összefüggés-ábra: pontfelhő + SZÁMÍTOTT sávmedián (és kvartilis-sáv), tooltip, billentyűzet, táblázatnézet.
   Függ: gf.js (GF), gfquality.js (GFQ), gfday.js (GFDay.niceTicks). A számításokat a gfwx.js végzi.
   Jelölés: a medián a „számított” vonalstílust használja (pont-szaggatott), a pontok halványak; kevés pontú sávnál a görbe megszakad. */
(function (root) {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var esc = function (s) { return GF.esc(String(s)); };
  var tr = (hu, en) => root.GFI18n?.language === "en" ? en : hu;
  var nf = function (v, d) { return GF.nf(v, d); };

  // o: {title, summary, xLabel, xUnit, yLabel, yUnit, xDomain:[a,b], groups:[{id,label,color,marker,points:[{x,y}],bins:[...],dec}], yDec, xDec, tableNote}
  function draw(host, o) {
    host.textContent = "";
    host.style.position = "relative";
    var fig = document.createElement("div"); host.appendChild(fig);
    var tip = document.createElement("div"); tip.className = "tip sg-tip"; tip.hidden = true; tip.setAttribute("role", "status"); host.appendChild(tip);
    var live = document.createElement("p"); live.className = "sg-live"; live.setAttribute("aria-live", "polite"); host.appendChild(live);
    var tv = document.createElement("details"); tv.className = "tview"; tv.innerHTML = "<summary>" + tr("Táblázat az ábra adataival", "Chart data table") + "</summary><div class=\"tbl\"></div>"; host.appendChild(tv);
    var cur = -1, geo = null;

    function yMax() {
      var m = 0;
      o.groups.forEach(function (g) {
        g.points.forEach(function (p) { if (p.y > m) m = p.y; });
        g.bins.forEach(function (b) { if (b.q3 !== null && b.q3 > m) m = b.q3; });
      });
      return m > 0 ? m * 1.04 : 1;
    }

    function render() {
      var W = Math.max(280, host.clientWidth || 640), small = W < 520;
      var ml = small ? 46 : 58, mr = 14, mt = 12, mb = 42, H = small ? 260 : 320;
      var pw = W - ml - mr, ph = H - mt - mb;
      var xa = o.xDomain[0], xb = o.xDomain[1], ymax = yMax(), yt = GFDay.niceTicks(0, ymax, 5), ytop = yt[yt.length - 1];
      var X = function (v) { return ml + (v - xa) / (xb - xa) * pw; }, Y = function (v) { return mt + ph - v / ytop * ph; };
      geo = { X: X, Y: Y, ml: ml, pw: pw, mt: mt, ph: ph, W: W, H: H, xa: xa, xb: xb };
      var cal = GFQ.lineStyle("calculated"), s = "";
      s += "<svg viewBox=\"0 0 " + W + " " + H + "\" width=\"100%\" role=\"img\" tabindex=\"0\" aria-label=\"" + esc(o.title + ". " + (o.summary || "")) + "\" style=\"display:block;overflow:visible\">";
      yt.forEach(function (t) { s += "<line class=\"sg-grid\" x1=\"" + ml + "\" x2=\"" + (ml + pw) + "\" y1=\"" + Y(t) + "\" y2=\"" + Y(t) + "\"/><text class=\"sg-ax\" x=\"" + (ml - 6) + "\" y=\"" + (Y(t) + 4) + "\" text-anchor=\"end\">" + esc(nf(t, 0)) + "</text>"; });
      var xs = GFDay.niceTicks(xa, xb, small ? 5 : 8).filter(function (t) { return t >= xa - 1e-9 && t <= xb + 1e-9; });
      xs.forEach(function (t) { s += "<line class=\"sg-grid v\" x1=\"" + X(t) + "\" x2=\"" + X(t) + "\" y1=\"" + mt + "\" y2=\"" + (mt + ph) + "\"/><text class=\"sg-ax\" x=\"" + X(t) + "\" y=\"" + (mt + ph + 16) + "\" text-anchor=\"middle\">" + esc(nf(t, o.xDec || 0)) + "</text>"; });
      s += "<text class=\"sg-ax\" x=\"" + (ml + pw / 2) + "\" y=\"" + (H - 6) + "\" text-anchor=\"middle\">" + esc(o.xLabel + " (" + o.xUnit + ")") + "</text>";
      s += "<text class=\"sg-ax\" x=\"12\" y=\"" + (mt + ph / 2) + "\" text-anchor=\"middle\" transform=\"rotate(-90 12 " + (mt + ph / 2) + ")\">" + esc(o.yLabel + " (" + o.yUnit + ")") + "</text>";
      o.groups.forEach(function (g) {
        var pts = "";
        g.points.forEach(function (p) {
          var x = X(p.x), y = Y(p.y);
          pts += g.marker === "square" ? "M" + (x - 1.6).toFixed(1) + " " + (y - 1.6).toFixed(1) + "h3.2v3.2h-3.2z" : "M" + x.toFixed(1) + " " + y.toFixed(1) + "h.01";
        });
        if (g.marker === "square") s += "<path d=\"" + pts + "\" style=\"fill:" + g.color + ";opacity:.4\"/>";
        else s += "<path d=\"" + pts + "\" style=\"fill:none;stroke:" + g.color + ";stroke-width:3.2;stroke-linecap:round;opacity:" + (g.points.length > 2000 ? ".16" : ".32") + "\"/>";
      });
      o.groups.forEach(function (g) {
        var band = "", line = "", run = [];
        function flush() {
          if (run.length) {
            line += "M" + run.map(function (b) { return X(b.x).toFixed(1) + " " + Y(b.med).toFixed(1); }).join("L");
            if (run.length > 1) band += "M" + run.map(function (b) { return X(b.x).toFixed(1) + " " + Y(b.q3).toFixed(1); }).join("L") + "L" + run.slice().reverse().map(function (b) { return X(b.x).toFixed(1) + " " + Y(b.q1).toFixed(1); }).join("L") + "Z";
          }
          run = [];
        }
        g.bins.forEach(function (b) { if (b.med === null) flush(); else run.push(b); });
        flush();
        s += "<path d=\"" + band + "\" style=\"fill:" + g.color + ";opacity:.16;stroke:none\"/>";
        s += "<path d=\"" + line + "\" style=\"fill:none;stroke:" + g.color + ";stroke-width:" + cal.width + ";stroke-dasharray:" + cal.dash + ";stroke-linecap:" + cal.cap + ";stroke-linejoin:round\"/>";
      });
      if (o.groups.length > 1) o.groups.forEach(function (g) {      // közvetlen címke a görbe utolsó pontjánál
        var last = null; g.bins.forEach(function (b) { if (b.med !== null) last = b; });
        if (last) s += "<text class=\"sg-lbl\" x=\"" + Math.min(X(last.x) + 4, ml + pw - 2) + "\" y=\"" + (Y(last.med) - 6) + "\" text-anchor=\"" + (X(last.x) > ml + pw - 70 ? "end" : "start") + "\">" + esc(g.label) + "</text>";
      });
      s += "<line id=\"wxCross\" class=\"sg-cross\" y1=\"" + mt + "\" y2=\"" + (mt + ph) + "\" style=\"display:none\"/></svg>";
      fig.innerHTML = s;
      var svg = fig.firstChild;
      svg.addEventListener("pointermove", function (e) { var r = svg.getBoundingClientRect(); show(binAt((e.clientX - r.left) / r.width * W)); });
      svg.addEventListener("pointerleave", hide); svg.addEventListener("blur", hide);
      svg.addEventListener("keydown", function (e) {
        var n = o.groups[0].bins.length, k = cur < 0 ? 0 : cur;
        if (e.key === "ArrowRight") k++; else if (e.key === "ArrowLeft") k--; else if (e.key === "Home") k = 0; else if (e.key === "End") k = n - 1; else if (e.key === "Escape") { hide(); return; } else return;
        e.preventDefault(); show(Math.max(0, Math.min(n - 1, k)));
      });
      if (cur >= 0) show(cur);
    }

    function binAt(px) {
      var b = o.groups[0].bins, x = o.xDomain[0] + (px - geo.ml) / geo.pw * (o.xDomain[1] - o.xDomain[0]), best = 0, d = Infinity;
      b.forEach(function (q, i) { var dd = Math.abs(q.x - x); if (dd < d) { d = dd; best = i; } });
      return best;
    }
    function rowText(g, b) {
      if (!b || !b.n) return tr("nincs adat", "no data");
      if (b.med === null) return tr("kevés adat (n = ", "insufficient data (n = ") + b.n + tr("), nincs medián", "), median unavailable");
      return tr("medián ", "median ") + nf(b.med, g.dec || 0) + " " + o.yUnit + tr(" (kvartilisek: ", " (quartiles: ") + nf(b.q1, g.dec || 0) + "–" + nf(b.q3, g.dec || 0) + "), n = " + nf(b.n, 0);
    }
    function show(k) {
      cur = k; var b0 = o.groups[0].bins[k]; if (!b0) return;
      var x = geo.X(b0.x), cr = fig.querySelector("#wxCross"); cr.setAttribute("x1", x); cr.setAttribute("x2", x); cr.style.display = "";
      var html = "<div class=\"t\">" + esc(o.xLabel + ": " + nf(b0.lo, o.xDec || 0) + "–" + nf(b0.hi, o.xDec || 0) + " " + o.xUnit) + "</div>", txt = [];
      o.groups.forEach(function (g) {
        var b = g.bins[k], rt = rowText(g, b);
        html += "<div class=\"row\"><span><i style=\"background:" + g.color + "\"></i>" + esc(g.label) + "</span><span>" + esc(rt) + "</span></div>";
        txt.push(g.label + ": " + rt);
      });
      html += "<div class=\"row\"><span>" + GFQ.chipHTML("calculated", "", "") + "</span></div>";
      tip.innerHTML = html; tip.hidden = false;
      var tx = x + 12, w = tip.offsetWidth || 220; if (tx + w > geo.W - 4) tx = x - w - 12;
      tip.style.left = Math.max(4, tx) + "px"; tip.style.top = (geo.mt + 8) + "px";
      live.textContent = o.xLabel + " " + nf(b0.lo, o.xDec || 0) + "–" + nf(b0.hi, o.xDec || 0) + " " + o.xUnit + ". " + txt.join(". ");
    }
    function hide() { tip.hidden = true; var c = fig.querySelector("#wxCross"); if (c) c.style.display = "none"; cur = -1; }

    function table() {
      var h = "<table><thead><tr><th scope=\"col\">" + esc(o.xLabel + " (" + o.xUnit + ")") + "</th>";
      o.groups.forEach(function (g) { h += "<th scope=\"col\" class=\"r\">" + esc(g.label + tr(": medián (", ": median (") + o.yUnit + ")") + "</th><th scope=\"col\" class=\"r\">" + tr("kvartilisek", "quartiles") + "</th><th scope=\"col\" class=\"r\">n</th>"; });
      h += "</tr></thead><tbody>";
      o.groups[0].bins.forEach(function (b0, k) {
        h += "<tr><th scope=\"row\">" + esc(nf(b0.lo, o.xDec || 0) + "–" + nf(b0.hi, o.xDec || 0)) + "</th>";
        o.groups.forEach(function (g) {
          var b = g.bins[k];
          h += b.med === null ? "<td class=\"r\"><span class=\"nodata\">" + (b.n ? tr("kevés adat", "insufficient data") : tr("nincs adat", "no data")) + "</span></td><td class=\"r\">–</td><td class=\"r\">" + nf(b.n, 0) + "</td>"
            : "<td class=\"r\">" + nf(b.med, g.dec || 0) + "</td><td class=\"r\">" + nf(b.q1, g.dec || 0) + "–" + nf(b.q3, g.dec || 0) + "</td><td class=\"r\">" + nf(b.n, 0) + "</td>";
        });
        h += "</tr>";
      });
      tv.querySelector(".tbl").innerHTML = h + "</tbody></table>" + (o.tableNote ? "<p class=\"hint\">" + esc(o.tableNote) + "</p>" : "");
    }
    table(); render();
    var ro = null;
    if (root.ResizeObserver) {
      var last = 0;
      ro = new root.ResizeObserver(function () {
        var w = host.clientWidth;
        if (Math.abs(w - last) > 2) { last = w; render(); }
      });
      ro.observe(host);
    }
    return { redraw: render, destroy: function () { ro?.disconnect(); } };
  }
  root.GFWxChart = { draw: draw };
})(window);
