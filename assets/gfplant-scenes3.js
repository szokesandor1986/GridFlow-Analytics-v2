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

  function pvScene(v) {
    var day = v.G >= 20, sp = secsOf(v.G, 0, 1100, 3.4, 1.2), s = "";
    s += R(0, 430, 1000, 50, "pl-earth");
    // nap és sugarak
    s += P.circle(90, 70, 26, "pl-eq2") + LN([[90, 28], [90, 18]], "pl-thin") + LN([[90, 112], [90, 122]], "pl-thin") + LN([[48, 70], [38, 70]], "pl-thin") + LN([[132, 70], [142, 70]], "pl-thin");
    s += PIPE([[120, 90], [200, 175]], "sun", { secs: sp, still: !day }) + PIPE([[140, 70], [280, 175]], "sun", { secs: sp, still: !day }) + PIPE([[150, 55], [360, 175]], "sun", { secs: sp, still: !day });
    s += T(180, 40, "besugárzás: " + nf(v.G, 0) + " W/m²", "v", "start");
    // tartószerkezet (a modulok mögött), majd a modulok
    s += PART("structure", [150, 250, 330, 80], LN([[200, 250], [200, 320], [280, 250], [280, 320], [360, 250], [360, 320], [440, 250], [440, 320]], "pl-thick"));
    s += T(490, 292, "tartószerkezet", "mu xs", "start");
    s += PART("modules", [150, 180, 330, 80], POLY([[160, 250], [230, 190], [290, 190], [220, 250]], "pl-eq2") + POLY([[240, 250], [310, 190], [370, 190], [300, 250]], "pl-eq2") + POLY([[320, 250], [390, 190], [450, 190], [380, 250]], "pl-eq2"));
    s += T(490, 226, "napelem-modulok", "b", "start");
    // egyenáramú oldal
    s += PART("dccable", [290, 330, 250, 70], T(415, 392, "egyenáramú kábelezés (stringek)", "mu xs"));
    s += PIPE([[240, 320], [240, 360], [540, 360]], "dc", { secs: sp, still: !day });
    s += B("combiner", 540, 330, 100, 60, "DC-elosztó", "string box");
    s += PIPE([[640, 360], [690, 360]], "dc", { secs: sp, still: !day });
    s += B("inverter", 690, 320, 110, 80, "Inverter", "DC → AC");
    s += WIRE([[800, 360], [850, 360]], "", "el");
    s += B("mvtrafo", 850, 320, 100, 80, "Transzformátor", "0,4–0,8 / 20 kV", SYM.trafo(900, 346, 10), "el");
    s += WIRE([[900, 320], [900, 260]], "", "el");
    s += B("mvswitch", 835, 190, 140, 70, "Kapcsolóberendezés", "20 kV, védelem", SYM.breaker(905, 210), "el");
    s += WIRE([[905, 190], [905, 130]], "", "el");
    s += B("grid", 835, 70, 140, 60, "Hálózat", "csatlakozási pont", "", "el");
    s += WIRE([[975, 100], [990, 100]], "", "el") + arrow(998, 100);
    // meteorológiai állomás
    s += PART("met", [560, 40, 200, 70], R(570, 56, 180, 44, "pl-eq", 4) + T(660, 74, "meteorológiai állomás", "b") + T(660, 90, "piranométer, hőmérséklet", "mu xs"), "ctl");
    s += '<path class="pl-wire pl-dash" data-l="ctl" d="M660 100 V130 H745 V320"/>';
    return s;
  }

  SC.solar = {
    id: "solar", title: "Naperőmű – részletes séma (földre telepített, inverteres erőmű)",
    lead: "A fény útja a modulokig, az egyenáramú kör az inverterig, a váltakozó áramú oldal a transzformátorig és a hálózatig, valamint a meteorológiai állomás. Kattints egy elemre az adatlapjáért; a csúszkákkal a besugárzást, a modulhőmérsékletet és a névleges teljesítményt állíthatod.",
    viewBox: "0 0 1000 480",
    alt: "Naperőmű rajza kattintható elemekkel: napelem-modulok, tartószerkezet, egyenáramú kábelezés, DC-elosztó, inverter, transzformátor, középfeszültségű kapcsolóberendezés, hálózati csatlakozás, meteorológiai állomás",
    layers: [{ id: "sun", label: "Napsugárzás", color: "var(--c4)" }, { id: "dc", label: "Egyenáramú oldal", color: "var(--c5)" }, { id: "el", label: "Váltakozó áramú oldal, kivezetés", color: "var(--c6)" }, { id: "ctl", label: "Mérés és felügyelet", color: "var(--ink2)" }],
    parts: PV_PARTS,
    controls: [{ id: "G", label: "Besugárzás a modulok síkjában", min: 0, max: 1100, step: 50, value: 800, unit: "W/m²" }, { id: "Tm", label: "Modulhőmérséklet", min: 0, max: 70, step: 5, value: 35, unit: "°C" }, { id: "Pn", label: "Névleges (csúcs-) teljesítmény", min: 5, max: 250, step: 5, value: 20, unit: "MWp" }],
    scene: function (vals) { return pvScene(vals); },
    calc: function (vals) {
      var r = SC.physics.pv(vals.Pn, vals.G, vals.Tm);
      return {
        rows: [["Egyenáramú teljesítmény (DC)", nf(r.dc, 2) + " MW"], ["Váltakozó áramú teljesítmény (AC)", nf(r.ac, 2) + " MW"], ["A névleges teljesítmény hányada", nf(r.relAC, 0) + " %"], ["A hőmérséklet hatása a teljesítményre", nf(r.tempPct, 1) + " %"], ["Termelt villamos energia egy óra alatt", nf(r.ac, 2) + " MWh"]],
        formula: "P<sub>DC</sub> = P<sub>n</sub> · (G / 1000) · (1 − 0,0035 · (T − 25)) · 0,96;  P<sub>AC</sub> = 0,98 · P<sub>DC</sub>",
        assume: "Feltevések (nagyságrendek, nem egy konkrét erőmű adatai): a hőmérsékleti tényező −0,35 %/K, az egyéb veszteségek (kábelezés, szennyeződés, eltérés) együtt 4 %, az inverter hatásfoka 98 %. A névleges teljesítményt egyenáramú csúcsteljesítménynek (MWp) tekintjük; egy konkrét erőműnél az adatbázis nem mindig mondja meg, hogy egyen- vagy váltakozó áramú értéket ad meg."
      };
    },
    intro: "A naperőmű egyenfeszültséget termel, amelyet az inverter alakít hálózati váltakozó feszültséggé. A felső chipekkel szűrhetsz. Az elemek jellemző értékei nagyságrendek, nem egy konkrét erőmű adatai.",
    note: "Elvi séma, nem egy konkrét erőmű pontos rajza. A számított értékek szemléltetők. A konkrét erőmű adatait (moduláris elrendezés, inverterek száma, csatlakozási pont) az üzemeltető közli, ezeket ide nem vettük át."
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

  function windScene(v) {
    var c = SC.physics.wind(v.v, v.Pn, v.D), spin = c.rpm > 0, secs = spin ? Math.max(1.2, Math.min(9, 60 / c.rpm)) : 0, s = "", cx = 330, cy = 270;
    s += R(0, 520, 1000, 40, "pl-earth");
    s += PIPE([[20, 190], [220, 190]], "wind", { secs: secsOf(v.v, 0, 30, 3.4, 1.2), still: v.v < 1 }) + PIPE([[20, 270], [220, 270]], "wind", { secs: secsOf(v.v, 0, 30, 3.4, 1.2), still: v.v < 1 }) + PIPE([[20, 350], [220, 350]], "wind", { secs: secsOf(v.v, 0, 30, 3.4, 1.2), still: v.v < 1 });
    s += T(30, 175, "szél: " + nf(v.v, 0) + " m/s", "v", "start");
    // torony, gondola
    s += PART("tower", [400, 300, 70, 220], POLY([[415, 300], [455, 300], [466, 520], [404, 520]], "pl-eq2") + T(480, 400, "torony", "b", "start"));
    s += R(360, 250, 190, 52, "pl-eq", 8);
    s += PART("yaw", [395, 296, 80, 22], R(400, 300, 70, 8, "pl-eq2", 2) + T(540, 316, "azimutállítás", "mu xs", "start"));
    // rotor (három lapát, forog)
    var blade = function (a) { return '<path class="pl-eq2" d="M' + (cx - 5) + " " + cy + " L" + cx + " " + (cy - 142) + " L" + (cx + 5) + " " + cy + ' Z" transform="rotate(' + a + " " + cx + " " + cy + ')"/>'; };
    var rot = blade(0) + blade(120) + blade(240) + P.circle(cx, cy, 16, "pl-eq");
    s += PART("rotor", [cx - 150, cy - 150, 300, 300], spin ? '<g class="ex-spin" style="transform-box:view-box;transform-origin:' + cx + "px " + cy + "px;animation-duration:" + secs.toFixed(2) + 's">' + rot + "</g>" : "<g>" + rot + "</g>") + T(cx - 150, cy + 150, "rotor", "b", "start");
    s += PART("pitch", [cx - 22, cy - 22, 44, 44], T(cx, cy + 4, "pitch", "mu xs"));
    // hajtáslánc a gondolában
    s += G("mech", LN([[cx + 16, cy], [430, cy], [455, cy]], "pl-thick"));
    s += PART("gearbox", [405, cy - 22, 50, 44], R(405, cy - 22, 50, 44, "pl-eq", 4) + T(430, cy + 4, "hajtómű", "mu xs"), "mech");
    s += PART("generator", [470, cy - 24, 60, 48], SYM.gen(500, cy, 22), "mech");
    s += G("mech", LN([[455, cy], [478, cy]], "pl-thick"));
    // érzékelő a gondola tetején
    s += PART("sensor", [510, 210, 50, 42], LN([[535, 250], [535, 222]], "pl-thin") + '<circle class="pl-eq" cx="535" cy="218" r="6"/>' + T(535, 206, "érzékelő", "mu xs"), "ctl");
    s += '<path class="pl-wire pl-dash" data-l="ctl" d="M535 212 H470 V200 H' + cx + ' V' + (cy - 22) + '"/>';
    // villamos kivezetés lefelé a toronyban
    s += WIRE([[500, cy + 24], [500, 330], [435, 330], [435, 490], [490, 490]], "", "el");
    s += PART("converter", [490, 465, 90, 50], R(490, 468, 90, 44, "pl-eq", 4) + T(535, 494, "konverter", "b"), "el");
    s += WIRE([[580, 490], [640, 490]], "", "el");
    s += PART("trafo", [640, 455, 70, 70], SYM.trafo(675, 478, 14), "el");
    s += T(675, 446, "transzformátor", "mu xs");
    s += WIRE([[690, 490], [800, 490], [800, 420], [990, 420]], "", "el") + arrow(998, 420) + T(880, 410, "gyűjtőhálózat", "mu xs");
    return s;
  }

  SC.wind = {
    id: "wind", title: "Szélerőmű – részletes séma (hajtóműves, frekvenciaváltós turbina)",
    lead: "A szél útja a rotorig, a mechanikai lánc a gondolában, a villamos kivezetés a toronyban a transzformátorig, valamint a szabályozás érzékelője. Kattints egy elemre az adatlapjáért; a csúszkákkal a szélsebességet, a névleges teljesítményt és a rotorátmérőt állíthatod.",
    viewBox: "0 40 1000 520",
    alt: "Szélturbina rajza kattintható elemekkel: rotor, lapátszög-állítás, hajtómű, generátor, frekvenciaváltó, transzformátor, torony, azimutállítás, szélsebesség- és irányérzékelő",
    layers: [{ id: "wind", label: "Szél", color: "var(--c3)" }, { id: "mech", label: "Mechanikus lánc", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--c6)" }, { id: "ctl", label: "Szabályozás (érzékelő)", color: "var(--c4)" }],
    parts: WIND_PARTS,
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

  function storageScene(v) {
    var P_ = v.P, dir = P_ >= 0, still = P_ === 0, sp = secsOf(Math.abs(P_), 0, 100, 3.4, 1.2), s = "";
    s += R(0, 380, 1000, 40, "pl-earth");
    s += R(30, 60, 330, 250, "pl-eq2", 8) + T(195, 78, "akkumulátor-konténer", "mu xs");
    for (var i = 0; i < 4; i++) s += R(48 + i * 78, 96, 66, 120, "pl-eq", 4) + LN([[56 + i * 78, 114], [96 + i * 78, 114]], "pl-thin") + LN([[56 + i * 78, 130], [96 + i * 78, 130]], "pl-thin");
    s += PART("racks", [40, 86, 320, 140], T(195, 240, "akkumulátor-rackek (modulok)", "b"));
    s += B("bms", 40, 256, 140, 48, "BMS", "cellafelügyelet", "", "ctl");
    s += B("thermal", 200, 256, 150, 48, "Hűtés", "légkondicionálás", "", "therm");
    s += PIPE([[360, 150], [420, 150]], "dc", { secs: sp, still: still, rev: !dir });
    s += PART("dcbus", [360, 120, 70, 60], SYM.breaker(395, 150, true) + T(395, 176, "DC-védelem", "mu xs"));
    s += B("pcs", 440, 100, 130, 100, "Kétirányú inverter", "(PCS)", T(505, 135, "DC ⇄ AC", "big"));
    s += WIRE([[570, 150], [620, 150]], "", "el");
    s += B("mvtrafo", 620, 100, 110, 100, "Transzformátor", null, SYM.trafo(675, 140, 13), "el");
    s += WIRE([[730, 150], [780, 150]], "", "el");
    s += B("mvswitch", 780, 100, 120, 100, "Kapcsolóberendezés", "védelem, mérés", SYM.breaker(840, 135), "el");
    s += WIRE([[900, 150], [990, 150]], "", "el") + arrow(998, 150) + T(940, 140, "hálózat", "mu xs");
    s += B("fire", 380, 256, 150, 48, "Tűzjelzés, oltás", null, "", "ctl");
    s += B("ems", 620, 250, 160, 56, "Energiagazdálkodás", "(EMS)", "", "ctl");
    s += '<path class="pl-wire pl-dash" data-l="ctl" d="M700 250 V225 H505 V200"/><path class="pl-wire pl-dash" data-l="ctl" d="M700 306 V330 H110 V304"/>';
    s += T(500, 362, dir ? (still ? "készenlét" : "kisütés: a tároló a hálózatba táplál") : "töltés: a tároló a hálózatból vesz fel", "v");
    return s;
  }

  SC.storage = {
    id: "storage", title: "Akkumulátoros tároló – részletes séma (konténeres, lítium-ion)",
    lead: "Az akkumulátor-rackek, a felügyelet és a hűtés, az egyenáramú kör, a kétirányú inverter, a transzformátor és a hálózati kapcsolat. A mozgás iránya a töltést vagy a kisütést mutatja. Kattints egy elemre az adatlapjáért; a csúszkákkal a teljesítményt, az időtartamot és a hatásfokot állíthatod.",
    viewBox: "0 40 1000 380",
    alt: "Akkumulátoros energiatároló rajza kattintható elemekkel: akkumulátor-rackek, BMS, hűtés, egyenáramú védelem, kétirányú inverter, transzformátor, kapcsolóberendezés, tűzjelzés, energiagazdálkodó rendszer",
    layers: [{ id: "dc", label: "Egyenáramú oldal", color: "var(--c5)" }, { id: "el", label: "Váltakozó áramú oldal, kivezetés", color: "var(--c6)" }, { id: "ctl", label: "Felügyelet és szabályozás", color: "var(--ink2)" }, { id: "therm", label: "Hűtés", color: "var(--c3)" }],
    parts: ST_PARTS,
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
  var BIO_STEAM_IDS = ["fuelstore", "grate", "boiler", "fluegas", "stack", "turbine", "generator", "condenser", "heat", "trafo"];
  var BIO_GAS_IDS = ["substrate", "digester", "mixer", "gasholder", "gastreat", "engine", "bgenerator", "bheat", "btrafo"];
  function pick(ids) { var o = {}; ids.forEach(function (i) { o[i] = BIO_PARTS[i]; }); return o; }

  function bioSteamScene(v) {
    var sp = secsOf(v.F, 10, 150, 3.4, 1.4), s = "";
    s += R(0, 470, 1000, 30, "pl-earth");
    s += PIPE([[10, 110], [30, 110]], "biomass", { secs: sp, still: true });
    s += B("fuelstore", 30, 60, 130, 100, "Tüzelőanyag", "tároló, adagoló", POLY([[44, 72], [146, 72], [132, 104], [58, 104]], "pl-eq2"));
    s += PIPE([[160, 110], [210, 110]], "biomass", { secs: sp });
    s += B("grate", 210, 60, 130, 100, "Mozgórostély", "tűztér", SYM.flame(275, 116, 1.3));
    s += B("boiler", 370, 40, 150, 160, "Gőzkazán", null, LN([[385, 80], [505, 80]], "pl-thin") + LN([[385, 94], [505, 94]], "pl-thin") + LN([[385, 108], [505, 108]], "pl-thin"));
    s += PIPE([[340, 120], [370, 120]], "flue", { secs: sp });
    s += PIPE([[445, 200], [445, 250]], "steam", { secs: sp }) + T(458, 232, "túlhevített gőz", "mu xs", "start");
    s += B("turbine", 380, 250, 150, 90, "Gőzturbina", "szabályozott vétel", SYM.rotor(445, 280, 17, sp * 1.1) + SYM.rotor(490, 280, 13, sp * 1.1));
    s += PIPE([[520, 120], [600, 120]], "flue", { secs: sp }) + PIPE([[740, 120], [800, 120]], "flue", { secs: sp });
    s += B("fluegas", 600, 60, 140, 100, "Füstgáztisztítás", "szűrő, gázmosó");
    s += PART("stack", [800, 30, 60, 200], POLY([[812, 230], [848, 230], [842, 40], [818, 40]], "pl-eq2") + T(830, 252, "kémény", "b")) + PIPE([[830, 120], [830, 50]], "flue", { secs: sp });
    s += G("mech", LN([[530, 295], [560, 295]], "pl-thick"));
    s += B("generator", 560, 250, 110, 90, "Generátor", null, SYM.gen(615, 288, 24), "mech");
    s += PIPE([[440, 340], [440, 380]], "steam", { secs: sp });
    s += B("condenser", 380, 380, 150, 50, "Kondenzátor");
    s += PIPE([[380, 405], [180, 405], [180, 190], [370, 190]], "water", { secs: sp });
    s += PIPE([[500, 340], [500, 362], [620, 362], [620, 385]], "steam", { secs: sp }) + T(512, 356, "gőzvétel", "mu xs", "start");
    s += B("heat", 580, 385, 150, 60, "Hőkiadás", "távfűtés", "", "dhs dhr");
    s += PIPE([[730, 400], [800, 400]], "dhs", { secs: sp }) + PIPE([[800, 430], [730, 430]], "dhr", { secs: sp });
    s += T(765, 392, "előremenő", "mu xs") + T(765, 447, "visszatérő", "mu xs");
    s += WIRE([[670, 295], [880, 295], [880, 330]], "", "el");
    s += B("trafo", 850, 330, 100, 80, "Transzformátor", null, SYM.trafo(900, 364, 11), "el");
    s += WIRE([[900, 410], [900, 440], [990, 440]], "", "el") + arrow(998, 440);
    return s;
  }
  function bioGasScene(v) {
    var sp = secsOf(v.V, 100, 1000, 3.4, 1.4), s = "";
    s += R(0, 470, 1000, 30, "pl-earth");
    s += PIPE([[10, 120], [60, 120]], "biomass", { secs: sp });
    s += B("substrate", 60, 80, 120, 80, "Adagoló", "szerves alapanyag");
    s += PIPE([[180, 130], [230, 130]], "biomass", { secs: sp });
    s += PART("digester", [230, 130, 190, 220], R(230, 190, 190, 160, "pl-eq", 10) + '<path class="pl-eq2" d="M230 190 A95 70 0 0 1 420 190 Z"/>' + T(325, 300, "fermentor", "b") + T(325, 316, "kb. 40 °C", "mu xs"));
    s += PART("mixer", [310, 200, 30, 120], LN([[325, 200], [325, 265]], "pl-thick") + SYM.rotor(325, 255, 14, sp * 2), "mech");
    s += PART("gasholder", [230, 100, 190, 100], T(325, 160, "gáztároló", "b") + T(325, 175, "(membrántető)", "mu xs"));
    s += PIPE([[420, 150], [480, 150], [480, 120], [540, 120]], "biogas", { secs: sp });
    s += B("gastreat", 540, 80, 130, 80, "Gázkezelés", "szárítás, kéntelenítés");
    s += PIPE([[670, 120], [720, 120], [720, 200]], "biogas", { secs: sp });
    s += PART("engine", [660, 200, 150, 100], R(660, 200, 150, 100, "pl-eq", 6) + SYM.flame(710, 250, 1.1) + T(735, 285, "gázmotor", "b") + SYM.rotor(765, 250, 14, sp * 1.1));
    s += G("mech", LN([[810, 250], [840, 250]], "pl-thick"));
    s += PART("bgenerator", [840, 215, 90, 70], SYM.gen(885, 250, 26) + T(885, 296, "Generátor", "b"), "mech");
    s += WIRE([[930, 250], [960, 250], [960, 290]], "", "el");
    s += B("btrafo", 925, 290, 70, 80, "Transzf.", null, SYM.trafo(960, 322, 10), "el");
    s += WIRE([[960, 370], [960, 440], [990, 440]], "", "el") + arrow(998, 440);
    s += B("bheat", 430, 365, 200, 62, "Hőhasznosítás", "fermentorfűtés, külső fogyasztó", "", "dhs dhr");
    s += PIPE([[735, 300], [735, 395], [630, 395]], "dhs", { secs: sp });
    s += PIPE([[430, 385], [290, 385], [290, 350]], "dhs", { secs: sp });
    s += PIPE([[360, 350], [360, 412], [430, 412]], "dhr", { secs: sp });
    return s;
  }

  var bioVariants = [{ id: "steam", label: "Biomassza és hulladék (kazán, gőzturbina)" }, { id: "gas", label: "Biogáz (fermentor, gázmotor)" }];
  SC.bio = {
    id: "bio", title: "Biomassza-, hulladék- és biogázerőmű – részletes séma",
    lead: "Két nézet: a szilárd biomassza vagy hulladék kazános, gőzturbinás erőműve, és a biogázüzem fermentorral és gázmotorral. Kattints egy elemre az adatlapjáért; a csúszkák az adott nézethez tartozó teljesítményt, hatásfokot és hőkiadást állítják.",
    variants: bioVariants, variant: "steam",
    viewBox: "0 20 1000 480",
    alt: "Biomassza- és biogázerőmű rajza kattintható elemekkel: tüzelőanyag-adagoló, rostély, kazán, füstgáztisztítás, gőzturbina, generátor, kondenzátor, hőkiadás, fermentor, gáztároló, gázmotor, transzformátor",
    layers: function (v) {
      return v === "gas" ? [{ id: "biomass", label: "Alapanyag", color: "var(--s-bio)" }, { id: "biogas", label: "Biogáz", color: "var(--c4)" }, { id: "dhs", label: "Hő (előremenő)", color: "var(--c5)" }, { id: "dhr", label: "Hő (visszatérő)", color: "var(--c7)" }, { id: "mech", label: "Mechanikus (tengely, keverő)", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--c6)" }]
        : [{ id: "biomass", label: "Tüzelőanyag", color: "var(--s-bio)" }, { id: "flue", label: "Füstgáz", color: "var(--c8)" }, { id: "steam", label: "Gőz", color: "var(--c2)" }, { id: "water", label: "Víz (kondenzátum, tápvíz)", color: "var(--c1)" }, { id: "dhs", label: "Távfűtés (előremenő)", color: "var(--c5)" }, { id: "dhr", label: "Távfűtés (visszatérő)", color: "var(--c7)" }, { id: "mech", label: "Turbina–generátor tengely", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--c6)" }];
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
  // Ha egy konkrét erőműnél csak az egyik nézet értelmes (az erőműnézetben), ezek a szövegek váltják a kétnézetű bevezetőt.
  SC.bio.single = {
    steam: { lead: "A szilárd biomassza vagy hulladék útja a tüzelőanyag-tárolótól a kazánon és a gőzturbinán át a hálózatig, a füstgáztisztítás és a hőkiadás. Kattints egy elemre az adatlapjáért; a csúszkákkal a tüzelőhő-teljesítményt, a villamos hatásfokot és a hőkiadást állíthatod.", intro: "A kazánban elégetett biomassza vagy hulladék gőzt termel, amely a turbinán át villamos energiát és távfűtési hőt ad. Az elemek jellemző értékei nagyságrendek, nem egy konkrét erőmű adatai." },
    gas: { lead: "A szerves alapanyag útja az adagolótól a fermentoron és a gázkezelésen át a gázmotorig és a hálózatig, a hőhasznosítással. Kattints egy elemre az adatlapjáért; a csúszkákkal a biogáz mennyiségét, a metántartalmat és a motor hatásfokát állíthatod.", intro: "A fermentorban a baktériumok biogázzá erjesztik a szerves anyagot, a gázmotor ebből villamos energiát és hőt állít elő. Az elemek jellemző értékei nagyságrendek, nem egy konkrét üzem adatai." }
  };

  // ============================================================ 5. KELENFÖLDI ERŐMŰ – általános szerkezet
  // Csak az erőmű általános felépítése (három gázturbina, két hő-hasznosító kazán, gőzturbina, csúcskazánok, távfűtés, Duna-hűtés).
  // Nincs benne teljesítmény, gőzparaméter, kapcsolóberendezési jelölés vagy kábeladat: ezeket az üzemeltető közli.
  var KE_PARTS = {
    gasin: { name: "Földgáz-fogadás és nyomásszabályozás", group: "Tüzelőanyag", role: "A földgázt a vezetékről nyomásszabályozó és mérőállomás fogadja, majd közös gyűjtővezetéken jut a gázturbinákhoz és a csúcskazánokhoz. A gázturbinák a magasabb nyomású, a kazánok alacsonyabb nyomású gázt kapnak; a gázvezetéket szivárgásérzékelő és gyorszáró szelepek védik.", params: [["Gázturbina előtti nyomás", "kb. 2 és 4 MPa között", J]], links: ["gt34", "gt2", "peak"] },
    gt34: { name: "Gázturbinák (GT3 és GT4)", group: "Gázturbinák", role: "Mindkét gázturbina levegőt sűrít, a sűrített levegőben földgázt éget, és a forró égéstermék a turbinát forgatja; a turbina a kompresszort és a generátort hajtja. A két gép kipufogógáza közös hő-hasznosító kazánba jut. A gázturbina gyorsan indítható és terhelhető, ezért a villamosenergia-rendszer gyors tartalékaként is használható.", params: [["Kipufogógáz hőmérséklete", "kb. 500 és 600 °C között", J], ["Indítás a teljes terhelésig", "kb. 10 és 30 perc között", J]], links: ["hhk1", "gasin"] },
    gt2: { name: "Gázturbina (GT2)", group: "Gázturbinák", role: "A harmadik gázturbina kipufogógáza külön hő-hasznosító kazánba jut, amelynek saját kéménye van. Az elrendezés lehetővé teszi, hogy ez a gép a másik kettőtől függetlenül is üzemeljen. A tüzelőanyag földgáz.", params: [["Kipufogógáz hőmérséklete", "kb. 500 és 600 °C között", J]], links: ["hhk2", "gasin"] },
    hhk1: { name: "Hő-hasznosító kazán (közös, GT3 és GT4)", group: "Hő-hasznosítás", role: "A gázturbinák 500–600 °C-os kipufogógázából gőzt állít elő: a csőkötegek a kipufogógázból veszik át a hőt, a víz felmelegszik, elpárolog és túlhevül. Külön tüzelése nincs, ezért a kipufogógáz hőjét hasznosítja. A lehűlt füstgáz a kéményen távozik.", params: [["Füstgáz a kéményben", "kb. 100 és 150 °C között", J]], links: ["gt34", "hdr"] },
    hhk2: { name: "Hő-hasznosító kazán (GT2)", group: "Hő-hasznosítás", role: "A GT2 kipufogógázát hasznosítja ugyanúgy, mint a másik kazán, saját kéménnyel. A kazán gőzt ad a gőzgyűjtő (főgőzsín) felé.", params: [["Füstgáz a kéményben", "kb. 100 és 150 °C között", J]], links: ["gt2", "hdr"] },
    hdr: { name: "Főgőzsín", group: "Gőzkör", role: "Közös gyűjtőcső, amelybe a hő-hasznosító kazánok és a csúcskazánok gőze érkezik, és amelyből a gőzturbina, valamint a távfűtési hőcserélők kapják a gőzt. A gyűjtősínnel a gőzforrások egymás tartalékai lehetnek, és a gőz a villamos termelés és a hőkiadás között rugalmasan osztható meg.", params: [["Nyomás és hőmérséklet", "kb. 3 és 8 MPa, 400–500 °C", J]], links: ["hhk1", "hhk2", "peak", "st", "dh"] },
    st: { name: "Gőzturbina és generátor", group: "Gőzturbina", role: "A főgőzsínből kapott gőz a turbinában kitágul, és forgatja a generátort. A turbinából kilépő gőz a kondenzátorba jut, és ott lecsapódik. A gőzturbina a gázturbinák kipufogóhőjéből ad még többlet villamos energiát, ezért a kombinált ciklus hatásfoka magasabb, mint az egyszerű gázturbináé.", params: [["Fordulatszám (50 Hz)", "3000 1/min", J], ["Generátor kapocsfeszültsége", "kb. 6 és 15 kV között", J]], links: ["hdr", "cond", "grid"] },
    cond: { name: "Kondenzátor", group: "Gőzturbina", role: "A turbinából kilépő gőz a hűtővíz hatására lecsapódik; a keletkező víz (kondenzátum) visszatér a hő-hasznosító kazánokhoz. A kondenzátor vákuumot tart a turbina kilépésénél, ez növeli a turbina teljesítményét. A hőt a folyóvíz viszi el.", params: [["Nyomás a kondenzátorban", "kb. 5 és 10 kPa (abszolút) között", J]], links: ["st", "river"] },
    river: { name: "Hűtővíz: Duna, vízkivételi mű", group: "Hűtővíz", role: "A kondenzátor hűtővizét a Dunából szivattyúk emelik be a vízkivételi műből; a felmelegedett víz a folyóba tér vissza. A vízkivételnél rács és szűrő védi a rendszert, a visszavezetett víz hőmérsékletét a hatósági előírás korlátozza. A folyó vízhőmérséklete és vízhozama behatárolja a hűtés lehetőségét.", params: [["A hűtővíz felmelegedése", "kb. 5 és 10 K között", J]], links: ["cond"] },
    dh: { name: "Távfűtési hőcserélők", group: "Távfűtés", role: "A gőz hőjét a hőcserélőkben a távfűtés vizének adja át: a gőz lecsapódik, a fűtővíz felmelegszik, és az előremenő ágon a városi hálózatba kerül. A visszatérő ágon a lehűlt víz érkezik vissza. A hőkiadás ütemét a fűtési igény szabja meg, és ez a gőzturbina villamos teljesítményét is befolyásolja.", params: [["Előremenő hőmérséklet (fűtési idényben)", "kb. 90 és 130 °C között", J]], links: ["hdr", "peak"] },
    peak: { name: "Csúcskazánok (gőz- és forróvíz-kazánok)", group: "Csúcshő", role: "A hidegebb napokon, amikor a gázturbinák kipufogóhője nem elég, a csúcskazánok földgázt égetve pótolják a hiányzó hőt: a gőzkazán gőzt ad a főgőzsínre, a forróvíz-kazánok pedig fűtővizet termelnek a távfűtési hálózatnak. A kazánok gyorsan szabályozhatók, ezért a hőigény csúcsait is el tudják látni.", params: [["Hatásfok", "kb. 90 és 95 % között", J]], links: ["gasin", "hdr", "dh"] },
    grid: { name: "Blokktranszformátor és hálózati csatlakozás", group: "Villamos kivezetés", role: "A generátor kapocsfeszültségét a blokktranszformátor a nagyfeszültségű hálózat szintjére emeli, és megszakító kapcsolja a hálózatra. A gázturbinák generátorai is külön transzformátoron keresztül ugyanahhoz a hálózathoz csatlakoznak. A hálózatirányítás utasítása alapján a gépek teljesítménye szabályozható.", params: [["Csatlakozási feszültségszint", "nagyfeszültség, jellemzően 120 kV", J]], links: ["st"] }
  };

  function keScene(v) {
    var sp = secsOf(v.eta, 30, 40, 3.2, 2.2), hot = v.s > 0, sh = secsOf(v.s, 0, 100, 3.4, 1.4), s = "";
    s += R(0, 520, 1000, 20, "pl-earth");
    // földgáz
    s += B("gasin", 2, -25, 150, 45, "Földgáz-fogadás", "nyomásszabályozás");
    s += PIPE([[12, 20], [12, 455]], "gas", { secs: sp });
    s += PIPE([[12, 72], [30, 72]], "gas", { secs: sp }) + PIPE([[12, 156], [30, 156]], "gas", { secs: sp }) + PIPE([[12, 322], [30, 322]], "gas", { secs: sp }) + PIPE([[12, 455], [230, 455]], "gas", { secs: sp });
    // gázturbinák
    var gtBox = function (y, name) { return R(30, y, 140, 64, "pl-eq", 6) + SYM.rotor(68, y + 26, 13, sp) + SYM.gen(132, y + 26, 14) + T(100, y + 54, name, "b"); };
    s += PART("gt34", [30, 40, 140, 148], gtBox(40, "GT3") + gtBox(124, "GT4"));
    s += PART("gt2", [30, 290, 140, 64], gtBox(290, "GT2"));
    // hő-hasznosító kazánok és kémények
    s += POLY([[295, 40], [315, 40], [311, -20], [299, -20]], "pl-eq2") + T(330, -4, "kémény", "mu xs", "start") + PIPE([[305, 40], [305, -10]], "flue", { secs: sp });
    s += POLY([[295, 280], [315, 280], [311, 205], [299, 205]], "pl-eq2") + T(330, 240, "kémény", "mu xs", "start") + PIPE([[305, 280], [305, 215]], "flue", { secs: sp });
    s += PIPE([[170, 72], [230, 72]], "flue", { secs: sp }) + PIPE([[170, 156], [230, 156]], "flue", { secs: sp }) + PIPE([[170, 322], [230, 322]], "flue", { secs: sp });
    s += B("hhk1", 230, 40, 150, 148, "Hő-hasznosító kazán", "közös, GT3 és GT4", SYM.tubes(246, 58, 118, 70, 6));
    s += B("hhk2", 230, 280, 150, 90, "Hő-hasznosító kazán", "GT2", SYM.tubes(246, 292, 118, 34, 6));
    // főgőzsín
    s += PIPE([[380, 150], [442, 150]], "steam", { secs: sp }) + PIPE([[380, 310], [442, 310]], "steam", { secs: sp });
    s += PART("hdr", [434, 100, 32, 250], R(442, 100, 16, 250, "pl-eq2", 4)) + T(470, 126, "főgőzsín", "mu xs", "start");
    // gőzturbina, generátor, hálózat
    s += PIPE([[458, 200], [500, 200]], "steam", { secs: sp });
    s += PART("st", [500, 160, 230, 80], R(500, 160, 130, 80, "pl-eq", 6) + SYM.rotor(540, 194, 15, sp * 1.1) + SYM.rotor(588, 194, 12, sp * 1.1) + T(565, 226, "Gőzturbina", "b") + G("mech", LN([[630, 200], [650, 200]], "pl-thick")) + R(650, 160, 80, 80, "pl-eq", 6) + SYM.gen(690, 192, 22) + T(690, 228, "Generátor", "b"));
    s += WIRE([[730, 200], [750, 200]], "", "el");
    s += B("grid", 750, 160, 100, 80, "Transzformátor", null, SYM.trafo(800, 190, 11), "el");
    s += WIRE([[850, 200], [990, 200]], "", "el") + arrow(998, 200) + T(920, 190, "hálózat", "mu xs");
    // kondenzátor, hűtővíz, kondenzátum
    s += PIPE([[565, 240], [565, 290]], "steam", { secs: sp });
    s += B("cond", 500, 290, 130, 60, "Kondenzátor", "gőz → víz");
    s += B("river", 500, 410, 130, 60, "Duna", "vízkivételi mű");
    s += PIPE([[540, 410], [540, 350]], "river", { secs: sp }) + PIPE([[590, 350], [590, 410]], "river", { secs: sp });
    s += PIPE([[515, 350], [515, 385], [412, 385], [412, 175], [380, 175]], "water", { secs: sp }) + PIPE([[412, 355], [380, 355]], "water", { secs: sp });
    // csúcskazánok
    s += B("peak", 230, 410, 150, 90, "Csúcskazánok", "gőz- és forróvíz-kazán", SYM.flame(305, 444, 1.1));
    s += PIPE([[380, 440], [450, 440], [450, 350]], "steam", { secs: sp });
    // távfűtés
    s += PIPE([[450, 100], [450, 70], [700, 70]], "steam", { secs: sh, still: !hot });
    s += B("dh", 700, 30, 170, 80, "Távfűtési hőcserélők", "gőz → fűtővíz", SYM.tubes(716, 40, 138, 20, 6));
    s += PIPE([[870, 52], [990, 52]], "dhs", { secs: sh, still: !hot }) + PIPE([[990, 90], [870, 90]], "dhr", { secs: sh, still: !hot });
    s += T(930, 44, "előremenő", "mu xs") + T(930, 106, "visszatérő", "mu xs");
    return s;
  }

  SC.kelenfold = {
    id: "kelenfold", title: "Kelenföldi Erőmű – általános szerkezet (gázturbinák, hő-hasznosító kazánok, gőzturbina, távfűtés)",
    lead: "Az erőmű általános felépítése: három gázturbina, két hő-hasznosító kazán (egy közös a GT3 és GT4 számára, egy a GT2-nek), főgőzsín, gőzturbina, Duna-hűtés, csúcskazánok és távfűtési hőcserélők. Kattints egy elemre az adatlapjáért; a csúszkákkal a gázturbinák hatásfokát, a kipufogóhő hasznosítását és a távfűtésre jutó gőz hányadát állíthatod.",
    viewBox: "0 -30 1000 570",
    alt: "A Kelenföldi Erőmű általános rajza kattintható elemekkel: földgáz-fogadás, GT3 és GT4 gázturbina, GT2 gázturbina, két hő-hasznosító kazán, főgőzsín, gőzturbina és generátor, kondenzátor, Duna vízkivételi mű, távfűtési hőcserélők, csúcskazánok, transzformátor",
    layers: [{ id: "gas", label: "Földgáz", color: "var(--c4)" }, { id: "flue", label: "Kipufogó- és füstgáz", color: "var(--c8)" }, { id: "steam", label: "Gőz", color: "var(--c2)" }, { id: "water", label: "Víz (kondenzátum, tápvíz)", color: "var(--c1)" }, { id: "river", label: "Duna-víz (hűtés)", color: "var(--c3)" }, { id: "dhs", label: "Távfűtés (előremenő)", color: "var(--c5)" }, { id: "dhr", label: "Távfűtés (visszatérő)", color: "var(--c7)" }, { id: "mech", label: "Turbina–generátor tengely", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--c6)" }],
    parts: KE_PARTS,
    controls: [{ id: "eta", label: "A gázturbinák villamos hatásfoka", min: 30, max: 40, step: 1, value: 36, unit: "%" }, { id: "r", label: "A kipufogóhő hasznosított hányada a kazánban", min: 70, max: 85, step: 1, value: 80, unit: "%" }, { id: "s", label: "A gőz távfűtésre jutó hányada", min: 0, max: 100, step: 10, value: 60, unit: "%" }],
    scene: function (vals) { return keScene(vals); },
    calc: function (vals) {
      var gt = vals.eta, ex = 0.9 * (100 - gt), qs = ex * vals.r / 100, qdh = 0.97 * qs * vals.s / 100, st = 0.30 * qs * (1 - vals.s / 100), el = gt + st;
      return {
        rows: [["Gázturbinák villamos energiája (100 MWh tüzelőanyagra vetítve)", nf(gt, 1) + " MWh"], ["A kazánokban hasznosított hő (gőz)", nf(qs, 1) + " MWh"], ["Távfűtésre jutó hő", nf(qdh, 1) + " MWh"], ["Gőzturbina villamos energiája", nf(st, 1) + " MWh"], ["Összes villamos energia", nf(el, 1) + " MWh"], ["Tüzelőanyag-hasznosítás (villamos energia + hő)", nf(el + qdh, 0) + " %"]],
        formula: "E<sub>GT</sub> = η · 100;  Q<sub>gőz</sub> = 0,9 · (100 − E<sub>GT</sub>) · r;  Q<sub>távfűtés</sub> = 0,97 · s · Q<sub>gőz</sub>;  E<sub>gőzturbina</sub> = 0,30 · (1 − s) · Q<sub>gőz</sub>",
        assume: "Feltevések (nagyságrendek, nem a kelenföldi gépek adatai): a kipufogógáz hőjének 10 %-a a kazánig nem jut el, a hőcserélő hatásfoka 97 %, a gőzturbina villamos hatásfoka a neki jutó gőz hőjére 30 %. A számítás 100 MWh betáplált tüzelőanyag-energiára vonatkozik, ezért nem tartalmaz teljesítményt (MW) vagy a csúcskazánok hőjét."
      };
    },
    intro: "A gázturbinák kipufogóhőjéből a hő-hasznosító kazán gőzt állít elő; a gőz részben a gőzturbinát hajtja, részben a távfűtést látja el. Az elemek jellemző értékei nagyságrendek, nem az erőmű adatai.",
    note: "A séma az erőmű általános szerkezetét szemlélteti, nem a pontos műszaki rajzát, és a számított értékek sem egy konkrét üzemállapot mérései (nem egy konkrét blokk adatai). Típust, teljesítményt, gőzparamétert és kapcsolási adatot ide nem vettünk át; ezeket az üzemeltető közli."
  };

  SC.order2 = (SC.order2 || []).concat(["solar", "wind", "storage", "bio", "kelenfold"]);
  if (typeof module !== "undefined" && module.exports) module.exports = SC;
})(typeof window !== "undefined" ? window : globalThis);
