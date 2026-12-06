/* GridFlow Analytics – rácsos mezők (szél, csapadék, napsugárzás, felhő, hőmérséklet) a térképhez: GFField.
   A tiszta részek (dekódolás, bilineáris mintavétel, időinterpoláció, szélvektor, színskálák, részecske-lépés) böngésző nélkül is
   tesztelhetők (tests/test_gffield.js). A rajzoló rész (raszter és szélrészecskék) a GFMap példányhoz kapcsolódik.
   Adat: wxgrid.json (wxgrid.py) – egész számokra skálázott értékek, időlépésenként egy lista a rácspontokról. Nincs külső kérés. */
(function (root) {
  "use strict";
  var F = {};

  // ---------------------------------------------------------------- dekódolás és mintavétel
  // doc: a wxgrid.json tartalma. Kimenet: rácsobjektum; a nyers egészeket tartjuk, a skálázást mintavételkor végezzük.
  F.parse = function (doc) {
    if (!doc || !doc.grid || !doc.ts || !doc.data) return null;
    var g = doc.grid, tms = doc.ts.map(function (s) { return Date.parse(s); });
    var o = { doc: doc, ny: g.ny, nx: g.nx, lat0: g.lat0, lon0: g.lon0, dlat: g.dlat, dlon: g.dlon, ts: doc.ts, tms: tms, nt: doc.ts.length, vars: doc.vars, data: doc.data, demo: !!doc.demo };
    o.lat1 = g.lat0 - (g.ny - 1) * g.dlat; o.lon1 = g.lon0 + (g.nx - 1) * g.dlon;
    return o;
  };
  F.inGrid = function (G, lat, lon) { return lat <= G.lat0 && lat >= G.lat1 && lon >= G.lon0 && lon <= G.lon1; };
  // Rácscella: sor/oszlop és törtrészek (a rácson kívül a szélre szorítva).
  F.cell = function (G, lat, lon) {
    var r = (G.lat0 - lat) / G.dlat, c = (lon - G.lon0) / G.dlon;
    r = Math.max(0, Math.min(G.ny - 1, r)); c = Math.max(0, Math.min(G.nx - 1, c));
    var r0 = Math.min(G.ny - 2, Math.floor(r)), c0 = Math.min(G.nx - 2, Math.floor(c));
    return { i: r0 * G.nx + c0, fx: c - c0, fy: r - r0 };
  };
  // Időindex tört része: a ts rácsán belül lineárisan, a szélen szorítva. ms: Unix-ezredmásodperc.
  F.idxAt = function (G, ms) {
    var t = G.tms; if (!t.length) return 0;
    if (ms <= t[0]) return 0; if (ms >= t[t.length - 1]) return t.length - 1;
    var lo = 0, hi = t.length - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (t[m] <= ms) lo = m; else hi = m; }
    return lo + (ms - t[lo]) / (t[hi] - t[lo]);
  };
  function at(rows, ti, k) { var v = rows[ti][k]; return v == null ? NaN : v; }
  // Egy változó értéke (fizikai egységben) a (lat, lon) helyen a ti (tört) időindexnél; hiányzó adat: null.
  F.value = function (G, name, ti, lat, lon) {
    var rows = G.data[name]; if (!rows) return null;
    var sc = G.vars[name].scale || 1, c = F.cell(G, lat, lon), i = c.i, nx = G.nx;
    var t0 = Math.max(0, Math.min(G.nt - 1, Math.floor(ti))), t1 = Math.min(G.nt - 1, t0 + 1), ft = ti - t0;
    function sp(t) {
      var a = at(rows, t, i), b = at(rows, t, i + 1), d = at(rows, t, i + nx), e = at(rows, t, i + nx + 1);
      return (a * (1 - c.fx) + b * c.fx) * (1 - c.fy) + (d * (1 - c.fx) + e * c.fx) * c.fy;
    }
    var v = sp(t0); if (ft > 0 && t1 !== t0) v = v * (1 - ft) + sp(t1) * ft;
    return isNaN(v) ? null : v / sc;
  };
  // A szél vektora (kelet, észak; m/s): a 10 m-es sebesség és az irány (meteorológiai: ahonnan fúj) alapján.
  F.uv = function (G, ti, lat, lon, name) {
    var s = F.value(G, name || "wind_speed_10m", ti, lat, lon), d = F.dirValue(G, ti, lat, lon);
    if (s == null || d == null) return null;
    var r = d * Math.PI / 180; return [-s * Math.sin(r), -s * Math.cos(r)];
  };
  // Szögváltozó (irány) értéke: a bilineáris átlagot vektorként számoljuk (a 359° és 1° átlaga 0°, nem 180°).
  F.dirValue = function (G, ti, lat, lon) {
    var rows = G.data.wind_direction_10m, sp = G.data.wind_speed_10m; if (!rows) return null;
    var c = F.cell(G, lat, lon), i = c.i, nx = G.nx, t0 = Math.max(0, Math.min(G.nt - 1, Math.floor(ti))), t1 = Math.min(G.nt - 1, t0 + 1), ft = ti - t0;
    var ws = [(1 - c.fx) * (1 - c.fy), c.fx * (1 - c.fy), (1 - c.fx) * c.fy, c.fx * c.fy], ix = [i, i + 1, i + nx, i + nx + 1], sx = 0, sy = 0, n = 0;
    [t0, t1].forEach(function (t, q) {
      var wt = q === 0 ? 1 - ft : ft; if (wt <= 0) return;
      for (var k = 0; k < 4; k++) {
        var d = rows[t][ix[k]], s = sp ? sp[t][ix[k]] : 1; if (d == null) continue;
        var w = ws[k] * wt * (s == null ? 1 : Math.max(0.1, s)), r = d * Math.PI / 180; sx += Math.sin(r) * w; sy += Math.cos(r) * w; n += w;
      }
    });
    if (!n) return null; return (Math.atan2(sx, sy) * 180 / Math.PI + 360) % 360;
  };
  // Idősor egy helyre (a teljes ts-en): [érték|null, ...]
  F.series = function (G, name, lat, lon) { var out = []; for (var t = 0; t < G.nt; t++) out.push(F.value(G, name, t, lat, lon)); return out; };
  // Szélirány betűvel (honnan fúj): "ÉNY" stb.
  F.dirName = function (deg) { var n = ["É", "ÉÉK", "ÉK", "KÉK", "K", "KDK", "DK", "DDK", "D", "DDNY", "DNY", "NYDNY", "NY", "NYÉNY", "ÉNY", "ÉÉNY"]; return n[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16]; };

  // ---------------------------------------------------------------- színskálák (visszafogott, sötét térképhez)
  function lerp(a, b, t) { return a + (b - a) * t; }
  // stops: [[érték, [r,g,b,a]], ...] növekvő érték szerint
  F.makeRamp = function (stops) {
    return function (v) {
      if (v == null || isNaN(v)) return [0, 0, 0, 0];
      if (v <= stops[0][0]) return stops[0][1].slice();
      for (var i = 1; i < stops.length; i++) {
        if (v <= stops[i][0]) {
          var a = stops[i - 1], b = stops[i], t = (v - a[0]) / (b[0] - a[0]);
          return [lerp(a[1][0], b[1][0], t), lerp(a[1][1], b[1][1], t), lerp(a[1][2], b[1][2], t), lerp(a[1][3], b[1][3], t)];
        }
      }
      return stops[stops.length - 1][1].slice();
    };
  };
  F.LAYERS = {
    precipitation: { label: "Csapadék", unit: "mm/óra", digits: 1, stops: [[0, [70, 120, 170, 0]], [0.1, [86, 130, 178, 70]], [0.5, [70, 118, 184, 120]], [1.5, [64, 96, 190, 160]], [3, [110, 88, 190, 185]], [6, [170, 84, 170, 205]], [12, [214, 90, 120, 225]]],
      legend: [0, 0.5, 1.5, 3, 6, 12], note: "Az elmúlt vagy a következő órára számított csapadékösszeg a modell rácspontjaiból interpolálva." },
    shortwave_radiation: { label: "Napsugárzás", unit: "W/m²", digits: 0, stops: [[0, [30, 36, 50, 0]], [30, [90, 80, 52, 70]], [200, [160, 130, 70, 120]], [450, [205, 165, 85, 160]], [750, [236, 205, 120, 190]]],
      legend: [0, 100, 300, 500, 700], note: "Globális horizontális sugárzás (az előző óra átlaga); ennek nagy része jut a napelemekhez." },
    cloud_cover: { label: "Felhőzet", unit: "%", digits: 0, stops: [[0, [150, 165, 180, 0]], [30, [150, 165, 180, 40]], [70, [165, 178, 192, 100]], [100, [185, 195, 205, 150]]],
      legend: [0, 25, 50, 75, 100], note: "A látóhatár felhővel fedett hányada a modell szerint." },
    temperature_2m: { label: "Hőmérséklet", unit: "°C", digits: 1, stops: [[-15, [74, 106, 168, 150]], [-5, [110, 146, 190, 130]], [5, [190, 202, 212, 95]], [15, [214, 190, 140, 120]], [25, [208, 150, 100, 150]], [35, [196, 104, 80, 175]]],
      legend: [-10, 0, 10, 20, 30], note: "2 méteres léghőmérséklet." },
    wind_speed_10m: { label: "Szél", unit: "m/s", digits: 1, stops: [[0, [120, 150, 180, 0]], [4, [140, 175, 200, 50]], [9, [196, 190, 150, 90]], [16, [214, 150, 100, 130]], [25, [200, 90, 80, 170]]],
      legend: [0, 4, 8, 12, 16], note: "10 méteres szélsebesség; a szélrészecskék a szél irányában mozognak." }
  };
  F.ramp = function (name) { var L = F.LAYERS[name]; return L ? (L.__ramp || (L.__ramp = F.makeRamp(L.stops))) : null; };
  F.cssColor = function (c) { return "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + (c[3] / 255).toFixed(2) + ")"; };
  // Szélrészecske-szín sebesség szerint (visszafogott: halványkéktől a meleg árnyalatig)
  F.windColor = function (v) {
    var s = F.__wc || (F.__wc = F.makeRamp([[0, [150, 180, 205, 140]], [5, [170, 200, 214, 175]], [9, [214, 208, 170, 205]], [14, [228, 176, 120, 230]], [20, [226, 130, 104, 245]]]));
    return s(v);
  };

  // ---------------------------------------------------------------- térképi segédek (vetület-konvergencia)
  // A Lambert-vetületben a "kelet" iránya a térképen θ = n·(λ − λ0) szöggel elfordul az x tengelytől.
  F.convergence = function (lon, D) {
    var c = D.lcc, rad = Math.PI / 180, p1 = c.phi1 * rad, p2 = c.phi2 * rad;
    var n = Math.log(Math.cos(p1) / Math.cos(p2)) / Math.log(Math.tan(Math.PI / 4 + p2 / 2) / Math.tan(Math.PI / 4 + p1 / 2));
    return n * (lon - c.lam0) * rad;
  };
  // A szélvektor (u kelet, v észak; m/s) nézetpont-sebessége (nézetpont / másodperc valós idő · tf, ahol tf a gyorsítás): [vx, vy].
  F.vbVelocity = function (u, v, lon, D, tf) {
    var th = F.convergence(lon, D), k = D.s * 0.001 * (tf || 1);       // m/s -> km/s -> nézetpont/s
    return [(u * Math.cos(th) - v * Math.sin(th)) * k, -(u * Math.sin(th) + v * Math.cos(th)) * k];
  };

  // ---------------------------------------------------------------- szélmező nézetpont-rácson (a részecskék ebből mozognak)
  // proj: {unproject(x,y)->[lat,lon]}. Kimenet: {gx, gy, cell, lat[], lon[]} – a rácspontok földrajzi helye egyszer számolódik.
  F.makeVbGrid = function (D, unproject, cell) {
    cell = cell || 20; var gx = Math.ceil(D.w / cell) + 1, gy = Math.ceil(D.h / cell) + 1, lat = new Float32Array(gx * gy), lon = new Float32Array(gx * gy);
    for (var j = 0; j < gy; j++) for (var i = 0; i < gx; i++) { var p = unproject(i * cell, j * cell); lat[j * gx + i] = p[0]; lon[j * gx + i] = p[1]; }
    return { gx: gx, gy: gy, cell: cell, lat: lat, lon: lon, vx: new Float32Array(gx * gy), vy: new Float32Array(gx * gy), sp: new Float32Array(gx * gy), ok: new Uint8Array(gx * gy) };
  };
  // A szélmező kitöltése a ti időindexnél (tf: gyorsítás). A rácson kívüli cellák "ok = 0".
  F.fillWind = function (G, VG, D, ti, tf) {
    for (var k = 0; k < VG.lat.length; k++) {
      var la = VG.lat[k], lo = VG.lon[k];
      if (!F.inGrid(G, la, lo)) { VG.ok[k] = 0; VG.vx[k] = VG.vy[k] = VG.sp[k] = 0; continue; }
      var uv = F.uv(G, ti, la, lo); if (!uv) { VG.ok[k] = 0; continue; }
      var vv = F.vbVelocity(uv[0], uv[1], lo, D, tf); VG.vx[k] = vv[0]; VG.vy[k] = vv[1]; VG.sp[k] = Math.hypot(uv[0], uv[1]); VG.ok[k] = 1;
    }
  };
  // Mintavétel a nézetpont-rácson: [vx, vy, sebesség] vagy null a mezőn kívül (bilineáris).
  F.sampleWind = function (VG, x, y, out) {
    var fx = x / VG.cell, fy = y / VG.cell; if (fx < 0 || fy < 0 || fx > VG.gx - 1.001 || fy > VG.gy - 1.001) return null;
    var i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, k = j * VG.gx + i;
    if (!(VG.ok[k] && VG.ok[k + 1] && VG.ok[k + VG.gx] && VG.ok[k + VG.gx + 1])) return null;
    var w0 = (1 - a) * (1 - b), w1 = a * (1 - b), w2 = (1 - a) * b, w3 = a * b;
    out = out || [0, 0, 0];
    out[0] = VG.vx[k] * w0 + VG.vx[k + 1] * w1 + VG.vx[k + VG.gx] * w2 + VG.vx[k + VG.gx + 1] * w3;
    out[1] = VG.vy[k] * w0 + VG.vy[k + 1] * w1 + VG.vy[k + VG.gx] * w2 + VG.vy[k + VG.gx + 1] * w3;
    out[2] = VG.sp[k] * w0 + VG.sp[k + 1] * w1 + VG.sp[k + VG.gx] * w2 + VG.sp[k + VG.gx + 1] * w3;
    return out;
  };

  // ---------------------------------------------------------------- részecskék (tiszta lépés + rajzolás)
  // Részecske: {x, y, age, life}. Egy lépés: a mezőből vett sebességgel mozog; ha kilép vagy lejár, újraszületik a látható téglalapban (vis: {x0,y0,x1,y1}).
  F.spawn = function (p, vis, rnd) {
    p.x = vis.x0 + (vis.x1 - vis.x0) * rnd(); p.y = vis.y0 + (vis.y1 - vis.y0) * rnd(); p.age = 0; p.life = 30 + Math.floor(50 * rnd()); return p;
  };
  F.step = function (p, VG, vis, rnd, dt, tmp) {
    var v = F.sampleWind(VG, p.x, p.y, tmp); p.age++;
    if (!v || p.age > p.life || p.x < vis.x0 || p.x > vis.x1 || p.y < vis.y0 || p.y > vis.y1) { p.px = null; F.spawn(p, vis, rnd); return false; }
    p.px = p.x; p.py = p.y; p.x += v[0] * dt; p.y += v[1] * dt; p.sp = v[2]; return true;
  };

  // ---------------------------------------------------------------- raszter (az SVG-be <image>-ként kerül)
  // Egyszer számolt pixel→rács megfeleltetés: w×h pixel a D.w×D.h nézetpont-területen (a mintavétel a pixel közepén).
  F.makeRaster = function (G, D, unproject, w, h) {
    var n = w * h, I = new Int32Array(n), FX = new Float32Array(n), FY = new Float32Array(n), A = new Float32Array(n);
    var sx = D.w / w, sy = D.h / h, edge = 1.0;       // a rács szélén ~1 rácslépésnyi sávban halványodik el
    for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) {
      var k = j * w + i, p = unproject((i + .5) * sx, (j + .5) * sy), la = p[0], lo = p[1];
      var c = F.cell(G, la, lo); I[k] = c.i; FX[k] = c.fx; FY[k] = c.fy;
      var dr = Math.min((G.lat0 - la) / G.dlat, (la - G.lat1) / G.dlat, (lo - G.lon0) / G.dlon, (G.lon1 - lo) / G.dlon);
      A[k] = dr <= 0 ? 0 : dr >= edge ? 1 : dr / edge;
    }
    return { w: w, h: h, I: I, FX: FX, FY: FY, A: A };
  };
  // A raszter kitöltése egy RGBA-pufferbe (Uint8ClampedArray) a name változóra a ti időindexnél.
  F.paintRaster = function (G, R, name, ti, buf) {
    var rows = G.data[name], sc = G.vars[name].scale || 1, ramp = F.ramp(name); if (!rows || !ramp) return buf;
    var t0 = Math.max(0, Math.min(G.nt - 1, Math.floor(ti))), t1 = Math.min(G.nt - 1, t0 + 1), ft = ti - t0, r0 = rows[t0], r1 = rows[t1], nx = G.nx, n = R.w * R.h;
    for (var k = 0; k < n; k++) {
      var a = R.A[k], o = k * 4; if (a <= 0) { buf[o + 3] = 0; continue; }
      var i = R.I[k], fx = R.FX[k], fy = R.FY[k], w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
      var v0 = (r0[i] || 0) * w0 + (r0[i + 1] || 0) * w1 + (r0[i + nx] || 0) * w2 + (r0[i + nx + 1] || 0) * w3, v = v0;
      if (ft > 0 && t1 !== t0) { var v1 = (r1[i] || 0) * w0 + (r1[i + 1] || 0) * w1 + (r1[i + nx] || 0) * w2 + (r1[i + nx + 1] || 0) * w3; v = v0 * (1 - ft) + v1 * ft; }
      var c = ramp(v / sc);
      buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; buf[o + 3] = c[3] * a;
    }
    return buf;
  };

  root.GFField = F;
  if (typeof module !== "undefined" && module.exports) module.exports = F;
})(typeof window !== "undefined" ? window : globalThis);
