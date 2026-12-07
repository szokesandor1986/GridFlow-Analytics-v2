/* GridFlow – „Mozgás” kapcsoló (GFMotion): az animációk kézi ki- és bekapcsolása a böngésző/rendszer beállításától függetlenül.
   Működés: a beállítás (localStorage: gf-motion = "off") esetén
   1) a window.matchMedia a „prefers-reduced-motion: reduce” kérdésre igent mond (így minden JS-modul – térkép, szélpark, jelenetek – álló képet kap),
   2) a CSS-ben a @media (prefers-reduced-motion: reduce) szabályok érvényesek (a már meglévő, kézzel írt statikus állapotok), a „no-preference” szabályok pedig nem,
   3) az <html> kap egy data-motion="off" jelölést.
   A váltás az oldal újratöltésével lép érvénybe, hogy minden modul tiszta állapotból induljon. A kapcsoló a rendszerszintű kérést nem írja felül:
   ha a rendszer csökkentett mozgást kér, a gomb ezt jelzi és nem kapcsolható be. A tiszta részek Node-ban tesztelhetők (tests/test_gfmotion.js). */
(function (root) {
  "use strict";
  var M = root.GFMotion = root.GFMotion || {};
  var KEY = "gf-motion";
  var RE_REDUCE = /prefers-reduced-motion\s*:\s*reduce/i, RE_NOPREF = /prefers-reduced-motion\s*:\s*no-preference/i;

  function readStore() { try { return root.localStorage.getItem(KEY); } catch (e) { return null; } }
  function writeStore(v) { try { if (v) root.localStorage.setItem(KEY, v); else root.localStorage.removeItem(KEY); return true; } catch (e) { return false; } }
  M.isOff = function () { return readStore() === "off"; };

  // Hamis MediaQueryList: ugyanazt tudja, amire a modulok használják (matches, addEventListener/addListener).
  M.fakeMQL = function (query, matches) {
    return { matches: !!matches, media: query, onchange: null, addEventListener: function () {}, removeEventListener: function () {}, addListener: function () {}, removeListener: function () {}, dispatchEvent: function () { return false; } };
  };
  // Az eredeti matchMedia-t becsomagolja: kézi „mozgás ki” esetén a csökkentett mozgásra vonatkozó kérdések a kért választ adják.
  M.wrapMatchMedia = function (orig, isOff) {
    return function (q) {
      var s = String(q);
      if (isOff()) {
        if (RE_REDUCE.test(s)) return M.fakeMQL(s, true);
        if (RE_NOPREF.test(s)) return M.fakeMQL(s, false);
      }
      return orig(q);
    };
  };

  // A stíluslapok médiafeltételeinek átírása kézi „mozgás ki” esetén: a (prefers-reduced-motion: reduce) tagmondat mindig igaz,
  // a (prefers-reduced-motion: no-preference) soha nem igaz; a feltétel többi része (pl. szélesség) érintetlen marad.
  // Csak kikapcsolt állapotban fut; visszakapcsoláskor az oldal újratölt, így nincs mit visszaállítani.
  var CL_REDUCE = /\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/gi, CL_NOPREF = /\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)/gi;
  M.rewriteMedia = function (text) { return String(text).replace(CL_REDUCE, "(min-width:0px)").replace(CL_NOPREF, "(min-width:1px) and (max-width:0px)"); };
  M.rewriteSheets = function (doc, off) {
    var n = 0;
    if (!off) return n;
    function walk(rules) {
      for (var i = 0; i < rules.length; i++) {
        var r = rules[i];
        if (r.media && r.cssRules && r.media.mediaText != null) {
          var cur = r.media.mediaText, nx = M.rewriteMedia(cur);
          if (nx !== cur) { r.media.mediaText = nx; n++; }
          walk(r.cssRules);
        }
      }
    }
    var sheets = doc && doc.styleSheets ? doc.styleSheets : [];
    for (var s = 0; s < sheets.length; s++) { try { walk(sheets[s].cssRules); } catch (e) { /* idegen eredetű lap: nem érhető el */ } }
    return n;
  };

  M.osReduces = function (mm) { try { return !!(mm && mm("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } };
  // A gomb felirata és állapota. os: a rendszer kéri-e a csökkentett mozgást; off: kézi kikapcsolás.
  M.buttonState = function (os, off) {
    if (os) return { text: "Mozgás: ki (rendszer)", pressed: true, disabled: true, title: "A rendszerbeállításod csökkentett mozgást kér, ezért az animációk ki vannak kapcsolva." };
    return off ? { text: "Mozgás: ki", pressed: true, disabled: false, title: "Az animációk ki vannak kapcsolva. Kattintásra újra bekapcsolódnak." }
               : { text: "Mozgás: be", pressed: false, disabled: false, title: "Kattintásra minden animáció leáll (az oldal újratölt)." };
  };

  if (typeof document === "undefined" || !root.document || !root.document.documentElement) return;
  var doc = root.document, html = doc.documentElement, nativeMM = root.matchMedia ? root.matchMedia.bind(root) : null;
  if (nativeMM) root.matchMedia = M.wrapMatchMedia(nativeMM, M.isOff);
  if (M.isOff()) html.setAttribute("data-motion", "off");
  function css() { M.rewriteSheets(doc, M.isOff()); }
  css();

  function mount() {
    css();
    var host = doc.querySelector(".gftools");
    if (!host || doc.getElementById("motionBtn")) return;
    var os = M.osReduces(nativeMM), b = doc.createElement("button");
    b.type = "button"; b.className = "themebtn motionbtn"; b.id = "motionBtn";
    var st = M.buttonState(os, M.isOff());
    b.textContent = st.text; b.title = st.title; b.setAttribute("aria-pressed", st.pressed ? "true" : "false"); b.disabled = st.disabled;
    b.addEventListener("click", function () { writeStore(M.isOff() ? null : "off"); root.location.reload(); });
    host.insertBefore(b, host.firstChild);
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", mount); else mount();
  if (typeof module !== "undefined" && module.exports) module.exports = M;
})(typeof window !== "undefined" ? window : globalThis);
