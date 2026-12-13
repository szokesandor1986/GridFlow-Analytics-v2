/* GridFlow Analytics – az időjárás-rétegek kirajzolója a térképen (GFWxMap): színezett raszter, mozgó szélrészecskék, mutató (hover), kattintás.
   A számítások a GFField-ben vannak (tesztelt); ez a réteg csak a böngészőhöz köti őket. Nincs külső kérés, az adat a wxgrid.json. */
(function (root) {
  "use strict";
  var W = {}, F = function () { return root.GFField; };
  var NS = "http://www.w3.org/2000/svg";
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function fmt(v, d) { return v == null || !isFinite(v) ? "–" : new Intl.NumberFormat("hu-HU", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v); }
  var dtf = new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  W.when = function (ms) { return dtf.format(new Date(ms)); };

  // A térkép legközelebbi városa a (lat, lon) helyhez: "Budapest környéke" (vagy null, ha 40 km-nél távolabb van).
  W.nearestCity = function (D, x, y) {
    var best = null; (D.cities || []).forEach(function (c) { var d = Math.hypot(c.x - x, c.y - y); if (!best || d < best.d) best = { d: d, c: c }; });
    return best && best.d / D.s < 40 ? best.c.name : null;
  };

  // Egy hely összefoglalója az adott időpontban (minden változó): a mutató és a pontpanel közös alapja.
  W.sample = function (G, ti, lat, lon) {
    var Fd = F(), s = {};
    ["temperature_2m", "wind_speed_10m", "wind_speed_120m", "precipitation", "shortwave_radiation", "cloud_cover"].forEach(function (k) { s[k] = Fd.value(G, k, ti, lat, lon); });
    s.dir = Fd.dirValue(G, ti, lat, lon); return s;
  };

  // map: GFMap példány (world nem szükséges); G: GFField.parse eredménye; o: {layer, wind (bool), onPick(lat,lon), speed}
  W.attach = function (map, G, o) {
    o = o || {}; var Fd = F(), D = root.GFMapData, host = map.host, svg = map.svg, state = { layer: o.layer || "wind_speed_10m", ti: o.ti || 0, wind: o.wind !== false, probe: true };
    var reduce = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // ---- raszter: kis vászonra számolt kép, SVG <image>-ként (simítva nagyítja a böngésző)
    var RW = 200, RH = Math.round(RW * D.h / D.w), cv0 = document.createElement("canvas"); cv0.width = RW; cv0.height = RH;
    var c0 = cv0.getContext("2d"), img = c0.createImageData(RW, RH), R = Fd.makeRaster(G, D, function (x, y) { return map.unproject(x, y); }, RW, RH);
    var im = document.createElementNS(NS, "image"); im.setAttribute("x", 0); im.setAttribute("y", 0); im.setAttribute("width", D.w); im.setAttribute("height", D.h); im.setAttribute("preserveAspectRatio", "none"); im.setAttribute("class", "gm-field-img");
    map.layers.field.appendChild(im);
    var rasterPending = false;
    function paintRaster() {
      rasterPending = false;
      Fd.paintRaster(G, R, state.layer, state.ti, img.data); c0.putImageData(img, 0, 0);
      var u = cv0.toDataURL("image/png"); im.setAttribute("href", u); im.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", u);
    }
    function queueRaster() { if (rasterPending) return; rasterPending = true; (root.requestAnimationFrame || setTimeout)(paintRaster); }

    // ---- szélrészecskék: átfedő vászon, a térkép nagyítását és húzását követi
    var cv = document.createElement("canvas"); cv.className = "gm-wind"; cv.setAttribute("aria-hidden", "true"); host.appendChild(cv);
    var ctx = cv.getContext("2d"), VG = Fd.makeVbGrid(D, function (x, y) { return map.unproject(x, y); }, 22), dpr = 1, W0 = 0, H0 = 0;
    var mobile = (root.innerWidth || 1000) < 620, NP = mobile ? 650 : 1500, parts = [], seed = 12345, tmp = [0, 0, 0], tf = o.speed || 4500, raf = 0, last = 0, visible = true, running = false;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    function resize() { var r = host.getBoundingClientRect(); dpr = Math.min(2, root.devicePixelRatio || 1); W0 = Math.max(1, Math.round(r.width)); H0 = Math.max(1, Math.round(r.height)); cv.width = W0 * dpr; cv.height = H0 * dpr; cv.style.width = W0 + "px"; cv.style.height = H0 + "px"; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    function vis() {      // a látható nézetpont-téglalap (a szélmező csak az ország körül van, így arra szűkítjük)
      var m = map.vp.getScreenCTM(), hr = host.getBoundingClientRect(); if (!m) return { x0: 0, y0: 0, x1: D.w, y1: D.h };
      var inv = m.inverse(), pt = svg.createSVGPoint(), a, b;
      pt.x = hr.left; pt.y = hr.top; a = pt.matrixTransform(inv); pt.x = hr.right; pt.y = hr.bottom; b = pt.matrixTransform(inv);
      return { x0: Math.max(0, Math.min(a.x, b.x)), y0: Math.max(0, Math.min(a.y, b.y)), x1: Math.min(D.w, Math.max(a.x, b.x)), y1: Math.min(D.h, Math.max(a.y, b.y)) };
    }
    function initParts() { var v = vis(); parts = []; for (var i = 0; i < NP; i++) { var p = { x: 0, y: 0, age: 0, life: 0 }; Fd.spawn(p, v, rnd); p.age = Math.floor(rnd() * p.life); parts.push(p); } }
    function frame(ts) {
      raf = 0; if (!running) return;
      var dt = Math.min(0.05, (ts - (last || ts)) / 1000); last = ts;
      var m = map.vp.getScreenCTM(), hr = host.getBoundingClientRect(), v = vis();
      ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = "rgba(0,0,0,0.16)"; ctx.fillRect(0, 0, W0, H0);
      ctx.globalCompositeOperation = "source-over"; ctx.lineWidth = 1; ctx.lineCap = "round";
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i], ox = p.x, oy = p.y, mv = Fd.step(p, VG, v, rnd, dt, tmp);
        if (!mv) continue;
        var ax = m.a * ox + m.c * oy + m.e - hr.left, ay = m.b * ox + m.d * oy + m.f - hr.top, bx = m.a * p.x + m.c * p.y + m.e - hr.left, by = m.b * p.x + m.d * p.y + m.f - hr.top;
        var c = Fd.windColor(p.sp || 0); ctx.strokeStyle = "rgba(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + "," + (0.8 * Math.min(1, c[3] / 255) * Math.min(1, p.age / 6, (p.life - p.age) / 8)).toFixed(2) + ")";
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      }
      raf = root.requestAnimationFrame(frame);
    }
    function fillWind() { Fd.fillWind(G, VG, D, state.ti, tf); }
    function start() { if (running || reduce || !state.wind || !visible || document.hidden) return; running = true; last = 0; ctx.clearRect(0, 0, W0, H0); raf = root.requestAnimationFrame(frame); }
    function stop() { running = false; if (raf) root.cancelAnimationFrame(raf); raf = 0; }
    // csökkentett mozgás: állókép – a szélpályák egyszerre kirajzolva, nincs animáció
    function still() {
      ctx.clearRect(0, 0, W0, H0); if (!state.wind) return;
      var m = map.vp.getScreenCTM(), hr = host.getBoundingClientRect(), v = vis(); initParts(); ctx.lineWidth = 1.1; ctx.lineCap = "round";
      parts.forEach(function (p) {
        ctx.beginPath();
        for (var i = 0; i < 7; i++) {
          var ox = p.x, oy = p.y;
          if (!Fd.step(p, VG, v, rnd, 0.25, tmp)) break;
          var c = Fd.windColor(p.sp || 0);
          ctx.strokeStyle = "rgba(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + ",0.25)";
          ctx.moveTo(m.a * ox + m.c * oy + m.e - hr.left, m.b * ox + m.d * oy + m.f - hr.top);
          ctx.lineTo(m.a * p.x + m.c * p.y + m.e - hr.left, m.b * p.x + m.d * p.y + m.f - hr.top);
        }
        ctx.stroke();
      });
    }
    function refreshWind() { cv.style.display = state.wind ? "" : "none"; if (!state.wind) { stop(); ctx.clearRect(0, 0, W0, H0); return; } if (reduce) { still(); return; } start(); }
    resize(); fillWind(); initParts(); queueRaster();
    map.onZoom(function () { if (running) ctx.clearRect(0, 0, W0, H0); else if (reduce) still(); });
    root.addEventListener("resize", function () { resize(); initParts(); if (reduce) still(); });
    document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else refreshWind(); });
    if (root.IntersectionObserver) new root.IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) refreshWind(); else stop(); }).observe(host);

    // ---- mutató (hover): a mutató alatti hely értékei az éppen látott időpontban
    function probeHTML(d) {
      var s = W.sample(G, state.ti, d.lat, d.lon), main = Fd.LAYERS[state.layer], name = W.nearestCity(D, d.x, d.y);
      var locale = o.locale;
      var tr = locale ? locale.tr : function (hu) { return hu; };
      var number = locale ? locale.number : fmt;
      var dir = s.dir == null ? "" : locale ? locale.direction(s.dir) : Fd.dirName(s.dir);
      var place = name ? tr(name + " környéke", "Near " + name) : number(d.lat, 2) + tr(" °É, ", " °N, ") + number(d.lon, 2) + tr(" °K", " °E");
      var label = locale ? locale.layer(state.layer) : main.label;
      var unit = locale ? locale.unit(state.layer) : main.unit;
      var time = (locale ? locale.time : W.when)(G.tms[Math.round(state.ti)] || G.tms[0]);
      var windDir = state.layer.indexOf("wind") === 0 && dir ? tr(", " + dir + "-i szél", ", wind from " + dir) : "";
      return '<b>' + esc(place) + '</b><span class="t2">' + esc(label) + ': <b>' +
        number(s[state.layer], main.digits) + ' ' + esc(unit) + '</b>' + windDir +
        '</span><span class="t3">' + tr("hőm. ", "temp. ") + number(s.temperature_2m, 1) +
        tr(" °C · szél ", " °C · wind ") + number(s.wind_speed_10m, 1) + " m/s " + dir +
        tr(" · csap. ", " · precip. ") + number(s.precipitation, 1) + tr(" mm/ó · sugárzás ", " mm/h · irradiance ") +
        number(s.shortwave_radiation, 0) + tr(" W/m² · felhő ", " W/m² · cloud ") + number(s.cloud_cover, 0) +
        ' %</span><span class="t3">' + esc(time) + (G.demo ? tr(" · demo adat", " · demo data") : "") + "</span>";
    }
    var probeItem = map.addHover({ tag: "wx", pri: 1, r: 1e9, on: function () { return state.probe; },
      test: function (x, y) { var ll = map.unproject(x, y); if (!Fd.inGrid(G, ll[0], ll[1])) return null; return { d: 0, data: { lat: ll[0], lon: ll[1], x: x, y: y } }; },
      same: function () { return true; }, html: probeHTML,
      click: function (d, e) { setPick(d.lat, d.lon); if (o.onPick) o.onPick(d.lat, d.lon); } });
    // kijelölt hely jelzője
    var pin = document.createElementNS(NS, "g"); pin.setAttribute("class", "gm-wxpin"); pin.style.display = "none";
    pin.innerHTML = '<circle r="9" class="ring"/><circle r="2.6" class="dot"/>'; map.layers.pins.appendChild(pin);
    function setPick(lat, lon) { if (lat == null) { pin.style.display = "none"; return; } var p = map.project(lat, lon); pin.setAttribute("transform", "translate(" + p[0].toFixed(1) + "," + p[1].toFixed(1) + ")"); pin.style.display = ""; }
    map.onZoom(function (Z) { pin.style.setProperty("--k", (1 / Z.k).toFixed(4)); });

    var api = {
      state: state, raster: R, grid: G,
      setLayer: function (name) { if (!Fd.LAYERS[name]) return; state.layer = name; queueRaster(); },
      setTime: function (ti) { state.ti = Math.max(0, Math.min(G.nt - 1, ti)); fillWind(); queueRaster(); },
      setWind: function (on) { state.wind = !!on; refreshWind(); },
      setProbe: function (on) { state.probe = !!on; },
      setSpeed: function (v) { tf = v; fillWind(); },
      pick: setPick, refresh: function () { fillWind(); queueRaster(); refreshWind(); },
      destroy: function () { stop(); cv.remove(); im.remove(); pin.remove(); map.removeHover("wx"); }
    };
    refreshWind();
    return api;
  };
  root.GFWxMap = W;
  if (typeof module !== "undefined" && module.exports) module.exports = W;
})(typeof window !== "undefined" ? window : globalThis);
