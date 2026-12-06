/* GridFlow – a „Hogyan működik?” ábrák: jelenetek és lépésszövegek (szélerőmű, napelem, gázturbina, atomerőmű, rendszeregyensúly, vízerőmű).
   Az ábrák általános fizikai elvet mutatnak; a rajzolt arányok és sebességek szemléltetők, nem egy konkrét gép adatai.
   A jelenetek tiszta függvények (variáns → SVG szöveg); a lépésszövegek a Node-tesztben is ellenőrizhetők (tests/test_gfexplain.js). */
(function (root) {
  "use strict";
  var E = root.GFExplain || (typeof require !== "undefined" ? require("./gfexplain.js") : null);
  var T = E.label, G = E.g, ST = E.stream, AR = E.arrow;
  var SC = {};

  function rect(x, y, w, h, cls, rx) { return '<rect class="' + (cls || "ex-solid") + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' + (rx ? ' rx="' + rx + '"' : "") + "/>"; }
  function line(pts, cls) { return '<path class="ex-line ' + (cls || "") + '" d="' + pts.map(function (p, i) { return (i ? "L" : "M") + p[0] + " " + p[1]; }).join(" ") + '"/>'; }
  function circ(x, y, r, cls) { return '<circle class="' + (cls || "ex-solid") + '" cx="' + x + '" cy="' + y + '" r="' + r + '"/>'; }
  function poly(pts, cls) { return '<polygon class="' + (cls || "ex-solid") + '" points="' + pts.map(function (p) { return p.join(","); }).join(" ") + '"/>'; }
  function gen(x, y, r, s) { return G(s || "*", circ(x, y, r, "ex-sym") + T(x, y + 5, "G", "ex-b ex-keep")); }
  function pylon(x, y, s) { return G(s || "*", line([[x, y + 40], [x - 16, y - 10], [x + 16, y - 10], [x, y + 40]]) + line([[x - 22, y + 4], [x + 22, y + 4]]) + line([[x - 16, y - 10], [x - 16, y - 20]]) + line([[x + 16, y - 10], [x + 16, y - 20]])); }
  function sea(y, h) { return '<rect class="ex-water" x="0" y="' + y + '" width="720" height="' + h + '"/>'; }

  // ---------------------------------------------------------------- szélerőmű
  SC.wind = {
    id: "szel", title: "Hogyan működik egy szélerőmű?",
    lead: "A szél mozgási energiájából a rotor forgási energiát, a generátor villamos energiát, a frekvenciaváltó pedig a hálózattal szinkron váltakozó feszültséget állít elő.",
    variants: [{ id: "hajtomuves", label: "Hajtóműves" }, { id: "direkt", label: "Direkt hajtású" }],
    viewBox: "0 0 720 400",
    alt: "Szélerőmű vázlata: rotor, hajtómű vagy direkt hajtású generátor, frekvenciaváltó, transzformátor és hálózat",
    steps: function (v) {
      var geared = v !== "direkt";
      return [
        { t: "A szél mozgási energiát hordoz", x: "A mozgó levegő teljesítménye a szélsebesség harmadik hatványával nő (P = ½·ρ·A·v³·cp), ezért kis sebességnövekedés is sokkal nagyobb teljesítményt jelent. A rotor a szélenergiának csak egy részét hasznosíthatja: az elméleti felső korlát a Betz-határ, kb. 59 %." },
        { t: "A lapátok forgatják a rotort", x: "A lapát profilja a repülőgép-szárnyhoz hasonlóan felhajtóerőt kelt, ez forgatónyomatékot ad a rotor tengelyén. A nagy rotor lassan forog; az ábrán látható fordulatszám csak szemléltet." },
        geared ?
          { t: "A hajtómű felgyorsítja a forgást", x: "A lassú (jellemzően percenként néhány tíz fordulatú) rotortengelyt a hajtómű nagyságrendileg ezerszeres sebességű (percenként ezer-ezerötszáz körüli fordulatú) generátortengellyé alakítja. A hajtómű a kopó, karbantartást igénylő rész." } :
          { t: "Nincs hajtómű: a generátor közvetlenül forog", x: "A direkt hajtású kivitelben a generátor a rotorral azonos, lassú fordulaton forog, ezért sok pólusú, nagy átmérőjű. Nincs hajtómű, így kevesebb a kopó alkatrész, viszont nagyobb és nehezebb a gondola." },
        { t: "A generátor villamos energiát termel", x: "A forgó mágneses tér feszültséget indukál az állórész tekercseiben. A generátor villamos teljesítményt (W) ad le; a megtermelt villamos energia (Wh) a teljesítmény és a termelési idő szorzata." },
        { t: "A frekvenciaváltó a hálózathoz igazítja", x: "A generátor feszültségének frekvenciája a rotor fordulatszámával változik. Az átalakító (egyenirányító és inverter) ebből 50 Hz-es, a hálózattal szinkron váltakozó feszültséget állít elő. Emiatt a rotor fordulatszáma és a hálózati frekvencia nincs mechanikusan összekötve: a szélerőmű önmagában nem ad forgó tömeget a rendszernek." },
        { t: "Transzformátor és hálózat", x: "A transzformátor a feszültséget a csatlakozási szintre emeli, onnan a villamos energia a hálózatba kerül. A termelést a szélsebesség és a hálózati korlátok szabják meg; amit a hálózat nem tud fogadni, azt le kell szabályozni." },
        { t: "Szabályozás: lapátszög és gondolairány", x: "A lapátszög-állítás (pitch) a lapátot szélnek vagy szél ellen forgatja, így tartja a teljesítményt a névleges értéken, és nagyon erős szélnél védekezésül leállítja a gépet. A gondola elforgatása (yaw) a rotort a szél irányába állítja." }
      ];
    },
    scene: function (v) {
      var geared = v !== "direkt", s = "";
      s += '<path class="ex-ground" d="M0 372 L720 372"/>';
      // szélvonalak
      s += G("1", [ST([[20, 120], [150, 120]], "ex-c1", 1.6), ST([[10, 185], [150, 185]], "ex-c1", 1.3), ST([[20, 250], [150, 250]], "ex-c1", 1.8)].join("") + T(70, 100, "szél", "ex-mu"));
      // torony
      s += G("*", poly([[326, 218], [344, 218], [350, 372], [320, 372]], "ex-solid"));
      // gondola
      s += G("*", rect(215, 150, 200, 66, "ex-solid", 10));
      // rotor (forog)
      var blades = "";
      [0, 120, 240].forEach(function (a) { blades += '<g transform="rotate(' + a + " 225 183)\"><path class=\"ex-fill1\" d=\"M221 183 L218 90 Q225 70 232 90 L229 183 Z\"/></g>"; });
      s += G("1-7", '<g class="ex-spin" style="transform-box:view-box;transform-origin:225px 183px;animation-duration:7s">' + blades + "</g>" + circ(225, 183, 11, "ex-sym"));
      s += G("2", T(225, 62, "lapátok: felhajtóerő → forgatónyomaték", "ex-b"));
      // tengely, hajtómű, generátor
      if (geared) {
        s += G("3", line([[236, 183], [282, 183]], "ex-thick") + rect(282, 160, 50, 46, "ex-fill2", 6) + T(307, 128, "hajtómű", "ex-b") + T(307, 142, "lassú → gyors", "ex-mu") + line([[332, 183], [350, 183]], "ex-thick"));
        s += G("4", rect(350, 163, 58, 40, "ex-fill3", 6) + T(390, 142, "generátor", "ex-b"));
        s += G("3-4", '<g class="ex-spin" style="transform-box:view-box;transform-origin:307px 183px;animation-duration:1.4s"><path class="ex-line" d="M298 183 H316 M307 174 V192"/></g><g class="ex-spin" style="transform-box:view-box;transform-origin:379px 183px;animation-duration:.9s"><path class="ex-line" d="M370 183 H388 M379 174 V192"/></g>');
      } else {
        s += G("3-4", rect(240, 152, 118, 62, "ex-fill3", 14) + '<g class="ex-spin" style="transform-box:view-box;transform-origin:299px 183px;animation-duration:7s"><path class="ex-line" d="M262 183 H336 M299 160 V206 M270 156 L328 210 M270 210 L328 156"/></g>' + T(312, 236, "sokpólusú, lassan forgó", "ex-b", "end") + T(312, 252, "generátor", "ex-b", "end"));
        s += G("3", T(312, 268, "nincs hajtómű", "ex-mu", "end"));
      }
      // villamos út: generátor → torony → frekvenciaváltó → transzformátor → hálózat
      var gx = geared ? 380 : 340;
      s += G("4-6", line([[gx, 203], [gx, 216], [335, 216], [335, 300], [380, 300]], "ex-c2 ex-thick"));
      s += G("4-6", ST([[gx, 203], [gx, 216], [335, 216], [335, 300], [380, 300]], "ex-c2", 1.2));
      s += G("5", rect(380, 276, 92, 48, "ex-fill2", 6) + T(426, 297, "frekvencia-", "ex-b") + T(426, 313, "váltó", "ex-b") + T(426, 344, "változó f → 50 Hz", "ex-mu"));
      s += G("5-6", line([[472, 300], [520, 300]], "ex-c2 ex-thick") + ST([[472, 300], [520, 300]], "ex-c2", 1));
      s += G("6", rect(520, 278, 66, 44, "ex-fill2", 6) + circ(542, 300, 11, "ex-sym") + circ(564, 300, 11, "ex-sym") + T(553, 344, "transzformátor", "ex-b"));
      s += G("6", line([[586, 300], [640, 300]], "ex-c2 ex-thick") + ST([[586, 300], [640, 300]], "ex-c2", 1) + pylon(660, 290, "6"));
      // szabályozás
      s += G("7", '<path class="ex-line ex-c3" d="M196 128 A44 44 0 0 1 226 99"/>' + AR(226, 99, 25, "ex-c3") + T(150, 112, "lapátszög", "ex-b") + '<path class="ex-line ex-c3" d="M236 236 Q270 262 308 236"/>' + AR(308, 236, -50, "ex-c3") + T(272, 282, "gondolairány", "ex-b"));
      return s;
    },
    note: "Az ábra az elvet mutatja: az arányok és a mozgás sebessége szemléltetők, nem egy konkrét típus adatai."
  };

  // ---------------------------------------------------------------- napelem
  SC.solar = {
    id: "nap", title: "Hogyan termel villamos energiát egy napelem?",
    lead: "A fény a félvezetőben elektronokat szabadít fel, ebből egyenáram lesz, az inverter pedig a hálózattal szinkron váltakozó feszültséget állít elő.",
    viewBox: "0 0 720 400",
    alt: "Napelem vázlata: napsugárzás, napelem-cella, egyenáramú kör, inverter, transzformátor és hálózat",
    steps: function () {
      return [
        { t: "A napsugárzás energiát szállít", x: "A felületre érkező sugárzás teljesítménye (W/m²) a napmagasságtól, a felhőzettől és a panel dőlésszögétől függ. A termelés a besugárzással közel arányos, ezért éjjel nulla, és napközben a legnagyobb." },
        { t: "A cellában elektron–lyuk párok keletkeznek", x: "A fény fotonjai a félvezető (jellemzően szilícium) elektronjait magasabb energiaállapotba lökik. A p–n átmenet belső villamos tere a töltéseket szétválasztja, így a cella két érintkezője között feszültség keletkezik." },
        { t: "Egyenáram folyik a panelekben", x: "A cellák sorba és párhuzamosan kötve adják a panel és a string feszültségét és áramerősségét (V, A). A kimenet egyenáramú (DC): a teljesítmény W-ban a feszültség és az áramerősség szorzata." },
        { t: "Az inverter váltakozó feszültséget állít elő", x: "Az inverter a DC-t 50 Hz-es váltakozó feszültséggé (AC) alakítja, és a hálózat frekvenciájához szinkronizál. Közben a munkapont-követés (MPPT) mindig a pillanatnyi besugárzáshoz és hőmérséklethez legjobban illő feszültségen tartja a stringet." },
        { t: "Transzformátor és hálózat", x: "A transzformátor a csatlakozási feszültségszintre emeli a feszültséget, innen a villamos energia a hálózatba kerül. A háztartási méretű rendszerek közvetlenül az épület hálózatára csatlakoznak." },
        { t: "Mit befolyásol még?", x: "A cella hőmérséklete: minél melegebb, annál kisebb a hatásfok. Az árnyékolás és a szennyeződés is csökkenti a termelést. A napelem nem forgó gép, ezért önmagában nem ad forgó tömeget (mozgási energiát) a villamosenergia-rendszernek." }
      ];
    },
    scene: function () {
      var s = "";
      s += '<path class="ex-ground" d="M0 372 L720 372"/>';
      // nap
      s += G("1", '<g class="ex-spin" style="transform-box:view-box;transform-origin:80px 70px;animation-duration:30s"><path class="ex-line ex-c2" d="M80 20 V34 M80 106 V120 M30 70 H44 M116 70 H130 M45 35 L55 45 M105 95 L115 105 M115 35 L105 45 M55 95 L45 105"/></g>' + circ(80, 70, 22, "ex-fill2"));
      s += G("1-2", [ST([[110, 92], [195, 205]], "ex-c2", 1.4), ST([[135, 82], [230, 195]], "ex-c2", 1.4), ST([[160, 75], [265, 190]], "ex-c2", 1.4)].join("") + T(150, 150, "besugárzás (W/m²)", "ex-b", "start"));
      // panel
      var cells = "";
      for (var i = 1; i < 6; i++) cells += '<path class="ex-line" d="M' + (120 + i * 33) + " " + (240 - i * 5) + " L" + (140 + i * 33) + " " + (300 - i * 5) + '"/>';
      for (var j = 1; j < 3; j++) cells += '<path class="ex-line" d="M' + (120 + j * 6.7) + " " + (240 + j * 20) + " L" + (320 + j * 6.7) + " " + (210 + j * 20) + '"/>';
      s += G("*", poly([[120, 240], [320, 210], [340, 270], [140, 300]], "ex-fill1") + cells + line([[230, 285], [230, 372]]) + line([[190, 296], [180, 372]]) + line([[270, 280], [280, 372]]));
      s += T(352, 296, "napelem-panel", "ex-mu", "start");
      // cella-nagyítás
      s += G("2", rect(420, 40, 190, 120, "ex-solid", 6) + rect(420, 40, 190, 34, "ex-fill3") + rect(420, 74, 190, 20, "ex-fill2") + rect(420, 94, 190, 66, "ex-fill1") + T(440, 64, "n-réteg", "ex-b", "start") + T(515, 88, "p–n átmenet", "ex-mu") + T(515, 132, "p-réteg", "ex-b") + '<circle class="ex-pulse" cx="470" cy="118" r="5" fill="var(--c3)"/><circle class="ex-pulse" cx="540" cy="104" r="5" fill="var(--c3)" style="animation-delay:.8s"/>' + ST([[470, 110], [470, 48], [585, 48]], "ex-c3", 1.6) + T(515, 180, "elektronok a külső áramkörbe", "ex-mu"));
      s += G("2", '<path class="ex-line ex-c2" d="M388 20 L440 52"/>' + AR(440, 52, 31, "ex-c2") + T(366, 18, "foton", "ex-mu"));
      s += G("2", '<path class="ex-line" stroke-dasharray="4 4" d="M300 215 L420 100"/>');
      // egyenáramú kör -> inverter -> transzformátor -> hálózat
      s += G("3-6", line([[230, 293], [230, 340], [390, 340]], "ex-c1 ex-thick"));
      s += G("3-4", ST([[230, 293], [230, 340], [390, 340]], "ex-c1", 1.4) + T(300, 328, "egyenáram (DC)", "ex-b"));
      s += G("4", rect(390, 316, 92, 48, "ex-fill3", 6) + T(436, 337, "inverter", "ex-b") + T(436, 353, "DC → AC 50 Hz", "ex-mu") + T(482, 384, "MPPT: munkapont-követés", "ex-mu", "end"));
      s += G("4-6", line([[482, 340], [530, 340]], "ex-c2 ex-thick") + ST([[482, 340], [530, 340]], "ex-c2", 1));
      s += G("5", rect(530, 318, 66, 44, "ex-fill2", 6) + circ(552, 340, 11, "ex-sym") + circ(574, 340, 11, "ex-sym") + T(563, 384, "transzformátor", "ex-b"));
      s += G("5-6", line([[596, 340], [640, 340]], "ex-c2 ex-thick") + ST([[596, 340], [640, 340]], "ex-c2", 1) + pylon(660, 330, "5-6"));
      s += G("6", T(365, 210, "meleg → kisebb hatásfok", "ex-b", "start") + '<path class="ex-line ex-c2" d="M340 216 C 345 200, 350 200, 355 216"/>');
      return s;
    },
    note: "Az ábra az elvet mutatja: a cella rétegei és a méretarányok szemléltetők, nem egy konkrét gyártó termékét ábrázolják."
  };

  // ---------------------------------------------------------------- gázturbina
  SC.gas = {
    id: "gaz", title: "Hogyan működik egy gázturbinás erőmű?",
    lead: "Levegőt sűrítünk, földgázzal elégetjük, a forró gáz turbinát forgat, a turbina a kompresszort és a generátort hajtja. Kombinált ciklusban a kipufogó hőjéből gőz készül, és második turbina forog.",
    variants: [{ id: "egyszeru", label: "Gázturbina (egyszerű ciklus)" }, { id: "kombinalt", label: "Kombinált ciklus" }],
    viewBox: "0 0 720 400",
    alt: "Gázturbinás erőmű vázlata: kompresszor, égőtér, turbina, generátor, kipufogó, kombinált ciklusnál hőhasznosító kazán, gőzturbina és kondenzátor",
    steps: function (v) {
      var cc = v === "kombinalt";
      var a = [
        { t: "A kompresszor sűrített levegőt készít", x: "A kompresszor beszívja a külső levegőt, és nagy nyomásra sűríti. Ez a turbina teljesítményének jelentős részét igényli; a kompresszor és a turbina közös tengelyen forog." },
        { t: "Az égőtérben földgázt égetünk", x: "A sűrített levegőhöz földgázt adagolunk, és folyamatosan elégetjük. A forró égéstermék nyomása nagy, hőmérséklete több száz fok; ebben van a ciklus energiája. A földgázt a hálózat és a tárolók adják." },
        { t: "A forró gáz a turbinában kitágul", x: "A gáz a turbinalapátokon kitágul, és forgatja a tengelyt. A turbina teljesítményének egy része a kompresszort hajtja, a maradék a generátort: ez a hasznos munka." },
        { t: "A generátor a hálózat frekvenciáján forog", x: "A generátor szinkron gép: a forgórész fordulatszáma a hálózati frekvenciához kötött (kétpólusú gépnél 50 Hz-nél 3000 fordulat/perc). A forgó tömeg mozgási energiát ad a rendszernek, ami a frekvencia stabilitását segíti." }
      ];
      if (cc) a.push({ t: "A kipufogó hője gőzt fejleszt", x: "A kipufogógáz még mindig forró: a hőhasznosító kazán (HRSG) ebből gőzt fejleszt. A gőz a második, gőzturbinát hajtja, ami újabb generátort forgat. Kondenzátor és hűtővíz zárja a gőzkört." },
        { t: "Hatásfok és szabályozhatóság", x: "A kombinált ciklus ugyanabból a gázból lényegesen több villamos energiát termel, mint az egyszerű ciklus; a pontos hatásfok a géptől és a terheléstől függ. A gázerőművek percek alatt szabályozhatók, ezért a megújulók ingadozását gyakran ők egyenlítik ki." });
      else a.push({ t: "A kipufogó hője elvész, vagy hasznosítható", x: "Egyszerű ciklusban a kipufogógáz hője a légkörbe távozik, ezért a hatásfok alacsonyabb. Gyors indításra és terhelésváltoztatásra viszont alkalmas, ezért csúcsidőszaki és szabályozási feladatra is használják." },
        { t: "Mire jó a gázerőmű a rendszerben?", x: "A gyorsan indítható gázgépek a termelés és a fogyasztás eltéréseit egyenlítik ki, például amikor a nap lenyugszik vagy a szél elül. Kombinált ciklusban (lásd a másik kivitel) ugyanabból a gázból lényegesen több villamos energia nyerhető." });
      return a;
    },
    scene: function (v) {
      var cc = v === "kombinalt", s = "";
      s += '<path class="ex-ground" d="M0 372 L720 372"/>';
      // levegő be
      s += G("1", ST([[20, 170], [92, 170]], "ex-c1", 1.4) + T(52, 150, "levegő", "ex-b"));
      s += G("1-3", poly([[92, 130], [212, 150], [212, 190], [92, 210]], "ex-fill1") + T(152, 232, "kompresszor", "ex-b"));
      s += G("1-3", '<g class="ex-spin" style="transform-box:view-box;transform-origin:130px 170px;animation-duration:1.1s"><path class="ex-line" d="M130 140 V200 M110 170 H150"/></g>');
      s += G("2", rect(212, 140, 84, 60, "ex-fill2", 6) + '<path class="ex-pulse" fill="var(--c2)" d="M254 190 C236 172, 246 160, 254 148 C262 160, 272 172, 254 190 Z"/>' + T(254, 232, "égőtér", "ex-b") + ST([[254, 70], [254, 140]], "ex-c3", 1.4) + T(254, 58, "földgáz", "ex-b"));
      s += G("3", poly([[296, 150], [402, 128], [402, 212], [296, 190]], "ex-fill2") + T(350, 232, "turbina", "ex-b") + '<g class="ex-spin" style="transform-box:view-box;transform-origin:350px 170px;animation-duration:1.1s"><path class="ex-line" d="M350 138 V202 M322 170 H378"/></g>');
      // tengely
      s += G("*", line([[92, 170], [490, 170]], "ex-thick"));
      s += G("*", circ(472, 170, 30, "ex-fill3") + T(472, 175, "G", "ex-b ex-keep") + T(472, 218, "generátor", "ex-b"));
      s += G("3-4", '<g class="ex-spin" style="transform-box:view-box;transform-origin:472px 170px;animation-duration:1.1s"><path class="ex-line" d="M450 170 H494 M472 148 V192"/></g>');
      s += G("4", T(472, 234, "3000 ford./perc → 50 Hz", "ex-mu"));
      if (cc) {
        s += G("5", ST([[402, 150], [402, 70], [610, 70], [610, 100]], "ex-c2", 1.6) + T(480, 58, "kipufogógáz", "ex-b"));
        s += G("5", rect(550, 100, 120, 100, "ex-fill2", 8) + T(610, 148, "hőhasznosító", "ex-b") + T(610, 164, "kazán (gőz)", "ex-b"));
        s += G("5", ST([[610, 200], [610, 250]], "ex-c1", 1.4));
        s += G("5", poly([[560, 262], [650, 244], [650, 316], [560, 298]], "ex-fill1") + T(605, 334, "gőzturbina", "ex-b") + circ(682, 280, 20, "ex-fill3") + T(682, 285, "G", "ex-b ex-keep") + line([[650, 280], [662, 280]], "ex-thick"));
        s += G("5", '<g class="ex-spin" style="transform-box:view-box;transform-origin:605px 280px;animation-duration:1.4s"><path class="ex-line" d="M605 255 V305 M580 280 H630"/></g>');
        s += G("5", rect(380, 270, 140, 56, "ex-solid", 8) + T(450, 294, "kondenzátor", "ex-b") + T(450, 312, "hűtővíz", "ex-mu") + ST([[560, 280], [520, 280]], "ex-c1", 1.4) + ST([[450, 326], [450, 366], [700, 366], [700, 150], [670, 150]], "ex-c1", 3));
        s += G("6", T(200, 352, "közös hasznosítás: több villamos energia ugyanabból a gázból", "ex-b", "start"));
      } else {
        s += G("5", ST([[402, 150], [402, 90], [500, 90]], "ex-c2", 1.6) + T(560, 94, "kipufogógáz", "ex-b") + T(560, 112, "(hő a légkörbe)", "ex-mu"));
        s += G("6", T(360, 330, "gyorsan indítható, szabályozható", "ex-b"));
      }
      return s;
    },
    note: "Az ábra az elvet mutatja; a rajzolt méretek és a mozgás sebessége szemléltetők, nem egy konkrét gép adatai."
  };

  // ---------------------------------------------------------------- atomerőmű
  SC.nuclear = {
    id: "atom", title: "Hogyan működik egy nyomottvizes atomerőmű?",
    lead: "A hasadás hőt termel, a nyomás alatt forrás nélkül keringő primer víz a gőzfejlesztőben gőzt készít, a gőz turbinát forgat; a gőzt a kondenzátorban folyóvíz hűti vissza.",
    viewBox: "0 0 720 400",
    alt: "Nyomottvizes atomerőmű vázlata: reaktor, primerkör, gőzfejlesztő, turbina és generátor, kondenzátor és a folyóvizes hűtés",
    steps: function () {
      return [
        { t: "A hasadás hőt termel", x: "A fűtőelemekben az urán-235 atommagjai neutronok hatására hasadnak, és hő szabadul fel. A neutronokat a víz lassítja (moderátor), így a láncreakció fennmarad." },
        { t: "A szabályozórudak szabályozzák a reakciót", x: "A neutronokat elnyelő szabályozórudak mélyebb vagy sekélyebb behelyezésével állítható a reaktor teljesítménye; vészhelyzetben a rudak lehullanak, és leállítják a láncreakciót." },
        { t: "A primerkör elszállítja a hőt", x: "A reaktoron átáramló víz felmelegszik. A magas nyomás miatt nem forr fel. A primerkör zárt: a radioaktív víz nem hagyja el az épületet." },
        { t: "A gőzfejlesztő a hőt a szekunder körnek adja", x: "A gőzfejlesztőben a primer víz csöveken keresztül melegíti a szekunder kör vizét, amely gőzzé alakul. A két kör vize nem keveredik, csak a hő megy át." },
        { t: "A turbina és a generátor", x: "A nagy nyomású gőz a turbinán kitágul, és forgatja a generátort, ami villamos energiát termel. Az atomerőművi blokkok nagy, szinkron generátorai a rendszernek forgó tömeget is adnak." },
        { t: "A kondenzátor és a hűtővíz", x: "A turbinából kijövő gőzt a kondenzátor csövei vízzé hűtik: a hőt a folyóvíz viszi el. Ez a hő a termikus erőmű elkerülhetetlen hulladékhője; a hűtővíz felmelegedve visszatér a folyóba. A kondenzátum a tápszivattyúkon át visszamegy a gőzfejlesztőbe." },
        { t: "Mi korlátozza a termelést?", x: "A folyóba visszabocsátott víz hőmérsékletére környezetvédelmi határérték vonatkozik, ezért nagyon meleg vagy nagyon alacsony vízállású időszakban a blokkok teljesítményét csökkenteni kell. Ez nyilvánosan közölt üzemi gyakorlat; az ábra a mechanizmust mutatja." }
      ];
    },
    scene: function () {
      var s = "";
      // folyó
      s += sea(338, 62);
      s += G("6-7", '<path class="ex-line ex-c1" d="M0 352 q20 -8 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0"/>' + T(70, 384, "folyó (hűtővíz)", "ex-b"));
      // reaktor
      s += G("1-3", rect(40, 100, 92, 176, "ex-solid", 22));
      s += G("1", '<path class="ex-line ex-c2" d="M62 170 V256 M80 170 V256 M98 170 V256 M116 170 V256"/><rect class="ex-hot ex-pulse" x="56" y="170" width="68" height="86"/>' + T(86, 292, "reaktor", "ex-b") + T(86, 308, "hasadás → hő", "ex-mu"));
      s += G("2", '<g class="ex-bob"><path class="ex-line ex-c3 ex-thick" d="M71 110 V190 M89 110 V190 M107 110 V190"/></g>' + T(86, 98, "szabályozórudak", "ex-b"));
      // primerkör
      s += G("3-4", ST([[132, 140], [220, 140]], "ex-c2", 1.6) + ST([[220, 250], [172, 250], [132, 250]], "ex-c1", 1.6));
      s += G("3-4", circ(172, 250, 13, "ex-sym") + '<g class="ex-spin" style="transform-box:view-box;transform-origin:172px 250px;animation-duration:1.2s"><path class="ex-line" d="M162 250 H182 M172 240 V260"/></g>' + T(172, 284, "keringtető szivattyú", "ex-mu"));
      s += G("3", T(176, 122, "primerkör", "ex-b") + T(176, 136, "(nyomás alatt)", "ex-mu"));
      // gőzfejlesztő
      s += G("4-5", rect(220, 90, 76, 190, "ex-solid", 20));
      s += G("4", '<path class="ex-line ex-c2" d="M236 140 H282 M236 250 H282 M282 140 V250 M236 150 H272 M236 240 H272"/><rect class="ex-water" x="224" y="94" width="68" height="60"/>' + T(258, 326, "gőzfejlesztő", "ex-b"));
      // szekunderkör
      s += G("4-5", ST([[258, 90], [258, 52], [400, 52]], "ex-c3", 1.6) + T(330, 40, "gőz", "ex-b"));
      s += G("5", poly([[400, 36], [490, 18], [490, 90], [400, 68]], "ex-fill3") + T(445, 110, "turbina", "ex-b") + circ(540, 54, 24, "ex-sym") + T(540, 59, "G", "ex-b ex-keep") + T(540, 96, "generátor", "ex-b") + line([[490, 54], [516, 54]], "ex-thick"));
      s += G("5", '<g class="ex-spin" style="transform-box:view-box;transform-origin:445px 54px;animation-duration:1.4s"><path class="ex-line" d="M445 30 V78 M422 54 H468"/></g>');
      s += G("5-6", ST([[470, 90], [470, 160]], "ex-c3", 1.6));
      s += G("6", rect(390, 160, 170, 74, "ex-solid", 10) + '<rect class="ex-water" x="392" y="162" width="166" height="70"/>' + T(475, 214, "kondenzátor", "ex-b"));
      s += G("6-7", ST([[620, 340], [620, 197], [560, 197]], "ex-c1", 2.2) + ST([[390, 197], [350, 197], [350, 340]], "ex-c1", 2.2) + T(628, 190, "hűtővíz be", "ex-mu", "start") + T(358, 254, "hűtővíz ki", "ex-mu", "start"));
      s += G("6", ST([[440, 234], [440, 300], [262, 300], [262, 280]], "ex-c1", 1.8) + circ(440, 266, 12, "ex-sym") + T(424, 270, "tápszivattyú", "ex-mu", "end"));
      // hőmérsékletkorlát
      s += G("7", rect(335, 270, 26, 56, "ex-fill2", 6) + T(360, 330, "melegebb víz visszatér", "ex-b", "start") + '<path class="ex-line ex-c2" d="M348 322 V288"/><circle class="ex-pulse" cx="348" cy="322" r="5" fill="var(--c2)"/>' + T(540, 268, "határérték:", "ex-b") + T(540, 284, "a visszabocsátott víz", "ex-b") + T(540, 300, "hőmérséklete →", "ex-b") + T(540, 316, "teljesítménycsökkentés", "ex-b"));
      return s;
    },
    note: "Az ábra az elvet mutatja egy nyomottvizes blokkon; a méretek, a mozgás és a rajzolt elrendezés szemléltetők. Konkrét nyomás- és hőmérséklet-értékeket a típus műszaki dokumentációja tartalmaz."
  };

  // ---------------------------------------------------------------- rendszeregyensúly és frekvencia
  SC.balance = {
    id: "egyensuly", title: "Rendszeregyensúly és frekvencia",
    lead: "A villamos energiát nem lehet nagy mennyiségben tárolni: a termelésnek minden pillanatban egyenlőnek kell lennie a fogyasztással. A hálózati frekvencia mutatja, hogy ez teljesül-e.",
    viewBox: "0 0 720 400",
    alt: "Mérleg a termelés és a fogyasztás egyensúlyáról, forgó tömeg és a frekvencia lefutása egy hiány esetén",
    steps: function () {
      return [
        { t: "Egyensúly: a termelés egyenlő a fogyasztással", x: "Amikor a termelés (és az import) pontosan fedezi a fogyasztást (és az exportot), a szinkron gépek forgása egyenletes, és a frekvencia a névleges 50 Hz." },
        { t: "A fogyasztás hirtelen nő (vagy egy blokk kiesik)", x: "Ha hiány keletkezik, a hiányzó villamos teljesítményt a forgó gépek mozgási energiájából kapja a rendszer: a gépek lelassulnak, ezért a frekvencia esni kezd." },
        { t: "A forgó tömeg lassítja az esést", x: "Minél nagyobb a rendszer forgó tömege (a szinkron gépek mozgási energiája), annál lassabban esik a frekvencia. A napelem és az inverteres szélerőmű nem ad forgó tömeget, ezért több ilyen termelésnél gyorsabb lehet a frekvenciaváltozás." },
        { t: "Primer szabályozás (FCR): másodpercek", x: "A gépek szabályozói a frekvenciaeltérésre maguktól, másodpercek alatt növelik a teljesítményt. Ez megállítja az esést, de a frekvencia még nem tér vissza 50 Hz-re." },
        { t: "Szekunder szabályozás (aFRR): percek", x: "A rendszerirányító központi jelzése néhány perc alatt automatikusan átveszi a primer tartalék szerepét, és a frekvenciát az 50 Hz felé viszi vissza. Ezért van szükség automatikus tartalékra." },
        { t: "Tercier szabályozás (mFRR): több perc", x: "A rendszerirányító kézi indítású tartalékot rendel el, és ezzel felszabadítja a gyorsabb tartalékokat. Az eltérések elszámolása a kiegyenlítő energia piacán történik." },
        { t: "Visszatér az egyensúly", x: "A termelés újra fedezi a fogyasztást, a frekvencia visszaáll a névleges értékre. A rendszerirányító a tartalékokat visszatölti, hogy a következő zavart is kezelni tudja." }
      ];
    },
    scene: function () {
      var s = "";
      s += '<path class="ex-ground" d="M0 372 L720 372"/>';
      // mérleg: állvány
      s += G("*", poly([[160, 250], [180, 250], [170, 190]], "ex-solid") + line([[130, 260], [210, 260]], "ex-thick"));
      var beam = function (rot) {
        return '<g transform="rotate(' + rot + ' 170 190)">' + line([[40, 190], [300, 190]], "ex-thick") + line([[60, 190], [60, 220]]) + line([[280, 190], [280, 220]]) + rect(20, 220, 80, 12, "ex-fill2", 3) + rect(240, 220, 80, 12, "ex-fill1", 3) + T(60, 252, "termelés", "ex-b") + T(280, 252, "fogyasztás", "ex-b") + "</g>";
      };
      s += G("1 5-7", beam(0) + T(170, 160, "P(termelés) = P(fogyasztás)", "ex-b"));
      s += G("2-4", beam(7) + T(170, 160, "hiány: a fogyasztás nagyobb", "ex-b"));
      // forgó tömeg
      s += G("*", circ(170, 330, 26, "ex-sym") + '<g class="ex-spin" style="transform-box:view-box;transform-origin:170px 330px;animation-duration:3s"><path class="ex-line" d="M170 304 V356 M144 330 H196 M152 312 L188 348 M152 348 L188 312"/></g>' + T(170, 376, "forgó tömeg (mozgási energia)", "ex-mu"));
      s += G("2-3", '<path class="ex-line ex-c2" d="M196 330 Q250 330 262 272"/>' + AR(262, 272, -80, "ex-c2") + T(300, 310, "mozgási energiát ad le", "ex-b", "start"));
      // frekvenciadiagram
      s += G("*", '<path class="ex-line" d="M390 40 V300 H700" /><path class="ex-line" stroke-dasharray="3 5" d="M390 110 H700"/>' + T(384, 114, "50 Hz", "ex-mu", "end") + T(700, 322, "idő", "ex-mu", "end") + T(396, 34, "frekvencia", "ex-mu", "start"));
      s += G("1-7", '<path class="ex-line ex-c1 ex-thick" d="M390 110 H450"/>');
      s += G("2-7", '<path class="ex-line ex-c2 ex-thick" d="M450 110 C 462 150, 470 205, 480 235"/>' + T(436, 232, "esés", "ex-b", "end"));
      s += G("3-7", '<path class="ex-line ex-c2 ex-thick" d="M480 235 C 490 250, 500 252, 510 250"/>');
      s += G("4-7", '<path class="ex-line ex-c3 ex-thick" d="M510 250 C 540 250, 560 244, 580 232"/>' + T(540, 276, "FCR: megáll az esés", "ex-b"));
      s += G("5-7", '<path class="ex-line ex-c3 ex-thick" d="M580 232 C 610 205, 640 150, 670 120"/>' + T(660, 200, "aFRR", "ex-b", "start"));
      s += G("6-7", '<path class="ex-line ex-c3 ex-thick" d="M670 120 C 682 112, 690 110, 700 110"/>' + T(700, 92, "mFRR", "ex-b", "end"));
      s += G("7", T(550, 134, "50 Hz", "ex-v ex-b"));
      // időlépték
      s += G("4-6", T(540, 340, "másodpercek → percek → több perc", "ex-mu"));
      return s;
    },
    note: "Az ábra elvi lefutást mutat: a görbe alakja és az időléptékek szemléltetők. A tényleges frekvencia és a forgó tömeg becslése külön szakaszban, mért/számított jelöléssel látható."
  };

  // ---------------------------------------------------------------- vízerőmű
  SC.hydro = {
    id: "viz", title: "Hogyan működik egy vízerőmű?",
    lead: "A felduzzasztott víz helyzeti energiája a turbinán mozgási energiává, a generátorban villamos energiává alakul. A teljesítményt az esésmagasság és a vízhozam adja.",
    viewBox: "0 0 720 400",
    alt: "Vízerőmű vázlata: duzzasztott víz, vezeték, turbina, generátor és alvíz",
    steps: function () {
      return [
        { t: "A duzzasztás esést teremt", x: "A gát vagy duzzasztómű felduzzasztja a folyót, így a felvíz és az alvíz között esésmagasság (H) keletkezik. A víz helyzeti energiája ebből ered." },
        { t: "A teljesítmény a vízhozamtól és az eséstől függ", x: "P = η · ρ · g · Q · H: a villamos teljesítmény az átfolyó vízhozam (Q, m³/s) és az esésmagasság (H, m) szorzatával arányos, η a gép hatásfoka. Kisvíznél ezért kisebb a teljesítmény." },
        { t: "A víz a turbinához áramlik", x: "A vezetőkészülék (zsilip) szabályozza, mennyi víz jut a turbinalapátokra. A nagy hozamú, kis esésű folyami erőműveknél jellemzően Kaplan-turbina dolgozik, ennek lapátszöge állítható." },
        { t: "A turbina forgatja a generátort", x: "A turbina lassan, függőleges tengelyen forog, ezért a generátor sok pólusú, nagy átmérőjű szinkron gép. Fordulatszáma az 50 Hz-hez kötött, így forgó tömeget ad a rendszernek." },
        { t: "A víz az alvízbe távozik", x: "A turbinán átment víz a folyóba folyik vissza; az energiát a víz esése adta, a víz mennyisége nem fogy el. A folyóra az élővilág és a hajózás miatt vízhozam- és vízszint-előírások vonatkozhatnak." },
        { t: "Gyorsan szabályozható termelő", x: "A vízerőmű (különösen tározós, szivattyús) másodpercek–percek alatt tud teljesítményt változtatni, ezért frekvenciaszabályozásra és tartalék biztosítására is használják. A folyami erőmű termelését a pillanatnyi vízhozam korlátozza." }
      ];
    },
    scene: function () {
      var s = "";
      s += '<path class="ex-ground" d="M0 372 L720 372"/>';
      // felvíz
      s += G("*", '<rect class="ex-water" x="0" y="130" width="300" height="242"/>' + '<path class="ex-line ex-c1" d="M0 130 H300"/>' + T(80, 120, "felvíz", "ex-b"));
      // gát
      s += G("*", poly([[300, 100], [360, 100], [380, 372], [290, 372]], "ex-solid") + T(330, 392, "duzzasztómű", "ex-mu"));
      // esésmagasság
      s += G("1-2", line([[260, 130], [260, 300]], "ex-c2") + AR(260, 300, 90, "ex-c2") + AR(260, 130, -90, "ex-c2") + T(250, 190, "H", "ex-v", "end") + T(250, 208, "esésmagasság", "ex-mu", "end"));
      // alvíz
      s += G("*", '<rect class="ex-water" x="380" y="300" width="340" height="72"/>' + '<path class="ex-line ex-c1" d="M380 300 H720"/>' + T(560, 330, "alvíz", "ex-b"));
      // bevezetés és turbina
      s += G("2-3", ST([[20, 255], [335, 255], [335, 300]], "ex-c1", 1.4) + T(40, 242, "Q (m³/s)", "ex-v", "start"));
      s += G("3-4", rect(318, 300, 36, 36, "ex-fill1", 4) + '<g class="ex-spin" style="transform-box:view-box;transform-origin:336px 318px;animation-duration:1.8s"><path class="ex-line" d="M322 318 H350 M336 304 V332"/></g>' + T(336, 354, "turbina", "ex-b"));
      s += G("4", line([[336, 300], [336, 215]], "ex-thick") + circ(336, 190, 26, "ex-fill3") + T(336, 195, "G", "ex-b ex-keep") + T(400, 190, "generátor", "ex-b", "start") + T(400, 208, "sok pólus, 50 Hz-hez kötött", "ex-mu", "start"));
      s += G("4", '<g class="ex-spin" style="transform-box:view-box;transform-origin:336px 190px;animation-duration:1.8s"><path class="ex-line" d="M316 190 H356 M336 170 V210"/></g>');
      s += G("5", ST([[336, 336], [336, 365], [520, 365], [520, 340]], "ex-c1", 2.2) + T(520, 392, "visszafolyik", "ex-mu"));
      s += G("6", T(520, 140, "gyorsan szabályozható", "ex-b") + T(520, 158, "frekvenciaszabályozás, tartalék", "ex-mu"));
      return s;
    },
    note: "Az ábra az elvet mutatja; a méretarányok és a mozgás sebessége szemléltetők. A tényleges vízállás- és vízhozam-adat az OVF-engedély alapján külön, jelölt forrásként kerülhet be."
  };

  SC.order = ["wind", "solar", "gas", "nuclear", "balance", "hydro"];
  root.GFExplainScenes = SC;
  if (typeof module !== "undefined" && module.exports) module.exports = SC;
})(typeof window !== "undefined" ? window : globalThis);
