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
    layers: [{ id: "fuel", label: "Lignit", color: "var(--ink)" }, { id: "air", label: "Levegő", color: "var(--muted)" }, { id: "flue", label: "Füstgáz", color: "var(--c8)" }, { id: "steam", label: "Gőz", color: "var(--c2)" }, { id: "water", label: "Víz (kondenzátum, tápvíz)", color: "var(--c1)" }, { id: "cool", label: "Hűtővíz", color: "var(--c3)" }, { id: "mech", label: "Turbina–generátor tengely", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--pl-el)" }],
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
    layers: [{ id: "air", label: "Levegő", color: "var(--muted)" }, { id: "gas", label: "Földgáz", color: "var(--c4)" }, { id: "flue", label: "Égéstermék, füstgáz", color: "var(--c8)" }, { id: "mech", label: "Közös tengely", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--pl-el)" }],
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

  // Új adatlapok és kapcsolatok a részletes geotermikus sémához
  GEO_PARTS.wellhead = { name: "Kútfej, szűrő és gáztalanító", group: "Földalatti kör", role: "A termálvíz a kútfejen át jut a felszíni körbe. A szűrő a homokot és a kivált sórészecskéket fogja meg, a gáztalanító az oldott gázokat választja le, hogy a hőcserélőben ne rakódjon le vízkő és ne korrodáljon a cső. A kút nyomását úgy tartják, hogy a víz a hőcserélőben ne forrjon fel, mert a gőzképződés lerakódást és szivattyúkárosodást okozna.", params: [["Kútfej nyomása", "kb. 5 és 20 bar között", J], ["Szűrő szemcseméret", "kb. 50 és 200 μm között", J]], links: ["prod", "evap", "dcs"] };
  GEO_PARTS.tank = { name: "Munkaközeg-tartály", group: "ORC-kör", role: "A zárt körben keringő munkaközeg készlete és kiegyenlítő térfogata. A tartályból szívja el a közegszivattyú a lecsapódott folyadékot; a tartály nyugalmi szintje biztosítja, hogy a szivattyú ne kapjon gőzt (kavitációvédelem). A közeg gyúlékony lehet, ezért a körön gázérzékelés és szivárgásfigyelés van.", params: [["Közeg", "szénhidrogén vagy hűtőközeg, a tervezéstől függ", "jelölés"]], links: ["cond", "fpump"] };
  GEO_PARTS.ts = { name: "Hőmérséklet–entrópia (T–s) diagram", group: "Termodinamika", role: "Az ábra a munkaközeg körfolyamatát mutatja. A harang alakú görbe alatt van a gőz és a folyadék keveréke; a száraz közegnél (szénhidrogén) a gőzoldali ág jobbra hajlik, ezért a turbinában kitáguló gőz szárazon, túlhevítve marad, és nem csapódik le a lapátokon. A körfolyamat négy szakasza: folyadék melegítése, elpárologtatás, expanzió a turbinában, lecsapódás a léghűtésű kondenzátorban. Az ábra szemléltető, nem egy konkrét közeg adatsora; a két hőmérséklet a számításból jön.", params: [["Párolgási hőmérséklet", "a termálvíz belépő hőmérséklete mínusz 10 K", "jelölés"], ["Lecsapódási hőmérséklet", "a környezeti hőmérséklet plusz 15 K", "jelölés"]], links: ["evap", "turbine", "cond"] };
  GEO_PARTS.dcs = { name: "Folyamatirányítás (DCS)", group: "Szabályozás", role: "Folyamatosan méri a kútfej nyomását és hőmérsékletét, a termálvíz hozamát, a közeg hőmérsékletét és nyomását, valamint a turbina fordulatszámát. Az elpárologtató kimeneténél a túlhevítést tartja, a kútszivattyú fordulatszámát a hozamhoz igazítja, és védelmi leoldást ad, ha a nyomás vagy a hőmérséklet kilép a megengedett sávból.", params: [["Mérések száma", "néhány tucat", J]], links: ["wellhead", "evap", "turbine"] };
  GEO_PARTS.acsw = { name: "Generátor-megszakító", group: "Villamos oldal", role: "A generátort választja le a hálózatról. Hálózati hiba vagy belső hiba esetén a védelem leoldja, indításkor a szinkronizálás után zárja. Karbantartásnál a megszakító és a mellette lévő szakaszoló biztosítja a feszültségmentes állapotot.", params: [["Névleges feszültség", "kb. 0,4 és 10 kV között", J]], links: ["generator", "trafo"] };
  GEO_PARTS.meter = { name: "Elszámolási mérő", group: "Villamos oldal", role: "A csatlakozási pontnál méri a hálózatba táplált villamos energiát (Wh). A mérőt hitelesítik, és az értékesítés elszámolása erre épül. A mérő a bruttó termelésből már levonja a segédüzem (kútszivattyú, ventilátorok) fogyasztását, ha az a mérés előtt csatlakozik.", params: [["Mérési időköz", "általában 15 perc", J]], links: ["trafo"] };
  GEO_PARTS.balance = { name: "Hőmérleg", group: "Mérleg", role: "A termálvízből kivett hőteljesítmény két részre oszlik: a zöld rész villamos teljesítmény, a narancssárga rész a léghűtésnek leadott hő. Kis hőmérsékletű forrásnál a Carnot-hatásfok eleve kicsi, ezért a hő nagy része elvész, és a hatásfok a hőmérséklettel gyorsan nő. A kútszivattyú és a ventilátorok saját fogyasztása a nettó termelést tovább csökkenti.", params: [["Villamos hatásfok kis hőmérsékletű forrásnál", "kb. 8 és 15 % között", J]], links: ["evap", "cond", "ts"] };
  GEO_PARTS.prod.links = ["pump", "wellhead", "inject"]; GEO_PARTS.pump.links = ["prod", "wellhead"]; GEO_PARTS.evap.links = ["wellhead", "turbine", "fpump", "ts"];
  GEO_PARTS.turbine.links = ["evap", "generator", "cond", "ts"]; GEO_PARTS.generator.links = ["turbine", "acsw"]; GEO_PARTS.cond.links = ["turbine", "tank", "balance"];
  GEO_PARTS.fpump.links = ["tank", "evap"]; GEO_PARTS.inject.links = ["evap", "prod"]; GEO_PARTS.trafo.links = ["acsw", "meter"];

  // A munkaközeg harangja a T–s diagramon (szemléltető, száraz közeg): hőmérséklet (°C) → vízszintes hely
  var DOME_L = [[0, 95], [10, 100], [80, 140], [130, 175], [170, 205], [185, 225]];
  var DOME_R = [[0, 250], [10, 255], [40, 270], [70, 280], [110, 286], [140, 282], [165, 262], [185, 225]];
  function domeX(tab, T) {
    var i, a, b;
    T = Math.max(0, Math.min(185, T));
    for (i = 1; i < tab.length; i++) if (T <= tab[i][0]) { a = tab[i - 1]; b = tab[i]; return a[1] + (b[1] - a[1]) * (T - a[0]) / (b[0] - a[0]); }
    return tab[tab.length - 1][1];
  }

  function geoScene(v) {
    var sp = secsOf(v.m, 10, 120, 3.6, 1.4), s = "", i;
    var r = SC.physics.geo(v.m, v.Tin, v.Tamb), Th = v.Tin - 10, Tc = v.Tamb + 15;
    var FR = function (x, y, w, h) { return LN([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], "pl-thin"); };
    // ---- földalatti kör
    s += R(0, 330, 430, 230, "pl-earth") + R(0, 470, 430, 50, "pl-eq2");
    s += T(215, 513, "termálvízadó réteg (a mélység nem méretarányos)", "mu xs");
    s += LN([[70, 330], [70, 495]], "pl-thick") + LN([[360, 330], [360, 495]], "pl-thick");
    s += PIPE([[360, 495], [70, 495]], "brine", { secs: sp * 2.2 });
    s += PIPE([[70, 495], [70, 330], [70, 215], [100, 215]], "brine", { secs: sp });
    s += PIPE([[200, 215], [240, 215]], "brine", { secs: sp });
    s += PIPE([[240, 275], [215, 275], [215, 312], [360, 312], [360, 495]], "brine", { secs: sp });
    s += PART("prod", [40, 335, 60, 150], T(70, 548, "termelőkút", "b xs"));
    s += PART("pump", [46, 384, 48, 40], SYM.pump(70, 404, 13) + T(106, 408, "kútszivattyú", "mu xs", "start"));
    s += PART("inject", [330, 335, 60, 150], T(360, 548, "visszasajtoló kút", "b xs"));
    s += T(78, 270, "termálvíz " + nf(v.Tin, 0) + " °C", "mu xs", "start") + T(222, 324, "visszasajtolt, kb. 60 °C", "mu xs", "start");
    s += PART("wellhead", [100, 190, 100, 50], R(100, 190, 100, 50, "pl-eq", 6) + T(150, 212, "kútfej, szűrő,", "b xs") + T(150, 226, "gáztalanító", "b xs"));
    // ---- hőcserélő (előmelegítő + elpárologtató)
    s += PART("evap", [240, 190, 170, 110], R(240, 190, 170, 110, "pl-eq", 6) + LN([[240, 245], [410, 245]], "pl-thin") + T(325, 203, "elpárologtató", "b xs") + T(325, 259, "előmelegítő", "b xs"));
    s += PIPE([[240, 215], [395, 215], [395, 275], [240, 275]], "brine", { secs: sp });
    s += PIPE([[410, 288], [260, 288], [260, 247]], "water", { secs: sp }) + PIPE([[260, 247], [260, 228], [410, 228], [470, 228], [470, 150], [520, 150]], "steam", { secs: sp });
    s += T(478, 205, "közeggőz", "mu xs", "start") + T(456, 322, "folyékony közeg", "mu xs", "start");
    // ---- ORC turbina, generátor
    s += PART("turbine", [520, 108, 120, 84], POLY([[520, 130], [640, 110], [640, 190], [520, 170]], "pl-eq2") + SYM.rotor(580, 150, 17, sp * 1.1) + T(580, 104, "ORC-turbina", "b xs"));
    s += G("mech", LN([[640, 150], [672, 150]], "pl-thick"));
    s += PART("generator", [670, 115, 60, 85], SYM.gen(700, 150, 28) + T(700, 196, "Generátor", "b xs"), "mech");
    s += PIPE([[610, 190], [610, 235]], "steam", { secs: sp });
    s += PART("cond", [570, 235, 250, 70], R(570, 235, 250, 70, "pl-eq", 6) + SYM.rotor(640, 270, 14, sp * 0.8) + SYM.rotor(740, 270, 14, sp * 0.8, true) + T(695, 299, "léghűtéses kondenzátor", "mu xs"));
    s += PIPE([[760, 305], [760, 345], [640, 345]], "water", { secs: sp });
    s += PART("tank", [560, 325, 80, 40], R(560, 325, 80, 40, "pl-eq", 4) + T(600, 349, "közegtartály", "mu xs"));
    s += PIPE([[560, 345], [480, 345], [450, 345], [450, 288], [410, 288]], "water", { secs: sp });
    s += PART("fpump", [470, 325, 60, 40], SYM.pump(500, 345, 12) + T(500, 380, "közegszivattyú", "mu xs"));
    // ---- villamos kivezetés
    s += WIRE([[730, 150], [752, 150]], "", "el") + WIRE([[780, 150], [800, 150]], "", "el") + WIRE([[885, 150], [898, 150]], "", "el") + WIRE([[926, 150], [990, 150]], "", "el") + arrow(998, 150);
    s += PART("acsw", [752, 136, 28, 28], SYM.breaker(766, 150, true), "el") + T(766, 176, "megszakító", "mu xs");
    s += B("trafo", 800, 108, 85, 84, "Transzf.", "10 / 20 kV", SYM.trafo(842, 136, 10), "el");
    s += PART("meter", [898, 136, 28, 28], P.circle(912, 150, 9, "pl-eq2") + T(912, 153, "Wh", "b xs"), "el") + T(912, 176, "mérő", "mu xs");
    // ---- szabályozás
    s += PART("dcs", [440, 20, 260, 56], R(440, 24, 260, 48, "pl-eq", 4) + T(570, 44, "folyamatirányítás (DCS)", "b") + T(570, 60, "kútfej, hőmérséklet, fordulatszám", "mu xs"), "ctl");
    s += '<path class="pl-wire pl-dash" data-l="ctl" d="M535 72 V125"/><path class="pl-wire pl-dash" data-l="ctl" d="M440 48 H425 V196 H410"/>';
    // ---- T–s diagram
    var yT = function (T) { return 156 - 0.55 * T; };
    var pts = function (tab) { return tab.map(function (q) { return [q[1], yT(q[0])]; }); };
    var ts = FR(10, 20, 380, 160) + T(20, 38, "T–s diagram (szemléltető)", "b", "start");
    ts += LN([[60, 50], [60, 156], [380, 156]], "pl-thin") + T(54, 159, "0", "mu xs", "end") + T(54, yT(100) + 3, "100", "mu xs", "end") + T(52, 56, "°C", "mu xs", "end") + T(380, 170, "entrópia", "mu xs", "end");
    ts += LN(pts(DOME_L).concat(pts(DOME_R).reverse()), "pl-thin");
    var x1 = domeX(DOME_L, Tc), x2 = domeX(DOME_L, Th), x3 = domeX(DOME_R, Th);
    ts += LN([[x1, yT(Tc)], [x2, yT(Th)], [x3, yT(Th)], [x3, yT(Tc)], [x1, yT(Tc)]], "pl-thick");
    ts += T(x1 - 6, yT(Tc) + 12, "1", "b xs", "end") + T(x2 - 6, yT(Th) - 3, "2", "b xs", "end") + T(x3 + 6, yT(Th) - 3, "3", "b xs", "start") + T(x3 + 6, yT(Tc) + 12, "4", "b xs", "start");
    ts += T(300, 64, "párolgás: " + nf(Th, 0) + " °C", "mu xs", "start") + T(300, 76, "lecsapódás: " + nf(Tc, 0) + " °C", "mu xs", "start");
    s += PART("ts", [10, 20, 380, 160], ts);
    // ---- hőmérleg (a csúszkák szerint)
    var TH = 50, W = 280, wTh = W * Math.min(1, r.th / TH), wEl = wTh * r.eta;
    s += FR(660, 380, 330, 170) + T(670, 398, "Hőmérleg (számított)", "b", "start");
    s += LN([[690, 450], [690 + W, 450]], "pl-thin") + LN([[690, 444], [690, 456]], "pl-thin") + LN([[690 + W, 444], [690 + W, 456]], "pl-thin") + T(690, 468, "0", "mu xs") + T(690 + W, 468, "50 MW", "mu xs", "end");
    if (wTh > 0) s += '<rect class="pl-eq" x="690" y="418" width="' + wEl.toFixed(1) + '" height="26" style="fill:color-mix(in srgb,var(--pl-el) 55%,var(--surface))"/><rect class="pl-eq" x="' + (690 + wEl).toFixed(1) + '" y="418" width="' + (wTh - wEl).toFixed(1) + '" height="26" style="fill:color-mix(in srgb,var(--c2) 55%,var(--surface))"/>';
    s += PART("balance", [660, 380, 330, 170], T(690, 488, "bruttó villamos teljesítmény: " + nf(r.el, 2) + " MW (zöld)", "v", "start") + T(690, 506, "léghűtésnek leadott hő: " + nf(r.waste, 1) + " MW (narancs)", "mu", "start") + T(690, 524, "hatásfok: " + nf(100 * r.eta, 1) + " %", "mu", "start") + T(690, 540, "a kútszivattyú és a ventilátorok fogyasztása nincs levonva", "mu xs", "start"));
    return s;
  }

  SC.geo = {
    id: "geo", title: "Geotermikus erőmű – részletes séma (kis hőmérsékletű, ORC-s elv)",
    lead: "A termálvíz útja a mélyből a kútfejen és a hőcserélőn át vissza a rétegbe, a zárt ORC-kör (elpárologtató, turbina, kondenzátor, tartály, szivattyú), a T–s diagram, a villamos kivezetés és a számított hőmérleg. Kattints egy elemre az adatlapjáért; a csúszkákkal a vízhozamot, a hőmérsékletet és a környezeti hőmérsékletet állíthatod.",
    viewBox: "0 0 1000 560",
    alt: "Geotermikus (ORC-s) erőmű rajza kattintható elemekkel: termelőkút szivattyúval, kútfej és szűrő, visszasajtoló kút, előmelegítő és elpárologtató, ORC-turbina, generátor, léghűtéses kondenzátor, közegtartály, közegszivattyú, megszakító, transzformátor, mérő, folyamatirányítás, T–s diagram és hőmérleg",
    layers: [{ id: "brine", label: "Termálvíz", color: "var(--c2)" }, { id: "steam", label: "Munkaközeg (gőz)", color: "var(--c2)" }, { id: "water", label: "Munkaközeg (folyadék)", color: "var(--c1)" }, { id: "mech", label: "Turbina–generátor tengely", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--pl-el)" }, { id: "ctl", label: "Mérés és szabályozás", color: "var(--ink2)" }],
    parts: GEO_PARTS,
    tour: ["prod","pump","wellhead","evap","ts","turbine","generator","acsw","trafo","meter","cond","tank","fpump","inject","dcs","balance"],
    controls: [{ id: "m", label: "Termálvíz hozama", min: 10, max: 120, step: 5, value: 50, unit: "kg/s" }, { id: "Tin", label: "Termálvíz hőmérséklete a felszínen", min: 90, max: 160, step: 5, value: 120, unit: "°C" }, { id: "Tamb", label: "Környezeti hőmérséklet", min: -10, max: 35, step: 1, value: 10, unit: "°C" }],
    scene: function (vals) { return geoScene(vals); },
    calc: function (vals) {
      var r = SC.physics.geo(vals.m, vals.Tin, vals.Tamb);
      return {
        rows: [["A termálvízből kivett hőteljesítmény", nf(r.th, 1) + " MW"], ["Carnot-hatásfok (a két hőmérséklet között)", nf(100 * r.carnot, 1) + " %"], ["Becsült villamos hatásfok", nf(100 * r.eta, 1) + " %"], ["Villamos teljesítmény (bruttó)", nf(r.el, 2) + " MW"], ["A léghűtésnek leadott hő", nf(r.waste, 1) + " MW"], ["A munkaközeg párolgási hőmérséklete", nf(vals.Tin - 10, 0) + " °C"], ["A munkaközeg lecsapódási hőmérséklete", nf(vals.Tamb + 15, 0) + " °C"]],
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
