/* GridFlow – vezetett, lépéses jelenet (GFTour): bal oldalt szöveg és számolt érték, jobb oldalt animált rajz, a kamera lépésenként a tárgyalt részre közelít.
   A fizika tiszta függvény (GFTour.windPhysics), a rajz szemléltető, nem egy konkrét gép adata. */
(function (root) {
  "use strict";
  var T = root.GFTour = root.GFTour || {};
  var NF = {}; function nf(v, d) { d = d || 0; var k = d; NF[k] = NF[k] || new Intl.NumberFormat("hu-HU", { minimumFractionDigits: d, maximumFractionDigits: d }); return NF[k].format(v); }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // ---------------------------------------------------------------- fizika (példagép: 2 MW, 90 m rotor)
  var RHO = 1.225, CPE = 0.42, VCI = 3, VCO = 25, LAM = 8;
  T.windPhysics = function (v, Pn, D) {
    v = Math.max(0, +v); Pn = Pn || 2; D = D || 90;
    var A = Math.PI * D * D / 4, avail = 0.5 * RHO * A * v * v * v / 1e6;
    var vr = clamp(Math.cbrt(2 * Pn * 1e6 / (RHO * A * CPE)), VCI + 1, VCO - 1), rpmR = 60 * LAM * vr / (Math.PI * D), rpmMin = 0.55 * rpmR;
    var off = v < VCI || v >= VCO, el = off ? 0 : Math.min(Pn, avail * CPE);
    var rpm = off ? 0 : clamp(60 * LAM * v / (Math.PI * D), rpmMin, rpmR);
    var pitch = (!off && v > vr) ? 26 * Math.sqrt(Math.max(0, 1 - Math.pow(vr / v, 3))) : 0;
    return { avail: avail, el: el, rpm: rpm, pitch: pitch, vr: vr, off: off, tip: Math.PI * D * rpm / 60, A: A };
  };
  T.curvePath = function (Pn, D, x0, y0, w, h) { var d = "", k; for (k = 0; k <= 60; k++) { var v = k * 0.5, e = T.windPhysics(v, Pn, D).el; d += (k ? "L" : "M") + (x0 + w * v / 30).toFixed(1) + " " + (y0 + h - h * e / Pn).toFixed(1) + " "; } return d; };

  // ---------------------------------------------------------------- a szélerőmű rajza (viewBox 1000 × 620, a szél balról jön)
  var HUB = [322, 250];
  // A rotor síkja merőleges a képernyőre (oldalnézet): a lapát függőleges, a látszó hossza a forgás szögének koszinuszával változik.
  function blade() { return '<path class="w bw" d="M-8 -16 C-7 -50 -5 -110 -1 -150 C0 -170 0 -186 0 -196 C1 -186 1 -170 2 -150 C5 -110 8 -50 9 -16 Z"/><path class="ln thin" d="M0 -22 L0 -170"/>'; }
  function windSvg() {
    var s = "", i, y;
    s += '<defs><linearGradient id="trG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fa9bf" stop-opacity=".34"/><stop offset="1" stop-color="#1b2a35" stop-opacity=".5"/></linearGradient>' +
      '<linearGradient id="trGm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8a9ff" stop-opacity=".32"/><stop offset="1" stop-color="#241f45" stop-opacity=".55"/></linearGradient>' +
      '<linearGradient id="trGo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b3f4d"/><stop offset=".5" stop-color="#18262f"/><stop offset="1" stop-color="#0e171d"/></linearGradient>' +
      '<linearGradient id="trGt" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#16222a"/><stop offset=".32" stop-color="#3a5262"/><stop offset=".7" stop-color="#1a2832"/><stop offset="1" stop-color="#0e171d"/></linearGradient>' +
      '<linearGradient id="trGb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7d90a3"/><stop offset=".45" stop-color="#eef3f8"/><stop offset="1" stop-color="#8da0b3"/></linearGradient>' +
      '<linearGradient id="trGg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22343e"/><stop offset="1" stop-color="#0a1318"/></linearGradient>' +
      '<linearGradient id="trGd" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6f8294" stop-opacity=".0"/><stop offset=".5" stop-color="#9fb4c8" stop-opacity=".22"/><stop offset="1" stop-color="#6f8294" stop-opacity=".0"/></linearGradient></defs>';
    s += '<rect class="ground" x="-400" y="585" width="1800" height="400"/><path class="ln thin" d="M-400 585 H1400"/>';
    // szél: a rotor előtt gyors, mögötte lassabb (a rotor energiát vesz ki a szélből)
    for (y = 30; y <= 570; y += 30) {
      var inRotor = y > 40 && y < 460;
      s += '<path class="air" d="M-40 ' + y + ' H' + (inRotor ? 292 : 1040) + '"/>';
      if (inRotor) s += '<path class="air slow" d="M' + (y > 206 && y < 294 ? 612 : 352) + ' ' + y + ' H1040"/>';
    }
    // torony és kábel
    s += '<g data-p="tower"><path class="w o" d="M526 294 H554 L570 585 H510 Z"/><path class="ln thin" d="M540 300 V585"/></g>';
    s += '<g data-p="ctl"><rect class="w" x="508" y="294" width="64" height="9" rx="2"/><rect class="w" x="514" y="303" width="10" height="8" rx="1"/><rect class="w" x="556" y="303" width="10" height="8" rx="1"/><text x="590" y="304" class="mu">azimutállítás</text>' +
      '<path class="ln thin" d="M566 206 V176"/><g class="spin" style="transform-origin:566px 170px;--rs:1.1s"><path class="ln" d="M566 170 m-11 0 h22 M566 170 m0 -11 v22"/></g><circle class="w" cx="566" cy="170" r="3"/><circle class="w t" cx="555" cy="170" r="2.6"/><circle class="w t" cx="577" cy="170" r="2.6"/>' +
      '<path class="ln thin" d="M590 206 V184"/><path class="w t" d="M572 186 L606 186 L598 181 M606 186 L598 191"/><text x="588" y="160" class="mu">szél-érzékelő</text></g>';
    // gondola
    s += '<g data-p="nacelle"><rect class="w o" x="336" y="206" width="270" height="88" rx="14"/></g>';
    // főtengely és csapágy
    s += '<g data-p="shaft"><rect class="w m" x="388" y="232" width="24" height="36" rx="3"/><path class="ln m" d="M338 250 H448"/><text x="400" y="224" class="mu" text-anchor="middle">főcsapágy</text></g>';
    // hajtómű, fék, gyors tengely, generátor (hajtóműves)
    s += '<g data-p="gear" class="gear-only"><rect class="w m" x="448" y="224" width="62" height="52" rx="5"/><circle class="w m t" cx="468" cy="250" r="14"/><circle class="w m t" cx="494" cy="250" r="9"/><text x="479" y="289" class="mu" text-anchor="middle">hajtómű 1 : 100</text>' +
      '<path class="ln m" d="M510 250 H544"/><rect class="w t" x="522" y="228" width="6" height="44"/><rect class="w t" x="518" y="224" width="14" height="6" rx="1"/><text x="525" y="221" class="mu" text-anchor="middle">fék</text></g>';
    s += '<g data-p="gen" class="gear-only e"><rect class="w" x="544" y="226" width="52" height="48" rx="6"/><circle class="w t" cx="570" cy="250" r="15"/><path class="ln" d="M562 252 q4 -7 8 0 t8 0"/><text x="570" y="223" class="mu" text-anchor="middle">generátor</text></g>';
    // direkt hajtás
    s += '<g data-p="gen" class="dir-only e"><path class="ln m" d="M412 250 H424"/><rect class="w" x="424" y="214" width="76" height="72" rx="8"/><ellipse class="w t" cx="462" cy="250" rx="26" ry="26"/><path class="ln" d="M452 252 q5 -8 10 0 t10 0"/><text x="462" y="210" class="mu" text-anchor="middle">gyűrű alakú generátor (nincs hajtómű)</text></g>';
    // kábel a toronyban
    s += '<path class="elb" d="M570 274 V300 H540 V548 H610"/><path class="el gear-only" d="M570 274 V300 H540 V548 H610"/>';
    s += '<path class="elb dir-only" d="M462 286 V302 H540 V548 H610"/><path class="el dir-only" d="M462 286 V302 H540 V548 H610"/>';
    // frekvenciaváltó
    s += '<g data-p="conv" class="e"><rect class="w" x="610" y="516" width="92" height="64" rx="7"/><path class="ln" d="M622 540 q5 -9 10 0 t10 0"/><path class="ln thin" d="M650 540 h12"/><path class="ln" d="M672 534 h14 M672 542 h14"/><text x="656" y="566" class="k" text-anchor="middle">frekvenciaváltó</text><text x="656" y="510" class="mu" text-anchor="middle">AC → DC → AC</text></g>';
    // transzformátor és hálózat
    s += '<path class="elb" d="M702 548 H736"/><path class="el" d="M702 548 H736"/>';
    s += '<g data-p="trafo" class="e"><circle class="w" cx="752" cy="538" r="16"/><circle class="w" cx="752" cy="558" r="16"/><text x="752" y="590" class="mu" text-anchor="middle" dy="14">transzformátor 0,69 / 20 kV</text></g>';
    s += '<path class="elb" d="M768 548 H850 V474 H900"/><path class="el" d="M768 548 H850 V474 H900"/>';
    s += '<g data-p="grid"><path class="w t" d="M888 585 L898 440 H902 L912 585"/><path class="ln" d="M870 462 H930 M876 484 H924 M892 520 L908 480 M908 520 L892 480"/><path class="ln thin" d="M870 462 Q820 470 760 458 M930 462 Q990 470 1060 458"/><text x="900" y="428" class="mu" text-anchor="middle">20 kV gyűjtőhálózat</text></g>';
    // forgórész: három lapát; a lapátszög a lapát látszó szélességét változtatja
    s += '<g data-p="blades"><ellipse class="disc" cx="' + HUB[0] + '" cy="' + HUB[1] + '" rx="9" ry="196"/><g class="rot" id="trRot" style="--rs:5s">' +
      [0, -0.3333, -0.6667].map(function (ph) { return '<g class="bs" style="--ph:' + ph + ';transform-origin:' + HUB[0] + 'px ' + HUB[1] + 'px"><g transform="translate(' + HUB[0] + " " + HUB[1] + ')"><g class="pi">' + blade() + '</g></g></g>'; }).join("") + '</g></g>';
    s += '<g data-p="hub"><path class="w" d="M306 230 Q284 236 278 250 Q284 264 306 270 Z"/><rect class="w" x="304" y="226" width="36" height="48" rx="9"/><path class="ln thin" d="M322 228 V272"/>' +
      '<path class="pitch-arrow" d="M304 212 q18 -12 36 0 M340 212 l-8 -3 M340 212 l-5 7"/><path class="pitch-arrow" d="M304 288 q18 12 36 0 M340 288 l-8 3 M340 288 l-5 -7"/></g>';
    // méretvonal
    s += '<g data-p="dim"><path class="ln thin" d="M150 54 V446 M142 54 H158 M142 446 H158"/><text x="140" y="250" text-anchor="middle" transform="rotate(-90 140 250)">rotorátmérő ≈ 90 m</text>' +
      '<path class="ln thin" d="M960 250 V585 M952 250 H968 M952 585 H968"/><text x="950" y="420" text-anchor="middle" transform="rotate(-90 950 420)">agymagasság ≈ 100 m</text><text x="500" y="604" text-anchor="middle" class="mu">A rajz nem méretarányos: a gondola a láthatóság miatt nagyított.</text></g>';
    return s;
  }
  var CAM = {
    all: [60, 0, 880, 546], blades: [110, 20, 700, 434], hub: [170, 150, 330, 205], shaft: [300, 172, 270, 167], gear: [380, 168, 260, 161], gen: [420, 168, 250, 155], gend: [350, 168, 250, 155],
    conv: [500, 452, 300, 186], trafo: [620, 400, 400, 248], ctl: [400, 128, 320, 198]
  };

  // ---------------------------------------------------------------- a lépések (szöveg + a kiemelt elemek + a kamera)
  function steps(st) {
    var p = T.windPhysics(st.v), I = p.el * 1e6 / (Math.sqrt(3) * 20e3 * 0.98), dd = st.direct;
    return [
      { id: "blades", cam: "blades", on: ["blades", "dim"], inset: "foil", title: "A lapát szárny, nem vitorla", kick: "A szél és a lapátok",
        text: "<p>A szél nem tolja el a lapátot: körbeáramlik rajta, ahogy a repülőgép szárnyán. A lapát egyik oldalán gyorsabban fut a levegő, mint a másikon, és ez a különbség <b>felhajtóerőt</b> ad, ez forgatja a rotort.</p><p>A szélben sok energia van, és a sebességgel meredeken nő: kétszer erősebb szélben <b>nyolcszor</b> annyi teljesítmény áramlik át a rotoron (P ~ v³). A lapátok ennek csak egy részét veszik ki, ezért mögöttük a szél lassabb.</p>",
        calc: "A rotorkörön most áthaladó szél teljesítménye: <b>" + nf(p.avail, 2) + " MW</b>, ebből a gép villamos teljesítménye <b>" + nf(p.el, 2) + " MW</b>.<small>P = ½ · ρ · A · v³; ρ = 1,225 kg/m³, A = 6362 m² (90 m átmérő). Példagép, szemléltető.</small>" },
      { id: "hub", cam: "hub", on: ["hub", "blades"], title: "Az agy forgatja a lapátot a saját tengelye körül", kick: "Agy és lapátszög",
        text: "<p>Az agyban motorok állítják a lapátszöget. Gyenge szélben a lapát teljes felületével fogja a szelet. <b>Névleges szél fölött</b> kiforgatják, hogy a teljesítmény ne nőjön tovább, vészleállításkor pedig zászló állásba, így a rotor lefékeződik.</p>",
        calc: p.pitch > 0.05 ? "Ennél a szélnél a gép névleges teljesítményen van, a lapátszög kb. <b>" + nf(p.pitch, 0) + "°</b>.<small>Közelítő képlet, gépenként eltér.</small>" : "Ennél a szélnél a lapátszög <b>0°</b> (teljes teljesítmény felé), a névleges szélsebesség <b>" + nf(p.vr, 1) + " m/s</b>." },
      { id: "shaft", cam: "shaft", on: ["shaft", "hub", "nacelle"], title: "Lassú, de nagy nyomatékú főtengely", kick: "Főtengely és főcsapágy",
        text: "<p>A rotor másodpercenként csak ötödfordulatot tesz meg, ezért a főtengely nagy nyomatékot visz. A <b>főcsapágy</b> a rotor súlyát és a szél tolóerejét tartja; a csapágykárok a jellemző hibaforrások közé tartoznak.</p>",
        calc: "A rotor fordulata most <b>" + nf(p.rpm, 1) + " 1/min</b>, a lapátcsúcs sebessége <b>" + nf(p.tip, 0) + " m/s</b>.<small>λ = 8 gyorsjárási tényezőre és a névleges fordulat korlátjára szemléltetve.</small>" },
      dd ? { id: "gear", cam: "gen", on: ["shaft", "gen", "nacelle"], title: "Hajtómű nélkül: a generátor a rotor fordulatán forog", kick: "Direkt hajtás",
        text: "<p>A közvetlen hajtású gépnél nincs hajtómű és nincs gyors tengely. A generátor ezért nagy átmérőjű, sok pólusú gyűrű, amely a lassú fordulatot is képes feldolgozni. Nincs olajkenésű hajtómű, de a generátor nagyobb és nehezebb.</p>",
        calc: "A generátor fordulata megegyezik a rotoréval: <b>" + nf(p.rpm, 1) + " 1/min</b>." }
      : { id: "gear", cam: "gear", on: ["gear", "shaft", "nacelle"], title: "Százszoros gyorsítás", kick: "Hajtómű és fék",
        text: "<p>A hajtómű a lassú tengelyt a generátornak megfelelő, kb. <b>százszoros</b> fordulatra gyorsítja. A gyors tengelyen tárcsafék áll: a szervizelésnél rögzíti a rotort, vészleállításnál segít a lapátszög mellett. A normál fékezést a lapátok kiforgatása végzi.</p>",
        calc: "A gyors tengely fordulata kb. <b>" + nf(p.rpm * 100, 0) + " 1/min</b> (a rotoré " + nf(p.rpm, 1) + " 1/min).<small>Áttétel 1 : 100, szemléltető.</small>" },
      { id: "gen", cam: dd ? "gend" : "gen", on: ["gen", "nacelle"], el: true, title: "A forgás villamos energiává alakul", kick: "Generátor",
        text: "<p>A generátor a forgási energiát <b>villamos energiává</b> alakítja, kb. 690 V kapocsfeszültségen. A fordulata a széllel változik, ezért a frekvenciája nem 50 Hz: ezt oldja meg a következő elem.</p>",
        calc: "A generátor most <b>" + nf(p.el, 2) + " MW</b> villamos teljesítményt ad.<small>Hűtés: a gondola léghűtő köre viszi el a veszteségi hőt.</small>" },
      { id: "conv", cam: "conv", on: ["conv", "tower"], el: true, title: "Változó frekvenciából 50 Hz", kick: "Frekvenciaváltó",
        text: "<p>A kábel a toronyban lefut a frekvenciaváltóhoz. Az egyenirányító és az inverter együtt a változó fordulatú generátor villamos energiáját a hálózat <b>50 Hz-es</b> frekvenciájához és feszültségéhez igazítja. A hálózat és a forgó gép így nem kapcsolódik közvetlenül egymáshoz.</p>",
        calc: "Kimenet: <b>690 V, 50 Hz</b>, teljesítmény <b>" + nf(p.el, 2) + " MW</b>.<small>A hálózati szabályzat szerinti meddőteljesítmény-szabályozást és a hibán való átvezetést is a konverter adja.</small>" },
      { id: "trafo", cam: "trafo", on: ["trafo", "grid", "conv"], el: true, title: "Fel a középfeszültségre", kick: "Transzformátor és hálózat",
        text: "<p>A transzformátor a 690 V-ot a szélpark gyűjtőhálózatának <b>20 kV</b>-os szintjére emeli. A magasabb feszültségen ugyanakkora teljesítményt kisebb árammal lehet szállítani, ezért kisebb a veszteség. A kábel a park alállomásához fut.</p>",
        calc: "Az áram a 20 kV-os oldalon: <b>" + nf(I, 1) + " A</b>.<small>I = P / (√3 · U · cos φ), cos φ = 0,98.</small>" },
      { id: "ctl", cam: "ctl", on: ["ctl", "nacelle", "tower"], inset: "curve", title: "A gép maga dönt: forduljon, álljon, leálljon", kick: "Szabályozás",
        text: "<p>A gondola tetején a szélsebesség- és szélirányjel alapján a vezérlő a gépet a szélbe fordítja (azimutállítás), a lapátszöggel a teljesítményt szabályozza, és <b>25 m/s</b> fölött leállítja. 3 m/s alatt nem indul be, mert nem érné meg.</p>",
        calc: p.off ? "Ennél a szélnél a gép áll." : "A teljesítménygörbe pontja: <b>" + nf(st.v, 1) + " m/s → " + nf(p.el, 2) + " MW</b>.<small>Névleges szélsebesség: " + nf(p.vr, 1) + " m/s.</small>" }
    ];
  }

  // ---------------------------------------------------------------- a mount
  T.mount = function (host, opt) {
    opt = opt || {};
    var st = { i: 0, v: opt.v != null ? opt.v : 9, direct: false, paused: false };
    var reduce = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) st.paused = true;
    host.innerHTML = '<div class="tr" id="trRoot"><div class="tr-side"><p class="tr-kick" id="trKick"></p><h3 class="tr-title" id="trTitle"></h3><div class="tr-text" id="trText"></div><div class="tr-calc" id="trCalc"></div>' +
      '<div class="tr-nav"><button class="tr-btn" id="trPrev" type="button">← Előző</button><button class="tr-btn pri" id="trNext" type="button">Tovább →</button></div><p class="tr-src" id="trSrc"></p></div>' +
      '<div class="tr-main"><div class="tr-seg" role="group" aria-label="Kivitel"><button type="button" data-d="0" aria-pressed="true">Hajtóműves</button><button type="button" data-d="1" aria-pressed="false">Direkt hajtású</button></div>' +
      '<svg class="tr-svg" id="trSvg" viewBox="60 0 880 546" role="img" aria-label="Szélturbina animált rajza, lépésenként nagyítva">' + windSvg() + '</svg>' +
      '<div class="tr-dots" id="trDots" role="group" aria-label="Lépések"></div>' +
      '<div class="tr-inset" id="trFoil"><h4>A lapát keresztmetszete</h4><svg viewBox="0 0 230 110"><path d="M20 66 C60 40 110 36 160 48 C190 55 205 62 214 66 C150 78 70 80 20 66 Z" fill="rgba(138,180,255,.14)" stroke="#8ab4ff" stroke-width="1.3"/><path d="M8 40 H60 M8 56 H44 M14 86 H70 M30 96 H120" stroke="#7fc4e6" stroke-width="1" stroke-dasharray="8 6" opacity=".6"/><path d="M100 44 V12" stroke="#f2b84b" stroke-width="1.8"/><path d="M100 12 l-4 8 h8 z" fill="#f2b84b"/><text x="108" y="22" fill="#f2b84b" font-size="11" font-family="inherit">felhajtóerő</text><text x="8" y="106" fill="#a3b6b1" font-size="10.5" font-family="inherit">szél →   a felső oldalon gyorsabb az áramlás</text></svg></div>' +
      '<div class="tr-inset l" id="trCurve" style="width:250px"><h4>Teljesítménygörbe (szemléltető)</h4><svg viewBox="0 0 250 130" id="trCurveSvg"></svg></div>' +
      '<div class="tr-ctl"><label for="trV">Szélsebesség</label><input id="trV" type="range" min="0" max="30" step="0.5"><b id="trVv"></b></div>' +
      '<button class="tr-pause" id="trPause" type="button" aria-label="Mozgás szüneteltetése">❚❚</button></div></div>';
    var $ = function (id) { return host.querySelector("#" + id); };
    var svg = $("trSvg"), rot = $("trRot"), root_ = $("trRoot");
    var dots = $("trDots"), n = 8, k;
    for (k = 0; k < n; k++) { var b = document.createElement("button"); b.type = "button"; b.className = "tr-dot"; b.setAttribute("aria-label", "Lépés " + (k + 1)); b.dataset.i = k; dots.appendChild(b); }
    if (opt.src) $("trSrc").innerHTML = opt.src;

    // kamera: a viewBox sima átmenete
    var cam = CAM.all.slice(), target = cam.slice(), raf = 0;
    function ease(t) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
    function flyTo(c, instant) {
      if (instant || reduce) { cam = c.slice(); svg.setAttribute("viewBox", cam.join(" ")); svg.style.setProperty("--k", (cam[2] / 880).toFixed(3)); return; }
      var from = cam.slice(), t0 = performance.now(), dur = 900; cancelAnimationFrame(raf);
      (function tick(now) { var t = clamp((now - t0) / dur, 0, 1), e = ease(t); cam = from.map(function (a, i) { return a + (c[i] - a) * e; }); svg.setAttribute("viewBox", cam.map(function (x) { return x.toFixed(1); }).join(" ")); svg.style.setProperty("--k", (cam[2] / 880).toFixed(3)); if (t < 1) raf = requestAnimationFrame(tick); })(t0);
    }
    function physicsUpdate() {
      var p = T.windPhysics(st.v);
      var secs = p.rpm > 0 ? clamp(60 / p.rpm, 1.4, 9) : 0;
      if (p.rpm > 0) { rot.style.setProperty("--rs", secs.toFixed(2) + "s"); rot.classList.remove("still"); } else { rot.classList.add("still"); ; }
      var ad = st.v < 0.5 ? 0 : clamp(7 / Math.max(st.v, 1) * 1.6, 0.6, 5);
      svg.style.setProperty("--ad", ad.toFixed(2) + "s");
      svg.querySelectorAll(".air").forEach(function (e) { e.style.animationPlayState = st.v < 0.5 || st.paused ? "paused" : ""; });
      var sx = Math.max(0.28, Math.cos(p.pitch * 1.9 * Math.PI / 180));
      svg.querySelectorAll(".pi").forEach(function (g) { g.setAttribute("transform", "scale(" + sx.toFixed(3) + " 1)"); });
      $("trVv").textContent = nf(st.v, 1) + " m/s"; $("trV").value = st.v;
    }
    function curve() {
      var p = T.windPhysics(st.v), x0 = 28, y0 = 10, w = 206, h = 96, px = x0 + w * clamp(st.v, 0, 30) / 30, py = y0 + h - h * p.el / 2, s = "";
      s += '<path d="M' + x0 + " " + y0 + " V" + (y0 + h) + " H" + (x0 + w) + '" fill="none" stroke="#2a3d45"/>';
      s += '<path d="' + T.curvePath(2, 90, x0, y0, w, h) + '" fill="none" stroke="#8ab4ff" stroke-width="2"/>';
      [[VCI, "3"], [p.vr, nf(p.vr, 1)], [VCO, "25"]].forEach(function (q) { var x = x0 + w * q[0] / 30; s += '<path d="M' + x + " " + y0 + " V" + (y0 + h) + '" stroke="#2a3d45" stroke-dasharray="3 3"/><text x="' + x + '" y="' + (y0 + h + 12) + '" text-anchor="middle" fill="#6f8680" font-size="10" font-family="inherit">' + q[1] + "</text>"; });
      s += '<text x="' + (x0 + w) + '" y="' + (y0 + h + 24) + '" text-anchor="end" fill="#6f8680" font-size="10" font-family="inherit">szélsebesség (m/s)</text><text x="' + (x0 - 4) + '" y="' + (y0 + 8) + '" text-anchor="end" fill="#6f8680" font-size="10" font-family="inherit">2 MW</text>';
      s += '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="5" fill="#f2b84b" stroke="#090f14" stroke-width="2"/>';
      $("trCurveSvg").innerHTML = s;
    }
    function render(instant) {
      var S = steps(st), cur = S[st.i];
      $("trKick").innerHTML = "<b>" + (st.i + 1) + " / " + n + "</b> · " + esc(cur.kick);
      $("trTitle").textContent = cur.title; $("trText").innerHTML = cur.text; $("trCalc").innerHTML = cur.calc;
      $("trPrev").disabled = st.i === 0; $("trNext").textContent = st.i === n - 1 ? "Elölről ↺" : "Tovább →";
      dots.querySelectorAll(".tr-dot").forEach(function (d, i) { if (i === st.i) d.setAttribute("aria-current", "step"); else d.removeAttribute("aria-current"); });
      svg.setAttribute("class", "tr-svg has-focus" + (st.direct ? " direct" : "") + " s" + (st.i + 1));
      svg.querySelectorAll("[data-p]").forEach(function (g) { var id = g.getAttribute("data-p"), on = cur.on.indexOf(id) >= 0; g.classList.toggle("on", on); });
      $("trFoil").classList.toggle("on", cur.inset === "foil"); $("trCurve").classList.toggle("on", cur.inset === "curve");
      flyTo(CAM[cur.cam], instant); curve();
    }
    function go(i) { st.i = ((i % n) + n) % n; render(); }
    function refresh() { physicsUpdate(); render(true); if (!st.keep) { /* a kamera marad */ } }
    $("trPrev").addEventListener("click", function () { go(st.i - 1); });
    $("trNext").addEventListener("click", function () { go(st.i + 1); });
    dots.addEventListener("click", function (e) { var b = e.target.closest(".tr-dot"); if (b) go(+b.dataset.i); });
    $("trV").addEventListener("input", function (e) { st.v = +e.target.value; physicsUpdate(); var S = steps(st), cur = S[st.i]; $("trCalc").innerHTML = cur.calc; curve(); });
    host.querySelectorAll(".tr-seg button").forEach(function (b) { b.addEventListener("click", function () { st.direct = b.dataset.d === "1"; host.querySelectorAll(".tr-seg button").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); render(); }); });
    $("trPause").addEventListener("click", function () { st.paused = !st.paused; root_.classList.toggle("paused", st.paused); $("trPause").textContent = st.paused ? "▶" : "❚❚"; $("trPause").setAttribute("aria-label", st.paused ? "Mozgás indítása" : "Mozgás szüneteltetése"); physicsUpdate(); });
    root_.setAttribute("tabindex", "0");
    root_.addEventListener("keydown", function (e) { if (e.target.matches("input")) return; if (e.key === "ArrowRight") { go(st.i + 1); e.preventDefault(); } if (e.key === "ArrowLeft") { go(st.i - 1); e.preventDefault(); } });
    if (st.paused) { root_.classList.add("paused"); $("trPause").textContent = "▶"; }
    physicsUpdate(); render(true);
    return { go: go, set: function (v) { st.v = clamp(+v, 0, 30); physicsUpdate(); render(true); }, state: st };
  };
})(typeof window !== "undefined" ? window : globalThis);
