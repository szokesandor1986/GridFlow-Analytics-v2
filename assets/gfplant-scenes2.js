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

  // Új adatlapok és kapcsolatok a részletes lignitblokk-sémához
  COAL_PARTS.feeder = { name: "Szénadagoló", group: "Tüzelőanyag", role: "A bunker alatti szalag- vagy kaparóláncos adagoló a malomba jutó lignit mennyiségét méri és szabályozza. A kazán teljesítményét az adagolt szénmennyiség és a hozzá tartozó levegő együtt szabja meg, ezért az adagoló sebessége a tüzelőhő-teljesítményt követi.", params: [["Adagolt lignit egy malomra", "kb. 20 és 80 t/h között", J]], links: ["bunker", "mill"] };
  COAL_PARTS.burner = { name: "Szénporégők", group: "Kazán", role: "Az őrölt lignit és az elsődleges levegő keverékét az égők több szinten fújják a tűztérbe, a másodlagos levegő az égő körül érkezik. Az égők szintjeivel lehet a terhelést szabályozni. A lángfigyelők minden égőn jelzik a láng meglétét; láng nélkül az égő szénellátását azonnal lezárják, mert a felgyülemlett szénpor robbanásveszélyes.", params: [["Lángtér hőmérséklete", "kb. 1000 és 1200 °C között", J]], links: ["mill", "furnace"] };
  COAL_PARTS.ash = { name: "Salak- és hamueltávolítás", group: "Kazán", role: "A tűztér alján a salak, a füstgáz útján a pernye gyűlik össze. A salakot víz vagy száraz láncos rendszer hűti és szállítja el, a pernyét az elektrofilter garatjaiból pneumatikusan viszik a hamusilóba. A lignit hamutartalma nagy, ezért az anyagmennyiség jelentős.", params: [["A lignit hamutartalma", "kb. 15 és 30 % között", J]], links: ["furnace", "esp"] };
  COAL_PARTS.eco = { name: "Gazdaságosító (economizer)", group: "Kazán", role: "A kazán hátsó járatában a már lehűlt füstgáz hőjével a tápvizet melegíti a forráspont közelébe, mielőtt az a tűztér csőfalába lép. Minél több hőt von ki a füstgázból, annál kisebb a füstgázveszteség és annál nagyobb a hatásfok; a füstgáz hőmérséklete nem eshet a harmatpont alá, mert a kénsavas kicsapódás korróziót okoz.", params: [["Füstgáz hőmérséklete a gazdaságosító után", "kb. 300 és 400 °C között", J]], links: ["sh", "aph", "hph"] };
  COAL_PARTS.aph = { name: "Légelőmelegítő (Ljungström-típus)", group: "Kazán", role: "A lassan forgó, lemezekkel töltött dob felváltva halad át a forró füstgázon és a hideg égéslevegőn, így a füstgáz hőjét átadja a levegőnek. Az előmelegített levegő szárítja és szállítja a szénport, és javítja a gyulladást. A szivárgás miatt a levegő egy része a füstgázba jut, ezért a tömítés állapota a hatásfokot is befolyásolja.", params: [["Előmelegített levegő", "kb. 250 és 350 °C között", J], ["Füstgáz kilépő hőmérséklete", "kb. 130 és 180 °C között", J]], links: ["eco", "esp", "fdfan", "idfan", "mill"] };
  COAL_PARTS.fdfan = { name: "Légfúvó (égéslevegő)", group: "Kazán", role: "A légfúvó a külső levegőt a légelőmelegítőn át a malmokba és az égőkhöz nyomja. A levegő mennyisége a tüzelőanyag mennyiségéhez igazodik, és az oxigénmérés szerint finomhangolják: kevés levegővel tökéletlen az égés, sok levegővel nő a füstgázveszteség. A ventilátor a blokk egyik nagy segédüzemi fogyasztója.", params: [["Égési levegőfelesleg", "kb. 15 és 25 % között", J]], links: ["aph", "burner", "motors"] };
  COAL_PARTS.idfan = { name: "Huzatventilátor (füstgáz)", group: "Kazán", role: "A huzatventilátor a füstgázt a füstgáztisztítón át a kéménybe szívja. A légfúvóval együtt tartja a tűztér nyomását kissé a légköri nyomás alatt, hogy a füstgáz ne jusson ki a kazánházba. A füstgáz nagy térfogata és a por miatt kopásálló lapátokat igényel.", params: [["Tűztér nyomása", "kb. −50 és −200 Pa között", J]], links: ["esp", "fgd", "fdfan", "motors"] };
  COAL_PARTS.lph = { name: "Kisnyomású tápvíz-előmelegítő", group: "Gépház", role: "A turbina alacsony nyomású megcsapolásának gőze a kondenzátumot melegíti a gáztalanítóba lépés előtt. A megcsapolt gőz hőjét így a víz veszi fel, nem a kondenzátor hűtővize viszi el, ezért a körfolyamat hatásfoka nő. A gőz a felületi hőcserélőben lecsapódik, a lecsapódott víz a kondenzátumhoz csatlakozik.", params: [["Kondenzátum hőmérséklete a gáztalanító előtt", "kb. 120 és 150 °C között", J]], links: ["condenser", "feed", "turbine"] };
  COAL_PARTS.hph = { name: "Nagynyomású tápvíz-előmelegítő", group: "Gépház", role: "A tápszivattyú után, a kazánba lépés előtt a nagynyomású megcsapolások gőze a tápvizet a kazán gazdaságosítójának belépő hőmérsékletére melegíti. A magas előmelegítés csökkenti a kazán hőigényét az elpárologtatáshoz, és növeli a hatásfokot; a nagy nyomás miatt vastag falú, kis átmérőjű csöveket használnak.", params: [["Tápvíz hőmérséklete a kazán előtt", "kb. 240 és 280 °C között", J]], links: ["feedpump", "turbine", "eco"] };
  COAL_PARTS.feedpump = { name: "Tápszivattyú", group: "Gépház", role: "A gáztalanított vizet a kazán nyomása fölé emeli. A nagy blokkokban gőzturbina vagy nagy teljesítményű villamos motor hajtja; a hajtóteljesítmény a blokk legnagyobb segédüzemi igénye. A szivattyú fordulatszámával szabályozzák a tápvíz mennyiségét a kazán terheléséhez.", params: [["Tápvíz nyomása", "kb. 200 és 300 bar között", J]], links: ["feed", "hph", "motors"] };
  COAL_PARTS.cwpump = { name: "Keringtető (hűtővíz-) szivattyú", group: "Gépház", role: "A hűtőtorony medencéjéből a hűtővizet a kondenzátorba nyomja. Nagy térfogatáramot, de kis nyomást kell szolgáltatnia; a motorja a segédüzem nagy fogyasztói közé tartozik. A hűtővíz mennyisége a kondenzátor vákuumát, ezzel a turbina teljesítményét is befolyásolja.", params: [["Hűtővíz térfogatárama", "kb. 10 és 25 m³/s között", J]], links: ["ctower", "condenser", "motors"] };
  COAL_PARTS.ctower = { name: "Hűtőtorony", group: "Gépház", role: "A kondenzátorban felmelegedett víz a hűtőtorony betétjein szétpermetezve részben elpárolog, és hőjét a levegőnek adja. A természetes huzatú torony kéményhatással szívja a levegőt, ezért ventilátor nem kell hozzá; a párolgás miatt a vizet pótolni kell.", params: [["Hűtővíz felmelegedése a kondenzátorban", "kb. 8 és 12 K között", J], ["Párolgási vízveszteség", "kb. 1 és 2 % között", J]], links: ["condenser", "cwpump"] };
  COAL_PARTS.gcb = { name: "Generátor-megszakító", group: "Villamos kivezetés", role: "A generátor és a blokktranszformátor közé kötött megszakító. Zárva a blokk a hálózatra termel; nyitva a generátor a transzformátortól elválasztva indítható és leállítható, a segédüzem pedig a hálózatról kapja a villamos energiát. A generátor feszültségén fellépő nagy zárlati áramot is meg kell szakítania.", params: [["Megszakítandó zárlati áram", "kb. 100 és 200 kA között", J]], links: ["generator", "trafo", "auxtr"] };
  COAL_PARTS.meter = { name: "Elszámolási mérő", group: "Villamos kivezetés", role: "A hálózati csatlakozásnál méri a betáplált villamos energiát (Wh). A mérő hitelesített, az értékesítés elszámolása erre épül. A bruttó termelésből a segédüzem fogyasztását a mérés elhelyezése szerint vonják le.", params: [["Mérési időköz", "általában 15 perc", J]], links: ["trafo"] };
  COAL_PARTS.auxtr = { name: "Segédüzemi transzformátor", group: "Villamos kivezetés", role: "A generátorkörből leágazva a generátor feszültségét a segédüzem (malmok, ventilátorok, szivattyúk) feszültségére csökkenti. Indításkor és leállításkor a segédüzem a hálózatról, tartalék transzformátoron át kap villamos energiát.", params: [["Segédüzemi középfeszültség", "kb. 6 kV", J]], links: ["gcb", "motors"] };
  COAL_PARTS.motors = { name: "Segédüzemi motorok", group: "Villamos kivezetés", role: "A malmok, a légfúvók és a huzatventilátorok, a tápszivattyúk és a hűtővízszivattyúk motorjai. Együtt a bruttó teljesítmény néhány százalékát fogyasztják, ezért a nettó termelés kisebb a bruttónál. A legnagyobbak (tápszivattyú, ventilátorok) középfeszültségű motorok.", params: [["Segédüzemi fogyasztás", "a bruttó teljesítmény kb. 6 és 10 %-a", J]], links: ["auxtr", "fdfan", "idfan", "mill", "feedpump", "cwpump"] };
  COAL_PARTS.balance = { name: "Energiamérleg", group: "Mérleg", role: "A tüzelőhő-teljesítmény egy része villamos teljesítmény lesz, a többi hulladékhőként távozik: a kondenzátorban a hűtővízbe, a füstgázzal a kéményen át, valamint sugárzási és egyéb veszteségként. A bruttó hatásfok a villamos teljesítmény és a tüzelőhő-teljesítmény hányadosa; a rajzon a két sáv aránya ezt mutatja.", params: [["Bruttó hatásfok lignittüzelésű blokknál", "kb. 33 és 40 % között", J]], links: ["furnace", "condenser", "stack"] };
  COAL_PARTS.bunker.links = ["feeder", "mill"]; COAL_PARTS.mill.links = ["feeder", "burner", "aph"]; COAL_PARTS.furnace.links = ["burner", "ash", "sh", "aph"];
  COAL_PARTS.sh.links = ["furnace", "turbine", "eco"]; COAL_PARTS.esp.links = ["aph", "idfan", "fgd", "ash"]; COAL_PARTS.fgd.links = ["esp", "idfan", "stack"]; COAL_PARTS.stack.links = ["fgd", "balance"];
  COAL_PARTS.turbine.links = ["sh", "generator", "condenser", "lph", "hph"]; COAL_PARTS.generator.links = ["turbine", "gcb"]; COAL_PARTS.condenser.links = ["turbine", "ctower", "cwpump", "lph"];
  COAL_PARTS.feed.links = ["lph", "feedpump", "motors"]; COAL_PARTS.trafo.links = ["gcb", "meter", "generator"];

  function coalScene(v) {
    var sp = secsOf(v.fuel, 200, 1000, 3.4, 1.4), s = "", i, x;
    var r = SC.physics.coal(v.fuel, v.eta, v.hu);
    var FR = function (x0, y0, w, h) { return LN([[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h], [x0, y0]], "pl-thin"); };
    var spt = '<path class="pl-pipe pl-k-steam" style="stroke-width:3" d="';
    s += FR(10, 20, 980, 255) + T(20, 38, "Kazán és füstgázút", "b", "start") + FR(10, 288, 710, 262) + T(20, 306, "Gépház: gőz–víz kör", "b", "start") + FR(735, 288, 255, 262) + T(745, 306, "Villamos kivezetés és segédüzem", "b", "start") + FR(10, 560, 980, 52);
    // ---- tüzelőanyag
    s += PART("bunker", [24, 56, 84, 80], POLY([[28, 62], [104, 62], [92, 104], [40, 104]], "pl-eq2") + R(40, 104, 52, 12, "pl-eq", 2) + T(66, 132, "lignitbunker", "b xs"));
    s += PART("feeder", [112, 84, 36, 36], R(114, 92, 32, 16, "pl-eq", 3) + T(130, 130, "adagoló", "mu xs"));
    s += PART("mill", [150, 56, 86, 96], R(152, 58, 82, 76, "pl-eq", 6) + P.circle(193, 96, 21, "pl-eq2") + SYM.rotor(193, 96, 15, sp * 1.3) + T(193, 146, "malom", "b xs"));
    s += PIPE([[92, 98], [114, 98]], "fuel", { secs: sp }) + PIPE([[146, 98], [152, 98]], "fuel", { secs: sp }) + PIPE([[234, 98], [270, 98]], "fuel", { secs: sp }) + PIPE([[270, 78], [270, 158]], "fuel", { secs: sp }) + PIPE([[270, 78], [294, 78]], "fuel", { secs: sp }) + PIPE([[270, 118], [294, 118]], "fuel", { secs: sp }) + PIPE([[270, 158], [294, 158]], "fuel", { secs: sp });
    // ---- tűztér, járatok
    s += PART("furnace", [304, 50, 106, 190], R(304, 50, 106, 190, "pl-eq", 6) + [322, 340, 358, 376, 394].map(function (q) { return LN([[q, 60], [q, 200]], "pl-thin pl-faint"); }).join("") + SYM.flame(357, 170, 1.7) + SYM.flame(335, 120, 1.1) + SYM.flame(380, 120, 1.1) + T(357, 78, "tűztér", "b xs"));
    s += PART("burner", [286, 64, 20, 112], R(288, 70, 14, 16, "pl-eq2", 2) + R(288, 110, 14, 16, "pl-eq2", 2) + R(288, 150, 14, 16, "pl-eq2", 2));
    s += T(262, 190, "égők (3 szint)", "mu xs");
    s += PART("ash", [312, 238, 90, 24], POLY([[312, 240], [402, 240], [384, 258], [330, 258]], "pl-eq2")) + T(357, 270, "salak, hamu", "mu xs");
    s += PART("sh", [410, 50, 90, 50], R(410, 50, 90, 50, "pl-eq", 4) + [420, 430, 440].map(function (q) { return LN([[q, 58], [q, 92]], "pl-thin"); }).join("") + [460, 470, 480, 490].map(function (q) { return LN([[q, 58], [q, 92]], "pl-thin"); }).join("") + T(430, 112, "túlhevítő", "mu xs") + T(478, 112, "újrahevítő", "mu xs"));
    s += PART("eco", [500, 50, 50, 190], R(500, 50, 50, 190, "pl-eq", 4) + [188, 198, 208, 218, 228].map(function (q) { return LN([[506, q], [544, q]], "pl-thin"); }).join("") + T(525, 172, "gazdaságosító", "mu xs"));
    s += PIPE([[410, 75], [525, 75], [525, 200], [578, 200]], "flue", { secs: sp });
    // ---- levegő: légfúvó, légelőmelegítő
    s += PART("aph", [574, 174, 52, 52], P.circle(600, 200, 24, "pl-eq") + LN([[584, 184], [616, 216]], "pl-thin") + LN([[616, 184], [584, 216]], "pl-thin") + T(600, 166, "légelőmelegítő", "mu xs"));
    s += PIPE([[600, 178], [600, 44], [192, 44], [192, 56]], "air", { secs: sp + 0.6 }) + PIPE([[357, 44], [357, 50]], "air", { secs: sp + 0.6 });
    s += PIPE([[660, 250], [612, 250], [600, 250], [600, 224]], "air", { secs: sp + 0.6 }) + PART("fdfan", [586, 238, 28, 28], P.circle(600, 252, 12, "pl-sym") + SYM.rotor(600, 252, 9, sp * 0.7)) + T(668, 268, "hideg levegő", "mu xs", "start");
    // ---- füstgáztisztítás és kémény
    s += PIPE([[626, 200], [650, 200]], "flue", { secs: sp }) + PIPE([[720, 200], [746, 200]], "flue", { secs: sp }) + PIPE([[774, 200], [800, 200]], "flue", { secs: sp });
    s += PART("esp", [650, 150, 70, 100], R(650, 150, 70, 100, "pl-eq", 4) + [664, 676, 688, 700, 712].map(function (q) { return LN([[q, 160], [q, 226]], "pl-thin"); }).join("") + T(685, 242, "elektrofilter", "b xs"));
    s += PART("idfan", [744, 184, 32, 32], P.circle(760, 200, 13, "pl-sym") + SYM.rotor(760, 200, 10, sp * 0.7)) + T(760, 226, "huzat", "mu xs");
    s += PART("fgd", [800, 110, 90, 130], R(800, 110, 90, 130, "pl-eq", 6) + [140, 160, 180].map(function (q) { return LN([[810, q], [880, q]], "pl-thin pl-dash"); }).join("") + T(845, 128, "kéntelenítő", "b xs") + T(845, 232, "gipsz ↓", "mu xs"));
    s += PIPE([[845, 110], [845, 90], [935, 90], [936, 52]], "flue", { secs: sp });
    s += PART("stack", [916, 36, 40, 206], POLY([[918, 240], [954, 240], [948, 40], [924, 40]], "pl-eq2")) + T(936, 258, "kémény", "b xs");
    // ---- gőzvezetékek (a kazánból a gépházba)
    s += PIPE([[430, 100], [430, 345]], "steam", { secs: sp }) + PIPE([[448, 342], [448, 100]], "steam", { secs: sp }) + PIPE([[480, 100], [480, 344]], "steam", { secs: sp });
    s += T(424, 150, "főgőz", "mu xs", "end") + T(486, 150, "forró", "mu xs", "start") + T(486, 162, "újrahev.", "mu xs", "start") + T(440, 186, "hideg", "mu xs", "end") + T(440, 198, "újrahev.", "mu xs", "end");
    s += PIPE([[525, 272], [525, 240]], "water", { secs: sp }) + T(531, 272, "tápvíz a gépházból", "mu xs", "start");
    // ---- turbina, generátor
    s += G("mech", LN([[392, 372], [666, 372]], "pl-thick"));
    s += PART("turbine", [388, 326, 266, 92], POLY([[392, 350], [450, 342], [450, 402], [392, 394]], "pl-eq2") + POLY([[462, 346], [540, 336], [540, 408], [462, 398]], "pl-eq2") + POLY([[552, 346], [650, 330], [650, 414], [552, 398]], "pl-eq2") + SYM.rotor(421, 372, 12, sp * 1.1) + SYM.rotor(501, 372, 14, sp * 1.1) + SYM.rotor(601, 372, 17, sp * 1.1) + T(421, 322, "NYH", "mu xs") + T(501, 322, "KYH", "mu xs") + T(601, 322, "AYH", "mu xs"));
    s += PART("generator", [662, 336, 62, 80], SYM.gen(692, 372, 26) + T(692, 418, "generátor", "b xs"), "mech");
    // ---- kondenzátor, hűtővíz
    s += PIPE([[606, 410], [606, 430]], "steam", { secs: sp });
    s += B("condenser", 566, 430, 120, 50, "Kondenzátor", "gőz → víz");
    s += PIPE([[626, 480], [626, 500]], "cool", { secs: sp }) + PART("ctower", [580, 498, 100, 50], POLY([[586, 545], [600, 500], [664, 500], [678, 545]], "pl-eq2") + T(632, 530, "hűtőtorony", "b xs"));
    s += PIPE([[676, 540], [700, 540], [700, 455], [686, 455]], "cool", { secs: sp }) + PART("cwpump", [688, 484, 24, 32], SYM.pump(700, 500, 10));
    // ---- kondenzátum, előmelegítők, tápvíz
    s += PIPE([[566, 464], [524, 464], [513, 464], [490, 464]], "water", { secs: sp }) + SYM.pump(518, 464, 10);
    s += PART("lph", [430, 450, 60, 30], R(430, 450, 60, 28, "pl-eq", 4) + LN([[438, 458], [482, 458]], "pl-thin") + LN([[438, 470], [482, 470]], "pl-thin") + T(460, 494, "kisnyomású", "mu xs"));
    s += PIPE([[430, 464], [400, 464]], "water", { secs: sp }) + PART("feed", [300, 440, 100, 48], R(310, 450, 80, 28, "pl-eq", 8) + T(350, 468, "gáztalanító", "b xs") + T(350, 500, "tápvíztartály", "mu xs"));
    s += PIPE([[310, 464], [284, 464]], "water", { secs: sp }) + PART("feedpump", [252, 448, 34, 34], SYM.pump(270, 464, 12)) + T(270, 490, "tápszivattyú", "mu xs");
    s += PIPE([[258, 464], [232, 464]], "water", { secs: sp }) + PART("hph", [170, 450, 62, 30], R(172, 450, 58, 28, "pl-eq", 4) + LN([[180, 458], [222, 458]], "pl-thin") + LN([[180, 470], [222, 470]], "pl-thin") + T(201, 494, "nagynyomású", "mu xs"));
    s += PIPE([[172, 464], [40, 464], [40, 322]], "water", { secs: sp }) + T(46, 322, "tápvíz a kazánba", "mu xs", "start");
    s += PIPE([[420, 402], [420, 420], [200, 420], [200, 450]], "steam", { secs: sp, w: 3 }) + PIPE([[500, 408], [500, 432], [350, 432], [350, 450]], "steam", { secs: sp, w: 3 }) + PIPE([[560, 404], [560, 440], [460, 440], [460, 450]], "steam", { secs: sp, w: 3 });
    s += T(206, 414, "megcsapolt gőz", "mu xs", "start");
    // ---- villamos kivezetés
    s += WIRE([[718, 372], [753, 372]], "", "el") + PART("gcb", [746, 358, 28, 28], SYM.breaker(760, 372, true), "el") + T(760, 398, "megszakító", "mu xs") + WIRE([[767, 372], [790, 372]], "", "el");
    s += B("trafo", 790, 330, 84, 80, "Blokktr.", "feszültségemelés", SYM.trafo(832, 356, 10), "el");
    s += WIRE([[874, 372], [895, 372]], "", "el") + PART("meter", [893, 358, 28, 28], P.circle(907, 372, 9, "pl-eq2") + T(907, 375, "Wh", "b xs"), "el") + T(907, 398, "mérő", "mu xs") + WIRE([[921, 372], [975, 372]], "", "el") + arrow(983, 372) + T(950, 360, "hálózat", "mu xs");
    s += WIRE([[778, 372], [778, 440]], "", "el") + B("auxtr", 750, 440, 100, 76, "Segédüzemi tr.", "saját fogyasztás", SYM.trafo(800, 460, 9), "el") + WIRE([[850, 478], [870, 478]], "", "el") + B("motors", 870, 440, 110, 76, "Motorok", "malom, ventilátor, szivattyú", SYM.motor(925, 462, 12), "el");
    // ---- energiamérleg
    var W = 480, wF = W * Math.min(1, v.fuel / 1000), wE = wF * Math.min(1, r.el / v.fuel);
    s += T(20, 582, "Energiamérleg (számított)", "b", "start");
    s += '<rect class="pl-eq" x="260" y="568" width="' + wE.toFixed(1) + '" height="24" style="fill:color-mix(in srgb,var(--pl-el) 55%,var(--surface))"/><rect class="pl-eq" x="' + (260 + wE).toFixed(1) + '" y="568" width="' + (wF - wE).toFixed(1) + '" height="24" style="fill:color-mix(in srgb,var(--c2) 55%,var(--surface))"/>';
    s += LN([[260, 598], [260 + W, 598]], "pl-thin") + T(260, 608, "0", "mu xs") + T(260 + W, 608, "1000 MW tüzelőhő", "mu xs", "end");
    s += PART("balance", [10, 560, 980, 52], T(760, 576, "villamos: " + nf(r.el, 0) + " MW (borostyán)", "v", "start") + T(760, 592, "hulladékhő: " + nf(r.waste, 0) + " MW (narancs), η = " + nf(v.eta, 0) + " %", "mu xs", "start") + T(760, 606, "a segédüzem fogyasztása nincs levonva", "mu xs", "start"));
    return s;
  }

  SC.coal = {
    id: "coal", title: "Lignittüzelésű gőzerőmű – részletes séma (porszéntüzelésű blokk elve)",
    lead: "A lignit útja a bunkertől és a malomtól a tűztéren, a járatokon, a légelőmelegítőn és a füstgáztisztításon át a kéményig, a gőz–víz kör (turbina, kondenzátor, előmelegítők, tápvíz), a hűtőtorony, a villamos kivezetés és a segédüzem, valamint a számított energiamérleg. Kattints egy elemre az adatlapjáért; a csúszkákkal a tüzelőhő-teljesítményt, a hatásfokot és a lignit fűtőértékét állíthatod.",
    viewBox: "0 0 1000 620",
    alt: "Lignittüzelésű gőzerőmű blokkvázlata kattintható elemekkel: lignitbunker, szénmalom, kazán, túlhevítő, elektrofilter, kéntelenítő, kémény, gőzturbina, generátor, kondenzátor, tápvíztartály, blokktranszformátor, hűtőtorony",
    layers: [{ id: "fuel", label: "Lignit", color: "var(--ink)" }, { id: "air", label: "Levegő", color: "var(--muted)" }, { id: "flue", label: "Füstgáz", color: "var(--c8)" }, { id: "steam", label: "Gőz", color: "var(--c2)" }, { id: "water", label: "Víz (kondenzátum, tápvíz)", color: "var(--c1)" }, { id: "cool", label: "Hűtővíz", color: "var(--pl-cy)" }, { id: "mech", label: "Turbina–generátor tengely", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--pl-el)" }],
    parts: COAL_PARTS,
    tour: ["bunker","feeder","mill","burner","furnace","ash","sh","eco","fdfan","aph","idfan","esp","fgd","stack","turbine","generator","condenser","cwpump","ctower","lph","feed","feedpump","hph","gcb","trafo","meter","auxtr","motors","balance"],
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

  // Új adatlapok és kapcsolatok a részletes gázturbinás sémához
  GT_PARTS.igv = { name: "Bemeneti terelőlapátok (IGV)", group: "Gázturbina", role: "A kompresszor bemeneténél álló, állítható lapátsor a belépő levegő mennyiségét és beáramlási szögét szabályozza. Részterhelésen szűkítik, így a kipufogógáz hőmérséklete magas marad, ami a kombinált ciklusban számít. Indításkor és leállításkor a kompresszort a pompázs (instabil áramlás) határától is távol tartja.", params: [["Terelőlapát állítási szöge", "kb. 0 és 35 fok között", J]], links: ["filter", "compressor"] };
  GT_PARTS.bleed = { name: "Leeresztő szelep", group: "Gázturbina", role: "A kompresszor középső fokozatiból nyitható szelep, amely indításkor és leállításkor a levegő egy részét a kipufogóba engedi, hogy a kompresszor a pompázshatártól távol maradjon. Gyors teherleadásnál is nyit. Normál üzemben zárva van.", params: [["Nyitás ideje", "indításkor és leállításkor", "jelölés"]], links: ["compressor", "exhaust"] };
  GT_PARTS.cooling = { name: "Lapáthűtő levegő", group: "Gázturbina", role: "A turbina belépő hőmérséklete magasabb, mint amit a lapátok anyaga elvisel, ezért a kompresszorból elvett levegő a lapátok belsejében és felületén áramlik, és hűti őket. Ez a levegő nem vesz részt az égésben, tehát a hatásfok rovására megy; a hűtés és a hőálló bevonatok teszik lehetővé a nagy belépő hőmérsékletet.", params: [["A hűtésre fordított levegő", "a kompresszorlevegő kb. 15 és 25 %-a", J]], links: ["compressor", "turbine", "combustor"] };
  GT_PARTS.bearing = { name: "Csapágyak", group: "Gázturbina", role: "A gázturbina tengelyét siklócsapágyak tartják olajfilmen; a tolócsapágy a tengelyirányú erőt veszi fel. A kenőolaj a csapágyat hűti is. A csapágyhőmérséklet és a rezgés a legfontosabb védelmi jelek közé tartozik: túllépésükkor a gép leáll. A rajzon az első csapágy látszik, a hátsó a turbina mögött áll.", params: [["Csapágyhőmérséklet-határ", "kb. 90 és 110 °C között", J]], links: ["lube", "generator", "turbine"] };
  GT_PARTS.lube = { name: "Kenőolaj-rendszer", group: "Segédrendszerek", role: "Az olajtartály, a szivattyúk (főszivattyú, tartalék és vészszivattyú), a hűtő és a szűrők a csapágyakat látják el olajjal. Leállás után a tengely még forog, ezért az olajellátás kimaradása a csapágyak gyors károsodását okozná; ezt a vészszivattyú akkumulátoros ellátása védi.", params: [["Olajnyomás a csapágyaknál", "kb. 1 és 3 bar között", J]], links: ["bearing"] };
  GT_PARTS.ts = { name: "T–s diagram (Joule-ciklus)", group: "Termodinamika", role: "Az ábra az ideális gázturbinás körfolyamatot mutatja. Az 1–2 szakaszban a kompresszor sűríti a levegőt, a 2–3 szakaszban az égőtérben nő a hőmérséklet állandó nyomáson, a 3–4 szakaszban a turbina tágít, a 4–1 szakaszban a kipufogógáz hőt ad le a környezetnek. A 4 pont hőmérséklete magas: ez a kipufogógáz hője, amely egyszerű ciklusban elvész. Az ábra szemléltető, a valós gépben a veszteségek miatt a ciklus kisebb.", params: [["Az ábra feltevései", "ideális ciklus, nyomásviszony 15, belépő hőmérséklet 1500 K", "jelölés"]], links: ["compressor", "combustor", "turbine", "exhaust"] };
  GT_PARTS.dbb = { name: "Gyorszáró és légtelenítő szelepek", group: "Tüzelőanyag", role: "Két sorba kötött gyorszáró szelep közé légtelenítő szelep kerül (kettős elzáró és légtelenítő elrendezés), így a gép leállításakor a gázút biztonságosan elzárható, a két szelep közti rész pedig kiengedhető. Vészleállításnál a szelepek rugóerővel másodpercnél rövidebb idő alatt zárnak.", params: [["Zárási idő", "kb. 0,5 és 1 s között", J]], links: ["gas", "gcv"] };
  GT_PARTS.gcv = { name: "Gázszabályzó szelep", group: "Tüzelőanyag", role: "A gázturbinába jutó földgáz mennyiségét szabályozza: a szelep állása szabja meg a tüzelőanyag-teljesítményt, így a gép teljesítményét is. A vezérlő a fordulatszám, a teljesítmény és a kipufogógáz-hőmérséklet jele alapján állítja a szelepet.", params: [["Állítási idő a teljes tartományon", "kb. 1 és 3 s között", J]], links: ["dbb", "combustor"] };
  GT_PARTS.gcb = { name: "Generátor-megszakító", group: "Villamos oldal", role: "A generátort választja le a hálózatról és a transzformátorról. Zárt állapotában a gép a hálózatra termel; indításkor a szinkronizálás után zár, hiba esetén a védelem leoldja. Nyitott állásban a hálózatról a segédüzem és az indító frekvenciaváltója kaphat villamos energiát a gép felpörgetéséhez.", params: [["Névleges feszültség", "kb. 10 és 15 kV között", J]], links: ["generator", "trafo", "starter"] };
  GT_PARTS.meter = { name: "Elszámolási mérő", group: "Villamos oldal", role: "A hálózati csatlakozásnál méri a betáplált villamos energiát (Wh). Az indításhoz és a segédüzemhez felvett energiát külön kell elszámolni, ezért a mérő mindkét irányt rögzíti.", params: [["Mérési időköz", "általában 15 perc", J]], links: ["trafo"] };
  GT_PARTS.balance = { name: "Energiamérleg", group: "Mérleg", role: "A tüzelőanyag-teljesítménynek a hatásfoknak megfelelő része villamos teljesítmény lesz, a többi hulladékhő, nagyrészt a kipufogógázban. Egyszerű ciklusban ez a hő elvész, ezért a hatásfok kicsi; a kombinált ciklus a kipufogógáz hőjével gőzt termel és ezt hasznosítja.", params: [["Villamos hatásfok egyszerű ciklusban", "kb. 30 és 40 % között", J]], links: ["turbine", "exhaust", "combustor"] };
  GT_PARTS.filter.links = ["igv", "compressor"]; GT_PARTS.compressor.links = ["filter", "igv", "bleed", "cooling", "combustor"]; GT_PARTS.combustor.links = ["compressor", "gcv", "cooling", "turbine"];
  GT_PARTS.gas.links = ["dbb", "gcv", "combustor"]; GT_PARTS.turbine.links = ["combustor", "cooling", "exhaust", "generator", "bearing", "ts"]; GT_PARTS.generator.links = ["turbine", "starter", "gcb", "bearing"];
  GT_PARTS.starter.links = ["generator", "gcb"]; GT_PARTS.exhaust.links = ["turbine", "bleed", "balance"]; GT_PARTS.trafo.links = ["gcb", "meter"];

  function gtScene(v) {
    var sp = secsOf(v.fuel, 50, 450, 3.2, 1.2), s = "", i, q;
    var r = SC.physics.gt(v.fuel, v.eta);
    var FR = function (x0, y0, w, h) { return LN([[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h], [x0, y0]], "pl-thin"); };
    s += FR(10, 20, 980, 270) + T(20, 38, "Gázturbina (elvi hosszmetszet)", "b", "start") + FR(10, 300, 430, 190) + T(20, 318, "Villamos kivezetés és indítás", "b", "start") + FR(450, 300, 540, 190) + T(460, 318, "Gázfogadó állomás és szabályozás", "b", "start") + FR(10, 500, 980, 52);
    // ---- közös tengely
    s += G("mech", LN([[78, 170], [690, 170]], "pl-thick"));
    // ---- levegő: szűrőház, terelőlapátok, kompresszor
    s += PIPE([[20, 50], [230, 50]], "air", { secs: sp });
    s += PART("filter", [230, 24, 120, 52], R(230, 24, 120, 50, "pl-eq", 4) + [246, 262, 278, 294, 310, 326].map(function (x) { return LN([[x, 30], [x, 48]], "pl-thin"); }).join("") + T(290, 64, "szűrő, zajcsillapító", "mu xs"));
    s += PIPE([[290, 74], [290, 92], [130, 92], [130, 124]], "air", { secs: sp });
    s += PART("compressor", [110, 116, 270, 112], POLY([[110, 120], [380, 145], [380, 195], [110, 220]], "pl-eq2") + [150, 180, 210, 240, 270, 300, 330, 360].map(function (x) { var t = 120 + (x - 110) * 25 / 270; return LN([[x, t + 3], [x, 340 - t - 3]], "pl-thin"); }).join("") + SYM.rotor(250, 170, 20, sp * 1.2) + T(245, 242, "kompresszor", "b xs"));
    s += PART("igv", [118, 122, 34, 100], [138, 150, 170, 190].map(function (y) { return LN([[132, y], [146, y - 8]], "pl-line"); }).join("") + T(135, 236, "IGV", "mu xs"));
    s += PART("bleed", [330, 104, 40, 38], SYM.valve(350, 124, 8) + T(350, 100, "leeresztő", "mu xs"));
    s += PIPE([[350, 132], [350, 142]], "air", { still: true });
    // ---- égőtér
    s += PIPE([[380, 170], [400, 170]], "air", { secs: sp });
    s += PART("combustor", [400, 125, 120, 90], R(400, 125, 120, 90, "pl-eq", 12) + R(410, 135, 100, 28, "pl-eq2", 8) + R(410, 177, 100, 28, "pl-eq2", 8) + SYM.flame(490, 149, 0.9) + SYM.flame(490, 191, 0.9) + T(460, 232, "égőtér", "b xs"));
    s += PIPE([[520, 170], [540, 170]], "flue", { secs: sp });
    s += PIPE([[380, 150], [395, 150], [395, 100], [610, 100], [610, 135]], "air", { secs: sp });
    s += PART("cooling", [395, 90, 220, 20], T(500, 92, "lapáthűtő levegő", "mu xs"));
    // ---- turbina
    s += PART("turbine", [540, 116, 150, 110], POLY([[540, 145], [690, 120], [690, 220], [540, 195]], "pl-eq2") + [575, 605, 635, 665].map(function (x) { var t = 145 - (x - 540) * 25 / 150; return LN([[x, t + 3], [x, 340 - t - 3]], "pl-thin"); }).join("") + SYM.rotor(580, 170, 14, sp * 1.2) + SYM.rotor(630, 170, 18, sp * 1.2) + T(615, 242, "turbina", "b xs"));
    // ---- kipufogó, kémény
    s += PART("exhaust", [690, 100, 125, 170], POLY([[690, 125], [750, 100], [750, 240], [690, 215]], "pl-eq2") + POLY([[772, 250], [808, 250], [803, 34], [777, 34]], "pl-eq2") + T(790, 266, "kémény", "b xs"));
    s += PIPE([[750, 170], [790, 170], [790, 56]], "flue", { secs: sp });
    // ---- generátor, csapágy, kenőolaj
    s += PART("generator", [16, 126, 70, 100], SYM.gen(50, 170, 28) + T(50, 222, "generátor", "b xs"), "mech");
    s += PART("bearing", [88, 174, 28, 22], R(92, 176, 20, 12, "pl-eq2", 2) + T(104, 206, "csapágy", "mu xs"));
    s += PART("lube", [290, 238, 180, 40], R(290, 240, 180, 34, "pl-eq", 4) + T(380, 262, "kenőolaj-rendszer", "b xs"));
    s += PIPE([[290, 257], [102, 257], [102, 190]], "oil", { secs: sp + 1 });
    // ---- T–s diagram (ideális Joule-ciklus, r = 15, T1 = 288 K, T3 = 1500 K)
    var k = 0.286, rr = 15, T1 = 288, T3 = 1500, T2 = T1 * Math.pow(rr, k), T4 = T3 / Math.pow(rr, k);
    var tx = function (lnT, lp) { return 852 + (lnT - lp - 5.55) / 1.2 * 122; }, ty = function (T) { return 214 - (T - 250) / 1300 * 140; };
    var iso = function (Ta, Tb, lp) { var o = [], n = 14; for (i = 0; i <= n; i++) { var Tt = Ta + (Tb - Ta) * i / n; o.push([tx(Math.log(Tt), lp), ty(Tt)]); } return o; };
    var lr = k * Math.log(rr);
    var ts = FR(826, 36, 160, 204) + T(834, 52, "T–s (Joule-ciklus)", "b xs", "start") + LN([[848, 66], [848, 216], [978, 216]], "pl-thin") + T(844, 70, "T", "mu xs", "end") + T(978, 230, "entrópia", "mu xs", "end");
    ts += LN(iso(T2, T3, lr).concat(iso(T3, T4, 0).slice(0, 0)).concat([[tx(Math.log(T3), lr), ty(T3)], [tx(Math.log(T3), lr), ty(T4)]]).concat(iso(T4, T1, 0)).concat([[tx(Math.log(T1), 0), ty(T1)], [tx(Math.log(T1), 0), ty(T2)]]), "pl-thick");
    ts += T(tx(Math.log(T1), 0) - 5, ty(T1) + 4, "1", "b xs", "end") + T(tx(Math.log(T1), 0) - 5, ty(T2) - 3, "2", "b xs", "end") + T(tx(Math.log(T3), lr) + 5, ty(T3) + 4, "3", "b xs", "start") + T(tx(Math.log(T3), lr) + 5, ty(T4) + 8, "4", "b xs", "start");
    s += PART("ts", [826, 36, 160, 204], ts);
    // ---- gázfogadó állomás és szabályozás (a gáz jobbról balra halad)
    s += PIPE([[985, 410], [840, 410]], "gas", { secs: sp }) + PIPE([[840, 410], [460, 410], [460, 218]], "gas", { secs: sp });
    s += PART("gas", [840, 380, 120, 60], R(850, 388, 100, 44, "pl-eq", 4) + LN([[864, 396], [864, 424]], "pl-thin") + LN([[872, 396], [872, 424]], "pl-thin") + SYM.valve(910, 410, 9) + P.circle(934, 410, 8, "pl-eq2") + T(900, 454, "gázfogadó állomás", "mu xs"));
    s += PART("dbb", [680, 346, 90, 100], SYM.valve(700, 410, 8) + SYM.valve(742, 410, 8) + LN([[721, 410], [721, 364]], "pl-thin") + T(721, 356, "légtelenítés", "mu xs") + T(721, 440, "gyorszárók", "mu xs"));
    s += PART("gcv", [560, 380, 60, 70], SYM.valve(590, 410, 10) + R(584, 388, 12, 10, "pl-eq2", 2) + LN([[590, 398], [590, 402]], "pl-thin") + T(590, 440, "szabályzó szelep", "mu xs"));
    s += T(960, 372, "földgáz a vezetékből", "mu xs", "end");
    // ---- villamos kivezetés és indítás
    s += WIRE([[50, 198], [50, 396], [88, 396]], "", "el") + PART("gcb", [88, 382, 28, 28], SYM.breaker(102, 396, true), "el") + T(102, 420, "megszakító", "mu xs") + WIRE([[109, 396], [140, 396]], "", "el");
    s += B("trafo", 140, 350, 92, 86, "Blokktr.", "feszültségemelés", SYM.trafo(186, 378, 11), "el");
    s += WIRE([[232, 396], [262, 396]], "", "el") + PART("meter", [262, 382, 28, 28], P.circle(276, 396, 9, "pl-eq2") + T(276, 399, "Wh", "b xs"), "el") + T(276, 420, "mérő", "mu xs") + WIRE([[290, 396], [420, 396]], "", "el") + arrow(428, 396) + T(380, 384, "hálózat", "mu xs");
    s += WIRE([[186, 436], [186, 442]], "", "el") + B("starter", 140, 442, 92, 40, "Indító (SFC)", null, "", "el") + WIRE([[140, 462], [50, 462], [50, 396]], "pl-dash", "el");
    // ---- energiamérleg
    var W = 480, wF = W * Math.min(1, v.fuel / 450), wE = wF * Math.min(1, r.el / v.fuel);
    s += T(20, 530, "Energiamérleg (számított)", "b", "start");
    s += '<rect class="pl-eq" x="260" y="514" width="' + wE.toFixed(1) + '" height="22" style="fill:color-mix(in srgb,var(--pl-el) 55%,var(--surface))"/><rect class="pl-eq" x="' + (260 + wE).toFixed(1) + '" y="514" width="' + (wF - wE).toFixed(1) + '" height="22" style="fill:color-mix(in srgb,var(--c2) 55%,var(--surface))"/>';
    s += LN([[260, 540], [260 + W, 540]], "pl-thin") + T(260, 550, "0", "mu xs") + T(260 + W, 550, "450 MW tüzelőanyag", "mu xs", "end");
    s += PART("balance", [10, 500, 980, 52], T(760, 522, "villamos: " + nf(r.el, 0) + " MW (borostyán)", "v", "start") + T(760, 538, "hulladékhő: " + nf(r.waste, 0) + " MW (narancs), η = " + nf(v.eta, 0) + " %", "mu xs", "start"));
    return s;
  }

  SC.gt = {
    id: "gt", title: "Gázturbinás erőmű – részletes séma (egyszerű, nyitott ciklus)",
    lead: "A levegő útja a szűrőtől a kéményig (terelőlapátok, kompresszor, égőtér, lapáthűtés, turbina), a földgáz útja a gázfogadó állomástól az égőtérig, a csapágyak és a kenőolaj, a T–s diagram, a generátor és a villamos kivezetés, valamint az energiamérleg. A kipufogógáz hője ebben a kialakításban elvész, ezért gyors, de kisebb hatásfokú az erőmű. Kattints egy elemre az adatlapjáért.",
    viewBox: "0 0 1000 560",
    alt: "Egyszerű gázturbinás erőmű rajza kattintható elemekkel: levegőszűrő, kompresszor, égőtér, gázállomás, gázturbina, generátor, indítóberendezés, kipufogó és blokktranszformátor",
    layers: [{ id: "air", label: "Levegő", color: "var(--muted)" }, { id: "gas", label: "Földgáz", color: "var(--c4)" }, { id: "flue", label: "Égéstermék, füstgáz", color: "var(--c8)" }, { id: "oil", label: "Kenőolaj", color: "#8a5a2b" }, { id: "mech", label: "Közös tengely", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--pl-el)" }],
    parts: GT_PARTS,
    tour: ["filter","igv","compressor","bleed","cooling","combustor","gas","dbb","gcv","turbine","ts","exhaust","bearing","lube","generator","starter","gcb","trafo","meter","balance"],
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
    s += PART("balance", [660, 380, 330, 170], T(690, 488, "bruttó villamos teljesítmény: " + nf(r.el, 2) + " MW (borostyán)", "v", "start") + T(690, 506, "léghűtésnek leadott hő: " + nf(r.waste, 1) + " MW (narancs)", "mu", "start") + T(690, 524, "hatásfok: " + nf(100 * r.eta, 1) + " %", "mu", "start") + T(690, 540, "a kútszivattyú és a ventilátorok fogyasztása nincs levonva", "mu xs", "start"));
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
