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
  function sheet(w, h, title, code) {
    var grid = "";
    for (var x = 28; x < w - 12; x += 32) grid += "M" + x + " 42 V" + (h - 22) + " ";
    for (var y = 58; y < h - 14; y += 32) grid += "M16 " + y + " H" + (w - 16) + " ";
    return '<rect class="ex-tech-sheet" x="8" y="8" width="' + (w - 16) + '" height="' + (h - 16) + '" rx="8"/>' +
      '<path class="ex-tech-grid" d="' + grid + '"/>' +
      T(24, 31, title, "ex-b ex-tech-title", "start") +
      T(w - 24, 31, code, "ex-tech-code", "end") +
      '<path class="ex-tech-rule" d="M16 42 H' + (w - 16) + '"/>';
  }
  function component(x, y, w, h, tag, title, step, detail) {
    var cx = x + w / 2, compact = h < 60, inner = rect(x, y, w, h, "ex-tech-eq", 5) +
      (compact ? "" : '<path class="ex-tech-rule" d="M' + (x + 5) + " " + (y + 22) + " H" + (x + w - 5) + '"/>') +
      T(x + 10, y + (compact ? 14 : 16), tag, "ex-tech-tag", "start") +
      T(cx, compact ? y + h - 7 : y + h / 2 + (detail ? -2 : 5), title, "ex-b ex-tech-label") +
      (detail && !compact ? T(cx, y + h / 2 + 17, detail, "ex-tech-detail") : "");
    return G(step, inner);
  }
  function generator(x, y, r, step, tag, detail) {
    var inner = '<circle class="ex-tech-machine" cx="' + x + '" cy="' + y + '" r="' + r + '"/>' +
      '<circle class="ex-tech-core" cx="' + x + '" cy="' + y + '" r="' + (r * .48) + '"/>' +
      '<path class="ex-tech-coil" d="M' + (x - r * .8) + " " + (y - r * .5) + " q" + (r * .25) + " -8 " + (r * .5) + " 0 t" + (r * .5) + " 0 M" + (x - r * .8) + " " + (y + r * .5) + " q" + (r * .25) + " 8 " + (r * .5) + " 0 t" + (r * .5) + ' 0"/>' +
      '<path class="ex-tech-shaft" d="M' + (x - r - 15) + " " + y + " H" + (x + r + 15) + '"/>' +
      T(x, y + 5, "G", "ex-b ex-keep") +
      T(x, y + r + 21, detail || "szinkrongenerátor", "ex-tech-detail");
    if (tag) inner += T(x, y - r - 8, tag, "ex-tech-tag");
    return G(step, inner);
  }
  function transformer(x, y, step, label) {
    return G(step, '<circle class="ex-tech-symbol" cx="' + (x - 8) + '" cy="' + y + '" r="13"/>' +
      '<circle class="ex-tech-symbol" cx="' + (x + 8) + '" cy="' + y + '" r="13"/>' +
      T(x, y + 34, label || "blokktranszformátor", "ex-tech-detail"));
  }
  function breaker(x, y, step) {
    return G(step, '<rect class="ex-tech-eq" x="' + (x - 16) + '" y="' + (y - 19) + '" width="32" height="38" rx="3"/>' +
      '<circle class="ex-tech-terminal" cx="' + (x - 12) + '" cy="' + y + '" r="3"/>' +
      '<circle class="ex-tech-terminal" cx="' + (x + 12) + '" cy="' + y + '" r="3"/>' +
      '<path class="ex-tech-switch" d="M' + (x - 9) + " " + y + ' l14 -11"/>');
  }

  // ---------------------------------------------------------------- szélerőmű
  SC.wind = {
    id: "szel", title: "Hogyan működik egy szélerőmű?",
    lead: "A szél mozgási energiájából a rotor forgási energiát, a generátor villamos energiát, a frekvenciaváltó pedig a hálózattal szinkron váltakozó feszültséget állít elő.",
    variants: [{ id: "hajtomuves", label: "Hajtóműves" }, { id: "direkt", label: "Direkt hajtású" }],
    viewBox: "0 0 800 480",
    alt: "Metszeti gépegység- és egyvonalas villamos séma szélerőműhöz: lapátrotor, hajtómű vagy direkt hajtású generátor, teljes átalakítós csatlakozás, blokktranszformátor és hálózat",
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
      var geared = v !== "direkt", s = "", gx = geared ? 462 : 375;
      s += sheet(800, 480, "SZÉLERŐMŰ | GÉPEGYSÉG ÉS HÁLÓZATI CSATLAKOZÁS", "WTG · ELVI METSZET");
      s += G("*", poly([[300, 206], [330, 206], [357, 428], [273, 428]], "ex-tech-metal") + line([[250, 430], [380, 430]], "ex-tech-rule") + T(315, 449, "acél torony / alaptest", "ex-tech-detail"));
      s += G("1", ST([[32, 132], [122, 132]], "ex-c1", 1.8) + ST([[20, 174], [122, 174]], "ex-c1", 1.4) + ST([[37, 216], [122, 216]], "ex-c1", 1.8) + T(67, 110, "szélsebesség v", "ex-tech-detail"));
      var blades = "";
      [0, 120, 240].forEach(function (a) { blades += '<g transform="rotate(' + a + ' 150 178)"><path class="ex-tech-blade" d="M147 178 Q145 145 137 76 Q145 67 156 76 L153 178 Z"/></g>'; });
      s += G("1-2 7", '<g class="ex-spin ex-tech-rotor" style="transform-box:view-box;transform-origin:150px 178px;animation-duration:7s">' + blades + "</g>" + circ(150, 178, 15, "ex-tech-machine") + circ(150, 178, 5, "ex-tech-core") + T(150, 267, "rotor / pitch", "ex-tech-tag"));
      s += G("*", rect(158, 133, 345, 90, "ex-tech-housing", 8) + line([[158, 223], [503, 223]], "ex-tech-rule") + T(175, 141, "GONDOLOA · HOSSZMETSZET", "ex-tech-tag", "start"));
      if (geared) {
        s += G("2-3", line([[163, 178], [242, 178]], "ex-tech-shaft") + line([[163, 170], [242, 170]], "ex-tech-shaft") + rect(237, 154, 77, 48, "ex-tech-metal", 3) + '<path class="ex-tech-gear" d="M246 160 l18 18 -18 18 M273 160 l18 18 -18 18 M300 160 l10 10 -10 10"/>' + T(276, 216, "bolygóműves hajtómű", "ex-tech-detail"));
        s += G("3-4", line([[314, 178], [368, 178]], "ex-tech-shaft") + '<rect class="ex-tech-stator" x="362" y="150" width="100" height="56" rx="18"/><ellipse class="ex-tech-machine" cx="412" cy="178" rx="31" ry="19"/><path class="ex-tech-coil" d="M381 159 v38 M392 155 v46 M432 155 v46 M443 159 v38"/>' + T(412, 216, "nagysebességű generátor", "ex-tech-detail"));
      } else {
        s += G("3-4", '<rect class="ex-tech-stator" x="240" y="145" width="135" height="66" rx="26"/><ellipse class="ex-tech-machine" cx="307" cy="178" rx="45" ry="26"/><path class="ex-tech-coil" d="M267 151 v54 M280 147 v62 M334 147 v62 M347 151 v54"/>' + line([[163, 178], [374, 178]], "ex-tech-shaft") + T(307, 216, "kis fordulatú, sokpólusú generátor", "ex-tech-detail"));
      }
      s += G("3-4", '<path class="ex-tech-bearing" d="M210 155 v46 M350 155 v46"/>' + T(280, 119, geared ? "alacsony fordulat → nagy fordulat" : "rotor és generátor közös tengelyen", "ex-tech-detail"));
      s += G("7", '<path class="ex-tech-control" d="M150 163 C150 115 178 101 211 116"/>' + AR(211, 116, 10, "ex-c3") + T(189, 101, "lapátszög-állítás", "ex-tech-detail", "start") + '<path class="ex-tech-control" d="M140 193 C112 220 119 246 141 251"/>' + AR(141, 251, 85, "ex-c3") + T(83, 252, "gondola yaw", "ex-tech-detail", "start"));
      s += G("4-6", line([[gx, 178], [gx + 28, 178], [gx + 28, 247], [220, 247], [220, 297], [248, 297]], "ex-tech-wire") + ST([[gx, 178], [gx + 28, 178], [gx + 28, 247], [220, 247], [220, 297], [248, 297]], "ex-c3", 1.1));
      s += G("5-6", line([[183, 297], [248, 297]], "ex-tech-wire") + component(248, 267, 124, 60, "PE", "teljes átalakító", "5", "AC–DC–AC") + line([[372, 297], [429, 297]], "ex-tech-wire") + transformer(448, 297, "6", "0,69 / hálózati szint") + line([[470, 297], [548, 297]], "ex-tech-wire") + breaker(515, 297, "6") + line([[548, 297], [730, 297]], "ex-tech-wire"));
      s += G("5", component(259, 341, 103, 45, "DC-LINK", "közbenső kör", "5", "Udc")) + G("5", line([[310, 327], [310, 341]], "ex-tech-wire"));
      s += G("6", line([[730, 275], [730, 319]], "ex-tech-bus") + T(730, 344, "közcélú hálózat", "ex-tech-detail"));
      s += G("*", line([[24, 414], [776, 414]], "ex-tech-rule") + T(28, 437, "MECHANIKAI", "ex-tech-tag", "start") + line([[112, 433], [154, 433]], "ex-tech-shaft") + T(172, 437, "VILLAMOS TELJESÍTMÉNY", "ex-tech-tag", "start") + line([[330, 433], [372, 433]], "ex-tech-wire") + T(390, 437, "VEZÉRLÉS / PITCH", "ex-tech-tag", "start") + line([[536, 433], [578, 433]], "ex-tech-control"));
      return s;
    },
    note: "Az ábra az elvet mutatja: az arányok és a mozgás sebessége szemléltetők, nem egy konkrét típus adatai."
  };

  // ---------------------------------------------------------------- napelem
  SC.solar = {
    id: "nap", title: "Hogyan termel villamos energiát egy napelem?",
    lead: "A fény a félvezetőben elektronokat szabadít fel, ebből egyenáram lesz, az inverter pedig a hálózattal szinkron váltakozó feszültséget állít elő.",
    viewBox: "0 0 800 480",
    alt: "Napelemes rendszer mérnöki sémája: félvezető p–n átmenet, sorba kötött cellák, DC leválasztó, MPPT, DC-közbensőkör, háromfázisú inverter, szűrő, transzformátor és hálózat",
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
      s += sheet(800, 480, "NAPELEMES RENDSZER | CELLÁTÓL A KÖZÉPFESZÜLTSÉGŰ HÁLÓZATIG", "PV · DC/AC");
      s += G("1", circ(82, 102, 24, "ex-tech-core") + T(82, 107, "hν", "ex-b ex-keep") + line([[82, 64], [82, 47]], "ex-tech-wire") + line([[44, 102], [30, 102]], "ex-tech-wire") + line([[120, 102], [136, 102]], "ex-tech-wire") + T(82, 143, "besugárzás G [W/m²]", "ex-tech-detail"));
      s += G("1-3", '<rect class="ex-tech-eq" x="48" y="169" width="300" height="117" rx="4"/>' +
        '<path class="ex-tech-rule" d="M48 181 H348 M48 274 H348"/>' +
        '<path class="ex-tech-coil" d="M74 181 V274 M98 181 V274 M122 181 V274 M146 181 V274 M170 181 V274 M194 181 V274 M218 181 V274 M242 181 V274 M266 181 V274 M290 181 V274 M314 181 V274 M338 181 V274"/>' +
        '<path class="ex-tech-wire" d="M62 258 H332"/>' + T(198, 164, "PV STRING · soros cellakapcsolás", "ex-tech-tag") +
        T(198, 305, "laminátum · cellasorok · bypass-diódás csatlakozódoboz", "ex-tech-detail"));
      s += G("1-2", ST([[104, 124], [134, 184]], "ex-c2", 1.3) + ST([[145, 124], [173, 184]], "ex-c2", 1.3) + ST([[186, 124], [214, 184]], "ex-c2", 1.3));
      s += G("2", '<rect class="ex-tech-eq" x="393" y="76" width="350" height="191" rx="5"/>' +
        T(410, 98, "CELLAMETSZET · p–n átmenet", "ex-tech-tag", "start") +
        '<rect class="ex-tech-metal" x="420" y="116" width="293" height="27"/><rect class="ex-fill1" x="420" y="143" width="293" height="43"/>' +
        '<rect class="ex-fill3" x="420" y="186" width="293" height="20"/><rect class="ex-tech-metal" x="420" y="206" width="293" height="28"/>' +
        T(566, 135, "front contact / n-réteg", "ex-tech-detail") + T(566, 171, "kiürített réteg · belső tér", "ex-tech-detail") +
        T(566, 202, "p-réteg", "ex-tech-detail") + T(566, 252, "hátsó kontaktus", "ex-tech-detail") +
        '<circle class="ex-pulse ex-tech-carrier" cx="475" cy="164" r="6"/><circle class="ex-pulse ex-tech-carrier" cx="533" cy="176" r="6" style="animation-delay:.7s"/>' +
        '<path class="ex-tech-control" d="M456 166 H505 M514 178 H558"/>' +
        T(565, 286, "foton → elektron–lyuk pár → töltésszétválasztás", "ex-tech-detail"));
      s += G("2", '<path class="ex-tech-control" d="M348 215 H375 V170 H393"/>' + T(370, 203, "részlet", "ex-tech-tag", "end"));
      s += G("3-6", line([[348, 258], [366, 258], [366, 352], [402, 352]], "ex-tech-wire") + T(355, 246, "+", "ex-tech-tag") +
        line([[348, 276], [378, 276], [378, 392], [402, 392]], "ex-tech-wire") + T(355, 293, "−", "ex-tech-tag"));
      s += G("3", component(390, 330, 54, 84, "Q1", "DC", "3", "leválasztó") + line([[444, 352], [462, 352]], "ex-tech-wire") + line([[444, 392], [462, 392]], "ex-tech-wire"));
      s += G("4", component(462, 330, 90, 84, "MPPT", "DC/DC", "4", "munkapont-követés") + line([[552, 352], [570, 352]], "ex-tech-wire") + line([[552, 392], [570, 392]], "ex-tech-wire"));
      s += G("3-4", component(570, 330, 56, 84, "Cdc", "DC-link", "3-4", "közbenső kör") + line([[626, 352], [644, 352]], "ex-tech-wire") + line([[626, 392], [644, 392]], "ex-tech-wire"));
      s += G("4-5", component(644, 321, 72, 102, "VSC", "3φ", "4-5", "PWM inverter") + T(680, 442, "szinkronizált AC", "ex-tech-detail"));
      s += G("5", line([[716, 372], [731, 372]], "ex-tech-wire") + transformer(744, 372, "5", "T1") + line([[757, 372], [784, 372]], "ex-tech-wire") + line([[784, 350], [784, 394]], "ex-tech-bus"));
      s += G("5", T(28, 352, "DC", "ex-tech-tag", "start") + T(28, 392, "DC−", "ex-tech-tag", "start"));
      s += G("6", T(690, 461, "cellahőmérséklet ↑ → feszültség és hatásfok ↓", "ex-tech-detail"));
      return s;
    },
    note: "Az ábra az elvet mutatja: a cella rétegei és a méretarányok szemléltetők, nem egy konkrét gyártó termékét ábrázolják."
  };

  // ---------------------------------------------------------------- gázturbina
  SC.gas = {
    id: "gaz", title: "Hogyan működik egy gázturbinás erőmű?",
    lead: "Levegőt sűrítünk, földgázzal elégetjük, a forró gáz turbinát forgat, a turbina a kompresszort és a generátort hajtja. Kombinált ciklusban a kipufogó hőjéből gőz készül, és második turbina forog.",
    variants: [{ id: "egyszeru", label: "Gázturbina (egyszerű ciklus)" }, { id: "kombinalt", label: "Kombinált ciklus" }],
    viewBox: "0 0 800 480",
    alt: "Gázturbinás erőmű gépegység- és technológiai sémája: axiális kompresszor, égőtér, expander, közös tengelyű szinkrongenerátor; kombinált ciklusban hőhasznosító kazán, gőzturbina és kondenzátor",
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
      s += sheet(800, 480, "GÁZTURBINA | BRAYTON-KÖRFOLYAMAT ÉS VILLAMOS KIVEZETÉS", cc ? "GT + HRSG + ST" : "GT · EGYCIKLUSÚ");
      s += G("1", component(28, 122, 76, 72, "AF", "szívóház", "1", "szűrő") + ST([[12, 158], [28, 158]], "ex-c1", 1.8));
      s += G("1-3", rect(126, 116, 116, 84, "ex-tech-eq", 5) + T(184, 137, "KOMPRESSZOR", "ex-tech-tag") +
        '<path class="ex-tech-coil" d="M142 151 l15 8 -15 8 15 8 -15 8 M166 151 l15 8 -15 8 15 8 -15 8 M190 151 l15 8 -15 8 15 8 -15 8 M214 151 l15 8 -15 8 15 8 -15 8"/>' +
        T(184, 219, "axiális fokozatok", "ex-tech-detail"));
      s += G("2", component(260, 128, 88, 62, "CC", "égőtér", "2", "folyamatos égés") +
        ST([[304, 82], [304, 128]], "ex-c2", 1.7) + T(304, 72, "földgáz", "ex-tech-detail") +
        '<path class="ex-pulse ex-hot" d="M304 177 C292 163 299 150 304 141 C311 150 316 163 304 177 Z"/>');
      s += G("3", rect(366, 116, 108, 84, "ex-tech-eq", 5) + T(420, 137, "EXPANDER", "ex-tech-tag") +
        '<path class="ex-tech-gear" d="M380 151 l17 8 -17 8 17 8 -17 8 M404 151 l17 8 -17 8 17 8 -17 8 M428 151 l17 8 -17 8 17 8 -17 8 M452 151 l17 8 -17 8 17 8 -17 8"/>' +
        T(420, 219, "turbinalapát-sorok", "ex-tech-detail"));
      s += G("1-4", line([[104, 158], [126, 158]], "ex-tech-fluid-cold") + ST([[104, 158], [126, 158]], "ex-c1", 1.2) +
        line([[242, 158], [260, 158]], "ex-tech-fluid-cold") + ST([[242, 158], [260, 158]], "ex-c1", 1.2) +
        line([[348, 158], [366, 158]], "ex-tech-fluid-hot") + ST([[348, 158], [366, 158]], "ex-c2", 1.2) +
        line([[474, 158], [492, 158]], "ex-tech-fluid-hot") + ST([[474, 158], [492, 158]], "ex-c2", 1.2) +
        line([[154, 246], [450, 246]], "ex-tech-shaft") + line([[184, 200], [184, 246]], "ex-tech-shaft") + line([[420, 200], [420, 246]], "ex-tech-shaft") +
        T(302, 269, "közös tengely · turbina → kompresszor + hasznos teljesítmény", "ex-tech-detail"));
      s += G("4", generator(548, 158, 33, "4", "M1", "szinkron turbógenerátor") +
        line([[450, 246], [548, 246]], "ex-tech-shaft") + line([[548, 191], [548, 246]], "ex-tech-shaft") +
        T(548, 100, "2 pólus · 50 Hz: 3000 1/min", "ex-tech-detail"));
      if (cc) {
        s += G("5", line([[492, 158], [492, 316], [524, 316]], "ex-tech-fluid-hot") + ST([[492, 158], [492, 316], [524, 316]], "ex-c2", 1.3));
        s += G("5", rect(524, 278, 112, 82, "ex-tech-eq", 5) + T(580, 300, "HRSG", "ex-tech-tag") +
          '<path class="ex-tech-coil" d="M540 311 v30 q8 0 8 -7 v-16 q8 0 8 7 v16 q8 0 8 -7 v-16 q8 0 8 7 v16 q8 0 8 -7 v-16 q8 0 8 7 v16 q8 0 8 -7 v-16"/>' +
          T(580, 376, "túlhevítő · elpárologtató", "ex-tech-detail"));
        s += G("5", line([[636, 310], [658, 310]], "ex-tech-fluid-hot") + ST([[636, 310], [658, 310]], "ex-c2", 1.2) +
          rect(658, 280, 70, 60, "ex-tech-eq", 5) + T(693, 300, "ST", "ex-tech-tag") +
          '<path class="ex-tech-gear" d="M670 312 l11 6 -11 6 11 6 M692 312 l11 6 -11 6 11 6"/>' +
          T(693, 356, "gőzturbina", "ex-tech-detail") +
          '<circle class="ex-tech-machine" cx="754" cy="310" r="24"/><circle class="ex-tech-core" cx="754" cy="310" r="8"/>' +
          T(754, 349, "G2", "ex-tech-tag"));
        s += G("5", rect(524, 386, 112, 34, "ex-tech-eq", 4) + T(580, 408, "kondenzátor", "ex-tech-detail") +
          line([[693, 340], [693, 403], [636, 403]], "ex-tech-fluid-cold") + ST([[693, 340], [693, 403], [636, 403]], "ex-c1", 1.1) +
          line([[524, 403], [492, 403], [492, 316]], "ex-tech-fluid-cold") + ST([[524, 403], [492, 403], [492, 316]], "ex-c1", 1.1));
        s += G("5", T(752, 379, "hőhasznosítás", "ex-tech-detail"));
      } else {
        s += G("5", line([[492, 158], [612, 158]], "ex-tech-fluid-hot") + ST([[492, 158], [612, 158]], "ex-c2", 1.3) +
          T(554, 139, "kipufogógáz → környezet", "ex-tech-detail"));
      }
      s += G("4-6", line([[548, 191], [548, 424], [602, 424]], "ex-tech-wire") + line([[602, 424], [643, 424]], "ex-tech-wire") +
        transformer(662, 424, "4-6", "T1") + line([[682, 424], [764, 424]], "ex-tech-wire") + line([[764, 402], [764, 446]], "ex-tech-bus") +
        T(764, 464, "hálózat", "ex-tech-detail"));
      if (cc) s += G("5", line([[754, 334], [754, 424]], "ex-tech-wire") + T(48, 449, "A HRSG a kipufogógáz hulladékhőjét gőzciklussá alakítja; a két tengely külön generátort hajt.", "ex-tech-detail", "start"));
      s += G("6", T(48, 449, cc ? "Terhelésszabályozás: tüzelőanyag- és levegőáram; a válaszsebesség gép- és üzemállapot-függő." : "A gyors teljesítményváltoztatást a tüzelőanyag- és levegőáram, valamint a gép hőállapota korlátozza.", "ex-tech-detail", "start"));
      return s;
    },
    note: "Az ábra az elvet mutatja; a rajzolt méretek és a mozgás sebessége szemléltetők, nem egy konkrét gép adatai."
  };

  // ---------------------------------------------------------------- atomerőmű
  SC.nuclear = {
    id: "atom", title: "Hogyan működik egy nyomottvizes atomerőmű?",
    lead: "A hasadás hőt termel, a nyomás alatt forrás nélkül keringő primer víz a gőzfejlesztőben gőzt készít, a gőz turbinát forgat; a gőzt a kondenzátorban folyóvíz hűti vissza.",
    viewBox: "0 0 800 480",
    alt: "Nyomottvizes reaktor gépészeti és villamos sémája: reaktortartály fűtőelemekkel és szabályozórudakkal, elkülönített primer és szekunder kör, gőzturbina-generátor, kondenzátor, hűtővízkör és hálózati transzformátor",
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
      s += sheet(800, 480, "NYOMOTTVIZES BLOKK | HŐTECHNOLÓGIAI ÉS VILLAMOS KAPCSOLAT", "PWR · 3 KÖR");
      s += G("1-3", rect(42, 94, 126, 181, "ex-tech-housing", 28) + rect(65, 155, 80, 82, "ex-tech-eq", 3) +
        T(105, 117, "REAKTORTARTÁLY", "ex-tech-tag") + T(105, 257, "nyomás alatt · zárt", "ex-tech-detail"));
      s += G("1", '<path class="ex-tech-coil" d="M78 169 V225 M91 169 V225 M104 169 V225 M117 169 V225 M130 169 V225"/>' +
        '<rect class="ex-hot" x="69" y="165" width="72" height="65"/>' +
        T(105, 199, "fűtőelem-köteg", "ex-tech-detail"));
      s += G("2", '<path class="ex-tech-control" d="M84 94 V179 M105 94 V179 M126 94 V179"/>' +
        '<path class="ex-tech-metal" d="M78 94 H90 V178 H78 Z M99 94 H111 V178 H99 Z M120 94 H132 V178 H120 Z"/>' +
        T(105, 82, "szabályozórudak", "ex-tech-detail"));
      s += G("3-4", line([[168, 130], [242, 130]], "ex-tech-fluid-hot") + ST([[168, 130], [242, 130]], "ex-c2", 1.5) +
        line([[242, 230], [190, 230], [190, 309], [108, 309], [108, 275]], "ex-tech-fluid-cold") +
        ST([[242, 230], [190, 230], [190, 309], [108, 309], [108, 275]], "ex-c1", 1.5) +
        T(203, 117, "forró ág", "ex-tech-detail") + T(171, 296, "hideg visszatérő ág", "ex-tech-detail"));
      s += G("3", '<circle class="ex-tech-machine" cx="190" cy="270" r="17"/><path class="ex-tech-switch" d="M180 270 h20 M190 260 v20"/>' +
        T(190, 346, "primerköri szivattyú", "ex-tech-detail"));
      s += G("4", rect(242, 92, 132, 180, "ex-tech-eq", 19) + T(308, 115, "GŐZFEJLESZTŐ", "ex-tech-tag") +
        '<path class="ex-tech-fluid-hot" d="M259 130 V175 q0 14 14 14 h70 q14 0 14 14 v28 q0 14 -14 14 h-70 q-14 0 -14 -14 v-14"/>' +
        '<path class="ex-tech-fluid-cold" d="M268 158 H348 M268 171 H348 M268 184 H348 M268 197 H348 M268 210 H348"/>' +
        T(308, 293, "primer–szekunder hőátadás", "ex-tech-detail"));
      s += G("4-5", line([[308, 92], [308, 69], [490, 69], [490, 120]], "ex-tech-fluid-hot") + ST([[308, 92], [308, 69], [490, 69], [490, 120]], "ex-c2", 1.5) + T(405, 61, "főgőz", "ex-tech-detail"));
      s += G("5", rect(442, 120, 122, 82, "ex-tech-eq", 5) + T(503, 141, "GŐZTURBINA", "ex-tech-tag") +
        '<path class="ex-tech-gear" d="M454 153 l14 10 -14 10 14 10 M478 153 l14 10 -14 10 14 10 M502 153 l14 10 -14 10 14 10 M526 153 l14 10 -14 10 14 10"/>' +
        line([[564, 161], [603, 161]], "ex-tech-shaft") + generator(647, 161, 29, "5", "G1", "szinkron turbógenerátor") +
        T(503, 220, "HP / IP / LP fokozatok", "ex-tech-detail"));
      s += G("5-6", line([[503, 202], [503, 270]], "ex-tech-fluid-cold") + ST([[503, 202], [503, 270]], "ex-c1", 1.1));
      s += G("6", rect(424, 270, 160, 61, "ex-tech-eq", 5) + T(504, 292, "KONDENZÁTOR", "ex-tech-tag") +
        '<path class="ex-tech-coil" d="M440 305 H568 M440 312 H568 M440 319 H568"/>' +
        line([[424, 303], [374, 303], [374, 249]], "ex-tech-fluid-cold") + ST([[424, 303], [374, 303], [374, 249]], "ex-c1", 1.1) +
        line([[584, 303], [617, 303], [617, 349], [308, 349], [308, 272]], "ex-tech-fluid-cold") +
        ST([[584, 303], [617, 303], [617, 349], [308, 349], [308, 272]], "ex-c1", 1.1) +
        '<circle class="ex-tech-machine" cx="457" cy="349" r="13"/><path class="ex-tech-switch" d="M450 349 h14"/>' +
        T(456, 375, "kondenzvíz-szivattyú", "ex-tech-detail"));
      s += G("6-7", line([[390, 285], [390, 347]], "ex-tech-fluid-cold") + line([[604, 285], [604, 347]], "ex-tech-fluid-hot") +
        T(390, 358, "hűtővíz be", "ex-tech-detail") + T(604, 358, "felmelegedve vissza", "ex-tech-detail"));
      s += G("7", '<path class="ex-tech-control" d="M500 384 V372 H390 V359"/>' +
        component(425, 384, 150, 44, "ΔT / Q", "környezeti korlát", "7", "hűtővíz-hőmérséklet") +
        T(42, 445, "A hűtővíz a turbinagőztől és a radioaktív primerköri víztől külön közeg.", "ex-tech-detail", "start"));
      s += G("4-6", line([[647, 190], [647, 410], [687, 410]], "ex-tech-wire") + transformer(706, 410, "5-6", "T1") +
        line([[726, 410], [768, 410]], "ex-tech-wire") + line([[768, 389], [768, 431]], "ex-tech-bus") + T(768, 451, "hálózat", "ex-tech-detail"));
      return s;
    },
    note: "Az ábra az elvet mutatja egy nyomottvizes blokkon; a méretek, a mozgás és a rajzolt elrendezés szemléltetők. Konkrét nyomás- és hőmérséklet-értékeket a típus műszaki dokumentációja tartalmaz."
  };

  // ---------------------------------------------------------------- rendszeregyensúly és frekvencia
  function frequencyScene() {
    var s = "";
    s += sheet(920, 680, "FREKVENCIA-SZABÁLYOZÁS | VILLAMOS EGYVONALAS ÉS IRÁNYÍTÁSI SÉMA", "CONTINENTAL EUROPE · 50 Hz");
    s += G("*", T(34, 76, "GÉPEGYSÉG · GŐZTURBINA + SZINKRONGENERÁTOR", "ex-tech-tag", "start"));
    s += G("*", rect(35, 101, 140, 78, "ex-tech-eq", 5) + T(105, 121, "GŐZTURBINA", "ex-tech-tag") +
      '<path class="ex-tech-gear" d="M49 138 l20 10 -20 10 20 10 M78 138 l20 10 -20 10 20 10 M107 138 l20 10 -20 10 20 10 M136 138 l20 10 -20 10 20 10"/>' +
      T(105, 199, "gőz → tengelynyomaték", "ex-tech-detail"));
    s += G("*", line([[175, 148], [212, 148]], "ex-tech-shaft") + line([[175, 157], [212, 157]], "ex-tech-shaft"));
    s += G("1-3", '<rect class="ex-tech-stator" x="211" y="91" width="159" height="117" rx="26"/>' +
      '<ellipse class="ex-tech-machine" cx="290" cy="149" rx="55" ry="38"/>' +
      '<ellipse class="ex-tech-core" cx="290" cy="149" rx="34" ry="18"/>' +
      '<path class="ex-tech-coil" d="M226 112 q14 10 0 20 t0 20 t0 20 M243 98 q14 10 0 20 t0 20 t0 20 t0 20 M337 98 q-14 10 0 20 t0 20 t0 20 t0 20 M354 112 q-14 10 0 20 t0 20 t0 20"/>' +
      '<g class="ex-spin ex-balance-rotor"><path class="ex-tech-rotor-detail" d="M264 149 H316 M290 133 V165 M271 136 L309 162 M271 162 L309 136"/></g>' +
      T(290, 231, "M1 · termelés · állórész / forgórész · tehetetlenség H", "ex-tech-detail"));
    s += G("2-3", circ(290, 149, 3, "ex-tech-terminal") + '<path class="ex-tech-control" d="M290 88 V69"/>' +
      T(290, 252, "terheléslépcső → ΔP > 0", "ex-tech-detail"));
    s += G("*", line([[370, 149], [393, 149]], "ex-tech-wire") + breaker(409, 149, "*") +
      line([[425, 149], [447, 149]], "ex-tech-wire") + transformer(465, 149, "*", "T1 · GSU") +
      line([[483, 149], [520, 149]], "ex-tech-wire") + line([[520, 112], [520, 218]], "ex-tech-bus") +
      line([[520, 112], [859, 112]], "ex-tech-wire") + line([[520, 218], [859, 218]], "ex-tech-wire") +
      T(688, 91, "ÁTVITELI HÁLÓZAT · SZINKRON RENDSZER", "ex-tech-tag") +
      T(688, 240, "gyűjtősín / összeköttetés", "ex-tech-detail"));
    s += G("2", line([[736, 112], [736, 142]], "ex-tech-wire") + breaker(736, 156, "2") +
      line([[736, 175], [736, 218]], "ex-tech-wire") + rect(672, 258, 128, 46, "ex-tech-eq", 4) +
      T(736, 278, "TERHELÉS", "ex-tech-tag") + T(736, 295, "fogyasztás · Pload ↑", "ex-tech-detail") +
      line([[736, 218], [736, 258]], "ex-tech-wire"));
    s += G("*", line([[559, 133], [559, 164]], "ex-tech-control") + circ(559, 149, 6, "ex-tech-terminal") +
      T(578, 151, "f, U mérése", "ex-tech-detail", "start"));
    s += G("*", T(38, 333, "SZABÁLYOZÁSI LÁNCOK", "ex-tech-tag", "start"));
    s += G("4", rect(35, 348, 424, 55, "ex-tech-eq", 4) + T(50, 370, "FCR · AUTOMATIKUS", "ex-tech-tag", "start") +
      component(155, 356, 84, 40, "Δf", "droop", "4", "primer") + line([[239, 376], [268, 376]], "ex-tech-control") +
      component(268, 356, 86, 40, "GOV", "szelep", "4", "turbina") + line([[354, 376], [418, 376]], "ex-tech-control") +
      T(437, 382, "P↑", "ex-tech-tag", "end"));
    s += G("5", rect(35, 414, 424, 55, "ex-tech-eq", 4) + T(50, 436, "aFRR · AUTOMATIKUS", "ex-tech-tag", "start") +
      component(155, 422, 84, 40, "ACE", "számítás", "5", "f, határáram") + line([[239, 442], [268, 442]], "ex-tech-control") +
      component(268, 422, 86, 40, "AGC", "alapjel", "5", "TSO") + line([[354, 442], [418, 442]], "ex-tech-control") +
      T(437, 448, "ΔP", "ex-tech-tag", "end"));
    s += G("6", rect(35, 480, 424, 55, "ex-tech-eq", 4) + T(50, 502, "mFRR · IRÁNYÍTÓI AKTIVÁLÁS", "ex-tech-tag", "start") +
      component(155, 488, 84, 40, "TSO", "diszpécser", "6", "kézi aktiválás") + line([[239, 508], [268, 508]], "ex-tech-control") +
      component(268, 488, 86, 40, "RES", "tartalék", "6", "egység") + line([[354, 508], [418, 508]], "ex-tech-control") +
      T(437, 514, "P↑", "ex-tech-tag", "end"));
    s += G("4-6", T(50, 559, "FCR megállítja · aFRR visszaállít · mFRR tartósan átveszi a korrekciót", "ex-tech-detail", "start"));
    s += G("*", T(702, 333, "FREKVENCIA-VÁLASZ · SEMATIKUS", "ex-tech-tag"));
    s += G("*", '<path class="ex-line" d="M510 358 V529 H866"/>' +
      '<path class="ex-line ex-tech-control" d="M510 391 H866"/>' +
      T(504, 396, "50 Hz", "ex-tech-detail", "end") + T(866, 551, "idő →", "ex-tech-detail", "end"));
    s += G("1", '<path pathLength="1" class="ex-line ex-c1 ex-thick ex-balance-trace" d="M520 391 H565"/>');
    s += G("2-3", '<path pathLength="1" class="ex-line ex-c2 ex-thick ex-balance-trace" d="M565 391 C584 414 592 464 622 473"/>' +
      circ(565, 391, 6, "ex-fill2") + T(565, 516, "zavar", "ex-tech-detail"));
    s += G("4", '<path pathLength="1" class="ex-line ex-c3 ex-thick ex-balance-trace" d="M622 473 Q653 484 677 463"/>' +
      T(652, 510, "FCR: RoCoF fékezése", "ex-tech-detail"));
    s += G("5", '<path pathLength="1" class="ex-line ex-c3 ex-thick ex-balance-trace" d="M677 463 C714 445 751 407 790 395"/>' +
      T(737, 451, "aFRR", "ex-tech-detail"));
    s += G("6-7", '<path pathLength="1" class="ex-line ex-c1 ex-thick ex-balance-trace" d="M790 395 Q825 391 856 391"/>' +
      T(822, 425, "mFRR / helyreállítás", "ex-tech-detail"));
    s += G("7", circ(856, 391, 5, "ex-fill3") + T(856, 374, "50 Hz közelében", "ex-tech-detail", "end"));
    s += G("1-7", T(38, 637, "A frekvenciamenet szemléltető; a valós válasz a rendszer állapotától, a tartalékoktól és az üzemirányítási szabályoktól függ.", "ex-tech-detail", "start"));
    return s;
  }

  SC.balance = {
    id: "egyensuly", title: "Rendszeregyensúly és frekvencia",
    lead: "A kontinentális európai szinkronrendszerben a termelés és az import fedezi a fogyasztást és az exportot. A frekvencia az egész összekapcsolt rendszer egyensúlyáról jelez, nem külön Magyarországéról.",
    viewBox: "0 0 920 680",
    alt: "Erőművi villamos egyvonalas és szabályozási séma: gőzturbina, szinkrongenerátor metszeti rotorral és állórésszel, megszakító, blokktranszformátor, hálózati sín és terhelés; FCR, aFRR, mFRR vezérlési lánc és frekvenciaválasz",
    steps: function () {
      return [
        { t: "Egyensúlyban 50 Hz körül", x: "A rendszerbe betáplált teljesítmény — a termelés és az import — fedezi a kivett teljesítményt — a fogyasztást és az exportot. A szinkronrendszer frekvenciája a névleges 50 Hz körül marad." },
        { t: "Zavar: nő a fogyasztás vagy kiesik egy erőmű", x: "A teljesítményigény hirtelen meghaladja a betáplálást. A zavar az összekapcsolt európai rendszerben jelenik meg; a hiányt nem egyetlen ország termelési mérlege viseli." },
        { t: "A forgó gépek mozgási energiát adnak le", x: "A szinkron gépek forgó tömege átmenetileg fedezi a hiány egy részét. A forgás lassul, ezért a frekvencia esik; a tehetetlenség mérsékli a változás gyorsaságát. Az inverteres termelés nem ad közvetlenül szinkron forgó tömeget, de megfelelő vezérléssel gyors frekvenciatámogatást nyújthat." },
        { t: "FCR: megállítja a frekvencia esését", x: "A frekvenciaeltérésre a szabályozott egységek automatikusan reagálnak. Az elsődleges frekvenciaszabályozás (FCR) másodpercek alatt fékezi a változást; a frekvencia ekkor még eltérhet az 50 Hz-től." },
        { t: "aFRR: visszaállítja a frekvenciát", x: "A másodlagos, automatikus szabályozás (aFRR) a rendszerirányító jelére változtatja a teljesítményt. Perces időskálán visszavezeti a frekvenciát 50 Hz közelébe, és segít helyreállítani az ütemezett határáramlásokat." },
        { t: "mFRR: felszabadítja a gyors tartalékot", x: "A rendszerirányító által aktivált mFRR átveszi a tartósabb teljesítménykorrekciót, így az FCR és az aFRR újra rendelkezésre állhat. Az aktiválás és az időtartam a rendszerhelyzettől függ." },
        { t: "Helyreáll az egyensúly", x: "A betáplált és kivett teljesítmény ismét egyensúlyban van, a frekvencia visszatér 50 Hz közelébe. A tartalékok rendezése felkészíti a rendszert a következő zavarra." }
      ];
    },
    scene: frequencyScene,
    note: "Elvi, nem méretarányos animáció: a görbe és az időlépték szemléltető. Az élő frekvencia az egész kontinentális európai szinkronrendszer mért értéke; a forgó tömeg becslése külön szakaszban látható."
  };

  // ---------------------------------------------------------------- vízerőmű
  SC.hydro = {
    id: "viz", title: "Hogyan működik egy vízerőmű?",
    lead: "A felduzzasztott víz helyzeti energiája a turbinán mozgási energiává, a generátorban villamos energiává alakul. A teljesítményt az esésmagasság és a vízhozam adja.",
    viewBox: "0 0 800 480",
    alt: "Folyami vízerőmű metszeti és villamos sémája: felvíz, zsilip, nyomócső, Kaplan-turbina, függőleges tengelyű szinkrongenerátor, szívócső, alvíz, szabályozó és transzformátor",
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
      s += sheet(800, 480, "VÍZERŐMŰ | HIDRAULIKUS METSZET ÉS SZINKRONGENERÁTOR", "KAPLAN · ELVI");
      s += G("*", '<rect class="ex-water" x="30" y="97" width="182" height="124"/><path class="ex-tech-fluid-cold" d="M30 98 H212"/>' +
        T(120, 88, "FELVÍZ", "ex-tech-tag") + T(120, 117, "H · esésmagasság", "ex-tech-detail"));
      s += G("*", poly([[212, 68], [260, 68], [278, 414], [200, 414]], "ex-tech-metal") + T(238, 440, "gát / intake", "ex-tech-detail"));
      s += G("1-2", line([[176, 112], [176, 279]], "ex-tech-control") + AR(176, 279, 90, "ex-c4") + AR(176, 112, -90, "ex-c4") +
        T(162, 191, "H", "ex-tech-tag", "end"));
      s += G("2-3", rect(201, 202, 44, 58, "ex-tech-eq", 3) + line([[207, 210], [239, 251]], "ex-tech-rule") +
        line([[216, 207], [244, 235]], "ex-tech-rule") + T(224, 278, "szívórostély", "ex-tech-detail"));
      s += G("2-3", line([[245, 231], [358, 314]], "ex-tech-fluid-cold") + line([[245, 249], [358, 332]], "ex-tech-fluid-cold") +
        ST([[245, 231], [358, 314]], "ex-c1", 1.4) + ST([[245, 249], [358, 332]], "ex-c1", 1.4) +
        T(293, 271, "nyomócső · Q", "ex-tech-detail"));
      s += G("3", '<path class="ex-tech-eq" d="M290 270 l23 17 -23 17 23 17 -23 17"/>' +
        T(286, 355, "vezetőkészülék", "ex-tech-detail"));
      s += G("3-4", '<path class="ex-tech-machine" d="M350 290 C385 266 455 276 474 320 C455 364 385 374 350 348 Z"/>' +
        '<circle class="ex-tech-stator" cx="408" cy="320" r="36"/><circle class="ex-tech-core" cx="408" cy="320" r="10"/>' +
        '<path class="ex-tech-gear" d="M408 310 L430 289 M408 310 L387 289 M408 330 L430 351 M408 330 L387 351"/>' +
        T(411, 382, "spirálház + Kaplan-járókerék", "ex-tech-detail"));
      s += G("4", line([[408, 284], [408, 203]], "ex-tech-shaft") + rect(365, 116, 86, 74, "ex-tech-stator", 24) +
        '<ellipse class="ex-tech-machine" cx="408" cy="153" rx="28" ry="19"/>' +
        '<path class="ex-tech-coil" d="M379 127 v52 M391 120 v66 M425 120 v66 M437 127 v52"/>' +
        T(408, 146, "G", "ex-b") + T(408, 107, "állórész / forgórész", "ex-tech-detail") +
        T(408, 215, "függőleges tengely", "ex-tech-detail"));
      s += G("5", '<path class="ex-tech-fluid-cold" d="M408 356 L408 392 Q408 407 430 407 H520"/>' +
        ST([[408, 356], [408, 392], [430, 407], [520, 407]], "ex-c1", 1.5) +
        '<rect class="ex-water" x="520" y="332" width="245" height="76"/><path class="ex-tech-fluid-cold" d="M520 332 H765"/>' +
        T(641, 355, "ALVÍZ / szívócső", "ex-tech-tag") + T(641, 380, "nyomásenergia visszanyerése", "ex-tech-detail"));
      s += G("6", '<path class="ex-tech-control" d="M333 236 V218 H295 V289"/>' +
        component(500, 94, 132, 62, "GOV", "turbinaszabályozó", "6", "lapátállítás") +
        line([[451, 153], [483, 153], [483, 125], [500, 125]], "ex-tech-control") +
        T(566, 179, "frekvenciaszabályozás / tartalék", "ex-tech-detail"));
      s += G("4-6", line([[451, 153], [464, 153], [464, 75], [670, 75], [670, 392]], "ex-tech-wire") + line([[670, 392], [705, 392]], "ex-tech-wire") +
        transformer(724, 392, "4-6", "T1") + line([[744, 392], [775, 392]], "ex-tech-wire") +
        line([[775, 370], [775, 414]], "ex-tech-bus") + T(775, 439, "hálózat", "ex-tech-detail"));
      s += G("1-2", T(43, 309, "P = η · ρ · g · Q · H", "ex-tech-tag", "start") +
        T(43, 331, "teljesítmény = hatásfok × vízhozam × esés", "ex-tech-detail", "start"));
      return s;
    },
    note: "Az ábra az elvet mutatja; a méretarányok és a mozgás sebessége szemléltetők. A tényleges vízállás- és vízhozam-adat az OVF-engedély alapján külön, jelölt forrásként kerülhet be."
  };

  SC.order = ["wind", "solar", "gas", "nuclear", "balance", "hydro"];
  root.GFExplainScenes = SC;
  if (typeof module !== "undefined" && module.exports) module.exports = SC;
})(typeof window !== "undefined" ? window : globalThis);
