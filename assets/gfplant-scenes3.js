/* GridFlow – további erőművi sémák (GFPlantScenes): naperőmű, szélerőmű, akkumulátoros tároló, biomassza- és biogázerőmű.
   Ugyanaz a motor (GFPlant) és ugyanaz az egyféle mozgás, mint a többi sémánál: áramló közegek (pl-run) és forgó gépek (ex-spin).
   Elvi sémák, nem egy konkrét erőmű rajzai; az adatlapok „jellemző” értékei nagyságrendek, a csúszkás számítás szemléltető.
   A jelenetek tiszta függvények (tests/test_gfplant.js ellenőrzi őket). */
(function (root) {
  "use strict";
  var P = root.GFPlant || (typeof require !== "undefined" ? require("./gfplant.js") : null);
  var SC = root.GFPlantScenes;
  if (!P || !SC) return;
  var T = P.t, PIPE = P.pipe, PART = P.part, SYM = P.sym, R = P.rect, LN = P.line, WIRE = P.wire, G = P.g, nf = P.nf, POLY = P.poly;
  var J = "jellemző";

  function B(id, x, y, w, h, label, sub, deco, layers) {
    return PART(id, [x, y, w, h], R(x, y, w, h, "pl-eq", 6) + (deco || "") + T(x + w / 2, y + h - (sub ? 22 : 10), label, "b") + (sub ? T(x + w / 2, y + h - 8, sub, "mu xs") : ""), layers);
  }
  function arrow(x, y) { return G("el", '<path class="pl-arr" d="M' + x + " " + y + ' l-10 -5 v10 z"/>'); }
  function secsOf(v, lo, hi, a, b) { var t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return +(a + (b - a) * t).toFixed(2); }

  // ============================================================ fizika (szemléltető számítások)
  SC.physics = SC.physics || {};
  // Napelem: P_DC = P_n · (G/1000) · (1 − 0,0035·(T−25)) · 0,96 (egyéb veszteségek), P_AC = 0,98 · P_DC.
  SC.physics.pv = function (Pn, G, Tm) {
    var rel = (G / 1000) * Math.max(0, 1 - 0.0035 * (Tm - 25)), dc = Pn * rel * 0.96, ac = dc * 0.98;
    return { dc: dc, ac: ac, tempPct: -0.35 * (Tm - 25), relAC: Pn > 0 ? 100 * ac / Pn : 0 };
  };
  // Szélturbina: a rotorkörön áthaladó szél teljesítménye 0,5·ρ·A·v³; a villamos teljesítmény szemléltető teljesítménygörbéből
  // (bekapcsolás 3 m/s, névleges 12 m/s, lekapcsolás 25 m/s); a rotor fordulatszáma λ = 7 gyorsjárási tényezőből, legfeljebb 18 1/min.
  SC.physics.wind = function (v, Pn, D) {
    var vci = 3, vr = 12, vco = 25, A = Math.PI * D * D / 4, pw = 0.5 * 1.225 * A * v * v * v / 1e6, el;
    if (v < vci || v >= vco) el = 0; else if (v >= vr) el = Pn; else el = Pn * (v * v * v - vci * vci * vci) / (vr * vr * vr - vci * vci * vci);
    var rpm = (v < vci || v >= vco) ? 0 : Math.min(18, 60 * 7 * v / (Math.PI * D));
    return { avail: pw, el: el, cp: pw > 0 ? el / pw : 0, rpm: rpm };
  };
  // Akkumulátoros tároló: P > 0 betáplál, P < 0 tölt; a körfolyamat (hálózat – akkumulátor – hálózat) hatásfoka η.
  SC.physics.storage = function (P_, t, eta) {
    var e = Math.abs(P_) * t;
    return { mode: P_ > 0 ? "betáplál" : P_ < 0 ? "tölt" : "készenlét", e: e, back: e * eta, loss: e * (1 - eta) };
  };
  // Biomassza-tüzelésű fűtőerőmű (gőzciklus): P_el = η·F, P_hő = h·F; tüzelőanyag t/h = F·3,6 / H_a (H_a = 10 MJ/kg, jellemző).
  SC.physics.biosteam = function (F, etaPct, heatPct) {
    var el = F * etaPct / 100, heat = F * heatPct / 100;
    return { el: el, heat: heat, loss: F - el - heat, tph: F * 3.6 / 10, total: (el + heat) / F };
  };
  // Biogáz-gázmotor: P_tüzelő = V · x_CH4 · 35,8 MJ/m³ (a metán alsó fűtőértéke normál köbméterenként); P_el = η·P_tüzelő; hő ≈ 45 % (becslés).
  SC.physics.biogas = function (V, ch4Pct, etaPct) {
    var Pf = V / 3600 * (ch4Pct / 100) * 35.8 * 1000, el = Pf * etaPct / 100;
    return { fuel: Pf, el: el, heat: Pf * 0.45, kwh: el };
  };

  // ============================================================ 1. NAPERŐMŰ
  var PV_PARTS = {
    modules: { name: "Napelem-modulok", group: "Napelemmező", role: "A fény fotovoltaikus hatással egyenfeszültséget hoz létre a félvezető cellákban. A modul teljesítménye a besugárzással arányos, a cellahőmérséklet emelkedésével pedig csökken. Éjszaka nincs termelés, felhős időben a diffúz fény miatt a névleges teljesítmény töredéke adódik.", params: [["Modul teljesítménye (szabványos körülményeken)", "kb. 400 és 600 W között", J], ["Teljesítmény-hőmérsékleti tényező", "kb. −0,35 %/K", J]], links: ["structure", "dccable"] },
    structure: { name: "Tartószerkezet (rögzített vagy követős)", group: "Napelemmező", role: "A modulokat a megfelelő dőlésszögben tartja. A követős (tracker) szerkezet a nap járását követve több energiát nyer, de mozgó alkatrészt és karbantartást jelent. A szerkezetet földeléssel és villámvédelemmel látják el.", params: [["Dőlésszög (rögzített, Magyarország)", "kb. 25 és 35°", J]], links: ["modules"] },
    dccable: { name: "Egyenáramú kábelezés (stringek)", group: "Egyenáramú oldal", role: "A sorba kötött modulok (string) egyenfeszültségű kábelekkel csatlakoznak az elosztókhoz. Az egyenáramú ív nem alszik el magától, ezért a csatlakozókat és a kábelezést különös gonddal készítik, és ívvédelmet is alkalmazhatnak.", params: [["Rendszerfeszültség (egyenfeszültség)", "legfeljebb 1500 V", J]], links: ["modules", "combiner"] },
    combiner: { name: "Egyenáramú elosztó (string box)", group: "Egyenáramú oldal", role: "Több string kábelét fogja össze, és biztosítóval, szakaszolóval, valamint túlfeszültség-védelemmel látja el. A stringáramok mérésével a hibás vagy beárnyékolt stringek felismerhetők.", params: [["Stringek száma elosztónként", "kb. 8 és 24 között", J]], links: ["dccable", "inverter"] },
    inverter: { name: "Inverter (DC/AC átalakító)", group: "Váltakozó áramú oldal", role: "Az egyenfeszültséget hálózati frekvenciájú váltakozó feszültséggé alakítja, és a hálózathoz szinkronizálja. A maximális teljesítménypont követésével mindig a pillanatnyi besugárzás szerinti legnagyobb teljesítményt veszi ki. Hálózati zavarnál a szabályok szerint leold.", params: [["Hatásfok", "kb. 97 és 99 % között", J], ["Kimeneti feszültség", "kb. 0,4 és 0,8 kV között", J]], links: ["combiner", "mvtrafo"] },
    mvtrafo: { name: "Középfeszültségű transzformátor", group: "Váltakozó áramú oldal", role: "Az inverter kimeneti feszültségét a gyűjtőhálózat középfeszültségű szintjére emeli. Az inverterek és a transzformátorok gyakran közös, előregyártott konténerben vannak (inverterállomás).", params: [["Átalakítás", "0,4 vagy 0,8 kV / 20 kV", J]], links: ["inverter", "mvswitch"] },
    mvswitch: { name: "Középfeszültségű kapcsolóberendezés", group: "Váltakozó áramú oldal", role: "A transzformátorok és a gyűjtővezetékek megszakítókkal védett csatlakozási pontja. A védelem a zárlatot és a hálózati hibákat leoldással szünteti meg, a mérés pedig a betáplált energiát regisztrálja.", params: [["Feszültségszint", "20 kV", J]], links: ["mvtrafo", "grid"] },
    grid: { name: "Hálózati csatlakozási pont", group: "Villamos kivezetés", role: "Az erőmű a elosztóhálózathoz vagy az átviteli hálózat alállomásához kapcsolódik. A hálózatirányítás a betáplálható teljesítményt korlátozhatja, a napelemes erőműnek pedig a meddőteljesítmény-szabályozás és a frekvenciafüggő teljesítménycsökkentés is feladata.", params: [["Csatlakozási feszültség", "20 vagy 120 kV", J]], links: ["mvswitch"] },
    met: { name: "Meteorológiai állomás és felügyelet", group: "Szabályozás", role: "A piranométer a besugárzást, a hőmérséklet-érzékelő a modulhőmérsékletet méri. Az adatokból számolt várható teljesítményt összevetik a ténylegesen mért teljesítménnyel, így kiderül a hibás string, a szennyeződés vagy az árnyék. A felügyeleti rendszer az üzemzavarokat jelzi.", params: [["Mérési időköz", "kb. 1 s és 1 min között", J]], links: ["inverter"] }
  };


  // Új adatlapok (a részletes séma elemei): modulon belüli bypass-diódák, az inverter belseje, mérés, szabályozás, földelés, munkapont-görbe.
  PV_PARTS.bypass = { name: "Bypass-diódák és alsztringek (a modulon belül)", group: "Napelemmező", role: "A modul celláit általában három, sorba kötött alsztringre osztják, és mindegyikkel egy dióda áll antiparallel. Ha egy cellát árnyék vagy szennyeződés takar, az alsztring árama az egész stringet korlátozná; a bypass-dióda ilyenkor kinyit, és a takart részt kikerüli, így csak annak a harmadnak a teljesítménye esik ki. A takart cella helyi felmelegedése (hot spot) ettől még károsíthatja a modult.", params: [["Alsztringek száma modulonként", "kb. 3 (félcellás modulnál gyakran 6)", J], ["Cellák száma modulonként", "kb. 60 és 144 között", J]], links: ["modules", "dccable", "iv"] };
  PV_PARTS.iv = { name: "I–V és P–V görbe, munkapont", group: "Napelemmező", role: "A modul vagy a mező áramerőssége a feszültség függvényében görbe: rövidzárnál a legnagyobb, szakadásnál nulla. A teljesítmény (feszültség × áramerősség) egy pontban a legnagyobb, ez a maximális teljesítménypont. Nagyobb besugárzás nagyobb áramerősséget ad, magasabb hőmérséklet kisebb feszültséget, ezért az MPPT folyamatosan keresi az új csúcspontot. A rajzon szemléltető, egységértékes modell látszik, nem egy konkrét modul mérése.", params: [["Kitöltési tényező (fill factor)", "kb. 0,75 és 0,83 között", J], ["Feszültség-hőmérsékleti tényező", "kb. −0,27 %/K", J]], links: ["modules", "mppt"] };
  PV_PARTS.mppt = { name: "MPPT (munkapont-követés)", group: "Inverter", role: "A munkapont-követő az egyenfeszültséget úgy állítja, hogy a mező a pillanatnyi besugárzás és hőmérséklet mellett a lehető legtöbb teljesítményt adja. Néhány tizedmásodpercenként kissé változtatja a feszültséget, és a teljesítmény változásából dönt a következő lépés irányáról. A több, külön követővel rendelkező inverter a különbözőképp tájolt vagy árnyékolt stringeket külön hangolja.", params: [["Működési feszültségtartomány", "kb. 600 és 1500 V között", J], ["Követési időköz", "kb. 0,1 és 1 s között", J]], links: ["iv", "dclink", "inverter"] };
  PV_PARTS.dclink = { name: "Egyenfeszültségű közbenső kör (kondenzátor)", group: "Inverter", role: "A kondenzátorbank a DC/DC fokozat és az inverterhíd között puffereli a rövid idejű energiakülönbséget, és simítja az egyenfeszültséget. Felfogja a hálózati frekvenciás teljesítményingadozást és a kapcsolási hullámosságot is. Élettartamát főleg a hőmérséklet szabja meg, ezért a hűtés kiemelt tervezési szempont.", params: [["Közbenső kör feszültsége", "kb. 1000 és 1500 V között", J]], links: ["mppt", "bridge"] };
  PV_PARTS.bridge = { name: "Inverterhíd (IGBT-k)", group: "Inverter", role: "A félvezető kapcsolók (IGBT vagy SiC-MOSFET) impulzusszélesség-modulációval hozzák létre a háromfázisú váltakozó feszültséget az egyenfeszültségű közbenső körből. A vezérlés a hálózati feszültséghez szinkronizál (PLL), és a hatásos és a meddő teljesítményt is szabályozza. Hálózati zavar esetén a szabályzat szerint az erőmű a hibát átvészeli (fault ride through), ahelyett hogy lekapcsolna. Az inverter nem forgó gép: nem ad forgó tömeget a rendszernek.", params: [["Kapcsolási frekvencia", "kb. 2 és 16 kHz között", J]], links: ["dclink", "lcl", "ppc"] };
  PV_PARTS.lcl = { name: "LCL-szűrő", group: "Inverter", role: "Az induktivitás–kondenzátor–induktivitás szűrő kisimítja a híd kapcsolási harmonikusait, hogy a hálózatra csak közel szinuszos hullámalak kerüljön. A hálózati szabályzat harmonikus- és villogáshatárokat ír elő; a szűrő méretezése kompromisszum a veszteség, a méret és a határértékek között.", params: [["Kimeneti harmonikus torzítás (THD)", "jellemzően 3 % alatt", J]], links: ["bridge", "acsw"] };
  PV_PARTS.acsw = { name: "Váltakozó áramú megszakító (inverter kimenet)", group: "Váltakozó áramú oldal", role: "Az inverter kimenetét védi, és leválasztja a transzformátor kisfeszültségű oldaláról. Zárlatnál vagy hibánál leold, karbantartásnál lehetővé teszi a biztonságos szakaszolást. Az inverter saját védelme külön figyeli a hálózat hibáit (például a szigetüzemet), de a külső megszakító a hálózati és a zárlati védelem része.", params: [["Névleges feszültség", "kb. 0,4 és 0,8 kV között", J]], links: ["lcl", "mvtrafo"] };
  PV_PARTS.meter = { name: "Elszámolási mérő", group: "Villamos kivezetés", role: "A csatlakozási pontnál mérik a hálózatba betáplált (és a segédüzemi felhasználásra vételezett) villamos energiát. Ez a mérés az elszámolás alapja; a mérőt a hálózati szabályzat előírásai szerint hitelesítik, és gyakran negyedórás profillal olvassák le.", params: [["Mérési időköz", "általában 15 perc", J]], links: ["mvswitch", "grid"] };
  PV_PARTS.ppc = { name: "Erőmű-szabályozó (PPC)", group: "Szabályozás", role: "Az erőmű egészét irányító számítógép: a csatlakozási pontnál mért teljesítményt és feszültséget a hálózatüzemeltető előírásához igazítja, és ennek megfelelő parancsot ad az invertereknek. Itt valósul meg a betáplálási korlát (hatásos teljesítmény), a meddőteljesítmény–feszültség szabályozás és a túlfrekvencia esetén a teljesítménycsökkentés. A meteorológiai állomás adatából előrejelzést is számolhat.", params: [["Szabályozási ciklus", "kb. 1 és 10 s között", J]], links: ["inverter", "grid", "met"] };
  PV_PARTS.earth = { name: "Földelés, villámvédelem, potenciálkiegyenlítés", group: "Védelem", role: "A tartószerkezeteket, a kerítést és az épületeket a földelőrendszerhez kötik, hogy zárlatnál vagy villámcsapásnál ne alakuljon ki veszélyes érintési feszültség. A string-dobozokban és az invertereknél túlfeszültség-védelem van, a modulok kerete és a kábelek védővezetője azonos potenciálon tartja a fémrészeket. Az egyenáramú ívek miatt kiemelt a szigetelési ellenállás mérése.", params: [["Földelési ellenállás (célérték)", "kb. 10 ohm alatt", J]], links: ["structure", "combiner"] };
  // a meglévő adatlapok kapcsolatai az új elemekkel bővülnek
  PV_PARTS.modules.links = ["structure", "dccable", "bypass", "iv"];
  PV_PARTS.structure.links = ["modules", "earth"];
  PV_PARTS.combiner.links = ["dccable", "inverter", "earth"];
  PV_PARTS.inverter.links = ["combiner", "mppt", "bridge", "acsw", "ppc"];
  PV_PARTS.mvtrafo.links = ["acsw", "mvswitch"];
  PV_PARTS.mvswitch.links = ["mvtrafo", "meter", "grid"];
  PV_PARTS.grid.links = ["mvswitch", "meter", "ppc"];
  PV_PARTS.met.links = ["ppc", "inverter"];

  // Szemléltető I–V és P–V görbe egységértékben (nem egy konkrét modul adata): U_oc = 1 + 0,055·ln(G/1000) − 0,0027·(T − 25), I_sc = G/1000·(1 + 0,0005·(T − 25)),
  // I(U) = I_sc · (1 − e^((U − U_oc)/(k·U_oc))) / (1 − e^(−1/k)), k = 0,07. A maximális teljesítménypontot számoljuk, nem találjuk ki.
  SC.physics.pvcurve = function (Gi, Tm) {
    var g = Math.max(0, +Gi), n = 48, i, pts = [], pw = [], best = { v: 0, i: 0, p: 0 };
    if (!(g >= 5)) return { pts: [[0, 0], [1, 0]], pw: [[0, 0], [1, 0]], mpp: best, voc: 1, isc: 0 };
    var voc = Math.max(0.3, 1 + 0.055 * Math.log(g / 1000) - 0.0027 * (Tm - 25)), isc = g / 1000 * (1 + 0.0005 * (Tm - 25)), k = 0.07, den = 1 - Math.exp(-1 / k);
    for (i = 0; i <= n; i++) {
      var v = voc * i / n, c = isc * (1 - Math.exp((v - voc) / (k * voc))) / den, pp = v * c;
      pts.push([v, c]); pw.push([v, pp]);
      if (pp > best.p) best = { v: v, i: c, p: pp };
    }
    return { pts: pts, pw: pw, mpp: best, voc: voc, isc: isc };
  };

  function pvScene(v) {
    var day = v.G >= 20, sp = secsOf(v.G, 0, 1100, 3.4, 1.2), s = "", r = SC.physics.pv(v.Pn, v.G, v.Tm), cv = SC.physics.pvcurve(v.G, v.Tm), ref = SC.physics.pvcurve(1000, 25);
    var FR = function (x, y, w, h) { return LN([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], "pl-thin"); };
    // ---- 1. napelemmező, oldalnézet
    s += FR(10, 20, 420, 242) + T(20, 38, "Napelemmező (oldalnézet, elvi)", "b", "start");
    s += R(10, 232, 420, 22, "pl-earth");
    s += P.circle(58, 82, 20, "pl-eq2") + LN([[58, 52], [58, 44]], "pl-thin") + LN([[28, 82], [20, 82]], "pl-thin") + LN([[88, 82], [96, 82]], "pl-thin") + LN([[58, 112], [58, 120]], "pl-thin");
    var rays = [[[78, 92], [165, 196]], [[88, 80], [200, 170]], [[96, 70], [318, 194]], [[100, 64], [352, 170]]];
    rays.forEach(function (q) { s += PIPE(q, "sun", { secs: sp, still: !day }); });
    s += T(112, 54, "besugárzás G = " + nf(v.G, 0) + " W/m²", "v", "start");
    [0, 150].forEach(function (dx) {
      s += LN([[165 + dx, 209], [165 + dx, 232]], "pl-thick") + LN([[212 + dx, 175], [212 + dx, 232]], "pl-thick");
    });
    s += PART("structure", [150, 160, 280, 76], "");
    s += PART("modules", [125, 140, 270, 90], POLY([[135, 218], [232, 148], [238, 156], [141, 226]], "pl-eq2") + POLY([[285, 218], [382, 148], [388, 156], [291, 226]], "pl-eq2"));
    s += T(128, 222, "β ≈ 30°", "mu xs", "end") + T(232, 128, "modul: " + nf(v.Tm, 0) + " °C", "v", "start");
    s += LN([[135, 245], [285, 245]], "pl-thin") + LN([[135, 241], [135, 249]], "pl-thin") + LN([[285, 241], [285, 249]], "pl-thin") + T(210, 259, "sortávolság (nem árnyékolják egymást)", "mu xs");
    // ---- 2. stringek
    s += FR(10, 272, 420, 126) + T(20, 288, "Stringek: sorba kötött modulok (egyvonalas rajz)", "b", "start");
    [316, 366].forEach(function (cy, k) {
      [30, 86, 142].forEach(function (x) { s += R(x, cy - 14, 48, 28, "pl-eq2", 2) + LN([[x + 24, cy - 14], [x + 24, cy + 14]], "pl-thin"); });
      s += T(211, cy + 4, "···", "b") + R(240, cy - 14, 48, 28, "pl-eq2", 2) + LN([[264, cy - 14], [264, cy + 14]], "pl-thin");
      s += LN([[78, cy], [86, cy]], "pl-thin") + LN([[134, cy], [142, cy]], "pl-thin") + LN([[190, cy], [198, cy]], "pl-thin") + LN([[224, cy], [240, cy]], "pl-thin");
      s += T(296, cy - 6, "+", "b", "start");
    });
    s += T(30, 392, "egy string kb. 24–30 modul sorban; több string párhuzamosan", "mu xs", "start");
    s += PART("dccable", [286, 300, 160, 80], "");
    s += PIPE([[288, 316], [400, 316], [400, 338], [450, 338]], "dc", { secs: sp, still: !day }) + PIPE([[288, 366], [400, 366], [400, 362], [450, 362]], "dc", { secs: sp, still: !day });
    // ---- 3. a modul belseje
    s += FR(10, 406, 420, 140) + T(20, 422, "Modul belseje: alsztringek és bypass-diódák", "b", "start");
    var mx = 40, sw = 100, my = 436, mh = 56, k2;
    s += PART("bypass", [28, 428, 340, 112], R(mx, my, 3 * sw, mh, "pl-eq2", 2));
    for (k2 = 1; k2 < 3; k2++) s += LN([[mx + k2 * sw, my], [mx + k2 * sw, my + mh]], "pl-thin");
    for (k2 = 0; k2 < 3 * 10; k2++) s += LN([[mx + 5 + k2 * 10, my + 6], [mx + 5 + k2 * 10, my + mh - 6]], "pl-thin pl-faint");
    for (k2 = 0; k2 < 3; k2++) {
      var x0 = mx + k2 * sw, x1 = x0 + sw, xm = (x0 + x1) / 2;
      s += T(xm, my + mh / 2 + 4, "20 cella", "mu xs");
      s += LN([[x0, my + mh], [x0, 508], [xm - 9, 508]], "pl-thin") + LN([[xm + 9, 508], [x1, 508]], "pl-thin") + '<polygon class="pl-sym" points="' + (xm - 9) + ",500 " + (xm - 9) + ",516 " + (xm + 7) + ',508"/>' + LN([[xm + 7, 500], [xm + 7, 516]], "pl-thin");
    }
    s += LN([[mx + 3 * sw, my + mh], [mx + 3 * sw, 508]], "pl-thin") + LN([[mx - 12, my + mh / 2], [mx, my + mh / 2]], "pl-thin") + LN([[mx + 3 * sw, my + mh / 2], [mx + 3 * sw + 12, my + mh / 2]], "pl-thin");
    s += T(mx - 16, my + mh / 2 + 4, "−", "b", "end") + T(mx + 3 * sw + 16, my + mh / 2 + 4, "+", "b", "start") + T(190, 536, "bypass-dióda: árnyékolt alsztring kikerülése", "mu xs");
    // ---- 4. egyenáramú elosztó, inverter
    s += B("combiner", 450, 300, 100, 100, "DC-elosztó", "string box", R(462, 312, 16, 8, "pl-eq2", 1) + R(462, 332, 16, 8, "pl-eq2", 1) + SYM.breaker(520, 322, true) + LN([[478, 316], [506, 316]], "pl-thin") + LN([[478, 336], [506, 336]], "pl-thin") + T(522, 346, "SPD", "mu xs"), "dc");
    s += PIPE([[550, 350], [595, 350]], "dc", { secs: sp, still: !day });
    s += R(585, 280, 216, 130, "pl-eq", 6);
    s += PART("inverter", [585, 280, 216, 44], T(693, 298, "Inverter", "b") + T(693, 314, "DC → AC, hálózatkövető", "mu xs"));
    var ibox = function (id, x, a, b) { return PART(id, [x, 330, 40, 40], R(x, 332, 40, 36, "pl-eq2", 3) + T(x + 20, 347, a, "b xs") + T(x + 20, 360, b, "mu xs")); };
    s += ibox("mppt", 595, "MPPT", "DC/DC") + ibox("dclink", 647, "DC-kör", "kond.") + ibox("bridge", 699, "IGBT", "híd") + ibox("lcl", 751, "LCL", "szűrő");
    s += PIPE([[635, 350], [647, 350]], "dc", { still: true }) + PIPE([[687, 350], [699, 350]], "dc", { still: true }) + WIRE([[739, 350], [751, 350]], "", "el") + T(693, 400, "hatásfok kb. 98 %", "mu xs");
    // ---- 5. váltakozó áramú oldal és csatlakozás
    s += WIRE([[791, 350], [815, 350]], "", "el") + WIRE([[829, 350], [850, 350]], "", "el");
    s += PART("acsw", [808, 336, 28, 28], SYM.breaker(822, 350, true), "el") + T(822, 378, "megszakító", "mu xs");
    s += B("mvtrafo", 850, 310, 100, 80, "Transzformátor", "0,6 / 20 kV", SYM.trafo(900, 336, 10), "el");
    s += WIRE([[900, 310], [900, 250]], "", "el");
    s += B("mvswitch", 835, 180, 130, 70, "Kapcsolóberendezés", "20 kV, védelem", SYM.breaker(900, 200, true), "el");
    s += WIRE([[900, 180], [900, 130]], "", "el");
    s += PART("meter", [880, 140, 36, 30], P.circle(900, 155, 9, "pl-eq2") + T(900, 158, "Wh", "b xs"), "el") + T(884, 159, "elszámolási mérő", "mu xs", "end");
    s += B("grid", 835, 70, 130, 60, "Hálózat", "csatlakozási pont", "", "el");
    s += WIRE([[965, 100], [990, 100]], "", "el") + arrow(998, 100);
    // ---- 6. mérés és szabályozás
    s += PART("met", [450, 50, 170, 60], R(455, 56, 160, 48, "pl-eq", 4) + T(535, 74, "meteorológiai állomás", "b") + T(535, 90, "piranométer, modulhőmérséklet", "mu xs"), "ctl");
    s += PART("ppc", [645, 50, 160, 60], R(650, 56, 150, 48, "pl-eq", 4) + T(725, 74, "erőmű-szabályozó (PPC)", "b") + T(725, 90, "P-korlát, Q(U) szabályozás", "mu xs"), "ctl");
    s += '<path class="pl-wire pl-dash" data-l="ctl" d="M615 80 H650"/><path class="pl-wire pl-dash" data-l="ctl" d="M725 104 V280"/><path class="pl-wire pl-dash" data-l="ctl" d="M800 80 H816 V215 H835"/>';
    s += T(725, 42, "előírás a hálózatüzemeltetőtől", "mu xs");
    // ---- 7. pillanatnyi teljesítmény (számított)
    s += T(450, 158, "számított teljesítmény", "b", "start") + T(450, 176, "egyenáramú: " + nf(r.dc, 2) + " MW", "v", "start") + T(450, 194, "váltakozó áramú: " + nf(r.ac, 2) + " MW", "v", "start") + T(450, 212, "hőmérséklet hatása: " + nf(r.tempPct, 1) + " %", "mu xs", "start");
    // ---- 8. I–V és P–V görbe
    var X = function (u) { return (480 + u * 280 / 1.2).toFixed(1); }, Y = function (w) { return (524 - Math.min(1.2, w) * 70 / 1.2).toFixed(1); };
    var path = function (pts) { return pts.map(function (q, i) { return (i ? "L" : "M") + X(q[0]) + " " + Y(q[1]); }).join(" "); };
    var ivInner = FR(450, 420, 340, 126) + T(460, 436, "I–V és P–V görbe (szemléltető)", "b", "start") + LN([[480, 450], [480, 524], [768, 524]], "pl-thin") + T(772, 528, "U", "mu xs", "start") + T(476, 450, "I, P", "mu xs", "end");
    ivInner += '<path class="pl-line pl-thin" style="stroke-dasharray:2 3;opacity:.55" d="' + path(ref.pts) + '"/><path class="pl-line pl-thin" style="stroke-dasharray:2 3;opacity:.55" d="' + path(ref.pw) + '"/>';
    ivInner += '<path class="pl-line" d="' + path(cv.pts) + '"/><path class="pl-line" style="stroke-dasharray:6 4" d="' + path(cv.pw) + '"/>';
    if (cv.mpp.p > 0) ivInner += P.circle(+X(cv.mpp.v), +Y(cv.mpp.p), 4, "pl-eq2") + T(+X(cv.mpp.v) + 7, +Y(cv.mpp.p) - 5, "MPP", "b xs", "start");
    ivInner += T(620, 541, "folytonos: I · szaggatott: P · pontozott: 1000 W/m², 25 °C", "mu xs");
    s += PART("iv", [450, 420, 340, 126], ivInner, "dc");
    // ---- 9. földelés
    s += PART("earth", [812, 424, 176, 112], T(900, 440, "földelés és villámvédelem", "b") + LN([[900, 450], [900, 484]], "pl-thick") + LN([[876, 484], [924, 484]], "pl-thick") + LN([[884, 494], [916, 494]], "pl-thick") + LN([[892, 504], [908, 504]], "pl-thick") + T(900, 524, "potenciálkiegyenlítés, SPD", "mu xs"), "ctl");
    return s;
  }

  SC.solar = {
    id: "solar", title: "Naperőmű – részletes séma (földre telepített, inverteres erőmű)",
    lead: "A fény útja a modulokig, a modulon belüli bypass-diódák, a stringek, az egyenáramú elosztó és az inverter belseje (MPPT, közbenső kör, híd, szűrő), a transzformátor és a hálózati csatlakozás a mérővel, valamint a szabályozás. Kattints egy elemre az adatlapjáért; a csúszkákkal a besugárzást, a modulhőmérsékletet és a névleges teljesítményt állíthatod, az I–V görbe és a munkapont vele mozog.",
    viewBox: "0 0 1000 560",
    alt: "Naperőmű rajza kattintható elemekkel: napelem-modulok és tartószerkezet oldalnézetben, stringek, bypass-diódák a modulban, egyenáramú elosztó, az inverter belseje (MPPT, egyenfeszültségű közbenső kör, IGBT-híd, LCL-szűrő), megszakító, transzformátor, középfeszültségű kapcsolóberendezés, elszámolási mérő, hálózati csatlakozás, meteorológiai állomás, erőmű-szabályozó, I–V és P–V görbe, földelés",
    layers: [{ id: "sun", label: "Napsugárzás", color: "var(--c4)" }, { id: "dc", label: "Egyenáramú oldal", color: "var(--c5)" }, { id: "el", label: "Váltakozó áramú oldal, kivezetés", color: "var(--pl-el)" }, { id: "ctl", label: "Mérés, szabályozás, védelem", color: "var(--ink2)" }],
    parts: PV_PARTS,
    tour: ["modules","structure","bypass","iv","dccable","combiner","inverter","mppt","dclink","bridge","lcl","acsw","mvtrafo","mvswitch","meter","grid","ppc","met","earth"],
    controls: [{ id: "G", label: "Besugárzás a modulok síkjában", min: 0, max: 1100, step: 50, value: 800, unit: "W/m²" }, { id: "Tm", label: "Modulhőmérséklet", min: 0, max: 70, step: 5, value: 35, unit: "°C" }, { id: "Pn", label: "Névleges (csúcs-) teljesítmény", min: 5, max: 250, step: 5, value: 20, unit: "MWp" }],
    scene: function (vals) { return pvScene(vals); },
    calc: function (vals) {
      var r = SC.physics.pv(vals.Pn, vals.G, vals.Tm), c = SC.physics.pvcurve(vals.G, vals.Tm), c0 = SC.physics.pvcurve(1000, 25);
      var vr = c.mpp.v > 0 ? 100 * c.mpp.v / c0.mpp.v : 0, ir = c.mpp.i > 0 ? 100 * c.mpp.i / c0.mpp.i : 0;
      return {
        rows: [["Egyenáramú teljesítmény (DC)", nf(r.dc, 2) + " MW"], ["Váltakozó áramú teljesítmény (AC)", nf(r.ac, 2) + " MW"], ["A névleges teljesítmény hányada", nf(r.relAC, 0) + " %"], ["A hőmérséklet hatása a teljesítményre", nf(r.tempPct, 1) + " %"], ["Termelt villamos energia egy óra alatt", nf(r.ac, 2) + " MWh"], ["Munkaponti feszültség a szabványoshoz képest", nf(vr, 0) + " %"], ["Munkaponti áramerősség a szabványoshoz képest", nf(ir, 0) + " %"]],
        formula: "P<sub>DC</sub> = P<sub>n</sub> · (G / 1000) · (1 − 0,0035 · (T − 25)) · 0,96;  P<sub>AC</sub> = 0,98 · P<sub>DC</sub>;  a görbe: I(U) = I<sub>sc</sub> · (1 − e<sup>(U − U<sub>oc</sub>)/(k·U<sub>oc</sub>)</sup>) / (1 − e<sup>−1/k</sup>), k = 0,07",
        assume: "Feltevések (nagyságrendek, nem egy konkrét erőmű adatai): a hőmérsékleti tényező −0,35 %/K, az egyéb veszteségek (kábelezés, szennyeződés, eltérés) együtt 4 %, az inverter hatásfoka 98 %. Az I–V és P–V görbe egyszerűsített, egységértékes szemléltető modell (a nyitott kapocsfeszültség a besugárzás logaritmusával nő, a hőmérséklettel csökken), nem egy konkrét modul mérése; a munkapontot a görbéből számoljuk. A névleges teljesítményt egyenáramú csúcsteljesítménynek (MWp) tekintjük; egy konkrét erőműnél az adatbázis nem mindig mondja meg, hogy egyen- vagy váltakozó áramú értéket ad meg."
      };
    },
    intro: "A naperőmű egyenfeszültséget termel, amelyet az inverter alakít hálózati váltakozó feszültséggé. A felső chipekkel szűrhetsz. Az elemek jellemző értékei nagyságrendek, nem egy konkrét erőmű adatai.",
    note: "Elvi séma, nem egy konkrét erőmű pontos rajza. A számított értékek és a görbe szemléltetők. A konkrét erőmű adatait (moduláris elrendezés, inverterek száma, csatlakozási pont) az üzemeltető közli, ezeket ide nem vettük át."
  };

  // ============================================================ 2. SZÉLERŐMŰ
  var WIND_PARTS = {
    rotor: { name: "Rotor (lapátok és agy)", group: "Rotor", role: "A lapátok légerő-profiljai a szél mozgási energiájának egy részét forgatónyomatékká alakítják. A kinyerhető teljesítmény a szélsebesség harmadik hatványával nő, a rotorkör felületével arányos, és elvi felső határa a Betz-határ (a szélenergia legfeljebb 59,3 %-a).", params: [["Rotorátmérő (2 MW-os gép)", "kb. 80 és 100 m között", J], ["Rotor fordulatszáma", "kb. 10 és 18 1/min között", J]], links: ["pitch", "gearbox"] },
    pitch: { name: "Lapátszög-állítás (pitch)", group: "Rotor", role: "Az agyban lévő motorok vagy hidraulika a lapátokat saját tengelyük körül forgatják. Névleges szélsebesség fölött ezzel tartják állandó értéken a teljesítményt, vészleállításnál pedig a lapátokat zászló állásba fordítják, így a rotor lefékeződik.", params: [["Állítási tartomány", "kb. 0 és 90° között", J]], links: ["rotor", "sensor"] },
    gearbox: { name: "Hajtómű", group: "Gondola", role: "A lassú rotortengely fordulatszámát a generátornak megfelelő magasabb fordulatszámra gyorsítja. A hajtómű a szélturbina egyik leggyakrabban meghibásodó eleme; a közvetlen hajtású (hajtómű nélküli) gépeknél nincs, ott nagy átmérőjű, sok pólusú generátor van.", params: [["Áttétel", "kb. 1:90 és 1:120 között", J]], links: ["rotor", "generator"] },
    generator: { name: "Generátor", group: "Gondola", role: "A forgási energiát villamos energiává alakítja. A kettős táplálású aszinkron- vagy a teljes teljesítményű frekvenciaváltós szinkrongenerátor változó fordulatszámon is a hálózat frekvenciájának megfelelő villamos energiát tud adni.", params: [["Kapocsfeszültség", "kb. 0,69 kV", J]], links: ["gearbox", "converter"] },
    converter: { name: "Frekvenciaváltó (konverter)", group: "Villamos kivezetés", role: "A változó fordulatszámú generátor villamos energiáját a hálózat frekvenciájához és feszültségéhez igazítja, és a hálózati szabályzat szerinti meddőteljesítmény-szabályozást is végzi. Hálózati zavarnál a gép egy ideig a hálózaton marad (hibaátvészelés).", params: [["Kimeneti feszültség", "kb. 0,69 kV", J]], links: ["generator", "trafo"] },
    trafo: { name: "Transzformátor", group: "Villamos kivezetés", role: "A turbina kapocsfeszültségét a parkon belüli gyűjtőhálózat szintjére emeli. A transzformátor a torony lábánál vagy a gondolában áll; a park gyűjtőhálózatát a közös alállomás kapcsolja az elosztó- vagy átviteli hálózatra.", params: [["Átalakítás", "0,69 / 20 kV", J]], links: ["converter"] },
    tower: { name: "Torony", group: "Szerkezet", role: "A gondolát a nagyobb magasságban fújó, egyenletesebb szél közelébe emeli, és a kábeleket is vezeti. A torony sajátfrekvenciája nem eshet egybe a rotor fordulatszámával, hogy ne alakuljon ki rezonancia.", params: [["Agymagasság", "kb. 80 és 120 m között", J]], links: ["yaw"] },
    yaw: { name: "Azimutállítás (yaw)", group: "Szerkezet", role: "A gondolát a torony csúcsán a szél irányába fordítja. A széliránymérő jelére a gép fogaskoszorún mozgó motorokkal áll be; a kábelcsavarodást a rendszer nyomon követi, és szükség esetén visszacsévéli.", params: [["Beállási pontosság", "kb. 1 és 5° között", J]], links: ["tower", "sensor"] },
    sensor: { name: "Szélsebesség- és irányérzékelő", group: "Szabályozás", role: "A gondola tetején a szélsebességet és a szélirányt méri. Ezek alapján a vezérlő dönti el, hogy a gép beindul-e, hogyan álljon a lapátszög és a gondola, és mikor kell szélvihar miatt leállni. Az érzékelők jegesedésre is érzékenyek.", params: [["Bekapcsolási szélsebesség", "kb. 3 m/s", J], ["Lekapcsolási szélsebesség", "kb. 25 m/s", J]], links: ["pitch", "yaw"] }
  };

  // Új adatlapok és kapcsolatok a részletes szélerőmű-sémához
  WIND_PARTS.shaft = { name: "Főtengely és főcsapágy", group: "Gondola", role: "A rotor agyát a hajtóművel összekötő lassú tengely, két főcsapágyon. A rotor teljes nyomatéka és a szél tengelyirányú terhelése itt halad át, ezért a főcsapágy a gondola egyik legterheltebb eleme. A tengely fordulatszáma megegyezik a rotoréval, vagyis percenként néhány tíz fordulat.", params: [["Rotor fordulatszáma", "kb. 8 és 18 1/min között", J]], links: ["rotor", "gearbox", "brake"] };
  WIND_PARTS.brake = { name: "Mechanikus fék", group: "Gondola", role: "Tárcsafék, rendszerint a gyors tengelyen. A normál leállítást a lapátok zászlóba állítása (aerodinamikai fék) végzi; a mechanikus fék a rotor megtartására szolgál karbantartáskor és vészleállításnál. A fék rugóerővel zár, ezért a vezérlés vagy a hidraulika kimaradásakor is fog.", params: [["Normál leállítás módja", "lapátszög-állítás", "jelölés"]], links: ["gearbox", "pitch", "ctrl"] };
  WIND_PARTS.cooling = { name: "Hűtés (olaj- és generátorhűtő)", group: "Gondola", role: "A hajtómű olaját, a generátort és a frekvenciaváltót hűti; a hűtő a gondola tetején a külső levegővel adja le a hőt. A veszteségek a névleges teljesítmény néhány százalékát teszik ki, ezért a hűtés kimaradásakor a gép teljesítményét csökkenteni kell, szélsőséges esetben le kell állítani.", params: [["Hajtóműolaj üzemi hőmérséklete", "kb. 50 és 70 °C között", J]], links: ["gearbox", "generator"] };
  WIND_PARTS.ctrl = { name: "Turbinavezérlő", group: "Szabályozás", role: "A vezérlő (PLC) a szélsebesség, a fordulatszám, a teljesítmény és a hőmérsékletek alapján indítja, szabályozza és leállítja a gépet. A bekapcsolási szélsebesség fölött rákapcsolja a generátort, a névleges szélsebesség fölött a lapátszöggel tartja a teljesítményt, viharnál zászlóba állítja a lapátokat. A park felügyeleti rendszerével (SCADA) is kapcsolatban áll.", params: [["Szabályozási ciklus", "kb. 10 és 100 ms között", J]], links: ["sensor", "pitch", "yaw", "converter"] };
  WIND_PARTS.acsw = { name: "Középfeszültségű megszakító", group: "Villamos kivezetés", role: "A transzformátor középfeszültségű oldalán választja le a gépet a gyűjtőhálózatról. Hibánál a védelem leoldja, karbantartásnál a szakaszolóval együtt biztosítja a feszültségmentes állapotot. A vákuum- vagy SF6-szigetelésű kapcsolóberendezés a torony lábánál vagy a transzformátor mellett áll.", params: [["Névleges feszültség", "kb. 20 kV (gyűjtőhálózat)", J]], links: ["trafo", "meter"] };
  WIND_PARTS.meter = { name: "Elszámolási mérő", group: "Villamos kivezetés", role: "A betáplált villamos energiát (Wh) méri; az elszámolás a mérő adatain alapul. Szélerőműparkban rendszerint a park csatlakozási pontján van a hitelesített mérő, a gépenkénti mérés a termelés ellenőrzésére és az üzemeltetésre szolgál.", params: [["Mérési időköz", "általában 15 perc", J]], links: ["acsw"] };
  WIND_PARTS.curve = { name: "Teljesítménygörbe", group: "Számítás", role: "A görbe a szélsebességből adja a villamos teljesítményt. A bekapcsolási sebesség alatt a gép áll; fölötte a teljesítmény nagyjából a szélsebesség köbével nő a névleges szélsebességig; onnan a lapátszög-állítás állandó névleges teljesítményre szabályoz; a lekapcsolási sebesség fölött a gép védelmi okból leáll. A rajz görbéje a csúszkák szerinti szemléltető modell, nem egy konkrét gép gyári görbéje.", params: [["Bekapcsolási szélsebesség", "kb. 3 m/s", J], ["Névleges szélsebesség", "kb. 12 m/s", J], ["Lekapcsolási szélsebesség", "kb. 25 m/s", J]], links: ["rotor", "pitch", "sensor"] };
  WIND_PARTS.rotor.links = ["pitch", "shaft", "curve"]; WIND_PARTS.pitch.links = ["rotor", "ctrl", "brake"]; WIND_PARTS.gearbox.links = ["shaft", "generator", "brake", "cooling"];
  WIND_PARTS.generator.links = ["gearbox", "converter", "cooling"]; WIND_PARTS.converter.links = ["generator", "trafo", "ctrl"]; WIND_PARTS.trafo.links = ["converter", "acsw"];
  WIND_PARTS.tower.links = ["yaw", "converter"]; WIND_PARTS.yaw.links = ["tower", "sensor", "ctrl"]; WIND_PARTS.sensor.links = ["ctrl", "yaw", "curve"];

  function windScene(v) {
    var c = SC.physics.wind(v.v, v.Pn, v.D), spin = c.rpm > 0, secs = spin ? Math.max(1.2, Math.min(9, 60 / c.rpm)) : 0, s = "", cx = 205, cy = 240, i;
    var FR = function (x, y, w, h) { return LN([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], "pl-thin"); };
    var ws = secsOf(v.v, 0, 30, 3.4, 1.2), still = v.v < 1;
    s += R(0, 520, 1000, 40, "pl-earth");
    [150, 240, 330].forEach(function (y) { s += PIPE([[10, y], [150, y]], "wind", { secs: ws, still: still }); });
    s += T(10, 132, "szél: " + nf(v.v, 0) + " m/s", "v", "start");
    // ---- torony és azimutállítás
    s += PART("tower", [338, 297, 84, 223], POLY([[350, 297], [410, 297], [422, 520], [338, 520]], "pl-eq2") + T(432, 400, "torony", "b xs", "start") + T(432, 414, "(nem méretarányos)", "mu xs", "start"));
    s += R(215, 195, 330, 90, "pl-eq", 8);
    s += PART("yaw", [330, 283, 110, 16], R(335, 285, 100, 10, "pl-eq2", 2) + T(450, 294, "azimutállítás", "mu xs", "start"));
    // ---- rotor: oldalnézet, a rotor síkja merőleges a képernyőre; a lapát látszó hossza a forgásszög koszinuszával változik
    var bl = '<path class="pl-eq2" d="M' + (cx - 5) + " " + (cy - 12) + " C" + (cx - 4) + " " + (cy - 45) + " " + (cx - 3) + " " + (cy - 90) + " " + cx + " " + (cy - 122) + " C" + (cx + 3) + " " + (cy - 90) + " " + (cx + 4) + " " + (cy - 45) + " " + (cx + 5) + " " + (cy - 12) + ' Z"/>';
    var rot = [0, -1 / 3, -2 / 3].map(function (ph) { return '<g class="pl-bs" data-ph="' + ph.toFixed(4) + '" style="transform-origin:' + cx + "px " + cy + "px;animation-duration:" + (spin ? secs.toFixed(2) : "6") + "s;animation-delay:" + (ph * (spin ? secs : 6)).toFixed(2) + "s" + (spin ? "" : ";animation-play-state:paused") + '">' + bl + "</g>"; }).join("");
    s += R(cx - 4, cy - 122, 8, 244, "pl-disc", 4);
    s += PART("rotor", [cx - 22, cy - 126, 44, 252], rot);
    s += R(cx - 17, cy - 24, 34, 48, "pl-eq", 8) + '<path class="pl-eq" d="M' + (cx - 17) + " " + (cy - 18) + " Q" + (cx - 38) + " " + (cy - 10) + " " + (cx - 42) + " " + cy + " Q" + (cx - 38) + " " + (cy + 10) + " " + (cx - 17) + " " + (cy + 18) + ' Z"/>';
    s += PART("pitch", [cx - 20, cy - 26, 40, 52], T(cx, cy + 3, "pitch", "mu xs"));
    var tip = Math.PI * v.D * c.rpm / 60;
    s += T(cx, 378, "n = " + nf(c.rpm, 1) + " 1/min", "v") + T(cx, 394, "lapátcsúcs: " + nf(tip, 0) + " m/s (λ = 7)", "mu xs");
    // ---- hajtáslánc a gondolában
    s += G("mech", LN([[218, cy], [300, cy]], "pl-thick") + LN([[380, cy], [439, cy]], "pl-thick"));
    s += PART("shaft", [240, 220, 36, 44], R(245, 224, 22, 32, "pl-eq2", 3) + T(256, 273, "főcsapágy", "mu xs"), "mech");
    s += PART("gearbox", [300, 212, 80, 56], R(300, 212, 80, 56, "pl-eq", 4) + T(340, 244, "hajtómű", "b xs"), "mech");
    s += PART("brake", [392, 214, 24, 52], R(400, 224, 8, 32, "pl-eq2", 1) + R(396, 218, 16, 6, "pl-eq", 1) + T(404, 273, "fék", "mu xs"), "mech");
    s += PART("generator", [437, 210, 56, 60], SYM.gen(465, cy, 26), "mech") + T(465, 204, "generátor", "mu xs");
    s += PART("cooling", [503, 203, 36, 40], R(505, 205, 32, 28, "pl-eq", 3) + LN([[509, 211], [533, 211]], "pl-thin") + LN([[509, 219], [533, 219]], "pl-thin") + T(521, 244, "hűtő", "mu xs"));
    // ---- érzékelő
    s += PART("sensor", [496, 148, 50, 50], LN([[521, 195], [521, 170]], "pl-thin") + '<circle class="pl-eq" cx="521" cy="164" r="6"/>' + T(521, 150, "érzékelő", "mu xs"), "ctl");
    // ---- villamos kivezetés a toronyban és a torony lábánál
    s += WIRE([[465, 266], [465, 281], [380, 281], [380, 470], [498, 470]], "", "el");
    s += PART("converter", [498, 440, 120, 60], R(498, 440, 120, 60, "pl-eq", 4) + R(506, 452, 42, 28, "pl-eq2", 2) + T(527, 470, "AC/DC", "b xs") + LN([[548, 466], [568, 466]], "pl-thin") + R(568, 452, 42, 28, "pl-eq2", 2) + T(589, 470, "DC/AC", "b xs") + T(558, 494, "frekvenciaváltó", "mu xs"), "el");
    s += WIRE([[618, 470], [640, 470]], "", "el");
    s += B("trafo", 640, 432, 86, 76, "Transzf.", "0,69 / 20 kV", SYM.trafo(683, 456, 10), "el");
    s += WIRE([[726, 470], [748, 470]], "", "el") + WIRE([[776, 470], [800, 470]], "", "el") + WIRE([[824, 470], [990, 470]], "", "el") + arrow(998, 470);
    s += PART("acsw", [748, 456, 28, 28], SYM.breaker(762, 470, true), "el") + T(762, 496, "megszakító", "mu xs");
    s += PART("meter", [800, 456, 28, 28], P.circle(814, 470, 9, "pl-eq2") + T(814, 473, "Wh", "b xs"), "el") + T(814, 496, "mérő", "mu xs");
    s += T(905, 458, "gyűjtőhálózat", "mu xs");
    // ---- turbinavezérlő a torony lábánál
    s += PART("ctrl", [190, 440, 140, 60], R(190, 440, 140, 60, "pl-eq", 4) + T(260, 466, "turbinavezérlő", "b xs") + T(260, 482, "védelem, SCADA-kapcsolat", "mu xs"), "ctl");
    s += '<path class="pl-wire pl-dash" data-l="ctl" d="M330 490 H498"/><path class="pl-wire pl-dash" data-l="ctl" d="M535 164 H590 V420 H300 V440"/>';
    // ---- teljesítménygörbe
    var px = function (vv) { return 660 + vv * 10; }, py = function (el) { return 214 - 130 * Math.min(1, el / v.Pn); };
    var cv = [];
    for (i = 0; i <= 60; i++) cv.push([px(i * 0.5), py(SC.physics.wind(i * 0.5, v.Pn, v.D).el)]);
    var curve = FR(610, 20, 380, 240) + T(620, 38, "Teljesítménygörbe (szemléltető)", "b", "start");
    curve += LN([[660, 70], [660, 214], [975, 214]], "pl-thin") + T(654, 74, nf(v.Pn, 1) + " MW", "mu xs", "end") + T(654, 217, "0", "mu xs", "end");
    [3, 12, 25].forEach(function (q) { curve += LN([[px(q), 70], [px(q), 214]], "pl-thin") + T(px(q), 228, nf(q, 0), "mu xs"); });
    curve += T(975, 246, "szélsebesség (m/s)", "mu xs", "end") + LN(cv, "pl-thick");
    curve += '<circle class="pl-eq" cx="' + px(v.v).toFixed(1) + '" cy="' + py(c.el).toFixed(1) + '" r="6"/>';
    curve += T(975, 60, "P = " + nf(c.el, 2) + " MW (a névleges " + nf(100 * c.el / v.Pn, 0) + " %-a)", "v", "end");
    s += PART("curve", [610, 20, 380, 240], curve);
    return s;
  }

  SC.wind = {
    id: "wind", title: "Szélerőmű – részletes séma (hajtóműves, frekvenciaváltós turbina)",
    lead: "A szél útja a rotorig, a mechanikai lánc a gondolában (főtengely, hajtómű, fék, generátor, hűtés), a villamos kivezetés a toronyban a frekvenciaváltón és a transzformátoron át a hálózatig, a szabályozás érzékelője és vezérlője, valamint a teljesítménygörbe. Kattints egy elemre az adatlapjáért; a csúszkákkal a szélsebességet, a névleges teljesítményt és a rotorátmérőt állíthatod.",
    viewBox: "0 0 1000 560",
    alt: "Szélturbina rajza kattintható elemekkel: rotor, lapátszög-állítás, főtengely és főcsapágy, hajtómű, mechanikus fék, generátor, hűtő, frekvenciaváltó, transzformátor, megszakító, mérő, torony, azimutállítás, szélsebesség- és irányérzékelő, turbinavezérlő és teljesítménygörbe",
    layers: [{ id: "wind", label: "Szél", color: "var(--pl-cy)" }, { id: "mech", label: "Mechanikus lánc", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--pl-el)" }, { id: "ctl", label: "Szabályozás (érzékelő)", color: "var(--c4)" }],
    parts: WIND_PARTS,
    tour: ["rotor","pitch","shaft","gearbox","brake","generator","cooling","converter","trafo","acsw","meter","tower","yaw","sensor","ctrl","curve"],
    controls: [{ id: "v", label: "Szélsebesség az agymagasságban", min: 0, max: 30, step: 1, value: 9, unit: "m/s" }, { id: "Pn", label: "Névleges teljesítmény", min: 0.5, max: 6, step: 0.5, value: 2, unit: "MW", dec: 1 }, { id: "D", label: "Rotorátmérő", min: 40, max: 150, step: 5, value: 90, unit: "m" }],
    scene: function (vals) { return windScene(vals); },
    calc: function (vals) {
      var r = SC.physics.wind(vals.v, vals.Pn, vals.D);
      return {
        rows: [["A rotorkörön áthaladó szél teljesítménye", nf(r.avail, 2) + " MW"], ["Villamos teljesítmény (teljesítménygörbéből)", nf(r.el, 2) + " MW"], ["Tényleges teljesítménytényező", nf(100 * r.cp, 0) + " %"], ["A Betz-határ", "59,3 %"], ["A rotor fordulatszáma", nf(r.rpm, 1) + " 1/min"]],
        formula: "P<sub>szél</sub> = ½ · ρ · A · v³ (ρ = 1,225 kg/m³);  P<sub>el</sub>: bekapcsolás 3 m/s, névleges 12 m/s, lekapcsolás 25 m/s;  n ≈ 60 · λ · v / (π · D), λ = 7",
        assume: "Feltevések (nagyságrendek, nem egy konkrét gép adatai): a teljesítménygörbe 3 és 12 m/s között köbös közelítés, névleges szélsebesség fölött állandó, 25 m/s fölött a gép leáll. A rotor fordulatszáma 18 1/min-nél nem nő tovább. A valós gép görbéjét a gyártó adja meg, a tényleges teljesítménytényező a szélsebességtől függ."
      };
    },
    intro: "A szélturbina a szél mozgási energiáját a rotor forgásává, majd a generátorral villamos energiává alakítja; a lapátszög és a gondola állása a szél erejéhez igazodik. Az elemek jellemző értékei nagyságrendek, nem egy konkrét gép adatai.",
    note: "Elvi séma, nem egy konkrét gép pontos rajza (a közvetlen hajtású turbináknál nincs hajtómű). A számított értékek szemléltetők. A konkrét gép adatait (típus, teljesítménygörbe, agymagasság) a gyártó és az üzemeltető közli, ezeket ide nem vettük át."
  };

  // ============================================================ 3. AKKUMULÁTOROS TÁROLÓ
  var ST_PARTS = {
    racks: { name: "Akkumulátor-modulok (rackek)", group: "Akkumulátor", role: "A cellákat modulokba, a modulokat állványokba (rackekbe) kötik. A korszerű hálózati tárolókban jellemzően lítium-vas-foszfát (LFP) cellák vannak. A töltöttségi szint és a hőmérséklet szabja meg, mekkora teljesítménnyel szabad tölteni és kisütni.", params: [["Cellafeszültség (LFP)", "kb. 3,2 V", J], ["Rack feszültsége", "kb. 800 és 1500 V között", J]], links: ["bms", "dcbus"] },
    bms: { name: "Akkumulátor-felügyelő rendszer (BMS)", group: "Akkumulátor", role: "Cellánként méri a feszültséget és a hőmérsékletet, egyenlíti a cellák töltöttségét, és védi az akkumulátort a túltöltéstől, a mélykisüléstől és a túláramtól. Hiba esetén kikapcsolja a racket, és jelzést ad az energiagazdálkodó rendszernek.", params: [["Mérési pontosság", "kb. ±5 mV cellánként", J]], links: ["racks", "ems"] },
    dcbus: { name: "Egyenáramú gyűjtősín és védelem", group: "Egyenáramú oldal", role: "A rackek egyenáramú kimenetét összegyűjti, és az inverterhez vezeti. A védelmet egyenáramú megszakító és biztosító adja: az egyenáramú ív nem alszik ki magától, ezért erre különleges kapcsolóeszközök kellenek.", params: [["Névleges egyenfeszültség", "kb. 800 és 1500 V között", J]], links: ["racks", "pcs"] },
    pcs: { name: "Kétirányú inverter (PCS)", group: "Váltakozó áramú oldal", role: "Töltéskor a hálózat váltakozó feszültségét egyenfeszültséggé alakítja, kisütéskor megfordítva az egyenfeszültséget váltakozóvá. Pillanatok alatt vált irányt, ezért gyors frekvenciaszabályozásra alkalmas. A meddőteljesítményt is szabályozni tudja.", params: [["Irányváltás ideje", "kb. 100 ms", J], ["Hatásfok", "kb. 97 és 99 % között", J]], links: ["dcbus", "mvtrafo"] },
    mvtrafo: { name: "Középfeszültségű transzformátor", group: "Váltakozó áramú oldal", role: "Az inverter kimeneti feszültségét a csatlakozási hálózat szintjére emeli. Az inverter és a transzformátor gyakran közös előregyártott konténerben van.", params: [["Átalakítás", "0,4–0,7 / 20 kV", J]], links: ["pcs", "mvswitch"] },
    mvswitch: { name: "Középfeszültségű kapcsoló és hálózati védelem", group: "Villamos kivezetés", role: "A tároló megszakítóval védett csatlakozási pontja. A védelem hálózati hibánál leold; a mérés rögzíti a felvett és a betáplált energiát, amelyből a tároló veszteségét és elszámolását megállapítják.", params: [["Feszültségszint", "20 kV vagy 120 kV", J]], links: ["mvtrafo"] },
    thermal: { name: "Hűtés és légkondicionálás", group: "Segédrendszerek", role: "Az akkumulátor élettartama és biztonsága a hőmérséklettől függ: a cellákat jellemzően 15 és 30 °C között tartják. A konténer légkondicionálója vagy folyadékhűtése a veszteségi hőt elvezeti, a fűtés hideg időben megakadályozza a töltés közbeni károsodást.", params: [["Üzemi hőmérséklet-tartomány", "kb. 15 és 30 °C között", J]], links: ["racks", "ems"] },
    fire: { name: "Tűzjelző és oltórendszer", group: "Segédrendszerek", role: "A gáz-, füst- és hőérzékelők a cellahibát korán észreveszik. A rendszer oltóanyaggal vagy vízzel a tüzet fékezi, a túlnyomás levezetése pedig a robbanásveszélyt csökkenti. A tárolókat egymástól és az épületektől védőtávolságra helyezik.", params: [["Érzékelés", "gáz, füst és hőmérséklet", J]], links: ["bms", "ems"] },
    ems: { name: "Energiagazdálkodó rendszer (EMS)", group: "Szabályozás", role: "A tároló agya: a piaci jelekből és a rendszerirányító utasításából dönti el, mikor töltsön és mikor adjon le. Kezeli a töltöttségi szintet, és a rendszerszintű szolgáltatásokhoz (frekvenciaszabályozás) is kapcsolódik.", params: [["Parancs-válasz idő", "kb. 1 s alatt", J]], links: ["bms", "pcs"] }
  };

  // Új adatlapok és kapcsolatok a részletes tárolósémához
  ST_PARTS.cells = { name: "Cella, modul és rack", group: "Akkumulátor", role: "A lítium-vas-foszfát (LFP) cella névleges feszültsége kb. 3,2 V. A cellákat modulokba kötik (sorosan és párhuzamosan), a modulokat sorba kapcsolják rackké, így a rack egyenfeszültsége ezer volt körüli. A rackeket párhuzamosan kötik a gyűjtősínre; a rack a legkisebb egység, amelyet a felügyelet külön le tud kapcsolni.", params: [["Cellafeszültség (LFP)", "kb. 3,2 V", J], ["Rack egyenfeszültsége", "kb. 1000 és 1300 V között", J]], links: ["racks", "bms"] };
  ST_PARTS.vent = { name: "Robbanás-szellőztetés és gázelvezetés", group: "Segédrendszerek", role: "Cellahibánál (hőeszkaláció) gyúlékony gázok szabadulhatnak fel. A konténer tetején lévő, nyomásra kinyíló szellőzőpanel és a gázelszívás a robbanóképes keverék kialakulását és a túlnyomást akadályozza; a gázérzékelők jele leállítja a töltést. A tűzvédelmi koncepciót a tároló létesítésekor külön szakértői vizsgálat ellenőrzi.", params: [["Szellőzőpanel nyitónyomása", "kb. 1 és 3 kPa között", J]], links: ["fire", "thermal"] };
  ST_PARTS.acsw = { name: "Váltakozó áramú megszakító (inverter kimenet)", group: "Váltakozó áramú oldal", role: "A kétirányú inverter kimenetét védi, és leválasztja a transzformátor kisfeszültségű oldaláról. Zárlatnál leold, karbantartásnál lehetővé teszi a biztonságos szakaszolást. A tároló felvesz és betáplál is, ezért a védelmet mindkét áramirányra méretezik.", params: [["Névleges feszültség", "kb. 0,4 és 0,7 kV között", J]], links: ["pcs", "mvtrafo"] };
  ST_PARTS.meter = { name: "Elszámolási mérő", group: "Villamos kivezetés", role: "A csatlakozási pontnál külön méri a hálózatból felvett (töltés) és a betáplált (kisütés) villamos energiát, mert a kettő eltérő elszámolás alá esik; a különbség a tároló vesztesége. A mérőt a hálózati szabályzat előírásai szerint hitelesítik.", params: [["Mérési időköz", "általában 15 perc", J]], links: ["mvswitch", "balance"] };
  ST_PARTS.signal = { name: "Rendszerirányítói és piaci jelek", group: "Szabályozás", role: "A tároló működését kívülről a piaci menetrend (például a másnapi piac árai) és a rendszerirányító parancsai adják: frekvenciatartó tartalék aktiválása vagy kiegyenlítő energia. Az EMS ezeket a jeleket fordítja teljesítményparancsra; a rendszerbiztonságot érintő rendszerirányítói parancs általában elsőbbséget élvez a piaci menetrenddel szemben.", params: [["Frekvenciatartó parancs frissítése", "kb. 2 és 10 s között", J]], links: ["ems", "pcs"] };
  ST_PARTS.balance = { name: "Energiamérleg és veszteségek", group: "Mérleg", role: "A hálózatból felvett energia egy része hő formájában elvész, mielőtt a tároló visszaadná. A veszteség forrásai: az akkumulátor belső ellenállása, az inverter és a transzformátor, valamint a hűtés és a segédüzem fogyasztása. A körfolyamat-hatásfok (hálózat – akkumulátor – hálózat) a teljes ciklus veszteségét egyetlen számban fejezi ki; ezt mutatja a rajzon a sáv zöld része.", params: [["Körfolyamat-hatásfok", "kb. 80 és 92 % között", J]], links: ["pcs", "meter", "thermal"] };
  ST_PARTS.racks.links = ["cells", "bms", "dcbus"]; ST_PARTS.bms.links = ["racks", "cells", "ems"]; ST_PARTS.dcbus.links = ["racks", "pcs"]; ST_PARTS.pcs.links = ["dcbus", "acsw", "ems"];
  ST_PARTS.mvtrafo.links = ["acsw", "mvswitch"]; ST_PARTS.mvswitch.links = ["mvtrafo", "meter"]; ST_PARTS.thermal.links = ["racks", "vent"]; ST_PARTS.fire.links = ["vent", "bms"]; ST_PARTS.ems.links = ["bms", "pcs", "signal"];

  function storageScene(v) {
    var P_ = v.P, dir = P_ >= 0, still = P_ === 0, sp = secsOf(Math.abs(P_), 0, 100, 3.4, 1.2), s = "", i, rev = !dir;
    var FR = function (x, y, w, h) { return LN([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], "pl-thin"); };
    // ---- 1. konténer metszete
    s += FR(10, 20, 395, 284) + T(20, 38, "Akkumulátor-konténer (metszet, elvi)", "b", "start");
    s += R(24, 48, 368, 238, "pl-eq2", 6);
    s += PART("thermal", [34, 54, 348, 36], R(38, 58, 340, 24, "pl-eq", 3) + T(208, 74, "légkondicionálás / folyadékhűtés", "mu xs"), "therm");
    s += PIPE([[208, 82], [208, 226]], "cool", { layer: "therm", secs: 2.8 }) + PIPE([[60, 226], [60, 90], [90, 90]], "cool", { layer: "therm", secs: 2.8, rev: true }) + PIPE([[356, 226], [356, 90], [326, 90]], "cool", { layer: "therm", secs: 2.8, rev: true });
    var rx = [44, 94, 144, 236, 286, 336], rk = "";
    rx.forEach(function (x) {
      rk += R(x, 100, 40, 116, "pl-eq", 3);
      for (i = 0; i < 8; i++) rk += LN([[x + 4, 108 + i * 13.5], [x + 36, 108 + i * 13.5]], "pl-thin");
    });
    s += PART("racks", [38, 96, 316, 124], rk);
    s += PART("cells", [38, 96, 40, 124], "");
    s += PIPE([[64, 216], [64, 232], [356, 232]], "dc", { secs: sp, still: still, rev: rev });
    [114, 164, 256, 306].forEach(function (x) { s += PIPE([[x, 216], [x, 232]], "dc", { still: true }); });
    s += LN([[44, 244], [376, 244]], "pl-thin pl-dash") + G("ctl", LN([[44, 244], [376, 244]], "pl-thin pl-dash"));
    s += T(44, 258, "BMS-busz (CAN, Ethernet)", "mu xs", "start");
    s += PART("fire", [150, 262, 150, 22], T(225, 278, "füst-, gázérzékelők · oltóanyag", "mu xs"), "ctl");
    s += PART("vent", [322, 40, 70, 16], R(332, 44, 50, 6, "pl-eq", 2) + T(357, 36, "szellőzőpanel", "mu xs"));
    s += PART("dcbus", [380, 214, 66, 36], PIPE([[356, 232], [440, 232]], "dc", { secs: sp, still: still, rev: rev }) + SYM.breaker(412, 232, true) + T(412, 252, "DC-védelem", "mu xs"));
    // ---- 2. cella – modul – rack
    s += FR(10, 314, 395, 226) + T(20, 332, "Cella → modul → rack, felügyeleti szintek", "b", "start");
    s += R(30, 354, 30, 56, "pl-eq", 8) + T(45, 426, "cella", "b xs") + T(45, 438, "kb. 3,2 V", "mu xs");
    s += LN([[64, 382], [88, 382]], "pl-thin");
    s += R(92, 354, 96, 56, "pl-eq2", 3);
    for (i = 0; i < 4; i++) s += R(98 + i * 22, 362, 16, 40, "pl-eq", 4);
    s += T(140, 426, "modul", "b xs") + T(140, 438, "kb. 45 V", "mu xs");
    s += LN([[192, 382], [216, 382]], "pl-thin");
    s += R(220, 340, 64, 86, "pl-eq", 3);
    for (i = 0; i < 7; i++) s += LN([[224, 350 + i * 11], [280, 350 + i * 11]], "pl-thin");
    s += T(252, 440, "rack", "b xs") + T(252, 452, "kb. 1000–1300 V", "mu xs");
    s += T(300, 378, "több rack", "mu xs", "start") + T(300, 390, "párhuzamosan", "mu xs", "start");
    s += PART("bms", [24, 464, 360, 66], R(30, 470, 92, 30, "pl-eq", 3) + T(76, 482, "cella-", "b xs") + T(76, 493, "felügyelet", "b xs") + LN([[124, 485], [142, 485]], "pl-thin") + R(146, 470, 92, 30, "pl-eq", 3) + T(192, 482, "rack-", "b xs") + T(192, 493, "BMS", "b xs") + LN([[240, 485], [258, 485]], "pl-thin") + R(262, 470, 112, 30, "pl-eq", 3) + T(318, 482, "rendszer-", "b xs") + T(318, 493, "BMS", "b xs") + T(204, 520, "cellafeszültség, hőmérséklet → kiegyenlítés, védelem → EMS", "mu xs"), "ctl");
    // ---- 3. inverter és váltakozó áramú oldal
    s += R(470, 150, 210, 168, "pl-eq", 6);
    s += PART("pcs", [470, 150, 210, 168], T(575, 170, "Kétirányú inverter (PCS)", "b") + T(575, 184, "töltés és kisütés is", "mu xs") + R(480, 205, 56, 44, "pl-eq2", 3) + T(508, 224, "DC-kör", "b xs") + T(508, 236, "kond.", "mu xs") + R(544, 205, 56, 44, "pl-eq2", 3) + T(572, 224, "IGBT", "b xs") + T(572, 236, "híd", "mu xs") + R(608, 205, 62, 44, "pl-eq2", 3) + T(639, 224, "LCL", "b xs") + T(639, 236, "szűrő", "mu xs") + T(575, 290, "kétirányú teljesítményáramlás", "mu xs") + T(575, 304, "hatásfok kb. 98 %", "mu xs"));
    s += PIPE([[440, 232], [470, 232]], "dc", { secs: sp, still: still, rev: rev }) + PIPE([[536, 227], [544, 227]], "dc", { still: true }) + WIRE([[600, 227], [608, 227]], "", "el");
    s += WIRE([[680, 227], [704, 227]], "", "el") + WIRE([[718, 227], [724, 227]], "", "el");
    s += PART("acsw", [700, 213, 26, 28], SYM.breaker(711, 227, true), "el") + T(722, 262, "megszakító", "mu xs", "end");
    s += B("mvtrafo", 724, 188, 104, 80, "Transzformátor", "0,6 / 20 kV", SYM.trafo(776, 214, 10), "el");
    s += WIRE([[828, 227], [835, 227]], "", "el") + WIRE([[851, 227], [860, 227]], "", "el");
    s += PART("meter", [833, 212, 20, 30], P.circle(843, 227, 8, "pl-eq2") + T(843, 230, "Wh", "b xs"), "el") + T(843, 252, "mérő", "mu xs");
    s += B("mvswitch", 860, 188, 122, 80, "Kapcsolóberendezés", "20 kV, hálózat felé", SYM.breaker(921, 214, true), "el");
    s += WIRE([[982, 227], [990, 227]], "", "el") + arrow(998, 227);
    // ---- 4. EMS és külső jelek
    s += PART("ems", [520, 40, 160, 60], R(525, 46, 150, 48, "pl-eq", 4) + T(600, 64, "energiagazdálkodás (EMS)", "b") + T(600, 80, "töltöttség, teljesítménycél", "mu xs"), "ctl");
    s += PART("signal", [730, 40, 230, 60], R(735, 46, 220, 48, "pl-eq", 4) + T(845, 64, "rendszerirányítói és piaci jelek", "b") + T(845, 80, "menetrend, tartalék-aktiválás", "mu xs"), "ctl");
    s += '<path class="pl-wire pl-dash" data-l="ctl" d="M735 70 H680"/><path class="pl-wire pl-dash" data-l="ctl" d="M600 94 V150"/><path class="pl-wire pl-dash" data-l="ctl" d="M525 70 H440 V244 H376"/>';
    // ---- 5. energiamérleg (a csúszkák szerint)
    var E = Math.abs(P_) * v.t, eta = v.eta / 100, Emax = 400, W = 480, wE = W * Math.min(1, E / Emax), wB = wE * eta;
    s += FR(440, 340, 550, 200) + T(450, 358, "Energiamérleg az időtartam alatt (számított)", "b", "start");
    s += LN([[470, 410], [470 + W, 410]], "pl-thin") + LN([[470, 404], [470, 416]], "pl-thin") + LN([[470 + W, 404], [470 + W, 416]], "pl-thin") + T(470, 428, "0", "mu xs") + T(470 + W, 428, "400 MWh", "mu xs", "end");
    if (E > 0) s += '<rect class="pl-eq" x="470" y="376" width="' + wB.toFixed(1) + '" height="28" style="fill:color-mix(in srgb,var(--pl-el) 55%,var(--surface))"/><rect class="pl-eq" x="' + (470 + wB).toFixed(1) + '" y="376" width="' + (wE - wB).toFixed(1) + '" height="28" style="fill:color-mix(in srgb,var(--c2) 55%,var(--surface))"/>';
    s += PART("balance", [440, 340, 550, 200], T(470, 452, dir ? (still ? "készenlét: nincs energiaáramlás" : "kisütés: a tároló a hálózatba táplál") : "töltés: a tároló a hálózatból vesz fel", "v", "start") + T(470, 474, "átvitt energia: " + nf(E, 0) + " MWh", "v", "start") + T(470, 492, "visszanyerhető: " + nf(E * eta, 0) + " MWh (borostyán)", "mu", "start") + T(470, 510, "veszteség hő formájában: " + nf(E * (1 - eta), 0) + " MWh (narancs)", "mu", "start") + T(470, 528, "forrásai: akkumulátor, inverter, transzformátor, hűtés és segédüzem", "mu xs", "start"));
    return s;
  }

  SC.storage = {
    id: "storage", title: "Akkumulátoros tároló – részletes séma (konténeres, lítium-ion)",
    lead: "A konténer metszete (rackek, hűtés, tűzjelzés, szellőzőpanel), a cellától a rackig vezető felépítés és a háromszintű felügyelet, az egyenáramú kör, a kétirányú inverter, a transzformátor, a mérő és a hálózati kapcsolat, az EMS a külső jelekkel, valamint a számított energiamérleg. A mozgás iránya a töltést vagy a kisütést mutatja. Kattints egy elemre az adatlapjáért; a csúszkákkal a teljesítményt, az időtartamot és a hatásfokot állíthatod.",
    viewBox: "0 0 1000 560",
    alt: "Akkumulátoros energiatároló rajza kattintható elemekkel: konténer metszete rackekkel, hűtés, tűzjelzés és szellőztetés, cella–modul–rack hierarchia, háromszintű felügyelet (BMS), egyenáramú védelem, kétirányú inverter, megszakító, transzformátor, mérő, kapcsolóberendezés, energiagazdálkodó rendszer, rendszerirányítói jelek, energiamérleg",
    layers: [{ id: "dc", label: "Egyenáramú oldal", color: "var(--c5)" }, { id: "el", label: "Váltakozó áramú oldal, kivezetés", color: "var(--pl-el)" }, { id: "ctl", label: "Felügyelet és szabályozás", color: "var(--ink2)" }, { id: "therm", label: "Hűtés", color: "var(--pl-cy)" }],
    parts: ST_PARTS,
    tour: ["racks","cells","bms","thermal","vent","fire","dcbus","pcs","acsw","mvtrafo","meter","mvswitch","ems","signal","balance"],
    controls: [{ id: "P", label: "Teljesítmény (pozitív: betáplál, negatív: tölt)", min: -100, max: 100, step: 10, value: 50, unit: "MW" }, { id: "t", label: "Időtartam", min: 1, max: 4, step: 1, value: 2, unit: "óra" }, { id: "eta", label: "Körfolyamat-hatásfok (hálózat – akkumulátor – hálózat)", min: 80, max: 92, step: 1, value: 86, unit: "%" }],
    scene: function (vals) { return storageScene(vals); },
    calc: function (vals) {
      var r = SC.physics.storage(vals.P, vals.t, vals.eta / 100);
      return {
        rows: [["Üzemmód", r.mode], ["Energia az időtartam alatt", nf(r.e, 0) + " MWh"], ["Egy teljes ciklusban visszanyerhető ennyi töltött energiából", nf(r.back, 0) + " MWh"], ["Veszteség a teljes ciklusban (hő)", nf(r.loss, 0) + " MWh"], ["Energia / teljesítmény arány", nf(vals.t, 0) + " óra"]],
        formula: "E = |P| · t;  visszanyerhető = η · E;  veszteség = (1 − η) · E",
        assume: "Feltevések (nagyságrendek, nem egy konkrét tároló adatai): a körfolyamat-hatásfok a töltés és a kisütés együttes hatásfoka a hálózati csatlakozási ponton mérve; a hűtés és a segédüzem fogyasztását is tartalmazza. Az akkumulátor tárolt energiája (MWh) külön adat, a teljesítménytől (MW) független."
      };
    },
    intro: "Az akkumulátoros tároló a villamos energiát vegyi energiaként tárolja: töltéskor a hálózatból vesz fel, kisütéskor visszaad. A mozgás iránya mutatja az üzemmódot. Az elemek jellemző értékei nagyságrendek.",
    note: "Elvi séma, nem egy konkrét tároló pontos rajza. A számított értékek szemléltetők. Az egyes tárolók valós üzemállapotáról nincs nyilvános, erőművenkénti mérés, ezért a séma az élő adat hiányában áll."
  };

  // ============================================================ 4. BIOMASSZA- ÉS BIOGÁZERŐMŰ (két nézet)
  var BIO_PARTS = {
    // ---- biomassza és hulladék: kazán + gőzturbina
    fuelstore: { name: "Tüzelőanyag-tároló és adagoló", group: "Tüzelés", role: "A faapríték, a mezőgazdasági melléktermék vagy a hulladék a tárolóból adagolón át jut a kazánba. A nedvesség és a fűtőérték erősen ingadozik, ezért az adagolás szabályozása a tüzelés fontos feladata.", params: [["Alsó fűtőérték (faapríték)", "kb. 8 és 12 MJ/kg között", J]], links: ["grate"] },
    grate: { name: "Mozgórostély és tűztér", group: "Tüzelés", role: "A tüzelőanyag a mozgó rostélyon szárad, gázosodik és ég el; az égéslevegőt több helyen vezetik be. A hulladékot a rostély folyamatosan továbbítja, a salak a rostély végén hullik a salakeltávolítóba.", params: [["Tűztér hőmérséklete", "kb. 850 és 1100 °C között", J]], links: ["fuelstore", "boiler"] },
    boiler: { name: "Gőzkazán", group: "Gőzkör", role: "A füstgáz hőjét víz-gőz körben hasznosítja, és túlhevített gőzt állít elő. A biomassza hamuja és a hulladék korróziós gázai miatt a gőzparaméterek a szénerőművekénél szerényebbek, ezért a hatásfok kisebb.", params: [["Gőzparaméterek", "kb. 4 és 9 MPa, 400 és 480 °C között", J]], links: ["grate", "turbine", "fluegas"] },
    fluegas: { name: "Füstgáztisztítás", group: "Füstgáztisztítás", role: "A pernyét porszűrő (zsákos szűrő vagy elektrofilter), a savas gázokat gázmosó vagy adalékanyag köti meg; hulladéknál további lépések is vannak (például aktív szén a nehézfémekre és a dioxinra). A kibocsátást folyamatosan mérik.", params: [["Pornak a kibocsátás-határértéke", "kb. 5 és 10 mg/m³", J]], links: ["boiler", "stack"] },
    stack: { name: "Kémény", group: "Füstgáztisztítás", role: "A megtisztított füstgázt a magasba vezeti. A kémény kibocsátásmérése a hatóság felé is adatot szolgáltat, a határérték-túllépés üzemzavarnak számít.", params: [["Magasság", "kb. 40 és 100 m között", J]], links: ["fluegas"] },
    turbine: { name: "Gőzturbina (szabályozott gőzvételes)", group: "Gőzkör", role: "A túlhevített gőz a turbinában kitágul, és forgatja a generátort; a hőigénynek megfelelő mennyiségű gőzt a turbina közbülső csonkján vezetik a hőcserélőbe. A kisebb biomassza-erőműveknél a turbina egyszerűbb, kis fordulatszámú is lehet.", params: [["Fordulatszám", "kb. 3000 1/min (50 Hz-nél)", J]], links: ["boiler", "generator", "heat", "condenser"] },
    generator: { name: "Generátor", group: "Villamos oldal", role: "Szinkrongenerátor, a turbinával közös tengelyen. A kapocsfeszültséget transzformátor emeli a csatlakozási hálózat szintjére; a kisebb gépek közvetlenül a középfeszültségű hálózatra csatlakoznak.", params: [["Kapocsfeszültség", "kb. 6 és 10 kV között", J]], links: ["turbine", "trafo"] },
    condenser: { name: "Kondenzátor és hűtés", group: "Gőzkör", role: "A turbinából kilépő gőz lecsapódik, és a kondenzátum visszatér a kazánba. Fűtőerőműben a gőz nagy része már hőcserélőben csapódik le, így a kondenzátor csak a villamos termelésre szánt gőzt veszi át.", params: [["Kondenzátornyomás", "kb. 5 és 10 kPa (abszolút) között", J]], links: ["turbine"] },
    heat: { name: "Távfűtési hőcserélő (hőkiadás)", group: "Hőkiadás", role: "A turbinából vett gőz a hőcserélőben lecsapódik, és a hőjét a távfűtés vizének adja át. A biomassza- és hulladékerőművek nagy részét a hőigény méretezi, ezért villamos termelésük a fűtési idényben magasabb lehet.", params: [["Hőkiadás a tüzelőhő hányadában", "kb. 20 és 50 % között", J]], links: ["turbine"] },
    trafo: { name: "Transzformátor és hálózati kivezetés", group: "Villamos oldal", role: "A generátor feszültségét a hálózat szintjére emeli (jellemzően 20 vagy 120 kV), és megszakítóval kapcsolja a hálózatra. A tüzelés és a segédüzem saját villamosenergia-igényét a generátorkörből fedezik.", params: [["Csatlakozási feszültség", "20 vagy 120 kV", J]], links: ["generator"] },
    // ---- biogáz: fermentor + gázmotor
    substrate: { name: "Alapanyag-adagoló", group: "Biogázüzem", role: "A szerves anyagot (trágya, szilázs, élelmiszeripari melléktermék) adagolón át juttatják a fermentorba. Az alapanyag összetétele határozza meg a gázhozamot és a metántartalmat, ezért az adagolás folyamatos és egyenletes.", params: [["Szárazanyag-tartalom", "kb. 8 és 15 % között", J]], links: ["digester"] },
    digester: { name: "Fermentor (rothasztó)", group: "Biogázüzem", role: "Oxigénmentes, zárt tartályban, kb. 40 °C-on a baktériumok a szerves anyagot lebontják, és biogázt termelnek. A hőmérsékletet fűtéssel tartják; a kirothadt anyag (digestátum) trágyaként hasznosítható.", params: [["Üzemi hőmérséklet (mezofil)", "kb. 38 és 42 °C között", J], ["Tartózkodási idő", "kb. 30 és 60 nap között", J]], links: ["substrate", "mixer", "gasholder"] },
    mixer: { name: "Keverő", group: "Biogázüzem", role: "A fermentorban lassan forgó keverő egyenletesen osztja el az anyagot és a hőt, és megakadályozza az úszóréteg és az üledék kialakulását. A keverő a biogázüzem legnagyobb saját fogyasztói közé tartozik.", params: [["Keverő fordulatszáma", "kb. 5 és 30 1/min között", J]], links: ["digester"] },
    gasholder: { name: "Gáztároló (membrántető)", group: "Biogázüzem", role: "A fermentor feletti rugalmas membrán a termelt biogázt tárolja, így a gázmotor egyenletesen kapja a gázt. A membrán a nyomást is szabályozza; túlnyomásnál biztonsági szelep ereszt, vagy a gázt fáklyán elégetik.", params: [["Tárolt gáz", "a termelés néhány órája", J]], links: ["digester", "gastreat"] },
    gastreat: { name: "Gázkezelés (szárítás, kéntelenítés)", group: "Biogázüzem", role: "A biogáz nedvességet és kén-hidrogént tartalmaz, amely a motort korrodálja. A gázt lehűtéssel szárítják, a kén-hidrogént biológiai kéntelenítéssel (kevés levegő bevezetésével) vagy aktív szénnel távolítják el.", params: [["Metántartalom (nyers biogáz)", "kb. 50 és 65 % között", J]], links: ["gasholder", "engine"] },
    engine: { name: "Gázmotor (kapcsolt hő- és villamosenergia-termelés)", group: "Erőgép", role: "A biogáz hajtja a belsőégésű dugattyús motort, a motor a generátort. A kipufogógáz és a motorhűtés hőjét hőcserélő hasznosítja, így a tüzelőanyag energiájának nagy része hasznosul. A motor fordulatszáma a hálózati frekvenciához kötött.", params: [["Villamos hatásfok", "kb. 35 és 42 % között", J]], links: ["gastreat", "bgenerator", "bheat"] },
    bgenerator: { name: "Generátor", group: "Villamos oldal", role: "Szinkron- vagy aszinkrongenerátor, a motor tengelyén. A biogázerőművek jellemzően a kis- vagy középfeszültségű hálózatra csatlakoznak; a hálózatra kapcsolás az elosztó hálózati szabályzat szerint történik.", params: [["Kapocsfeszültség", "kb. 0,4 és 10 kV között", J]], links: ["engine", "btrafo"] },
    bheat: { name: "Hőhasznosítás (fermentorfűtés és külső fogyasztó)", group: "Hőkiadás", role: "A hő egy része a fermentor fűtésére megy, a többi távfűtésre, szárításra vagy üvegház-fűtésre hasznosul. Nyáron a hő egy része gyakran elvész, ezért az erőmű gazdaságossága a hőértékesítésen is múlik.", params: [["Hasznosítható hő (becslés)", "a tüzelőteljesítmény kb. 45 %-a", J]], links: ["engine", "digester"] },
    btrafo: { name: "Transzformátor és hálózati csatlakozás", group: "Villamos oldal", role: "A generátor feszültségét a csatlakozási szintre (jellemzően 20 kV) emeli, és megszakítóval kapcsolja a középfeszültségű hálózatra. A mérés rögzíti a betáplált energiát.", params: [["Csatlakozási feszültség", "20 kV", J]], links: ["bgenerator"] }
  };
  // ---- új adatlapok: kazános (gőzturbinás) nézet
  BIO_PARTS.feeder = { name: "Adagoló (tolórúd vagy csiga)", group: "Tüzelés", role: "Az adagoló egyenletes mennyiségben juttatja a tüzelőanyagot a rostélyra. A tüzelőanyag-mennyiséget a kazán gőznyomása és a tűztér hőmérséklete alapján szabályozzák. Az adagolóban a tűz visszaégését megakadályozó elzáró és oltóvíz-bekötés van.", params: [["Adagolási teljesítmény", "kb. 1 és 20 t/h között", J]], links: ["fuelstore", "grate"] };
  BIO_PARTS.airfan = { name: "Égési levegő ventilátora (elsődleges és másodlagos)", group: "Tüzelés", role: "Az elsődleges levegő a rostély alól áramlik a tüzelőanyagba, szárítja és elgázosítja; a másodlagos levegő a tűztér felső részén a kigázosodott éghető gázokat égeti el. A két levegőág aránya határozza meg az égés minőségét és a nitrogén-oxidok keletkezését.", params: [["Levegőtöbblet az égésnél", "kb. 1,3 és 1,8 között (lambda)", J]], links: ["grate", "boiler"] };
  BIO_PARTS.ash = { name: "Salak- és hamueltávolítás", group: "Tüzelés", role: "A rostély végén kihulló salakot vizes vagy száraz salakeltávolító szállítja el, a pernyét (a füstgázból kiszűrt hamut) külön szállítják a szűrőtől. A biomassza hamuja trágyázásra is használható, a hulladékégetésből származó pernye veszélyes hulladékként kezelendő.", params: [["Hamutartalom (faapríték)", "kb. 1 és 3 % között", J]], links: ["grate", "fluegas"] };
  BIO_PARTS.eco = { name: "Tápvíz-előmelegítő (economizer)", group: "Gőzkör", role: "A kazán után a füstgáz még forró, ezért csőkötegben a kazán tápvizét melegíti elő, így kevesebb tüzelőanyag kell a víz forráspontig való hevítéséhez. A füstgáz nem hűthető a harmatpont alá, mert a savas kondenzátum korrodálja a csöveket.", params: [["Füstgáz-hőmérséklet a kilépésnél", "kb. 130 és 180 °C között", J]], links: ["boiler", "bfeedpump", "fluegas"] };
  BIO_PARTS.idfan = { name: "Füstgázventilátor (szívó)", group: "Füstgáztisztítás", role: "A füstgázt a kazánon és a szűrőn át a kéményhez szívja, így a tűztérben enyhe depresszió (légköri nyomás alatti nyomás) marad, és a füstgáz nem jut ki a kazánházba. Fordulatszám-szabályozással állítják, a tűztér nyomásszabályzója vezérli.", params: [["Tűztérnyomás", "kb. −20 és −50 Pa között", J]], links: ["fluegas", "stack"] };
  BIO_PARTS.cems = { name: "Kibocsátásmérő (folyamatos mérés)", group: "Füstgáztisztítás", role: "A kéményben folyamatosan mérik a port, a szén-monoxidot, a nitrogén-oxidokat, a kén-dioxidot és az oxigéntartalmat, hulladéknál további összetevőket is. Az adatokat a hatósághoz továbbítják; a határérték-túllépés üzemzavar, amelyet jelenteni kell.", params: [["Mért összetevők", "por, CO, NOx, SO₂, O₂", J]], links: ["stack", "fluegas"] };
  BIO_PARTS.bfeedpump = { name: "Tápszivattyú", group: "Gőzkör", role: "A kondenzátumot a kazán nyomására emeli, és az előmelegítőn át a gőzdobba nyomja. A kazán vízszintszabályzója a szivattyú mennyiségét vagy a szabályzószelepet állítja. A szivattyú leállása a kazán vízhiányához és gyors védelmi leállításához vezet.", params: [["Szállítási nyomás", "kb. 5 és 12 MPa között", J]], links: ["condenser", "eco", "boiler"] };
  BIO_PARTS.bgcb = { name: "Generátor-megszakító", group: "Villamos oldal", role: "A generátort választja le a transzformátorról és a hálózatról. Zárt állapotban a gép a hálózatra termel; indításkor a szinkronizálás után zár, hiba esetén a védelem leoldja. A kisebb erőműveknél gyakran a generátor feszültségszintjén van, a transzformátor előtt.", params: [["Névleges feszültség", "kb. 0,4 és 10 kV között", J]], links: ["generator", "bgenerator", "trafo", "btrafo"] };
  BIO_PARTS.bmeter = { name: "Elszámolási mérő", group: "Villamos oldal", role: "A hálózati csatlakozásnál méri a betáplált (és a segédüzemhez vételezett) villamos energiát Wh-ban. A mérés adja az értékesítés és a megújuló-támogatás elszámolásának alapját, ezért hitelesített mérőt és előírt mérési időközt használnak.", params: [["Mérési időköz", "általában 15 perc", J]], links: ["trafo", "btrafo"] };
  BIO_PARTS.bbalance = { name: "Energiamérleg (kazános üzem)", group: "Mérleg", role: "A tüzelőanyaggal bevitt hőteljesítményből a hatásfoknak megfelelő rész villamos teljesítmény lesz, a távfűtésnek kiadott hő a hőkiadási aránytól függ, a többi veszteség (füstgáz, kondenzátor, sugárzás). A fűtőerőműben a tüzelőanyag-hasznosítás ezért sokkal nagyobb, mint a tisztán villamos termelésnél.", params: [["Tüzelőanyag-hasznosítás kapcsolt termelésnél", "kb. 70 és 90 % között", J]], links: ["boiler", "turbine", "heat"] };
  // ---- új adatlapok: biogázüzem
  BIO_PARTS.dryer = { name: "Gázszárító (hűtő)", group: "Biogázüzem", role: "A fermentorból kilépő biogáz nedvességgel telített. A gázt lehűtik (kb. 5 °C-ra), a víz kicsapódik, a kondenzátumot elvezetik, a gázt utána kissé felmelegítik. A száraz gáz kevésbé korrodál, és a gázmotor jobban működik vele.", params: [["Harmatpont a szárítás után", "kb. 5 °C", J]], links: ["gasholder", "gastreat"] };
  BIO_PARTS.flare = { name: "Fáklya (biztonsági gázégetés)", group: "Biogázüzem", role: "Ha a motor áll, vagy a gáztároló megtelik, a felesleges biogázt a fáklyán égetik el, mert a metán erős üvegházhatású gáz, és a gáz nem engedhető a levegőbe. A fáklya a gázrendszer biztonsági eleme: túlnyomásnál a gáztároló szelepe is ide vezet.", params: [["Az égetés hőmérséklete", "kb. 900 és 1100 °C között", J]], links: ["gasholder", "gastreat", "engine"] };
  BIO_PARTS.exhx = { name: "Kipufogógáz- és motorhűtő-hőcserélő", group: "Hőkiadás", role: "A gázmotor hőjének nagy része a kipufogógázban és a motor hűtővizében van. A hőcserélők a forró kipufogógázból és a hűtőközegből meleg vizet állítanak elő, amely a fermentort és a külső fogyasztót fűti. A kipufogógázt savas harmatpont fölött kell tartani.", params: [["Előremenő víz hőmérséklete", "kb. 80 és 95 °C között", J]], links: ["engine", "bheat"] };
  BIO_PARTS.digestate = { name: "Digestátum-tároló", group: "Biogázüzem", role: "A kirothadt, folyékony anyag (digestátum) a végtárolóba kerül, ahonnan szerves trágyaként kiszállítják a földekre. A tároló fedett, mert a maradék gáz és az ammónia nem juthat a levegőbe; a maradékgáz a gáztárolóba vezethető.", params: [["Tárolási idő", "kb. 3 és 6 hónap között", J]], links: ["digester"] };
  BIO_PARTS.gbalance = { name: "Energiamérleg (biogázüzem)", group: "Mérleg", role: "A biogáz tüzelőteljesítményének a gázmotor hatásfokának megfelelő része villamos teljesítmény, kb. 45 %-a hasznosítható hő, a többi veszteség. A hasznosítható hő egy része a fermentor fűtésére megy, a többit értékesíteni kell, hogy az üzem gazdaságos legyen.", params: [["Hasznosítható hő a tüzelőteljesítményből", "kb. 45 %", J]], links: ["engine", "bheat", "bgenerator"] };
  BIO_PARTS.fuelstore.links = ["feeder", "grate"]; BIO_PARTS.grate.links = ["fuelstore", "feeder", "airfan", "boiler", "ash"]; BIO_PARTS.boiler.links = ["grate", "airfan", "eco", "fluegas", "turbine", "bbalance"];
  BIO_PARTS.fluegas.links = ["eco", "idfan", "stack", "ash"]; BIO_PARTS.stack.links = ["idfan", "cems", "fluegas"]; BIO_PARTS.turbine.links = ["boiler", "generator", "condenser", "heat"];
  BIO_PARTS.generator.links = ["turbine", "bgcb", "trafo"]; BIO_PARTS.condenser.links = ["turbine", "bfeedpump"]; BIO_PARTS.heat.links = ["turbine", "bbalance"]; BIO_PARTS.trafo.links = ["bgcb", "bmeter", "generator"];
  BIO_PARTS.substrate.links = ["digester"]; BIO_PARTS.digester.links = ["substrate", "mixer", "gasholder", "digestate", "bheat"]; BIO_PARTS.gasholder.links = ["digester", "dryer", "flare"];
  BIO_PARTS.gastreat.name = "Biológiai kéntelenítés"; BIO_PARTS.gastreat.links = ["dryer", "engine", "flare"]; BIO_PARTS.engine.links = ["gastreat", "bgenerator", "exhx", "flare", "gbalance"];
  BIO_PARTS.bgenerator.links = ["engine", "bgcb", "btrafo"]; BIO_PARTS.bheat.links = ["exhx", "digester", "gbalance"]; BIO_PARTS.btrafo.links = ["bgcb", "bmeter", "bgenerator"];
  var BIO_STEAM_IDS = ["fuelstore", "feeder", "grate", "airfan", "ash", "boiler", "eco", "fluegas", "idfan", "stack", "cems", "turbine", "generator", "condenser", "bfeedpump", "heat", "bgcb", "trafo", "bmeter", "bbalance"];
  var BIO_GAS_IDS = ["substrate", "digester", "mixer", "gasholder", "dryer", "gastreat", "flare", "engine", "bgenerator", "exhx", "bheat", "digestate", "bgcb", "btrafo", "bmeter", "gbalance"];
  function pick(ids) { var o = {}; ids.forEach(function (i) { o[i] = BIO_PARTS[i]; }); return o; }
  var BIO_FR = function (x0, y0, w, h) { return LN([[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h], [x0, y0]], "pl-thin"); };
  // három szakaszos energiamérleg-sáv (villamos, hő, veszteség)
  function bioBar(fuel, el, heat, max, unit, x0, W) {
    var k = W / max, wE = el * k, wH = heat * k, wL = Math.max(0, fuel - el - heat) * k;
    return '<rect class="pl-eq" x="' + x0 + '" y="504" width="' + wE.toFixed(1) + '" height="22" style="fill:color-mix(in srgb,var(--pl-el) 55%,var(--surface))"/>' +
      '<rect class="pl-eq" x="' + (x0 + wE).toFixed(1) + '" y="504" width="' + wH.toFixed(1) + '" height="22" style="fill:color-mix(in srgb,var(--c5) 55%,var(--surface))"/>' +
      '<rect class="pl-eq" x="' + (x0 + wE + wH).toFixed(1) + '" y="504" width="' + wL.toFixed(1) + '" height="22" style="fill:color-mix(in srgb,var(--c2) 55%,var(--surface))"/>' +
      LN([[x0, 531], [x0 + W, 531]], "pl-thin") + T(x0, 541, "0", "mu xs") + T(x0 + W, 541, nf(max, 0) + " " + unit + " tüzelőanyag", "mu xs", "end");
  }

  function bioSteamScene(v) {
    var sp = secsOf(v.F, 10, 150, 3.4, 1.4), s = "", r = SC.physics.biosteam(v.F, v.eta, v.h), i;
    s += BIO_FR(10, 20, 980, 255) + T(20, 38, "Tüzelés, kazán és füstgázút", "b", "start") + BIO_FR(10, 286, 640, 196) + T(20, 304, "Gőz–víz kör és hőkiadás", "b", "start") + BIO_FR(660, 286, 330, 196) + T(670, 304, "Villamos kivezetés", "b", "start") + BIO_FR(10, 492, 980, 56);
    // tüzelőanyag, adagoló, rostély
    s += PIPE([[10, 120], [34, 120]], "biomass", { secs: sp, still: true });
    s += PART("fuelstore", [24, 60, 110, 140], POLY([[30, 70], [128, 70], [118, 190], [40, 190]], "pl-eq2") + [48, 72, 96].map(function (x) { return LN([[x, 80], [x, 182]], "pl-thin"); }).join("") + T(79, 212, "tüzelőanyag-tároló", "mu xs"));
    s += PIPE([[128, 192], [138, 192]], "biomass", { secs: sp });
    s += PART("feeder", [136, 176, 90, 40], R(138, 180, 84, 24, "pl-eq", 4) + [152, 166, 180, 194, 208].map(function (x) { return LN([[x, 182], [x + 8, 202]], "pl-thin"); }).join("") + T(180, 216, "adagoló", "mu xs"));
    s += PIPE([[222, 192], [242, 192]], "biomass", { secs: sp });
    s += PART("boiler", [236, 44, 205, 178], R(236, 56, 205, 166, "pl-eq", 8) + R(250, 32, 150, 14, "pl-eq2", 7) + LN([[352, 56], [352, 170]], "pl-line") + [370, 384, 398, 412, 426].map(function (x) { return LN([[x, 72], [x, 160]], "pl-thin"); }).join("") + T(300, 86, "tűztér", "mu xs") + T(398, 180, "túlhevítő, kazáncsövek", "mu xs") + T(325, 34 - 0, "gőzdob", "mu xs"));
    s += PART("grate", [240, 160, 108, 60], [0, 1, 2, 3, 4].map(function (k) { return LN([[246 + k * 20, 196 - k * 2], [262 + k * 20, 200 - k * 2]], "pl-line"); }).join("") + SYM.flame(270, 168, 1.1) + SYM.flame(310, 172, 1.2) + T(294, 214, "mozgórostély", "b xs"));
    s += PART("ash", [240, 224, 110, 40], POLY([[240, 224], [350, 224], [330, 258], [260, 258]], "pl-eq2") + T(295, 250, "salak, hamu", "mu xs"));
    s += PART("airfan", [384, 234, 72, 34], P.circle(400, 250, 12, "pl-eq2") + SYM.rotor(400, 250, 9, sp * 0.8) + SYM.motor(434, 250, 10) + LN([[412, 250], [424, 250]], "pl-line") + T(420, 272, "levegő", "mu xs"));
    s += PIPE([[388, 250], [372, 250], [372, 100], [354, 100]], "air", { secs: sp }) + PIPE([[372, 206], [350, 206]], "air", { secs: sp });
    // füstgázút: kazán – economizer – szűrő – ventilátor – kémény
    s += PIPE([[441, 170], [478, 170]], "flue", { secs: sp });
    s += PART("eco", [478, 126, 62, 100], R(478, 130, 62, 90, "pl-eq", 4) + [492, 504, 516, 528].map(function (x) { return LN([[x, 138], [x - 8, 212]], "pl-thin"); }).join("") + T(509, 120, "előmelegítő", "mu xs"));
    s += PIPE([[540, 170], [584, 170]], "flue", { secs: sp });
    s += PART("fluegas", [584, 76, 108, 150], R(584, 84, 108, 140, "pl-eq", 4) + [598, 614, 630, 646, 662, 678].map(function (x) { return LN([[x, 100], [x, 200]], "pl-thin"); }).join("") + T(638, 70, "zsákos szűrő", "b xs"));
    s += PIPE([[692, 170], [716, 170]], "flue", { secs: sp });
    s += PART("idfan", [716, 146, 50, 50], P.circle(741, 171, 20, "pl-eq2") + SYM.rotor(741, 171, 14, sp * 0.8) + T(741, 208, "szívóventilátor", "mu xs"));
    s += PIPE([[766, 171], [824, 171], [824, 54]], "flue", { secs: sp });
    s += PART("stack", [800, 30, 48, 225], POLY([[806, 250], [842, 250], [836, 40], [812, 40]], "pl-eq2") + T(824, 266, "kémény", "b xs"));
    s += PART("cems", [866, 110, 104, 64], R(866, 110, 104, 64, "pl-eq", 4) + LN([[848, 140], [866, 140]], "pl-line") + T(918, 136, "kibocsátás-", "mu xs") + T(918, 150, "mérés", "mu xs") + T(918, 166, "CO · NOx · por", "mu xs"));
    // gőz–víz kör
    s += PIPE([[400, 39], [458, 39], [458, 348]], "steam", { secs: sp }) + T(466, 300, "főgőz", "mu xs", "start");
    s += PART("turbine", [340, 336, 150, 90], POLY([[346, 356], [486, 342], [486, 420], [346, 406]], "pl-eq2") + SYM.rotor(396, 381, 15, sp * 1.1) + SYM.rotor(446, 381, 12, sp * 1.1) + T(416, 438, "gőzturbina", "b xs"));
    s += G("mech", LN([[490, 381], [520, 381]], "pl-thick"));
    s += PART("generator", [520, 355, 64, 54], SYM.gen(552, 382, 24), "mech");
    s += WIRE([[576, 382], [690, 382]], "", "el");
    s += PIPE([[420, 410], [420, 446]], "steam", { secs: sp });
    s += PART("condenser", [350, 446, 130, 32], R(350, 446, 130, 32, "pl-eq", 4) + T(415, 466, "kondenzátor", "b xs"));
    s += PIPE([[360, 418], [360, 432], [240, 432], [240, 406]], "steam", { secs: sp }) + T(300, 428, "gőzvétel", "mu xs");
    s += PART("heat", [156, 330, 130, 76], R(156, 330, 130, 76, "pl-eq", 6) + SYM.tubes(170, 340, 100, 40, 6) + T(221, 396, "távfűtési hőcserélő", "b xs"), "dhs dhr");
    s += PIPE([[156, 350], [30, 350]], "dhs", { secs: sp }) + PIPE([[30, 386], [156, 386]], "dhr", { secs: sp }) + T(92, 344, "előremenő", "mu xs") + T(92, 402, "visszatérő", "mu xs");
    // kondenzátum / tápvíz: kondenzátor → tápszivattyú → előmelegítő → kazán
    s += PIPE([[480, 462], [520, 462]], "water", { secs: sp });
    s += PART("bfeedpump", [520, 446, 40, 32], SYM.pump(540, 462, 11) + "");
    s += PIPE([[552, 462], [590, 462], [590, 250], [509, 250], [509, 226]], "water", { secs: sp }) + T(600, 330, "tápvíz", "mu xs", "start");
    s += PIPE([[478, 140], [441, 140]], "water", { secs: sp });
    // villamos kivezetés
    s += PART("bgcb", [696, 368, 28, 28], SYM.breaker(710, 382, true), "el") + T(710, 408, "megszakító", "mu xs");
    s += WIRE([[690, 382], [696, 382]], "", "el") + WIRE([[724, 382], [756, 382]], "", "el");
    s += B("trafo", 756, 342, 84, 82, "Transzf.", "20 kV", SYM.trafo(798, 372, 10), "el");
    s += WIRE([[840, 382], [908, 382]], "", "el") + PART("bmeter", [908, 366, 32, 32], P.circle(924, 382, 10, "pl-eq2") + T(924, 386, "Wh", "b xs"), "el") + T(924, 412, "mérő", "mu xs");
    s += WIRE([[940, 382], [966, 382]], "", "el") + arrow(974, 382) + T(960, 372, "hálózat", "mu xs", "end");
    // energiamérleg
    s += T(20, 514, "Energiamérleg", "b", "start") + T(20, 530, "(számított)", "mu xs", "start") + bioBar(v.F, r.el, r.heat, 150, "MW", 260, 460);
    s += PART("bbalance", [10, 492, 980, 56], T(740, 516, "villamos: " + nf(r.el, 1) + " MW (borostyán)", "v", "start") + T(740, 532, "hő: " + nf(r.heat, 1) + " MW · veszteség: " + nf(r.loss, 1) + " MW", "mu xs", "start") + T(740, 544, "sávok: villamos, hő, veszteség", "mu xs", "start"));
    return s;
  }
  function bioGasScene(v) {
    var sp = secsOf(v.V, 100, 1000, 3.4, 1.4), s = "", g = SC.physics.biogas(v.V, v.ch4, v.etg);
    s += BIO_FR(10, 20, 560, 262) + T(20, 38, "Fermentáció", "b", "start") + BIO_FR(580, 20, 410, 262) + T(590, 38, "Gázkezelés és gázmotor", "b", "start") + BIO_FR(10, 294, 980, 188) + T(20, 312, "Hőhasznosítás és villamos kivezetés", "b", "start") + BIO_FR(10, 492, 980, 56);
    // alapanyag
    s += PIPE([[10, 214], [34, 214]], "biomass", { secs: sp, still: true });
    s += PART("substrate", [24, 150, 104, 96], POLY([[30, 156], [120, 156], [108, 206], [42, 206]], "pl-eq2") + R(42, 206, 66, 28, "pl-eq", 3) + [52, 64, 76, 88, 100].map(function (x) { return LN([[x, 210], [x + 6, 230]], "pl-thin"); }).join("") + T(76, 250, "alapanyag-adagoló", "mu xs"));
    s += PIPE([[108, 220], [170, 220]], "biomass", { secs: sp });
    // fermentor
    s += PART("digester", [170, 96, 200, 170], R(170, 112, 200, 150, "pl-eq", 10) + LN([[178, 246], [362, 246]], "pl-thin") + T(270, 232, "fermentor", "b xs") + T(270, 246 - 2, "", "mu xs") + T(270, 258, "kb. 40 °C", "mu xs"));
    s += PART("mixer", [250, 140, 36, 96], LN([[268, 112], [268, 210]], "pl-thick") + SYM.rotor(268, 205, 14, sp * 2), "mech");
    s += PART("gasholder", [170, 50, 200, 66], '<path class="pl-eq2" d="M170 116 A100 58 0 0 1 370 116 Z"/>' + T(270, 94, "gáztároló (membrántető)", "mu xs"));
    s += PIPE([[370, 78], [600, 78]], "biogas", { secs: sp });
    s += PIPE([[370, 238], [418, 238]], "dig", { secs: sp });
    s += PART("digestate", [418, 188, 140, 76], R(418, 196, 140, 66, "pl-eq", 8) + '<path class="pl-eq2" d="M418 196 A70 24 0 0 1 558 196 Z"/>' + T(488, 246, "digestátum-tároló", "mu xs"));
    // gázkezelés
    s += PART("dryer", [600, 52, 76, 52], R(600, 52, 76, 52, "pl-eq", 6) + SYM.tubes(608, 60, 60, 24, 5) + T(638, 98, "szárító", "mu xs"));
    s += PIPE([[676, 78], [698, 78]], "biogas", { secs: sp });
    s += PART("gastreat", [698, 52, 76, 52], R(698, 52, 76, 52, "pl-eq", 6) + R(712, 60, 48, 20, "pl-eq2", 3) + T(736, 98, "kéntelenítő", "mu xs"));
    s += PIPE([[774, 78], [790, 78], [790, 138]], "biogas", { secs: sp }) + PIPE([[790, 78], [938, 78]], "biogas", { secs: sp });
    s += PART("flare", [908, 40, 60, 100], POLY([[932, 136], [944, 136], [942, 64], [934, 64]], "pl-eq2") + SYM.flame(938, 48, 0.9) + T(938, 152, "fáklya", "mu xs"));
    // gázmotor és generátor
    s += PART("engine", [650, 138, 150, 100], R(650, 138, 150, 100, "pl-eq", 6) + [672, 700, 728, 756].map(function (x) { return R(x - 9, 148, 18, 26, "pl-eq2", 2); }).join("") + SYM.flame(700, 195, 1.0) + SYM.rotor(764, 205, 13, sp * 1.1) + T(725, 230, "gázmotor", "b xs"));
    s += G("mech", LN([[800, 190], [832, 190]], "pl-thick"));
    s += PART("bgenerator", [832, 160, 64, 60], SYM.gen(864, 190, 24), "mech");
    // hőhasznosítás
    s += PIPE([[725, 238], [725, 262], [475, 262], [475, 332]], "flue", { secs: sp }) + T(600, 256, "kipufogógáz", "mu xs");
    s += PART("exhx", [400, 332, 150, 78], R(400, 332, 150, 78, "pl-eq", 6) + SYM.tubes(412, 342, 126, 36, 6) + T(475, 400, "kipufogó- és motorhűtő-hőcserélő", "mu xs"), "dhs dhr");
    s += PIPE([[400, 358], [330, 358]], "dhs", { secs: sp }) + PIPE([[330, 388], [400, 388]], "dhr", { secs: sp });
    s += PART("bheat", [150, 332, 180, 78], R(150, 332, 180, 78, "pl-eq", 6) + T(240, 366, "hőelosztás", "b xs") + T(240, 382, "fermentorfűtés, külső fogyasztó", "mu xs") + T(240, 398, "", "mu xs"), "dhs dhr");
    s += PIPE([[180, 332], [180, 266]], "dhs", { secs: sp }) + PIPE([[210, 266], [210, 332]], "dhr", { secs: sp });
    s += PIPE([[150, 352], [30, 352]], "dhs", { secs: sp }) + PIPE([[30, 388], [150, 388]], "dhr", { secs: sp }) + T(90, 346, "előremenő", "mu xs") + T(90, 404, "visszatérő", "mu xs");
    // villamos kivezetés
    s += WIRE([[864, 214], [864, 330]], "", "el") + PART("bgcb", [850, 328, 28, 28], SYM.breaker(864, 342, true), "el") + T(826, 346, "megszakító", "mu xs", "end") + WIRE([[864, 356], [864, 376]], "", "el");
    s += B("btrafo", 822, 376, 84, 84, "Transzf.", "20 kV", SYM.trafo(864, 406, 10), "el");
    s += WIRE([[906, 418], [930, 418]], "", "el") + PART("bmeter", [930, 402, 32, 32], P.circle(946, 418, 10, "pl-eq2") + T(946, 422, "Wh", "b xs"), "el") + WIRE([[962, 418], [976, 418]], "", "el") + arrow(984, 418) + T(946, 448, "mérő", "mu xs");
    // energiamérleg
    s += T(20, 514, "Energiamérleg", "b", "start") + T(20, 530, "(számított)", "mu xs", "start") + bioBar(g.fuel, g.el, g.heat, 7000, "kW", 260, 460);
    s += PART("gbalance", [10, 492, 980, 56], T(740, 516, "villamos: " + nf(g.el, 0) + " kW (borostyán)", "v", "start") + T(740, 532, "hő: " + nf(g.heat, 0) + " kW · veszteség: " + nf(g.fuel - g.el - g.heat, 0) + " kW", "mu xs", "start") + T(740, 544, "sávok: villamos, hő, veszteség", "mu xs", "start"));
    return s;
  }

  var bioVariants = [{ id: "steam", label: "Biomassza és hulladék (kazán, gőzturbina)" }, { id: "gas", label: "Biogáz (fermentor, gázmotor)" }];
  SC.bio = {
    id: "bio", title: "Biomassza-, hulladék- és biogázerőmű – részletes séma",
    lead: "Két nézet: a szilárd biomassza vagy hulladék kazános, gőzturbinás erőműve, és a biogázüzem fermentorral és gázmotorral. Kattints egy elemre az adatlapjáért; a csúszkák az adott nézethez tartozó teljesítményt, hatásfokot és hőkiadást állítják.",
    variants: bioVariants, variant: "steam",
    viewBox: "0 0 1000 556",
    alt: "Biomassza- és biogázerőmű rajza kattintható elemekkel: tüzelőanyag-adagoló, rostély, kazán, füstgáztisztítás, gőzturbina, generátor, kondenzátor, hőkiadás, fermentor, gáztároló, gázmotor, transzformátor",
    layers: function (v) {
      return v === "gas" ? [{ id: "biomass", label: "Alapanyag", color: "#9a6b2f" }, { id: "dig", label: "Digestátum", color: "#6b4f33" }, { id: "biogas", label: "Biogáz", color: "var(--c4)" }, { id: "flue", label: "Kipufogógáz", color: "var(--c8)" }, { id: "dhs", label: "Hő (előremenő)", color: "var(--c5)" }, { id: "dhr", label: "Hő (visszatérő)", color: "var(--c7)" }, { id: "mech", label: "Mechanikus (tengely, keverő)", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--pl-el)" }]
        : [{ id: "biomass", label: "Tüzelőanyag", color: "#9a6b2f" }, { id: "air", label: "Égési levegő", color: "var(--muted)" }, { id: "flue", label: "Füstgáz", color: "var(--c8)" }, { id: "steam", label: "Gőz", color: "var(--c2)" }, { id: "water", label: "Víz (kondenzátum, tápvíz)", color: "var(--c1)" }, { id: "dhs", label: "Távfűtés (előremenő)", color: "var(--c5)" }, { id: "dhr", label: "Távfűtés (visszatérő)", color: "var(--c7)" }, { id: "mech", label: "Turbina–generátor tengely", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--pl-el)" }];
    },
    parts: BIO_PARTS,
    controls: [{ id: "F", view: "steam", label: "Tüzelőhő-teljesítmény", min: 10, max: 150, step: 5, value: 60, unit: "MW" }, { id: "eta", view: "steam", label: "Villamos hatásfok", min: 20, max: 32, step: 1, value: 26, unit: "%" }, { id: "h", view: "steam", label: "Hőkiadás a tüzelőhő százalékában", min: 0, max: 50, step: 5, value: 30, unit: "%" }, { id: "V", view: "gas", label: "Biogáz-termelés", min: 100, max: 1000, step: 50, value: 500, unit: "m³/h" }, { id: "ch4", view: "gas", label: "Metántartalom", min: 50, max: 65, step: 1, value: 55, unit: "%" }, { id: "etg", view: "gas", label: "A gázmotor villamos hatásfoka", min: 35, max: 42, step: 1, value: 39, unit: "%" }],
    scene: function (vals, v) { return v === "gas" ? bioGasScene(vals) : bioSteamScene(vals); },
    calc: function (vals, v) {
      if (v === "gas") {
        var g = SC.physics.biogas(vals.V, vals.ch4, vals.etg);
        return {
          rows: [["A biogáz tüzelőteljesítménye (a metán fűtőértéke szerint)", nf(g.fuel, 0) + " kW"], ["Villamos teljesítmény", nf(g.el, 0) + " kW"], ["Hasznosítható hő (becslés)", nf(g.heat, 0) + " kW"], ["Termelt villamos energia egy óra alatt", nf(g.kwh, 0) + " kWh"]],
          formula: "P<sub>tüzelő</sub> = V · x<sub>CH₄</sub> · 35,8 MJ/m³;  P<sub>el</sub> = η · P<sub>tüzelő</sub>;  P<sub>hő</sub> ≈ 0,45 · P<sub>tüzelő</sub>",
          assume: "Feltevések (nagyságrendek, nem egy konkrét üzem adatai): a metán alsó fűtőértéke 35,8 MJ/m³ (normál köbméterenként), a gázmotor hasznosítható hőteljesítménye a tüzelőteljesítmény kb. 45 %-a. A biogáz egyéb összetevőit és a motor részterhelési hatásfokát nem vettük figyelembe."
        };
      }
      var r = SC.physics.biosteam(vals.F, vals.eta, vals.h);
      return {
        rows: [["Villamos teljesítmény (bruttó)", nf(r.el, 1) + " MW"], ["Távfűtési hőteljesítmény", nf(r.heat, 1) + " MW"], ["Veszteség (füstgáz, kondenzátor, egyéb)", nf(r.loss, 1) + " MW"], ["Tüzelőanyag-fogyasztás", nf(r.tph, 1) + " t/h"], ["Üzemanyag-hasznosítás (villamos + hő)", nf(100 * r.total, 0) + " %"]],
        formula: "P<sub>el</sub> = η · P<sub>tüzelőhő</sub>;  P<sub>hő</sub> = h · P<sub>tüzelőhő</sub>;  tüzelőanyag [t/h] = P<sub>tüzelőhő</sub> · 3,6 / H<sub>a</sub>",
        assume: "Feltevések (nagyságrendek, nem egy konkrét erőmű adatai): az alsó fűtőérték 10 MJ/kg (faapríték és hulladék közepes értéke), a hőkiadás a villamos teljesítményt csökkenti, ezt a számítás nem veszi figyelembe. A valós erőműben a hatásfok a terheléstől és a tüzelőanyag nedvességétől függ."
      };
    },
    intro: "A biomassza-, hulladék- és biogázerőmű a szerves anyagban tárolt energiát hasznosítja: kazánban égetve vagy biogázzá erjesztve. A felső gombokkal a két nézet között válthatsz. Az elemek jellemző értékei nagyságrendek, nem egy konkrét erőmű adatai.",
    note: "Elvi séma, nem egy konkrét erőmű pontos rajza. A számított értékek szemléltetők. A konkrét erőmű adatait (tüzelőanyag, kapacitás, hőkiadás, kibocsátási határértékek) az üzemeltető és a hatóság közli, ezeket ide nem vettük át."
  };
  // A két nézet elemei külön; a motor a nézet ábrájából veszi az elemeket (sceneParts), a többit az adatlap-gyűjtemény adja.
  SC.bio.partIdsByView = { steam: BIO_STEAM_IDS, gas: BIO_GAS_IDS };
  SC.bio.tour = ["fuelstore", "feeder", "grate", "airfan", "ash", "boiler", "eco", "fluegas", "idfan", "stack", "cems", "turbine", "generator", "condenser", "bfeedpump", "heat", "bgcb", "trafo", "bmeter", "bbalance", "substrate", "digester", "mixer", "gasholder", "dryer", "gastreat", "flare", "engine", "bgenerator", "exhx", "bheat", "digestate", "btrafo", "gbalance"];
  // Ha egy konkrét erőműnél csak az egyik nézet értelmes (az erőműnézetben), ezek a szövegek váltják a kétnézetű bevezetőt.
  SC.bio.single = {
    steam: { lead: "A szilárd biomassza vagy hulladék útja a tüzelőanyag-tárolótól a kazánon és a gőzturbinán át a hálózatig, a füstgáztisztítás és a hőkiadás. Kattints egy elemre az adatlapjáért; a csúszkákkal a tüzelőhő-teljesítményt, a villamos hatásfokot és a hőkiadást állíthatod.", intro: "A kazánban elégetett biomassza vagy hulladék gőzt termel, amely a turbinán át villamos energiát és távfűtési hőt ad. Az elemek jellemző értékei nagyságrendek, nem egy konkrét erőmű adatai." },
    gas: { lead: "A szerves alapanyag útja az adagolótól a fermentoron és a gázkezelésen át a gázmotorig és a hálózatig, a hőhasznosítással. Kattints egy elemre az adatlapjáért; a csúszkákkal a biogáz mennyiségét, a metántartalmat és a motor hatásfokát állíthatod.", intro: "A fermentorban a baktériumok biogázzá erjesztik a szerves anyagot, a gázmotor ebből villamos energiát és hőt állít elő. Az elemek jellemző értékei nagyságrendek, nem egy konkrét üzem adatai." }
  };

  SC.order2 = (SC.order2 || []).concat(["solar", "wind", "storage", "bio", "kelenfold"]);
  if (typeof module !== "undefined" && module.exports) module.exports = SC;
})(typeof window !== "undefined" ? window : globalThis);
