/* GridFlow – szélerőmű: részletes, kattintható séma két nézettel (turbina és szélpark).
   Turbina: gondolametszet (rotor, lapátszögállítás, főcsapágy, hajtómű, fék, generátor, konverter, transzformátor, torony, azimutállítás, érzékelő),
   a teljesítménygörbe élő ponttal. Szélpark: a gépek egymás szélárnyékában (Jensen-féle nyomvonalmodell), gyűjtőhálózat, alállomás.
   Fizika: P = ½·ρ·A·v³·c_p, a névleges szélsebesség a névleges teljesítményből következik, a rotor fordulatszáma változó (λ ≈ 8, korlátokkal),
   a lapátszög a névleges szélsebesség fölött tartja a teljesítményt. A számítások szemléltetők, a feltevések az ábra alatt olvashatók.
   A jelenetek tiszta függvények (tests/test_gfplant.js ellenőrzi őket). */
(function (root) {
  "use strict";
  var P = root.GFPlant || (typeof require !== "undefined" ? require("./gfplant.js") : null);
  var SC = root.GFPlantScenes;
  if (!P || !SC) return;
  var T = P.t, PIPE = P.pipe, PART = P.part, SYM = P.sym, R = P.rect, POLY = P.poly, LN = P.line, WIRE = P.wire, G = P.g, nf = P.nf;
  var J = "jellemző";

  // ============================================================ FIZIKA
  var RHO = 1.225, CP = 0.42, VCI = 3, VCO = 25, LAM = 8, KW = 0.05;   // CP: a rotor és a villamos lánc együttes hatásfoka (c_p · η)
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  // Egy turbina: v (m/s az agymagasságban), Pn (MW), D (m)
  SC.physics = SC.physics || {};
  SC.physics.windTurbine = function (v, Pn, D) {
    v = Math.max(0, +v); var A = Math.PI * D * D / 4, avail = 0.5 * RHO * A * v * v * v / 1e6;
    var vr = clamp(Math.cbrt(2 * Pn * 1e6 / (RHO * A * CP)), VCI + 1, VCO - 1);
    var rpmR = 60 * LAM * vr / (Math.PI * D), rpmMin = 0.55 * rpmR;
    var off = v < VCI || v >= VCO, el = off ? 0 : Math.min(Pn, avail * CP);
    var rpm = off ? 0 : clamp(60 * LAM * v / (Math.PI * D), rpmMin, rpmR);
    var pitch = (!off && v > vr) ? 26 * Math.sqrt(Math.max(0, 1 - Math.pow(vr / v, 3))) : 0;
    var region = v < VCI ? "áll (a bekapcsolási sebesség alatt)" : v < vr ? "résztelhelés: a teljesítmény a szél köbével nő" : v < VCO ? "névleges teljesítmény: a lapátszög tartja" : "leállt (a lekapcsolási sebesség fölött)";
    var ct = off ? 0 : (v <= vr ? 0.8 : 0.8 * Math.pow(vr / v, 2));
    return { avail: avail, el: el, cp: avail > 0 && !off ? el / avail : 0, rpm: rpm, lambda: rpm > 0 && v > 0 ? Math.PI * D * rpm / 60 / v : 0, pitch: pitch, vr: vr, rpmR: rpmR, region: region, ct: ct, off: off, tip: Math.PI * D * rpm / 60 };
  };
  // Szélpark: 4 oszlop × 3 sor, a gépek távolsága s (rotorátmérőben); a szél a dir irányból fúj (° az északtól, órajárás szerint).
  var COLS = 4, ROWS = 3;
  SC.physics.windFlow = function (dir) { var a = dir * Math.PI / 180; return [-Math.sin(a), Math.cos(a)]; };   // a szél haladási iránya (kelet = +x, dél = +y, képernyő szerint)
  SC.physics.windPark = function (v, dir, s, Pn, D) {
    var u = SC.physics.windFlow(dir), ts = [], i, j;
    for (j = 0; j < ROWS; j++) for (i = 0; i < COLS; i++) ts.push({ i: i, j: j, x: (i - (COLS - 1) / 2) * s, y: (j - (ROWS - 1) / 2) * s * 0.8, v: v, def: 0, el: 0, ct: 0 });
    var order = ts.slice().sort(function (a, b) { return (a.x * u[0] + a.y * u[1]) - (b.x * u[0] + b.y * u[1]); });
    order.forEach(function (t, k) {
      var sum = 0;
      for (var m = 0; m < k; m++) {
        var o = order[m], rx = t.x - o.x, ry = t.y - o.y, dx = rx * u[0] + ry * u[1], dy = Math.abs(rx * u[1] - ry * u[0]);
        if (dx < 0.2 || o.ct <= 0) continue;
        var rw = 0.5 + KW * dx, f = clamp((rw + 0.5 - dy) / 1, 0, 1);
        var d = (1 - Math.sqrt(1 - Math.min(0.95, o.ct))) / Math.pow(1 + 2 * KW * dx, 2) * f;
        sum += d * d;
      }
      t.def = Math.min(0.9, Math.sqrt(sum)); t.v = v * (1 - t.def);
      var r = SC.physics.windTurbine(t.v, Pn, D); t.el = r.el; t.ct = r.ct;
    });
    var tot = ts.reduce(function (a, t) { return a + t.el; }, 0), ideal = ts.length * SC.physics.windTurbine(v, Pn, D).el;
    return { turbines: ts, total: tot, ideal: ideal, eff: ideal > 0 ? tot / ideal : 1, inWake: ts.filter(function (t) { return t.def > 0.02; }).length, vmin: Math.min.apply(null, ts.map(function (t) { return t.v; })), u: u };
  };

  // ============================================================ ADATLAPOK
  var WP = {
    // ---- turbina
    rotor: { name: "Rotor (lapátok és agy)", group: "Rotor", role: "A lapátok szárnyprofilja a szél mozgási energiájának egy részét forgatónyomatékká alakítja. A rotorkörön áthaladó szél teljesítménye a szélsebesség köbével nő, ezért a szél dupla sebességnél nyolcszoros energiát hordoz. A lapátok üvegszál- vagy szénszál-erősítésű műgyantából készülnek.", params: [["Szélteljesítmény", "P = ½ · ρ · A · v³", "jellemző"], ["Elvi határ (Betz)", "a szél energiájának legfeljebb 59,3 %-a vehető ki", "jellemző"], ["Lapátcsúcs sebessége", "kb. 70–90 m/s, a hangsebesség egynegyede körül", J], ["Rotorátmérő", "1,5–3 MW-os gépeknél kb. 80–130 m", J]], links: ["pitch", "mainshaft", "tower"] },
    pitch: { name: "Lapátszög-állítás (pitch)", group: "Rotor", role: "Az agyban elektromos vagy hidraulikus működtető minden lapátot a saját hossztengelye körül forgat. Névleges szélsebesség fölött a lapátokat kiforgatják a szélből, így a teljesítmény állandó marad; vészleállításkor a lapátok zászlóállásba fordulnak, és a rotor fékeződik. Az állítás az agyban akkumulátorral vagy kondenzátorral is biztosított.", params: [["Állítási tartomány", "kb. 0° (teljes teljesítmény) és kb. 90° (zászlóállás) között", J], ["Állítás sebessége", "néhány fok másodpercenként", J], ["Működés", "résztelhelésnél 0° közelében áll, névleges szél fölött a teljesítményt szabályozza", "jellemző"]], links: ["rotor", "sensor", "brake"] },
    mainshaft: { name: "Főtengely és főcsapágy", group: "Hajtáslánc", role: "A lassú főtengely a rotor nyomatékát a hajtóműhöz viszi, a főcsapágy pedig a rotor súlyát és a szélnyomást veszi fel. A lassú fordulat miatt nagy a nyomaték, ezért a tengely vastag, a csapágy nagy méretű; a csapágykárok az egyik jellemző hibaforrás.", params: [["Fordulatszám", "kb. 9–19 1/min a gép méretétől és a szélsebességtől függően", J], ["Terhelés", "a rotor tolóereje és a súlya a csapágyra hat"]], links: ["rotor", "gearbox"] },
    gearbox: { name: "Hajtómű", group: "Hajtáslánc", role: "A lassú rotorfordulatot a generátornak megfelelő, nagyjából százszoros fordulatszámra gyorsítja. Többfokozatú bolygókerekes és fogaskerekes kivitel, olajkenéssel és hűtéssel. A közvetlen hajtású turbináknál nincs hajtómű, helyette nagy átmérőjű, soksarkú generátor van.", params: [["Áttétel", "kb. 1 : 90–100", J], ["Kimenő fordulat", "kb. 1000–1800 1/min", J], ["Kenés", "olajkör szűrővel és hűtővel"]], links: ["mainshaft", "brake", "generator", "cooling"] },
    brake: { name: "Mechanikus fék", group: "Hajtáslánc", role: "A gyors tengelyen lévő tárcsafék tartja a rotort leállítva szervizeléskor, és vészleállításnál a lapátszög-állítás mellett segít fékezni. A normál leállást a lapátok kiforgatása végzi, a fék ezt egészíti ki.", params: [["Helye", "a hajtómű gyors tengelyén, a generátor előtt"], ["Szerepe", "rögzítő és vészfék; a normál fékezést a lapátszög adja"]], links: ["gearbox", "generator", "pitch"] },
    generator: { name: "Generátor", group: "Generátor és kivezetés", role: "A forgási energiát villamos energiává alakítja. Változó fordulatszámon üzemel: a kettős táplálású aszinkrongép forgórészét a konverter táplálja, a teljes teljesítményű konverteres kivitelnél a generátor kapcsain jelentkező változó frekvenciát a konverter egészen leválasztja a hálózatról. A hálózatba mindkettő 50 Hz-es villamos energiát ad.", params: [["Kapocsfeszültség", "kb. 690 V", J], ["Hűtés", "léghűtés vagy vízhűtés"], ["Típus", "kettős táplálású aszinkron- vagy szinkrongenerátor"]], links: ["gearbox", "converter", "cooling"] },
    converter: { name: "Frekvenciaváltó (konverter)", group: "Generátor és kivezetés", role: "A változó fordulatú generátor villamos energiáját a hálózat 50 Hz-es frekvenciájához és feszültségéhez igazítja. Ez teszi lehetővé a változó fordulatszámú üzemet, és a hálózati szabályzat szerinti meddőteljesítmény-szabályozást, hibán való átvezetést is a konverter adja. A forgó tömeg és a hálózat így nem kapcsolódik közvetlenül össze.", params: [["Feszültség", "kb. 690 V", J], ["Hálózati követelmény", "feszültségletörésen átvezetés, meddőteljesítmény-szabályozás"], ["Elhelyezés", "a torony lábánál vagy a gondolában"]], links: ["generator", "trafo"] },
    trafo: { name: "Transzformátor", group: "Generátor és kivezetés", role: "A turbina kapocsfeszültségét a parkon belüli, középfeszültségű gyűjtőhálózat szintjére emeli. A torony lábánál, külön kisállomásban vagy a gondolában áll. A park gyűjtőhálózata a közös alállomáshoz vezet.", params: [["Áttétel", "kb. 0,69 / 20–35 kV", J], ["Névleges teljesítmény", "a turbina névleges teljesítménye körül", J]], links: ["converter", "collector"] },
    tower: { name: "Torony", group: "Szerkezet", role: "A gondolát a nagyobb magasságban fújó, egyenletesebb szél közelébe emeli, és a kábeleket és a szervizlétrát vagy felvonót is vezeti. A szélsebesség a magassággal nő, a szélprofil nagyjából hatványtörvényt követ; a torony sajátfrekvenciáját úgy méretezik, hogy ne essen egybe a rotor fordulatszámával, ahogy a lapátáthaladás frekvenciájával sem.", params: [["Szélprofil", "v(h) ≈ v₁₀ · (h / 10 m)^α, α ≈ 0,14–0,25 a felszíntől függően", "jellemző"], ["Agymagasság", "kb. 80–140 m", J], ["Anyag", "acél csőtorony, magasabb gépeknél betonelemes alsó rész is"]], links: ["yaw", "rotor", "converter"] },
    yaw: { name: "Azimutállítás (yaw)", group: "Szerkezet", role: "A gondolát a torony csúcsán a szél irányába fordítja: a széliránymérő jelére villanymotorok mozgatják a gondolát fogaskoszorún. A rotor akkor ad legtöbbet, ha merőleges a szélre; a kábelcsavarodást a vezérlő követi, és szükség esetén visszacsévéli a gondolát.", params: [["Pontosság", "a szélirányhoz képest néhány fokos hibán belül tartják", J], ["Fékezés", "a gondolát álló helyzetben mechanikus fék tartja"]], links: ["sensor", "tower"] },
    sensor: { name: "Szélsebesség- és szélirányérzékelő", group: "Szabályozás", role: "A gondola tetején a szélsebességet (ultrahangos vagy kanalas) és a szélirányt méri. A vezérlő ezekből dönt: beindul-e a gép (bekapcsolási sebesség), hogyan álljon a lapátszög, merre forduljon a gondola, és mikor kell vihar miatt leállni. A rotor nyomvonalában mért szél eltér a szabad áramlástól, ezért a gyártó korrekciós görbével számol.", params: [["Bekapcsolási sebesség", "kb. 3 m/s", J], ["Lekapcsolási sebesség", "kb. 25 m/s (10 perces átlag, hiszterézissel)", J]], links: ["pitch", "yaw", "curve"] },
    cooling: { name: "Hűtőrendszer", group: "Szabályozás", role: "A hajtómű, a generátor és a konverter veszteségi hője a gondolát melegítené. Hűtőkörök (olaj, víz–glikol) a gondola tetején lévő léghűtőhöz viszik a hőt. Nagy terhelésnél a veszteség a gép teljesítményének néhány százaléka, ez melegíti a gondola belsejét.", params: [["Veszteség", "a névleges teljesítmény néhány százaléka", J], ["Hűtött elemek", "hajtómű, generátor, konverter"]], links: ["gearbox", "generator", "converter"] },
    curve: { name: "Teljesítménygörbe", group: "Szabályozás", role: "A gép villamos teljesítménye a szélsebesség függvényében. A bekapcsolási sebességtől a névlegesig a teljesítmény a szél köbével nő (a lapátszög 0°, a fordulatszám a szélhez igazodik), a névleges szél fölött a lapátszög tartja állandón, a lekapcsolási sebességnél a gép leáll. A pont az aktuális szélsebességet jelzi.", params: [["Résztelhelés", "P ≈ ½ · ρ · A · v³ · (c_p · η)", "jellemző"], ["Névleges szél", "a névleges teljesítményből következik, a csúszkák szerint", "jellemző"], ["Gyártói görbe", "gépenként mért, ez az ábra szemléltető"]], links: ["rotor", "pitch", "sensor"] },
    // ---- szélpark
    wt: { name: "Turbinák a szélparkban", group: "Szélpark", role: "A gépeket a szélparkban rácsban vagy a domborzathoz igazítva telepítik, a szélirányhoz képest általában 3–5 rotorátmérőnyi oldaltávolsággal és 5–9 átmérőnyi hosszirányú távolsággal. Az egyes gépek alatt a kiszámított villamos teljesítmény látszik; a színük sötétebb, ha a szél lassabb a gépnél. Minden gép a saját szélsebességén dolgozik, nem a szabad szélén.", params: [["Telepítési távolság", "oldalirányban kb. 3–5, hosszirányban kb. 5–9 rotorátmérő", J], ["Gépek száma az ábrán", "12 (4 oszlop × 3 sor), szemléltető elrendezés", "rajz"]], links: ["wake", "collector", "mast"] },
    wake: { name: "Szélárnyék (nyomvonal)", group: "Szélpark", role: "A rotor a szél energiájának egy részét kivonja, ezért mögötte lassabb, turbulensebb szél van; a nyomvonal a távolsággal kúpszerűen tágul és gyengül. A mögötte álló gép kevesebbet termel, és a turbulencia terhelése is nagyobb. A számítás Jensen-féle egyszerű nyomvonalmodell (a nyomvonal tágulása 0,05), a nyomvonalak négyzetes összegzésével.", params: [["Modell", "Jensen (N. O. Jensen), nyomvonal-tágulás k = 0,05 szárazföldön", "jellemző"], ["Sebességhiány", "v hiány = (1 − √(1 − C_t)) / (1 + 2k·x/D)²", "jellemző"], ["Jellemző parkveszteség", "néhány százalék, szélirányonként ennél több is lehet", J]], links: ["wt", "mast"] },
    collector: { name: "Gyűjtőhálózat", group: "Villamos kivezetés", role: "A gépek transzformátorait földkábel köti össze soronként, majd a sorok az alállomás középfeszültségű sínjéhez futnak. A kábelek keresztmetszetét a soron átfolyó legnagyobb teljesítményhez méretezik. A hibás ágat a megszakító leválasztja, a többi sor tovább termel.", params: [["Feszültség", "kb. 20–35 kV", J], ["Kialakítás", "földkábel, soronkénti ág"]], links: ["wt", "substation", "trafo"] },
    substation: { name: "Park-alállomás (transzformátor)", group: "Villamos kivezetés", role: "A park közös transzformátora a gyűjtőhálózat feszültségét a hálózati csatlakozás szintjére emeli (hazánkban 120 kV-os vagy középfeszültségű csatlakozás). Az alállomásban van a védelem, a mérés és a hálózatüzemeltetővel tartott kapcsolat; a csatlakozási ponton mért teljesítmény a park hivatalos termelése.", params: [["Csatlakozás", "középfeszültségű vagy 120 kV-os hálózat, a park méretétől függően", J], ["Mérés", "a csatlakozási pont hatásos és meddőteljesítménye"]], links: ["collector", "comp", "hvline", "scada"] },
    hvline: { name: "Hálózati csatlakozás", group: "Villamos kivezetés", role: "A park a hálózatüzemelő csatlakozási pontján át tápláljon a hálózatba. A termelő nem szabályozhatja szabadon a betáplálást: a rendszerirányító korlátozást is kérhet túlterhelt hálózatnál. A szélerőműnek a hálózati szabályzat szerint feszültség- és meddőteljesítmény-szabályozást is kell adnia.", params: [["Szabályozás", "hatásos teljesítmény korlátozható, meddőteljesítmény szabályozott"], ["Szabályzat", "a hálózati csatlakozási szabályzat és a rendszerirányító előírásai"]], links: ["substation", "scada"] },
    scada: { name: "Park-vezérlő (SCADA)", group: "Szabályozás", role: "A parkvezérlő minden gépet figyel és vezérel: gyűjti a gépek adatait, és a hálózatüzemeltető parancsait (teljesítménykorlát, meddőteljesítmény-előírás) a gépek között osztja szét. Ez a rendszer hozza létre a mért termelési adatot, amely a piacra és az ENTSO-E-nek is eljut.", params: [["Kapcsolat", "a gépekkel, az alállomással és a rendszerirányítóval"], ["Funkció", "gyűjtés, előrejelzés, korlátozás, riasztás"]], links: ["substation", "mast", "hvline"] },
    mast: { name: "Mérőtorony", group: "Szabályozás", role: "A park mellett álló mérőtorony a szabad szélsebességet és a szélirányt méri több magasságban. A parkvezérlő ezt a gépekéhez viszonyítja, a szélenergia-hozam számításának és az előrejelzés ellenőrzésének alapja.", params: [["Mérés", "szélsebesség és -irány több magasságban, hőmérséklet, nyomás"], ["Felhasználás", "hozamellenőrzés, előrejelzés, szélárnyék-elemzés"]], links: ["scada", "wake"] },
    comp: { name: "Meddőteljesítmény-kompenzáció", group: "Villamos kivezetés", role: "A hálózati szabályzat a szélparktól meghatározott meddőteljesítmény-tartományt vár a csatlakozási ponton. A turbinák konverterei sokat vállalnak ebből, a többit az alállomás kondenzátor- vagy fojtótekercs-telepe vagy statikus kompenzátor adja.", params: [["Szerepe", "a csatlakozási pont feszültségének és meddőteljesítményének tartása"], ["Kivitel", "kondenzátortelep, fojtótekercs vagy statikus kompenzátor"]], links: ["substation", "converter"] }
  };

  // ============================================================ JELENETEK
  function secsOf(v, lo, hi, a, b) { var t = clamp((v - lo) / (hi - lo), 0, 1); return +(a + (b - a) * t).toFixed(2); }
  var f1 = function (x) { return (+x).toFixed(1); };

  // ---- turbina
  function curvePath(Pn, D, x0, y0, w, h) {
    var d = "";
    for (var k = 0; k <= 60; k++) { var vv = k * 0.5, e = SC.physics.windTurbine(vv, Pn, D).el; d += (k ? "L" : "M") + f1(x0 + w * vv / 30) + " " + f1(y0 + h - h * e / Pn) + " "; }
    return d;
  }
  function turbineScene(v) {
    var r = SC.physics.windTurbine(v.v, v.Pn, v.D), s = "", cx = 300, cy = 250, spin = r.rpm > 0, secs = spin ? clamp(60 / r.rpm, 1.5, 9) : 0;
    var ws = secsOf(v.v, 0, 30, 3.4, 1.0), still = v.v < 0.5;
    s += R(0, 610, 1200, 50, "pl-earth");
    // szél: a rotor előtt a szabad szél, mögötte a lassabb nyomvonal (kb. 2/3 sebesség a rotor mögött)
    s += PIPE([[20, 110], [250, 110]], "wind", { secs: ws, still: still }) + PIPE([[20, 250], [250, 250]], "wind", { secs: ws, still: still }) + PIPE([[20, 390], [250, 390]], "wind", { secs: ws, still: still });
    s += PIPE([[350, 90], [740, 90]], "wind", { secs: ws * 1.5, still: still }) + PIPE([[350, 420], [740, 420]], "wind", { secs: ws * 1.5, still: still });
    s += T(24, 96, "szél az agymagasságban: " + nf(v.v, 1) + " m/s", "v", "start");
    s += T(360, 78, "szélárnyék: a rotor mögött a szél lassabb", "mu xs", "start");
    // torony és gondola
    s += PART("tower", [470, 300, 70, 310], POLY([[483, 302], [517, 302], [530, 610], [470, 610]], "pl-eq2") + T(552, 480, "torony", "b", "start"));
    s += R(316, 214, 372, 90, "pl-eq", 14);
    s += PART("yaw", [468, 298, 64, 20], R(472, 302, 56, 8, "pl-eq2", 2) + T(560, 316, "azimutállítás", "mu xs", "start"));
    // hajtáslánc: főtengely, főcsapágy, hajtómű, fék, generátor
    s += G("mech", LN([[316, cy], [378, cy]], "pl-thick") + LN([[452, cy], [470, cy]], "pl-thick") + LN([[470, cy], [494, cy]], "pl-thick"));
    s += PART("mainshaft", [330, 228, 46, 44], R(334, 232, 38, 36, "pl-eq", 4) + T(353, 254, "csapágy", "mu xs"), "mech");
    s += PART("gearbox", [378, 224, 76, 52], R(380, 226, 72, 48, "pl-eq", 4) + T(416, 255, "hajtómű", "mu xs"), "mech");
    s += PART("brake", [456, 232, 22, 36], R(462, 236, 8, 28, "pl-eq2", 1) + T(466, 292, "fék", "mu xs"), "mech");
    s += PART("generator", [494, 222, 60, 56], SYM.gen(524, cy, 24), "mech el");
    // hűtő és érzékelő a gondola tetején
    s += PART("cooling", [570, 190, 100, 26], R(574, 196, 92, 16, "pl-eq", 3) + LN([[580, 196], [580, 212], [600, 196], [600, 212], [620, 196], [620, 212], [640, 196], [640, 212]], "pl-thin") + T(620, 188, "hűtő", "mu xs"), "mech");
    s += PART("sensor", [650, 150, 60, 46], LN([[672, 214], [672, 168]], "pl-thin") + '<circle class="pl-eq" cx="672" cy="164" r="6"/>' + LN([[660, 164], [684, 164]], "pl-thin") + T(692, 160, "érzékelő", "mu xs", "start"), "ctl");
    s += '<path class="pl-wire pl-dash" data-l="ctl" d="M672 214 V222 H500 V222"/>';
    // rotor: három lapát (a lapátszög szűkíti a lapát látható szélességét), az agy és a pitch-egység
    var sc = Math.max(0.3, Math.cos(r.pitch * 1.9 * Math.PI / 180));
    var bl = function (a) { return '<g transform="rotate(' + a + " " + cx + " " + cy + ") translate(" + cx + " " + cy + ") scale(" + f1(sc) + ' 1)"><path class="pl-eq2" d="M-6 -20 L-13 -44 L-9 -105 L-2 -178 L3 -178 L6 -105 L6 -44 L7 -20 Z"/></g>'; };
    var rot = bl(0) + bl(120) + bl(240) + P.circle(cx, cy, 24, "pl-eq");
    s += PART("rotor", [cx - 182, cy - 182, 364, 364], spin ? '<g class="ex-spin" style="transform-box:view-box;transform-origin:' + cx + "px " + cy + "px;animation-duration:" + secs.toFixed(2) + 's">' + rot + "</g>" : "<g>" + rot + "</g>");
    s += PART("pitch", [cx - 26, cy - 26, 52, 52], '<circle class="pl-sym" cx="' + cx + '" cy="' + cy + '" r="14"/>' + T(cx, cy + 3.5, "pitch", "mu xs"));
    // villamos kivezetés lefelé a toronyban
    s += WIRE([[524, cy + 24], [524, 302]], "", "el") + WIRE([[500, 306], [500, 576], [640, 576]], "", "el");
    s += PART("converter", [640, 540, 100, 70], R(642, 546, 96, 56, "pl-eq", 5) + T(690, 572, "konverter", "b") + T(690, 586, "AC → DC → AC", "mu xs"), "el");
    s += WIRE([[738, 574], [790, 574]], "", "el");
    s += PART("trafo", [790, 536, 90, 72], SYM.trafo(835, 565, 14) + T(835, 534, "transzformátor", "mu xs"), "el");
    s += WIRE([[850, 575], [920, 575], [920, 500], [1190, 500]], "", "el") + G("el", '<path class="pl-arr" d="M1198 500 l-10 -5 v10 z"/>') + T(1060, 490, "gyűjtőhálózat", "mu xs");
    // teljesítménygörbe
    var x0 = 770, y0 = 90, w = 390, h = 280;
    var px = x0 + w * clamp(v.v, 0, 30) / 30, py = y0 + h - h * r.el / v.Pn;
    var cv = R(x0, y0, w, h, "pl-eq2", 6) + LN([[x0, y0 + h], [x0 + w, y0 + h]], "pl-thin") + LN([[x0, y0], [x0, y0 + h]], "pl-thin");
    cv += '<path class="pl-line" d="' + curvePath(v.Pn, v.D, x0, y0, w, h) + '" style="stroke-width:2.6"/>';
    [[VCI, "3"], [r.vr, nf(r.vr, 1)], [VCO, "25"]].forEach(function (q) { cv += LN([[x0 + w * q[0] / 30, y0], [x0 + w * q[0] / 30, y0 + h]], "pl-dash pl-thin") + T(x0 + w * q[0] / 30, y0 + h + 14, q[1], "mu xs"); });
    cv += T(x0 + w / 2, y0 + h + 30, "szélsebesség (m/s)", "mu xs") + T(x0 + 6, y0 + 14, nf(v.Pn, 1) + " MW", "mu xs", "start") + T(x0 + 6, y0 - 8, "teljesítménygörbe (szemléltető)", "b", "start");
    cv += '<circle class="pl-dot ex-pulse" cx="' + f1(px) + '" cy="' + f1(py) + '" r="6"/>' + T(clamp(px + 10, x0 + 8, x0 + w - 8), py - 10, nf(r.el, 2) + " MW", "v", px > x0 + w - 90 ? "end" : "start");
    s += PART("curve", [x0 - 6, y0 - 22, w + 12, h + 52], cv, "ctl");
    // állapot
    s += T(770, 450, r.region, "v", "start") + T(770, 470, "fordulat: " + nf(r.rpm, 1) + " 1/min,  lapátszög: " + nf(r.pitch, 0) + "°", "mu", "start");
    return s;
  }

  // ---- szélpark
  var PXD = 20;   // képpont / rotorátmérő
  function parkScene(v) {
    var r = SC.physics.windPark(v.v, v.dir, v.sp, v.Pn, v.D), s = "", u = r.u, nx = -u[1], ny = u[0], c0 = [680, 330];
    var ws = secsOf(v.v, 0, 30, 3.4, 1.0), still = v.v < 0.5, one = SC.physics.windTurbine(v.v, v.Pn, v.D);
    s += R(0, 0, 1200, 660, "pl-earth");
    // szélfonalak
    for (var q = -3; q <= 3; q++) {
      var o = q * 80, a = [c0[0] - u[0] * 560 + nx * o, c0[1] - u[1] * 560 + ny * o], b = [c0[0] + u[0] * 560 + nx * o, c0[1] + u[1] * 560 + ny * o];
      s += PIPE([a, b], "wind", { secs: ws * 2.4, still: still, w: 2 });
    }
    // nyomvonalak
    r.turbines.forEach(function (t) {
      var x = c0[0] + t.x * PXD, y = c0[1] + t.y * PXD, L = 10 * PXD, w0 = PXD * 0.5, w1 = PXD * (0.5 + KW * 10), op = clamp(0.10 + t.ct * 0.12, 0, 0.3);
      s += G("wind", '<polygon class="pl-water2" style="opacity:' + f1(op * 2.2) + '" points="' + [[x + nx * w0, y + ny * w0], [x + u[0] * L + nx * w1, y + u[1] * L + ny * w1], [x + u[0] * L - nx * w1, y + u[1] * L - ny * w1], [x - nx * w0, y - ny * w0]].map(function (p) { return f1(p[0]) + "," + f1(p[1]); }).join(" ") + '"/>');
    });
    // gyűjtőhálózat: soronként vezeték, a bal oldali törzsvezeték és az alállomás
    var left = c0[0] - (COLS - 1) / 2 * v.sp * PXD - 50, rowsY = [];
    for (var j = 0; j < ROWS; j++) { var yy = c0[1] + (j - (ROWS - 1) / 2) * v.sp * 0.8 * PXD; rowsY.push(yy); s += WIRE([[left, yy], [c0[0] + (COLS - 1) / 2 * v.sp * PXD, yy]], "pl-mv", "el"); }
    s += WIRE([[left, rowsY[0]], [left, rowsY[ROWS - 1]]], "pl-mv", "el") + WIRE([[left, c0[1]], [290, c0[1]]], "pl-mv", "el");
    s += PART("collector", [left - 12, rowsY[0] - 14, 70, rowsY[ROWS - 1] - rowsY[0] + 28], T(left + 6, rowsY[0] - 20, "gyűjtőhálózat", "mu xs", "start"), "el");
    // turbinák
    var tl = "";
    r.turbines.forEach(function (t) {
      var x = c0[0] + t.x * PXD, y = c0[1] + t.y * PXD, op = clamp(0.25 + 0.75 * (v.v > 0 ? t.v / v.v : 1), 0.25, 1);
      tl += LN([[x + nx * PXD * 0.5, y + ny * PXD * 0.5], [x - nx * PXD * 0.5, y - ny * PXD * 0.5]], "pl-thick") + '<circle class="pl-sym" style="fill:var(--c6);fill-opacity:' + f1(op) + '" cx="' + f1(x) + '" cy="' + f1(y) + '" r="6"/>' + T(x, y + 22, nf(t.el, 2), "mu xs");
    });
    s += PART("wt", [left + 40, rowsY[0] - 34, (COLS - 1) * v.sp * PXD + 60, rowsY[ROWS - 1] - rowsY[0] + 68], tl);
    // alállomás
    s += PART("substation", [150, c0[1] - 42, 140, 84], R(152, c0[1] - 38, 136, 76, "pl-eq", 6) + SYM.trafo(220, c0[1] - 6, 11) + T(220, c0[1] + 30, "alállomás", "b"), "el");
    s += WIRE([[152, c0[1]], [60, c0[1]]], "", "el") + G("el", '<path class="pl-arr" d="M50 ' + c0[1] + ' l10 -5 v10 z"/>');
    s += PART("hvline", [30, c0[1] - 30, 120, 36], T(100, c0[1] - 12, "hálózati csatlakozás", "mu xs"), "el");
    s += PART("comp", [150, c0[1] + 56, 140, 40], R(160, c0[1] + 62, 120, 28, "pl-eq", 4) + T(220, c0[1] + 80, "meddő-kompenzáció", "mu xs"), "el");
    s += WIRE([[220, c0[1] + 38], [220, c0[1] + 62]], "", "el");
    // vezérlés és mérőtorony
    s += PART("scada", [40, 40, 210, 60], R(44, 46, 202, 48, "pl-eq", 5) + T(145, 66, "park-vezérlő", "b") + T(145, 82, "SCADA, korlátozás, adatgyűjtés", "mu xs"), "ctl");
    s += '<path class="pl-wire pl-dash" data-l="ctl" d="M145 94 V' + (c0[1] - 38) + '"/>';
    s += PART("mast", [1040, 520, 130, 90], LN([[1090, 600], [1090, 540]], "pl-thick") + '<circle class="pl-eq" cx="1090" cy="534" r="6"/>' + T(1090, 622, "mérőtorony", "mu xs"), "ctl");
    s += '<path class="pl-wire pl-dash" data-l="ctl" d="M1090 540 H250 V' + (c0[1] - 38) + '" style="opacity:.5"/>';
    // szélnyíl és jelmagyarázat
    var dn = ["északi", "északkeleti", "keleti", "délkeleti", "déli", "délnyugati", "nyugati", "északnyugati"][Math.round(v.dir / 45) % 8];
    s += T(1190, 40, "szél: " + nf(v.v, 1) + " m/s, " + dn, "v", "end") + T(1190, 58, "(" + nf(v.dir, 0) + "° felől)", "mu xs", "end");
    s += G("wind", '<path class="pl-arr" transform="translate(1150 90) rotate(' + f1(Math.atan2(u[1], u[0]) * 180 / Math.PI) + ') scale(2.4)" d="M-14 0 H8 M2 -6 L10 0 L2 6" style="fill:none;stroke:var(--c3);stroke-width:2.4"/>');
    s += PART("wake", [880, 30, 170, 70], '<polygon class="pl-water2" style="opacity:.5" points="890,50 1010,38 1010,82 890,70"/>' + T(1030, 62, "szélárnyék", "mu xs", "start"), "wind");
    s += T(680, 630, "park: " + nf(r.total, 1) + " MW, a gépek egyenként számolt szélsebességgel; a veszteség a szélárnyékból ered", "mu xs");
    s += T(680, 646, "egy szabadon álló gép ugyanazon a szélen: " + nf(one.el, 2) + " MW", "mu xs");
    return s;
  }

  // ============================================================ A JELENET
  SC.wind = {
    id: "wind", title: "Szélerőmű – turbina és szélpark",
    lead: "A turbina gondolametszete a hajtással és a villamos kivezetéssel, a teljesítménygörbével; a másik nézetben egy szélpark, ahol a gépek egymás szélárnyékában dolgoznak. Kattints egy elemre az adatlapjáért; a csúszkákkal a szél erejét és irányát állíthatod.",
    viewBox: "0 0 1200 660",
    alt: "Szélturbina és szélpark rajza kattintható elemekkel: rotor, lapátszög-állítás, főcsapágy, hajtómű, fék, generátor, konverter, transzformátor, torony, azimutállítás, érzékelő, teljesítménygörbe; a szélparkban a turbinák, a szélárnyék, a gyűjtőhálózat, az alállomás, a park-vezérlő és a mérőtorony",
    variants: [{ id: "turbine", label: "Turbina" }, { id: "park", label: "Szélpark (szélárnyék)" }],
    layers: function (v) {
      return v === "park" ? [{ id: "wind", label: "Szél és szélárnyék", color: "var(--c3)" }, { id: "el", label: "Villamos kivezetés", color: "var(--c6)" }, { id: "ctl", label: "Vezérlés és mérés", color: "var(--ink2)" }] :
        [{ id: "wind", label: "Szél", color: "var(--c3)" }, { id: "mech", label: "Mechanikus lánc", color: "var(--ink2)" }, { id: "el", label: "Villamos kivezetés", color: "var(--c6)" }, { id: "ctl", label: "Szabályozás és mérés", color: "var(--c7)" }];
    },
    parts: WP,
    controls: [
      { id: "v", label: "Szélsebesség az agymagasságban", min: 0, max: 30, step: 0.5, value: 9, unit: "m/s", dec: 1 },
      { id: "Pn", label: "Névleges teljesítmény", min: 0.5, max: 6, step: 0.5, value: 2, unit: "MW", dec: 1 },
      { id: "D", label: "Rotorátmérő", min: 60, max: 170, step: 5, value: 90, unit: "m" },
      { id: "dir", label: "A szél iránya (ahonnan fúj, északtól órajárás szerint)", min: 0, max: 345, step: 15, value: 270, unit: "°", view: "park" },
      { id: "sp", label: "A gépek távolsága (rotorátmérőben)", min: 4, max: 10, step: 1, value: 7, unit: "D", view: "park" }
    ],
    scene: function (vals, v) { return v === "park" ? parkScene(vals) : turbineScene(vals); },
    calc: function (vals, v) {
      if (v === "park") {
        var r = SC.physics.windPark(vals.v, vals.dir, vals.sp, vals.Pn, vals.D);
        return {
          rows: [["A park teljesítménye", nf(r.total, 1) + " MW"], ["Ugyanennyi gép szabadon állva", nf(r.ideal, 1) + " MW"], ["Szélárnyék-veszteség", nf(100 * (1 - r.eff), 1) + " %"], ["Szélárnyékban álló gépek", r.inWake + " db a 12-ből"], ["A leglassabb gép szélsebessége", nf(r.vmin, 1) + " m/s"]],
          formula: "v<sub>hiány</sub> = (1 − √(1 − C<sub>t</sub>)) / (1 + 2k·x/D)²,  k = 0,05;  a nyomvonalak hatása négyzetesen összegződik",
          assume: "Feltevések (szemléltető): Jensen-féle nyomvonalmodell, C<sub>t</sub> = 0,8 a névleges szél alatt; a szélárnyék tágulása k = 0,05; 4 × 3 gép rácsban, a sorok távolsága a gépek távolságának 0,8-szerese; tökéletesen egyenletes szél. A valós parkokban a domborzat, a turbulencia és a szélirány ingadozása is számít. A számítás nem egy konkrét park adata."
        };
      }
      var t = SC.physics.windTurbine(vals.v, vals.Pn, vals.D), cf = vals.Pn > 0 ? t.el / vals.Pn : 0;
      return {
        rows: [["A rotorkörön áthaladó szél teljesítménye", nf(t.avail, 2) + " MW"], ["Villamos teljesítmény", nf(t.el, 2) + " MW"], ["A névleges teljesítmény hányada", nf(100 * cf, 0) + " %"], ["Névleges szélsebesség (a csúszkákból)", nf(t.vr, 1) + " m/s"], ["Rotorfordulat", nf(t.rpm, 1) + " 1/min"], ["Lapátcsúcs sebessége", nf(t.tip, 0) + " m/s"]],
        formula: "P<sub>szél</sub> = ½ · ρ · A · v³ (ρ = 1,225 kg/m³);  P<sub>el</sub> = min(P<sub>n</sub>, P<sub>szél</sub> · c<sub>p</sub>η);  n = 60 · λ · v / (π · D)",
        assume: "Feltevések (szemléltető, nem egy konkrét gép adata): c<sub>p</sub>·η = 0,42 (a rotor és a villamos lánc együtt), bekapcsolás 3 m/s, lekapcsolás 25 m/s; a névleges szélsebesség a névleges teljesítményből és a rotorátmérőből következik; a fordulat λ = 8 gyorsjárási tényezővel követi a szelet, de legfeljebb a névleges fordulatot éri el és legalább annak 55 %-án marad; a lapátszög a névleges szél fölött a teljesítményt tartja (közelítő képlet). A gyártói teljesítménygörbe gépenként eltér."
      };
    },
    intro: "A szélturbina a szél mozgási energiáját a rotor forgásává, majd a generátorral és a frekvenciaváltóval 50 Hz-es villamos energiává alakítja. A teljesítménygörbe pontja a csúszkákkal és az élő szélsebességgel mozog.",
    note: "A séma elvi, nem egy konkrét gép pontos rajza (a közvetlen hajtású turbináknál nincs hajtómű). A számított értékek szemléltetők, nem egy konkrét gép vagy szélpark mérései (nem egy konkrét gép adatai). A konkrét gép adatait (típus, teljesítménygörbe, agymagasság) a gyártó és az üzemeltető közli."
  };
  if (typeof module !== "undefined" && module.exports) module.exports = SC;
})(typeof window !== "undefined" ? window : globalThis);
