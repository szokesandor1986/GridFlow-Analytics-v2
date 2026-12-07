/* GridFlow – „Tévhit vagy tény?” kártyák a fejezetek végén (GFMyth).
   Kinyitható kártyák: a cím a gyakori állítás, alatta a pontos magyarázat és hivatkozás a fejezet megfelelő részére.
   A minősítés szóval jelenik meg (Tévhit / Félreértés / Részben igaz / Fontos pontosítás), nem csak színnel.
   A tartalom állandó szakmai ismeret, nem élő adat; a számok csak a méréstechnikai alapértékek (pl. normál frekvenciasáv), és egyeznek a módszertan oldallal.
   A tiszta részek Node-ban tesztelhetők (tests/test_gfmyth.js). */
(function (root) {
  "use strict";
  var Y = root.GFMyth = root.GFMyth || {};
  Y.VERDICTS = ["Tévhit", "Félreértés", "Részben igaz", "Fontos pontosítás"];

  // fejezet-azonosító → [{claim, verdict, why, see: [href, felirat]}]
  Y.CARDS = {
    most: [
      { claim: "A villamos energiát a hálózat tárolja, ezért mindig van tartalék a vezetékben.", verdict: "Tévhit",
        why: "A vezetékekben nem tárolódik villamos energia. A termelésnek (és az importnak) minden pillanatban pontosan követnie kell a fogyasztást; a tárolók (például víztározós erőmű, akkumulátor) ennek a kiegyenlítésében segítenek. Ha a termelés és a fogyasztás eltér, a hálózati frekvencia változik: kevés termelésnél 50 Hz alá, sok termelésnél fölé megy. Ezért a frekvencia a rendszer egyensúlyának fő mutatója.",
        see: ["#halozat", "Hálózat: frekvencia és egyensúly"] },
      { claim: "A villamos energia a vezetékben az elektronok fénysebességű áramlása.", verdict: "Félreértés",
        why: "A fémvezetőben az elektronok sodródási sebessége a milliméter per másodperc nagyságrendjébe esik. Amit gyorsan, a fény sebességének jelentős hányadával továbbít a vezeték, az az energia: az elektromágneses tér terjed a vezeték körül. Ezért kapcsolható be a lámpa „azonnal”, noha az elektronok alig mozdulnak el.",
        see: ["#most", "Mutatók: fogyasztás és termelés (MW)"] }
    ],
    eromuvek: [
      { claim: "A szélerőmű mindig a névleges teljesítményén termel.", verdict: "Tévhit",
        why: "A szélturbina teljesítménye nagyjából a szélsebesség köbével nő, ezért a névleges értéket csak a névleges szélsebességnél éri el (a mai gépeknél jellemzően 11–13 m/s). Alatta kevesebbet ad, felette a szabályozás korlátozza a teljesítményt, kb. 25 m/s-nál pedig a védelem leállítja a gépet. Az éves átlagos teljesítmény ezért a névleges érték töredéke (ez a kapacitástényező).",
        see: ["#eromuvek", "Erőművek: szél, működés közben"] },
      { claim: "Az atomerőmű gyorsan fel- és leterhelhető, ezért ő végzi a szabályozást.", verdict: "Tévhit",
        why: "Az atomerőmű alapvetően alapterhelésű: egyenletesen, nagy kihasználással termel. A teljesítmény módosítása a reaktorfizika és a fűtőelemek igénybevétele miatt korlátozott, ezért nem jellemző. A gyors szabályozás nagyobb része a gázerőművekre, a tározókra és a határkeresztező kereskedelemre hárul.",
        see: ["#eromuvek", "Erőművek: a paksi atomerőmű"] }
    ],
    piac: [
      { claim: "A day-ahead ár az, amit a háztartás fizet egy kilowattóráért.", verdict: "Tévhit",
        why: "A day-ahead ár a másnapi nagykereskedelmi (tőzsdei) ár egy órára, €/MWh egységben. A háztartási számla ettől eltér: a lakossági ár jellemzően nem követi óráról órára a tőzsdei árat, és a rendszerhasználati díjak, adók és egyéb tételek is benne vannak.",
        see: ["#piac", "Piac: day-ahead árak"] },
      { claim: "Negatív villamosenergia-ár csak adathiba lehet.", verdict: "Tévhit",
        why: "Negatív ár akkor alakulhat ki, ha az olcsón vagy támogatás mellett termelő, illetve a nehezen visszaszabályozható egységek termelése meghaladja a keresletet: a termelőnek ilyenkor olcsóbb fizetni, mint leállni. Az európai day-ahead piacon a harmonizált alsó árkorlát 2026. május 28-tól −600 €/MWh (korábban −500 €/MWh), tehát a negatív ár szabályos piaci eredmény.",
        see: ["#piac", "Piac: zónaárak"] },
      { claim: "Ha importálunk, az azért van, mert nem tudunk eleget termelni.", verdict: "Részben igaz",
        why: "A villamos energia a szabad határkeresztező kapacitás keretein belül az olcsóbb zónából a drágább felé áramlik. Az import tehát gyakran piaci döntés: akkor is érkezhet, ha a hazai erőművek többet tudnának termelni, csak drágábban. Valódi hiányról akkor beszélhetünk, ha a hazai termelés még a megvásárolható importtal együtt sem fedezi a fogyasztást.",
        see: ["#piac", "Piac: határok és nettó import"] }
    ],
    halozat: [
      { claim: "Az 50 Hz-nek mindig pontosan 50-nek kell lennie.", verdict: "Tévhit",
        why: "A hálózati frekvencia folyamatosan kicsit ingadozik, mert a termelés és a fogyasztás egyensúlya sosem tökéletes. A normál üzemi sáv 50 Hz ± 50 mHz; ennél nagyobb eltérésnél a rendszerirányítók szabályozási tartalékot aktiválnak. A tartósan 50 Hz-től távoli érték jelez bajt, a kis ingadozás nem.",
        see: ["#halozat", "Hálózat: frekvencia"] },
      { claim: "Ha kiesik egy távvezeték, azonnal megszakad a fogyasztók ellátása.", verdict: "Tévhit",
        why: "Az átviteli hálózatot (N−1) elv szerint tervezik és üzemeltetik: egy elem kiesése nem okozhat fogyasztói kimaradást, a terhelés átrendeződik a többi vezetékre. Gond akkor lehet, ha egyszerre több elem esik ki, vagy a rendszer már a kiesés előtt is erősen terhelt volt.",
        see: ["#halozat", "Hálózat: stresszmutatók"] }
    ],
    idojaras: [
      { claim: "A napelem télen vagy felhős időben nem termel.", verdict: "Tévhit",
        why: "A napelem szórt fénnyel is termel, csak kevesebbet. Télen a nap rövidebb ideig és alacsonyabban jár, ezért az éves termelés nagyobb része a tavaszi–nyári hónapokra esik. A termelés napközben csúcsosodik, borult időben pedig a derült napokhoz képest töredékére esik vissza.",
        see: ["#idojaras", "Időjárás: napsugárzás"] },
      { claim: "A földfelszín közelében mért szélsebesség megmondja, mennyit termel a szélerőmű.", verdict: "Félreértés",
        why: "A szél a talajtól távolodva erősödik, a szélturbina rotorja pedig a talaj felett 80–120 méteren dolgozik. A 10 méteren mért érték ezért alábecsüli, amit a gép lát. A GridFlow időjárási adatai a gondola magasságához közeli, 120 m-es szélsebességet használják.",
        see: ["#idojaras", "Időjárás: szél"] }
    ],
    gaz: [
      { claim: "A földgáz csak fűtéshez kell, a villamos energiához nem.", verdict: "Tévhit",
        why: "A gázerőművek és a kapcsolt hő- és villamosenergia-termelő egységek a magyar villamosenergia-termelés számottevő részét adják, és gyorsan szabályozhatók, ezért kiegyenlítik a nap- és szélerőművek ingadozását. A gázellátás zavara így a villamosenergia-rendszerre is hat.",
        see: ["#gaz", "Gáz: rendszer és tárolók"] },
      { claim: "Ha a gáztárolók tele vannak, a télen biztosan nincs gond.", verdict: "Fontos pontosítás",
        why: "A töltöttség az egyik fő mutató, de nem az egyetlen. A tárolóból naponta csak korlátozott mennyiség vehető ki (kitárolási teljesítmény), ezért nagy hidegben nem csak az számít, mennyi gáz van tárolva, hanem az is, milyen gyorsan érhető el. Fontos a vezetékes betáplálás és a szomszédos rendszerekkel való kapcsolat is.",
        see: ["#gaz", "Gáz: tárolók töltöttsége"] }
    ]
  };

  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function vclass(v) { return "mv-" + (v === "Tévhit" ? "myth" : v === "Félreértés" ? "mis" : v === "Részben igaz" ? "part" : "note"); }

  // Egy fejezet kártyái: <aside> <h3> + <details> kártyák. Ismeretlen fejezetre üres sztring.
  Y.html = function (id) {
    var cards = Y.CARDS[id]; if (!cards || !cards.length) return "";
    return '<h3 class="my-h">Tévhit vagy tény?</h3><div class="my-list">' + cards.map(function (c) {
      return '<details class="my-card ' + vclass(c.verdict) + '"><summary><span class="my-v">' + esc(c.verdict) + '</span><span class="my-c">' + esc(c.claim) + "</span></summary>" +
        '<div class="my-b"><p>' + esc(c.why) + "</p>" + (c.see ? '<a class="my-see" href="' + esc(c.see[0]) + '">' + esc(c.see[1]) + "</a>" : "") + "</div></details>";
    }).join("") + "</div>";
  };

  // A böngészőben: minden érintett fejezet végére egy <aside>, ha még nincs.
  Y.tag = function (doc) {
    Object.keys(Y.CARDS).forEach(function (id) {
      var sec = doc.getElementById(id);
      if (!sec || sec.querySelector(".my-aside")) return;
      var a = doc.createElement("aside"); a.className = "my-aside"; a.setAttribute("aria-label", "Tévhit vagy tény?");
      a.innerHTML = Y.html(id);
      sec.appendChild(a);
    });
  };
  if (typeof module !== "undefined" && module.exports) module.exports = Y;
})(typeof window !== "undefined" ? window : globalThis);
