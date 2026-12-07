/* GridFlow – szélerőmű-park árnyékhatás (GFWake): a Jensen- (Park-) modell Katic-féle négyzetes összegzéssel, élő szélmezővel és áramvonalakkal.
   A fizika tiszta függvény (GFWake.physics), a rajz szemléltető 4 × 3 gépes elrendezés, nem egy konkrét park. Szükséges: gftour.js (GFTour.windPhysics), gftour.css. */
(function (root) {
  "use strict";
  var Wk = root.GFWake = root.GFWake || {};
  var SW = 2400;                                // a jelenet szélessége méterben; a magassága a rajzfelület arányából jön
  var NF = {}; function nf(v, d) { d = d || 0; NF[d] = NF[d] || new Intl.NumberFormat("hu-HU", { minimumFractionDigits: d, maximumFractionDigits: d }); return NF[d].format(v).replace(/^-/, "−"); }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  var DIRS = ["északi", "északkeleti", "keleti", "délkeleti", "déli", "délnyugati", "nyugati", "északnyugati"];
  function dirName(deg) { return DIRS[Math.round(((deg % 360) + 360) % 360 / 45) % 8] + " szél"; }

  // ---------------------------------------------------------------- fizika
  // Két kör (a rotor r1 és a nyomvonal-kúp r2, középpontjuk távolsága d) közös területe.
  function overlap(r1, r2, d) {
    if (d >= r1 + r2) return 0;
    if (d <= Math.abs(r2 - r1)) return Math.PI * Math.pow(Math.min(r1, r2), 2);
    var a = r1 * r1 * Math.acos((d * d + r1 * r1 - r2 * r2) / (2 * d * r1)), b = r2 * r2 * Math.acos((d * d + r2 * r2 - r1 * r1) / (2 * d * r2));
    return a + b - 0.5 * Math.sqrt((-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2));
  }
  // Tolóerő-tényező: névleges sebességig kb. 0,8, felette a szabályozás miatt csökken (közelítés).
  Wk.ct = function (v, Pn, D) { var ph = root.GFTour.windPhysics(v, Pn, D); if (ph.off) return 0; return v <= ph.vr ? 0.8 : 0.8 * Math.pow(ph.vr / v, 2.5); };
  Wk.layout = function (cols, rows, S, D, H) {
    var pts = [], i, j, sp = S * D, x0 = SW / 2 - (cols - 1) * sp / 2, y0 = (H || 1350) / 2 - (rows - 1) * sp / 2;
    for (j = 0; j < rows; j++) for (i = 0; i < cols; i++) pts.push({ x: x0 + i * sp, y: y0 + j * sp });
    return pts;
  };
  // cfg: {v, dir (honnan fúj, fok), pts[{x,y}], D, Pn, k}. A nyomvonal-kúp k = 0,05 (szárazföldi alapérték).
  Wk.physics = function (cfg) {
    var D = cfg.D || 90, Pn = cfg.Pn || 2, k = cfg.k == null ? 0.05 : cfg.k, th = cfg.dir * Math.PI / 180, dx = -Math.sin(th), dy = Math.cos(th), nx = -dy, ny = dx;
    var pts = cfg.pts, n = pts.length, i, order = [];
    for (i = 0; i < n; i++) order.push(i);
    order.sort(function (a, b) { return (pts[a].x * dx + pts[a].y * dy) - (pts[b].x * dx + pts[b].y * dy); });
    var u = new Array(n), ct = new Array(n), p = new Array(n), r = D / 2;
    order.forEach(function (a) {
      var s2 = 0;
      order.forEach(function (b) {
        if (b === a || ct[b] == null) return;
        var rx = pts[a].x - pts[b].x, ry = pts[a].y - pts[b].y, x = rx * dx + ry * dy;
        if (x <= 1e-6) return;
        var lat = Math.abs(rx * nx + ry * ny), rw = r + k * x, ov = overlap(r, rw, lat) / (Math.PI * r * r);
        var del = (1 - Math.sqrt(1 - ct[b])) * Math.pow(D / (D + 2 * k * x), 2) * ov;
        s2 += del * del;
      });
      u[a] = cfg.v * (1 - Math.sqrt(s2)); ct[a] = Wk.ct(u[a], Pn, D);
    });
    var pSum = 0; for (i = 0; i < n; i++) { p[i] = root.GFTour.windPhysics(u[i], Pn, D).el; pSum += p[i]; }
    var pFree = n * root.GFTour.windPhysics(cfg.v, Pn, D).el;
    return { u: u, ct: ct, p: p, pSum: pSum, pFree: pFree, loss: pFree > 0 ? 1 - pSum / pFree : 0, dx: dx, dy: dy, k: k, D: D };
  };
  // A szélmező: a helyi szélsebesség és a szabad szél hányadosa egy gw × gh rácson (a nyomvonal-kúpon belül a Jensen-hiány négyzetes összege).
  Wk.field = function (cfg, ph, gw, gh, H) {
    H = H || 1350;
    var out = new Float32Array(gw * gh), D = ph.D, r = D / 2, k = ph.k, nx = -ph.dy, ny = ph.dx, pts = cfg.pts, gx, gy, j;
    for (gy = 0; gy < gh; gy++) for (gx = 0; gx < gw; gx++) {
      var qx = (gx + 0.5) * SW / gw, qy = (gy + 0.5) * H / gh, s2 = 0;
      for (j = 0; j < pts.length; j++) {
        var rx = qx - pts[j].x, ry = qy - pts[j].y, x = rx * ph.dx + ry * ph.dy;
        if (x <= 0) continue;
        var rw = r + k * x, q = Math.abs(rx * nx + ry * ny) / rw; if (q >= 1) continue;
        var wt = q < 0.8 ? 1 : 0.5 * (1 + Math.cos(Math.PI * (q - 0.8) / 0.2));      // csak a rajzon: puha szél a nyomvonal peremén
        var del = wt * (1 - Math.sqrt(1 - ph.ct[j])) * Math.pow(D / (D + 2 * k * x), 2); s2 += del * del;
      }
      out[gy * gw + gx] = 1 - Math.sqrt(s2);
    }
    return out;
  };

  // ---------------------------------------------------------------- a kártya
  var COLS = 4, ROWS = 3;
  Wk.mount = function (host, opt) {
    opt = opt || {};
    var st = { v: clamp(opt.v == null ? 8 : opt.v, 0, 30), dir: 270, S: 6, paused: false, H: 1350 }, D = 90, Pn = 2, reduce = !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
    host.innerHTML =
      '<div class="tr wk"><div class="tr-side"><p class="tr-kick"><b>Szélerőmű-park</b> · árnyékhatás</p><h3 class="tr-title">Az első gép beárnyékolja a mögötte állót</h3>' +
      '<div class="tr-text"><p>A rotor energiát vesz ki a szélből, ezért mögötte lassabb és kuszább a levegő. A mögötte álló gép már ezt a gyengült szelet kapja, és kevesebbet termel.</p>' +
      '<p>Ezért hagynak a gépek között több rotorátmérőnyi helyet, és ezért számít, <b>honnan fúj a szél</b>: ha a gépsorok irányából jön, szinte mindegyik gép a másik árnyékába kerül. Próbáld ki a csúszkákkal.</p></div>' +
      '<div class="tr-calc" id="wkCalc" aria-live="polite"></div>' +
      '<div class="wk-ctl"><label class="wk-row"><span>Honnan fúj a szél</span><b id="wkDirV"></b><input type="range" id="wkDir" min="0" max="355" step="5" aria-label="Szélirány, fok"></label>' +
      '<div class="wk-pre" role="group" aria-label="Gyors szélirányok"><button type="button" class="tr-btn" data-d="270">Nyugat</button><button type="button" class="tr-btn" data-d="0">Észak</button><button type="button" class="tr-btn" data-d="315">Északnyugat</button></div>' +
      '<label class="wk-row"><span>Gépek távolsága</span><b id="wkSV"></b><input type="range" id="wkS" min="4" max="7" step="0.5" aria-label="Gépek távolsága rotorátmérőben"></label>' +
      '<label class="wk-row"><span>Szélsebesség (120 m)</span><b id="wkVV"></b><input type="range" id="wkV" min="0" max="30" step="0.5" aria-label="Szélsebesség, m/s"></label></div>' +
      '<p class="tr-src" id="wkSrc"></p></div>' +
      '<div class="tr-main wk-main"><div class="wk-stage"><canvas aria-hidden="true"></canvas><svg class="tr-svg wk-svg" role="img" aria-label="Szélerőmű-park felülnézetben: a gépek mögött lassabb szél látszik"></svg>' +
      '<button type="button" class="tr-pause" aria-pressed="false" aria-label="Animáció szüneteltetése">❚❚</button></div></div></div>';
    var root$ = host.querySelector(".wk"), cv = host.querySelector("canvas"), svg = host.querySelector("svg"), g2 = cv.getContext("2d"), pauseB = host.querySelector(".tr-pause");
    var off = document.createElement("canvas"), GW = 300, GH = 169; off.width = GW; off.height = GH; var og = off.getContext("2d");
    var pts = [], ph = null, fld = null, parts = [], PN = 460, VF = 55, last = 0, raf = 0, vis = true;
    function $(id) { return host.querySelector("#" + id); }
    function src() {
      $("wkSrc").innerHTML = (opt.src || "Szemléltető 4 × 3 gépes elrendezés (2 MW, 90 m rotor); nem egy konkrét park adata.") + " Jensen- (Park-) modell, k = 0,05." + (opt.live ? " A szélsebesség alapértéke: " + opt.live + "." : "") +
        " <b>A szélirányt Te állítod</b>, mert az időjárásadatban nincs szélirány. Az áramvonalak sebessége látványra van állítva.";
    }
    function seedParts() { parts = []; for (var i = 0; i < PN; i++) parts.push({ x: Math.random() * SW, y: Math.random() * st.H, a: Math.random() * 3, l: 2 + Math.random() * 2.5 }); }
    function build() {
      pts = Wk.layout(COLS, ROWS, st.S, D, st.H); GH = Math.max(40, Math.round(GW * st.H / SW)); off.width = GW; off.height = GH;
      var cfg = { v: st.v, dir: st.dir, pts: pts, D: D, Pn: Pn }; ph = Wk.physics(cfg); fld = Wk.field(cfg, ph, GW, GH, st.H);
      var im = og.createImageData(GW, GH), i, f;
      for (i = 0; i < GW * GH; i++) {
        f = clamp((1 - fld[i]) / 0.55, 0, 1);
        im.data[i * 4] = 70 + 172 * f; im.data[i * 4 + 1] = 150 + 34 * f; im.data[i * 4 + 2] = 205 - 130 * f; im.data[i * 4 + 3] = 215 * Math.pow(f, 0.8);
      }
      og.putImageData(im, 0, 0);
      var k = SW / (cv.clientWidth || SW), s = "", SH = st.H; svg.setAttribute("viewBox", "0 0 " + SW + " " + SH);
      s += '<g class="wk-grid"><path class="ln thin" d="M40 ' + (SH - 70) + ' H540 M40 ' + (SH - 82) + ' V' + (SH - 58) + ' M540 ' + (SH - 82) + ' V' + (SH - 58) + '"/><text x="290" y="' + (SH - 92) + '" text-anchor="middle" class="mu">500 m</text></g>';
      var nx = -ph.dy, ny = ph.dx, i2;
      for (i2 = 0; i2 < pts.length; i2++) {
        var q = pts[i2], hot = ph.u[i2] < 0.9 * st.v && st.v >= 3;
        s += '<g class="wk-t"><path class="ln" style="stroke-width:2.6" d="M' + (q.x - nx * D / 2) + ' ' + (q.y - ny * D / 2) + ' L' + (q.x + nx * D / 2) + ' ' + (q.y + ny * D / 2) + '"/><circle class="w" cx="' + q.x + '" cy="' + q.y + '" r="9"/>' +
          '<text x="' + q.x + '" y="' + (q.y + 78) + '" text-anchor="middle" class="' + (hot ? "wk-hot" : "k") + '">' + nf(ph.p[i2], 2) + ' MW</text></g>';
      }
      // szélirány-jelző (állandó méretben)
      s += '<g class="wk-rose" transform="translate(' + (50 * k) + ' ' + (62 * k) + ') scale(' + k + ')"><circle r="34" class="ln thin"/><path class="ln" style="stroke:var(--tr-air);stroke-width:2" d="M' + (-ph.dx * 24) + ' ' + (-ph.dy * 24) + ' L' + (ph.dx * 24) + ' ' + (ph.dy * 24) + ' M' + (ph.dx * 24) + ' ' + (ph.dy * 24) + ' l' + (-ph.dx * 9 + ph.dy * 6) + ' ' + (-ph.dy * 9 - ph.dx * 6) + ' M' + (ph.dx * 24) + ' ' + (ph.dy * 24) + ' l' + (-ph.dx * 9 - ph.dy * 6) + ' ' + (-ph.dy * 9 + ph.dx * 6) + '"/>' +
        '<text y="-42" text-anchor="middle" style="font-size:11px">É</text><text y="62" text-anchor="middle" class="k" style="font-size:12px">' + st.dir + '°</text></g>';
      svg.style.setProperty("--k", k); svg.innerHTML = s;
      var loss = ph.loss * 100;
      $("wkCalc").innerHTML = st.v < 3 ? 'A szél 3 m/s alatt van, a gépek nem termelnek.' : 'A 12 gép együtt most <b>' + nf(ph.pSum, 1) + ' MW</b>, árnyékhatás nélkül <b>' + nf(ph.pFree, 1) + ' MW</b> lenne: <b>' + nf(loss, 1) + ' %</b> a veszteség.' +
        '<small>A legkevesebbet kapó gép szele ' + nf(Math.min.apply(null, ph.u), 1) + ' m/s a szabad ' + nf(st.v, 1) + ' m/s helyett.</small>';
      $("wkDirV").textContent = st.dir + "° · " + dirName(st.dir); $("wkSV").textContent = nf(st.S, 1) + " D (" + Math.round(st.S * D) + " m)"; $("wkVV").textContent = nf(st.v, 1) + " m/s";
      $("wkDir").value = st.dir; $("wkS").value = st.S; $("wkV").value = st.v;
      if (reduce || st.paused) draw(0);
    }
    function size() { var w = Math.max(320, cv.parentNode.clientWidth), h = Math.max(200, cv.parentNode.clientHeight), dpr = Math.min(2, root.devicePixelRatio || 1); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); st.H = SW * h / w; if (ph) { seedParts(); build(); } }
    function draw(dt) {
      var W = cv.width, H = cv.height, SH = st.H, sc = W / SW, i, p, ux, uy, u, len;
      g2.clearRect(0, 0, W, H); g2.imageSmoothingEnabled = true; g2.imageSmoothingQuality = "high"; g2.globalAlpha = 1; g2.drawImage(off, 0, 0, W, H);
      g2.lineCap = "round"; g2.lineWidth = Math.max(1, 1.3 * W / 900); g2.strokeStyle = "#7fc4e6";
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        var gx = clamp(Math.floor(p.x / SW * GW), 0, GW - 1), gy = clamp(Math.floor(p.y / SH * GH), 0, GH - 1);
        u = st.v * fld[gy * GW + gx];
        if (dt) { p.x += ph.dx * u * VF * dt; p.y += ph.dy * u * VF * dt; p.a += dt; if (p.a > p.l || p.x < -50 || p.x > SW + 50 || p.y < -50 || p.y > SH + 50) { p.x = Math.random() * SW; p.y = Math.random() * SH; p.a = 0; p.l = 2 + Math.random() * 2.5; } }
        len = u * VF * 0.13; g2.globalAlpha = 0.55 * Math.min(1, p.a / 0.4, (p.l - p.a) / 0.4);
        if (g2.globalAlpha <= 0.02) continue;
        g2.beginPath(); g2.moveTo(p.x * sc, p.y * sc); g2.lineTo((p.x - ph.dx * len) * sc, (p.y - ph.dy * len) * sc); g2.stroke();
      }
      g2.globalAlpha = 1;
    }
    function loop(t) { raf = 0; if (!vis || st.paused || reduce) return; var dt = last ? Math.min(0.05, (t - last) / 1000) : 0; last = t; draw(dt); raf = root.requestAnimationFrame(loop); }
    function kick() { if (!raf && vis && !st.paused && !reduce) { last = 0; raf = root.requestAnimationFrame(loop); } else if (reduce || st.paused) draw(0); }
    function on(id, fn) { host.querySelector("#" + id).addEventListener("input", function (e) { fn(+e.target.value); build(); kick(); }); }
    on("wkDir", function (v) { st.dir = v; }); on("wkS", function (v) { st.S = v; }); on("wkV", function (v) { st.v = v; });
    host.querySelector(".wk-pre").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; st.dir = +b.getAttribute("data-d"); build(); kick(); });
    pauseB.addEventListener("click", function () { st.paused = !st.paused; pauseB.setAttribute("aria-pressed", st.paused ? "true" : "false"); pauseB.textContent = st.paused ? "▶" : "❚❚"; pauseB.setAttribute("aria-label", st.paused ? "Animáció indítása" : "Animáció szüneteltetése"); root$.classList.toggle("paused", st.paused); kick(); });
    if (root.IntersectionObserver) new root.IntersectionObserver(function (es) { vis = es[0].isIntersecting; if (vis) kick(); }, { threshold: 0.05 }).observe(root$);
    if (root.ResizeObserver) new root.ResizeObserver(function () { size(); kick(); }).observe(cv.parentNode); else root.addEventListener("resize", function () { size(); kick(); });
    src(); size(); if (!ph) { seedParts(); build(); } kick();
    return { state: st, set: function (v) { st.v = clamp(v, 0, 30); build(); kick(); }, setDir: function (d) { st.dir = ((Math.round(d / 5) * 5) % 360 + 360) % 360; build(); kick(); }, setLive: function (h) { opt.live = h; src(); } };
  };
})(typeof window !== "undefined" ? window : globalThis);
