/* GridFlow bilingual foundation; untranslated content remains Hungarian. */
(function(){
"use strict";
const en=Object.freeze({
"Termelés és beépített teljesítmény technológiánként":"Generation and installed capacity by technology",
"Napon belüli teljesítmény és ár":"Intraday power and price",
"Energetikai összefüggések":"Energy system relationships",
"Erőművek · átviteli hálózat · fizikai határáramlások":"Power plants · transmission grid · physical cross-border flows",
"Nap:":"Day:",
"Figyelő":"System monitor",
"Órás lefedettség":"Hourly coverage",
"Térképrétegek":"Map layers",
"Határáramlások":"Cross-border flows",
"Átviteli hálózat":"Transmission grid",
"A nyilvános adatok legutóbbi közölt órája: mennyit fogyasztunk, ki termel, és merre áramlik a villamos energia a határokon.":"Latest reported hour of public data: electricity demand, generation and physical cross-border flows.",
"Nagyítás: +/− gomb, dupla kattintás, Ctrl + görgő; EU gomb: Európa":"Zoom: +/− buttons, double click, Ctrl + scroll; EU button: Europe",
"A rendkívüli jelenségek ellenőrzése…":"Checking unusual system conditions…",
"Beépített":"Installed capacity",
"Kihasználtság":"Capacity utilisation",
"Termelési részarány":"Generation share",
"nincs adat":"No data",
"Az érték kívül esik a 0–100%-os tartományon; ellenőrizendő adatlefedettség.":"Value outside the 0–100% range; data coverage requires verification.",
"Mintavételi egység":"Sample unit",
"A magyar villamosenergia-rendszer állapota":"Hungarian electricity system status",
"Részletes rendszerállapot":"Detailed system status",
"A jelzés részletei és a küszöbök":"Indicator details and thresholds",
"Egész ország":"Entire country",
"Budapest és környéke":"Budapest and surroundings",
"Európa":"Europe",
"Atomerőmű":"Nuclear power plant",
"Gáztüzelésű":"Gas-fired",
"Széntüzelésű":"Coal-fired",
"Naperőmű":"Solar power plant",
"Szélerőmű":"Wind power plant",
"Biomassza":"Biomass",
"Vízerőmű":"Hydropower plant",
"Tároló":"Storage",
"Geotermikus":"Geothermal",
"most":"now",
"névleges":"nameplate",
"Gáz- és olajtüzelésű erőmű":"Gas- and oil-fired power plant",
"Biomassza, biogáz és hulladék":"Biomass, biogas and waste",
"Akkumulátoros tároló":"Battery storage",
"Mozgás: ki (rendszer)":"Motion: off (system)",
  "Rendszerkép": "System overview",
  "Erőművek": "Power plants",
  "Energiapiac": "Energy market",
  "Hálózat": "Power grid",
  "Elemzések": "Analytics",
  "Adattár": "Data explorer",
  "Időjárás": "Weather",
  "Földgáz": "Natural gas",
  "Módszertan": "Methodology",
  "Menü": "Menu",
  "Fejezetek": "Sections",
  "Kapcsolódó témák": "Related topics",
  "Ugrás a tartalomra": "Skip to content",
  "Téma: sötét": "Theme: dark",
  "Téma: világos": "Theme: light",
  "Magyarország energetikai térképe": "Hungarian energy map",
  "Erőművek · átviteli hálózat · fizikai határáramlások": "Power plants · transmission grid · physical cross-border flows",
  "Határáramlások": "Cross-border flows",
  "Átviteli hálózat": "Transmission grid",
  "Térképrétegek": "Map layers",
  "A rendszer összetevői": "System components",
  "Termelés és beépített teljesítmény technológiánként": "Generation and installed capacity by technology",
  "Napon belüli teljesítmény és ár": "Intraday power and price",
  "Nap:": "Day:",
  "Energetikai összefüggések": "Energy correlations",
  "Figyelő": "System monitor",
  "Nettó import": "Net imports",
  "Nettó export": "Net exports",
  "Frekvencia": "Frequency",
  "Fogyasztás": "Consumption",
  "Termelés": "Generation",
  "Rendszerterhelés": "System load",
  "Hazai termelés": "Domestic generation",
  "Nagyítás": "Zoom in",
  "Kicsinyítés": "Zoom out",
  "Magyarország nézet": "Hungary view",
  "Európa nézet": "Europe view",
  "Kiesések és korlátozások": "Outages and restrictions",
  "Korlátozó hálózati elemek": "Critical network elements",
  "Piac és határok": "Market and borders",
  "Day-ahead ár Európában és a magyar határokon": "Day-ahead prices in Europe and across Hungarian borders",
  "Kiesések a gázrendszerben": "Gas system outages",
  "Konkrét kérdések, valódi adatokból számolt válaszokkal.": "Specific questions answered using real data.",
  "Időszak, felbontás, összehasonlítás és letöltés.": "Time range, resolution, comparison and download.",
  "Források, számítások és az adatok korlátai.": "Sources, calculations and data limitations."
});
const originals=new WeakMap(), attrs=new WeakMap();
let lang="hu";try{const q=new URL(location.href).searchParams.get("lang");const saved=localStorage.getItem("gf-lang");lang=q==="en"||q==="hu"?q:saved==="en"?"en":"hu";}catch(e){}
const t=(key)=>lang==='en'?(en[key]||key.replace(/^Adatok táblázatban \((\d+) sorozat, (\d+) pont\)$/,'Data table ($1 series, $2 points)')):key;
const locale=()=>lang==="en"?"en-GB":"hu-HU";
function translate(root){
 if(!root)return;
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
 while(n=walker.nextNode()){if(!n.parentElement||n.parentElement.closest("script,style,textarea,code,pre,[data-i18n-ignore]"))continue;
 const current=n.nodeValue;let o=originals.get(n);if(!o||current!==o.last)o={raw:current,last:current};const k=o.raw.trim();if(!Object.hasOwn(en,k)&&!/^Adatok táblázatban \(\d+ sorozat, \d+ pont\)$/.test(k))continue;const next=o.raw.replace(k,t(k));o.last=next;originals.set(n,o);if(current!==next)n.nodeValue=next;}
 const els=root.nodeType===1?[root,...root.querySelectorAll("[aria-label],[title],[placeholder]")]:[];
 for(const el of els){let a=attrs.get(el)||{};for(const k of ["aria-label","title","placeholder"]){const cur=el.getAttribute(k);if(cur===null)continue;let o=a[k];if(!o||cur!==o.last)o={raw:cur,last:cur};if(!Object.hasOwn(en,o.raw))continue;const next=t(o.raw);o.last=next;a[k]=o;if(cur!==next)el.setAttribute(k,next);}attrs.set(el,a);}
}
function apply(){document.documentElement.lang=lang;document.title=lang==="en"?"GridFlow Analytics – Hungarian electricity system":"GridFlow Analytics – a magyar villamosenergia-rendszer most";translate(document.body);const b=document.getElementById("gfLangBtn");if(b){b.textContent=lang==="hu"?"EN":"HU";b.setAttribute("aria-label",lang==="hu"?"Switch to English (partial translation)":"Váltás magyar nyelvre");}const note=document.getElementById("gfLangNote");if(note)note.hidden=lang!=="en";}
function set(value){if(value!=="hu"&&value!=="en")return;lang=value;try{localStorage.setItem("gf-lang",lang);const u=new URL(location.href);u.searchParams.set("lang",lang);history.replaceState(history.state,"",u);}catch(e){}apply();document.dispatchEvent(new CustomEvent("gf-language",{detail:{lang}}));}
window.GFI18n={t,locale,get language(){return lang;},set,number:(v,o)=>new Intl.NumberFormat(locale(),o).format(v),date:(v,o)=>new Intl.DateTimeFormat(locale(),o).format(v)};
function init(){const b=document.getElementById("gfLangBtn");if(!b)return;b.addEventListener("click",()=>set(lang==="hu"?"en":"hu"));apply();let pending=false;const obs=new MutationObserver(()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;obs.disconnect();apply();obs.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["aria-label","title","placeholder"]});});});obs.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["aria-label","title","placeholder"]});}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();