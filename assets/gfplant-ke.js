/* GridFlow – Kelenföldi Erőmű: részletes, kattintható séma két nézettel (technológiai séma és villamos egyvonalas séma).
   A szerkezet és a feliratos értékek az erőmű áttekintő rajzaiból valók (nyomás, hőmérséklet, transzformátor- és generátoradatok);
   amit a rajzok nem közölnek (a gázturbinák és a gőzturbina teljesítménye), azt itt sem közöljük. Belső gépkódokat nem használunk.
   Ugyanaz a motor (GFPlant) és ugyanaz az egyféle mozgás, mint a többi sémánál: áramló közegek (pl-run) és forgó gépek (ex-spin).
   A jelenetek tiszta függvények (tests/test_gfplant.js ellenőrzi őket). */
(function (root) {
  "use strict";
  var P = root.GFPlant || (typeof require !== "undefined" ? require("./gfplant.js") : null);
  var SC = root.GFPlantScenes;
  if (!P || !SC) return;
  var T = P.t, PIPE = P.pipe, PART = P.part, SYM = P.sym, R = P.rect, POLY = P.poly, LN = P.line, WIRE = P.wire, G = P.g, nf = P.nf;
  var D = "rajz", N = "jelölés";   // D: a rajzon olvasható érték; N: a rajzon szereplő azonosító (nem mérték)

  function B(id, x, y, w, h, label, sub, deco, layers) {
    return PART(id, [x, y, w, h], R(x, y, w, h, "pl-eq", 6) + (deco || "") + T(x + w / 2, y + h - (sub ? 22 : 10), label, "b") + (sub ? T(x + w / 2, y + h - 8, sub, "mu xs") : ""), layers);
  }
  function arrowR(x, y, l) { return G(l || "el", '<path class="pl-arr" d="M' + x + " " + y + ' l-10 -5 v10 z"/>'); }
  function secsOf(v, lo, hi, a, b) { var t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return +(a + (b - a) * t).toFixed(2); }
  function vvalve(x, y, s) { return '<g transform="rotate(90 ' + x + " " + y + ')">' + SYM.valve(x, y, s) + "</g>"; }

  // ============================================================ ADATLAPOK
  var KE = {
    // ---------------- technológiai nézet
    gasin: { name: "Földgáz-fogadás és -elosztás", group: "Tüzelőanyag", role: "A földgázt a szállítóvezetékről fogadó állomás nyomást szabályoz és mér, majd közös gyűjtővezetéken viszi a gázturbinákhoz és a csúcskazánokhoz. A gázturbinák nagyobb nyomású gázt igényelnek, mint a kazánok, ezért a gázturbinák előtt a gázt tovább sűrítik.", params: [["Tüzelőanyag", "földgáz (a GT2-n és a gőzkazánon tüzelőolaj is)", N], ["Fogyasztók", "GT2, GT3, GT4, gőzkazán, forróvíz-kazánok", N]], links: ["gt3", "gt4", "gt2", "gk", "fvk"] },
    gt3: { name: "GT3 gázturbina", group: "Gázturbinák", role: "Gázturbina-generátor egység: a kompresszor levegőt sűrít, az égőtérben földgázt égetnek, a forró égéstermék a turbinát forgatja, ez hajtja a kompresszort és a generátort. A GT3 és a GT4 kipufogógáza közös hő-hasznosító kazánba jut. A gép teljesítménye a rajzokon nincs feltüntetve, ezért itt sem szerepel.", params: [["Tüzelőanyag", "földgáz"], ["Kipufogógáz útja", "közös hő-hasznosító kazán (HHK 1) a GT4-gyel", N], ["Generátor csatlakozása", "6,3 kV-os sín", D]], links: ["gt4", "hhk1", "gt34gen", "gasin"] },
    gt4: { name: "GT4 gázturbina", group: "Gázturbinák", role: "A GT3-mal azonos felépítésű gázturbina-generátor egység, a kipufogógáza ugyanabba a közös hő-hasznosító kazánba jut. Ha az egyik gép áll, a kazán a másik gép kipufogógázából is termel gőzt, csak kisebb teljesítménnyel.", params: [["Tüzelőanyag", "földgáz"], ["Kipufogógáz útja", "közös hő-hasznosító kazán (HHK 1) a GT3-mal", N], ["Generátor csatlakozása", "6,3 kV-os sín", D]], links: ["gt3", "hhk1", "gt34gen", "gasin"] },
    gt2: { name: "GT2 gázturbina", group: "Gázturbinák", role: "A harmadik gázturbina külön hő-hasznosító kazánra dolgozik, saját kéménnyel, ezért a másik két géptől függetlenül is járatható. A rajz szerint földgázzal és tüzelőolajjal is üzemelhet. A generátora külön blokk-transzformátoron át közvetlenül a 120 kV-os hálózatra csatlakozik.", params: [["Kipufogógáz hőmérséklete", "kb. 560 °C", D], ["Generátor teljesítménye", "49,8 MW", D], ["Tüzelőanyag", "földgáz és tüzelőolaj"]], links: ["hhk2", "gen23", "gasin"] },
    hhk1: { name: "Hő-hasznosító kazán (HHK 1)", group: "Hő-hasznosítás", role: "A GT3 és a GT4 kipufogógázának hőjéből gőzt állít elő: a gáz a csőkötegeken lehűl, a víz felmelegszik, elpárolog és túlhevül. Külön tüzelése nincs. A gőz a főgőzsínre kerül, a lehűlt füstgáz a kéményen távozik.", params: [["Gőz a főgőzsínre", "41 bara, 420 °C", D], ["Hőforrás", "a GT3 és a GT4 kipufogógáza", N]], links: ["gt3", "gt4", "hdr", "cond"] },
    hhk2: { name: "Hő-hasznosító kazán (HHK 2, GT2)", group: "Hő-hasznosítás", role: "A GT2 kipufogógázát hasznosítja, saját kéménnyel. Gőze ugyanarra a főgőzsínre jut, mint az első kazáné, így a gőzforrások egymás tartalékai lehetnek.", params: [["Gőz a főgőzsínre", "41 bara, 420 °C", D], ["Hőforrás", "a GT2 kipufogógáza, kb. 560 °C", D]], links: ["gt2", "hdr", "cond"] },
    hdr: { name: "Főgőzsín", group: "Gőzkör", role: "Közös gyűjtőcső: a hő-hasznosító kazánok és a gőzkazán gőze ide érkezik, innen kapja a gőzt a gőzturbina, és innen indulnak a redukáló állomások a távfűtési ágak felé. A sín kiegyenlíti a gőzforrások ingadozását, és lehetővé teszi, hogy bármelyik forrás kiesésekor a többi átvegye a terhelést.", params: [["Gőzparaméter a kazánoknál", "41 bara, 420 °C", D], ["Gőzparaméter a gőzturbina előtt", "39 bara, 420 °C", D]], links: ["hhk1", "hhk2", "gk", "st", "red"] },
    gk: { name: "15 GK gőzkazán", group: "Csúcshő", role: "Földgázzal (és tüzelőolajjal) tüzelt gőzkazán a hő-hasznosító kazánok mellett. Akkor kapcsolják be, amikor a gázturbinák kipufogóhője nem elég a hőigényhez, vagy amikor a gázturbinák állnak. Gőzét a főgőzsínre adja.", params: [["Gőzparaméter", "42 bara, 420 °C", D], ["Tüzelőanyag", "földgáz és tüzelőolaj"]], links: ["hdr", "gasin", "fvk"] },
    fvk: { name: "Forróvíz-kazánok (2-es és 5-ös FVK)", group: "Csúcshő", role: "A forróvíz-kazánok földgázzal közvetlenül a távfűtési víz hőmérsékletét emelik, a gőzkör megkerülésével. A hideg téli napokon a legnagyobb hőigényt ezek fedezik. A rajzon az 1-es FVK is szerepel, ez az áttekintő rajzról hiányzik.", params: [["Kazánok a rajzon", "2-es és 5-ös FVK", N], ["Tüzelőanyag", "földgáz"]], links: ["dhnet", "dhpump", "gasin"] },
    st: { name: "IX-es gőzturbina és generátora", group: "Gőzturbina", role: "A főgőzsín gőze a turbinában kitágul, és forgatja a generátort. A turbina közbenső fokozatából gőzt vesznek el a távfűtés számára; a maradék gőz a kondenzátorba jut. Minél több a távfűtésre vett gőz, annál kisebb a gőzturbina villamos teljesítménye. A turbina teljesítménye a rajzon nincs feltüntetve.", params: [["Belépő gőz", "39 bara, 420 °C", D], ["Gőzvétel", "szabályozott, a távfűtési hőcserélők felé"]], links: ["hdr", "cond", "lpd", "grid"] },
    cond: { name: "Kondenzátor", group: "Gőzturbina", role: "A turbina kilépő gőze a hűtővízzel átjárt csövek felületén lecsapódik. A lecsapódás vákuumot tart a turbina kilépésénél, ez növeli a turbina teljesítményét. A kondenzátum a hő-hasznosító kazánokhoz tér vissza (a rajzon kondenz-előmelegítő is van az úton).", params: [["Hűtőközeg", "Duna-víz"], ["Visszatérő közeg", "kondenzátum a kazánokhoz"]], links: ["st", "intake", "hhk1", "hhk2"] },
    intake: { name: "Duna, vízkivételi mű", group: "Hűtővíz", role: "A kondenzátor hűtővizét a Dunából szivattyúk emelik be a vízkivételi műből (a rajzon négy szivattyú). A víz egy része a vízüzemhez is eljut: déli és északi derítőmedence, nyersvíz-előmelegítő, sótalanvíz-tartály. A felmelegedett hűtővíz a folyóba tér vissza.", params: [["Szivattyúk a vízkivételi műben", "4 db", D], ["Sótalanvíz-tartály", "5000 m³", D]], links: ["cond", "wintake"] },
    lpd: { name: "Kisnyomású osztó", group: "Gőzkör", role: "A turbinából vett gőz és a redukálókon át érkező főgőz itt gyűlik össze, és innen jut a távfűtési hőcserélőkhöz. A kisnyomású oldal a távfűtés hőigényét szolgálja, a nyomást a redukálók és a turbinaszelep együtt tartják.", params: [["Gőzparaméter", "kb. 6 bara, 230 °C", D]], links: ["st", "red", "dhx"] },
    red: { name: "Redukáló állomások", group: "Gőzkör", role: "A főgőz nyomását és hőmérsékletét csökkentik, amikor a turbina elvétele nem elég a távfűtés gőzigényére, vagy a turbina áll. A rajzon két fokozat szerepel: 40-ről 6 bar abszolútra, és 6-ról 1,2 bar abszolútra.", params: [["Nyomásfokozatok", "40/6 bara és 6/1,2 bara", D]], links: ["hdr", "lpd"] },
    dhx: { name: "Távfűtési hőcserélők (CSHCS, AHCS)", group: "Távfűtés", role: "A gőz a hőcserélőkben lecsapódik, és átadja a hőjét a távfűtés vizének. A hálózati víz külön körben kering, a két közeg nem keveredik. A rajzon az 1-es és 2-es CSHCS, az AHCS hőcserélő és egy kényszerhűtő szerepel.", params: [["Hőcserélők a rajzon", "1-es CSHCS, 2-es CSHCS, AHCS", N], ["Hálózati víz paraméterei a rajzon", "58,5 bara; 142/120 °C", D]], links: ["lpd", "dhpump", "dhnet"] },
    dhpump: { name: "Hálózati keringető szivattyúk", group: "Távfűtés", role: "A távfűtési hálózat vizét keringetik a városi hálózat és az erőmű hőcserélői között. A hőellátási rajzon három szivattyú van kiemelve. Fordulatszámukat a hálózat nyomás- és hőigénye szerint érdemes szabályozni, mert a szivattyúk villamos fogyasztása jelentős.", params: [["Kiemelt szivattyúk a hőellátási rajzon", "3 db", D]], links: ["dhx", "dhnet", "motors"] },
    dhnet: { name: "Távfűtési hálózat (a város felé)", group: "Távfűtés", role: "Az előremenő vezeték viszi a forró vizet a fogyasztók felé, a visszatérő hozza vissza a lehűlt vizet. A rajzon több ág van: az előremenő ágak a VI., V., IX/2, IX/1 és X., a visszatérők a IX., VI., V., X/1 és X/2 jelölésűek. Az erőmű hőt a hőcserélőkön és a forróvíz-kazánokon át ad a hálózatnak.", params: [["Előremenő ágak a rajzon", "VI., V., IX/2, IX/1, X.", D], ["Visszatérő ágak a rajzon", "IX., VI., V., X/1, X/2", D]], links: ["dhx", "fvk", "dhpump"] },
    grid: { name: "Blokk-transzformátor és hálózati csatlakozás", group: "Villamos kivezetés", role: "A gőzturbinás blokk generátorának kapocsfeszültségét a blokk-transzformátor a nagyfeszültségű hálózat szintjére emeli, majd a 120 kV-os, SF6 szigetelésű kapcsolóberendezésen át kapcsolódik a hálózathoz. A részleteket a villamos egyvonalas nézet mutatja.", params: [["Hálózati csatlakozás", "120 kV, SF6 szigetelésű kapcsolóberendezés", D]], links: ["st"] },

    // ---------------- villamos nézet
    hvbus: { name: "120 kV-os kapcsolóberendezés", group: "Hálózati csatlakozás", role: "Az erőmű a 120 kV-os, SF6 gázzal szigetelt kapcsolóberendezés mezőin át kapcsolódik a hálózathoz. A gázszigetelés kis helyen elfér, a belvárosi telepítésnél ez fontos szempont. Az egyik blokk és a GT2 blokkja külön mezőn csatlakozik.", params: [["Feszültségszint", "120 kV", D], ["Szigetelés", "SF6 gáz", N], ["GT2 blokkjának kábele", "kb. 800 m", D]], links: ["tr01", "tr25"] },
    tr01: { name: "Blokk-transzformátor (nagy blokk)", group: "Generátorkör", role: "A 15,75 kV-os generátorfeszültséget a hálózat feszültségére emeli. Csillag–háromszög kapcsolású, a hálózati oldalon földelt csillagpontú. A rajzon a névleges teljesítmény és a rövidzárási feszültség is szerepel.", params: [["Áttétel", "132/15,75 kV", D], ["Névleges teljesítmény", "180 MVA", D], ["Rövidzárási feszültség", "11 %", D], ["Kapcsolási csoport", "YNd11", N]], links: ["gen01", "hvbus", "tr01aux"] },
    gen01: { name: "Blokk-generátor (nagy blokk)", group: "Generátorkör", role: "Szinkron turbógenerátor, a gőzturbinás blokk generátora. A rajzon megadott névleges látszólagos teljesítmény mellett a legnagyobb megengedett értéket is feltüntetik. A hatásos teljesítményt a cos φ szabja meg.", params: [["Névleges teljesítmény", "156,5 MVA", D], ["Legnagyobb teljesítmény", "207,5 MVA", D], ["Kapocsfeszültség", "15,75 kV", D]], links: ["tr01", "tr01aux"] },
    tr01aux: { name: "Saját szükségleti transzformátor (nagy blokk)", group: "Generátorkör", role: "A generátor kapcsairól veszi le a saját szükségletet: 15,75 kV-ról 6,3 kV-ra transzformál. Így az erőmű a saját segédüzemét, a szivattyúkat és a ventilátorokat a saját termeléséből látja el.", params: [["Áttétel", "15,75 ± 15 % / 6,3 kV", D], ["Névleges teljesítmény", "10 MVA", D], ["Kapcsolási csoport", "Dd0", N], ["Rövidzárási feszültség", "10 %", D]], links: ["gen01", "bus63"] },
    tr25: { name: "GT2 blokk-transzformátora", group: "Generátorkör", role: "A GT2 generátorának feszültségét emeli a 120 kV-os hálózatra. Külön mezőn csatlakozik, ezért a GT2 a nagy blokktól függetlenül is a hálózatra kapcsolható.", params: [["Áttétel", "126/15,75 kV", D], ["Névleges teljesítmény", "64 MVA", D], ["Rövidzárási feszültség", "11 %", D], ["Kapcsolási csoport", "YNd11", N]], links: ["gen23", "hvbus", "tr25aux"] },
    gen23: { name: "GT2 generátora", group: "Generátorkör", role: "A GT2 gázturbina szinkron generátora, 15,75 kV kapocsfeszültséggel. Kapcsolója a blokk-transzformátor és a saját szükségleti leágazás közé esik, így a generátor leválasztható a hálózatról anélkül, hogy a segédüzem megszakadna.", params: [["Teljesítmény", "49,8 MW", D], ["Kapocsfeszültség", "15,75 kV", D]], links: ["tr25", "tr25aux", "gt2"] },
    tr25aux: { name: "Saját szükségleti transzformátor (GT2)", group: "Generátorkör", role: "A GT2 generátorkörből a 6,3 kV-os segédüzemi sínre táplál. Működő GT2 mellett az erőmű saját energiájából látja el magát, álló gépnél a hálózatról kap energiát.", params: [["Áttétel", "15,75/6,3 kV", D], ["Névleges teljesítmény", "10 MVA", D], ["Kapcsolási csoport", "Dd0", N], ["Rövidzárási feszültség", "10 %", D]], links: ["gen23", "bus63"] },
    gt34gen: { name: "GT3 és GT4 generátorai", group: "Generátorkör", role: "A két gázturbina generátora közvetlenül a 6,3 kV-os segédüzemi sínre csatlakozik, nem a 120 kV-os hálózatra. A termelésük így először a segédüzemet látja el, a többlet a 10 kV-os betápláló transzformátoron át jut a hálózat felé. A gépek teljesítménye a villamos rajzon nincs feltüntetve.", params: [["Csatlakozási szint", "6,3 kV-os sín", D], ["Teljesítmény", "a rajzon nincs feltüntetve"]], links: ["gt3", "gt4", "bus63", "tr10"] },
    tr10: { name: "10,5/6 kV-os transzformátor", group: "Segédüzem", role: "A 10 kV-os városi hálózatról táplálja a 6,3 kV-os rendszert, például indításkor, amikor a gépek még nem termelnek. Terhelés alatt állítható (fokozatkapcsolós), így a 6 kV-os sín feszültsége a terheléstől függetlenül tartható.", params: [["Áttétel", "10,5/6 kV", D], ["Névleges teljesítmény", "12,5 MVA", D], ["Kapcsolási csoport", "Dyn1", N], ["Rövidzárási feszültség", "9,75 %", D]], links: ["reactor", "bus63"] },
    reactor: { name: "Soros reaktor", group: "Segédüzem", role: "A 10 kV-os betáplálás és a 6,3 kV-os sín közé iktatott induktivitás: korlátozza a zárlati áramot, így a sín kapcsolóberendezéseinek zárlati igénybevétele kisebb. Üzemi feszültségesést is okoz, ezt a transzformátor fokozatkapcsolója ellensúlyozza.", params: [["Reaktancia", "8 Ω", D]], links: ["tr10", "bus63"] },
    bus63: { name: "6,3 kV-os segédüzemi sínek", group: "Segédüzem", role: "Az erőmű segédüzemének középfeszültségű gerince: a nagy motorok (tápszivattyúk, keringető szivattyúk, vízkivételi szivattyúk, ventilátorok) és a 0,4 kV-os főelosztók transzformátorai erről kapnak energiát. Több sínszakaszból áll, a szakaszok betáplálása a blokkok és a 10 kV-os hálózat felől kölcsönösen tartalékolható.", params: [["Feszültség", "6,3 kV", D], ["Betáplálások", "két blokk, GT3 és GT4, 10 kV-os hálózat", N]], links: ["tr01aux", "tr25aux", "gt34gen", "tr10", "motors", "wintake", "tr04"] },
    motors: { name: "6 kV-os motoros fogyasztók", group: "Segédüzem", role: "A technológia nagy villanymotorjai: tápszivattyúk, keringető szivattyúk, a forróvíz-kazán visszakeringető szivattyúja, tűzivíz-szivattyú és a gőzkazán égéslevegő-ventilátora. Mindegyik megszakítón át csatlakozik a 6,3 kV-os sínre; indításukkor a sín feszültsége átmenetileg lecsökken.", params: [["Fogyasztók a rajzon", "keringető szivattyúk, tápszivattyúk, FVK-visszakeringető, tűzivíz-szivattyú, égéslevegő-ventilátor"]], links: ["bus63", "dhpump"] },
    wintake: { name: "Vízkivételi mű betáplálása", group: "Segédüzem", role: "A Duna-parti vízkivételi mű külön, két irányból (I. és II. betáp) kap 6,3 kV-ot, mert a hűtővíz nélkül a kondenzátorok és a gőzturbina nem üzemelhet. A műben 0,4 kV-os ellátás is van.", params: [["Betáp", "I. és II.", D], ["Helyi transzformátor", "400 kVA, 0,4 kV", D]], links: ["bus63", "intake"] },
    tr04: { name: "Főelosztó transzformátorok (6,3/0,42 kV)", group: "Kisfeszültség", role: "A 6,3 kV-os sínről leosztják a feszültséget a 0,4 kV-os főelosztókra, amelyek a kisebb motorokat, a világítást és a vezérlő- és védelmi rendszerek betáplálását látják el. A sínek egymást tartalékolják.", params: [["Áttétel", "6,3/0,42 kV", D], ["Teljesítmény", "1,6 MVA (egyes főelosztóknál 1 MVA, 630 kVA)", D], ["Kapcsolási csoport", "Dyn5", N], ["Rövidzárási feszültség", "6 %", D]], links: ["bus63", "lvbus"] },
    lvbus: { name: "0,4 kV-os főelosztók", group: "Kisfeszültség", role: "Az erőmű kisfeszültségű elosztása: innen indulnak a kisebb motorok, a világítás, a vezérlő-, mérő- és védelmi rendszerek ellátása. A főelosztók több transzformátorról betáplálhatók, kiesésnél az automatika átkapcsolja őket.", params: [["Feszültség", "0,4 kV", D], ["Főelosztók a rajzon", "több, külön transzformátorokról"]], links: ["tr04"] }
  };

  // ============================================================ TECHNOLÓGIAI NÉZET
  function techScene(v) {
    var sp = secsOf(v.eta, 30, 40, 3.2, 2.2), sh = secsOf(v.s, 0, 100, 3.4, 1.4), hot = v.s > 0, s = "";
    var gtBox = function (y, name) { return R(70, y, 150, 64, "pl-eq", 6) + SYM.rotor(106, y + 26, 13, sp) + SYM.gen(186, y + 26, 14) + T(145, y + 56, name, "b"); };
    // földgáz
    s += B("gasin", 4, 8, 130, 40, "Földgáz", "fogadás, elosztás", null, "gas");
    s += PIPE([[24, 48], [24, 660]], "gas", { secs: sp });
    s += PIPE([[24, 102], [70, 102]], "gas", { secs: sp }) + PIPE([[24, 202], [70, 202]], "gas", { secs: sp }) + PIPE([[24, 462], [70, 462]], "gas", { secs: sp }) + PIPE([[24, 595], [290, 595]], "gas", { secs: sp }) + PIPE([[24, 660], [895, 660], [895, 630]], "gas", { secs: sp });
    // gázturbinák
    s += PART("gt3", [70, 70, 150, 64], gtBox(70, "GT3"), "gas flue el");
    s += PART("gt4", [70, 170, 150, 64], gtBox(170, "GT4"), "gas flue el");
    s += PART("gt2", [70, 430, 150, 64], gtBox(430, "GT2"), "gas flue el");
    s += T(255, 452, "kb. 560 °C", "mu xs");
    // hő-hasznosító kazánok, kémények
    s += PIPE([[220, 102], [290, 102]], "flue", { secs: sp }) + PIPE([[220, 202], [290, 202]], "flue", { secs: sp }) + PIPE([[220, 462], [290, 462]], "flue", { secs: sp });
    s += POLY([[365, 60], [385, 60], [382, 14], [368, 14]], "pl-eq2") + PIPE([[375, 60], [375, 24]], "flue", { secs: sp }) + T(398, 40, "kémény", "mu xs", "start");
    s += POLY([[365, 410], [385, 410], [382, 350], [368, 350]], "pl-eq2") + PIPE([[375, 410], [375, 360]], "flue", { secs: sp }) + T(398, 384, "kémény", "mu xs", "start");
    s += B("hhk1", 290, 60, 170, 180, "Hő-hasznosító kazán", "HHK 1: GT3 + GT4", SYM.tubes(306, 76, 138, 80, 6), "flue steam water");
    s += B("hhk2", 290, 410, 170, 100, "Hő-hasznosító kazán", "HHK 2: GT2", SYM.tubes(306, 424, 138, 36, 6), "flue steam water");
    // főgőzsín (a kazánok 41 bara, 420 °C-os gőzzel)
    s += PIPE([[460, 150], [520, 150]], "steam", { secs: sp }) + PIPE([[460, 480], [529, 480], [529, 400]], "steam", { secs: sp });
    s += PART("hdr", [516, 90, 26, 310], R(520, 90, 18, 310, "pl-eq2", 4), "steam") + T(529, 66, "főgőzsín", "mu xs") + T(529, 78, "41 bara, 420 °C", "mu xs");
    // gőzkazán és forróvíz-kazánok
    s += B("gk", 290, 560, 170, 70, "15 GK gőzkazán", "42 bara, 420 °C", SYM.flame(375, 580, 0.8), "gas steam");
    s += PIPE([[460, 590], [529, 590], [529, 400]], "steam", { secs: sp });
    s += B("fvk", 800, 560, 190, 70, "Forróvíz-kazánok", "2-es és 5-ös FVK", SYM.flame(895, 580, 0.8), "gas dh");
    // gőzturbina
    s += PIPE([[538, 155], [580, 155]], "steam", { secs: sp }) + vvalve(560, 155, 7);
    s += PART("st", [580, 110, 250, 90], R(580, 110, 140, 90, "pl-eq", 6) + SYM.rotor(620, 150, 15, sp * 1.1) + SYM.rotor(668, 150, 12, sp * 1.1) + T(650, 190, "IX-es gőzturbina", "b") + G("", LN([[720, 155], [740, 155]], "pl-thick")) + R(740, 110, 90, 90, "pl-eq", 6) + SYM.gen(785, 145, 22) + T(785, 190, "generátor", "mu xs"), "steam el");
    s += T(580, 104, "39 bara, 420 °C", "mu xs", "start");
    s += WIRE([[830, 155], [870, 155]], "", "el") + B("grid", 870, 120, 90, 70, "Blokk-trafó", null, SYM.trafo(915, 148, 11), "el");
    s += WIRE([[960, 155], [1100, 155]], "", "el") + arrowR(1112, 155) + T(1030, 146, "hálózat, 120 kV", "mu xs");
    // kondenzátor, hűtővíz, kondenzátum
    s += PIPE([[650, 200], [650, 250]], "steam", { secs: sp });
    s += B("cond", 600, 250, 150, 60, "Kondenzátor", "gőz → víz", null, "steam water river");
    s += B("intake", 600, 470, 150, 60, "Duna", "vízkivételi mű", null, "river");
    s += PIPE([[640, 470], [640, 310]], "river", { secs: sp }) + PIPE([[710, 310], [710, 470]], "river", { secs: sp }) + T(675, 400, "hűtővíz", "mu xs");
    s += PIPE([[600, 285], [565, 285], [565, 420], [490, 420], [490, 215], [460, 215]], "water", { secs: sp }) + PIPE([[490, 420], [490, 430], [460, 430]], "water", { secs: sp });
    // redukálók és kisnyomású osztó (távfűtés gőzoldala)
    s += PIPE([[529, 90], [529, 50], [590, 50]], "steam", { secs: sh, still: !hot }) + PIPE([[670, 50], [880, 50]], "steam", { secs: sh, still: !hot });
    s += PART("red", [590, 32, 80, 36], R(590, 34, 80, 32, "pl-eq", 4) + T(630, 55, "redukálók", "mu xs"), "steam");
    s += PIPE([[700, 110], [700, 50]], "steam", { secs: sh, still: !hot });
    s += B("lpd", 880, 20, 130, 60, "Kisnyomású osztó", "kb. 6 bara, 230 °C", null, "steam");
    s += PIPE([[1010, 50], [1060, 50]], "steam", { secs: sh, still: !hot });
    // távfűtés: hőcserélők, szivattyúk, hálózat (az előremenő az alsó, a visszatérő a felső vonal)
    s += B("dhx", 1060, 20, 100, 110, "Hőcserélők", "CSHCS, AHCS", SYM.tubes(1072, 32, 76, 40, 5), "steam dh");
    s += PIPE([[1160, 105], [1250, 105]], "dhs", { secs: sh, still: !hot, layer: "dh" }) + PIPE([[1250, 45], [1160, 45]], "dhr", { secs: sh, still: !hot, layer: "dh" });
    s += PART("dhpump", [1176, 28, 70, 34], SYM.pump(1192, 45, 10) + SYM.pump(1214, 45, 10) + SYM.pump(1236, 45, 10), "dh");
    s += PART("dhnet", [1250, 25, 45, 95], R(1250, 25, 45, 95, "pl-eq2", 6) + T(1272, 70, "város", "mu xs") + T(1272, 82, "felé", "mu xs"), "dh");
    s += T(1205, 96, "előremenő", "mu xs") + T(1275, 20, "visszatérő", "mu xs", "end");
    s += PIPE([[990, 595], [1200, 595], [1200, 105]], "dhs", { secs: sh, layer: "dh" });
    return s;
  }

  // ============================================================ VILLAMOS NÉZET
  function elScene(v) {
    var sp = secsOf(v.load, 20, 100, 3.6, 1.4), s = "";
    // 120 kV-os gyűjtősín
    s += T(60, 54, "120 kV-os gyűjtősín (SF6 szigetelésű kapcsolóberendezés)", "mu", "start");
    s += PART("hvbus", [56, 62, 740, 18], P.bus(60, 70, 780, "hv"), "hv");
    s += WIRE([[720, 70], [720, 44]], "", "hv") + G("hv", '<path class="pl-arr" d="M720 26 L714 38 L726 38 Z"/>') + T(734, 40, "hálózat", "mu xs", "start");
    // nagy blokk
    s += WIRE([[160, 70], [160, 105]], "", "hv") + SYM.breaker(160, 112) + WIRE([[160, 119], [160, 146]], "", "hv");
    s += PART("tr01", [126, 142, 150, 62], SYM.trafo(160, 174, 16) + T(190, 170, "180 MVA", "mu xs", "start") + T(190, 182, "132/15,75 kV", "mu xs", "start"), "hv gen");
    s += WIRE([[160, 200], [160, 272]], "", "gen") + PIPE([[160, 272], [160, 200], [160, 120]], "el", { secs: sp, w: 3, layer: "hv" });
    s += PART("gen01", [126, 272, 170, 62], SYM.gen(160, 300, 26) + T(196, 296, "156,5 MVA", "mu xs", "start") + T(196, 308, "15,75 kV", "mu xs", "start"), "gen");
    s += WIRE([[160, 236], [300, 236]], "", "gen") + '<circle class="pl-dot" cx="160" cy="236" r="3"/>' + SYM.breaker(320, 236) + WIRE([[327, 236], [360, 236], [360, 262]], "", "gen");
    s += PART("tr01aux", [332, 260, 130, 62], SYM.trafo(360, 292, 13) + T(380, 288, "10 MVA", "mu xs", "start") + T(380, 300, "15,75/6,3 kV", "mu xs", "start"), "gen mv");
    s += WIRE([[360, 312], [360, 470]], "pl-mv", "mv");
    // GT2 blokk
    s += WIRE([[560, 70], [560, 105]], "", "hv") + SYM.breaker(560, 112) + WIRE([[560, 119], [560, 146]], "", "hv");
    s += PART("tr25", [526, 142, 150, 62], SYM.trafo(560, 174, 16) + T(590, 170, "64 MVA", "mu xs", "start") + T(590, 182, "126/15,75 kV", "mu xs", "start"), "hv gen");
    s += WIRE([[560, 200], [560, 272]], "", "gen") + PIPE([[560, 272], [560, 200], [560, 120]], "el", { secs: sp, w: 3, layer: "hv" });
    s += PART("gen23", [526, 272, 150, 62], SYM.gen(560, 300, 26) + T(596, 296, "49,8 MW", "mu xs", "start") + T(596, 308, "15,75 kV", "mu xs", "start"), "gen");
    s += WIRE([[560, 236], [700, 236]], "", "gen") + '<circle class="pl-dot" cx="560" cy="236" r="3"/>' + SYM.breaker(720, 236) + WIRE([[727, 236], [760, 236], [760, 262]], "", "gen");
    s += PART("tr25aux", [732, 260, 130, 62], SYM.trafo(760, 292, 13) + T(780, 288, "10 MVA", "mu xs", "start") + T(780, 300, "15,75/6,3 kV", "mu xs", "start"), "gen mv");
    s += WIRE([[760, 312], [760, 470]], "pl-mv", "mv");
    // GT3 és GT4 generátorai a 6,3 kV-os sínen
    s += PART("gt34gen", [866, 270, 190, 64], SYM.gen(900, 300, 24) + SYM.gen(1020, 300, 24) + T(900, 344, "GT3", "mu xs") + T(1020, 344, "GT4", "mu xs"), "gen");
    s += WIRE([[900, 324], [900, 388]], "pl-mv", "mv") + SYM.breaker(900, 396) + WIRE([[900, 403], [900, 470]], "pl-mv", "mv");
    s += WIRE([[1020, 324], [1020, 388]], "pl-mv", "mv") + SYM.breaker(1020, 396) + WIRE([[1020, 403], [1020, 470]], "pl-mv", "mv");
    // 10 kV-os betáplálás
    s += T(1130, 96, "10 kV-os hálózat", "mu xs") + WIRE([[1130, 106], [1130, 176]], "pl-mv", "mv");
    s += PART("tr10", [1096, 172, 170, 62], SYM.trafo(1130, 204, 14) + T(1156, 200, "12,5 MVA", "mu xs", "start") + T(1156, 212, "10,5/6 kV", "mu xs", "start"), "mv");
    s += WIRE([[1130, 232], [1130, 290]], "pl-mv", "mv");
    s += PART("reactor", [1096, 290, 130, 46], R(1120, 292, 20, 40, "pl-sym") + T(1130, 317, "X", "b") + T(1156, 316, "8 Ω", "mu xs", "start"), "mv");
    s += WIRE([[1130, 334], [1130, 388]], "pl-mv", "mv") + SYM.breaker(1130, 396) + WIRE([[1130, 403], [1130, 470]], "pl-mv", "mv");
    // 6,3 kV-os sínek
    s += T(1190, 474, "6,3 kV-os sín", "mu xs", "start");
    s += PART("bus63", [316, 462, 880, 18], P.bus(320, 470, 1180, "mv", "pl-mv"), "mv");
    // motoros fogyasztók
    var mot = [[540, "tápszivattyú", ""], [620, "keringető", "szivattyú"], [700, "FVK-vissza-", "keringető"], [780, "tűzivíz-", "szivattyú"], [860, "égéslevegő-", "ventilátor"]], ms = "";
    mot.forEach(function (q) { ms += WIRE([[q[0], 470], [q[0], 498]], "pl-mv", "mv") + SYM.breaker(q[0], 506) + WIRE([[q[0], 513], [q[0], 538]], "pl-mv", "mv") + SYM.motor(q[0], 550, 12) + T(q[0], 580, q[1], "mu xs") + (q[2] ? T(q[0], 592, q[2], "mu xs") : ""); });
    s += PART("motors", [510, 490, 380, 116], ms, "mv");
    // vízkivételi mű
    s += WIRE([[420, 470], [420, 498]], "pl-mv", "mv") + SYM.breaker(420, 506) + WIRE([[420, 513], [420, 540]], "pl-mv", "mv");
    s += PART("wintake", [366, 536, 110, 60], R(370, 540, 100, 40, "pl-eq", 6) + T(420, 558, "vízkivételi mű", "mu xs") + T(420, 570, "I. és II. betáp", "mu xs"), "mv");
    // 0,4 kV
    s += WIRE([[980, 470], [980, 498]], "pl-mv", "mv") + SYM.breaker(980, 506) + WIRE([[980, 513], [980, 540]], "pl-mv", "mv");
    s += PART("tr04", [946, 536, 150, 56], SYM.trafo(980, 566, 13) + T(1002, 562, "1,6 MVA", "mu xs", "start") + T(1002, 574, "6,3/0,42 kV", "mu xs", "start"), "mv lv");
    s += WIRE([[980, 586], [980, 640]], "pl-lvw", "lv");
    s += PART("lvbus", [916, 634, 200, 22], P.bus(920, 644, 1110, "lv", "pl-lv"), "lv") + T(1120, 648, "0,4 kV", "mu xs", "start");
    return s;
  }

  // ============================================================ A JELENET
  SC.kelenfold = {
    id: "kelenfold", title: "Kelenföldi Erőmű – technológiai és villamos egyvonalas séma",
    lead: "Három gázturbina, két hő-hasznosító kazán, főgőzsín, gőzturbina, csúcskazánok, Duna-hűtés és távfűtés; a másik nézetben a 120 kV-os csatlakozás, a generátorkörök és a 6,3 kV-os segédüzem. Kattints egy elemre az adatlapjáért; szűrd az ábrát közeg szerint.",
    viewBox: "0 0 1300 700",
    alt: "A Kelenföldi Erőmű részletes rajza kattintható elemekkel: földgáz, GT3, GT4 és GT2 gázturbina, két hő-hasznosító kazán, főgőzsín, gőzturbina és generátor, kondenzátor, Duna vízkivételi mű, redukálók, távfűtési hőcserélők és hálózat, forróvíz-kazánok; villamos egyvonalas nézetben a 120 kV-os kapcsolóberendezés, blokk-transzformátorok, generátorok, a 6,3 kV-os segédüzem és a 0,4 kV-os főelosztók",
    variants: [{ id: "tech", label: "Technológiai séma" }, { id: "el", label: "Villamos egyvonalas séma" }],
    layers: function (v) {
      return v === "el" ? [{ id: "hv", label: "120 kV", color: "var(--c6)" }, { id: "gen", label: "Generátorkör (15,75 kV)", color: "var(--c6)" }, { id: "mv", label: "Segédüzem (6,3 és 10 kV)", color: "var(--c7)" }, { id: "lv", label: "Kisfeszültség (0,4 kV)", color: "var(--c4)" }] :
        [{ id: "gas", label: "Földgáz", color: "var(--c4)" }, { id: "flue", label: "Kipufogó- és füstgáz", color: "var(--c8)" }, { id: "steam", label: "Gőz", color: "var(--c2)" }, { id: "water", label: "Víz (kondenzátum)", color: "var(--c1)" }, { id: "river", label: "Duna-hűtővíz", color: "var(--c3)" }, { id: "dh", label: "Távfűtés", color: "var(--c5)" }, { id: "el", label: "Villamos kivezetés", color: "var(--c6)" }];
    },
    parts: KE,
    paramsTag: "a Kelenföldi Erőmű rajzairól; ahol nincs „rajz” jelölés, az leíró adat",
    controls: [
      { id: "eta", label: "A gázturbinák villamos hatásfoka", min: 30, max: 40, step: 1, value: 36, unit: "%", view: "tech" },
      { id: "r", label: "A kipufogóhő hasznosított hányada a kazánban", min: 70, max: 85, step: 1, value: 80, unit: "%", view: "tech" },
      { id: "s", label: "A gőz távfűtésre jutó hányada", min: 0, max: 100, step: 5, value: 50, unit: "%", view: "tech" },
      { id: "load", label: "A nagy blokk generátorának terhelése (a névleges látszólagos teljesítmény %-a)", min: 20, max: 100, step: 5, value: 80, unit: "%", view: "el" }
    ],
    scene: function (vals, v) { return v === "el" ? elScene(vals) : techScene(vals); },
    calc: function (vals, v) {
      if (v === "el") {
        var S = 156.5 * vals.load / 100, Pm = S * 0.85, Ig = S / (Math.sqrt(3) * 15.75), Ih = S / (Math.sqrt(3) * 132), tl = S / 180 * 100;
        return {
          rows: [["Látszólagos teljesítmény", nf(S, 1) + " MVA"], ["Hatásos teljesítmény (cos φ = 0,85)", nf(Pm, 1) + " MW"], ["Generátoráram 15,75 kV-on", nf(Ig, 2) + " kA"], ["Fázisáram a 132 kV-os oldalon", nf(Ih * 1000, 0) + " A"], ["A blokk-transzformátor terhelése", nf(tl, 0) + " %"]],
          formula: "S = terhelés · 156,5 MVA;  P = S · cos φ;  I = S / (√3 · U)",
          assume: "Feltevések (szemléltető): cos φ = 0,85, szimmetrikus háromfázisú terhelés; a névleges adatok (156,5 MVA, 15,75 kV, 132 kV, 180 MVA) az erőmű rajzáról valók. A számítás nem egy konkrét üzemállapot, hanem az összefüggések szemléltetése."
        };
      }
      var gt = vals.eta, ex = 0.9 * (100 - gt), qs = ex * vals.r / 100, qdh = 0.97 * qs * vals.s / 100, st = 0.30 * qs * (1 - vals.s / 100), el = gt + st;
      return {
        rows: [["Gázturbinák villamos energiája (100 MWh tüzelőanyagra vetítve)", nf(gt, 1) + " MWh"], ["A kazánokban hasznosított hő (gőz)", nf(qs, 1) + " MWh"], ["Távfűtésre jutó hő", nf(qdh, 1) + " MWh"], ["Gőzturbina villamos energiája", nf(st, 1) + " MWh"], ["Összes villamos energia", nf(el, 1) + " MWh"]],
        formula: "E<sub>GT</sub> = η · 100;  Q<sub>gőz</sub> = 0,9 · (100 − E<sub>GT</sub>) · r;  Q<sub>távfűtés</sub> = 0,97 · s · Q<sub>gőz</sub>;  E<sub>gőzturbina</sub> = 0,30 · (1 − s) · Q<sub>gőz</sub>",
        assume: "Feltevések (nagyságrendek, nem egy konkrét gép adatai): a kipufogógáz hőjének 10 %-a a kazánig nem jut el, a hőcserélő hatásfoka 97 %, a gőzturbina villamos hatásfoka a neki jutó gőz hőjére 30 %. A számítás 100 MWh betáplált tüzelőanyag-energiára vonatkozik, nem a kelenföldi gépek teljesítményére."
      };
    },
    intro: "A gázturbinák kipufogóhőjéből a hő-hasznosító kazán gőzt állít elő; a gőz részben a gőzturbinát hajtja, részben a távfűtést látja el. A feliratos nyomás-, hőmérséklet- és transzformátoradatok az erőmű rajzairól valók.",
    note: "A séma az erőmű szerkezetét és a rajzain olvasható adatokat szemlélteti; a gépek teljesítményét és a belső gépkódokat nem közöljük. A csúszkákkal kiszámolt értékek szemléltetők, nem egy konkrét üzemállapot vagy egy konkrét blokk mérései (nem egy konkrét gép adatai)."
  };
  if (typeof module !== "undefined" && module.exports) module.exports = SC;
})(typeof window !== "undefined" ? window : globalThis);
