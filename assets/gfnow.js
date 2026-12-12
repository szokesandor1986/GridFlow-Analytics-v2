/* GridFlow Analytics – kezdőképernyő (GFNow): kulcsszámok, vezénylőtábla-térkép határáramlásokkal és erőművekkel, csendes figyelő sor.
   Az adatok a GFSystem.model-ből (tesztelt: fogyasztás, termelés, határok, frekvencia) és a GFAlert.detect-ből jönnek; semmit nem találunk ki:
   ahol nincs adat, „nincs adat” áll, nem nulla. A tiszta részek (priceNow, flowGeometry, watchModel) Node-ban tesztelhetők (tests/test_gfnow.js). */
(function (root) {
  "use strict";
  var N = {};
  function tr(hu, en) { return root.GFI18n?.language === "en" ? en : hu; }
  function num(v) { return typeof v === 'number' && isFinite(v); }
  var NF0 = new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 0 });
  function f0(v) { return num(v) ? NF0.format(Math.round(v)) : "–"; }
  function f3(v) { return num(v) ? new Intl.NumberFormat("hu-HU", { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(v) : "–"; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var hm = new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  var dhm = new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  // Magyar day-ahead ár az adott pillanatra (az utolsó rácspont, amely nem későbbi). {v, ts} vagy null.
  N.priceNow = function (D, nowMs, zone) {
    zone = zone || "HU";
    var P = D && D.prices; if (!P || !P.ts || !P.zones || !P.zones[zone]) return null;
    for (var i = Math.min(P.ts.length, P.zones[zone].length) - 1; i >= 0; i--) {
      var t = Date.parse(P.ts[i]);
      if (t <= nowMs) {
        const step = P.ts.some(s => Date.parse(s) % 3600e3) ? 900e3 : 3600e3;
        return nowMs - t < step && num(P.zones[zone][i]) ? { v: P.zones[zone][i], ts: P.ts[i] } : null;
      }
    }
    return null;
  };
  // Árszín-skála: 0..1 a zónák közötti min–max szerint (egyszínű, sötétedő); null, ha nincs ár.
  N.priceScale = function (vals) {
    var a = vals.filter(num); if (!a.length) return function () { return null; };
    var lo = Math.min.apply(null, a), hi = Math.max.apply(null, a), sp = hi - lo;
    return function (v) { return num(v) ? (sp > 0 ? (v - lo) / sp : 0.5) : null; };
  };

  // Áramlási nyíl geometriája a szomszéd országhoz: belépési pont a magyar határon + kifelé mutató egységvektor. null, ha nem számolható.
  // huRings: GFMap.parsePath(GFMapData.hu); anchor: [x,y] a szomszéd címkepontja; len: a nyíl hossza nézetpontban.
  N.flowGeometry = function (huRings, anchor, len) {
    var all = []; huRings.forEach(function (r) { all = all.concat(r); });
    if (!all.length || !anchor) return null;
    var cx = 0, cy = 0; all.forEach(function (p) { cx += p[0]; cy += p[1]; }); cx /= all.length; cy /= all.length;
    var e = root.GFMap.entry(huRings, anchor[0], anchor[1], cx, cy); if (!e) return null;
    var dx = anchor[0] - e[0], dy = anchor[1] - e[1], d = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / d, uy = dy / d;
    return { entry: e, out: [e[0] + ux * len, e[1] + uy * len], u: [ux, uy] };
  };

  // A figyelő sor modellje a GFAlert.detect kimenetéből.
  N.watchModel = function (R) {
    if (!R) return { state: "nodata", lines: [], nOk: 0, nNo: 0 };
    var nOk = R.checks.filter(function (c) { return c.state === "ok"; }).length, nNo = R.checks.filter(function (c) { return c.state === "nodata"; }).length;
    return { state: R.alerts.length ? "alert" : nOk ? "calm" : "nodata", lines: R.alerts.slice(0, 3).map(function (a) { return { title: a.title, value: a.value, unit: a.unit, when: a.when, summary: a.summary, level: a.level, kind: a.kind }; }),
      n: R.alerts.length, nOk: nOk, nNo: nNo };
  };


  // Számjegyek szépen „beúsznak”: a kijelzett érték hu-HU formátumú szövegből olvasható vissza, és ugyanazzal a tizedesszámmal fut fel.
  // Csak vizuális átmenet a már lekért értékig; a végén mindig az eredeti szöveg áll, így semmilyen közbenső szám nem „adat”.
  N.parseHu = function (t) {
    var x = String(t == null ? "" : t).replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
    return /^-?\d+(\.\d+)?$/.test(x) ? { v: parseFloat(x), d: (x.split(".")[1] || "").length } : null;
  };
  N.easeOut = function (t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return 1 - Math.pow(1 - t, 3); };
  N.countUp = function (el, ms) {
    var q = el && el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild : null; if (!q) return false;
    var orig = q.nodeValue, p = N.parseHu(orig); if (!p) return false;
    var mm = root.matchMedia && root.matchMedia("(prefers-reduced-motion: no-preference)"); if (!mm || !mm.matches) return false;
    if (root.document && root.document.hidden) return false;
    var fmt = new Intl.NumberFormat("hu-HU", { minimumFractionDigits: p.d, maximumFractionDigits: p.d }), t0 = null, done = false;
    root.setTimeout(function () { done = true; q.nodeValue = orig; }, (ms || 800) + 250); // háttérlapon a rAF áll: az eredeti szöveg mindenképp visszakerül
    function step(ts) {
      if (done) return;
      if (t0 == null) t0 = ts;
      var k = (ts - t0) / (ms || 800);
      if (k >= 1) { done = true; q.nodeValue = orig; return; }
      q.nodeValue = fmt.format(p.v * N.easeOut(k));
      root.requestAnimationFrame(step);
    }
    root.requestAnimationFrame(step); return true;
  };

  // ------------------------------------------------------------------ nézet
  N.mount = function (host) {
    host._nowAbort?.abort();
    const controller = host._nowAbort = new AbortController();
    host.innerHTML = '<div class="now dash">' +
      '<header class="panel dash-top"><div class="dt-title"><h1>A magyar villamosenergia-rendszer állapota</h1><p class="now-lead">A nyilvános adatok legutóbbi közölt órája: mennyit fogyasztunk, ki termel, és merre áramlik a villamos energia a határokon.</p></div>' +
      '<div class="dt-freq" id="dtFreq" aria-live="off"></div><div class="dt-time"><p class="now-when" id="nowWhen"></p></div></header>' +
      '<dl class="now-nums dash-kpis" id="nowNums"><div><dt>Adatok betöltése…</dt><dd class="nd">–</dd></div></dl>' +
      '<details class="panel now-detail"><summary id="nowDetailTitle">Részletes rendszerállapot</summary><p id="nowDetailTime" class="now-detail-note"></p><dl id="nowDetail" class="now-detail-grid"></dl></details>' +
      '<nav class="dash-anchors" aria-label="Ugrás ezen a fejezeten belül"><a href="#nowMapBox">Térkép</a><a href="#nowSystemTitle">Termelés</a><a href="#nowDailyTitle">Napi elemzés</a><a href="#nowWatch">Figyelő</a></nav>' +
      '<div class="panel now-map dash-map" id="nowMapBox"><div class="now-map-heading"><h2>Magyarország energetikai térképe</h2><p>Erőművek · átviteli hálózat · fizikai határáramlások</p></div><div class="now-ctl" role="group" aria-label="Térképrétegek"><label><input type="checkbox" id="nlFlow" checked> Határáramlások</label><label><input type="checkbox" id="nlPlants" checked> Erőművek</label><label><input type="checkbox" id="nlGrid" checked> Átviteli hálózat</label><span class="now-ctl-h">Nagyítás: +/− gomb, dupla kattintás, Ctrl + görgő; EU gomb: Európa</span></div>' +
      '<div id="nowMap"></div><ul class="dash-chips" id="nowChips" aria-label="Határáramlások országonként" hidden></ul><div id="nowGridLg"></div><ul class="gm-legend" id="nowLegend" aria-label="Jelmagyarázat"></ul><p class="gm-key" id="nowKey"></p></div>' +
      '<section class="panel now-system-panel" aria-labelledby="nowSystemTitle"><h2 id="nowSystemTitle">A rendszer összetevői</h2><div class="dt-pano" id="dtPano"></div><details class="now-more"><summary>Termelés és beépített teljesítmény technológiánként</summary><p class="now-detail-note" id="nowMixNote"></p><div class="now-mix" id="nowMix"></div></details></section>' +
      '<section class="panel now-daily" aria-labelledby="nowDailyTitle"><h2 id="nowDailyTitle">Napon belüli teljesítmény és ár</h2><label>Nap: <select id="nowDaySelect"></select></label><p class="now-detail-note" id="nowDayNote"></p><div id="nowEnergySummary" class="now-energy-summary"></div><div id="nowGenerationSummary"></div><div id="nowDayPower"></div><div id="nowDayPrice"></div><h3>Energetikai összefüggések</h3><p class="now-detail-note" id="nowRamp"></p><div id="nowRelations"></div><div id="nowCorrelation"></div></section>' +
      '<div class="watch panel" id="nowWatch" aria-live="polite"><h2>Figyelő</h2><p>A rendkívüli jelenségek ellenőrzése…</p></div></div>';
    root.GFPlants3.shared().then(function (S) { if (!controller.signal.aborted) build(host, S, controller.signal); });
  };

  function build(host, S, signal) {
    var D = S.D, E = S.E, F = S.F, nowMs = S.nowMs;
    var m = root.GFSystem ? root.GFSystem.model({ E: E, D: D, F: F, P: S.P, nowMs: nowMs }) : null;
    var price = N.priceNow(D, nowMs);

    // ---- kulcsszámok
    var rows = [];
    function row(label, sub, val, unit) { rows.push('<div><dt>' + esc(label) + (sub ? "<small>" + esc(sub) + "</small>" : "") + '</dt><dd' + (val == null ? ' class="nd"' : "") + ">" + (val == null ? "nincs adat" : esc(val) + "<small>" + esc(unit) + "</small>") + "</dd></div>"); }
    if (m) {
      row("Fogyasztás", "mért, ENTSO-E", num(m.load) ? f0(m.load) : null, "MW");
      row("Termelés", m.genComplete ? "mért, mind a 8 csoport" : "közölt csoportok: " + m.genN + "/8; hiányzó ≠ nulla", m.genN ? f0(m.genTotal) : null, "MW");
      row(!m.netComplete ? "Közölt nettó határáramlás" : m.net < 0 ? "Nettó export" : "Nettó import", m.netComplete ? "fizikai áramlás, minden határ" : "csak a közlő határok", m.net != null ? f0(m.netComplete ? Math.abs(m.net) : m.net) : null, "MW");
    } else {
      row("Fogyasztás, termelés, import", "az ENTSO-E adatai most nem érhetők el", null, "");
    }
    row("Day-ahead ár (HU)", price ? "HUPX/ENTSO-E, " + hm.format(new Date(price.ts)) : "ENTSO-E", price ? f0(price.v) : null, "€/MWh");
    host.querySelector("#nowNums").innerHTML = rows.join("");
    // Operational values must remain exact throughout rendering; no numeric count-up.
    var when = host.querySelector("#nowWhen");
    if (m) {
      var lagH = (nowMs - Date.parse(m.ts)) / 36e5;
      when.innerHTML = "A pillanatkép órája: <b>" + esc(dhm.format(new Date(m.ts))) + "</b> (budapesti idő)." +
        (lagH > 3.5 ? ' <span class="lag">Az adat ' + Math.round(lagH) + " órával régebbi; a forrás késik.</span>" : " Az ENTSO-E a legutóbbi órát általában 1–2 órás késéssel közli.") +
        (S.demo ? ' <b>DEMO adat: szintetikus, nem valós mérés.</b>' : "");
    } else when.textContent = "";

    // ---- azonos órarácsú számított műszaki mutatók
    var detail = host.querySelector("#nowDetail"), dr = [];
    function metric(label, value, unit, note) {
      dr.push('<div><dt>' + esc(label) + '</dt><dd>' + (value == null ? 'nincs adat' : esc(value) + ' <small>' + esc(unit) + '</small>') + '</dd><p>' + esc(note) + '</p></div>');
    }
    var allBorders = m && m.netKnown === 7;
    var complete = m && m.genComplete && allBorders;
    var signed = function (v) { return num(v) ? (v > 0 ? "+" : "") + f0(v) : null; };
    metric("Határonkénti nettó behozatal összege", allBorders ? f0(m.imp) : null, "MW", "Pozitív irányú nettó határáramlások összege; 7/7 határ szükséges.");
    metric("Határonkénti nettó kivitel összege", allBorders ? f0(m.exp) : null, "MW", "Negatív irányú nettó határáramlások abszolút összege; 7/7 határ szükséges.");
    metric("Nettó import / fogyasztás", allBorders && m.load > 0 ? new Intl.NumberFormat("hu-HU",{maximumFractionDigits:1}).format(100*m.net/m.load) : null, "%", "Számított arány; negatív érték nettó exportot jelent.");
    metric("Közölt termelés / fogyasztás", m && m.genComplete && m.load > 0 ? new Intl.NumberFormat("hu-HU",{maximumFractionDigits:1}).format(100*m.genTotal/m.load) : null, "%", "Számított arány, nem önellátottsági mutató.");
    metric("Fogyasztási előrejelzés eltérése", m && num(m.load) && num(m.loadForecast) ? signed(m.load-m.loadForecast) : null, "MW", "Tényleges fogyasztás mínusz azonos órára közölt előrejelzés.");
    metric("Közölt adatok mérlegmaradéka", complete && num(m.load) && num(m.genTotal) && num(m.net) ? signed(m.load-m.genTotal-m.net) : null, "MW", "Fogyasztás − termelés − nettó import. Nem mért rendszerszintű szabályozási eltérés.");
    detail.innerHTML = dr.join("");
    host.querySelector("#nowDetailTime").textContent = m ? "Számított mutatók • " + dhm.format(new Date(m.ts)) + " (budapesti idő) • " + m.genN + "/8 termelési csoport, " + m.netKnown + "/7 határ" + (S.demo ? " • DEMO" : "") : "A számításokhoz nincs megfelelő pillanatkép.";

    // ---- fejléc-panoráma: szemléltető rajz a pillanatkép órájának termeléséből
    if(root.GFEngineering) root.GFEngineering.mount(host.querySelector(".now-system-panel"));
    if (root.GFPano) { var pn = host.querySelector("#dtPano"); root.GFPano.mount(pn, m, { when: m ? dhm.format(new Date(m.ts)) : "" }); if (root.GFQ && root.GFQ.pauseOffscreen) root.GFQ.pauseOffscreen(pn); }

    // ---- technológiai teljesítmények, azonos pillanatkép
    var mix = host.querySelector("#nowMix");
    var pct = new Intl.NumberFormat("hu-HU", {maximumFractionDigits:1});
    host.querySelector("#nowMixNote").textContent = m ? dhm.format(new Date(m.ts)) + " (budapesti idő) • " + m.genN + "/8 közölt csoport. Kihasználtság = közölt termelés / közölt beépített teljesítmény; nem rendelkezésre állás." + (S.demo ? " • DEMO" : "") : "Nincs megfelelő pillanatkép.";
    mix.innerHTML = m ? m.gen.map(function(g) {
      var cap = num(g.installed) && g.installed > 0 ? g.installed : null;
      var ratio = cap != null && num(g.mw) ? 100*g.mw/cap : null;
      var share = m.genComplete && m.genTotal > 0 && num(g.mw) ? 100*g.mw/m.genTotal : null;
      return '<article class="now-mix-item" style="--tech:var(--s-' + esc(g.key) + ',var(--brass))"><h4>' + esc(g.label) + '</h4><dl><div><dt>Termelés</dt><dd>' + (num(g.mw) ? f0(g.mw)+' MW' : 'nincs adat') + '</dd></div><div><dt>Beépített</dt><dd>' + (cap != null ? f0(cap)+' MW' : 'nincs adat') + '</dd></div><div><dt>Kihasználtság</dt><dd>' + (ratio != null ? pct.format(ratio)+' %' : 'nincs adat') + '</dd></div><div><dt>Termelési részarány</dt><dd>' + (share != null ? pct.format(share)+' %' : 'nincs adat') + '</dd></div></dl>' + (ratio != null ? '<div class="now-mix-track" aria-hidden="true"><i style="width:' + Math.max(0,Math.min(100,ratio)) + '%"></i></div>' : '') + (ratio != null && (ratio > 100 || ratio < 0) ? '<p>Az érték kívül esik a 0–100%-os tartományon; ellenőrizendő adatlefedettség.</p>' : '') + '</article>';
    }).join("") : "<p>Termelési adatok nem érhetők el.</p>";

    // ---- napi diagramok a meglévő GFDay és GFChart motorral
    var sel = host.querySelector("#nowDaySelect"), note = host.querySelector("#nowDayNote");
    if (root.GFDay && root.GFChart && E && E.hourly_ts && E.hourly_ts.length) {
      var days = root.GFDay.days(E.hourly_ts);
      days.forEach(function(day) { var opt = document.createElement("option"); opt.value = day.day; opt.textContent = day.day; sel.appendChild(opt); });
      sel.value = root.GFDay.localDate(m ? m.ts : new Date(nowMs).toISOString());
      if (!sel.value) sel.selectedIndex = days.length-1;
      function drawDay() {
        var tr=function(a,b){return root.GFI18n && root.GFI18n.language==='en'?b:a;};
        var day = root.GFDay.build(E,D,sel.value);
        var labels = day.ts.map(function(t) { return hm.format(new Date(t)); });
        var longLabel = function(i) { return dhm.format(new Date(day.ts[i])) + " / " + day.ts[i]; };
        var total = day.ts.map(function(_,i) { return root.GFDay.GROUPS.every(function(k){return num(day.gen[k][i]);}) ? day.genTotal[i] : null; });
        var series = [
          {id:"load",label:tr("Fogyasztás","Load"),values:day.load.actual,color:"#64748b"},
          {id:"forecast",label:tr("Fogyasztási előrejelzés","Load forecast"),values:day.load.forecast,color:"#94a3b8",dash:"5 4"},
          {id:"gen",label:tr("Közölt termelés (8/8)","Reported generation (8/8)"),values:total,color:"#168779"},
          {id:"net",label:tr("Nettó import (+) / export (−)","Net imports (+) / exports (−)"),values:day.netImport,color:"#CE9069"}
        ];
        var expected=0, base=Date.parse(sel.value+"T00:00:00Z");
        for(var k=-3;k<27;k++){if(root.GFDay.localDate(new Date(base+k*3600000).toISOString())===sel.value)expected++;}
        var actualCount=day.load.actual.filter(num).length;
        note.textContent = sel.value+" • "+day.n+"/"+expected+tr(" órás időpont, "," hourly slots, ")+actualCount+tr(" közölt fogyasztási érték"," reported load values")+(day.n<expected||actualCount<expected?tr(" • Részleges nap"," • Partial day"):"")+tr(" • Órás adatok • budapesti idő • hiányzó érték: megszakított görbe • ár: órás átlag"," • Hourly data • Budapest time • missing values: gaps • price: hourly average") + (S.demo ? " • DEMO" : "");
        var energy=root.GFDay.energySummary(day), eh=host.querySelector("#nowEnergySummary");
        eh.replaceChildren();
        eh.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:8px;margin:12px 0";
        [[tr("Fogyasztás","Consumption"),energy.load],[tr("Napenergia","Solar energy"),energy.solar],[tr("Szélenergia","Wind energy"),energy.wind],[tr("Nettó importórák energiája","Energy in net import hours"),energy.netImport],[tr("Nettó exportórák energiája","Energy in net export hours"),energy.netExport],[tr("Negatív árú órák","Negative-price hours"),{mwh:energy.negativePrice.valid?energy.negativePrice.n:null,n:energy.negativePrice.valid,hours:true}]].forEach(function(pair){
          var card=document.createElement("div");card.style.cssText="border:1px solid var(--grid);border-radius:8px;padding:12px;min-width:0";
          var label=document.createElement("div");label.textContent=pair[0];
          var value=document.createElement("strong");value.style.cssText="display:block;font-size:1.35rem;font-variant-numeric:tabular-nums;margin:6px 0";value.textContent=pair[1].mwh===null?"—":f0(pair[1].mwh)+(pair[1].hours?" h":" MWh");
          var coverage=document.createElement("small");coverage.textContent=pair[1].n+"/"+expected+tr(" érvényes óra"," valid hours")+(pair[1].n!==expected?tr(" · részleges"," · partial"):"");
          card.append(label,value,coverage);eh.append(card);
        });
        var mix=root.GFDay.generationSummary(day), mh=host.querySelector("#nowGenerationSummary");
        mh.replaceChildren();
        var mt=document.createElement("h3");mt.textContent=tr("Napi termelési szerkezet","Daily generation mix");mh.append(mt);
        var mn=document.createElement("p");mn.className="now-detail-note";mn.textContent=tr("Részarányok kizárólag közös, teljes termelési órákból: ","Shares based only on common complete generation hours: ")+mix.commonHours+"/"+expected+" h"+(mix.commonTotal===null?"":" · "+f0(mix.commonTotal)+" MWh")+(S.demo?" · DEMO":"");mh.append(mn);
        var names={nuclear:tr("Atomenergia","Nuclear"),gas:tr("Földgáz","Gas"),coal:tr("Szén","Coal"),solar:tr("Napenergia","Solar"),wind:tr("Szélenergia","Wind"),bio:tr("Bioenergia","Bioenergy"),hydro:tr("Vízenergia","Hydro"),other:tr("Egyéb","Other")};
        var colors={nuclear:"#8170B0",gas:"#CE9069",coal:"#84909d",solar:"#D8B15F",wind:"#76B9CA",bio:"#168779",hydro:"#4989C3",other:"#a0a0a0"};
        var strip=document.createElement("div");strip.style.cssText="display:flex;height:14px;border-radius:4px;overflow:hidden;margin:12px 0;background:var(--grid)";
        strip.setAttribute("aria-hidden","true");mh.append(strip);
        root.GFDay.GROUPS.forEach(function(g){var q=mix.by[g];if(q.share>0){var seg=document.createElement("span");seg.style.cssText="width:"+q.share+"%;background:"+colors[g];strip.append(seg);}});
        var grid=document.createElement("div");grid.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:8px";mh.append(grid);
        root.GFDay.GROUPS.forEach(function(g){
          var q=mix.by[g],row=document.createElement("div");row.style.cssText="padding:8px 10px;border-inline-start:3px solid "+colors[g];
          var name=document.createElement("strong");name.textContent=names[g];
          var value=document.createElement("div");value.textContent=(q.mwh===null?"—":f0(q.mwh)+" MWh")+" · "+q.n+"/"+expected+" h";
          var share=document.createElement("small");share.textContent=tr("Közös órák részaránya: ","Share in common hours: ")+(q.share===null?"—":q.share.toLocaleString(root.GFI18n&&root.GFI18n.language==="en"?"en-GB":"hu-HU",{maximumFractionDigits:1})+"%");
          row.append(name,value,share);grid.append(row);
        });
        var extrema=document.createElement("p");extrema.className="now-detail-note";extrema.textContent=mix.peak?tr("Közölt órás fogyasztás maximuma: ","Maximum reported hourly load: ")+f0(mix.peak.mw)+" MW ("+dhm.format(new Date(mix.peak.ts))+" / "+mix.peak.ts+"); "+tr("minimuma: ","minimum: ")+f0(mix.low.mw)+" MW ("+dhm.format(new Date(mix.low.ts))+" / "+mix.low.ts+") · "+mix.loadHours+"/"+expected+" h":tr("Nincs közölt fogyasztási érték.","No reported load values.");mh.append(extrema);
        root.GFChart.line(host.querySelector("#nowDayPower"),{exportLabel:sel.value+(S.demo?" · DEMO":""),labels:labels,longLabel:longLabel,series:series,unit:"MW",title:tr("Teljesítmény","Power"),height:300,zero:true});
        root.GFChart.line(host.querySelector("#nowDayPrice"),{exportLabel:sel.value+(S.demo?" · DEMO":""),labels:labels,longLabel:longLabel,series:[{id:"price",label:tr("Day-ahead ár (HU)","Day-ahead price (HU)"),values:day.price,color:"#8170B0"}],unit:"€/MWh",title:tr("Villamosenergia-ár","Electricity price"),height:190,zero:true,dec:2});
        var actualNL = day.nl.values.map(function(v,i){return day.nl.src[i]==="measured"?v:null;});
        var forecastNL = day.nl.values.map(function(v,i){return day.nl.src[i]==="forecast"?v:null;});
        var ramp = day.ramp;
        host.querySelector("#nowRamp").textContent = ramp ? (ramp.delta>0?tr("Legnagyobb háromórás nettóterhelés-emelkedés","Largest three-hour net load increase"):tr("Nincs pozitív háromórás rámpa; legnagyobb változás","No positive three-hour ramp; largest change"))+tr(" (14–22 óra): "," (14:00–22:00): ") + f0(ramp.delta) + " MW; " + f0(ramp.avg) + " MW/h; " + labels[ramp.from] + "–" + labels[ramp.to] + (ramp.quality==="forecast"?tr(" (előrejelzést is tartalmaz)"," (includes forecasts)"):tr(" (közölt adatokból számítva)"," (calculated from reported data)")) : tr("Az esti rámpához nincs elegendő adat.","Insufficient data for the evening ramp.");
        root.GFChart.line(host.querySelector("#nowRelations"),{exportLabel:sel.value+(S.demo?" · DEMO":""),labels:labels,longLabel:longLabel,unit:"MW",height:280,zero:true,title:tr("Nettó terhelés és termelési válasz","Net load and generation response"),series:[
          {id:"nl",label:tr("Nettó terhelés (fogyasztás − nap − szél)","Net load (load − solar − wind)"),values:actualNL,color:"#64748b"},
          {id:"nlf",label:tr("Nettó terhelés – előrejelzett","Net load – forecast"),values:forecastNL,color:"#94a3b8",dash:"5 4"},
          {id:"gas",label:tr("Földgáztüzelésű termelés","Gas-fired generation"),values:day.gen.gas,color:"#168779"},
          {id:"solar",label:tr("Napenergia","Solar generation"),values:day.gen.solar,color:"#D8B15F"},
          {id:"wind",label:tr("Szélenergia","Wind generation"),values:day.gen.wind,color:"#76B9CA"}]});
        var pairs=day.ts.map(function(t,i){return {x:day.gen.solar[i],y:day.price[i],label:longLabel(i)};}).filter(function(p){return typeof p.x==="number"&&isFinite(p.x)&&typeof p.y==="number"&&isFinite(p.y);});
        var ch=host.querySelector("#nowCorrelation");
        if (ch.firstElementChild?.nextElementSibling) root.GFChart.destroy(ch.firstElementChild.nextElementSibling);
        ch.textContent="";
        var summary=document.createElement("p"); summary.className="now-detail-note"; summary.textContent=tr("Napenergia és órás day-ahead ár: ","Solar generation and hourly day-ahead price: ")+pairs.length+tr(" közös adatpont. "," paired observations. ")+(pairs.length<12?tr("Kevés adatpont; nem reprezentatív. ","Few observations; not representative. "):"")+tr("Együttjárás, nem oksági bizonyíték.","Association, not evidence of causation."); ch.appendChild(summary);
        if(pairs.length>=3){var plot=document.createElement("div");ch.appendChild(plot);root.GFChart.scatter(plot,{points:pairs,xLabel:tr("Napenergia","Solar generation"),xUnit:"MW",yLabel:tr("Day-ahead ár","Day-ahead price"),yUnit:"€/MWh",title:tr("Napenergia és ár","Solar generation and price"),minCorrelationPoints:12,height:240});}
      }
      sel.addEventListener("change",drawDay); document.addEventListener("gf-language",drawDay,{signal}); drawDay();
    } else { sel.disabled=true; note.textContent="A napi idősor nem érhető el."; }

    // ---- fejléc élő sora
    var hl = document.getElementById("hdrLive");
    if (hl) hl.innerHTML = (m && m.freq ? 'Frekvencia <b>' + f3(m.freq.hz) + " Hz</b>" : "") + (m ? '<span class="hl-t">Adat: <b>' + esc(hm.format(new Date(m.ts))) + "</b></span>" : "");

    // ---- frekvencia: nagy szám, állapotszöveg és az utolsó órák vonala (percátlagok)
    var dtf = host.querySelector("#dtFreq");
    if (dtf) {
      var mn = F && F.minute && F.minute.mean, vals = [];
      if (mn) for (var qi = Math.max(0, mn.length - 240); qi < mn.length; qi++) if (num(mn[qi])) vals.push(mn[qi]);
      var hz = m && m.freq ? m.freq.hz : null, dev = hz != null ? hz - 50 : null;
      var stTxt = hz == null ? "nincs adat" : Math.abs(dev) <= 0.05 ? "normál sávban" : dev > 0 ? "a normál sáv fölött" : "a normál sáv alatt";
      var sv = "";
      if (vals.length > 3) {
        var lo = Math.min(50 - 0.1, Math.min.apply(null, vals)), hi = Math.max(50 + 0.1, Math.max.apply(null, vals)), W2 = 520, H2 = 44;
        var pts = vals.map(function (v, i) { return (i * W2 / (vals.length - 1)).toFixed(1) + "," + (H2 - 3 - (v - lo) / (hi - lo) * (H2 - 6)).toFixed(1); }).join(" ");
        var y50 = (H2 - 3 - (50 - lo) / (hi - lo) * (H2 - 6)).toFixed(1);
        sv = '<svg class="dt-spark" viewBox="0 0 ' + W2 + " " + H2 + '" preserveAspectRatio="none" role="img" aria-label="A hálózati frekvencia percátlaga az elmúlt ' + Math.round(vals.length / 60) + ' órában"><line x1="0" x2="' + W2 + '" y1="' + y50 + '" y2="' + y50 + '" class="z" vector-effect="non-scaling-stroke"/><polyline points="' + pts + '" vector-effect="non-scaling-stroke"/></svg>';
      }
      dtf.innerHTML = '<div class="dt-fh"><span class="dt-fv' + (hz == null ? " nd" : "") + '">' + (hz != null ? f3(hz) : "–") + '</span><span class="dt-fu">Hz</span><span class="dt-fs' + (hz != null && Math.abs(dev) > 0.05 ? " warn" : "") + '">' + esc(stTxt) + '</span></div>' + sv +
        '<p class="dt-fl">Frekvencia: a hálózat szívverése; 50 Hz körül kell maradnia (normál sáv ±50 mHz). Vonal: az utolsó órák percátlaga.</p>';
    }

    // ---- térkép
    var mapHost = host.querySelector("#nowMap");
    var map = root.GFMap.create(mapHost, { label: "Magyarország és Európa térképe határáramlásokkal, erőművekkel és az átviteli hálózattal", cities: "major", world: true });
    if (!map) return;
    var Dm = root.GFMapData;
    var named = [], networkModes = null, mp = [];
    function openPlant(id){ if(root.GFSpa && GFSpa.ensure) GFSpa.ensure("eromuvek"); root.GFPlants3.requestSelect(id); var t=document.getElementById("eromuvek"); if(t)t.scrollIntoView({behavior:"smooth",block:"start"}); }
    function nameLabels(show) { Array.prototype.forEach.call(map.svg.querySelectorAll(".gm-cn"), function (n) { n.style.display = show || named.indexOf(n.getAttribute("data-c")) < 0 ? "" : "none"; }); }
    function drawFlows() {
      map.clear("flows"); map.clearFixed(); named = []; var cards = [], chips = [], chipBox = host.querySelector("#nowChips");
      if (!m) { return; }
      m.borders.forEach(function (b) {
        var c = Dm.countries[b.code]; if (!c || c.lx == null || b.net == null) return;
        var g = N.flowGeometry(map.hu, [c.lx, c.ly], 46); if (!g) return;
        var imp = b.net >= 0, mw = Math.abs(b.net), a = imp ? g.out : g.entry, z = imp ? g.entry : g.out;
        var sw = root.GFSystem.strokeWidth(mw) || 1.5, sp = root.GFMap.flowSpeed(mw);
        var p = map.el("path", { d: "M" + a[0].toFixed(1) + "," + a[1].toFixed(1) + "L" + z[0].toFixed(1) + "," + z[1].toFixed(1), class: "gm-flow" + (imp ? "" : " gm-ex") + (sp ? "" : " gm-still"),
          "vector-effect": "non-scaling-stroke", style: "stroke-width:" + sw.toFixed(1) + "px" + (sp ? ";--d:" + sp.toFixed(2) + "s" : "") }, map.layers.flows);
        p.setAttribute("aria-hidden", "true");
        var ang = Math.atan2(z[1] - a[1], z[0] - a[0]) * 180 / Math.PI;
        var hg = map.el("g", { transform: "translate(" + z[0].toFixed(1) + "," + z[1].toFixed(1) + ") rotate(" + ang.toFixed(1) + ")" }, map.layers.flows);
        var hi = map.el("g", {}, hg); map.addFixed(hi);
        map.el("path", { d: "M0,0L-" + (6 + sw * .6).toFixed(1) + "," + (3.4 + sw * .35).toFixed(1) + "L-" + (6 + sw * .6).toFixed(1) + ",-" + (3.4 + sw * .35).toFixed(1) + "Z", class: "gm-head" + (imp ? "" : " gm-ex") }, hi);
        // kiemelt kártya a nyíl külső végén (ország, irány, MW): képpontméretű, a térkép szélén belül tartva, a nagyítógombok alá nem kerülhet
        var narrow = mapHost.clientWidth < 560, cur = map.pxScale(), pad = 6;
        var nm = c.name || b.code, cw = Math.max(nm.length * 8.6 + 26, 112), ch = 62, hw = cw / 2 * cur, hh = ch / 2 * cur;
        var ux = g.u[0], uy = g.u[1], tt = Math.min(Math.abs(ux) < 1e-3 ? 1e9 : hw / Math.abs(ux), Math.abs(uy) < 1e-3 ? 1e9 : hh / Math.abs(uy));
        var cx = g.out[0] + ux * (tt + 9 * cur), cy = g.out[1] + uy * (tt + 9 * cur);
        // keskeny képernyőn a kis térképet nem takarjuk kártyákkal: az országonkénti értékek a térkép alatti sorban állnak
        if (narrow) chips.push({ nm: nm, imp: imp, mw: mw });
        else { cards.push({ cx: cx, cy: cy, hw: hw, hh: hh, cw: cw, ch: ch, nm: nm, imp: imp, mw: mw, cur: cur, pad: pad }); named.push(b.code); }
      });
      placeCards(cards);
      cards.forEach(drawCard);
      chipBox.hidden = !chips.length || !host.querySelector("#nlFlow").checked;
      chipBox.innerHTML = chips.sort(function (a, b) { return b.mw - a.mw; }).map(function (k) { return '<li class="' + (k.imp ? "ci" : "ce") + '"><span class="cn">' + esc(k.nm) + '</span><span class="cd">' + (k.imp ? "import" : "export") + '</span><span class="cv">' + f0(k.mw) + ' <small>MW</small></span></li>'; }).join("");
    }
    // a kártyák ne takarják egymást: egyszerű kölcsönös eltolás, majd a térkép szélén belülre és a nagyítógombok mellé igazítás
    function clampCard(k) {
      var cur = k.cur, pad = k.pad;
      k.cx = Math.max(pad + k.hw, Math.min(Dm.w - pad - k.hw, k.cx)); k.cy = Math.max(pad + k.hh, Math.min(Dm.h - pad - k.hh, k.cy));
      if (k.cx + k.hw > Dm.w - 50 * cur && k.cy - k.hh < 184 * cur) k.cx = Dm.w - 50 * cur - k.hw;
    }
    function placeCards(list) {
      list.forEach(clampCard);
      for (var it = 0; it < 40; it++) {
        var moved = false;
        for (var i = 0; i < list.length; i++) for (var j = i + 1; j < list.length; j++) {
          var A = list[i], B = list[j], gap = 4 * A.cur, ox = A.hw + B.hw + gap - Math.abs(A.cx - B.cx), oy = A.hh + B.hh + gap - Math.abs(A.cy - B.cy);
          if (ox > 0 && oy > 0) {
            moved = true;
            if (oy <= ox) { var d = oy / 2 + .5; if (A.cy <= B.cy) { A.cy -= d; B.cy += d; } else { A.cy += d; B.cy -= d; } }
            else { var e = ox / 2 + .5; if (A.cx <= B.cx) { A.cx -= e; B.cx += e; } else { A.cx += e; B.cx -= e; } }
          }
        }
        list.forEach(clampCard);
        if (!moved) break;
      }
    }
    function drawCard(k) {
      var lg = map.el("g", { transform: "translate(" + k.cx.toFixed(1) + "," + k.cy.toFixed(1) + ")" }, map.layers.flows), li = map.el("g", { class: "gm-card " + (k.imp ? "gm-ci" : "gm-ce") }, lg); map.addFixed(li);
      var cw = k.cw, ch = k.ch;
      map.el("rect", { x: -cw / 2, y: -ch / 2, width: cw, height: ch, rx: 2, class: "gm-cd-bg" }, li);
      map.el("rect", { x: -cw / 2, y: -ch / 2, width: 3, height: ch, class: "gm-cd-bar" }, li);
      var t0 = map.el("text", { x: -cw / 2 + 12, y: -ch / 2 + 16, class: "gm-cd-n" }, li); t0.textContent = k.nm;
      var t1 = map.el("text", { x: -cw / 2 + 12, y: -ch / 2 + 30, class: "gm-cd-d" }, li); t1.textContent = k.imp ? "import" : "export";
      var t2 = map.el("text", { x: -cw / 2 + 12, y: ch / 2 - 9, class: "gm-cd-v" }, li); t2.textContent = f0(k.mw);
      var t3 = map.el("tspan", { dx: 4, class: "gm-cd-u" }, t2); t3.textContent = "MW";
    }
    drawFlows(); nameLabels(false);
    var rt = null; signal.addEventListener("abort", () => map.destroy(), {once:true});
    if (root.ResizeObserver) {
      const observer = new ResizeObserver(function () { clearTimeout(rt); rt = setTimeout(function () { drawFlows(); nameLabels(!host.querySelector("#nlFlow").checked); }, 160); });
      observer.observe(mapHost);
      signal.addEventListener("abort", () => { observer.disconnect(); clearTimeout(rt); }, {once:true});
    }

    // erőművek a térképen (állapottal), kattintásra az Erőművek szakasz nyílik
    if (S.P && S.P.plants) {
      var R = root.GFPlants3.states(S.P, E, nowMs), ST = R.states;
      var OM = root.GFOutage ? root.GFOutage.markers(E, S.X, nowMs, S.P.plants, root.GFPlants && root.GFPlants.matchName) : {};
      mp = S.P.plants.map(function (p) { var o = {}; for (var k in p) o[k] = p[k]; o.st = ST[p.id]; var st = ST[p.id] || {}; o.out = OM[p.id] || null;
        o.label = root.GFPlants3.mapText(o).join(". ");
        return o;
      });
      map.setPlants(mp, {
        onSelect: function(id){ if(networkModes) networkModes.plant(id); else openPlant(id); },
        tipHTML: root.GFPlants3.tipHTML
      });
      document.addEventListener("gf-language", () => root.GFPlants3.refreshLabels(map,mp), {signal});
      host.querySelector("#nowLegend").innerHTML = S.P.kinds.map(function (k) { return '<li class="pv-k-' + k.k + '" style="--kc:var(' + root.GFMap.KIND_VAR[k.k] + ')"><svg viewBox="-9 -9 18 18" aria-hidden="true"><path d="' + root.GFMap.shapePath(k.k, 6) + '" fill="var(--kc)"/></svg>' + esc(k.l) + "</li>"; }).join("");
    }
    host.querySelector("#nowKey").innerHTML = '<span class="txt">A szaggatott nyíl a fizikai határáramlás összege országonként (nem az egyes távvezetékeket mutatja): <b class="k-imp">narancs = behozatal</b>, <b class="k-exp">zöldeskék = kivitel</b>; a vastagság a MW értékkel nő, a nyíl az energia irányába mozog.</span><span>Az erőműjel kitöltése: teli, gyűrűs = termel; üres = 0 MW; halvány = nincs élő mérés. Pulzáló gyűrű: bejelentett kiesés (narancs: nem tervezett, kék: tervezett).</span>';
    // átviteli hálózat: feszültségszintenként külön szín; a nagyítás Európáig tart (EU gomb)
    var lg = host.querySelector("#nowGridLg"); lg.innerHTML = root.GFMap.gridLegendHTML(); root.GFMap.bindGridLegend(map, lg.querySelector("ul"));
    Promise.resolve(map.setGrid(true)).then(function(){ if(signal.aborted) return; if(root.GFNetworkInspector) root.GFNetworkInspector.mount(host.querySelector("#nowMapBox"),map,signal); if(root.GFNetworkModes) networkModes=root.GFNetworkModes.mount(host.querySelector("#nowMapBox"),map,m,mp,openPlant,signal,S); });
    host.querySelector("#nlGrid").addEventListener("change", function (e) { map.setGrid(e.target.checked); lg.hidden = !e.target.checked; });
    host.querySelector("#nlFlow").addEventListener("change", function (e) { map.layers.flows.style.display = e.target.checked ? "" : "none"; nameLabels(!e.target.checked); var chips=host.querySelector("#nowChips"); chips.hidden=!e.target.checked || !chips.children.length; });
    host.querySelector("#nlPlants").addEventListener("change", function (e) { map.layers.plants.style.display = e.target.checked ? "" : "none"; });

    // ---- figyelő sor
    var wEl = host.querySelector("#nowWatch");
    wEl.innerHTML = '<h2>Figyelő</h2><div class="watch-summary"></div>' +
      '<details><summary>A jelzés részletei és a küszöbök</summary><div class="mod" data-notitle data-src="figyelo.html"></div></details>';
    function watch() {
      let report = null;
      try {
        if (root.GFAlert && (D || E || F || S.X))
          report = root.GFAlert.detect({D, E, F, H:S.H, X:S.X, nowMs});
      } catch (error) { console.warn("GFAlert", error); }
      const w = N.watchModel(report);
      const html = [];
      if (w.state === "nodata") {
        html.push(tr("Nincs elegendő friss adat az ellenőrzéshez. A rendszer állapota nem ítélhető meg.",
          "Insufficient recent data for the checks. System conditions are unknown."));
      } else if (w.state === "calm") {
        html.push('<span class="w-mark" aria-hidden="true"></span>' +
          tr("Az ellenőrzött mutatóknál nincs jelzés.", "No alerts among the indicators checked."));
      } else {
        for (const l of w.lines) {
          const value = num(l.value) ? new Intl.NumberFormat(root.GFI18n?.locale() || "hu-HU",
            {maximumFractionDigits:l.unit === "Hz" ? 3 : 2}).format(l.value) + " " + l.unit : "";
          html.push('<span class="w-mark w-a" aria-hidden="true"></span><b>' + esc(l.title) + "</b>: " +
            esc(value) + ", " + esc(l.when) + ". " + esc(l.summary));
        }
        if (w.n > w.lines.length) html.push(tr("További jelzések: ", "Additional alerts: ") + (w.n - w.lines.length));
      }
      if (report) html.push(tr("Rendben: ", "Within thresholds: ") + w.nOk +
        tr(" · Friss adat nélkül: ", " · No recent data: ") + w.nNo);
      wEl.querySelector(".watch-summary").innerHTML = html.map(t => "<p>" + t + "</p>").join("");
    }
    document.addEventListener("gf-language", watch, {signal});
    watch();
    if (root.GFSpa && GFSpa.lazy) GFSpa.lazy(wEl);
  }

  // Szomszédos zónák day-ahead ára: térkép (az ország színe az ár) és mellette a rangsor, ami egyben a táblázatnézet.
  N.mountPrices = function (host) {
    host.innerHTML = '<p class="hint">Az árak betöltése…</p>';
    root.GFPlants3.shared().then(function (S) {
      var D = S.D, nowMs = S.nowMs, zones = ["HU", "AT", "SK", "RO", "HR", "SI"], names = { HU: "Magyarország", AT: "Ausztria", SK: "Szlovákia", RO: "Románia", HR: "Horvátország", SI: "Szlovénia" };
      var vals = {}; zones.forEach(function (z) { vals[z] = N.priceNow(D, nowMs, z); });
      if (!zones.some(function (z) { return vals[z]; })) { host.innerHTML = '<p class="hint">A zónaárak most nem érhetők el.</p>'; return; }
      var sc = N.priceScale(zones.map(function (z) { return vals[z] && vals[z].v; }));
      var ranked = zones.slice().sort(function (a, b) { return (vals[b] ? vals[b].v : -1e9) - (vals[a] ? vals[a].v : -1e9); });
      var when = vals.HU ? vals.HU.ts : (zones.map(function (z) { return vals[z] && vals[z].ts; }).filter(Boolean)[0]);
      host.innerHTML = '<div class="pr-wrap"><div class="pr-map" id="prMap"></div><div class="pr-side"><ol class="pr-list">' +
        ranked.map(function (z) {
          var t = sc(vals[z] && vals[z].v);
          return '<li class="' + (z === "HU" ? "pr-hu" : "") + '"><span class="pn">' + esc(names[z]) + '</span><span class="pv">' + (vals[z] ? f0(vals[z].v) + "<small>€/MWh</small>" : "nincs adat") + "</span>" +
            '<span class="pb" aria-hidden="true"><i style="width:' + (t == null ? 0 : Math.round(8 + 92 * t)) + '%"></i></span></li>';
        }).join("") + "</ol>" +
        '<p class="pr-note">Day-ahead ár: a másnapi piacon egy órára előre kialkudott ár; ez nem a mai tényleges költség. Időpont: ' + (when ? esc(dhm.format(new Date(when))) + " (budapesti idő)" : "–") + ". Forrás: ENTSO-E Transparency Platform." +
        " A színt és a sávot a hat zóna legolcsóbbja és legdrágábbja közé skálázzuk, ezért csak a zónák egymáshoz mért helyzetét mutatják." + (S.demo ? " <b>DEMO adat.</b>" : "") + "</p></div></div>";
      var map = root.GFMap.create(host.querySelector("#prMap"), { label: "Day-ahead zónaárak Magyarország és a szomszédai szerint", cities: false, counties: false, rivers: false });
      if (!map) return;
      var Dm = root.GFMapData;
      zones.forEach(function (z) {
        var t = sc(vals[z] && vals[z].v), p = map.svg.querySelector('[data-c="' + z + '"]');
        if (p && t != null) { p.style.fill = "color-mix(in srgb, var(--s-price) " + Math.round(8 + 46 * t) + "%, var(--gm-nb))"; p.style.fillOpacity = "1"; }
        var a = z === "HU" ? null : (Dm.countries[z] && [Dm.countries[z].lx, Dm.countries[z].ly]);
        if (!a) { var all = []; map.hu.forEach(function (r) { all = all.concat(r); }); var cx = 0, cy = 0; all.forEach(function (q) { cx += q[0]; cy += q[1]; }); a = [cx / all.length, cy / all.length]; }
        var g = map.el("g", { transform: "translate(" + a[0].toFixed(1) + "," + a[1].toFixed(1) + ")" }, map.layers.flows), gi = map.el("g", {}, g); map.addFixed(gi);
        var t1 = map.el("text", { x: 0, y: 0, class: "gm-fl-t", "text-anchor": "middle", style: "font:600 " + (z === "HU" ? 28 : 19) + "px var(--serif-gf)" }, gi);
        t1.textContent = vals[z] ? f0(vals[z].v) : "–";
        var t2 = map.el("text", { x: 0, y: z === "HU" ? 18 : 14, class: "gm-fl-s", "text-anchor": "middle" }, gi); t2.textContent = names[z];
      });
      Array.prototype.forEach.call(map.svg.querySelectorAll(".gm-cn"), function (n) { n.style.display = "none"; });
    });
  };

  root.GFNow = N;
  if (typeof module !== "undefined" && module.exports) module.exports = N;
})(typeof window !== "undefined" ? window : globalThis);
/* A sémarajz csak az Erőművek fejezetben van (elég egyszer). */
