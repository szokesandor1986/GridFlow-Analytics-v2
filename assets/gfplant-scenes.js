/* GridFlow – részletes, kattintható erőművi sémák: jelenetek, adatlapok és számítások.
   Három erőműtípus: kombinált ciklusú fűtőerőmű (technológiai séma és villamos egyvonalas séma), vízerőmű, atomerőmű.
   Az ábrák elvi sémák, nem egy konkrét erőmű rajzai. Az adatlapok „jellemző” értékei nagyságrendek (nem egy konkrét gép adatai),
   és így vannak jelölve. A csúszkás számítások fizikai összefüggéseket használnak, „számított, szemléltető” jelöléssel.
   A jelenetek tiszta függvények, a számítások és az adatlapok a Node-tesztben ellenőrizhetők (tests/test_gfplant.js). */
(function (root) {
  "use strict";
  var P = root.GFPlant || (typeof require !== "undefined" ? require("./gfplant.js") : null);
  var T = P.t, PIPE = P.pipe, PART = P.part, SYM = P.sym, R = P.rect, POLY = P.poly, LN = P.line, WIRE = P.wire, G = P.g, nf = P.nf;
  var SC = {};
  var BASIS = "jellemző";

  // függőleges csővezetékbe illő szelep (90°-kal elforgatva)
  function vvalve(x, y, s) { return '<g transform="rotate(90 ' + x + " " + y + ')">' + SYM.valve(x, y, s) + "</g>"; }
  function plume(x, y) { return '<g class="ex-bob" style="opacity:.5"><circle class="pl-water" cx="' + x + '" cy="' + y + '" r="14"/><circle class="pl-water" cx="' + (x + 18) + '" cy="' + (y - 8) + '" r="11"/><circle class="pl-water" cx="' + (x - 18) + '" cy="' + (y - 6) + '" r="10"/></g>'; }

  // ============================================================ 1. KOMBINÁLT CICLUSÚ FŰTŐERŐMŰ
  // Számítás: a tüzelőanyag-teljesítményből (F) a villamos és a hőteljesítmény. Elvi, két jellemző paraméterrel:
  //   η₀ = 0,58 a tisztán kondenzációs (hőkiadás nélküli) villamos hatásfok; z = 0,2 a hőkivétel „villamos teljesítmény-vesztesége”
  //   (1 egység kivett hő 0,2 egység villamos teljesítményt vesz el). h = a hőkiadás a tüzelőanyag-teljesítmény százalékában.
  SC.physics = {};
  SC.physics.chp = function (fuelMW, heatPct) {
    var F = +fuelMW, h = Math.max(0, Math.min(36, +heatPct)) / 100, eta0 = 0.58, z = 0.2;
    var el = F * (eta0 - z * h), heat = F * h, loss = F - el - heat;
    return { el: el, heat: heat, loss: loss, etaEl: el / F, util: (el + heat) / F, ratio: heat > 0 ? heat / el : 0 };
  };
  // Vízerőmű: hidraulikus teljesítmény P = ρ·g·Q·H, villamos P_el = η·P.
  SC.physics.hydro = function (H, Q, eta) {
    var ph = 1000 * 9.81 * Q * H / 1e6; return { hyd: ph, el: ph * eta, whPerH: ph * eta };
  };
  // Atom: a kondenzátorban elvezetett hő és a hűtővíz felmelegedése: ΔT = P_hő / (ρ·c·Q), ρ = 1000 kg/m³, c = 4186 J/(kg·K).
  SC.physics.cooling = function (PwasteMW, Q) { return Q > 0 ? PwasteMW * 1e6 / (1000 * 4186 * Q) : NaN; };

  var CCGT_PARTS = {
    // ---- technológiai nézet
    gasstation: { name: "Gázfogadó és -előkészítő állomás", group: "Gázturbina-sziget", role: "A szállítóvezetékből érkező földgázt megszűrik, mérik, nyomását a gázturbina igényére szabályozzák, és szükség szerint előmelegítik. A modern gázturbinák magas tüzelőgáz-nyomást kérnek, ezért kisebb vezetéki nyomásnál nyomásfokozó kompresszor is kellhet.", params: [["Tüzelőgáz-nyomás a turbinánál", "kb. 20–30 bar", BASIS], ["Szűrés", "szilárd szennyeződés és kondenzátum leválasztása"]], links: ["fuelvalve", "combustor"] },
    airfilter: { name: "Levegőszűrő és szívóház", group: "Gázturbina-sziget", role: "A kompresszor nagy mennyiségű levegőt szív be. A szűrő a port és a sót tartja vissza, mert a kompresszorlapátokon a lerakódás rontja a hatásfokot. Hideg időben jegesedésgátlás, meleg időben léghűtés is lehet: a hidegebb levegő sűrűbb, így nagyobb a teljesítmény.", params: [["Levegőáram", "nagy gépeknél több száz kg/s", BASIS], ["Hatás a teljesítményre", "a szívólevegő hőmérsékletének emelkedésével a gázturbina teljesítménye csökken"]], links: ["compressor"] },
    compressor: { name: "Axiális kompresszor", group: "Gázturbina-sziget", role: "Sok fokozatú, a turbinával közös tengelyen forgó kompresszor: a levegőt nagy nyomásra sűríti. A sűrítés a turbina munkájának jelentős részét felemészti, a maradék a generátor teljesítménye.", params: [["Nyomásviszony", "kb. 15–20", BASIS], ["Fordulatszám", "3000 1/min (50 Hz-es hálózathoz, kétpólusú generátorral)", BASIS]], links: ["airfilter", "combustor", "gturbine"] },
    combustor: { name: "Égőtér", group: "Gázturbina-sziget", role: "A sűrített levegőbe földgázt fújnak, és folyamatosan égetik. A modern égők előkevert (kis NOx-kibocsátású, DLN) kivitelűek: a levegő–gáz arány és a láng stabilitása szabja meg a kibocsátást és a gép terhelhetőségét.", params: [["Turbinabelépő hőmérséklet", "kb. 1300–1500 °C (modern gépek)", BASIS], ["Égés", "folyamatos, nem dugattyús (nem robbanásszerű)"]], links: ["fuelvalve", "gturbine"] },
    fuelvalve: { name: "Tüzelőgáz-szabályozó és gyorszáró szelepek", group: "Gázturbina-sziget", role: "A turbina teljesítményét a gázszelepek állása szabja meg. Vészleállításkor a gyorszáró szelep a másodperc törtrésze alatt elzárja a gázt, és a gép védelme lekapcsolja a generátort.", params: [["Gyorszárás ideje", "a másodperc töredéke"], ["Szerepe a szabályozásban", "a gázturbina fordulatszám- és teljesítményszabályozásának beavatkozó szerve"]], links: ["gasstation", "combustor"] },
    gturbine: { name: "Gázturbina (expander)", group: "Gázturbina-sziget", role: "A forró, nagynyomású égéstermék a turbinában kitágul, és forgatja a közös tengelyt: ez hajtja a kompresszort és a generátort. A lapátokat a kompresszorból elvett levegővel hűtik, mert az égéstermék hőmérséklete magasabb, mint amit a lapátanyag kihűtés nélkül elbírna.", params: [["Kipufogógáz-hőmérséklet", "kb. 550–650 °C", BASIS], ["Villamos hatásfok önmagában (egyszerű ciklus)", "kb. 35–40 % (nagy gépek)", BASIS]], links: ["compressor", "gtgen", "hrsg_sh"] },
    gtgen: { name: "Gázturbina-generátor", group: "Gázturbina-sziget", role: "Kétpólusú szinkron turbógenerátor, 50 Hz-nél 3000 1/min fordulattal, a turbina tengelyére közvetlenül kapcsolva. Indításkor motorként forgatják a gyújtási fordulatszámig (indító frekvenciaváltó). Hűtése gépmérettől függően levegő- vagy hidrogénhűtés.", params: [["Fordulatszám", "3000 1/min", BASIS], ["Kapocsfeszültség", "több kV-tól 20 kV körülig (gépmérettől függően)", BASIS]], links: ["gturbine"] },
    hrsg_sh: { name: "Túlhevítő (SH)", group: "Hőhasznosító kazán (HRSG)", role: "A dobból érkező telített gőzt a forró füstgáz telítési hőmérséklete fölé hevíti. Túlhevített gőz kell a gőzturbinához, mert a nedves gőz cseppjei koptatnák a lapátokat. A füstgázzal szemben, a legforróbb szakaszban van.", params: [["Főgőz-állapot", "kb. 60–130 bar, 480–570 °C (modern, nagyobb blokkoknál)", BASIS]], links: ["drum", "stvalve", "hrsg_ev"] },
    hrsg_ev: { name: "Elpárologtató (evaporátor)", group: "Hőhasznosító kazán (HRSG)", role: "A füstgáz hőjétől a víz állandó hőmérsékleten gőzzé alakul. A csövekben víz–gőz keverék kering a dob felé (természetes vagy kényszerített keringéssel).", params: [["Telítési hőmérséklet", "kb. 275–330 °C (60–130 bar-nál)", BASIS]], links: ["drum", "hrsg_sh", "hrsg_eco"] },
    drum: { name: "Gőzdob", group: "Hőhasznosító kazán (HRSG)", role: "A víz–gőz keveréket szétválasztja: a telített gőz a túlhevítő felé megy, a víz vissza az elpárologtatóba. A dobszintet szigorúan szabályozzák: túl alacsony szint a csöveket veszélyezteti, túl magas szint nedves gőzt enged a turbinába.", params: [["Szabályozott mennyiség", "vízszint (három-elemes szabályozás: szint, gőzáram, tápvízáram)"]], links: ["hrsg_ev", "hrsg_sh", "hrsg_eco"] },
    hrsg_eco: { name: "Gazdaságosító (tápvíz-előmelegítő)", group: "Hőhasznosító kazán (HRSG)", role: "A tápvizet a kazán leghidegebb szakaszában a telítési hőmérséklet közelébe melegíti. Így a füstgáz maradék hőjét is hasznosítja, és a füstgáz a kémény előtt lehűl.", params: [["Füstgáz a kéményben", "kb. 80–150 °C (a savharmatpont fölött)", BASIS]], links: ["feedpump", "drum"] },
    stack: { name: "Kémény", group: "Hőhasznosító kazán (HRSG)", role: "A lehűlt füstgázt a környezetbe vezeti. Földgáznál a füstgáz főleg nitrogén, szén-dioxid, vízgőz és oxigénfelesleg; a kén-dioxid-kibocsátás gyakorlatilag nincs, a nitrogén-oxidokat az égők szabályozzák. A kibocsátást folyamatosan mérik.", params: [["Folyamatosan mért összetevők", "NOx, CO, O₂"]], links: ["hrsg_eco"] },
    sturbine: { name: "Gőzturbina (szabályozott gőzvételes)", group: "Gőzturbina-sziget", role: "A túlhevített gőz a turbinában kitágul, és forgatja a generátort. Fűtőerőműben a gőz egy részét a turbina közbenső fokozatából a távfűtési hőcserélőkhöz vezetik (szabályozott gőzvétel); a maradék a kondenzátorig tágul.", params: [["Fordulatszám", "3000 1/min", BASIS], ["Nyomás a kondenzátorban", "kb. 0,04–0,1 bar abszolút (vákuum)", BASIS]], links: ["stvalve", "extvalve", "stgen", "condenser"] },
    stgen: { name: "Gőzturbina-generátor", group: "Gőzturbina-sziget", role: "Kétpólusú szinkron turbógenerátor, a gőzturbinával közös tengelyen. A gáz- és a gőzturbina egy tengelyen (egytengelyes) vagy külön gépegységként (többtengelyes) is kapcsolódhat.", params: [["Fordulatszám", "3000 1/min", BASIS]], links: ["sturbine"] },
    stvalve: { name: "Főgőz gyorszáró és szabályozó szelep", group: "Gőzturbina-sziget", role: "A gőzturbina előtt a gyorszáró szelep vészleállításkor megszakítja a gőzt; a szabályozószelep a teljesítményt állítja. Ha a kazán már termel gőzt, de a turbina még nem veheti át, a gőz a megkerülő (bypass) vezetéken a kondenzátorba mehet.", params: [["Gyorszárás ideje", "a másodperc töredéke"]], links: ["hrsg_sh", "sturbine"] },
    extvalve: { name: "Szabályozott gőzvétel szelepe", group: "Távfűtés", role: "A hőigénynek megfelelően szabja meg, mennyi gőz megy a távfűtési hőcserélőkhöz, és mennyi tágul tovább a turbinában. Minél több gőzt vesznek el, annál kevesebb villamos energiát ad a turbina: a hő és a villamos teljesítmény egymás rovására nő (lásd a csúszkás számítást).", params: [["Kapcsolat", "a hőkivétel csökkenti a villamos teljesítményt"]], links: ["sturbine", "dhx"] },
    condenser: { name: "Kondenzátor", group: "Gőzturbina-sziget", role: "A turbinából kilépő gőz a hűtővízzel átjárt csövek felületén lecsapódik. A lecsapódás vákuumot kelt a turbina kilépésénél, ez nagyobb nyomásesést, vagyis több villamos teljesítményt jelent. A lecsapódott víz (kondenzátum) a kondenzátorkút alján gyűlik.", params: [["Nyomás", "kb. 0,04–0,1 bar abszolút", BASIS], ["Hűtővíz felmelegedése", "kb. 8–12 K", BASIS]], links: ["sturbine", "condpump", "coolingtower", "cwpump"] },
    condpump: { name: "Kondenzátum-szivattyú", group: "Tápvízkör", role: "A kondenzátorkútból szállítja a vizet a tápvíztartályba. A kútban vákuum van, ezért a szivattyú szívóoldali feltételei (NPSH) és a kútszint-szabályozás kritikusak.", params: [["Szivattyútípus", "függőleges, többfokozatú (jellemző)"]], links: ["condenser", "deaerator"] },
    deaerator: { name: "Tápvíztartály és gáztalanító", group: "Tápvízkör", role: "A kondenzátum és a pótvíz itt gőzzel melegszik fel, és az oldott oxigén és szén-dioxid kiválik belőle: az oxigén korrodálná a kazáncsöveket. A tartály a tápszivattyú szívóoldali puffere is.", params: [["Üzemi nyomás és hőmérséklet", "kb. 1–5 bar, 105–150 °C", BASIS]], links: ["condpump", "feedpump"] },
    feedpump: { name: "Tápszivattyú", group: "Tápvízkör", role: "A tápvizet a kazán dobnyomása fölé emeli, és a gazdaságosítón át a dobba nyomja. Nagy teljesítményű, középfeszültségű villanymotor hajtja; a motor a segédüzemi villamos fogyasztás egyik legnagyobb tétele.", params: [["Hajtás", "középfeszültségű (pl. 6 kV) aszinkronmotor, több száz kW–MW", BASIS]], links: ["deaerator", "hrsg_eco"] },
    dhx: { name: "Távfűtési hőcserélők", group: "Távfűtés", role: "A turbinából vett gőz a hőcserélő csőkötegén kívül lecsapódik, és átadja a hőjét a távfűtési hálózat vizének. A gőz és a hálózati víz két külön zárt kör, nem keveredik. A lecsapódott gőz (kondenzátum) a tápvíztartályba tér vissza.", params: [["Előremenő hőmérséklet", "a külső hőmérséklettől függően kb. 70–130 °C", BASIS], ["Visszatérő hőmérséklet", "kb. 40–70 °C", BASIS]], links: ["extvalve", "dhpump", "dhnet"] },
    dhpump: { name: "Hálózati keringtető szivattyú", group: "Távfűtés", role: "A távfűtési hálózat vizét keringeti. Fordulatszámát a hálózat nyomás- és hőigénye szerint szabályozzák (frekvenciaváltóval). A hőteljesítmény a vízáram és a hőmérséklet-különbség szorzata: P = ṁ·c·ΔT.", params: [["Hőteljesítmény", "P = ṁ · c · ΔT (c ≈ 4,19 kJ/(kg·K) víznél)"]], links: ["dhx", "dhnet"] },
    dhnet: { name: "Távfűtési hálózat (a város felé)", group: "Távfűtés", role: "Az előremenő vezeték viszi a forró vizet a fogyasztók felé, a visszatérő hozza vissza a lehűlt vizet. A hőt a fogyasztói oldalon hőcserélők adják át az épületek fűtési és használati melegvíz-körének.", params: [["Üzemmód", "a hőigényt az időjárás szabja meg; fűtési időszakban a legnagyobb"]], links: ["dhx", "dhpump"] },
    coolingtower: { name: "Hűtőtorony (vagy folyóvíz-hűtés)", group: "Hűtővízkör", role: "A kondenzátorban felmelegedett hűtővizet a torony levegővel hűti: a víz egy része elpárolog, és ez viszi el a hőt. Folyóvízhűtésnél a víz a folyóból jön, és felmelegedve oda tér vissza (átfolyós hűtés).", params: [["Elpárolgás", "a keringtetett víz kb. 1–2 %-a", BASIS]], links: ["cwpump", "condenser"] },
    cwpump: { name: "Hűtővíz-szivattyú", group: "Hűtővízkör", role: "A hűtővizet átnyomja a kondenzátoron. Nagy hozamú, kis emelőmagasságú szivattyú, motorja középfeszültségű.", params: [["Hozam", "nagy gépeknél több m³/s", BASIS]], links: ["condenser", "coolingtower"] },
    // ---- villamos egyvonalas nézet
    hvbus: { name: "Nagyfeszültségű gyűjtősín", group: "Hálózati csatlakozás", role: "Itt kapcsolódik az erőmű a hálózathoz. Kétszeres gyűjtősínnel a sín karbantartása közben is lehet üzemelni. A sínen a blokkok, a kimenő távvezetékek és a tartalék segédüzemi betáplálás mezői csatlakoznak.", params: [["Feszültségszint", "a magyar nagyfeszültségű elosztóhálózat jellemző szintje 120 kV", BASIS]], links: ["hvbay", "blocktrafo", "reservetrafo"] },
    hvbay: { name: "Nagyfeszültségű mező (szakaszoló + megszakító)", group: "Hálózati csatlakozás", role: "A megszakító zárlati áramot is meg tud szakítani; a szakaszolók láthatóan leválasztják a berendezést a feszültség alól, de terhelést nem szakítanak. Kapcsolási sorrend: kikapcsoláskor előbb a megszakító, utána a szakaszolók; bekapcsoláskor fordítva.", params: [["Megszakító", "SF₆-szigetelésű (jellemző)", BASIS]], links: ["hvbus", "blocktrafo", "prot_trafo"] },
    blocktrafo: { name: "Blokktranszformátor", group: "Blokk", role: "A generátor kapocsfeszültségét a hálózat feszültségszintjére emeli. Jellemzően olajhűtéses, a nagyfeszültségű oldalon földelt csillagponttal; a generátor felőli oldal delta-kapcsolású, így a generátorkörben nincs a hálózati földzárlati áram.", params: [["Áttétel", "generátorfeszültség / hálózati feszültség (pl. 15 kV / 120 kV)", BASIS], ["Hűtés", "ONAN/ONAF/OFAF (olaj-természetes/kényszerített)"], ["Hatásfok", "99 % felett", BASIS]], links: ["hvbay", "gcb", "prot_trafo"] },
    gcb: { name: "Generátor-megszakító (GCB)", group: "Blokk", role: "A generátor és a blokktranszformátor között, a generátorvezetékben. Lehetővé teszi, hogy a generátor a transzformátortól és a hálózattól leváljon, miközben a segédüzem a hálózatról marad tápláltan (indítás, leállás). A szinkronozó berendezés (25) akkor zárja be, ha a feszültség, a frekvencia és a fázishelyzet egyezik.", params: [["Névleges áram", "több kA", BASIS], ["Zárlati megszakítóképesség", "több tíz kA", BASIS]], links: ["blocktrafo", "gen_gt_el", "gen_st_el", "auxtrafo"] },
    gen_gt_el: { name: "Gázturbina-generátor (villamos kapcsolás)", group: "Blokk", role: "Szinkron turbógenerátor. A gerjesztés szabja meg a kapocsfeszültséget és a meddőteljesítményt; a fordulatszám a hálózati frekvenciához kötött. Indításkor a statikus indító frekvenciaváltó motorként forgatja.", params: [["Látszólagos teljesítmény", "több tíz–több száz MVA (gépmérettől függően)", BASIS], ["Teljesítménytényező", "kb. 0,8–0,9 (induktív)", BASIS]], links: ["sfc", "exc", "prot_gen", "gcb"] },
    gen_st_el: { name: "Gőzturbina-generátor (villamos kapcsolás)", group: "Blokk", role: "Szinkron turbógenerátor, a gőzturbinával közös tengelyen. Önállóan nem indul motorként: a gőzturbinát a gőz pörgeti fel, a generátor a szinkronizálás után kapcsolódik a hálózatra.", params: [["Látszólagos teljesítmény", "a gőzturbina méretétől függően, több tíz MVA-től", BASIS]], links: ["exc", "prot_gen", "gcb"] },
    sfc: { name: "Indító frekvenciaváltó (SFC)", group: "Blokk", role: "A gázturbina magától nem tud elindulni: a generátort motorként kell felpörgetni a gyújtási, majd az önfenntartó fordulatszámig. Ezt a statikus frekvenciaváltó végzi a segédüzemi hálózatról; változó frekvenciával növeli a fordulatszámot.", params: [["Üzemmód", "a generátor szinkronmotorként működik, a frekvencia 0-tól 50 Hz felé nő"]], links: ["gen_gt_el", "auxtrafo"] },
    exc: { name: "Gerjesztés és feszültségszabályozó (AVR)", group: "Blokk", role: "A generátor forgórészének egyenáramú gerjesztését a kapocsfeszültségből, gerjesztő-transzformátoron és tirisztoros egyenirányítón át állítják elő (statikus gerjesztés). A feszültségszabályozó (AVR) tartja a kapocsfeszültséget, és szabja meg a meddőteljesítményt.", params: [["Szabályozott mennyiség", "kapocsfeszültség és meddőteljesítmény"]], links: ["gen_gt_el", "gen_st_el"] },
    auxtrafo: { name: "Blokk-segédüzemi transzformátor", group: "Segédüzem", role: "A generátorvezetékről csatlakozik (a generátor-megszakító generátor felőli oldalán), és a középfeszültségű segédüzemi sínt táplálja. Üzem közben az erőmű a saját szükségletét maga termeli; ez a termelés néhány százaléka.", params: [["Saját szükséglet", "a termelés néhány százaléka", BASIS]], links: ["gcb", "mvbus"] },
    reservetrafo: { name: "Tartalék (indító) segédüzemi transzformátor", group: "Segédüzem", role: "A gyűjtősínről táplál. Indításkor, leállás után és blokkhiba esetén ez adja a segédüzemi villamos energiát. Ha a blokk-segédüzemi betáplálás kiesik, automatikus tartalék-betáplálás-átkapcsolás állítja át a középfeszültségű sínt.", params: [["Átkapcsolás", "automatikus (ATB), a sín feszültségének és fázishelyzetének ellenőrzésével"]], links: ["hvbus", "mvbus"] },
    mvbus: { name: "Középfeszültségű segédüzemi sín", group: "Segédüzem", role: "Az erőmű nagy motorjait (tápszivattyúk, hűtővíz-szivattyúk) táplálja. Szakaszolt, megszakítós kapcsolóberendezés zárlatvédelemmel és motorvédelemmel.", params: [["Feszültség", "pl. 6 kV", BASIS]], links: ["motors", "auxtrafo", "reservetrafo", "lvbus"] },
    motors: { name: "Szivattyúmotorok", group: "Segédüzem", role: "Tápszivattyú-, kondenzátum-, hűtővíz- és hálózati szivattyúk aszinkronmotorjai, közvetlenül a középfeszültségű sínről táplálva. Indítási áramuk a névleges többszöröse (kb. 5–7-szeres), ezért az indítás a sín feszültségét is megzavarja; nagy motorokat lágyindítóval vagy frekvenciaváltóval indítanak.", params: [["Indítási áram", "kb. 5–7 × névleges", BASIS]], links: ["mvbus"] },
    lvbus: { name: "Kisfeszültségű (0,4 kV) sín", group: "Segédüzem", role: "A kisebb motorokat, a világítást, a vezérlést és a műszerezést táplálja. Szünetmentes (akkumulátoros egyenáramú és váltakozó áramú) rendszer biztosítja a védelmek és a vezérlés tápját a hálózat kiesésekor is.", params: [["Feszültség", "0,4 kV (400/230 V)", BASIS]], links: ["mvbus"] },
    prot_gen: { name: "Generátorvédelem", group: "Védelem", role: "A generátor legfontosabb védelmei: differenciálvédelem (87G), állórész-földzárlat-védelem (64G), gerjesztéskiesés (40), visszwattos védelem (32, a motorüzem ellen), fordított sorrendű áram (46, kiegyensúlyozatlan terhelés ellen), túlfeszültség és frekvencia (59, 81). Működésük gyors lekapcsolás vagy turbina-leállítás.", params: [["ANSI-számok", "87G, 64G, 40, 32, 46, 59, 81"]], links: ["gen_gt_el", "gen_st_el", "gcb"] },
    prot_trafo: { name: "Transzformátorvédelem", group: "Védelem", role: "Differenciálvédelem (87T), gázvédelem (Buchholz-relé), túláramvédelem (50/51), hőmérséklet- és nyomásvédelem. A differenciálvédelem a tekercsek két oldalán folyó áramok különbségét figyeli: belső zárlatnál különbség keletkezik, és azonnal lekapcsol.", params: [["ANSI-számok", "87T, 50/51, 63 (gáz-/nyomásvédelem)"]], links: ["blocktrafo", "hvbay"] }
  };

  function ccgtTech() {
    var s = "";
    s += T(20, 22, "GÁZTURBINA-SZIGET", "mu", "start") + T(366, 22, "HŐHASZNOSÍTÓ KAZÁN (HRSG)", "mu", "start") + T(20, 322, "GŐZTURBINA-SZIGET", "mu", "start") + T(20, 402, "TÁVFŰTÉS", "mu", "start") + T(614, 428, "HŰTŐVÍZKÖR", "mu", "start") + T(660, 262, "TÁPVÍZKÖR", "mu", "start");
    // csővezetékek (a rajzelemek alatt)
    s += PIPE([[40, 58], [112, 58]], "air") + PIPE([[154, 76], [154, 134]], "air");
    s += PIPE([[18, 262], [232, 262], [232, 204]], "gas", { secs: 3 });
    s += P.line([[103, 170], [340, 170]], "pl-thick");
    s += R(366, 118, 270, 104, "pl-eq", 6);
    s += PIPE([[340, 170], [655, 170], [655, 40]], "flue", { secs: 2 });
    s += PIPE([[452, 78], [410, 78], [410, 130]], "steam") + PIPE([[472, 124], [472, 92]], "steam") + PIPE([[502, 92], [502, 124]], "water") + PIPE([[548, 124], [548, 78], [522, 78]], "water");
    s += PIPE([[410, 216], [410, 338], [432, 338]], "steam", { secs: 2.2 });
    s += P.line([[544, 338], [566, 338]], "pl-thick");
    s += PIPE([[484, 364], [484, 392], [300, 392], [300, 424]], "steam");
    s += PIPE([[532, 372], [532, 420]], "steam");
    s += PIPE([[594, 436], [852, 436]], "cool", { secs: 3 }) + PIPE([[880, 528], [880, 560], [570, 560], [570, 462]], "cool", { secs: 3 });
    s += PIPE([[532, 466], [532, 500], [800, 500], [800, 308], [780, 308]], "water", { secs: 3.4 });
    s += PIPE([[660, 308], [640, 308], [640, 240], [612, 240], [612, 216]], "water", { secs: 2.4 });
    s += PIPE([[300, 462], [300, 520], [532, 520], [532, 500]], "water");
    s += PIPE([[250, 434], [112, 434]], "dhs", { layer: "dh", secs: 2.4 }) + PIPE([[112, 456], [250, 456]], "dhr", { layer: "dh", secs: 2.4 });
    // gázturbina-sziget
    s += PART("gtgen", [40, 134, 72, 74], SYM.gen(75, 170, 28, "G"), "") + T(75, 222, "generátor", "mu");
    s += PART("compressor", [120, 122, 90, 98], POLY([[125, 128], [205, 146], [205, 194], [125, 212]], "pl-eq2")) + T(165, 236, "kompresszor", "mu");
    s += PART("combustor", [204, 136, 56, 68], R(208, 140, 48, 60, "pl-eq2", 10) + SYM.flame(232, 170, 1.2)) + T(232, 130, "égőtér", "mu");
    s += PART("gturbine", [254, 110, 90, 120], POLY([[259, 146], [259, 194], [338, 224], [338, 116]], "pl-eq2")) + T(300, 104, "gázturbina", "mu");
    s += PART("airfilter", [108, 34, 92, 46], R(112, 40, 84, 36, "pl-eq", 4) + LN([[126, 46], [126, 70], [140, 46], [140, 70], [154, 46], [154, 70], [168, 46], [168, 70], [182, 46], [182, 70]], "pl-thin")) + T(204, 52, "levegőszűrő", "mu", "start");
    s += T(20, 282, "földgáz", "b", "start");
    s += PART("gasstation", [54, 238, 112, 50], R(62, 250, 24, 24, "pl-eq", 3) + SYM.valve(112, 262, 9) + '<circle class="pl-sym" cx="146" cy="262" r="9"/>' + T(146, 266, "M", "b")) + T(110, 300, "gázfogadó állomás", "mu");
    s += PART("fuelvalve", [214, 216, 36, 32], SYM.valve(232, 232, 9)) + T(248, 240, "gázszelep", "mu", "start");
    // diffúzor és hőhasznosító kazán
    s += POLY([[338, 116], [338, 224], [366, 212], [366, 128]], "pl-eq2");
    s += PART("hrsg_sh", [376, 120, 66, 100], R(380, 124, 60, 92, "pl-eq2", 4) + SYM.tubes(380, 140, 60, 74, 4) + T(410, 136, "túlhevítő", "mu xs"));
    s += PART("hrsg_ev", [448, 120, 78, 100], R(452, 124, 70, 92, "pl-eq2", 4) + SYM.tubes(452, 140, 70, 74, 5) + T(487, 136, "elpárologtató", "mu xs"));
    s += PART("hrsg_eco", [530, 120, 98, 100], R(534, 124, 90, 92, "pl-eq2", 4) + SYM.tubes(534, 140, 90, 74, 6) + T(579, 136, "gazdaságosító", "mu xs"));
    s += PART("drum", [446, 58, 82, 40], R(452, 64, 70, 28, "pl-eq2", 14) + T(487, 82, "dob", "b"));
    s += PART("stack", [632, 24, 46, 202], R(636, 30, 38, 192, "pl-eq", 4)) + T(655, 20, "kémény", "mu");
    // gőzturbina-sziget
    s += PART("stvalve", [394, 274, 32, 32], vvalve(410, 290, 9)) + T(380, 292, "főgőz-szelep", "mu", "end");
    s += PART("sturbine", [428, 292, 120, 92], POLY([[432, 326], [432, 350], [544, 378], [544, 298]], "pl-eq2")) + T(490, 286, "gőzturbina", "mu");
    s += PART("stgen", [560, 306, 66, 66], SYM.gen(592, 338, 26, "G")) + T(592, 378, "generátor", "mu");
    s += PART("extvalve", [384, 376, 32, 32], SYM.valve(400, 392, 9)) + T(400, 372, "gőzvétel", "mu");
    s += PART("condenser", [466, 414, 132, 58], R(470, 420, 124, 40, "pl-eq2", 8) + LN([[478, 432], [586, 432], [478, 440], [586, 440], [478, 448], [586, 448]], "pl-thin") + R(512, 460, 40, 8, "pl-eq2", 2)) + T(462, 414, "kondenzátor", "mu", "end");
    // tápvízkör
    s += PART("condpump", [586, 486, 36, 28], SYM.pump(604, 500, 11)) + T(624, 518, "kondenzátum-", "mu", "start") + T(624, 530, "szivattyú", "mu", "start");
    s += PART("deaerator", [656, 284, 130, 50], R(660, 290, 120, 36, "pl-eq2", 18) + T(720, 312, "tápvíztartály", "b")) + T(720, 280, "gáztalanító", "mu");
    s += PART("feedpump", [622, 252, 36, 32], SYM.pump(640, 268, 11)) + T(606, 262, "tápszivattyú", "mu", "end");
    // távfűtés
    s += PART("dhx", [246, 420, 108, 46], R(250, 424, 100, 38, "pl-eq2", 8) + LN([[258, 436], [342, 436], [258, 444], [342, 444], [258, 452], [342, 452]], "pl-thin")) + T(358, 444, "távfűtési", "mu", "start") + T(358, 456, "hőcserélők", "mu", "start");
    s += PART("dhpump", [172, 440, 36, 32], SYM.pump(190, 456, 11)) + T(190, 494, "hálózati szivattyú", "mu");
    s += PART("dhnet", [20, 400, 96, 90], R(34, 438, 24, 28, "pl-eq", 2) + POLY([[30, 438], [46, 424], [62, 438]], "pl-eq") + R(68, 428, 30, 38, "pl-eq", 2) + POLY([[64, 428], [83, 412], [102, 428]], "pl-eq")) + T(66, 506, "város, fogyasztók", "mu") + T(160, 427, "előremenő", "mu") + T(130, 474, "visszatérő", "mu");
    // hűtővízkör
    s += PART("coolingtower", [820, 372, 140, 160], '<path class="pl-eq" d="M832 528 Q860 470 856 392 L944 392 Q940 470 968 528 Z"/>' + LN([[870, 420], [870, 500], [900, 420], [900, 500], [930, 420], [930, 500]], "pl-thin") + plume(900, 370)) + T(900, 518, "hűtőtorony", "mu");
    s += PART("cwpump", [714, 544, 36, 32], SYM.pump(732, 560, 11)) + T(732, 592, "hűtővíz-szivattyú", "mu");
    // villamos kivezetés
    s += P.wire([[75, 142], [75, 96]], "pl-dash", "el") + T(75, 88, "→ hálózat", "mu") + "";
    return s;
  }

  // villamos egyvonalas nézet
  function T2(x, y, l1, l2, anchor) { return T(x, y, l1, "mu", anchor) + T(x, y + 12, l2, "mu", anchor); }
  function bay(x, withSfc, type) {
    var s = "", PS = function (id, box, inner, layers) { return type === "gt" ? PART(id, box, inner, layers) : G(layers, inner); };   // a közös elemek csak az első mezőben kattinthatók
    // nagyfeszültségű mező: szakaszoló, megszakító
    s += PS("hvbay", [x - 24, 92, 48, 64], WIRE([[x, 84], [x, 99]], "", "hv") + SYM.disc(x, 108) + WIRE([[x, 117], [x, 139]], "", "hv") + SYM.breaker(x, 146), "hv");
    s += WIRE([[x, 153], [x, 176]], "", "hv");
    s += PS("blocktrafo", [x - 22, 172, 44, 56], SYM.trafo(x, 200, 15), "hv gen") + T(x - 24, 204, "blokktrafó", "mu", "end");
    s += WIRE([[x, 224], [x, 262]], "", "gen");
    s += PS("gcb", [x - 22, 254, 44, 32], SYM.breaker(x, 270), "gen") + T(x + 14, 266, "GCB", "mu", "start") + T(x + 14, 278, "szinkronozás (25)", "mu", "start");
    s += WIRE([[x, 277], [x, 312]], "", "gen");
    s += '<circle class="pl-dot" cx="' + x + '" cy="294" r="3.2"/>';
    s += PART(type === "gt" ? "gen_gt_el" : "gen_st_el", [x - 30, 310, 62, 56], SYM.gen(x, 338, 26, "G"), "gen");
    s += type === "gt" ? T2(x + 32, 330, "gázturbina-", "generátor", "start") : T2(x + 32, 330, "gőzturbina-", "generátor", "start");
    // gerjesztés
    s += WIRE([[x + 14, 360], [x + 30, 394]], "pl-dash", "gen");
    s += PS("exc", [x + 4, 392, 84, 38], R(x + 8, 396, 76, 30, "pl-eq", 3) + T(x + 46, 409, "gerjesztés", "mu") + T(x + 46, 421, "AVR", "mu"), "gen");
    if (withSfc) {
      s += WIRE([[x, 294], [x - 62, 294]], "pl-dash", "gen");
      s += PART("sfc", [x - 172, 276, 112, 40], R(x - 168, 280, 104, 32, "pl-eq", 3) + T(x - 116, 293, "indító frekvencia-", "mu") + T(x - 116, 305, "váltó (SFC)", "mu"), "gen");
    }
    // generátorvédelem
    s += WIRE([[x - 26, 340], [x - 56, 356]], "pl-dash", "prot");
    s += PS("prot_gen", [x - 172, 340, 118, 40], R(x - 168, 344, 110, 32, "pl-eq", 3) + T(x - 113, 357, "87G 64G 40 32", "mu") + T(x - 113, 369, "46 59 81", "mu"), "prot");
    // transzformátorvédelem
    s += WIRE([[x + 16, 200], [x + 36, 200]], "pl-dash", "prot");
    s += PS("prot_trafo", [x + 32, 180, 100, 40], R(x + 36, 184, 92, 32, "pl-eq", 3) + T(x + 82, 197, "87T 50/51", "mu") + T(x + 82, 209, "Buchholz", "mu"), "prot");
    // blokk-segédüzemi leágazás
    s += WIRE([[x, 294], [x + 110, 294], [x + 110, 346]], "", "mv");
    s += PS("auxtrafo", [x + 94, 342, 32, 44], SYM.trafo(x + 110, 364, 12), "mv") + T2(x + 128, 360, "segédüzemi", "trafó", "start");
    s += WIRE([[x + 110, 380], [x + 110, 425]], "pl-mv", "mv") + SYM.breaker(x + 110, 432, true) + WIRE([[x + 110, 439], [x + 110, 474]], "pl-mv", "mv");
    return s;
  }

  function ccgtEl() {
    var s = "";
    s += T(60, 68, "nagyfeszültségű gyűjtősín", "mu", "start");
    s += PART("hvbus", [56, 72, 910, 24], P.bus(60, 84, 960, "hv"), "hv");
    s += bay(250, true, "gt");
    s += bay(620, false, "st");
    // kimenő távvezeték
    s += WIRE([[910, 84], [910, 66]], "", "hv") + SYM.breaker(910, 58) + WIRE([[910, 51], [910, 34]], "", "hv") + '<path class="pl-arr" d="M910 26 L904 38 L916 38 Z"/>' + T(900, 32, "távvezeték a hálózatba", "mu", "end");
    // tartalék betáplálás
    s += WIRE([[820, 84], [820, 99]], "", "hv") + SYM.disc(820, 108) + WIRE([[820, 117], [820, 139]], "", "hv") + SYM.breaker(820, 146) + WIRE([[820, 153], [820, 176]], "", "hv");
    s += PART("reservetrafo", [798, 172, 44, 56], SYM.trafo(820, 200, 15), "hv mv") + T(844, 196, "tartalék", "mu", "start") + T(844, 208, "segédüzemi", "mu", "start") + T(844, 220, "trafó", "mu", "start");
    s += WIRE([[820, 224], [820, 425]], "pl-mv", "mv") + SYM.breaker(820, 432, true) + WIRE([[820, 439], [820, 474]], "pl-mv", "mv");
    // középfeszültségű sín
    s += PART("mvbus", [186, 462, 710, 24], P.bus(190, 474, 880, "mv", "pl-mv"), "mv");
    s += T(888, 470, "középfeszültségű", "mu", "start") + T(888, 482, "(pl. 6 kV) sín", "mu", "start");
    // motorok
    var mot = [[210, "tápszivattyú", ""], [310, "kondenzátum-", "szivattyú"], [410, "hűtővíz-", "szivattyú"], [510, "távfűtési", "szivattyú"], [610, "gázkompresszor", ""]];
    var ms = "";
    mot.forEach(function (m) { ms += WIRE([[m[0], 474], [m[0], 500]], "pl-mv", "mv") + SYM.breaker(m[0], 508) + WIRE([[m[0], 515], [m[0], 538]], "pl-mv", "mv") + SYM.motor(m[0], 550, 12) + T(m[0], 576, m[1], "mu") + (m[2] ? T(m[0], 588, m[2], "mu") : ""); });
    s += PART("motors", [176, 494, 470, 104], ms, "mv");
    // kisfeszültségű sín
    s += WIRE([[700, 474], [700, 500]], "pl-mv", "mv") + SYM.breaker(700, 508) + WIRE([[700, 515], [700, 530]], "pl-mv", "mv");
    s += PART("lvbus", [660, 524, 180, 74], SYM.trafo(700, 548, 11) + WIRE([[700, 566], [700, 582]], "pl-lvw", "lv") + P.bus(660, 586, 840, "lv", "pl-lv"), "lv mv") + T(848, 590, "0,4 kV sín", "mu", "start");
    return s;
  }

  SC.ccgt = {
    id: "ccgt", title: "Kombinált ciklusú fűtőerőmű – részletes séma",
    lead: "Gázturbina, hőhasznosító kazán, gőzturbina és távfűtés egy fűtőerőműben, kelenföldi típusú kialakításban. Kattints bármelyik elemre az adatlapjáért; szűrd az ábrát közeg szerint; váltsd át a nézetet a villamos egyvonalas sémára.",
    viewBox: "0 0 1000 610",
    alt: "Kombinált ciklusú fűtőerőmű részletes kapcsolási rajza kattintható elemekkel: gázturbina, hőhasznosító kazán, gőzturbina, kondenzátor, távfűtési hőcserélők, hűtőtorony, villamos egyvonalas séma",
    variants: [{ id: "tech", label: "Technológiai séma" }, { id: "el", label: "Villamos egyvonalas séma" }],
    layers: function (v) {
      return v === "el" ? [{ id: "hv", label: "Nagyfeszültség", color: "var(--c6)" }, { id: "gen", label: "Generátorkör", color: "var(--c6)" }, { id: "mv", label: "Segédüzem (középfeszültség)", color: "var(--c7)" }, { id: "lv", label: "Kisfeszültség", color: "var(--c4)" }, { id: "prot", label: "Védelem", color: "var(--ink2)" }] :
        [{ id: "gas", label: "Földgáz", color: "var(--c4)" }, { id: "air", label: "Levegő", color: "var(--muted)" }, { id: "flue", label: "Füstgáz", color: "var(--c8)" }, { id: "steam", label: "Gőz", color: "var(--c2)" }, { id: "water", label: "Víz (kondenzátum, tápvíz)", color: "var(--c1)" }, { id: "cool", label: "Hűtővíz", color: "var(--c3)" }, { id: "dh", label: "Távfűtés", color: "var(--c5)" }, { id: "el", label: "Villamos kivezetés", color: "var(--c6)" }];
    },
    parts: CCGT_PARTS,
    controls: [{ id: "fuel", label: "Tüzelőanyag-teljesítmény", min: 100, max: 800, step: 10, value: 400, unit: "MW" }, { id: "heat", label: "Hőkiadás a tüzelőanyag-teljesítmény százalékában", min: 0, max: 36, step: 1, value: 18, unit: "%" }],
    scene: function (vals, v) { return v === "el" ? ccgtEl() : ccgtTech(); },
    calc: function (vals) {
      var r = SC.physics.chp(vals.fuel, vals.heat), pc = function (x) { return nf(x * 100, 1) + " %"; }, mw = function (x) { return nf(x, 0) + " MW"; };
      return {
        rows: [["Villamos teljesítmény", mw(r.el)], ["Hőteljesítmény (távfűtés)", mw(r.heat)], ["Veszteség (kémény, kondenzátor hűtővize)", mw(r.loss)], ["Villamos hatásfok", pc(r.etaEl)], ["Teljes tüzelőanyag-hasznosítás", pc(r.util)]],
        formula: "P<sub>el</sub> = F · (η₀ − z · h);  P<sub>hő</sub> = F · h;  veszteség = F − P<sub>el</sub> − P<sub>hő</sub>",
        assume: "Feltevések (jellemző nagyságrendek, nem egy konkrét gép adatai): η₀ = 58 % a hőkiadás nélküli (kondenzációs) villamos hatásfok; z = 0,2: 1 egység kivett hő kb. 0,2 egység villamos teljesítményt vesz el. A hő kivétele tehát olcsóbb, mint külön kazánban termelni, de nem ingyenes."
      };
    },
    intro: "A technológiai nézet a közegek útját mutatja (gáz, levegő, füstgáz, gőz, víz, hűtővíz, távhő), a villamos nézet az egyvonalas kapcsolást a generátoroktól a hálózatig és a segédüzemig. Az elemek jellemző értékei nagyságrendek, nem egy konkrét erőmű adatai.",
    note: "Elvi séma: nem egy konkrét erőmű pontos rajza. Az adatlapok jellemző értékei nagyságrendek; a csúszkás számítás szemléltető. A konkrét blokk adatai (típus, teljesítmény, nyomás- és hőmérsékletszintek) a gyártói és az üzemeltetői dokumentációból származnak, ezeket ide nem vettük át."
  };

  // ============================================================ 2. VÍZERŐMŰ (kis esésű, folyami, Kaplan-turbinás)
  var HYDRO_PARTS = {
    headwater: { name: "Felvíz (duzzasztott víztér)", group: "Vízkivétel", role: "A duzzasztómű felett felgyűlt víz. A felvízszint és az alvízszint különbsége az esés (H): ez adja a hasznosítható helyzeti energiát, a vízmennyiség m tömegű vízre m·g·H energiát jelent. A felvízszintet az engedélyezett sávban tartják.", params: [["Esés (H)", "kis esésű folyami erőműnél kb. 3–20 m, hegyvidéki erőműnél több száz m", BASIS]], links: ["trashrack", "tailwater"] },
    trashrack: { name: "Gereb (tisztítható rács)", group: "Vízkivétel", role: "A rács a hordalékot, uszadékot és jeget tartja vissza a turbina előtt. A gerebtisztító gép folyamatosan vagy időszakosan tisztítja. Az eltömődött rács előtt és mögött vízszintkülönbség keletkezik, ami az esést (és így a teljesítményt) csökkenti.", params: [["Rácsköz", "néhány cm, a turbinatípustól függően", BASIS]], links: ["headwater", "intakegate"] },
    intakegate: { name: "Bevezető zsilip (elzáró)", group: "Vízkivétel", role: "A turbina vízbevezetését zárja el karbantartáskor vagy vészhelyzetben. Nyitott állásban a zsilip fölemelt helyzetben áll, hogy ne akadályozza az áramlást. A turbina a bevezető zsilip és a szívócső végén lévő elzáró között víztelenítve szervizelhető.", params: [["Üzem", "nyitott; vészzárás a turbina elszabadulásakor"]], links: ["trashrack", "spiral"] },
    spiral: { name: "Spirálház és állólapátok", group: "Turbina", role: "A víz a forgórész körül körbefutva, egyenletes eloszlásban érkezik a vezetőlapátokhoz. Az állólapátok a nyomás erőit viszik át a szerkezetre. Kis esésű erőműnél a spirálház gyakran betonból készül, és a szokásosnál nagyobb keresztmetszetű.", params: [["Anyag", "beton (kis esésnél), acél (nagyobb esésnél)", BASIS]], links: ["intakegate", "wicket"] },
    wicket: { name: "Vezetőlapátok (vezetőkerék)", group: "Turbina", role: "Elforgatható lapátok gyűrűje, amely a vizet a forgórészre irányítja, és a nyitásával szabja meg a vízhozamot, vagyis a teljesítményt. Ez a turbina teljesítményszabályozásának fő eszköze; zárt állásban a turbina áll.", params: [["Állítás", "olajhidraulikus szervomotorokkal"], ["Zárási idő", "másodpercek (a nyomáslengések korlátozása miatt)"]], links: ["spiral", "runner", "governor"] },
    runner: { name: "Kaplan-forgórész", group: "Turbina", role: "Propellerszerű forgórész, amelynek lapátjai állíthatók. A forgórész lapátszögét a vezetőlapát nyitásához igazítják (kettős szabályozás), így a hatásfok széles terhelési tartományban jó marad. Kis és közepes esésre, nagy vízhozamra való.", params: [["Esés", "kb. 2–70 m", BASIS], ["Fordulatszám", "n = 60 · f / p (p = a póluspárok száma), jellemzően néhány tíz–néhány száz 1/min"]], links: ["wicket", "shaft", "draft"] },
    shaft: { name: "Tengely és támcsapágy", group: "Turbina", role: "A függőleges tengely viszi át a forgatónyomatékot a forgórészről a generátorra. A forgórész és a víz súlyából és nyomásából adódó nagy tengelyirányú erőt a támcsapágy veszi fel, amely a generátor fölött vagy alatt van. A tengelyt a víz ellen tömítik.", params: [["Támcsapágy", "olajkenésű, szegmenses (jellemző)", BASIS]], links: ["runner", "generator"] },
    generator: { name: "Vízerőművi generátor (függőleges)", group: "Generátor", role: "Kis fordulatszámú, sok pólusú, kiálló pólusú szinkrongenerátor. A fordulatszám a póluspárok számától függ: n = 60 · f / p, 50 Hz-nél például 12 póluspárral 250 1/min. A nagy átmérőjű, nehéz forgórész nagy forgó tömeget (tehetetlenséget) ad a rendszernek, ami lassítja a frekvencia gyors változásait.", params: [["Pólusszám", "gyakran 16–60 pólus (8–30 póluspár)", BASIS], ["Gerjesztés", "egyenáramú, a forgórészben; a feszültséget és a meddőteljesítményt szabályozza"]], links: ["shaft", "hydro_el", "governor"] },
    draft: { name: "Szívócső", group: "Turbina", role: "A forgórész után a vizet lassítva vezeti az alvízbe. A szívócső kiszélesedő keresztmetszetében a sebesség csökken, a mozgási energia nyomássá alakul: a forgórész kilépésénél a nyomás kisebb lesz, így a turbina nagyobb nyomáskülönbséget hasznosít. Kis esésnél ez a teljesítmény jelentős részét adja.", params: [["Hatás", "visszanyeri a kilépő víz mozgási energiájának nagy részét"]], links: ["runner", "tailwater"] },
    tailwater: { name: "Alvíz", group: "Vízkivétel", role: "A turbinából kilépő víz visszatér a folyóba. Az alvízszint a vízhozammal változik: nagy vízhozamnál (árvíz) megemelkedik, és csökkenti az esést. Ezért az árvízi időszakban a folyami erőmű teljesítménye is csökkenhet.", params: [["Kapcsolat az eséssel", "H = felvízszint − alvízszint"]], links: ["draft", "headwater"] },
    governor: { name: "Turbinaszabályozó (fordulatszám-szabályozó)", group: "Szabályozás", role: "A vezetőlapátokat és a forgórész-lapátokat olajhidraulikus szervomotorokkal állítja. A generátor hálózatra kapcsolt üzemében a teljesítményt tartja; szigetüzemben vagy leválasztáskor a fordulatszámot (frekvenciát) szabályozza. A vízerőmű gyors terhelésváltoztatásra képes: a primer és a szekunder szabályozás fontos szereplője.", params: [["Szabályozott mennyiség", "teljesítmény vagy fordulatszám (frekvencia)"], ["Válaszidő", "másodpercek"]], links: ["wicket", "generator"] },
    hydro_el: { name: "Villamos kivezetés", group: "Generátor", role: "A generátor-megszakítón át a blokktranszformátor emeli a generátor feszültségét a csatlakozási szintre, innen viszi tovább a villamos energiát a vezeték. A kisebb vízerőműveket gyakran közvetlenül a középfeszültségű hálózatra kapcsolják.", params: [["Csatlakozás", "teljesítménytől függően középfeszültségű vagy nagyfeszültségű hálózat", BASIS]], links: ["generator"] },
    spillway: { name: "Átbocsátó mező (zsilip)", group: "Vízkezelés", role: "A turbinák kikerülésével vezeti át a vizet, főleg árvízkor, amikor a vízhozam több, mint amit a turbinák elnyelnek. A zsilipeket emelve vagy süllyesztve szabályozzák a duzzasztott vízszintet és az átbocsátott vízhozamot; ez a vízkészlet-gazdálkodás és az árvízvédelem eszköze is.", params: [["Üzem", "a vízjogi engedély és az árvízvédelmi terv szerint"]], links: ["headwater", "tailwater"] },
    fishpass: { name: "Hallépcső (hal-átjáró)", group: "Vízkezelés", role: "A duzzasztómű mellett a halak vándorlását teszi lehetővé: egymás után következő, kis szintkülönbségű medencék sora. Környezetvédelmi előírás; a vízerőmű környezeti hatásainak enyhítésére szolgál.", params: [["Kialakítás", "medencesor, bypass-csatorna vagy halemelő"]], links: ["tailwater"] }
  };

  function hydroScene(v) {
    var H = v.H, Q = v.Q, yHead = 200, yTail = 200 + 10 * H, secs = Math.max(0.9, 3.6 - 2.7 * (Q - 50) / 550), s = "";
    var draft = [[372, 428], [428, 428], [448, 462], [570, 478], [570, 548], [404, 548], [372, 500]];
    s += R(0, 560, 1000, 40, "pl-earth");
    s += R(0, yHead, 250, 560 - yHead, "pl-water");
    s += R(570, yTail, 150, 560 - yTail, "pl-water");
    s += R(250, 140, 320, 420, "pl-conc");
    // gépház (csarnok) darupályával
    s += R(330, 56, 240, 84, "pl-eq") + LN([[338, 72], [562, 72]], "pl-thin") + R(368, 72, 30, 9, "pl-eq2", 2) + T(340, 104, "gépház", "mu xs", "start");
    // vízutak (üregek a betonban)
    s += R(250, 296, 138, 76, "pl-water2") + R(412, 296, 68, 76, "pl-water2") + R(370, 372, 60, 56, "pl-water2") + POLY(draft, "pl-water2") + LN(draft.concat([draft[0]]), "pl-thin");
    s += R(388, 296, 24, 80, "pl-eq2");
    // vízáram (animált): felvíz → gereb → spirálház → forgórész → szívócső → alvíz
    s += PIPE([[40, 334], [300, 334], [352, 334], [352, 372], [400, 400], [400, 470], [470, 500], [700, 500]], "water", { w: 12, secs: secs });
    // felvíz, alvíz, esés
    s += PART("headwater", [0, 186, 250, 70], LN([[8, yHead], [244, yHead]]) + T(16, yHead - 10, "felvíz", "b", "start") + T(16, yHead + 18, "▼ felvízszint", "mu", "start"));
    s += PART("tailwater", [572, yTail - 14, 146, 60], LN([[574, yTail], [716, yTail]]) + T(582, yTail + 20, "alvíz", "b", "start") + T(582, yTail + 34, "▼ alvízszint", "mu", "start"));
    s += LN([[572, yHead], [690, yHead]], "pl-thin") + LN([[660, yHead + 8], [660, yTail - 8]]) + '<path class="pl-arr" d="M660 ' + (yHead + 1) + ' l-5 9 h10 z"/><path class="pl-arr" d="M660 ' + (yTail - 1) + ' l-5 -9 h10 z"/>' + T(668, (yHead + yTail) / 2 + 4, "H = " + nf(H, 0) + " m", "v", "start");
    // gereb, bevezető zsilip
    s += PART("trashrack", [250, 286, 30, 96], LN([[258, 296], [258, 372], [270, 296], [270, 372]], "pl-thin") + LN([[258, 308], [270, 308], [258, 326], [270, 326], [258, 344], [270, 344], [258, 362], [270, 362]], "pl-thin")) + T(252, 278, "gereb", "mu xs", "start");
    s += PART("intakegate", [284, 170, 20, 212], R(288, 176, 8, 196, "pl-eq") + R(289, 220, 6, 76, "pl-eq2") + LN([[292, 214], [292, 184]])) + T(300, 164, "zsilip", "mu xs", "start");
    // spirálház, vezetőlapátok
    s += PART("spiral", [306, 290, 176, 88], T(312, 322, "spirálház", "mu xs", "start") + LN([[344, 300], [344, 312]], "pl-thick") + LN([[460, 300], [460, 312]], "pl-thick"));
    s += PART("wicket", [364, 336, 72, 40], LN([[376, 368], [388, 346]], "pl-thick") + LN([[424, 368], [412, 346]], "pl-thick")) + T(362, 392, "vezetőlapátok", "mu xs", "end") + LN([[364, 388], [378, 370]], "pl-thin");
    // generátor: állórész, forgórész, pólusok, támcsapágy
    s += PART("generator", [336, 124, 128, 154], R(352, 150, 96, 112, "pl-eq2", 3) + R(378, 162, 44, 88, "pl-eq", 2) + R(372, 172, 6, 14, "pl-eq2") + R(372, 196, 6, 14, "pl-eq2") + R(372, 220, 6, 14, "pl-eq2") + R(422, 172, 6, 14, "pl-eq2") + R(422, 196, 6, 14, "pl-eq2") + R(422, 220, 6, 14, "pl-eq2") + R(384, 126, 32, 24, "pl-eq", 2) + T(424, 136, "támcsapágy", "mu xs", "start") + T(410, 276, "generátor", "mu xs", "start"), "mech el");
    // tengely, forgórész
    s += PART("shaft", [392, 280, 16, 100], LN([[400, 262], [400, 392]], "pl-thick"), "mech");
    s += PART("runner", [364, 384, 72, 48], '<ellipse class="pl-eq2" cx="400" cy="406" rx="11" ry="15"/>' + POLY([[390, 402], [366, 408], [366, 414], [390, 414]], "pl-eq2") + POLY([[410, 402], [434, 408], [434, 414], [410, 414]], "pl-eq2")) + T(442, 410, "Kaplan-forgórész", "mu xs", "start");
    s += PART("draft", [372, 428, 192, 124], T(470, 536, "szívócső", "mu", "middle"));
    // turbinaszabályozó a gépházban, hidraulikus vezérlés
    s += PART("governor", [486, 64, 76, 60], R(488, 66, 72, 56, "pl-eq", 4) + T(524, 84, "turbina-", "mu xs") + T(524, 97, "szabályozó", "mu xs") + T(524, 110, "(hidraulika)", "mu xs"), "ctl");
    s += '<path class="pl-wire pl-dash" data-l="ctl" d="M524 122 V352 H436"/><path class="pl-wire pl-dash" data-l="ctl" d="M524 352 V398 H438"/>';
    // villamos kivezetés: generátor → megszakító → transzformátor → hálózat
    s += PART("hydro_el", [570, 70, 410, 140], WIRE([[448, 205], [590, 205], [590, 191]], "", "el") + SYM.trafo(590, 170, 13) + WIRE([[590, 149], [590, 123]], "", "el") + SYM.breaker(590, 116) + WIRE([[590, 109], [590, 86], [972, 86]], "", "el") + G("el", '<path class="pl-arr" d="M978 86 l-10 -5 v10 z"/>') + T(608, 174, "transzformátor", "mu xs", "start") + T(608, 119, "megszakító", "mu xs", "start") + T(968, 76, "hálózat", "mu xs", "end"), "el");
    // átbocsátó mező (oldalnézet)
    s += T(745, 168, "ÁTBOCSÁTÓ MEZŐ (oldalnézet)", "mu", "start");
    s += R(745, 200, 55, 100, "pl-water") + POLY([[745, 396], [745, 300], [830, 300], [905, 342], [980, 342], [980, 396]], "pl-conc") + R(750, 342, 230, 8, "pl-water", 0);
    s += PART("spillway", [740, 152, 245, 246], R(796, 190, 8, 112, "pl-eq2") + LN([[800, 190], [800, 184]]) + R(782, 176, 36, 8, "pl-eq", 2) + PIPE([[804, 296], [860, 296], [890, 340], [972, 340]], "water", { secs: secs, w: 9 }) + T(748, 192, "felvíz", "mu xs", "start"));
    s += LN([[740, 408], [985, 408]], "pl-thin");
    // hallépcső
    s += T(745, 428, "HALLÉPCSŐ", "mu", "start");
    s += PART("fishpass", [740, 412, 245, 146], R(750, 442, 72, 22, "pl-water") + R(826, 470, 72, 22, "pl-water") + R(902, 498, 72, 22, "pl-water") + LN([[750, 464], [822, 464]]) + LN([[826, 492], [898, 492]]) + LN([[902, 520], [974, 520]]) + '<g class="ex-bob"><ellipse class="pl-eq2" cx="788" cy="453" rx="9" ry="4"/><path class="pl-eq2" d="M796 453 l8 -5 v10 z"/></g>' + T(860, 548, "lépcsőzetes medencesor", "mu xs"));
    return s;
  }

  SC.hydro = {
    id: "hydro", title: "Vízerőmű – részletes séma (kis esésű, Kaplan-turbinás folyami erőmű)",
    lead: "Metszet a felvíztől az alvízig: gereb, zsilip, spirálház, vezetőlapátok, Kaplan-forgórész, függőleges generátor, szívócső, szabályozás és villamos kivezetés. A csúszkákkal az esést és a vízhozamot állíthatod, és látod a teljesítményt.",
    viewBox: "0 44 1000 556",
    alt: "Kis esésű folyami vízerőmű metszeti rajza kattintható elemekkel: felvíz, gereb, zsilip, spirálház, vezetőlapátok, Kaplan-forgórész, generátor, szívócső, alvíz, szabályozó, villamos kivezetés, átbocsátó mező, hallépcső",
    layers: [{ id: "water", label: "Víz", color: "var(--c1)" }, { id: "mech", label: "Mechanikus (tengely, forgórész)", color: "var(--ink2)" }, { id: "el", label: "Villamos", color: "var(--c6)" }, { id: "ctl", label: "Szabályozás (hidraulika)", color: "var(--c4)" }],
    parts: HYDRO_PARTS,
    controls: [{ id: "H", label: "Esés (a felvíz és az alvíz szintkülönbsége)", min: 3, max: 20, step: 1, value: 9, unit: "m" }, { id: "Q", label: "Vízhozam a turbinákon", min: 50, max: 600, step: 10, value: 250, unit: "m³/s" }, { id: "eta", label: "Összhatásfok (turbina, generátor, transzformátor)", min: 80, max: 95, step: 1, value: 90, unit: "%" }],
    scene: function (vals) { return hydroScene(vals); },
    calc: function (vals) {
      var r = SC.physics.hydro(vals.H, vals.Q, vals.eta / 100);
      return {
        rows: [["Hidraulikus teljesítmény", nf(r.hyd, 1) + " MW"], ["Villamos teljesítmény", nf(r.el, 1) + " MW"], ["Termelt villamos energia egy óra alatt", nf(r.whPerH, 1) + " MWh"], ["Fajlagos teljesítmény (1 m³/s vízhozamra)", nf(9.81 * vals.H * vals.eta / 100, 1) + " kW"]],
        formula: "P<sub>hid</sub> = ρ · g · Q · H;  P<sub>el</sub> = η · P<sub>hid</sub>  (ρ = 1000 kg/m³, g = 9,81 m/s²)",
        assume: "A számítás az állandósult üzemre vonatkozik, a veszteségeket egyetlen összhatásfok fedi. Valós erőműben a hatásfok a terheléstől és az eséstől függ, a vízhozam pedig a folyó adott időpontbeli vízhozamától. Nem egy konkrét erőmű adata."
      };
    },
    intro: "Az ábra a vizet az esés mentén követi a felvíztől az alvízig. A felső rétegek közül kiválaszthatod, hogy melyik közeget vagy rendszert emeld ki. A csúszkákkal módosítod az esést és a vízhozamot, a számítás pedig a hidraulikus és a villamos teljesítményt mutatja.",
    note: "Elvi metszet, nem egy konkrét erőmű rajza. A vízerőműtípusok (Kaplan-, Francis-, Pelton-turbina) a hasznosítható esés és a vízhozam szerint különböznek; ez a séma a kis esésű, nagy vízhozamú, folyami elrendezést mutatja. A számított értékek szemléltetők."
  };

  // ============================================================ 3. ATOMERŐMŰ (VVER-440 típusú, nyomottvizes blokk elve)
  // Az adatlapok „jellemző” értékei nagyságrendek (VVER-440 típusú blokkra), nem egy konkrét blokk adatai.
  SC.physics.nuclear = function (pct, Qc, Tr, Qr) {
    var TH = 1400, ETA = 0.32, th = TH * pct / 100, el = th * ETA, waste = th - el;
    var dTc = SC.physics.cooling(waste, Qc), dTr = SC.physics.cooling(waste, Qr);
    return { th: th, el: el, waste: waste, dTc: dTc, tOut: Tr + dTc, dTr: dTr };
  };

  var NUC_PARTS = {
    // ---- primer kör
    reactor: { name: "Reaktortartály", group: "Reaktor", role: "Nyomás alatti acéltartály, amelyben az üzemanyag-kazetták (a zóna) és a belső szerkezetek vannak. A hűtőközeg a bemeneti csonkokon lép be, a tartály és a zónatartó közötti gyűrűs térben lefelé áramlik, a zónán felfelé halad, és a kimeneti csonkokon távozik. A tartályt tömített fedél zárja, amelyen a szabályozó kazetták hajtásai áthaladnak.", params: [["Üzemi nyomás", "kb. 12,3 MPa", BASIS], ["Hűtőközeg be- és kilépő hőmérséklete", "kb. 267 °C és kb. 297 °C", BASIS], ["Kialakítás", "álló, hengeres, ötvözött acél, belül korrózióálló bevonattal"]], links: ["core", "rods", "hotleg", "coldleg"] },
    core: { name: "Zóna (üzemanyag-kazetták)", group: "Reaktor", role: "Hatszög keresztmetszetű kazetták, bennük sok üzemanyagpálca: urán-dioxid pasztillák cirkóniumötvözet burkolatban. A hasadásban keletkező hő a pálcák falán át adódik a hűtőközegnek. A víz egyben moderátor: lassítja a neutronokat. Ha a víz felmelegszik vagy gőzbuborék keletkezik, a láncreakció a normál üzemi tartományban természetes módon gyengül (negatív visszacsatolás). Leállítás után is marad hő (bomláshő), amelyet tovább kell hűteni.", params: [["Dúsítás", "néhány tömegszázalék U-235", BASIS], ["Kazetták", "néhány száz db", BASIS], ["Bomláshő leállítás után", "kezdetben a névleges hőteljesítmény néhány százaléka, majd lassan csökken", BASIS]], links: ["reactor", "rods"] },
    rods: { name: "Szabályozó kazetták és hajtások", group: "Reaktor", role: "A neutronelnyelő (bórtartalmú) szabályozó kazetták a zónába csúsznak, és a teljesítményt szabályozzák. Gyorsleállításkor a védelem jelére mind a zónába esik. A lassú, hosszú távú reaktivitás-szabályozást a hűtőközegben oldott bórsav koncentrációja adja. A VVER-440 szabályozó kazettái abszorber részből és üzemanyag-követőből állnak.", params: [["Hajtás", "elektromechanikus, a reaktorfedélen"], ["Gyorsleállítás", "a védelem jelére a kazetták a súlyuk miatt a zónába esnek"], ["Lassú szabályozás", "bórsav-koncentráció a hűtőközegben"]], links: ["core", "reactor"] },
    hotleg: { name: "Forró ág (főkeringtető vezeték)", group: "Primer kör", role: "A reaktorban felmelegedett hűtőközeget viszi a gőzfejlesztő forró kollektorába. Nagy átmérőjű, vastag falú, ausztenites acélcső. Minden hurokban külön forró és hideg ág van, a térfogatkiegyenlítő a forró ágra csatlakozik.", params: [["Átmérő", "kb. fél méter", BASIS], ["Közeg", "bórsavas víz nagy nyomáson, forrás nélkül"]], links: ["reactor", "sg", "gv", "pzr"] },
    gv: { name: "Főzárószerelvény (kapuszelep)", group: "Primer kör", role: "A hurok forró és hideg ágában kapuszelep van. Karbantartáskor vagy a hurok kiesésekor elzárja a hurkot a reaktortól, így a többi hurok üzemben maradhat.", params: [["Elhelyezés", "hurkonként a forró és a hideg ágban egy-egy"]], links: ["hotleg", "coldleg"] },
    sg: { name: "Gőzfejlesztő (fekvő hengeres)", group: "Primer–szekunder határ", role: "A vízszintes csőkötegben a primer hűtőközeg áramlik, a csöveken kívül a szekunder víz forr, és telített gőz keletkezik. A csőfal a radioaktív primer és a szekunder kör közötti határ, ezért a csőszivárgás ellenőrzése fontos. A nagy szekunder vízkészlet a tápvíz kiesése után is hosszabb ideig lehetővé teszi a hőelvonást.", params: [["Gőz", "telített, kb. 4,4–4,7 MPa", BASIS], ["Hurkok", "hurkonként 1 db; VVER-440-nél 6 hurok", BASIS], ["Csövek", "sok ezer vékony, ausztenites acélcső", BASIS]], links: ["hotleg", "coldleg", "steamline", "hph"] },
    coldleg: { name: "Hideg ág", group: "Primer kör", role: "A gőzfejlesztőben lehűlt hűtőközeget a főkeringtető szivattyú nyomja vissza a reaktor bemeneti csonkjába. A hideg ágból veszik a hűtőközeget a térfogatkiegyenlítő befecskendezéséhez, és ide csatlakoznak a zónahűtő rendszerek.", params: [["Hőmérséklet", "kb. 267 °C", BASIS]], links: ["mcp", "gv", "pzr", "ecc", "reactor"] },
    mcp: { name: "Főkeringtető szivattyú", group: "Primer kör", role: "Nagy, függőleges tengelyű centrifugálszivattyú, amely a hurok hideg ágában keringeti a hűtőközeget. Villamos motor hajtja, nagy forgó tömegű lendkerékkel. A motor kikapcsolásakor a lendkerék miatt az áramlás csak fokozatosan csökken, ami a zóna hűtését a leállítás első másodperceiben biztosítja.", params: [["Hajtás", "6 kV-os villamos motor, MW nagyságrendű", BASIS], ["Darabszám", "hurkonként 1 db", BASIS]], links: ["coldleg", "motors"] },
    pzr: { name: "Térfogatkiegyenlítő (nyomástartó)", group: "Primer kör", role: "A forró ágra csatlakozó álló tartály: alul víz, felül gőzpárna. A villamos fűtőpatronok a víz egy részét forrásban tartják, a hideg ágból befecskendezett hidegebb víz (spray) a gőzt lecsapja. Így a primer kör nyomását szűk sávban tartják, és a hőtágulást is felveszi. Túlnyomás ellen biztonsági szelepei vannak, amelyek a buborékoltató kondenzátorba fújnak.", params: [["Nyomás", "kb. 12,3 MPa, szűk sávban szabályozva", BASIS], ["Fűtés", "villamos fűtőpatronok, kW–MW nagyságrend", BASIS]], links: ["hotleg", "coldleg", "bubbler"] },
    bubbler: { name: "Buborékoltató kondenzátor", group: "Biztonsági rendszerek", role: "A VVER-440 hermetikus terének nyomáscsökkentő rendszere. Csőtörés esetén a kiáramló gőzt vízzel töltött tálcákon vezetik át, ahol lecsapódik, így a hermetikus tér nyomása nem emelkedik a falak teherbírása fölé. A térfogatkiegyenlítő biztonsági szelepei is ide fújnak.", params: [["Elv", "a gőz lecsapása vízben", BASIS]], links: ["hermetic", "pzr"] },
    hermetic: { name: "Hermetikus tér (visszatartó határ)", group: "Biztonsági rendszerek", role: "A primer kört körülvevő, gáztömör, nyomásálló vasbeton és acél tér. Ha a primer kör megsérül, a radioaktív anyagok kijutását akadályozza meg. A gőz- és tápvízvezetékek a határon át mennek ki, ezeken gyorszáró szerelvények vannak. A védelmi mélység elve szerint a burkolat, a primer kör és a hermetikus tér egymás után következő gátak.", params: [["Gátak", "üzemanyag-burkolat, primer kör, hermetikus tér"]], links: ["bubbler", "ecc"] },
    ecc: { name: "Zónahűtő rendszerek (biztonsági befecskendezés)", group: "Biztonsági rendszerek", role: "Primer köri csőtörés esetén a zónát vízzel kell elárasztani és hűteni. A hidroakkumulátorok bórsavas vízzel töltött, nitrogénpárnás tartályok: a nyomás leesésekor passzívan, szivattyú nélkül nyomják a vizet a primer körbe. Utána a nagy- és kisnyomású szivattyúk veszik át, amelyeket a biztonsági villamos ellátás (dízelgenerátorok) táplál.", params: [["Hidroakkumulátor", "passzív, nitrogénpárnás tartály"], ["Függetlenség", "egymástól független biztonsági csoportok, jellemzően három", BASIS]], links: ["coldleg", "safebus", "dg"] },
    // ---- szekunder kör és hűtés
    steamline: { name: "Főgőzvezeték és gyorszáró szelepek", group: "Szekunder kör", role: "A gőzfejlesztők gőze a hermetikus téren kívülre, a turbinacsarnokba megy. A gyorszáró szelepek vezetékszakadáskor lezárják a gőzfejlesztőt. A turbina előtti szabályozó és gyorszáró szelepek a turbinát védik és terhelik.", params: [["Gőz", "telített (nem túlhevített), kb. 4,4–4,7 MPa", BASIS], ["Gyorszárás", "másodpercek alatt"]], links: ["sg", "hpt"] },
    hpt: { name: "Nagynyomású turbinatest", group: "Szekunder kör", role: "A telített gőz az első fokozatokban tágul, és forgatja a turbinát. A kilépő gőz már nedves, ezért szeparátorba vezetik. Az atomerőművi turbina gőze kisebb nyomású és hőmérsékletű, mint a hőerőműveké, ezért a turbina nagy gőzmennyiséggel és nagy lapátfelületekkel dolgozik.", params: [["Fordulatszám", "3000 1/min (50 Hz-hez 2 pólusú generátor)"], ["Kilépő gőz", "nedves"]], links: ["steamline", "msr", "tgen"] },
    msr: { name: "Nedvesgőz-leválasztó és közbenső túlhevítő", group: "Szekunder kör", role: "A nagynyomású rész után a nedves gőzből kiválasztják a vízcseppeket (a cseppek koptatnák a lapátokat), majd friss gőzzel túlhevítik, hogy a kisnyomású részben ne váljon túl nedvessé. Ez javítja a hatásfokot és a lapátok élettartamát.", params: [["Feladat", "cseppleválasztás és túlhevítés"]], links: ["hpt", "lpt"] },
    lpt: { name: "Kisnyomású turbinatest (kétáramú)", group: "Szekunder kör", role: "Nagy térfogatú, kétáramú ház: a gőz a közepén lép be, és két irányba tágul. Az utolsó fokozatok a kondenzátor vákuumában dolgoznak. A hosszú végfokozati lapátok viselik a legnagyobb mechanikai és eróziós igénybevételt.", params: [["Kondenzátornyomás", "néhány kPa (abszolút)", BASIS]], links: ["msr", "cond", "tgen"] },
    tgen: { name: "Turbógenerátor", group: "Szekunder kör", role: "A turbinatengely a nagy fordulatszámú, hengeres forgórészű szinkrongenerátort hajtja. A VVER-440 blokknak két turbógenerátora van, az ábrán egy látható. A forgó tömeg a villamosenergia-rendszer tehetetlenségét növeli: lassítja a frekvencia gyors változásait. A generátor villamos oldalát a villamos nézet mutatja.", params: [["Kapocsfeszültség", "kb. 15 kV", BASIS], ["Teljesítmény", "kb. 200–250 MW generátoronként", BASIS]], links: ["hpt", "lpt", "gen_el"] },
    cond: { name: "Kondenzátor", group: "Hűtés", role: "A kisnyomású turbinából kilépő gőz a csövek külső felületén lecsapódik, a csövekben a hűtővíz folyik. A lecsapódás vákuumot tart fenn, ami növeli a turbina teljesítményét. A lecsapódó gőz hője, vagyis az atomerőmű hulladékhőjének döntő része, itt adódik át a hűtővíznek. A csőszivárgás szennyezést vihet a szekunder körbe, ezért a víz minőségét folyamatosan mérik.", params: [["Hulladékhő", "a hőteljesítmény kb. kétharmada (kb. 32 % hatásfoknál)", BASIS]], links: ["lpt", "condpump", "cwpump"] },
    condpump: { name: "Kondenzátum-szivattyú", group: "Szekunder kör", role: "A kondenzátor kútjából a lecsapódott vizet (kondenzátumot) az előmelegítőkön át a tápvíztartályba nyomja. Ezen az ágon van a kondenzátum-tisztítás is.", params: [["Közeg", "kondenzátum"]], links: ["cond", "lph", "motors"] },
    lph: { name: "Kisnyomású előmelegítők", group: "Szekunder kör", role: "A turbinák elvételes (csapolt) gőzével melegítik a kondenzátumot. Az elvételes gőz már végzett munkát a turbinában, ezért a regeneratív előmelegítés javítja a körfolyamat hatásfokát.", params: [["Hatás", "a tápvíz hőmérséklete a gőzfejlesztő előtt kb. 220 °C", BASIS]], links: ["condpump", "deaer"] },
    deaer: { name: "Tápvíztartály és gáztalanító", group: "Szekunder kör", role: "A tápvizet gőzzel forrpontig melegítik, így az oldott oxigén és más gázok kiválnak (korróziót okoznának). A tartály a tápvízkészlet puffere is.", params: [["Oldott oxigén", "nagyon kis koncentráció (µg/kg nagyságrend)", BASIS]], links: ["lph", "fwpump"] },
    fwpump: { name: "Tápszivattyú", group: "Szekunder kör", role: "Nagy nyomású, több MW-os szivattyú: a tápvizet a gőzfejlesztő nyomása fölé emeli, és visszajuttatja a gőzfejlesztőkbe. A gőzfejlesztő vízszintjét a tápvíz-szabályozó szelep tartja. A tápszivattyúk kiesése esetén segédtápvíz-rendszer biztosítja a hőelvonást.", params: [["Hajtás", "6 kV-os villamos motor, MW nagyságrendű", BASIS]], links: ["deaer", "hph", "motors"] },
    hph: { name: "Nagynyomású előmelegítő", group: "Szekunder kör", role: "A tápvizet a gőzfejlesztő előtt a nagyobb nyomású turbina-elvételes gőzzel melegítik tovább, így a hideg tápvíz nem okoz hőmérsékleti sokkot a gőzfejlesztőben.", params: [["Hatás", "a tápvíz a gőzfejlesztő hőmérsékletéhez közelít"]], links: ["fwpump", "sg"] },
    cwpump: { name: "Hűtővíz-szivattyú", group: "Hűtés", role: "Nagy vízhozamú, kis nyomású szivattyú: a folyóból kivett vizet átnyomja a kondenzátor csövein. A vízhozam blokkonként több tíz m³/s nagyságrendű.", params: [["Vízhozam", "blokkonként több tíz m³/s", BASIS], ["Hajtás", "villamos motor"]], links: ["intake", "cond", "motors"] },
    intake: { name: "Vízkivételi mű", group: "Hűtés", role: "A folyó felvízi oldalán a hűtővizet szűrőkön (gereb, forgó szűrő) át veszik ki, hogy az uszadék és a hordalék ne kerüljön a kondenzátorba. A vízkivétel a folyó vízhozamától és vízszintjétől függ.", params: [["Szűrés", "gereb és forgó szűrő"]], links: ["river", "cwpump"] },
    outfall: { name: "Melegvíz-kivezetés", group: "Hűtés", role: "A kondenzátoron felmelegedett hűtővíz csatornán jut vissza a folyóba, a vízkivétel alvízi oldalán. A kivezetést úgy alakítják ki, hogy a meleg víz jól keveredjen, és ne jusson vissza a vízkivételhez. A megengedett felmelegedést hatósági előírások szabályozzák (ezek értékét itt nem adjuk meg).", params: [["Felmelegedés a kondenzátoron", "jellemzően néhány kelvin, a vízhozamtól és a terheléstől függően", BASIS]], links: ["river", "cond"] },
    river: { name: "Folyó (hűtővíz-forrás és -befogadó)", group: "Hűtés", role: "A hűtés nyitott (átfolyó) rendszerű: a folyó adja a hűtővizet, és fogadja a hulladékhőt. Ezért a termelést a folyó hőmérséklete és vízhozama korlátozhatja, főleg nyáron, kis vízállásnál. A folyó felmelegedése a keveredéstől függ: a csúszkás számítás teljes átkeveredést feltételez, a kivezetésnél a helyi hőmérséklet ennél nagyobb.", params: [["Hűtés típusa", "friss vizes (átfolyó)"]], links: ["intake", "outfall"] },
    // ---- villamos séma
    grid: { name: "Nagyfeszültségű csatlakozás (kapcsolóállomás)", group: "Hálózati csatlakozás", role: "A blokk a nagyfeszültségű átviteli hálózatra kapcsolóállomáson át csatlakozik, ahol megszakítók és szakaszolók vannak. A teljesítmény kivezetése és a tartalék betáplálás is ide kapcsolódik.", params: [["Feszültségszint", "jellemzően kb. 120–400 kV", BASIS]], links: ["blocktr", "reserve"] },
    blocktr: { name: "Blokktranszformátor", group: "Hálózati csatlakozás", role: "A generátor kb. 15 kV-os feszültségét a hálózat feszültségére emeli. Olajhűtésű, névleges teljesítménye a generátoréhoz igazodik. Védelme: differenciálvédelem, Buchholz-relé, olajszint- és hőmérséklet-figyelés.", params: [["Áttétel", "kb. 15 kV / 120–400 kV", BASIS]], links: ["grid", "gcb", "prot"] },
    gcb: { name: "Generátor-megszakító", group: "Generátorkör", role: "A generátor és a blokktranszformátor között a nagy megszakítóképességű megszakító. Zárt állásban a generátor a hálózatra dolgozik. Nyitott állásban a generátor az üzemi transzformátoron át a saját segédüzemét tudja ellátni, a hálózatról pedig leválasztott. Álló blokknál a segédüzem a blokktranszformátoron és a zárt megszakítón át kapja a villamos energiát a hálózatról.", params: [["Feladat", "szinkronozás, leválasztás, zárlati megszakítás"]], links: ["blocktr", "gen_el", "auxtr"] },
    gen_el: { name: "Turbógenerátor – villamos oldal", group: "Generátorkör", role: "Háromfázisú szinkrongenerátor, kapocsfeszültsége kb. 15 kV. A gerjesztést a gerjesztőgép adja, az automatikus feszültségszabályozó (AVR) a kapocsfeszültséget és a meddőteljesítményt tartja. A generátor a villamosenergia-rendszer frekvenciájához szinkron fordulatszámon forog, a forgó tömege a rendszer tehetetlenségét növeli.", params: [["Kapocsfeszültség", "kb. 15 kV", BASIS], ["Gerjesztés", "egyenáramú, a forgórészen; az AVR szabályozza"]], links: ["tgen", "gcb", "prot"] },
    auxtr: { name: "Üzemi (segédüzemi) transzformátor", group: "Segédüzem", role: "A generátor feszültségéről a 6 kV-os üzemi gyűjtősínre transzformál. Üzem közben a generátorról, álló blokknál a hálózatról kap betáplálást. Kiesése esetén a tartalék betáplálás veszi át a terhelést.", params: [["Szekunder feszültség", "kb. 6 kV", BASIS]], links: ["gcb", "mv6", "reserve"] },
    mv6: { name: "6 kV-os üzemi gyűjtősín", group: "Segédüzem", role: "Az üzemi gyűjtősínekről táplálják a nagy motorokat és a kisfeszültségű transzformátorokat. A betáplálások (üzemi, tartalék) között automatika kapcsol át, hogy a szivattyúk ellátása ne szakadjon meg. A sín zárlati teherbírását és a motorindítások okozta feszültségesést méretezéskor vizsgálni kell.", params: [["Feszültség", "kb. 6 kV", BASIS], ["Szakaszolás", "több sín, automatikus tartalék-átkapcsolással"]], links: ["auxtr", "reserve", "motors", "safebus"] },
    motors: { name: "Nagy motorok (szivattyúk)", group: "Segédüzem", role: "A főkeringtető, a táp-, a kondenzátum- és a hűtővíz-szivattyúk háromfázisú motorjai a 6 kV-os sínről indulnak. Indításuk nagy indítóárammal jár, ezért a feszültségesést vizsgálni kell. A főkeringtető szivattyú motorjának lendkereke a leállítás első másodperceiben fenntartja a hűtőközeg áramlását.", params: [["Teljesítmény", "MW nagyságrend motoronként", BASIS]], links: ["mv6", "mcp", "fwpump", "cwpump", "condpump"] },
    reserve: { name: "Tartalék betáplálás", group: "Segédüzem", role: "A blokktranszformátoroktól független, külön tartalék transzformátor táplálja a 6 kV-os sínt, ha az üzemi transzformátor kiesik. Az automatika tized-másodpercek alatt kapcsol át. A betáplálás függetlensége a külső hálózati ellátás megbízhatósága szempontjából fontos.", params: [["Átkapcsolás", "automatikus, gyors"]], links: ["grid", "mv6", "auxtr"] },
    safebus: { name: "Biztonsági gyűjtősín", group: "Biztonsági villamos ellátás", role: "A biztonsági szivattyúkat és szerelvényeket csoportonként külön gyűjtősínek táplálják. A csoportok fizikailag és villamosan is függetlenek, így egy hiba nem érinti mindet. Normál üzemben az üzemi sínről kapnak betáplálást, a feszültség megszűnésekor a dízelgenerátor automatikusan indul, és a sínre kapcsol.", params: [["Csoportok", "jellemzően három független csoport", BASIS]], links: ["mv6", "dg", "ecc", "dcups"] },
    dg: { name: "Dízelgenerátor", group: "Biztonsági villamos ellátás", role: "Gyorsan induló, dízelmotoros szinkrongenerátor, csoportonként egy. A teljes feszültségkiesésnél (blackout) az automatika elindítja, és a biztonsági sínre kapcsolja. A terheket lépcsőzetesen veszi fel, mert a motorok indítása nagy terhelést jelent.", params: [["Indulás", "másodpercektől néhány tíz másodpercig", BASIS], ["Üzemanyag", "helyi tartályban, órákra-napokra elegendő", BASIS]], links: ["safebus", "ecc"] },
    dcups: { name: "Akkumulátoros egyenáramú és megszakításmentes ellátás", group: "Biztonsági villamos ellátás", role: "Az akkumulátortelep, az egyenirányító és az inverter az irányítástechnikát, a védelmeket és a szelepek vezérlését akkor is ellátja, amikor minden váltakozó feszültségű betáplálás kiesik. A kapacitás a dízelgenerátor indulásáig, illetve annál hosszabb ideig elegendő.", params: [["Üzemidő akkumulátorról", "órák nagyságrendje", BASIS]], links: ["safebus"] },
    prot: { name: "Generátor- és transzformátorvédelem", group: "Védelem", role: "Differenciálvédelem (87G, 87T), állórész földzárlat-védelem (64G), gerjesztéskiesés-védelem (40), visszwatt-védelem (32), kiegyensúlyozatlan terhelés (46), túlfeszültség (59), frekvencia (81), Buchholz-relé a transzformátoron. A kioldás a generátor-megszakítót, a gerjesztést és a turbina gyorszáró szelepét működteti.", params: [["Kioldás", "generátor-megszakító, gerjesztés, turbina gyorszáró"]], links: ["gcb", "blocktr", "gen_el"] }
  };

  function rot(x, y, deg, inner) { return '<g transform="rotate(' + deg + " " + x + " " + y + ')">' + inner + "</g>"; }

  // ---- 1. nézet: primer kör és hermetikus tér
  function nucPrim() {
    var s = "", y, i;
    s += PART("hermetic", [14, 24, 712, 556], R(20, 30, 700, 540, "pl-bound", 16) + T(36, 52, "hermetikus tér (visszatartó határ)", "mu xs", "start"), "bound");
    // reaktor
    s += PART("reactor", [102, 180, 118, 316], R(110, 190, 90, 290, "pl-eq", 16) + R(104, 184, 102, 10, "pl-eq2", 3) + R(200, 232, 16, 16, "pl-eq2") + R(200, 432, 16, 16, "pl-eq2") + T(155, 508, "reaktortartály", "mu xs"), "prim");
    s += PIPE([[216, 440], [120, 440], [120, 466], [155, 466], [155, 412]], "primc", { w: 6, layer: "prim" }) + PIPE([[155, 318], [155, 242], [216, 240]], "primh", { w: 6, layer: "prim" });
    s += PART("rods", [96, 134, 112, 190], R(122, 138, 66, 46, "pl-eq2", 4) + T(155, 165, "hajtások", "mu xs") + LN([[134, 184], [134, 350]]) + LN([[176, 184], [176, 350]]) + T(100, 232, "szabályozó", "mu xs", "end") + T(100, 244, "kazetták", "mu xs", "end") + LN([[104, 238], [128, 238]], "pl-thin"), "prim");
    var fr = ""; for (i = 0; i < 5; i++) fr += LN([[134 + i * 10, 328], [134 + i * 10, 402]], "pl-thin");
    s += PART("core", [122, 318, 66, 96], R(126, 320, 58, 90, "pl-eq2", 3) + fr + T(212, 366, "zóna", "mu xs", "start") + LN([[208, 362], [186, 362]], "pl-thin"), "prim");
    // 1. hurok: forró ág, gőzfejlesztő, hideg ág, főkeringtető szivattyú
    s += R(350, 110, 230, 62, "pl-ghost", 31) + R(360, 120, 230, 62, "pl-ghost", 31);
    s += PART("hotleg", [208, 122, 142, 128], PIPE([[216, 240], [270, 240], [270, 130], [340, 130]], "primh", { layer: "prim" }) + T(280, 234, "forró ág", "mu xs", "start"), "prim");
    s += PART("gv", [254, 172, 32, 40], vvalve(270, 190, 9) + T(290, 196, "főzárszerelvény", "mu xs", "start"), "prim");
    var rows = ""; [116, 131, 146].forEach(function (yy) { rows += PIPE([[348, yy], [455, yy]], "primh", { w: 4, layer: "prim" }) + PIPE([[455, yy], [562, yy]], "primc", { w: 4, layer: "prim" }); });
    s += PART("sg", [334, 82, 266, 100], R(340, 100, 230, 62, "pl-eq", 31) + R(348, 134, 214, 22, "pl-water", 11) + rows + LN([[348, 110], [348, 152]], "pl-thick") + LN([[562, 110], [562, 152]], "pl-thick") + T(340, 92, "1. hurok gőzfejlesztője", "mu xs", "start"), "prim sec");
    s += T(455, 200, "× 6 hurok (egy látható)", "mu xs");
    s += PIPE([[480, 100], [480, 52], [770, 52]], "steam", { w: 8, layer: "sec" }) + PIPE([[770, 74], [520, 74], [520, 100]], "water", { w: 8, layer: "sec" }) + G("sec", SYM.valve(680, 52, 8));
    s += G("sec", T(776, 56, "főgőz a turbinához", "mu xs", "start") + T(776, 78, "tápvíz a turbinacsarnokból", "mu xs", "start"));
    s += PART("coldleg", [598, 122, 44, 332], PIPE([[570, 131], [620, 131], [620, 320]], "primc", { layer: "prim" }) + PIPE([[620, 352], [620, 440], [216, 440]], "primc", { layer: "prim" }) + vvalve(620, 400, 9) + T(612, 404, "főzárszerelvény", "mu xs", "end") + T(612, 232, "hideg ág", "mu xs", "end"), "prim");
    s += PART("mcp", [548, 314, 92, 66], R(566, 322, 36, 26, "pl-sym") + T(584, 339, "M", "b") + SYM.pump(620, 335, 14) + T(612, 366, "főkeringtető", "mu xs", "end") + T(612, 378, "szivattyú", "mu xs", "end"), "prim");
    // térfogatkiegyenlítő
    s += PIPE([[270, 240], [270, 410], [428, 410], [428, 390]], "primh", { w: 6, layer: "prim" }) + PIPE([[620, 215], [428, 215], [428, 240]], "primc", { w: 5, layer: "prim" });
    s += PART("pzr", [396, 232, 64, 164], R(400, 240, 56, 150, "pl-eq", 22) + R(404, 300, 48, 86, "pl-water2", 14) + '<path class="pl-line" d="M412 372 l8 -9 l8 9 l8 -9 l8 9"/>' + T(428, 278, "gőz", "mu xs") + T(428, 338, "víz", "mu xs") + T(466, 330, "térfogat-", "mu xs", "start") + T(466, 342, "kiegyenlítő", "mu xs", "start"), "prim");
    // buborékoltató kondenzátor, biztonsági szelepek vezetéke
    s += PIPE([[456, 262], [656, 262]], "steam", { w: 4, layer: "safety" });
    s += PART("bubbler", [650, 194, 68, 360], R(656, 200, 56, 320, "pl-eq2", 8) + R(660, 380, 48, 136, "pl-water2") + '<g class="ex-bob"><circle class="pl-sym" cx="676" cy="430" r="3"/><circle class="pl-sym" cx="692" cy="452" r="3"/><circle class="pl-sym" cx="680" cy="476" r="3"/><circle class="pl-sym" cx="696" cy="414" r="3"/></g>' + T(678, 536, "buborékoltató", "mu xs") + T(678, 548, "kondenzátor", "mu xs"), "safety");
    // hidroakkumulátorok
    s += PART("ecc", [244, 436, 202, 126], R(250, 478, 46, 74, "pl-eq", 12) + R(254, 502, 38, 46, "pl-water2", 8) + T(273, 494, "N₂", "mu xs") + R(310, 478, 46, 74, "pl-eq", 12) + R(314, 502, 38, 46, "pl-water2", 8) + T(333, 494, "N₂", "mu xs") + LN([[273, 478], [273, 440]], "pl-thin") + LN([[333, 478], [333, 440]], "pl-thin") + T(366, 516, "hidro-", "mu xs", "start") + T(366, 528, "akkumulátorok", "mu xs", "start"), "safety");
    // jellemző értékek
    s += R(745, 110, 240, 150, "pl-eq", 8) + T(757, 130, "JELLEMZŐ ÉRTÉKEK", "mu xs", "start") + T(757, 152, "primer nyomás: kb. 12,3 MPa", "mu xs", "start") + T(757, 170, "hűtőközeg be/ki: kb. 267/297 °C", "mu xs", "start") + T(757, 188, "gőz: telített, kb. 4,4–4,7 MPa", "mu xs", "start") + T(757, 206, "hurkok száma: 6 (egy látható)", "mu xs", "start") + T(757, 232, "VVER-440 típus, nagyságrend,", "mu xs", "start") + T(757, 244, "nem egy konkrét blokk adata", "mu xs", "start");
    return s;
  }

  // ---- 2. nézet: szekunder kör és hűtés
  function nucSec() {
    var s = "", i, bl = "";
    s += R(0, 530, 1000, 70, "pl-water") + LN([[0, 530], [1000, 530]], "pl-thin");
    s += PART("river", [0, 532, 1000, 66], PIPE([[10, 566], [990, 566]], "river", { secs: 5, w: 14 }) + T(20, 552, "folyó (átfolyó hűtés: a folyó adja a hűtővizet, és fogadja a hulladékhőt)", "mu xs", "start"), "river");
    s += G("mech", LN([[236, 110], [674, 110]], "pl-thick"));
    // gőzfejlesztő és főgőz
    s += PIPE([[75, 80], [75, 50], [236, 50], [236, 110], [250, 110]], "steam", { w: 8 });
    s += PART("sg", [36, 76, 120, 96], R(40, 80, 110, 66, "pl-eq", 33) + R(46, 112, 98, 28, "pl-water", 14) + SYM.tubes(54, 116, 84, 26, 6) + T(95, 164, "gőzfejlesztő", "mu xs"), "steam water");
    s += PART("steamline", [56, 32, 196, 36], SYM.valve(115, 50, 8) + SYM.valve(175, 50, 8) + T(145, 42, "főgőzvezeték", "mu xs"), "steam");
    // turbina
    for (i = 0; i < 5; i++) bl += LN([[262 + i * 13, 110 - 8 - i * 3], [262 + i * 13, 110 + 8 + i * 3]], "pl-thin");
    s += PIPE([[322, 140], [322, 190], [350, 190]], "steam", { w: 7 }) + PIPE([[450, 190], [480, 190], [480, 60], [560, 60], [560, 94]], "steam", { w: 7 }) + PIPE([[508, 142], [508, 250]], "steam", { w: 7 }) + PIPE([[612, 142], [612, 250]], "steam", { w: 7 });
    s += PART("hpt", [244, 70, 92, 104], POLY([[250, 96], [330, 76], [330, 144], [250, 124]], "pl-eq2") + bl + T(312, 160, "nagynyomású turbina", "mu xs", "end"), "steam mech");
    s += PART("msr", [310, 164, 172, 76], R(350, 170, 100, 40, "pl-eq", 20) + SYM.tubes(356, 174, 88, 32, 6) + T(400, 226, "nedvesgőz-leválasztó és túlhevítő", "mu xs"), "steam");
    s += PART("lpt", [494, 72, 132, 112], POLY([[500, 78], [560, 96], [560, 124], [500, 142]], "pl-eq2") + POLY([[620, 78], [560, 96], [560, 124], [620, 142]], "pl-eq2") + T(560, 166, "kisnyomású turbina", "mu xs") + T(560, 178, "(kétáramú)", "mu xs"), "steam mech");
    s += PART("tgen", [660, 76, 84, 100], SYM.gen(700, 110, 26, "G") + T(700, 152, "turbógenerátor", "mu xs") + T(700, 164, "(2 db blokkonként)", "mu xs"), "mech el");
    s += WIRE([[726, 110], [800, 110]], "", "el") + G("el", '<path class="pl-arr" d="M806 110 l-10 -5 v10 z"/>' + T(814, 106, "villamos kivezetés", "mu xs", "start") + T(814, 120, "(villamos nézet)", "mu xs", "start"));
    // kondenzátor és hűtővíz
    s += PART("cond", [440, 246, 204, 84], R(480, 250, 160, 62, "pl-eq", 6) + R(540, 312, 60, 14, "pl-water2") + T(472, 300, "kondenzátor", "mu xs", "end"), "steam cool water");
    s += PIPE([[700, 545], [700, 296], [490, 296], [490, 283]], "cool", { w: 7, layer: "cool" }) + PIPE([[490, 283], [490, 270], [860, 270], [860, 545]], "dhs", { w: 7, layer: "cool" });
    s += G("cool", T(708, 336, "hideg hűtővíz", "mu xs", "start") + T(868, 330, "felmelegedett", "mu xs", "start") + T(868, 342, "hűtővíz", "mu xs", "start"));
    s += PART("cwpump", [680, 410, 126, 40], rot(700, 430, -90, SYM.pump(700, 430, 13)) + T(718, 434, "hűtővíz-szivattyú", "mu xs", "start"), "cool");
    s += PART("intake", [596, 494, 130, 38], R(682, 500, 36, 26, "pl-eq") + LN([[690, 504], [690, 522], [698, 504], [698, 522], [706, 504], [706, 522]], "pl-thin") + T(676, 516, "vízkivételi mű", "mu xs", "end"), "cool river");
    s += PART("outfall", [838, 494, 138, 38], R(844, 500, 32, 26, "pl-eq") + T(882, 516, "melegvíz-kivezetés", "mu xs", "start"), "cool river");
    // kondenzátum- és tápvízút (jobbról balra)
    s += PIPE([[570, 326], [570, 360]], "water", { w: 6 }) + PIPE([[558, 372], [370, 372]], "water", { w: 6 }) + PIPE([[250, 372], [222, 372]], "water", { w: 6 }) + PIPE([[198, 372], [30, 372], [30, 120], [40, 120]], "water", { w: 6 });
    s += PIPE([[450, 322], [450, 350]], "steam", { w: 5 }) + PIPE([[315, 322], [315, 334]], "steam", { w: 5 }) + PIPE([[100, 322], [100, 350]], "steam", { w: 5 }) + T(206, 312, "elvételes gőz a turbinákból", "mu xs");
    s += PART("lph", [390, 346, 124, 80], R(400, 350, 100, 44, "pl-eq", 8) + SYM.tubes(404, 354, 92, 36, 5) + T(450, 414, "kisnyomású", "mu xs") + T(450, 426, "előmelegítők", "mu xs"), "water steam");
    s += PART("deaer", [246, 326, 130, 104], R(250, 348, 120, 48, "pl-eq", 22) + R(254, 368, 112, 24, "pl-water", 10) + R(298, 334, 34, 14, "pl-eq", 3) + T(310, 414, "tápvíztartály,", "mu xs") + T(310, 426, "gáztalanító", "mu xs"), "water steam");
    s += PART("hph", [56, 346, 90, 88], R(60, 350, 80, 44, "pl-eq", 8) + SYM.tubes(64, 354, 72, 36, 4) + T(100, 414, "nagynyomású", "mu xs") + T(100, 426, "előmelegítő", "mu xs"), "water steam");
    s += PART("condpump", [546, 350, 52, 52], rot(570, 372, 180, SYM.pump(570, 372, 12)) + T(570, 398, "kondenzátum-", "mu xs") + T(570, 410, "szivattyú", "mu xs"), "water");
    s += PART("fwpump", [180, 354, 60, 66], rot(210, 372, 180, SYM.pump(210, 372, 12)) + T(210, 398, "tápszivattyú", "mu xs"), "water");
    return s;
  }

  // ---- 3. nézet: villamos séma
  function nbay(bx, first, label) {
    var pv = function (id, box, inner, layers) { return first ? PART(id, box, inner, layers) : G(layers, inner); };
    var s = T(bx + 10, 70, label, "mu xs", "start");
    s += G("hv", WIRE([[bx, 50], [bx, 79]], "", "hv") + SYM.breaker(bx, 86) + WIRE([[bx, 93], [bx, 126]], "", "hv"));
    s += pv("blocktr", [bx - 26, 124, 160, 54], SYM.trafo(bx, 152, 15) + T(bx + 24, 154, "blokktranszformátor", "mu xs", "start"), "hv");
    s += WIRE([[bx, 175], [bx, 215]], "", "gen");
    s += pv("gcb", [bx - 14, 206, 160, 32], SYM.breaker(bx, 222) + T(bx + 18, 226, "generátor-megszakító", "mu xs", "start"), "gen");
    s += WIRE([[bx, 229], [bx, 274]], "", "gen") + G("gen", '<circle class="pl-dot" cx="' + bx + '" cy="262" r="3.5"/>');
    s += pv("gen_el", [bx - 112, 272, 144, 86], SYM.gen(bx, 300, 26, "G") + T(bx, 340, "turbógenerátor", "mu xs") + T(bx, 352, "kb. 15 kV", "mu xs") + R(bx - 110, 284, 58, 32, "pl-eq", 4) + T(bx - 81, 298, "gerjesztés", "mu xs") + T(bx - 81, 310, "AVR", "mu xs") + WIRE([[bx - 52, 300], [bx - 26, 300]], "pl-dash", "gen"), "gen");
    s += pv("prot", [bx - 104, 198, 66, 46], R(bx - 100, 204, 56, 34, "pl-eq", 4) + T(bx - 72, 218, "védelmi", "mu xs") + T(bx - 72, 230, "relék", "mu xs") + WIRE([[bx - 44, 221], [bx - 15, 221]], "pl-dash", "prot") + WIRE([[bx - 72, 204], [bx - 72, 152], [bx - 26, 152]], "pl-dash", "prot"), "prot");
    s += WIRE([[bx, 262], [bx + 70, 262], [bx + 70, 277]], "", "gen");
    s += pv("auxtr", [bx + 50, 274, 100, 50], SYM.trafo(bx + 70, 298, 13) + T(bx + 90, 296, "üzemi", "mu xs", "start") + T(bx + 90, 308, "transzformátor", "mu xs", "start"), "mv");
    s += G("mv", WIRE([[bx + 70, 320], [bx + 70, 342]], "pl-mv", "mv") + SYM.breaker(bx + 70, 349) + WIRE([[bx + 70, 356], [bx + 70, 370]], "pl-mv", "mv"));
    return s;
  }
  function nucEl() {
    var s = "", xs = [200, 305, 410, 515], lb = [["főkeringtető", "szivattyú (6 db)"], ["tápszivattyú", ""], ["kondenzátum-", "szivattyú"], ["hűtővíz-", "szivattyú"]], ms = "";
    s += P.bus(120, 50, 880, "hv") + PART("grid", [110, 32, 780, 30], T(128, 42, "nagyfeszültségű csatlakozás (kb. 120–400 kV)", "mu xs", "start"), "hv");
    s += P.bus(160, 370, 860, "mv", "pl-mv") + PART("mv6", [150, 360, 700, 22], T(640, 362, "6 kV-os üzemi gyűjtősín", "mu xs", "start"), "mv");
    s += nbay(240, true, "1. turbógenerátor ága") + nbay(520, false, "2. turbógenerátor ága");
    // tartalék betáplálás
    s += G("hv", WIRE([[780, 50], [780, 79]], "", "hv") + SYM.breaker(780, 86) + WIRE([[780, 93], [780, 126]], "", "hv"));
    s += PART("reserve", [750, 72, 140, 282], SYM.trafo(780, 152, 15) + T(804, 150, "tartalék", "mu xs", "start") + T(804, 162, "transzformátor", "mu xs", "start") + WIRE([[780, 175], [780, 342]], "pl-mv", "mv") + SYM.breaker(780, 349) + WIRE([[780, 356], [780, 370]], "pl-mv", "mv"), "hv mv");
    // nagy motorok
    xs.forEach(function (x, k) { ms += WIRE([[x, 370], [x, 392]], "pl-mv", "mv") + SYM.breaker(x, 399) + WIRE([[x, 406], [x, 419]], "pl-mv", "mv") + SYM.motor(x, 432, 13) + T(x, 462, lb[k][0], "mu xs") + (lb[k][1] ? T(x, 474, lb[k][1], "mu xs") : ""); });
    s += PART("motors", [150, 384, 420, 100], ms, "mv");
    // biztonsági ellátás
    s += P.bus(590, 450, 810, "safety", "pl-lv");
    s += PART("safebus", [586, 392, 184, 172], WIRE([[610, 370], [610, 398]], "pl-lvw", "safety") + SYM.breaker(610, 405) + WIRE([[610, 412], [610, 450]], "pl-lvw", "safety") + WIRE([[680, 450], [680, 498]], "pl-lvw", "safety") + SYM.motor(680, 510, 12) + WIRE([[740, 450], [740, 498]], "pl-lvw", "safety") + SYM.motor(740, 510, 12) + T(690, 540, "biztonsági szivattyúk,", "mu xs") + T(690, 552, "szelepek (csoportonként)", "mu xs") + T(640, 442, "biztonsági sín", "mu xs", "start"), "safety");
    s += PART("dg", [766, 484, 70, 94], WIRE([[800, 450], [800, 480]], "pl-lvw", "safety") + SYM.breaker(800, 487) + WIRE([[800, 494], [800, 500]], "pl-lvw", "safety") + SYM.gen(800, 522, 22, "DG") + T(800, 566, "dízelgenerátor", "mu xs"), "safety");
    s += PART("dcups", [862, 434, 126, 142], WIRE([[810, 450], [868, 460]], "pl-dcw", "dc") + R(868, 440, 100, 44, "pl-eq", 6) + T(918, 458, "egyenirányító,", "mu xs") + T(918, 470, "inverter", "mu xs") + WIRE([[918, 484], [918, 504]], "pl-dcw", "dc") + R(880, 504, 76, 32, "pl-eq2", 4) + T(918, 524, "akkumulátor", "mu xs") + T(918, 554, "egyenáramú,", "mu xs") + T(918, 566, "megszakításmentes", "mu xs") + T(918, 578, "ellátás", "mu xs"), "dc");
    return s;
  }

  SC.nuclear = {
    id: "nuclear", title: "Atomerőmű – részletes séma (VVER-440 típusú, nyomottvizes blokk elve)",
    lead: "Reaktor, hurkok, gőzfejlesztő, turbina, kondenzátor és folyóvizes hűtés, valamint a villamos kivezetés és a biztonsági villamos ellátás. Kattints egy elemre az adatlapjáért; három nézet közül választhatsz. A csúszkákkal a blokk teljesítményét, a hűtővizet és a folyót állíthatod.",
    viewBox: "0 0 1000 600",
    alt: "Nyomottvizes atomerőművi blokk részletes rajza kattintható elemekkel: reaktor, szabályozó kazetták, forró és hideg ág, gőzfejlesztő, főkeringtető szivattyú, térfogatkiegyenlítő, buborékoltató kondenzátor, turbina, kondenzátor, hűtővíz, folyó, villamos kivezetés, dízelgenerátor",
    variants: [{ id: "prim", label: "Primer kör és hermetikus tér" }, { id: "sec", label: "Szekunder kör és hűtés" }, { id: "el", label: "Villamos séma" }],
    layers: function (v) {
      if (v === "sec") return [{ id: "steam", label: "Gőz", color: "var(--c2)" }, { id: "water", label: "Kondenzátum és tápvíz", color: "var(--c1)" }, { id: "cool", label: "Hűtővíz", color: "var(--c3)" }, { id: "river", label: "Folyó", color: "var(--c1)" }, { id: "mech", label: "Turbina–generátor tengely", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--c6)" }];
      if (v === "el") return [{ id: "hv", label: "Nagyfeszültség", color: "var(--c6)" }, { id: "gen", label: "Generátorfeszültség", color: "var(--c6)" }, { id: "mv", label: "6 kV üzemi segédüzem", color: "var(--c7)" }, { id: "safety", label: "Biztonsági ellátás", color: "var(--c4)" }, { id: "dc", label: "Egyenáramú ellátás", color: "var(--c5)" }, { id: "prot", label: "Védelem", color: "var(--ink2)" }];
      return [{ id: "prim", label: "Primer kör (hűtőközeg)", color: "var(--c8)" }, { id: "sec", label: "Gőz és tápvíz", color: "var(--c2)" }, { id: "safety", label: "Biztonsági rendszerek", color: "var(--c4)" }, { id: "bound", label: "Hermetikus határ", color: "var(--ink2)" }];
    },
    parts: NUC_PARTS,
    controls: [{ id: "pct", label: "Blokk hőteljesítménye (a névleges százaléka)", min: 30, max: 100, step: 5, value: 100, unit: "%" }, { id: "Qc", label: "Hűtővíz-vízhozam a kondenzátoron", min: 10, max: 40, step: 1, value: 25, unit: "m³/s" }, { id: "Tr", label: "A folyó hőmérséklete a vízkivételnél", min: 2, max: 28, step: 1, value: 14, unit: "°C" }, { id: "Qr", label: "A folyó vízhozama", min: 500, max: 3000, step: 100, value: 1500, unit: "m³/s" }],
    scene: function (vals, v) { return v === "sec" ? nucSec() : v === "el" ? nucEl() : nucPrim(); },
    calc: function (vals) {
      var r = SC.physics.nuclear(vals.pct, vals.Qc, vals.Tr, vals.Qr), mw = function (x) { return nf(x, 0) + " MW"; };
      return {
        rows: [["Reaktor hőteljesítménye", mw(r.th)], ["Villamos teljesítmény (bruttó)", mw(r.el)], ["A kondenzátorban elvezetett hő", mw(r.waste)], ["A hűtővíz felmelegedése a kondenzátoron", nf(r.dTc, 1) + " K"], ["A hűtővíz hőmérséklete a kivezetésnél", nf(r.tOut, 1) + " °C"], ["A folyó átlagos felmelegedése teljes átkeveredés esetén", nf(r.dTr, 2) + " K"]],
        formula: "P<sub>el</sub> = η · P<sub>th</sub>;  P<sub>hulladék</sub> = P<sub>th</sub> − P<sub>el</sub>;  ΔT = P<sub>hulladék</sub> / (ρ · c · Q)  (ρ = 1000 kg/m³, c = 4186 J/(kg·K))",
        assume: "Feltevések (nagyságrendek, nem egy konkrét blokk adatai): a névleges hőteljesítmény kb. 1400 MW, a bruttó hatásfok 32 %. A hulladékhő teljes egészében a kondenzátorban távozik a hűtővízbe. A folyó felmelegedése teljes átkeveredésre vonatkozik: a kivezetésnél a helyi hőmérséklet ennél nagyobb. A hatósági korlátokat nem vettük figyelembe."
      };
    },
    intro: "Három nézet: a primer kör és a hermetikus tér, a szekunder kör a folyóvizes hűtéssel, és a villamos séma a generátortól a biztonsági ellátásig. A felső chipekkel közeg szerint szűrhetsz. Az elemek jellemző értékei nagyságrendek, nem egy konkrét blokk adatai.",
    note: "Elvi séma, nem egy konkrét erőmű pontos rajza. A VVER-440 típusú blokknak hat hurka és két turbógenerátora van, az ábrán mindkettőből egy látható. A biztonsági rendszerek (zónahűtés, villamos ellátás) részletei egyszerűsítettek. A jellemző értékek nagyságrendek, a csúszkás számítás szemléltető."
  };

  SC.order = ["ccgt", "hydro", "nuclear"];
  root.GFPlantScenes = SC;
  if (typeof module !== "undefined" && module.exports) module.exports = SC;
})(typeof window !== "undefined" ? window : globalThis);
