/* GridFlow – egyoldalas felület: a meglévő modulok (a modul-HTML <main> tartalma és beágyazott szkriptjei) betöltése a szakaszokba.
   Működés:
   - a modulfájlt (pl. hatarok.html) lekéri, a <main> tartalmát a szakasz egy konténerébe másolja, a stíluslapját egyszer a <head>-be teszi;
   - a modul szkriptjét saját függvény-hatókörben futtatja, ahol a `document` egy szűkített nézet: a getElementById/querySelector(All)
     csak a modul konténerében keres, így az azonos azonosítójú elemek (banners, meta, tbl…) nem ütköznek;
   - a modulok közti hivatkozásokat (hatarok.html, historikus.html#…) a megfelelő szakaszra görgetésre cseréli;
   - a modulok a képernyő közelébe érve töltődnek be (IntersectionObserver), a lenyitható modulok az első lenyitáskor.
   Tiszta segédek (modulTérkép, hrefCél) Node-ban tesztelhetők. Nem tölt le külső szolgáltatásból semmit. */
(function (root) {
  "use strict";
  var S = {};

  // fájl -> szakasz azonosító (a modulok közti hivatkozások átírásához)
  var SECTION_OF = {
    "index.html": "most", "figyelo.html": "most", "fooldal.html": "most", "muszaki.html": "most", "adatok.html": "most",
    "eromuvek.html": "eromuvek",
    "europa.html": "piac", "nemzetkozi.html": "piac", "hatarok.html": "piac",
    "rendszerkep.html": "halozat", "magyarazo.html": "halozat", "forgotomeg.html": "halozat", "stresszradar.html": "halozat",
    "idojaras.html": "idojaras", "aszaly.html": "aszaly", "foldgaz.html": "gaz",
    "elemzesek.html": "elemzesek", "historikus.html": "adattar",
    "modszertan.html": "modszertan", "rolunk.html": "modszertan", "stilus.html": "modszertan"
  };
  S.SECTION_OF = SECTION_OF;

  // Egy modulhivatkozás célja az egyoldalas felületen: "hatarok.html" -> "#terkepek"; ismeretlen vagy külső cím: null.
  S.hrefCel = function (href) {
    if (!href || /^(https?:|mailto:|tel:|#|data:)/i.test(href)) return null;
    var f = href.split("#")[0].split("?")[0].replace(/^\.\//, "");
    if (/^(adatelemzesek|elemzesek|demo-elemzesek)\//.test(f)) return null;   // az egyedi elemzések nyílnak az elemzés-szakaszban
    return SECTION_OF[f] ? "#" + SECTION_OF[f] : null;
  };

  // ---------------------------------------------------------------- szűkített document
  function scopedDocument(box) {
    var real = document;
    return new Proxy(real, {
      get: function (t, k) {
        if (k === "getElementById") return function (id) { return box.querySelector("#" + String(id).replace(/([^\w-])/g, "\\$1")) || null; };
        if (k === "querySelector") return function (sel) { return box.querySelector(sel); };
        if (k === "querySelectorAll") return function (sel) { return box.querySelectorAll(sel); };
        if (k === "readyState") return "complete";
        if (k === "addEventListener") return function (ev, fn, o) { if (ev === "DOMContentLoaded") { setTimeout(fn, 0); return; } t.addEventListener(ev, fn, o); };
        if (k === "title") return "";
        var v = t[k];
        return typeof v === "function" ? v.bind(t) : v;
      },
      set: function (t, k, v) { if (k === "title") return true; t[k] = v; return true; }
    });
  }

  // ---------------------------------------------------------------- letöltés és értelmezés
  var pages = {};
  function load(url) {
    if (!pages[url]) pages[url] = fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status + " " + url);
      return r.text();
    }).then(function (html) {
      var d = new DOMParser().parseFromString(html, "text/html"), scripts = [];
      Array.prototype.forEach.call(d.querySelectorAll("script"), function (sc) {
        if (sc.src || sc.hasAttribute("src") || sc.hasAttribute("data-spa-skip")) return;
        if (sc.type && sc.type !== "text/javascript" && sc.type !== "module") return;
        // alkönyvtárból (adatelemzesek/, elemzesek/) betöltött oldal "../" adatgyökere az egyoldalas nézetben a gyökér
        scripts.push(/\//.test(url) ? sc.textContent.replace(/(\.load\([^)]*?,\s*)"\.\.\/"/g, '$1""') : sc.textContent);
      });
      var styles = Array.prototype.map.call(d.querySelectorAll("style"), function (st) { return st.textContent; });
      return { main: d.querySelector("main"), scripts: scripts, styles: styles };
    });
    return pages[url];
  }
  var styled = {};
  function addStyles(list) {
    list.forEach(function (css) {
      if (styled[css]) return; styled[css] = true;
      var st = document.createElement("style"); st.setAttribute("data-spa-mod", ""); st.textContent = css; document.head.appendChild(st);
    });
  }

  // Betölti az url modult a box konténerbe. Ismételt hívás nem tölti be újra.
  S.mount = function (box, url) {
    if (box.__mounted) return box.__mounted;
    box.setAttribute("aria-busy", "true");
    box.__mounted = load(url).then(function (pg) {
      if (!pg.main) throw new Error("nincs <main> a modulban: " + url);
      addStyles(pg.styles);
      var frag = document.createDocumentFragment();
      Array.prototype.forEach.call(pg.main.childNodes, function (n) { frag.appendChild(document.importNode(n, true)); });
      box.textContent = "";
      box.appendChild(frag);
      Array.prototype.forEach.call(box.querySelectorAll("noscript"), function (n) { n.parentNode.removeChild(n); });
      // a modul saját h1 címe h3 lesz (a szakasz kapja a h2-t); a hosszú alcím a lenyitható leírásba kerül (CSS rejti)
      Array.prototype.forEach.call(box.querySelectorAll("h1:not([data-keep])"), function (h) {
        var n = document.createElement("h3"); n.className = "mod-title"; n.id = h.id || ""; n.innerHTML = h.innerHTML; h.parentNode.replaceChild(n, h);
      });
      S.relink(box);
      S.partition(box);
      var doc = scopedDocument(box);
      pg.scripts.forEach(function (code, i) {
        try { (new Function("document", code))(doc); }
        catch (e) {
          if (root.console) console.error("[gfspa] " + url + " szkript #" + (i + 1) + ": ", e);
          var m = document.createElement("p"); m.className = "nodata"; m.setAttribute("role", "alert");
          m.textContent = "Ez a rész most nem tölthető be (" + url + ").";
          box.appendChild(m);
        }
      });
      box.removeAttribute("aria-busy");
      return box;
    }).catch(function (e) {
      if (root.console) console.error("[gfspa] " + url + ": ", e);
      box.textContent = ""; var m = document.createElement("p"); m.className = "nodata"; m.setAttribute("role", "alert");
      m.textContent = "Ez a rész most nem érhető el."; box.appendChild(m); box.removeAttribute("aria-busy");
    });
    return box.__mounted;
  };

  // Ugyanaz a modulfájl több helyen is megjelenhet, eltérő részekkel: data-only="#a,#b" csak a megnevezett kártyákat mutatja,
  // data-hide="#x" a megnevezetteket rejti. A rejtett elemek a DOM-ban maradnak (a modul szkriptje azonosító szerint hivatkozik rájuk), csak nem látszanak.
  S.partition = function (box) {
    var only = box.getAttribute("data-only"), hide = box.getAttribute("data-hide");
    if (only) {
      var sel = only.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
      Array.prototype.forEach.call(box.children, function (c) {
        if (!sel.some(function (q) { return c.matches(q) || c.querySelector(q); })) c.setAttribute("hidden", "");
      });
    }
    if (hide) hide.split(",").forEach(function (q) { q = q.trim(); if (q) Array.prototype.forEach.call(box.querySelectorAll(q), function (n) { n.setAttribute("hidden", ""); }); });
  };

  // Modulok közti hivatkozások átírása szakaszra görgetésre
  S.relink = function (scope) {
    Array.prototype.forEach.call(scope.querySelectorAll("a[href]"), function (a) {
      var tgt = S.hrefCel(a.getAttribute("href")); if (tgt) { a.setAttribute("href", tgt); a.removeAttribute("target"); }
    });
  };

  // Gyors ugrás a hosszú részeken: a modul látható kártyáiból (cím szerint) gombsor készül; a kártyák aszinkron töltődnek, ezért többször frissül.
  S.navLabel = function (t) {
    t = String(t || "").replace(/\s+/g, " ").trim().split(/ [–-] |: /)[0].replace(/[?.]+$/, "");
    return t.length > 30 ? t.slice(0, 29) + "…" : t;
  };
  S.nav = function (box) {
    var cards = Array.prototype.filter.call(box.querySelectorAll("section.card[id], .card[id]"), function (c) {
      if (c.closest("[hidden]") || c.hidden || !c.offsetHeight || c.offsetHeight < 120) return false;
      var h = c.querySelector("h2, h3"); return h && S.navLabel(h.textContent);
    });
    var prev = box.previousElementSibling, nav = prev && prev.classList && prev.classList.contains("fold-nav") && prev.hasAttribute("data-auto") ? prev : null;
    if (cards.length < 4) { if (nav) nav.remove(); return; }
    if (!nav) { nav = document.createElement("nav"); nav.className = "fold-nav"; nav.setAttribute("data-auto", ""); box.parentNode.insertBefore(nav, box); nav.addEventListener("click", function (e) { var b = e.target.closest("button[data-goto]"); if (!b) return; var t = Array.from(box.querySelectorAll("[id]")).find(function (card) { return card.id === b.getAttribute("data-goto"); }); if (!t) return; var rm = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches; t.scrollIntoView({ behavior: rm ? "auto" : "smooth", block: "start" }); }); }
    nav.setAttribute("aria-label", root.GFI18n?.t("Ugrás a részhez") || "Ugrás a részhez");
    var seen = {}, html = "";
    cards.forEach(function (c) {
      var l = S.navLabel(c.querySelector("h2, h3").textContent); if (seen[l]) return; seen[l] = 1;
      html += '<button type="button" data-goto="' + c.id.replace(/"/g, "") + '">' + l.replace(/[&<>]/g, "") + "</button>";
    });
    if (nav.__html !== html) { nav.innerHTML = html; nav.__html = html; }
  };

  // ---------------------------------------------------------------- lusta betöltés
  // .mod[data-src]: a képernyő közelébe érve tölt; a <details class="mod-fold"> az első lenyitáskor.
  S.lazy = function (scope) {
    var mods = Array.prototype.slice.call((scope || document).querySelectorAll(".mod[data-src]"));
    function go(m) { if (!m.__started) { m.__started = true; var pr = S.mount(m, m.getAttribute("data-src")); if (m.hasAttribute("data-nav") && pr && pr.then) pr.then(function () { [700, 2500, 6000].forEach(function (t) { setTimeout(function () { S.nav(m); }, t); }); }); } }
    var io = "IntersectionObserver" in window ? new IntersectionObserver(function (en) {
      en.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); go(e.target); } });
    }, { rootMargin: "1400px 0px" }) : null;
    mods.forEach(function (m) {
      var fold = m.closest("details.mod-fold");
      if (fold && !fold.open) { fold.addEventListener("toggle", function () { if (fold.open) go(m); }); return; }
      if (io) io.observe(m); else go(m);
    });
    // horgonyra ugrás: a célszakasz moduljai azonnal betöltődnek
    S.ensure = function (sectionId) {
      var sec = document.getElementById(sectionId); if (!sec) return;
      Array.prototype.forEach.call(sec.querySelectorAll(".mod[data-src]"), function (m) { var f = m.closest("details.mod-fold"); if (!f || f.open) go(m); });
    };
    return { go: go, mods: mods };
  };


  // ---------------------------------------------------------------- elemzés-olvasó: az egyedi elemzések a szakaszon belül nyílnak meg
  // A szakaszban lévő, adatelemzesek/… elemzesek/… demo-elemzesek/… oldalra mutató hivatkozások kattintásra a `reader` dobozba töltődnek.
  S.isAnalysis = function (href) { return !!href && /^(\.\/)?(adatelemzesek|elemzesek|demo-elemzesek)\/[^#?]+\.html/.test(href); };
  S.reader = function (section, reader) {
    section.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a || reader.contains(a) || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      var href = a.getAttribute("href"); if (!S.isAnalysis(href)) return;
      e.preventDefault(); S.open(reader, href);
    });
  };
  S.open = function (reader, href) {
    reader.hidden = false; reader.textContent = "";
    var bar = document.createElement("div"); bar.className = "reader-bar";
    var b = document.createElement("button"); b.type = "button"; b.className = "reader-close"; b.textContent = "Elemzés bezárása";
    b.addEventListener("click", function () { reader.hidden = true; reader.textContent = ""; reader.__open = null; });
    bar.appendChild(b); reader.appendChild(bar);
    var box = document.createElement("div"); box.className = "mod an-inline"; reader.appendChild(box);
    reader.__open = href;
    S.mount(box, href).then(function () {
      try { if (root.GFPub && root.GFPub.run) root.GFPub.run(box); } catch (e) { if (root.console) console.error("[gfspa] ábrák: ", e); }
      if (reader.scrollIntoView) reader.scrollIntoView({ behavior: "smooth", block: "start" }); });
  };


  // ---------------------------------------------------------------- adatminőség a fejezetek élén
  // Minden fejezet fejléce alatt kis sor mondja meg, milyen minőségű adat van a fejezetben (a meglévő MÉRT / SZÁMÍTOTT / BECSÜLT / ELŐREJELZETT
  // címkékkel, lásd a Módszertan „Adatminőségi címkék” részét) és honnan jön. Egy sor = [címke-fajta, rövid szöveg].
  S.SEC_DATA = {
    eromuvek: [["measured", "ENTSO-E blokkszintű termelés, a 100 MW feletti egységekről"], ["estimated", "a többi erőmű mozgása a típus átlagos kihasználtságából jön, nem saját mérés"]],
    piac: [["measured", "ENTSO-E: day-ahead zónaár és fizikai határáramlás"], ["calculated", "nettó import, rangsorok és havi trendek az ENTSO-E adatokból"]],
    halozat: [["measured", "termelés és fogyasztás (ENTSO-E), frekvencia (Energy-Charts, Fraunhofer ISE)"], ["estimated", "a forgó tömeg becslés, a feltevések közölve"], ["calculated", "az egyensúly és a stresszmutatók a mért adatokból"]],
    idojaras: [["forecast", "Open-Meteo modell: a jövőbeli órák előrejelzés, a múltbeliek modellértékek, nem műszeres mérés"], ["measured", "aszály és talajnedvesség: OVF mérőállomások"]],
    gaz: [["measured", "tárolók töltöttsége (GIE AGSI+, ALSI) és határponti áramlás (ENTSOG), napi adat; a hazai vezetékrendszer rajza OpenStreetMap-adat, nem hatósági térkép"]],
    elemzesek: [["calculated", "valódi adatokból számolt válaszok; az előzetes vagy végleges állapot az alapadatból öröklődik"]],
    adattar: [["measured", "ENTSO-E és Energy-Charts idősorok UTC rácson"], ["calculated", "az összesítés csak akkor érvényes, ha az elemi értékek legalább 70 %-a megvan"]]
  };
  // A sor HTML-je. chip(kind): a címke HTML-je (a böngészőben GF.q(kind, "", true)).
  S.secDataHTML = function (id, chip) {
    var rows = S.SEC_DATA[id]; if (!rows) return "";
    var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    return rows.map(function (r) { return '<span class="sd-item">' + chip(r[0]) + '<span class="gqsrc">' + esc(r[1]) + "</span></span>"; }).join("") +
      '<a class="sd-more" href="#modszertan">Mit jelentenek a címkék?</a>';
  };
  S.tagSections = function (doc) {
    if (!root.GF || !root.GF.q) return;
    Object.keys(S.SEC_DATA).forEach(function (id) {
      var sec = doc.getElementById(id), head = sec && sec.querySelector(".sec-head");
      if (!head || head.querySelector(".sec-data")) return;
      var p = doc.createElement("p"); p.className = "sec-data"; p.setAttribute("aria-label", "Az adatok minősége ebben a fejezetben");
      p.innerHTML = S.secDataHTML(id, function (k) { return root.GF.q(k, "", true); });
      head.appendChild(p);
    });
  };

  if (typeof document !== "undefined") {
    document.addEventListener("gf-language", function () {
      requestAnimationFrame(function () {
        document.querySelectorAll(".mod[data-nav]").forEach(function (box) {
          if (box.__mounted && box.offsetHeight) S.nav(box);
        });
      });
    });
  }

  if (typeof module !== "undefined" && module.exports) module.exports = S;
  root.GFSpa = S;
})(typeof window !== "undefined" ? window : globalThis);
