/* GridFlow – további erőművi sémák (GFPlantScenes): lignittüzelésű gőzerőmű, egyszerű gázturbinás erőmű, geotermikus (ORC) erőmű.
   Ugyanazt a motort (GFPlant) és ugyanazt az egyféle mozgást használják, mint az atom-, víz- és kombinált ciklusú séma:
   áramló közegek (pl-run) és forgó gépek (ex-spin). Elvi sémák, nem egy konkrét erőmű rajzai; az adatlapok „jellemző” értékei
   nagyságrendek, a csúszkás számítás szemléltető. A jelenetek tiszta függvények (tests/test_gfplant.js ellenőrzi őket). */
(function (root) {
  "use strict";
  var P = root.GFPlant || (typeof require !== "undefined" ? require("./gfplant.js") : null);
  var SC = root.GFPlantScenes;
  if (!P || !SC) return;
  var T = P.t, PIPE = P.pipe, PART = P.part, SYM = P.sym, R = P.rect, LN = P.line, WIRE = P.wire, G = P.g, nf = P.nf, POLY = P.poly;
  var J = "jellemző";

  // Blokk a sémában: kattintható téglalap felirattal (label) és alsorral (sub); deco = extra rajzelem.
  function B(id, x, y, w, h, label, sub, deco, layers) {
    return PART(id, [x, y, w, h], R(x, y, w, h, "pl-eq", 6) + (deco || "") + T(x + w / 2, y + h - (sub ? 22 : 10), label, "b") + (sub ? T(x + w / 2, y + h - 8, sub, "mu xs") : ""), layers);
  }
  function arrow(x, y) { return G("el", '<path class="pl-arr" d="M' + x + " " + y + ' l-10 -5 v10 z"/>'); }
  function secsOf(v, lo, hi, a, b) { var t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return +(a + (b - a) * t).toFixed(2); }

  // ============================================================ fizika (szemléltető számítások)
  SC.physics = SC.physics || {};
  // Lignittüzelésű gőzerőmű: P_el = η·P_tüzelőhő; lignit t/h = P_tüzelőhő·3,6 / H_a (MJ/kg); CO₂ = P_tüzelőhő·3,6 GJ/h · 101 kg/GJ (IPCC alapértelmezés, lignit).
  SC.physics.coal = function (fuelMW, etaPct, huMJ) {
    var F = +fuelMW, eta = +etaPct / 100, el = F * eta, tph = F * 3.6 / huMJ, co2 = F * 3.6 * 101 / 1000;
    return { el: el, waste: F - el, tph: tph, co2: co2, co2PerMWh: el > 0 ? co2 / el : NaN };
  };
  // Egyszerű (nyitott ciklusú) gázturbina: P_el = η·P_tüzelőanyag; gázfogyasztás = P / H_i (34 MJ/m³ normál köbméterenként); CO₂: 56,1 kg/GJ (IPCC, földgáz).
  SC.physics.gt = function (fuelMW, etaPct) {
    var F = +fuelMW, eta = +etaPct / 100, el = F * eta, co2 = F * 3.6 * 56.1 / 1000;
    return { el: el, waste: F - el, gas: F / 34, co2: co2, co2PerMWh: el > 0 ? co2 / el : NaN };
  };
  // Geotermikus ORC: P_hő = m·c·ΔT (c = 4,2 kJ/(kg·K), a visszasajtolt víz 60 °C); η = 0,45 · (1 − T_hideg / T_meleg), kelvinben (a Carnot-hatásfok 45 %-a).
  SC.physics.geo = function (m, Tin, Tamb) {
    var dT = Math.max(0, Tin - 60), th = m * 4.2 * dT / 1000, Th = Tin - 10 + 273.15, Tc = Tamb + 15 + 273.15, eta = Math.max(0, 0.45 * (1 - Tc / Th));
    return { th: th, eta: eta, el: th * eta, waste: th * (1 - eta), carnot: Math.max(0, 1 - Tc / Th) };
  };

  // ============================================================ 1. LIGNITTÜZELÉSŰ GŐZERŐMŰ
  var COAL_PARTS = {
    bunker: { name: "Lignitbunker és szállítószalag", group: "Tüzelőanyag", role: "A külszíni fejtésből szállítószalagon érkező lignitet bunkerekben tárolják, innen adagolják a malmokba. A lignit nedves, kis fűtőértékű tüzelőanyag, ezért nagy tömegáramot kell szállítani és égetni; az erőmű ezért a bánya közelében épül.", params: [["Nedvességtartalom", "kb. 45 és 55 % között", J], ["Alsó fűtőérték", "kb. 6 és 8 MJ/kg között", J]], links: ["mill"] },
    mill: { name: "Szénmalom (ventilátoros malom)", group: "Tüzelőanyag", role: "A nyers lignitet porrá őrli és egyidejűleg szárítja: a malomba a tűztérből elszívott forró füstgázt vezetik. A szénpor-levegő keverék az égőkön át jut a tűztérbe. A malom a kazán terhelésszabályozásának egyik fő eleme.", params: [["Hajtás", "középfeszültségű aszinkronmotor", J]], links: ["bunker", "furnace"] },
    furnace: { name: "Tűztér és gőzfejlesztő (kazán)", group: "Kazán", role: "A szénpor lebegve, lánggal ég a tűztérben; a hő a tűztér csőfalában (membránfalában) vizet párologtat. A kazán gőzdobos vagy átfolyó rendszerű, a tápvizet előmelegíti, elpárologtatja és túlhevíti. Az égéslevegőt a füstgáz hőjével előmelegítik.", params: [["Lángtér hőmérséklete", "kb. 1000 és 1200 °C között", J], ["Gőzparaméterek (200 MW-os blokk)", "kb. 13 MPa, 535 °C", J]], links: ["mill", "sh", "esp"] },
    sh: { name: "Túlhevítő és újrahevítő", group: "Kazán", role: "A telített gőzt a füstgáz hőjével a telítési hőmérséklet fölé hevíti. Az újrahevítő a nagynyomású turbinaház után visszavezetett gőzt melegíti újra, így a gőz a turbina utolsó fokozataiban nem válik túl nedvessé, és a hatásfok javul.", params: [["Túlhevített gőz hőmérséklete", "kb. 535 és 540 °C között", J]], links: ["furnace", "turbine"] },
    esp: { name: "Elektrofilter (pernyeleválasztó)", group: "Füstgáztisztítás", role: "A füstgázban lévő pernyét elektrosztatikus erőtérben tölti fel, és a gyűjtőlemezekre választja le; a lemezeket időnként ütögetik, a pernye garatba hullik. A lignit nagy hamutartalma miatt a leválasztó méretezése döntő.", params: [["Leválasztási hatásfok", "99 % felett", J]], links: ["furnace", "fgd"] },
    fgd: { name: "Füstgáz-kéntelenítés", group: "Füstgáztisztítás", role: "A lignit kéntartalma kén-dioxidot ad a füstgázba. A kéntelenítő a füstgázt mészkőszuszpenzióval mossa, és gipsz keletkezik. A szén-dioxidot ez nem köti meg: az a kéményen át a levegőbe jut.", params: [["Kén-dioxid eltávolítása", "90 % felett", J]], links: ["esp", "stack"] },
    stack: { name: "Kémény", group: "Füstgáztisztítás", role: "A megtisztított füstgázt a magasba vezeti, hogy a maradék anyagok a levegőben hígulva jussanak a talajszintre. A kéményben folyamatosan mérik a kibocsátást (por, kén-dioxid, nitrogén-oxidok), az adatok a hatóság felé is eljutnak.", params: [["Magasság", "kb. 100 és 250 m között", J]], links: ["fgd"] },
    turbine: { name: "Gőzturbina (nagy-, közép- és kisnyomású ház)", group: "Gépház", role: "A túlhevített gőz a turbinában több házon át kitágul, és forgatja a közös tengelyt. A gőz a nagynyomású ház után az újrahevítőbe kerül, majd a közép- és kisnyomású házon át a kondenzátorba jut. A fordulatszám a hálózat frekvenciájához kötött.", params: [["Fordulatszám", "3000 1/min (50 Hz-nél, kétpólusú generátorral)", J]], links: ["sh", "generator", "condenser"] },
    generator: { name: "Turbógenerátor", group: "Gépház", role: "Kétpólusú, hengeres forgórészű szinkrongenerátor, a turbinával közös tengelyen. A nagy blokkok generátorát hidrogénnel és vízzel hűtik. A gerjesztés szabályozza a meddő teljesítményt és a kapocsfeszültséget, a gőzszelepek a hatásos teljesítményt.", params: [["Kapocsfeszültség", "kb. 10 és 21 kV között", J]], links: ["turbine", "trafo"] },
    condenser: { name: "Kondenzátor és hűtővízkör", group: "Gépház", role: "A turbinából kilépő gőz a hűtővízzel átjárt csövek felületén lecsapódik; a lecsapódás vákuumot hoz létre, ez növeli a turbina hasznos hőesését. A lignitnél a hulladékhő nagy része ezen át távozik a hűtőtoronyba.", params: [["Kondenzátornyomás", "kb. 5 és 8 kPa (abszolút) között", J]], links: ["turbine", "feed"] },
    feed: { name: "Tápvíztartály és tápszivattyú", group: "Gépház", role: "A kondenzátum a tápvíztartályban gőzzel felmelegszik, és az oldott gázok kiválnak belőle. A tápszivattyú a vizet a kazán nyomása fölé emeli. A tápszivattyú motorja a blokk legnagyobb segédüzemi fogyasztói közé tartozik.", params: [["Tápvíz-hőmérséklet", "kb. 240 és 250 °C között", J]], links: ["condenser", "furnace"] },
    trafo: { name: "Blokktranszformátor és hálózati kivezetés", group: "Villamos kivezetés", role: "A generátor feszültségét a hálózat szintjére emeli. A blokk saját szükségletét (malmok, ventilátorok, szivattyúk) a generátorkörből leágazó segédüzemi transzformátor látja el. A kivezetés megszakítója védelmi leoldásnál választja le a blokkot a hálózatról.", params: [["Csatlakozási feszültség", "120, 220 vagy 400 kV", J]], links: ["generator"] }
  };

  function coalScene(v) {
    var sp = secsOf(v.fuel, 200, 1000, 3.4, 1.4), s = "";
    s += R(0, 540, 1000, 20, "pl-earth");
    // tüzelés és kazán
    s += PIPE([[10, 105], [20, 105]], "fuel", { secs: sp, still: true });
    s += B("bunker", 20, 60, 120, 90, "Lignitbunker", "szállítószalagról", POLY([[34, 70], [126, 70], [112, 100], [48, 100]], "pl-eq2"));
    s += B("mill", 180, 60, 120, 90, "Szénmalom", "szárít és őröl", SYM.rotor(240, 96, 15, sp * 1.3) + P.circle(240, 96, 18, "pl-eq2"));
    s += PIPE([[140, 105], [180, 105]], "fuel", { secs: sp }) + PIPE([[300, 105], [340, 105]], "fuel", { secs: sp });
    s += B("furnace", 340, 40, 170, 250, "Kazán (tűztér)", "szénpor-égés", SYM.flame(425, 215, 1.5) + LN([[360, 70], [490, 70]], "pl-thin") + LN([[360, 82], [490, 82]], "pl-thin"));
    s += PIPE([[20, 260], [340, 260]], "air", { secs: sp + 0.6 }) + T(30, 252, "égéslevegő (előmelegítve)", "mu xs", "start");
    s += B("sh", 360, 112, 130, 44, "túlhevítő, újrahevítő", null, LN([[372, 150], [480, 150]], "pl-thin"), "steam");
    // füstgáz
    s += PIPE([[510, 100], [560, 100]], "flue", { secs: sp }) + PIPE([[660, 100], [700, 100]], "flue", { secs: sp }) + PIPE([[810, 100], [860, 100]], "flue", { secs: sp });
    s += B("esp", 560, 60, 100, 110, "Elektrofilter", "pernyeleválasztás") + B("fgd", 700, 60, 110, 110, "Kéntelenítés", "mészkő, gipsz");
    s += PART("stack", [860, 30, 50, 200], POLY([[870, 230], [900, 230], [895, 40], [875, 40]], "pl-eq2") + T(885, 252, "kémény", "b")) + PIPE([[885, 100], [885, 50]], "flue", { secs: sp });
    // gőz–víz kör
    s += PIPE([[425, 290], [425, 340]], "steam", { secs: sp });
    s += B("turbine", 340, 340, 160, 90, "Gőzturbina", "MP – KP – AP", SYM.rotor(420, 372, 17, sp * 1.1) + SYM.rotor(458, 372, 14, sp * 1.1));
    s += PIPE([[420, 430], [420, 455]], "steam", { secs: sp });
    s += B("condenser", 340, 455, 160, 62, "Kondenzátor", "gőz → víz");
    s += PIPE([[340, 485], [220, 485], [220, 430]], "water", { secs: sp }) + PIPE([[220, 340], [220, 300], [352, 300], [352, 290]], "water", { secs: sp });
    s += B("feed", 150, 340, 140, 90, "Tápvíztartály", "tápszivattyú", SYM.pump(220, 372, 13));
    // hűtés
    s += POLY([[570, 540], [586, 440], [658, 440], [674, 540]], "pl-eq2") + T(692, 500, "hűtőtorony", "b", "start");
    s += PIPE([[500, 475], [578, 475]], "cool", { secs: sp }) + PIPE([[580, 505], [500, 505]], "cool", { secs: sp });
    // tengely, villamos
    s += PART("generator", [540, 340, 110, 90], R(540, 340, 110, 90, "pl-eq", 6) + SYM.gen(595, 378, 26) + T(595, 420, "Generátor", "b"), "mech");
    s += G("mech", LN([[500, 385], [540, 385]], "pl-thick"));
    s += WIRE([[650, 385], [690, 385]], "", "el");
    s += B("trafo", 690, 340, 110, 90, "Blokktranszformátor", null, SYM.trafo(745, 372, 13), "el");
    s += WIRE([[800, 385], [960, 385]], "", "el") + arrow(970, 385) + T(880, 375, "hálózat", "mu xs");
    return s;
  }

  SC.coal = {
    id: "coal", title: "Lignittüzelésű gőzerőmű – részletes séma (porszéntüzelésű blokk elve)",
    lead: "A lignit útja a bunkertől a kéményig, a gőz–víz kör a kazántól a kondenzátorig, a hűtés és a villamos kivezetés. Kattints egy elemre az adatlapjáért; a csúszkákkal a tüzelőhő-teljesítményt, a hatásfokot és a lignit fűtőértékét állíthatod.",
    viewBox: "0 0 1000 560",
    alt: "Lignittüzelésű gőzerőmű blokkvázlata kattintható elemekkel: lignitbunker, szénmalom, kazán, túlhevítő, elektrofilter, kéntelenítő, kémény, gőzturbina, generátor, kondenzátor, tápvíztartály, blokktranszformátor, hűtőtorony",
    layers: [{ id: "fuel", label: "Lignit", color: "var(--ink)" }, { id: "air", label: "Levegő", color: "var(--muted)" }, { id: "flue", label: "Füstgáz", color: "var(--c8)" }, { id: "steam", label: "Gőz", color: "var(--c2)" }, { id: "water", label: "Víz (kondenzátum, tápvíz)", color: "var(--c1)" }, { id: "cool", label: "Hűtővíz", color: "var(--c3)" }, { id: "mech", label: "Turbina–generátor tengely", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--c6)" }],
    parts: COAL_PARTS,
    controls: [{ id: "fuel", label: "Tüzelőhő-teljesítmény", min: 200, max: 1000, step: 20, value: 600, unit: "MW" }, { id: "eta", label: "Bruttó hatásfok (villamos / tüzelőhő)", min: 30, max: 40, step: 1, value: 34, unit: "%" }, { id: "hu", label: "A lignit alsó fűtőértéke", min: 5, max: 9, step: 0.5, value: 7, unit: "MJ/kg", dec: 1 }],
    scene: function (vals) { return coalScene(vals); },
    calc: function (vals) {
      var r = SC.physics.coal(vals.fuel, vals.eta, vals.hu);
      return {
        rows: [["Villamos teljesítmény (bruttó)", nf(r.el, 0) + " MW"], ["Hulladékhő (kondenzátor, füstgáz, veszteség)", nf(r.waste, 0) + " MW"], ["Lignitfogyasztás", nf(r.tph, 0) + " t/h"], ["Szén-dioxid-kibocsátás", nf(r.co2, 0) + " t/h"], ["Fajlagos szén-dioxid-kibocsátás", nf(r.co2PerMWh, 2) + " t/MWh"]],
        formula: "P<sub>el</sub> = η · P<sub>tüzelőhő</sub>;  lignit [t/h] = P<sub>tüzelőhő</sub> · 3,6 / H<sub>a</sub>;  CO₂ [t/h] = P<sub>tüzelőhő</sub> · 3,6 · 101 kg/GJ / 1000",
        assume: "Feltevések (nagyságrendek, nem egy konkrét blokk adatai): a szén-dioxid-kibocsátási tényező 101 kg/GJ (az IPCC alapértelmezett értéke lignitre), a hatásfok állandó, a blokk saját villamosenergia-igényét nem vontuk le. Valós blokkban a hatásfok a terheléstől és a lignit minőségétől is függ."
      };
    },
    intro: "A lignittüzelésű blokk gőzköre ugyanaz, mint az atomerőműé, csak a hőforrás más: a tüzelőanyag égése adja a hőt. A felső chipekkel közeg szerint szűrhetsz. Az elemek jellemző értékei nagyságrendek, nem egy konkrét blokk adatai.",
    note: "Elvi séma, nem egy konkrét erőmű pontos rajza (a valós blokkokban több malom, ventilátor és előmelegítő van, a füstgáztisztítás sorrendje is eltérhet). A számított értékek szemléltetők. A konkrét blokk adatait az üzemeltető dokumentációja tartalmazza, ezeket ide nem vettük át."
  };

  // ============================================================ 2. EGYSZERŰ GÁZTURBINÁS ERŐMŰ
  var GT_PARTS = {
    filter: { name: "Levegőszűrő és szívóház", group: "Gázturbina", role: "A kompresszor nagy mennyiségű levegőt szív be, amelyből a szűrő a port és a sót tartja vissza, mert a szennyeződés lerakódik a lapátokon, és rontja a hatásfokot. Hideg időben a jegesedést is meg kell előzni.", params: [["Levegő-tömegáram (100 MW-os gép)", "kb. 300 és 400 kg/s között", J]], links: ["compressor"] },
    compressor: { name: "Axiális kompresszor", group: "Gázturbina", role: "Sok fokozatú, a turbinával közös tengelyen forgó kompresszor, amely a levegőt nagy nyomásra sűríti. A turbina teljesítményének nagy részét a kompresszor hajtása viszi el, a maradék a hasznos teljesítmény.", params: [["Nyomásviszony", "kb. 12 és 20 között", J]], links: ["filter", "combustor"] },
    combustor: { name: "Égőtér", group: "Gázturbina", role: "A sűrített levegőbe földgázt (vagy tartaléktüzelőanyagként gázolajat) fújnak, és folyamatosan égetik. Az égés levegőfeleslege nagy, hogy az égéstermék hőmérséklete a turbinalapátok hőállóságán belül maradjon. Az előkevert égők csökkentik a nitrogén-oxid-kibocsátást.", params: [["Turbina-belépő hőmérséklet", "kb. 1200 és 1500 °C között", J]], links: ["compressor", "gas", "turbine"] },
    gas: { name: "Gázfogadó állomás és szabályozószelepek", group: "Tüzelőanyag", role: "A szállítóvezetékből érkező földgázt megszűrik, mérik, és a turbina igényének megfelelő nyomásra szabályozzák. A gázszelepek állása szabja meg a teljesítményt; vészleállításnál a gyorszáró szelepek zárnak.", params: [["Gáznyomás a gép előtt", "kb. 2 és 5 MPa között", J]], links: ["combustor"] },
    turbine: { name: "Gázturbina (expander)", group: "Gázturbina", role: "A forró, nagynyomású égéstermék a turbinában kitágul, és forgatja a közös tengelyt: ez hajtja a kompresszort és a generátort. Kombinált ciklus nélkül a kipufogógáz hője elvész, ezért a hatásfok alacsonyabb, de a gép gyorsan indul és terhelhető.", params: [["Fordulatszám", "3000 1/min (50 Hz-nél)", J], ["Indítás teljes terhelésig", "kb. 10 és 30 perc között", J]], links: ["combustor", "generator", "exhaust"] },
    generator: { name: "Generátor", group: "Villamos oldal", role: "Kétpólusú szinkron turbógenerátor, a turbinával közös tengelyen (a kisebb gépeknél hajtóművön át). Levegő- vagy hidrogénhűtésű. Az indítás közben a generátort motorként használják a gép felpörgetésére.", params: [["Kapocsfeszültség", "kb. 10 és 15 kV között", J]], links: ["turbine", "starter", "trafo"] },
    starter: { name: "Indítóberendezés (statikus frekvenciaváltó)", group: "Villamos oldal", role: "Álló állapotból a generátor motorként forgatja fel a gépet; ehhez a frekvenciaváltó változó frekvenciájú feszültséget ad a generátor állórészére. A gyújtás után a turbina maga gyorsít tovább, az indító lekapcsol.", params: [["Felpörgetés a gyújtásig", "kb. 20 és 30 % fordulatszámig", J]], links: ["generator"] },
    exhaust: { name: "Kipufogó és kémény", group: "Gázturbina", role: "A turbinából kilépő, még 450 és 600 °C körüli füstgázt a kéményen át a levegőbe engedik. Ennek hője egyszerű ciklusban elvész: ez a hatásfok fő korlátja, és ezt hasznosítja a kombinált ciklus hőhasznosító kazánja.", params: [["Kipufogógáz-hőmérséklet", "kb. 450 és 600 °C között", J]], links: ["turbine"] },
    trafo: { name: "Blokktranszformátor és hálózati kivezetés", group: "Villamos oldal", role: "A generátor feszültségét a hálózat szintjére emeli (itt jellemzően 120 kV). A csatlakozást megszakító és védelem kapcsolja a hálózatra. A gázturbinás erőműveket gyakran tartalékként, rendszerszintű szolgáltatásra is használják.", params: [["Csatlakozási feszültség", "120 kV", J]], links: ["generator"] }
  };

  function gtScene(v) {
    var sp = secsOf(v.fuel, 50, 450, 3.2, 1.2), s = "";
    s += R(0, 470, 1000, 30, "pl-earth");
    s += G("mech", LN([[200, 235], [790, 235]], "pl-thick"));
    s += PIPE([[20, 235], [90, 235]], "air", { secs: sp });
    s += B("filter", 90, 190, 70, 90, "Szűrő", "szívóház");
    s += PIPE([[160, 235], [200, 235]], "air", { secs: sp });
    s += PART("compressor", [200, 175, 160, 120], POLY([[200, 195], [360, 215], [360, 255], [200, 275]], "pl-eq2") + SYM.rotor(250, 235, 18, sp * 1.2) + SYM.rotor(300, 235, 14, sp * 1.2) + T(280, 312, "Kompresszor", "b"));
    s += PART("combustor", [380, 170, 110, 125], R(380, 190, 110, 90, "pl-eq", 10) + SYM.flame(435, 235, 1.4) + T(435, 312, "Égőtér", "b"));
    s += PIPE([[360, 235], [380, 235]], "air", { secs: sp }) + PIPE([[490, 235], [520, 235]], "flue", { secs: sp });
    s += PART("turbine", [520, 175, 150, 120], POLY([[520, 215], [670, 195], [670, 275], [520, 255]], "pl-eq2") + SYM.rotor(560, 235, 14, sp * 1.2) + SYM.rotor(615, 235, 18, sp * 1.2) + T(595, 312, "Gázturbina", "b"));
    s += PIPE([[670, 235], [740, 235], [740, 120]], "flue", { secs: sp });
    s += PART("exhaust", [715, 40, 50, 210], POLY([[722, 120], [758, 120], [754, 50], [726, 50]], "pl-eq2") + T(795, 80, "kipufogó, kémény", "mu xs", "start"));
    s += PIPE([[390, 130], [435, 130], [435, 190]], "gas", { secs: sp });
    s += PART("gas", [310, 100, 130, 60], R(310, 100, 80, 50, "pl-eq", 4) + SYM.valve(350, 125, 9) + T(350, 142, "gázállomás", "mu xs") + PIPE([[310, 125], [280, 125], [20, 125]], "gas", { secs: sp, rev: true }));
    s += PART("generator", [790, 195, 90, 80], SYM.gen(835, 235, 30) + T(835, 288, "Generátor", "b"), "mech");
    s += PART("starter", [790, 330, 100, 70], R(790, 340, 100, 50, "pl-eq", 4) + T(840, 360, "indító", "b") + T(840, 376, "(frekvenciaváltó)", "mu xs"), "el");
    s += WIRE([[835, 265], [835, 340]], "pl-dash", "el");
    s += WIRE([[880, 235], [920, 235], [920, 255]], "", "el");
    s += PART("trafo", [895, 255, 70, 90], SYM.trafo(920, 285, 14) + T(920, 335, "transzf.", "mu xs") + WIRE([[920, 316], [920, 420], [990, 420]], "", "el") + arrow(998, 420), "el");
    return s;
  }

  SC.gt = {
    id: "gt", title: "Gázturbinás erőmű – részletes séma (egyszerű, nyitott ciklus)",
    lead: "A levegő útja a szűrőtől a kéményig: kompresszor, égőtér, turbina, generátor és a villamos kivezetés. A kipufogógáz hője ebben a kialakításban elvész, ezért gyors, de kisebb hatásfokú az erőmű. Kattints egy elemre az adatlapjáért.",
    viewBox: "0 0 1000 480",
    alt: "Egyszerű gázturbinás erőmű rajza kattintható elemekkel: levegőszűrő, kompresszor, égőtér, gázállomás, gázturbina, generátor, indítóberendezés, kipufogó és blokktranszformátor",
    layers: [{ id: "air", label: "Levegő", color: "var(--muted)" }, { id: "gas", label: "Földgáz", color: "var(--c4)" }, { id: "flue", label: "Égéstermék, füstgáz", color: "var(--c8)" }, { id: "mech", label: "Közös tengely", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--c6)" }],
    parts: GT_PARTS,
    controls: [{ id: "fuel", label: "Tüzelőanyag-teljesítmény", min: 50, max: 450, step: 10, value: 300, unit: "MW" }, { id: "eta", label: "Villamos hatásfok", min: 28, max: 40, step: 1, value: 35, unit: "%" }],
    scene: function (vals) { return gtScene(vals); },
    calc: function (vals) {
      var r = SC.physics.gt(vals.fuel, vals.eta);
      return {
        rows: [["Villamos teljesítmény", nf(r.el, 0) + " MW"], ["Hulladékhő (főleg a kipufogógázban)", nf(r.waste, 0) + " MW"], ["Földgázfogyasztás", nf(r.gas, 1) + " m³/s (normál)"], ["Szén-dioxid-kibocsátás", nf(r.co2, 0) + " t/h"], ["Fajlagos szén-dioxid-kibocsátás", nf(r.co2PerMWh, 2) + " t/MWh"]],
        formula: "P<sub>el</sub> = η · P<sub>tüzelőanyag</sub>;  gáz [m³/s] = P<sub>tüzelőanyag</sub> / H<sub>i</sub>;  CO₂ [t/h] = P<sub>tüzelőanyag</sub> · 3,6 · 56,1 kg/GJ / 1000",
        assume: "Feltevések (nagyságrendek, nem egy konkrét gép adatai): a földgáz fűtőértéke 34 MJ/m³ (normál köbméterenként), a szén-dioxid-kibocsátási tényező 56,1 kg/GJ (az IPCC alapértelmezett értéke földgázra). Részterhelésen a hatásfok romlik; a számítás állandó hatásfokkal dolgozik."
      };
    },
    intro: "Az egyszerű gázturbinás erőmű gyorsan indul, ezért rendszerszabályozásra és tartalékra használják. Az ábra a levegő és a tüzelőanyag útját mutatja a kéményig. Az elemek jellemző értékei nagyságrendek, nem egy konkrét gép adatai.",
    note: "Elvi séma, nem egy konkrét erőmű pontos rajza. A számított értékek szemléltetők. A konkrét gép adatait (típus, teljesítmény, tüzelőanyag, kibocsátási határértékek) a gyártói és az üzemeltetői dokumentáció tartalmazza, ezeket ide nem vettük át."
  };

  // ============================================================ 3. GEOTERMIKUS (ORC) ERŐMŰ
  var GEO_PARTS = {
    prod: { name: "Termelőkút", group: "Földalatti kör", role: "A mélyből forró termálvizet hoz a felszínre, szivattyúval vagy önmagától. A víz hőmérséklete és hozama határozza meg a hasznosítható hőteljesítményt. A termálvíz oldott sókat és gázokat tartalmaz, ezért a rendszert korrózióállóra készítik.", params: [["Termálvíz hőmérséklete (hazai, ORC-hez)", "kb. 100 és 150 °C között", J]], links: ["pump", "evap"] },
    pump: { name: "Kútszivattyú", group: "Földalatti kör", role: "A termelőkútban a vizet a felszínre emeli, és a hőcserélőn át a visszasajtoló kútig nyomja. Fogyasztása a bruttó teljesítmény jelentős részét viheti el, ezért a nettó termelés kisebb.", params: [["Saját fogyasztás a bruttó termelés arányában", "kb. 10 és 25 % között", J]], links: ["prod", "inject"] },
    evap: { name: "Előmelegítő és elpárologtató (hőcserélő)", group: "ORC-kör", role: "A termálvíz hőjét a zárt ORC-körben keringő, kis forráspontú közegnek adja át, amely elpárolog. A két közeg nem keveredik, így a termálvíz sói nem jutnak a turbinába. A hőmérséklet-különbség egyben a leadható teljesítmény korlátja.", params: [["Hőmérséklet-különbség a két közeg között", "kb. 5 és 15 K között", J]], links: ["prod", "turbine", "inject"] },
    turbine: { name: "ORC-turbina", group: "ORC-kör", role: "Az elpárolgott, nagynyomású közeg a turbinában kitágul, és forgatja a generátort. Az organikus közeg (például szénhidrogén vagy hűtőközeg) gőze alacsony hőmérsékleten is nagy nyomást ad, ezért alkalmas gyenge hőforrásra.", params: [["Fordulatszám", "kb. 1500 és 3000 1/min között", J]], links: ["evap", "generator", "cond"] },
    generator: { name: "Generátor", group: "ORC-kör", role: "Szinkron- vagy aszinkrongenerátor, a turbinával közös tengelyen vagy hajtóművön át. A kis egységek gyakran közvetlenül a középfeszültségű hálózatra csatlakoznak.", params: [["Kapocsfeszültség", "kb. 0,4 és 10 kV között", J]], links: ["turbine", "trafo"] },
    cond: { name: "Léghűtéses kondenzátor", group: "ORC-kör", role: "A turbinából kilépő közeg gőzét kívülről levegővel hűtik, hogy lecsapódjon. A környezeti hőmérséklet így közvetlenül hat a termelésre: hidegebb levegőnél nagyobb a hőmérséklet-különbség, és több villamos energia nyerhető.", params: [["Lecsapódási hőmérséklet", "a környezeti hőmérséklet fölött kb. 10 és 20 K-nel", J]], links: ["turbine", "fpump"] },
    fpump: { name: "Közegszivattyú", group: "ORC-kör", role: "A lecsapódott munkaközeget az elpárologtató nyomására emeli, és visszanyomja a hőcserélőbe. Teljesítményigénye a turbina teljesítményének kis hányada, mert folyadékot kell nyomni, nem gőzt.", params: [["Teljesítményigény a turbinához képest", "kb. 5 és 10 % között", J]], links: ["cond", "evap"] },
    inject: { name: "Visszasajtoló kút", group: "Földalatti kör", role: "A lehűlt termálvizet visszanyomja a vízadó rétegbe. Ez fenntartja a rétegnyomást, és megelőzi a sós víz felszíni elhelyezését. A visszasajtolás a megújulás fontos feltétele: a kútpárt úgy kell méretezni, hogy a hideg víz ne érje el a termelőkutat.", params: [["Visszasajtolt víz hőmérséklete", "kb. 50 és 70 °C között", J]], links: ["evap", "pump"] },
    trafo: { name: "Transzformátor és hálózati csatlakozás", group: "Villamos oldal", role: "A generátor feszültségét a csatlakozási szintre (jellemzően 10 vagy 20 kV) emeli, és a megszakítón át kapcsolja a középfeszültségű hálózatra. A kis egységek mérése és védelme egyszerűsített, de a hálózati csatlakozás feltételeit teljesíteniük kell.", params: [["Csatlakozási feszültség", "10 vagy 20 kV", J]], links: ["generator"] }
  };

  function geoScene(v) {
    var sp = secsOf(v.m, 10, 120, 3.6, 1.4), s = "";
    s += R(0, 340, 1000, 160, "pl-earth");
    // kutak (földalatti kör)
    s += LN([[120, 340], [120, 470]], "pl-thick") + LN([[300, 340], [300, 470]], "pl-thick");
    s += PIPE([[120, 470], [120, 300], [120, 250], [400, 250]], "brine", { secs: sp });
    s += PIPE([[400, 290], [300, 290], [300, 470]], "brine", { secs: sp });
    s += PART("prod", [60, 330, 120, 150], T(120, 500, "termelőkút", "b") + SYM.pump(120, 420, 13));
    s += PART("pump", [180, 380, 90, 90], T(225, 430, "kútszivattyú", "mu xs") + SYM.motor(225, 405, 12));
    s += PART("inject", [250, 330, 100, 150], T(300, 500, "visszasajtoló kút", "b"));
    s += T(215, 200, "termálvíz (forró)", "mu xs") + T(350, 310, "visszasajtolt (hideg)", "mu xs", "start");
    // ORC kör
    s += PART("evap", [400, 220, 150, 100], R(400, 220, 150, 100, "pl-eq", 6) + LN([[415, 250], [535, 250]], "pl-thin") + LN([[415, 290], [535, 290]], "pl-thin") + T(475, 306, "elpárologtató", "b"));
    s += PIPE([[550, 245], [620, 245], [620, 170], [660, 170]], "steam", { secs: sp }) + T(595, 160, "közeggőz", "mu xs");
    s += PART("turbine", [660, 130, 120, 80], POLY([[660, 150], [780, 130], [780, 210], [660, 190]], "pl-eq2") + SYM.rotor(715, 170, 17, sp * 1.1) + T(720, 226, "ORC-turbina", "b"));
    s += G("mech", LN([[780, 170], [820, 170]], "pl-thick"));
    s += PART("generator", [820, 135, 80, 70], SYM.gen(860, 170, 28) + T(860, 220, "Generátor", "b"), "mech");
    s += PIPE([[720, 210], [720, 250], [760, 250]], "steam", { secs: sp });
    s += PART("cond", [760, 230, 160, 70], R(760, 230, 160, 70, "pl-eq", 6) + SYM.rotor(800, 268, 14, sp * 0.8) + SYM.rotor(850, 268, 14, sp * 0.8, true) + T(840, 292, "léghűtéses kondenzátor", "mu xs"));
    s += PIPE([[760, 280], [640, 280], [640, 330], [590, 330]], "water", { secs: sp });
    s += PART("fpump", [560, 310, 70, 50], SYM.pump(600, 335, 12) + T(600, 372, "közegszivattyú", "mu xs"));
    s += PIPE([[590, 330], [470, 330], [470, 320]], "water", { secs: sp });
    s += WIRE([[900, 170], [940, 170], [940, 190]], "", "el");
    s += PART("trafo", [915, 190, 50, 70], SYM.trafo(940, 215, 12), "el");
    s += WIRE([[940, 240], [940, 300], [990, 300]], "", "el") + arrow(998, 300);
    return s;
  }

  SC.geo = {
    id: "geo", title: "Geotermikus erőmű – részletes séma (kis hőmérsékletű, ORC-s elv)",
    lead: "A termálvíz útja a mélyből a hőcserélőn át vissza a rétegbe, a zárt ORC-kör (elpárologtató, turbina, kondenzátor, szivattyú) és a villamos kivezetés. Kattints egy elemre az adatlapjáért; a csúszkákkal a vízhozamot, a hőmérsékletet és a környezeti hőmérsékletet állíthatod.",
    viewBox: "0 80 1000 440",
    alt: "Geotermikus (ORC-s) erőmű rajza kattintható elemekkel: termelőkút, kútszivattyú, visszasajtoló kút, elpárologtató, ORC-turbina, generátor, léghűtéses kondenzátor, közegszivattyú, transzformátor",
    layers: [{ id: "brine", label: "Termálvíz", color: "var(--c2)" }, { id: "steam", label: "Munkaközeg (gőz)", color: "var(--c2)" }, { id: "water", label: "Munkaközeg (folyadék)", color: "var(--c1)" }, { id: "mech", label: "Turbina–generátor tengely", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--c6)" }],
    parts: GEO_PARTS,
    controls: [{ id: "m", label: "Termálvíz hozama", min: 10, max: 120, step: 5, value: 50, unit: "kg/s" }, { id: "Tin", label: "Termálvíz hőmérséklete a felszínen", min: 90, max: 160, step: 5, value: 120, unit: "°C" }, { id: "Tamb", label: "Környezeti hőmérséklet", min: -10, max: 35, step: 1, value: 10, unit: "°C" }],
    scene: function (vals) { return geoScene(vals); },
    calc: function (vals) {
      var r = SC.physics.geo(vals.m, vals.Tin, vals.Tamb);
      return {
        rows: [["A termálvízből kivett hőteljesítmény", nf(r.th, 1) + " MW"], ["Carnot-hatásfok (a két hőmérséklet között)", nf(100 * r.carnot, 1) + " %"], ["Becsült villamos hatásfok", nf(100 * r.eta, 1) + " %"], ["Villamos teljesítmény (bruttó)", nf(r.el, 2) + " MW"], ["A léghűtésnek leadott hő", nf(r.waste, 1) + " MW"]],
        formula: "P<sub>hő</sub> = m · c · (T<sub>be</sub> − 60 °C);  η ≈ 0,45 · (1 − T<sub>hideg</sub> / T<sub>meleg</sub>) (kelvinben)",
        assume: "Feltevések (nagyságrendek, nem egy konkrét erőmű adatai): c = 4,2 kJ/(kg·K), a visszasajtolt víz hőmérséklete 60 °C, T<sub>meleg</sub> = a belépő hőmérséklet mínusz 10 K, T<sub>hideg</sub> = a környezeti hőmérséklet plusz 15 K, a valós hatásfok a Carnot-hatásfok 45 %-a. A kútszivattyú és a közegszivattyú fogyasztását nem vontuk le."
      };
    },
    intro: "A geotermikus erőmű a föld mélyéből kapott meleg vizet használja hőforrásnak. Alacsony hőmérsékleten a víz közvetlenül nem hajtana turbinát, ezért egy kis forráspontú közeget párologtatnak el vele zárt körben (ORC). Az elemek jellemző értékei nagyságrendek.",
    note: "Elvi séma, nem egy konkrét erőmű pontos rajza. A számított értékek szemléltetők. A konkrét erőmű adatait (kútmélység, hozam, közeg, hatásfok) az üzemeltető közli, ezeket ide nem vettük át."
  };

  SC.order2 = (SC.order2 || []).concat(["coal", "gt", "geo"]);
  if (typeof module !== "undefined" && module.exports) module.exports = SC;
})(typeof window !== "undefined" ? window : globalThis);
