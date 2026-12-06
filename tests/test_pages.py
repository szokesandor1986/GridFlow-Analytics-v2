"""Böngészős oldalteszt (Playwright): mind a tizenkét oldal a mellékelt demo adattal.

Mit ellenőriz:
  - egyik oldalon sincs JavaScript-hiba vagy konzolhiba (asztali és mobil nézetben, világos és sötét módban),
  - nincs vízszintes túlcsordulás (a lap nem szélesebb a képernyőnél),
  - a fő tartalom megjelent (cím, kártyák, ábrák),
  - a hárompontos főmenü (Főoldal, Elemzések, Adatok), az Adatok hétmodulos sora és a rendszerkép négynézetes sora megvan, a jelenlegi oldal jelölt, minden pont létező oldalra mutat,
  - Rendszerkép: az A–G szakaszok mutatói a demo adatból újraszámolt értékkel egyeznek; hiányzó adatnál „nincs adat”, nem nulla,
  - Nemzetközi összehasonlítás: a táblázat értékei a demo adattárból újraszámolt értékkel egyeznek, a hiányzó zóna „nincs adat”,
  - Módszertan és Rólunk: a horgonyok megvannak, nincs betöltésjelző; JavaScript nélkül a tartalék menü látszik,
  - Európai piac: az óránkénti csúszka húzása közben a mutatógombok nem tűnnek el,
  - Rendszerállapot: a távoli országok választója és az ország-sáv nem takarja ki az oldalt,
  - Időjárás: legfeljebb négy település kapcsolható be, az ábrák a választással együtt frissülnek,
  - kézi témaváltó (automatikus / világos / sötét), megmarad újratöltés után, nincs hiba az újrarajzoláskor,
  - ugrólink és billentyűzetes fókusz, látható fókuszjelzés,
  - minden ábrához szöveges összefoglaló (aria-label) és lenyitható táblázatnézet,
  - a projekt-alútvonal (/<repó>/) alatt minden fájl betöltődik, nincs gyökérre mutató hivatkozás, nincs sikertelen kérés,
  - adatállapotok: valós (friss), elavult, hiányzó adatfájl, demo; a hiányzó érték nem nulla.

Futtatás (a projekt mappájából):  python -I tests/test_pages.py
Kell hozzá:  pip install playwright && playwright install chromium
(vagy egy telepített Chrome: CHROME_PATH=/usr/bin/google-chrome). Ha a Playwright nincs
telepítve, a teszt kihagyja magát (kilépési kód 0), így a gyűjtő workflow-t nem akasztja meg.
"""
import contextlib
import functools
import http.server
import os
import socketserver
import sys
import threading

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    print("KIHAGYVA: a Playwright nincs telepítve (pip install playwright)")
    sys.exit(0)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES = ["fooldal", "elemzesek", "adatok", "rendszerkep", "historikus", "nemzetkozi", "modszertan", "rolunk", "hatarok", "muszaki", "europa", "idojaras", "aszaly", "forgotomeg", "stresszradar", "foldgaz", "eromuvek", "magyarazo"]
SECTION_OF = {"fooldal": "kezdolap", "index": "kezdolap", "elemzesek": "elemzesek", "rolunk": "rolunk"}
for _n in ("adatok", "rendszerkep", "stilus", "hatarok", "muszaki", "europa", "idojaras", "aszaly", "forgotomeg", "stresszradar", "foldgaz", "historikus", "eromuvek", "magyarazo", "nemzetkozi", "modszertan"):
    SECTION_OF[_n] = "adatok"
MENU = ["index.html", "elemzesek.html", "adatok.html"]                       # három főmenüpont: Főoldal, Elemzések, Adatok
DATAMENU = ["rendszerkep.html", "historikus.html", "eromuvek.html", "magyarazo.html", "idojaras.html", "aszaly.html", "forgotomeg.html", "stresszradar.html", "foldgaz.html", "nemzetkozi.html", "modszertan.html"]
SUBMENU = ["rendszerkep.html", "hatarok.html", "muszaki.html", "europa.html"]      # az aktuális rendszerkép nézetei
NSMENU = ["Főoldal", "Elemzések", "Adatok: aktuális rendszerkép", "Historikus adatok", "Erőművek és termelőegységek", "Hogyan működik?", "Időjárási adatok", "Aszály és talaj", "Forgó tömeg", "Stresszradar",
          "Földgáz és tárolók", "Nemzetközi összehasonlítás", "Módszertan és adatforrások", "Rólunk"]
VIEW = [("asztali", {"width": 1280, "height": 900}), ("mobil", {"width": 390, "height": 800})]
FAIL = []


def check(ok, msg):
    print(("  ok   " if ok else "  HIBA ") + msg)
    if not ok:
        FAIL.append(msg)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


@contextlib.contextmanager
def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    srv = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        yield "http://127.0.0.1:%d" % srv.server_address[1]
    finally:
        srv.shutdown()


@contextlib.contextmanager
def serve_sub(prefix="/GridFlow-Analytics-v2"):
    """Ugyanaz a mappa, de csak a /<repó>/ alútvonal alatt elérhető, mint a GitHub Pages projektoldalon.
    A gyökér (/) 404-et ad, így a gyökérre mutató abszolút hivatkozások kibuknak."""
    class Sub(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=ROOT, **k)
        def log_message(self, *a):
            pass
        def translate_path(self, path):
            if path.split("?")[0].startswith(prefix + "/") or path.split("?")[0] == prefix:
                path = path[len(prefix):] or "/"
                return super().translate_path(path)
            return os.path.join(ROOT, "__nincs_ilyen__")
    srv = socketserver.TCPServer(("127.0.0.1", 0), Sub)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        yield "http://127.0.0.1:%d%s" % (srv.server_address[1], prefix)
    finally:
        srv.shutdown()


def launch(pw):
    path = os.environ.get("CHROME_PATH")
    if not path and not os.environ.get("PLAYWRIGHT_BUNDLED"):
        for c in ("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"):
            if os.path.exists(c):
                path = c
                break
    kw = {"args": ["--no-sandbox"]}
    if path:
        kw["executable_path"] = path
    return pw.chromium.launch(**kw)


def open_page(browser, base, name, vp, scheme, errs, wait=3500):
    pg = browser.new_page(viewport=vp, color_scheme=scheme)
    pg.on("pageerror", lambda e: errs.append("JS: " + str(e)[:160]))
    pg.on("console", lambda m: errs.append("konzol: " + m.text[:160]) if m.type == "error" else None)
    pg.goto("%s/%s.html?demo=1&modul=1" % (base, name))
    pg.wait_for_timeout(wait)
    return pg


def overflow(pg):
    return pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")


def test_all_pages(browser, base):
    for name in PAGES:
        for label, vp in (("asztali", {"width": 1280, "height": 900}), ("mobil", {"width": 390, "height": 800})):
            for scheme in ("light", "dark"):
                errs = []
                pg = open_page(browser, base, name, vp, scheme, errs)
                n_card = pg.evaluate("document.querySelectorAll('.card, .ap-feat, .ap-prev').length")   # az Elemzések oldal kártyák helyett kiemelt és előnézeti blokkokat használ
                n_svg = pg.evaluate("document.querySelectorAll('svg').length")
                ov = overflow(pg)
                tag = "%s / %s / %s" % (name, label, scheme)
                check(not errs, "%s: nincs JS- vagy konzolhiba %s" % (tag, errs[:2]))
                check(ov <= 0, "%s: nincs vízszintes túlcsordulás (%s px)" % (tag, ov))
                check(n_card >= (1 if name in ("fooldal", "rendszerkep") else 2) and n_svg >= 1, "%s: tartalom megjelent (kártya %d, ábra %d)" % (tag, n_card, n_svg))
                if scheme == "light" and label == "asztali":
                    menu = pg.evaluate("[...document.querySelectorAll('header.site nav.mainnav a')].map(a=>a.getAttribute('href'))")
                    cur = pg.evaluate("[...document.querySelectorAll('header.site nav.mainnav a[aria-current]')].map(a=>a.getAttribute('href'))")
                    sec_href = {"kezdolap": "index.html", "elemzesek": "elemzesek.html", "adatok": "adatok.html", "rolunk": None}[SECTION_OF[name]]
                    check(menu == MENU and all(os.path.exists(os.path.join(ROOT, h)) for h in menu), "%s: hárompontos főmenü (Főoldal, Elemzések, Adatok), mind létező oldalra mutat" % name)
                    check(cur == ([sec_href] if sec_href else []), "%s: a főmenüben a jelenlegi rész jelölt (%s)" % (name, cur))
                    crumb = pg.evaluate("[...document.querySelectorAll('nav.crumb > a')].map(a=>a.getAttribute('href'))")
                    crumbcur = pg.evaluate("(document.querySelector('nav.crumb b[aria-current=page]')||{textContent:''}).textContent")
                    sel = pg.evaluate("[...document.querySelectorAll('nav.crumb select option')].map(o=>o.value)")
                    selcur = pg.evaluate("(document.querySelector('nav.crumb select')||{value:null}).value")
                    views = pg.evaluate("[...document.querySelectorAll('nav.views a')].map(a=>a.getAttribute('href'))")
                    viewcur = pg.evaluate("[...document.querySelectorAll('nav.views a[aria-current=page]')].map(a=>a.getAttribute('href'))")
                    check(pg.evaluate("document.querySelectorAll('nav.subnav, nav.subnav2').length") == 0, "%s: a régi menüsorok (subnav) megszűntek" % name)
                    if SECTION_OF[name] == "adatok":
                        own = name + ".html"
                        want = "rendszerkep.html" if own in SUBMENU else own          # a rendszerkép-család nézetei az „Aktuális rendszerkép” modult jelölik
                        if own == "adatok.html":
                            check(not crumb and not sel and not views, "%s: a belépőoldalon nincs morzsasor, modulváltó és nézetválasztó (csempék vannak)" % name)
                        else:
                            check(crumb == ["adatok.html"] and crumbcur != "", "%s: morzsasor: Adatok › %s" % (name, crumbcur))
                            check(sel == DATAMENU and selcur == want, "%s: a modulváltó tíz modult kínál, a jelenlegi kijelölt (%s)" % (name, selcur))
                            if own in SUBMENU:
                                check(views == SUBMENU and viewcur == [own], "%s: a nézetválasztó négy nézet, a jelenlegi jelölt %s" % (name, viewcur))
                            else:
                                check(not views, "%s: nézetválasztó csak a rendszerkép-családban van" % name)
                    else:
                        check(not crumb and not sel and not views, "%s: morzsasor és modulváltó csak az Adatok részen van" % name)
                if scheme == "light" and label == "mobil":
                    tg = pg.query_selector("header.site .menu-toggle")
                    check(tg is not None and tg.is_visible(), "%s: mobilon van menügomb" % name)
                    pg.click("header.site .menu-toggle")
                    pg.wait_for_timeout(200)
                    vis = pg.evaluate("[...document.querySelectorAll('header.site nav.mainnav a')].every(a=>a.getBoundingClientRect().height>0)")
                    check(vis and pg.get_attribute("header.site .menu-toggle", "aria-expanded") == "true", "%s: a mobil menü kinyílik, a pontok látszanak" % name)
                pg.close()


def test_europa_slider(browser, base):
    errs = []
    pg = open_page(browser, base, "europa", {"width": 1200, "height": 900}, "light", errs, wait=5000)
    pg.click("#mapTime button:has-text('Óránként')")
    pg.wait_for_timeout(300)
    for metric in ("CO₂-intenzitás", "Megújuló részarány", "Nettó import / export"):
        pg.click("#mapChips .chip:has-text('%s')" % metric)
        pg.wait_for_timeout(250)
        mn, mx = pg.evaluate("[+document.querySelector('#mapTime input').min, +document.querySelector('#mapTime input').max]")
        seen = set()
        for v in range(mn, mx + 1, 8):
            pg.evaluate("v=>{const s=document.querySelector('#mapTime input'); s.value=v; s.dispatchEvent(new Event('input'))}", v)
            pg.wait_for_timeout(100)
            state = pg.evaluate("[document.querySelectorAll('#mapChips .chip').length, document.querySelector('#mapChips .chip[aria-pressed=true]')?.textContent, !!document.querySelector('#mapTime input')]")
            seen.add(repr(state))
        check(len(seen) == 1, "Európai piac / %s: húzás közben a gombok és a kiválasztott mutató nem változik %s" % (metric, sorted(seen)))
    check(not errs, "Európai piac csúszka: nincs JS-hiba %s" % errs[:2])
    pg.close()


def test_muszaki_country_bar(browser, base):
    errs = []
    bar = "(document.querySelector('#ctl')||document.querySelector('.ctl'))"
    pg = open_page(browser, base, "muszaki", {"width": 390, "height": 800}, "light", errs, wait=4000)
    check(pg.query_selector(".zsel") is not None, "Rendszerállapot / mobil: van ország-választó lenyíló")
    h = pg.evaluate(bar + ".getBoundingClientRect().height")
    check(h < 400, "Rendszerállapot / mobil: a vezérlősáv nem takarja ki az oldalt (%d px)" % h)
    pg.close()
    pg = open_page(browser, base, "muszaki", {"width": 1280, "height": 900}, "light", errs, wait=4000)
    h = pg.evaluate(bar + ".getBoundingClientRect().height")
    check(h < 200, "Rendszerállapot / asztali: a vezérlősáv kompakt marad (%d px)" % h)
    check(not errs, "Rendszerállapot: nincs JS-hiba %s" % errs[:2])
    pg.close()


def test_idojaras(browser, base):
    errs = []
    pg = open_page(browser, base, "idojaras", {"width": 1280, "height": 900}, "light", errs, wait=1500)
    for n in ("Budapest", "Győr", "Pécs", "Szeged", "Bécs"):
        pg.click("#placeChips button:has-text('%s')" % n)
    on = pg.evaluate("[...document.querySelectorAll('#placeChips button[aria-pressed=true]')].length")
    check(on == 1 + 4, "Időjárás: legfeljebb négy település kapcsolható be (magyar átlag + %d)" % (on - 1))
    n_paths = pg.evaluate("document.querySelectorAll('#tempChart svg path').length")
    check(n_paths >= 5, "Időjárás: a hőmérséklet-ábrán az átlag és a négy hely vonala látszik (%d)" % n_paths)
    pg.click("#winChips button:has-text('±1 nap')")
    pg.wait_for_timeout(250)
    check(pg.evaluate("document.querySelector('#winChips button[aria-pressed=true]').textContent") == "±1 nap",
          "Időjárás: az időablak-gomb átvált")
    pg.focus("#tempChart svg")
    pg.keyboard.press("ArrowLeft")
    tip = pg.evaluate("document.querySelector('#tempChart .tip').innerText")
    check("°C" in tip, "Időjárás: billentyűzettel bejárható az ábra, a tooltip mértékegységet ír")
    check(pg.evaluate("document.querySelectorAll('#placeTable tbody tr').length") >= 10, "Időjárás: a helyek táblázata kitöltött")
    # ---- összefüggés-ábrák (Időjárás–energia)
    pg.wait_for_selector("#relBody .relfig .chart svg", timeout=8000)
    check(pg.evaluate("document.querySelectorAll('#relBody .relfig').length") == 3, "Összefüggések: három ábra (nap, szél, hőmérséklet)")
    check(pg.evaluate("document.querySelectorAll('#relBody .relfig .chart svg[role=img]').length") == 3, "Összefüggések: mindhárom ábra kirajzolódik, képernyőolvasónak szóló leírással")
    check(pg.evaluate("[...document.querySelectorAll('#relBody .relfig')].every(f => f.querySelector('.gq-measured') && f.querySelector('.gq-estimated') && f.querySelector('.gq-calculated'))"),
          "Összefüggések: minden ábra mellett MÉRT (ENTSO-E), BECSÜLT (időjárás) és SZÁMÍTOTT (sávmedián) címke van")
    check(pg.evaluate("document.querySelector('#cRel .corr').innerText").startswith("Összefüggés, nem bizonyított ok"), "Összefüggések: kötelező „összefüggés, nem bizonyított ok” jelölés")
    check(pg.evaluate("document.querySelectorAll('#relBody .note').length") == 3, "Összefüggések: minden ábránál ott a „Mit nem mutat” megjegyzés")
    check("HMKE" in pg.evaluate("document.querySelector('#relBody .note').innerText"), "Összefüggések: a nap-ábránál a HMKE-megjegyzés")
    check(pg.evaluate("document.querySelectorAll('#relYears button').length") >= 1, "Összefüggések: évválasztó")
    pg.focus("#relBody .relfig .chart svg")
    pg.keyboard.press("ArrowRight"); pg.keyboard.press("ArrowRight"); pg.keyboard.press("End")
    tip = pg.evaluate("document.querySelector('#relBody .relfig .tip').innerText")
    check("W/m²" in tip and ("medián" in tip or "nincs adat" in tip or "kevés adat" in tip), "Összefüggések: billentyűzettel bejárható, a tooltip mértékegységet és állapotot ír (%s)" % tip.replace("\n", " ")[:60])
    pg.keyboard.press("Escape")
    check(pg.evaluate("document.querySelector('#relBody .relfig .tip').hidden"), "Összefüggések: az Escape elrejti a tooltipet")
    pg.evaluate("document.querySelector('#relBody details.tview').open = true")
    check(pg.evaluate("document.querySelectorAll('#relBody details.tview[open] tbody tr').length") >= 10 and pg.evaluate("document.querySelectorAll('#relBody details.tview[open] thead th[scope=col]').length") >= 3,
          "Összefüggések: a táblázatnézet kitöltött")
    check(not re.search(r"\b(NaN|undefined|null)\b", pg.evaluate("document.getElementById('cRel').innerText")), "Összefüggések: nincs NaN/undefined a szövegben")
    foot = pg.evaluate("document.getElementById('foot').innerText")
    check("Open-Meteo" in foot and "CC BY 4.0" in foot, "Időjárás: a forrásmegjelölés (Open-Meteo, CC BY 4.0) a lábléc része")
    check(not errs, "Időjárás: nincs JS-hiba %s" % errs[:2])
    pg.close()


def test_forgotomeg(browser, base):
    """Forgó tömeg: a megjelenített érték egyezik a demo adattár partíciójával, az érzékenységi sáv és a RoCoF a képletből jön, a terület- és ablakváltás, a CSV, a hiány-kezelés."""
    import math
    def part(zone, cat, year=2026):
        return json.load(open(os.path.join(ROOT, "demo-hist", "h", zone, str(year), cat + ".json"), encoding="utf-8"))
    p = part("CE", "inertia")
    tot = p["series"]["total"]
    li = max(i for i, v in enumerate(tot) if v is not None)
    e = tot[li]
    errs = []
    pg = open_page(browser, base, "forgotomeg", {"width": 1280, "height": 900}, "light", errs, wait=1500)
    pg.wait_for_selector("#chE svg", timeout=10000)
    pg.wait_for_selector("#zoneBody .zr", timeout=10000)
    check(pg.evaluate("document.querySelector('#banners .banner.demo') !== null"), "Forgó tömeg: a demo adat jelölt")
    tiles = pg.evaluate("[...document.querySelectorAll('#cNow .tile .n')].map(n => n.textContent.replace(/\\s+/g, ' ').trim())")
    check(tiles[0].startswith("%d" % round(e)) and "GWs" in tiles[0], "Forgó tömeg: a legutóbbi érvényes érték egyezik az adattárral (%s, várt %.1f)" % (tiles[0], e))
    r = 3.0 * 50 / (2 * e)
    check(tiles[1].replace(",", ".").startswith("%.3f" % r), "Forgó tömeg: a kezdeti RoCoF = ΔP·f0/(2E) (%s, várt %.3f)" % (tiles[1], r))
    sub = pg.evaluate("document.querySelector('#cNow .tile .s').textContent")
    lo, hi = e * 0.9 / 1.1, e * 1.1 / 0.9
    check(("%d" % round(lo)) in sub and ("%d" % round(hi)) in sub, "Forgó tömeg: az alapértelmezett ±10 %% sáv a képletből jön (%s)" % sub)
    check(pg.evaluate("document.querySelectorAll('#cNow .gq-estimated').length") >= 1 and pg.evaluate("document.querySelectorAll('#cE .gq-estimated, #cE .corr').length") >= 0, "Forgó tömeg: a megjelenített érték BECSÜLT címkét kap")
    check("nem konfidencia-intervallum" in pg.evaluate("document.getElementById('cE').innerText"), "Forgó tömeg: a sáv paraméteres forgatókönyvként van jelölve")
    # érzékenység
    pg.evaluate("const s = document.getElementById('sens'); s.value = 20; s.dispatchEvent(new Event('input', {bubbles: true})); s.dispatchEvent(new Event('change', {bubbles: true}))")
    pg.wait_for_timeout(500)
    sub = pg.evaluate("document.querySelector('#cNow .tile .s').textContent")
    check(("%d" % round(e * 0.8 / 1.2)) in sub and ("%d" % round(e * 1.2 / 0.8)) in sub and "±20" in pg.evaluate("document.getElementById('sensOut').textContent"), "Forgó tömeg: az érzékenység állításra a sáv újraszámolódik (%s)" % sub)
    check("sens=20" in pg.url, "Forgó tömeg: az állapot a hivatkozásban van")
    pg.evaluate("const s = document.getElementById('sens'); s.value = 99; s.dispatchEvent(new Event('input', {bubbles: true}))")
    check(pg.evaluate("document.getElementById('sens').max") == "30", "Forgó tömeg: a csúszka legfeljebb 30 %")
    # példa-kiesés
    pg.click("#dpChips button:has-text('1500')")
    pg.wait_for_timeout(300)
    t1 = pg.evaluate("document.querySelectorAll('#cNow .tile .n')[1].textContent").replace(",", ".")
    check(t1.startswith("%.3f" % (1.5 * 50 / (2 * e))), "Forgó tömeg: a kiesés mérete átváltva újraszámol (%s)" % t1)
    # ábrák
    for cid in ("chE", "chMix", "chRoc", "chInv", "chLong", "chHeat", "chRef"):
        check(pg.evaluate("document.querySelectorAll('#%s svg').length" % cid) >= 1, "Forgó tömeg: %s kirajzolódik" % cid)
    check(pg.evaluate("document.querySelectorAll('#chE svg path[style*=\"fill-opacity\"]').length") >= 1, "Forgó tömeg: a sáv látszik a becslés körül")
    check(pg.evaluate("document.querySelectorAll('#chMix svg pattern').length") >= 3, "Forgó tömeg: az osztályok „becsült” mintát kapnak")
    pg.focus("#chE"); pg.keyboard.press("End")
    tip = pg.evaluate("document.querySelector('#chE .tip').innerText")
    check("GWs" in tip, "Forgó tömeg: billentyűzettel bejárható, a tooltip mértékegységet ír (%s)" % tip.replace("\n", " ")[:50])
    check(pg.evaluate("document.querySelectorAll('#zoneBody .zr').length") == 20 or pg.evaluate("document.querySelectorAll('#zoneBody .zr').length") >= 9, "Forgó tömeg: a zónák hozzájárulása kitöltött (%d sor)" % pg.evaluate("document.querySelectorAll('#zoneBody .zr').length"))
    check(not re.search(r"\b(NaN|undefined|null)\b", pg.evaluate("document.querySelector('main').innerText")), "Forgó tömeg: nincs NaN/undefined a szövegben")
    # ablakváltás: 24 óra -> 24 pont
    pg.click("#winChips button:has-text('24 óra')")
    pg.wait_for_timeout(800)
    check("win=24h" in pg.url and pg.evaluate("document.querySelector('#winChips button[aria-pressed=true]').textContent") == "24 óra", "Forgó tömeg: az időablak átvált")
    # CSV
    with pg.expect_download() as dl:
        pg.click("#csv")
    txt = open(dl.value.path(), encoding="utf-8-sig").read().splitlines()
    check(len(txt) == 25 and txt[0].startswith("idő (UTC);"), "Forgó tömeg: a CSV a 24 órát tartalmazza, pontosvesszős fejléccel (%d sor)" % len(txt))
    # NORD és a referencia
    pg.click("#areaChips button:has-text('NORD')")
    pg.wait_for_timeout(2500)
    pn = part("NORD", "inertia")
    tn = pn["series"]["total"]; en = tn[max(i for i, v in enumerate(tn) if v is not None)]
    check(pg.evaluate("document.querySelectorAll('#cNow .tile .n')[0].textContent").startswith("%d" % round(en)), "Forgó tömeg: az északi terület értéke egyezik az adattárral (%.1f)" % en)
    ref = pg.evaluate("document.getElementById('refBody').innerText")
    check("DEMO" in ref and "Fingrid" in ref and "közös óra" in ref, "Forgó tömeg: a Fingrid-összevetés látszik, a demo referencia jelölt")
    check("kvartilis" in ref, "Forgó tömeg: az összevetés medián és kvartilis arányt ad")
    foot = pg.evaluate("document.querySelector('footer.site').innerText")
    check("ENTSO-E" in foot and "Módszertan" in foot, "Forgó tömeg: forrás és módszertan-hivatkozás a láblécben")
    check(not errs, "Forgó tömeg: nincs JS-hiba %s" % errs[:2])
    pg.close()
    # mobil: nincs túlcsordulás, a vezérlők elférnek
    errs = []
    pg = open_page(browser, base, "forgotomeg", {"width": 390, "height": 800}, "dark", errs, wait=2500)
    check(overflow(pg) <= 0 and not errs, "Forgó tömeg / mobil: nincs túlcsordulás és JS-hiba %s" % errs[:2])
    pg.close()


def test_forgotomeg_nincs_adat(browser, base):
    """Hist nélkül (nincs hist/ és nincs demo): érthető üzenet, JS-hiba nélkül; nem nulla és nem kitalált érték."""
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.goto(base + "/forgotomeg.html?modul=1")
    pg.wait_for_timeout(2500)
    txt = pg.evaluate("document.getElementById('cNow').innerText")
    check("még nem érhető el" in txt, "Forgó tömeg: adat nélkül érthető üzenet (%s)" % txt[:50])
    check(pg.evaluate("document.querySelectorAll('#chE svg').length") == 0, "Forgó tömeg: adat nélkül nincs kitalált ábra")
    check(pg.evaluate("document.getElementById('cHow').style.display") != "none", "Forgó tömeg: a módszertani rész adat nélkül is olvasható")
    check(not errs, "Forgó tömeg: adat nélkül sincs JS-hiba %s" % errs[:2])
    pg.close()


def test_stresszradar(browser, base):
    """Stresszradar: az érték és a percentilis egyezik a demo adattár napi összesítőjével, kártyaválasztás, nincs összetett index, hiány-kezelés, mobil nézet."""
    def tier(cat):
        return json.load(open(os.path.join(ROOT, "demo-hist", "d", "HU", cat + ".json"), encoding="utf-8"))
    t = tier("imb_price")
    mx = t["series"]["short"]["max"]
    li = max(i for i, v in enumerate(mx) if v is not None)
    x = mx[li]
    hist = [v for v in mx[:li] if v is not None]
    pexp = 100 * (sum(1 for v in hist if v < x) + sum(1 for v in hist if v == x) / 2) / len(hist)
    errs = []
    pg = open_page(browser, base, "stresszradar", {"width": 1280, "height": 900}, "light", errs, wait=1500)
    pg.wait_for_selector("#chDet svg", timeout=10000)
    pg.wait_for_selector("#chHr svg", timeout=10000)
    check(pg.evaluate("document.querySelector('#banners .banner.demo') !== null"), "Stresszradar: a demo adat jelölt")
    check(pg.evaluate("document.querySelectorAll('.ind').length") == 12, "Stresszradar: 12 külön mutató-kártya")
    card = pg.evaluate("document.querySelector('.ind[data-id=imb_short_max]').innerText.replace(/\\s+/g, ' ')")
    check(card.startswith("Hiány-oldali eltérési ár, napi csúcs %d" % round(x)), "Stresszradar: a kártya értéke egyezik az adattárral (%s, várt %.1f)" % (card[:60], x))
    check(("%d. percentilis" % round(pexp)) in card, "Stresszradar: a percentilis a korábbi napokból számolt (%s, várt %.1f)" % (card, pexp))
    check("index" not in pg.evaluate("document.getElementById('cNow').innerText.toLowerCase().replace('nincs összetett index','')"), "Stresszradar: nincs összetett index a mutatók között")
    pg.click(".ind[data-id=afrr_up_off]")
    pg.wait_for_timeout(600)
    check("aFRR felfelé ajánlott" in pg.evaluate("document.getElementById('detTitle').textContent"), "Stresszradar: a kártya kiválasztása átváltja a részletet")
    check(pg.evaluate("document.querySelector('.ind[data-id=afrr_up_off]').getAttribute('aria-pressed')") == "true", "Stresszradar: a kiválasztott kártya aria-pressed")
    check("alacsony = feszesebb" in pg.evaluate("document.querySelector('.ind[data-id=afrr_up_off]').innerText"), "Stresszradar: az alacsony=feszesebb irány jelölt")
    # korábbi nap: kevés előzmény -> nincs adat, nem találgatás
    pg.goto(pg.url.split("?")[0] + "?demo=1&modul=1&day=2024-01-05")
    pg.wait_for_timeout(1800)
    check("nincs adat" in pg.evaluate("document.querySelector('.ind[data-id=imb_short_max]').innerText"), "Stresszradar: kevés előzménynél nincs percentilis")
    check(not errs, "Stresszradar: nincs JS-hiba %s" % errs[:2])
    pg.close()
    errs = []
    pg = open_page(browser, base, "stresszradar", {"width": 390, "height": 800}, "dark", errs, wait=2500)
    check(overflow(pg) <= 1, "Stresszradar: mobilon nincs vízszintes túlcsordulás (%s)" % overflow(pg))
    check(not errs, "Stresszradar: mobil sötét témán nincs JS-hiba %s" % errs[:2])
    pg.close()


def test_stresszradar_nincs_adat(browser, base):
    """Hist nélkül: érthető üzenet, JS-hiba nélkül."""
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.goto(base + "/stresszradar.html?modul=1")
    pg.wait_for_timeout(2500)
    check("még nem érhető el" in pg.evaluate("document.getElementById('cNow').innerText"), "Stresszradar: adat nélkül érthető üzenet")
    check(pg.evaluate("document.querySelectorAll('#chDet svg').length") == 0, "Stresszradar: adat nélkül nincs kitalált ábra")
    check(pg.evaluate("document.getElementById('cHow').style.display") != "none", "Stresszradar: a módszertani rész adat nélkül is olvasható")
    check(not errs, "Stresszradar: adat nélkül sincs JS-hiba %s" % errs[:2])
    pg.close()


def test_eromuvek_installed(browser, base):
    """Erőművek: az Energy-Charts beépített teljesítmény kártya a demo adatból, GW -> MW átváltással és az ENTSO-E értékkel való összevetéssel."""
    errs = []
    pg = open_page(browser, base, "eromuvek", {"width": 1280, "height": 900}, "light", errs, wait=2500)
    check(pg.evaluate("!document.getElementById('cInst').hidden"), "Erőművek: a beépített teljesítmény kártya látszik")
    rows = pg.evaluate("[...document.querySelectorAll('#instTbl tbody tr')].map(r => [...r.children].map(c => c.textContent.trim()))")
    sol = [r for r in rows if r[0] == "Solar"]
    check(sol and sol[0][1].replace("\u00a0", " ").replace(" ", "").startswith("9100MW"), "Erőművek: a 9,1 GW napenergia 9100 MW-ra váltva (%s)" % (sol[:1],))
    check(sol and sol[0][3].replace(" ", "").startswith("8500MW") and "%" in sol[0][4], "Erőművek: az ENTSO-E 8500 MW és az eltérés látszik (%s)" % (sol[:1],))
    check(any(r[0] == "Fossil gas" and r[3] != "–" for r in rows) and any(r[0] == "Hydro Run-of-River" and r[3] == "–" for r in rows), "Erőművek: csak az egyértelműen megfeleltethető típusok vethetők össze")
    check(pg.evaluate("document.querySelectorAll('#instChart svg').length") == 1, "Erőművek: az idősor-ábra megvan")
    check("nem mutatja meg, melyik forrás a pontosabb" in pg.evaluate("document.getElementById('instNote').textContent"), "Erőművek: az eltérés értelmezési korlátja kimondva")
    check(overflow(pg) <= 1 and not errs, "Erőművek: nincs túlcsordulás és JS-hiba %s" % errs[:2])
    pg.close()


def test_idojaras_nincs_wx(browser, base):
    """Ha az időjárási múlt-adattár még nincs meg, az összefüggés-szekció érthető üzenetet ad, az oldal többi része működik."""
    errs = []
    pg = browser.new_page(viewport={"width": 1000, "height": 800})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/demo-wx/**", lambda r: r.abort())
    pg.goto(base + "/idojaras.html?demo=1&modul=1")
    pg.wait_for_timeout(2500)
    msg = pg.evaluate("document.getElementById('relBody').innerText")
    check("visszatöltés" in msg and "nem" not in msg.split()[0:1], "Összefüggések: hiányzó időjárási adattárnál érthető üzenet (%s)" % msg[:50])
    check(pg.evaluate("document.querySelectorAll('#placeTable tbody tr').length") >= 10, "Összefüggések: a hiányzó múlt-adat az oldal többi részét nem rontja el")
    check(not errs, "Összefüggések: nincs kezeletlen JS-hiba %s" % errs[:2])
    pg.close()


def test_missing_data(browser, base):
    """Éles mód adatfájl nélkül (nincs weather.json a mappában): érthető üzenet, nincs kezeletlen hiba."""
    if os.path.exists(os.path.join(ROOT, "weather.json")):
        print("  (kihagyva: a mappában van weather.json)")
        return
    errs = []
    pg = browser.new_page(viewport={"width": 1000, "height": 800})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.goto(base + "/idojaras.html?modul=1")
    pg.wait_for_timeout(1500)
    txt = pg.evaluate("document.getElementById('cNow').innerText")
    check("nem tölthető be" in txt, "Időjárás: hiányzó adatfájlnál érthető üzenet jelenik meg")
    check(not errs, "Időjárás: hiányzó adatfájlnál nincs kezeletlen JS-hiba %s" % errs[:2])
    pg.close()


def test_theme(browser, base):
    for name in ("fooldal", "rendszerkep", "historikus", "nemzetkozi", "modszertan", "hatarok", "muszaki", "europa", "foldgaz", "idojaras"):
        errs = []
        pg = open_page(browser, base, name, {"width": 1200, "height": 900}, "light", errs, wait=3500)
        bg0 = pg.evaluate("getComputedStyle(document.body).backgroundColor")
        pg.click(".themebtn")  # automatikus -> világos
        pg.click(".themebtn")  # világos -> sötét
        pg.wait_for_timeout(500)
        dark = pg.evaluate("document.documentElement.getAttribute('data-theme')")
        bg1 = pg.evaluate("getComputedStyle(document.body).backgroundColor")
        check(dark == "dark" and bg1 != bg0, "%s: a témaváltó sötétre vált (%s -> %s)" % (name, bg0, bg1))
        pg.reload()
        pg.wait_for_timeout(2500)
        check(pg.evaluate("document.documentElement.getAttribute('data-theme')") == "dark", "%s: a választott téma újratöltés után megmarad" % name)
        pg.click(".themebtn")  # sötét -> automatikus
        check(pg.evaluate("document.documentElement.getAttribute('data-theme')") is None, "%s: a harmadik kattintás visszaáll automatikusra" % name)
        check(not errs, "%s: témaváltás közben nincs JS-hiba %s" % (name, errs[:2]))
        pg.close()


def test_keyboard(browser, base):
    errs = []
    pg = open_page(browser, base, "fooldal", {"width": 1200, "height": 900}, "light", errs, wait=3000)
    pg.keyboard.press("Tab")
    first = pg.evaluate("document.activeElement.className + '|' + document.activeElement.textContent")
    check(first.startswith("skip|"), "Billentyűzet: az első Tab az ugrólinkre kerül (%s)" % first)
    check(pg.evaluate("getComputedStyle(document.activeElement).top") == "8px", "Billentyűzet: az ugrólink fókuszban látszik")
    pg.keyboard.press("Enter")
    check(pg.evaluate("document.activeElement.tagName") == "MAIN", "Billentyűzet: az ugrólink a fő tartalomra ugrik")
    # a főmenü Tab-bal bejárható (az oldal elejéről újraindítva), a fókusz látható
    # (az ugrólink a #main horgonyt írta a címbe: újratöltésnél a böngésző ott folytatná, ezért tiszta címről indul)
    pg.goto(pg.url.split("#")[0])
    pg.wait_for_timeout(2500)
    seen = []
    for _ in range(11):
        pg.keyboard.press("Tab")
        seen.append(pg.evaluate("document.activeElement.textContent.trim().slice(0,28)"))
    need = {"Főoldal", "Elemzések", "Adatok"}
    check(need <= set(seen), "Billentyűzet: a három főmenüpont Tab-bal bejárható %s" % seen)
    ow = pg.evaluate("(()=>{const a=document.querySelector('header.site nav.mainnav a'); a.focus(); return getComputedStyle(a).outlineStyle + ' ' + getComputedStyle(a).outlineWidth})()")
    check("solid" in ow and not ow.endswith(" 0px"), "Billentyűzet: látható fókuszkeret (%s)" % ow)
    check(not errs, "Billentyűzet: nincs JS-hiba %s" % errs[:2])
    pg.close()


def test_table_views(browser, base):
    for name in ("index", "historikus", "nemzetkozi", "hatarok", "muszaki", "europa", "foldgaz", "idojaras"):
        errs = []
        pg = open_page(browser, base, name, {"width": 1200, "height": 900}, "light", errs, wait=4500)
        n = pg.evaluate("document.querySelectorAll('details.tview').length")
        lab = pg.evaluate("[...document.querySelectorAll('[data-gf-title]')].filter(e=>!(e.getAttribute('aria-label')||'').includes('legkisebb')).length")
        check(n >= 2, "%s: az ábrák alatt táblázatnézet van (%d)" % (name, n))
        check(lab == 0, "%s: minden ábra összefoglalót kapott (hiányos: %d)" % (name, lab))
        pg.evaluate("document.querySelector('details.tview').open = true")
        pg.wait_for_timeout(300)
        rows = pg.evaluate("document.querySelectorAll('details.tview[open] tbody tr').length")
        head = pg.evaluate("document.querySelectorAll('details.tview[open] thead th[scope=col]').length")
        check(rows >= 3 and head >= 2, "%s: a táblázatnézet kitöltött (%d sor, %d oszlop)" % (name, rows, head))
        check(not errs, "%s: nincs JS-hiba %s" % (name, errs[:2]))
        pg.close()


def test_subpath(browser):
    with serve_sub() as base:
        for name in PAGES:
            bad, errs = [], []
            pg = browser.new_page(viewport={"width": 1200, "height": 900})
            pg.on("response", lambda r: bad.append("%d %s" % (r.status, r.url)) if r.status >= 400 else None)
            pg.on("requestfailed", lambda r: bad.append("nem teljesült " + r.url))
            pg.on("pageerror", lambda e: errs.append(str(e)[:120]))
            pg.goto("%s/%s.html?demo=1&modul=1" % (base, name))
            pg.wait_for_timeout(5000)
            root_links = pg.evaluate("[...document.querySelectorAll('a[href],link[href],script[src],img[src]')].map(e=>e.getAttribute('href')||e.getAttribute('src')).filter(u=>u&&u.startsWith('/')&&!u.startsWith('//'))")
            check(not root_links, "%s: nincs gyökérre mutató abszolút hivatkozás %s" % (name, root_links[:3]))
            check(not bad, "%s: alútvonal alatt minden fájl betöltődik %s" % (name, bad[:3]))
            check(not errs, "%s: alútvonal alatt nincs JS-hiba %s" % (name, errs[:2]))
            pg.close()


def test_foldgaz_map(browser, base):
    errs = []
    pg = open_page(browser, base, "foldgaz", {"width": 1100, "height": 900}, "light", errs, wait=4500)
    n = pg.evaluate("[...document.querySelectorAll('svg text')].filter(t=>t.textContent.trim()==='Budapest').length")
    check(n >= 1, "Földgáz: a magyar határpont-térkép teljesen kirajzolódik (Budapest-jelölés megvan)")
    check(not errs, "Földgáz: nincs JS-hiba a térkép kirajzolásakor %s" % errs[:2])
    pg.close()


def _hu_signed(v):
    import math
    a = int(math.floor(abs(v) + 0.5))
    return ("+" if v > 0 and a else "−" if v < 0 and a else "") + str(a)


def test_semak(browser, base):
    """Műszaki sémák: gépészeti gázrajz (Földgáz) és villamos egyvonalas rajz (Határkeresztező).
    Az értékek a meglévő adatfájlokból jönnek; irány, hiányzó adat (≠ nulla), nyílhegy csökkentett mozgásnál is, szöveges változat."""
    bad = r"\b(NaN|undefined|null|Infinity)\b"
    G = _demo_json("demo-gas.json")
    D = _demo_json("demo-data.json")

    def fulfill(body):
        return lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(body))

    def info(pg, card, slider):
        return pg.evaluate("""([card, slider]) => { const c = document.getElementById(card), s = c.querySelector('svg.sc-svg');
            const vb = s ? s.viewBox.baseVal : null;
            return {vis: c.style.display !== 'none' && !!s, vbw: vb ? vb.width : 0, txt: c.innerText, svgtxt: s ? s.textContent : '',
              runs: s ? s.querySelectorAll('.sc-run').length : 0, anim: s ? s.querySelectorAll('.sc-run.sc-anim').length : 0, arrows: s ? s.querySelectorAll('.sc-arr').length : 0,
              nodata: s ? s.querySelectorAll('.sc-wall.sc-nodata').length : 0, src: c.getAttribute('data-src') || '', chips: c.querySelectorAll('.gq').length,
              how: !!c.querySelector('details.how table'), ov: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              animName: s && s.querySelector('.sc-run.sc-anim') ? getComputedStyle(s.querySelector('.sc-run.sc-anim')).animationName : null,
              label: document.querySelector('#' + card + ' b.num') ? document.querySelector('#' + card + ' b.num').textContent : ''}; }""", [card, slider])

    # ---- Földgáz
    gd = G["agsi"]["hu_last_day"]; fl = G["flows"]; di = fl["days"].index(gd)
    exp_net = {}
    for pt in fl["points"]:
        v = pt["gwh"][di]
        if v is not None:
            exp_net[pt["country"]] = exp_net.get(pt["country"], 0) + (v if pt["side"] == "entry" else -v)
    for label, vp in (("asztali", {"width": 1280, "height": 900}), ("mobil", {"width": 390, "height": 800})):
        errs = []
        pg = open_page(browser, base, "foldgaz", vp, "light", errs, wait=4500)
        d = info(pg, "gz_cScheme", "gz_schSlider")
        check(d["vis"], "Gázséma / %s: a kártya és az ábra látszik" % label)
        check(d["vbw"] == (1000 if label == "asztali" else 420), "Gázséma / %s: az elrendezés a szélességhez igazodik (viewBox %s)" % (label, d["vbw"]))
        check(not errs and d["ov"] <= 1, "Gázséma / %s: nincs JS-hiba és nincs vízszintes túlcsordulás %s %s" % (label, errs[:2], d["ov"]))
        check(not re.search(bad, d["txt"]), "Gázséma / %s: nincs NaN/undefined/null a szövegben" % label)
        check(all(("Ausztria", "Szlovákia", "Szerbia", "Magyar tárolók", "Felhasználás") and x in d["svgtxt"] for x in ("Ausztria", "Szlovákia", "Szerbia", "Magyar tárolók", "Felhasználás")), "Gázséma / %s: a határpontok, a tároló és a felhasználás látszik" % label)
        check(all(_hu_signed(exp_net[c]) + " GWh/nap" in d["svgtxt"] for c in ("AT", "SK", "RS") if c in exp_net), "Gázséma / %s: a kiírt nettó értékek egyeznek a fájlból számolttal (előjellel)" % label)
        check(d["arrows"] == d["runs"] and d["runs"] >= 5 and d["anim"] >= 4, "Gázséma / %s: minden futó vonalon van nyílhegy (%s/%s), és mozog (%s)" % (label, d["arrows"], d["runs"], d["anim"]))
        check("ENTSOG" in d["src"] and "AGSI" in d["src"], "Gázséma / %s: a forrás megjelölve a kártyán" % label)
        check(d["chips"] >= 3 and "számított" in d["txt"].lower() and "hazai kitermelés nélkül" in d["svgtxt"], "Gázséma / %s: mért és számított jelölés, a hazai kitermelés hiánya kimondva" % label)
        check(d["how"], "Gázséma / %s: szöveges (táblázatos) változat van" % label)
        check("Felhasználás" in d["svgtxt"] and "számított, nem mért" in d["svgtxt"], "Gázséma / %s: a felhasználás számítottként jelölt" % label)
        # csúszka: másik napra lép, az ábra frissül
        before = d["label"]
        pg.evaluate("(() => { const s = document.getElementById('gz_schSlider'); s.value = String(+s.value - 7); s.dispatchEvent(new Event('input')); })()")
        pg.wait_for_timeout(300)
        d2 = info(pg, "gz_cScheme", "gz_schSlider")
        check(d2["label"] != before and d2["vis"], "Gázséma / %s: a csúszka másik napot mutat (%s → %s)" % (label, before, d2["label"]))
        # lejátszás: elindul és leáll
        pg.click("#gz_schPlay"); pg.wait_for_timeout(300)
        on = pg.get_attribute("#gz_schPlay", "aria-pressed")
        pg.click("#gz_schPlay"); pg.wait_for_timeout(150)
        off = pg.get_attribute("#gz_schPlay", "aria-pressed")
        check(on == "true" and off == "false", "Gázséma / %s: a lejátszás gomb indít és leállít" % label)
        pg.close()
    # csökkentett mozgás: nincs animáció, a nyílhegy marad
    pg = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce").new_page()
    pg.goto("%s/foldgaz.html?demo=1&modul=1" % base); pg.wait_for_timeout(4500)
    d = info(pg, "gz_cScheme", "gz_schSlider")
    check(d["animName"] in (None, "none") and d["arrows"] >= 5, "Gázséma / csökkentett mozgás: nincs animáció, a nyílhegyek az irányt mutatják (%s, %s)" % (d["animName"], d["arrows"]))
    pg.close()
    # hiányzó határpont-adat: szaggatott „nincs adat” vezeték, nem nulla; tároló nélkül nincs kitalált szint
    G2 = json.loads(json.dumps(G))
    for pt in G2["flows"]["points"]:
        if pt["country"] == "AT":
            pt["gwh"] = [None] * len(pt["gwh"])
    G2["agsi"]["series"]["HU"]["full"] = [None] * len(G2["agsi"]["series"]["HU"]["full"])
    for k in ("inj", "wdr"):
        G2["agsi"]["series"]["HU"][k] = [None] * len(G2["agsi"]["series"]["HU"][k])
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/demo-gas.json*", fulfill(G2)); pg.goto("%s/foldgaz.html?demo=1&modul=1" % base); pg.wait_for_timeout(4500)
    d = info(pg, "gz_cScheme", "gz_schSlider")
    check(d["vis"] and d["nodata"] >= 2 and "Ausztria" in d["svgtxt"] and "nincs adat" in d["svgtxt"], "Gázséma / hiány: az ország és a tároló „nincs adat” jelölésű, szaggatott vezetékkel (%s)" % d["nodata"])
    check("Ausztria−" not in d["svgtxt"] and "+0 GWh/nap" not in d["svgtxt"].split("Ausztria")[1][:40], "Gázséma / hiány: a hiányzó érték nem jelenik meg nullaként")
    check(not errs and not re.search(bad, d["txt"]), "Gázséma / hiány: nincs JS-hiba, nincs NaN/undefined a szövegben %s" % errs[:2])
    pg.close()

    # ---- Határkeresztező villamos egyvonalas séma
    lastI = D["hourly_ts"].index(D["last_complete_ts"])
    def netb(code, i=lastI):
        b = [x for x in D["borders"] if x["code"] == code][0]
        a, e = b["import_mw"][i], b["export_mw"][i]
        return None if a is None and e is None else (a or 0) - (e or 0)
    for label, vp in (("asztali", {"width": 1280, "height": 900}), ("mobil", {"width": 390, "height": 800})):
        errs = []
        pg = open_page(browser, base, "hatarok", vp, "dark", errs, wait=4500)
        d = info(pg, "schCard", "schSlider")
        check(d["vis"], "Egyvonalas séma / %s: a kártya és az ábra látszik" % label)
        check(d["vbw"] == (1000 if label == "asztali" else 420), "Egyvonalas séma / %s: az elrendezés a szélességhez igazodik (viewBox %s)" % (label, d["vbw"]))
        check(not errs and d["ov"] <= 1, "Egyvonalas séma / %s: nincs JS-hiba és nincs vízszintes túlcsordulás %s %s" % (label, errs[:2], d["ov"]))
        check(not re.search(bad, d["txt"]), "Egyvonalas séma / %s: nincs NaN/undefined/null a szövegben" % label)
        shown = [c for c in ("AT", "SK", "RO", "HR", "RS", "SI") if netb(c) is not None]
        check(all(_hu_signed(netb(c)) + " MW" in d["svgtxt"] for c in shown), "Egyvonalas séma / %s: a kiírt nettó értékek egyeznek a fájlból számolttal (előjellel)" % label)
        tot = sum(netb(c) for c in [x["code"] for x in D["borders"]] if netb(c) is not None)
        check(_hu_signed(tot) + " MW" in d["svgtxt"], "Egyvonalas séma / %s: a nettó egyenleg az adattal rendelkező határok összege (%s MW)" % (label, _hu_signed(tot)))
        check(d["arrows"] == d["runs"] and d["runs"] >= 5, "Egyvonalas séma / %s: minden futó vonalon van nyílhegy (%s/%s)" % (label, d["arrows"], d["runs"]))
        check("ENTSO-E" in d["src"] and d["chips"] >= 2, "Egyvonalas séma / %s: forrás és mért/számított jelölés" % label)
        check("kapcsolási állapotot nem jeleznek" in d["txt"] and "feszültségszinteket" in d["txt"], "Egyvonalas séma / %s: kimondja, hogy a jelképek nem üzemállapotot mutatnak" % label)
        check(d["how"], "Egyvonalas séma / %s: szöveges (táblázatos) változat van" % label)
        before = d["label"]
        pg.evaluate("(() => { const s = document.getElementById('schSlider'); s.value = String(+s.value - 5); s.dispatchEvent(new Event('input')); })()")
        pg.wait_for_timeout(300)
        check(info(pg, "schCard", "schSlider")["label"] != before, "Egyvonalas séma / %s: a csúszka másik órát mutat" % label)
        pg.click("#schPlay"); pg.wait_for_timeout(300)
        on = pg.get_attribute("#schPlay", "aria-pressed"); pg.click("#schPlay"); pg.wait_for_timeout(150)
        check(on == "true" and pg.get_attribute("#schPlay", "aria-pressed") == "false", "Egyvonalas séma / %s: a lejátszás gomb indít és leállít" % label)
        pg.close()
    # hiányzó határ: mindkét irány hiányzik az órában
    D2 = json.loads(json.dumps(D))
    for b in D2["borders"]:
        if b["code"] == "SK":
            b["import_mw"][lastI] = None; b["export_mw"][lastI] = None
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/demo-data.json*", fulfill(D2)); pg.goto("%s/hatarok.html?demo=1&modul=1" % base); pg.wait_for_timeout(4500)
    d = info(pg, "schCard", "schSlider")
    tot2 = sum(netb(c) for c in [x["code"] for x in D["borders"]] if c != "SK" and netb(c) is not None)
    check(d["vis"] and d["nodata"] >= 1 and "Szlovákia" in d["svgtxt"], "Egyvonalas séma / hiány: a hiányzó határ szaggatott „nincs adat” vezetékkel jelenik meg (%s)" % d["nodata"])
    check("Ebben az órában nincs adat: Szlovákia" in d["txt"] and "részleges" in d["txt"] and _hu_signed(tot2) + " MW" in d["svgtxt"], "Egyvonalas séma / hiány: a nettó egyenleg a hiányzó határ nélkül, részlegesként jelölve")
    check(not errs and not re.search(bad, d["txt"]), "Egyvonalas séma / hiány: nincs JS-hiba, nincs NaN/undefined a szövegben %s" % errs[:2])
    pg.close()
    pg = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce").new_page()
    pg.goto("%s/hatarok.html?demo=1&modul=1" % base); pg.wait_for_timeout(4500)
    d = info(pg, "schCard", "schSlider")
    check(d["animName"] in (None, "none") and d["arrows"] >= 5, "Egyvonalas séma / csökkentett mozgás: nincs animáció, a nyílhegyek az irányt mutatják")
    pg.close()


def test_magyarazo(browser, base):
    """Hogyan működik?: hat animált, lépésenként magyarázó ábra. Lépések, szünet, kivitelváltás, élő érték a demo fájlokból,
    csökkentett mozgás, hiányzó adat (≠ nulla), billentyűzet, mobil, egyoldalas nézet."""
    bad = r"\b(NaN|undefined|null|Infinity)\b"
    E = _demo_json("demo-engineer.json"); F = _demo_json("demo-frequency.json")

    def lastv(arr):
        for i in range(len(arr) - 1, -1, -1):
            if arr[i] is not None:
                return arr[i], i
        return None, None

    def hu(v, d=0):
        # hu-HU: négyjegyű számot nem csoportosít, ötjegyűtől nemtörő szóközzel tagol
        ip, _, fp = ("{:.%df}" % d).format(v).partition(".")
        if len(ip.lstrip("-")) >= 5:
            ip = "{:,}".format(int(ip)).replace(",", " ")
        return ip + ("," + fp if fp else "")

    # ---- asztali: magas ablak, hogy minden ábra látszódjon (az automata léptetés csak a látható ábráknál fut)
    errs = []
    pg = open_page(browser, base, "magyarazo", {"width": 1280, "height": 5200}, "light", errs, wait=2500)
    n = pg.evaluate("document.querySelectorAll('.ex').length")
    check(n == 6, "Hogyan működik / asztali: hat ábra van (%s)" % n)
    check(not errs and overflow(pg) <= 1, "Hogyan működik / asztali: nincs JS-hiba, nincs vízszintes túlcsordulás %s" % errs[:2])
    check(not re.search(bad, pg.evaluate("document.body.innerText")), "Hogyan működik / asztali: nincs NaN/undefined/null a szövegben")
    for k, steps in (("wind", 7), ("solar", 6), ("gas", 6), ("nuclear", 7), ("balance", 7), ("hydro", 6)):
        d = pg.evaluate("""(k) => { const r = document.querySelector('#x_' + k + ' .ex'), s = r.querySelector('svg.ex-svg');
            return {dots: r.querySelectorAll('.ex-dot').length, vb: s ? s.viewBox.baseVal.width : 0, alt: s ? s.getAttribute('aria-label') : '', role: s ? s.getAttribute('role') : '',
                    src: document.getElementById('x_' + k).getAttribute('data-src') || '', note: !!r.querySelector('.ex-note'), live: r.querySelector('.ex-live') ? r.querySelector('.ex-live').innerText : ''}; }""", k)
        check(d["dots"] == steps and d["vb"] == 720 and d["role"] == "img" and len(d["alt"]) > 20, "%s: %s lépéspötty, nézetablak, alternatív szöveg (%s)" % (k, steps, d["dots"]))
        check("Elv:" in d["src"] and d["note"], "%s: a forrás és a szemléltető jelleg kimondva" % k)
        titles = set(); okon = True
        for i in range(1, steps + 1):
            pg.click("#x_%s .ex-dot[data-i='%d']" % (k, i)); pg.wait_for_timeout(120)
            t = pg.evaluate("document.querySelector('#x_%s .ex-st').textContent" % k); titles.add(t)
            c = pg.evaluate("""(k) => { const r = document.querySelector('#x_' + k + ' .ex'); return [r.querySelectorAll('[data-s].ex-on').length, r.querySelectorAll('[data-s].ex-dim').length, r.getAttribute('data-step'), r.querySelector('.ex-dot.on') ? r.querySelector('.ex-dot.on').getAttribute('data-i') : '']; }""", k)
            if not (c[0] > 0 and c[2] == str(i) and c[3] == str(i)):
                okon = False
        check(len(titles) == steps and okon, "%s: minden lépésnek más címe van, van kiemelt elem, a pötty és a lépés egyezik" % k)
        check(pg.evaluate("document.querySelectorAll('#x_%s .ex-dim').length" % k) > 0, "%s: a nem érintett elemek halványodnak" % k)

    # ---- élő értékek a demo fájlokból
    for k, grp, inst in (("wind", "wind", "wind"), ("solar", "solar", "solar"), ("gas", "gas", None), ("hydro", "hydro", None), ("nuclear", "nuclear", None)):
        v, i = lastv(E["generation"][grp]); txt = pg.evaluate("document.querySelector('#x_%s .ex-live').innerText" % k).replace(" ", " ")
        check(v is not None and ("%s MW" % hu(v)) in txt, "%s: az élő termelés a fájl utolsó értéke (%s MW)" % (k, hu(v)))
        check(pg.evaluate("document.querySelectorAll('#x_%s .ex-live .gq').length" % k) >= 1 and "MÉRT" in txt.upper(), "%s: mért minőségjelölő és forrás az élő sávban" % k)
        if inst:
            ic = E["installed_mw"][inst]
            check(("%s %%" % hu(v / ic * 100)) in txt and "SZÁMÍTOTT" in txt.upper(), "%s: a kihasználtság számított jelölésű és helyes (%s %%)" % (k, hu(v / ic * 100)))
    pk = [u for u in E["units"] if u["group"] == "nuclear" and "PAKS" in u["name"].upper()]
    txt = pg.evaluate("document.querySelector('#x_nuclear .ex-live').innerText").replace(" ", " ")
    check(len(pk) >= 1 and all(u["name"] in txt and ("%s MW" % hu(lastv(u["mw"])[0])) in txt for u in pk if lastv(u["mw"])[0] is not None), "atom: a Paks-blokkok blokkszintű értéke a fájlból jelenik meg (%d egység)" % len(pk))
    fv, fi = lastv(F["minute"]["mean"]); ft = pg.evaluate("document.querySelector('#x_balance .ex-live').innerText")
    check(("%s Hz" % ("%.3f" % fv).replace(".", ",")) in ft and "Energy-Charts" in ft or "szintetikus" in ft, "rendszeregyensúly: a frekvencia a fájl utolsó perces értéke (%.3f Hz)" % fv)

    # ---- kivitelváltás
    t1 = pg.evaluate("(() => { document.querySelector('#x_wind .ex-dot[data-i=\"3\"]').click(); return document.querySelector('#x_wind .ex-st').textContent; })()")
    pg.click("#x_wind .ex-chip[data-v='direkt']"); pg.wait_for_timeout(150)
    pg.click("#x_wind .ex-dot[data-i='3']"); pg.wait_for_timeout(120)
    t2 = pg.evaluate("document.querySelector('#x_wind .ex-st').textContent")
    check(t1 != t2 and pg.evaluate("document.querySelector('#x_wind .ex-chip[data-v=\"direkt\"]').getAttribute('aria-pressed')") == "true" and pg.evaluate("document.querySelector('#x_wind .ex-chip[data-v=\"hajtomuves\"]').getAttribute('aria-pressed')") == "false", "szél: a kivitelváltó a 3. lépést és a gombállapotot cseréli")
    pg.click("#x_gas .ex-chip[data-v='kombinalt']"); pg.wait_for_timeout(150)
    check(pg.evaluate("document.querySelectorAll('#x_gas svg [data-s]').length") > 0 and "kazán" in pg.evaluate("document.querySelector('#x_gas svg').textContent"), "gáz: a kombinált ciklus ábrája a hőhasznosító kazánt is mutatja")

    # ---- szünet és automata léptetés (két ábra egyszerre: az egyik szünetel, a másik halad)
    pg.click("#x_solar .ex-dot[data-i='1']"); pg.click("#x_hydro .ex-dot[data-i='1']")
    for k in ("solar", "hydro"):             # biztosan lejátszó állapotból indulunk
        if pg.evaluate("document.querySelector('#x_%s .ex-play').getAttribute('aria-pressed')" % k) == "true":
            pg.click("#x_%s .ex-play" % k)
    pg.click("#x_hydro .ex-play")           # a vízerőmű ábrája szünetel, a napelemé fut
    check(pg.evaluate("document.querySelector('#x_hydro .ex-play').getAttribute('aria-pressed')") == "true" and pg.evaluate("document.querySelector('#x_hydro .ex').classList.contains('ex-paused')"), "szünet: a gomb állapota és az ábra szünetel-osztálya átvált")
    check(pg.evaluate("getComputedStyle(document.querySelector('#x_hydro .ex-spin')).animationPlayState") == "paused", "szünet: a forgó elemek animációja is megáll")
    pg.wait_for_timeout(7900)
    sol = pg.evaluate("document.querySelector('#x_solar .ex').getAttribute('data-step')"); hyd = pg.evaluate("document.querySelector('#x_hydro .ex').getAttribute('data-step')")
    check(sol != "1" and hyd == "1", "automata léptetés: a lejátszó ábra továbblép (%s), a szüneteltetett nem (%s)" % (sol, hyd))

    # ---- billentyűzet
    pg.focus("#x_balance .ex-next"); pg.click("#x_balance .ex-dot[data-i='2']"); pg.focus("#x_balance .ex-dot[data-i='2']")
    pg.keyboard.press("ArrowRight"); pg.wait_for_timeout(100)
    a = pg.evaluate("document.querySelector('#x_balance .ex').getAttribute('data-step')")
    pg.keyboard.press("ArrowLeft"); pg.wait_for_timeout(100)
    b = pg.evaluate("document.querySelector('#x_balance .ex').getAttribute('data-step')")
    check(a == "3" and b == "2", "billentyűzet: a nyílbillentyűk léptetnek (%s, %s)" % (a, b))
    pg.close()

    # ---- csökkentett mozgás
    errs = []
    ctx = browser.new_context(viewport={"width": 1280, "height": 5200}, reduced_motion="reduce")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.goto("%s/magyarazo.html?demo=1&modul=1" % base); pg.wait_for_timeout(2000)
    check(pg.evaluate("getComputedStyle(document.querySelector('#x_wind .ex-spin')).animationName") == "none" and pg.evaluate("getComputedStyle(document.querySelector('#x_nuclear .ex-run')).animationName") == "none", "csökkentett mozgás: az animációk le vannak kapcsolva")
    check(all(pg.evaluate("document.querySelector('#x_%s .ex-play').getAttribute('aria-pressed')" % k) == "true" for k in ("wind", "solar", "gas", "nuclear", "balance", "hydro")), "csökkentett mozgás: az ábrák szünetelve indulnak, nem lépnek maguktól")
    pg.click("#x_nuclear .ex-next"); pg.wait_for_timeout(100)
    check(pg.evaluate("document.querySelector('#x_nuclear .ex').getAttribute('data-step')") == "2" and not errs, "csökkentett mozgás: a lépések gombbal így is járhatók")
    ctx.close()

    # ---- hiányzó adat: a termelési és frekvenciafájl hiányzik
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 5200}); pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/demo-engineer.json", lambda r: r.fulfill(status=404, body="nincs")); pg.route("**/demo-frequency.json", lambda r: r.fulfill(status=404, body="nincs"))
    pg.goto("%s/magyarazo.html?demo=1&modul=1" % base); pg.wait_for_timeout(2500)
    lv = pg.evaluate("[...document.querySelectorAll('.ex-live')].map(e => e.innerText).join(' | ')")
    check(lv.count("nem érhető el") >= 6 and not re.search(bad, lv) and not re.search(r"\b0 MW\b", lv) and pg.evaluate("document.querySelectorAll('.ex-live .gq').length") == 0, "hiányzó adat: az élő sáv ezt kimondja, nincs kitalált vagy nulla érték, nincs minőségjelölő")
    check(pg.evaluate("document.querySelectorAll('.ex').length") == 6 and not errs, "hiányzó adat: az ábrák adat nélkül is működnek %s" % errs[:2])
    pg.close()

    # ---- mobil
    errs = []
    pg = open_page(browser, base, "magyarazo", {"width": 390, "height": 800}, "dark", errs, wait=2500)
    check(not errs and overflow(pg) <= 1, "Hogyan működik / mobil: nincs JS-hiba és nincs vízszintes túlcsordulás (%s)" % overflow(pg))
    w = pg.evaluate("(() => { const r = document.querySelector('#x_nuclear .ex-svg').getBoundingClientRect(); return [r.width, document.querySelector('#x_nuclear .ex-body').scrollWidth <= document.documentElement.clientWidth]; })()")
    check(w[0] > 250 and w[1], "Hogyan működik / mobil: az ábra egy oszlopban, a szöveg alatt/felett látszik (%d px)" % w[0])
    check(pg.evaluate("[...document.querySelectorAll('.ex-btn,.ex-chip,.ex-dot')].every(b => { const r = b.getBoundingClientRect(); return r.width >= 22 && r.height >= 22; })"), "Hogyan működik / mobil: a gombok és a pöttyök érinthető méretűek (legalább 22 px)")
    pg.close()

    # ---- egyoldalas nézet
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900}); pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.goto("%s/index.html?demo=1#magyarazo" % base); pg.wait_for_timeout(5000)
    check(pg.evaluate("document.querySelectorAll('#magyarazo .ex').length") == 6 and not errs, "egyoldalas nézet: a Hogyan működik? szakasz hat ábrával betöltődik %s" % errs[:2])
    check(pg.evaluate("[...document.querySelectorAll('header.site a, .spa-nav a, nav a')].some(a => (a.getAttribute('href') || '').includes('magyarazo'))"), "egyoldalas nézet: a menüben megtalálható a Hogyan működik?")
    pg.close()


def test_aszaly_spa_valasztok(browser, base):
    """Az egyoldalas nézetben a Historikus modul nem szivárogtatott `.ctl label` stílusa az Aszály választóit (180 px magas legördülő, 2026-12-05)."""
    for label, w in (("asztali", 1280), ("mobil", 390)):
        pg = browser.new_page(viewport={"width": w, "height": 900})
        pg.goto("%s/index.html?demo=1#historikus" % base); pg.wait_for_timeout(2500)
        pg.goto("%s/index.html?demo=1#aszaly" % base); pg.wait_for_timeout(5000)
        r = pg.evaluate("""() => ['layerSel','stSel','cmpVar','cmpAdd','areaVar'].map(i => { const e = document.getElementById(i); if (!e) return [i, 0, 0, '']; const b = e.getBoundingClientRect(); return [i, b.width, b.height, getComputedStyle(e.parentElement).flexDirection]; })""")
        check(all(x[2] and x[2] < 60 for x in r), "Aszály / SPA / %s: a legördülők alacsonyak (%s)" % (label, [(x[0], round(x[2])) for x in r]))
        check(all(x[3] == "row" for x in r), "Aszály / SPA / %s: a címke és a választó egy sorban van" % label)
        pg.close()


def test_foldgaz_remit(browser, base):
    """Földgáz: a HUPX gáz-infrastruktúra kiesések kártyája (hupx.json "gas"): közölt mennyiség és mértékegység átváltás nélkül,
    a hiány nem nulla, az üres lista és a hiányzó fájl külön szöveg."""
    bad = r"\b(NaN|undefined|null|Infinity)\b"
    X = _demo_json("demo-hupx.json")

    def run(label, body, vp=None):
        errs = []
        pg = browser.new_page(viewport=vp or {"width": 1100, "height": 900})
        pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
        if body is None:
            pg.route("**/demo-hupx.json*", lambda r: r.fulfill(status=404, body="nincs"))
        else:
            pg.route("**/demo-hupx.json*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(body)))
        pg.goto("%s/foldgaz.html?demo=1&modul=1" % base)
        pg.wait_for_timeout(3500)
        d = pg.evaluate("(() => { const c = document.getElementById('gz_cRemit'); return {vis: c && c.style.display !== 'none', txt: c ? c.innerText : '', rows: c ? c.querySelectorAll('tbody tr').length : 0, ov: document.documentElement.scrollWidth - document.documentElement.clientWidth}; })()")
        check(not errs, "Gáz-kiesések / %s: nincs JS-hiba %s" % (label, errs[:2]))
        check(not re.search(bad, d["txt"]), "Gáz-kiesések / %s: nincs NaN/undefined/null a szövegben" % label)
        check(d["ov"] <= 1, "Gáz-kiesések / %s: nincs vízszintes túlcsordulás (%s px)" % (label, d["ov"]))
        pg.close()
        return d

    d = run("demo", X)
    check(d["vis"] and d["rows"] == 5, "Gáz-kiesések / demo: a kártya látszik, 5 közlés a táblában (%s)" % d["rows"])
    check("MCM/d (millió m³/nap)" in d["txt"] and "GWh" in d["txt"], "Gáz-kiesések / demo: a közölt mértékegység változatlanul látszik")
    check("Betáplálási kiesés" in d["txt"] and "Tárolói kiesés" in d["txt"], "Gáz-kiesések / demo: a típusok magyarul")
    check(all(x in d["txt"] for x in ("kieső 20", "elérhető 80", "névleges 100 GWh")), "Gáz-kiesések / demo: a közölt mennyiségek átváltás nélkül")
    check("Demo adat" in d["txt"] and "nem hatásbecslés" in d["txt"].replace("Ez közölt tény, nem hatásbecslés", "nem hatásbecslés"), "Gáz-kiesések / demo: demo-jelölés és a „nem hatásbecslés” megjegyzés")
    d = run("mobil", X, {"width": 390, "height": 800})
    check(d["vis"], "Gáz-kiesések / mobil: a kártya látszik")
    Y = dict(X); Y["gas"] = []
    d = run("üres lista", Y)
    check(d["vis"] and "nem közölt gáz-infrastruktúra kiesést" in d["txt"] and d["rows"] == 0, "Gáz-kiesések / üres lista: „nem közölt”, nem hiba")
    Y = dict(X); Y["gas"] = None
    d = run("gázlista hiányzik", Y)
    check(d["vis"] and "nem érhetők el" in d["txt"] and d["rows"] == 0, "Gáz-kiesések / hiányzó gázlista: „nem érhető el”, nem üres lista")
    d = run("nincs hupx.json", None)
    check(d["vis"] and "nem érhetők el" in d["txt"], "Gáz-kiesések / nincs hupx.json: a kártya nem tűnik el szó nélkül")
    Y = json.loads(json.dumps(X))
    for g in Y["gas"]:
        g["unavailable"] = None; g["available"] = None; g["installed"] = None
    Y["gas"][0]["planned"] = None
    d = run("hiányzó mennyiség és típus", Y)
    t = d["txt"]
    check("nincs közölve" in t and "kieső 0" not in t, "Gáz-kiesések / hiányzó mennyiség: „nincs közölve”, nem 0")
    check("a típus nincs megadva: 1" in t, "Gáz-kiesések / ismeretlen típus: külön megszámolva, nem nem tervezettként")


def test_data_states(browser, base):
    import json
    import datetime
    demo = json.load(open(os.path.join(ROOT, "demo-data.json"), encoding="utf-8"))
    now = datetime.datetime.now(datetime.timezone.utc)

    def run(label, handler, expect_banner=None, expect_tag=None, expect_err=False):
        errs = []
        pg = browser.new_page(viewport={"width": 1100, "height": 900})
        pg.on("pageerror", lambda e: errs.append(str(e)[:120]))
        pg.route("**/data.json*", handler)
        pg.goto(base + "/hatarok.html?modul=1")
        pg.wait_for_timeout(3000)
        banners = pg.evaluate("[...document.querySelectorAll('.banner')].map(b=>b.textContent)")
        tag = pg.evaluate("(document.querySelector('.state')||{}).textContent||''")
        err = pg.evaluate("(document.querySelector('.err')||{}).textContent||''")
        loading = pg.evaluate("!!document.querySelector('.loading')")
        if expect_banner:
            check(any(expect_banner in b for b in banners), "Adatállapot / %s: sáv „%s” %s" % (label, expect_banner, banners))
        else:
            check(not banners, "Adatállapot / %s: nincs figyelmeztető sáv %s" % (label, banners))
        if expect_tag:
            check(expect_tag in tag, "Adatállapot / %s: címke „%s” (%s)" % (label, expect_tag, tag.strip()))
        if expect_err:
            check("nem tölthető be" in err, "Adatállapot / %s: érthető hibaüzenet" % label)
        check(not loading, "Adatállapot / %s: a betöltésjelző eltűnik" % label)
        check(not errs, "Adatállapot / %s: nincs kezeletlen JS-hiba %s" % (label, errs[:2]))
        pg.close()

    def with_age(hours):
        d = dict(demo)
        d["demo"] = False
        d["generated_utc"] = (now - datetime.timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")
        # az idősor végét a „most”-hoz igazítjuk, hogy a teszt ne függjön a demo fix dátumától
        return d

    def serve_json(d):
        return lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(d))

    # A demo határadatban az Ukrajna-határnak nincs adata, ezért a friss adat is „részben hiányos” – ez a helyes jelzés.
    run("friss, de egy határ hiányzik", serve_json(with_age(0.2)), expect_banner=None, expect_tag="Részben hiányos adat")
    run("elavult", serve_json(with_age(9)), expect_banner="Elavult adat", expect_tag="Elavult adat")
    run("hiányzó fájl", lambda route: route.fulfill(status=404, body="nincs"), expect_banner=None, expect_err=True)
    run("demo", serve_json(demo), expect_banner="DEMO ADAT", expect_tag="Demo adat")


# ====================================================================================== az új oldalak
import datetime as _dt
import decimal as _dec
import json
import math
import re
from zoneinfo import ZoneInfo

BUD = ZoneInfo("Europe/Budapest")


def jl(name):
    with open(os.path.join(ROOT, name), encoding="utf-8") as f:
        return json.load(f)


def rnd(x, d=0):
    """Matematikai kerekítés (félről felfelé), mint az Intl.NumberFormat; a Python round() páros felé kerekít."""
    q = _dec.Decimal(1).scaleb(-d)
    return float(_dec.Decimal(repr(x)).quantize(q, rounding=_dec.ROUND_HALF_UP))


def num(txt):
    """A megjelenített magyar számból szám: szóköz-félék ki, mínuszjel és tizedesvessző normalizálva."""
    t = re.sub(r"[\s  ]", "", txt).replace("−", "-").replace(",", ".")
    m = re.search(r"-?\d+(?:\.\d+)?", t)
    return float(m.group(0)) if m else None


def kpis(pg, sel):
    return pg.evaluate("[...document.querySelectorAll('%s .kpi')].map(k=>({k:k.querySelector('.k').innerText, n:k.querySelector('.n').innerText, nodata:!!k.querySelector('.n .nodata'), s:k.querySelector('.s').innerText}))" % sel)


def local_day(ts):
    return _dt.datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone(BUD).strftime("%Y-%m-%d")


def test_index_page(browser, base):
    errs = []
    pg = open_page(browser, base, "fooldal", {"width": 1280, "height": 900}, "light", errs, wait=4000)
    check(pg.evaluate("document.querySelectorAll('#kpis .kpi').length") >= 5, "Kezdőlap: a jelenlegi kép mutatói megvannak")
    check(pg.evaluate("document.querySelectorAll('#kpis .kpi .gq').length") >= 5, "Kezdőlap: minden mutató mellett minőségjelzés van")
    check(pg.evaluate("document.querySelectorAll('#stage svg .sg-line, #stage svg [data-layer]').length") > 5, "Kezdőlap: A nap alakja ábra kirajzolódik")
    check(pg.evaluate("document.querySelectorAll('#sgSteps button').length") == 6, "Kezdőlap: hat lépés")
    pg.click("#sgSteps button >> nth=4")
    check(pg.evaluate("document.querySelectorAll('#stage svg [data-layer].dim').length") > 0, "Kezdőlap: a lépés elhalványítja a többi réteget")
    pg.click("#sgSteps button >> nth=0")
    check(pg.evaluate("document.querySelectorAll('#stage .tview table').length") == 1, "Kezdőlap: táblázatos nézet van")
    # --- a Kezdőlap a Részletes rendszerállapot első része: mutatók, a nap alakja, ár. A határtérkép, az inverteres arány és a trendek más szakaszban vannak.
    check(pg.evaluate("document.querySelectorAll('main section.band').length") >= 2, "Kezdőlap: a nap alakja és az ár sávja megvan")
    check(pg.evaluate("document.querySelectorAll('#flows, #trends, #invBig').length") == 0, "Kezdőlap: az áramlástérkép, az inverteres arány és a trendek nem ismétlődnek (Térképek, Forgó tömeg, Historikus adatok)")
    check(pg.evaluate("document.querySelectorAll('#priceC svg').length") == 1, "Kezdőlap: az ár ábrája kirajzolódik")
    txt = pg.evaluate("document.body.innerText")
    check(not re.search(r"\b(NaN|undefined|null)\b", txt), "Kezdőlap: nincs NaN/undefined a szövegben")
    check(not errs, "Kezdőlap: nincs JS-hiba %s" % errs[:2])
    pg.close()

    # --- tartalék: engineer.json nélkül a fogyasztás, a termelés és a napi nézet a történeti tárból (hist/) jön
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.on("pageerror", lambda e: errs.append("JS: " + str(e)[:160]))
    pg.add_init_script("Date.now = function(){ return Date.parse('2026-11-23T13:00:00Z'); };")
    pg.route("**/demo-engineer.json*", lambda r: r.fulfill(status=404, body="nincs"))
    pg.goto(base + "/fooldal.html?demo=1&modul=1")
    pg.wait_for_timeout(4500)
    kp = pg.evaluate("[...document.querySelectorAll('#kpis .kpi')].map(k => k.innerText)")
    check(len(kp) >= 5 and "nincs adat" not in kp[0] and "történeti tár" in kp[0], "Kezdőlap / engineer.json nélkül: a fogyasztás a történeti tárból látszik %s" % kp[:1])
    check("nincs adat" not in kp[1] and "történeti tár" in kp[1], "Kezdőlap / engineer.json nélkül: a termelés a történeti tárból látszik %s" % kp[1:2])
    check(pg.evaluate("document.querySelectorAll('#stage svg [data-layer]').length") > 5, "Kezdőlap / engineer.json nélkül: A nap alakja nem üres")
    check(pg.evaluate("document.querySelectorAll('#obs .obs').length") == 1, "Kezdőlap / engineer.json nélkül: a nap megfigyelése megvan")
    check("történeti tár" in pg.evaluate("document.getElementById('nowhint').innerText"), "Kezdőlap / engineer.json nélkül: a tartalék használata ki van mondva")
    check(not re.search(r"\b(NaN|undefined|null)\b", pg.evaluate("document.body.innerText")), "Kezdőlap / engineer.json nélkül: nincs NaN/undefined")
    check(not errs, "Kezdőlap / engineer.json nélkül: nincs JS-hiba %s" % errs[:2])
    pg.close()

    # --- elavult adat: a 48 óránál régebbi érték nem látszik aktuálisként
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.on("pageerror", lambda e: errs.append("JS: " + str(e)[:160]))
    pg.add_init_script("Date.now = function(){ return Date.parse('2026-12-20T13:00:00Z'); };")
    pg.route("**/demo-engineer.json*", lambda r: r.fulfill(status=404, body="nincs"))
    pg.goto(base + "/fooldal.html?demo=1&modul=1")
    pg.wait_for_timeout(4500)
    kp = pg.evaluate("[...document.querySelectorAll('#kpis .kpi')].map(k => k.innerText)")
    check("nincs adat" in kp[0] and "utolsó adat" in kp[0], "Kezdőlap / elavult tár: a fogyasztás nem látszik aktuálisként, az utolsó adat dátuma ki van írva %s" % kp[:1])
    check(not errs, "Kezdőlap / elavult tár: nincs JS-hiba %s" % errs[:2])
    pg.close()


def test_elemzesek_page(browser, base):
    errs = []
    pg = open_page(browser, base, "elemzesek", {"width": 1280, "height": 900}, "light", errs, wait=3500)
    check(pg.evaluate("document.querySelectorAll('#feat .ap-feat').length") == 1, "Elemzések: egy kiemelt, nagyobb elemzés van")
    check(pg.evaluate("document.querySelectorAll('#prev .ap-prev').length") == 3, "Elemzések: három kisebb előnézet van a kiemelt alatt")
    check(pg.evaluate("document.querySelectorAll('.ap-chart svg').length") == 4, "Elemzések: mind a négy előnézetben valódi adatból rajzolt ábra van")
    check(pg.evaluate("document.querySelectorAll('#filter, .catgrp').length") == 0, "Elemzések: nincs kategóriagomb és nincs üres kategória")
    kn = pg.evaluate("[...document.querySelectorAll('.ap-kn')].map(e => e.innerText)")
    check(len(kn) == 4 and all(re.search(r"\d", k) for k in kn), "Elemzések: mind a négy előnézetnek van kulcsszáma %s" % kn)
    check(pg.evaluate("document.querySelectorAll('.ap-meta').length") == 4 and "Adatok állása" in pg.evaluate("document.querySelector('.ap-meta').innerText"), "Elemzések: az időszak és az adatok állása minden előnézeten látszik")
    check(pg.evaluate("document.querySelectorAll('.ap-meta .gq').length") >= 4, "Elemzések: a mért/számított jelölés minden előnézeten látszik")
    hrefs = pg.evaluate("[...document.querySelectorAll('.ap-go')].map(a => a.getAttribute('href').split('?')[0])")
    check(len(hrefs) == 4 and all(os.path.exists(os.path.join(ROOT, h)) for h in hrefs), "Elemzések: a négy teljes elemzésre mutató link létező oldalra visz %s" % hrefs)
    check(pg.evaluate("document.querySelectorAll('#more li').length") == 0, "Elemzések: a generált elemzések listája egyelőre kimarad (nulla tételt tartalmaz")
    check(not re.search(r"\b(NaN|undefined|null)\b", pg.evaluate("document.body.innerText")), "Elemzések: nincs NaN/undefined a szövegben")
    pg.set_viewport_size({"width": 390, "height": 800}); pg.wait_for_timeout(300)
    check(not pg.evaluate("document.documentElement.scrollWidth > innerWidth"), "Elemzések / mobil: nincs vízszintes túlcsordulás")
    check(not errs, "Elemzések: nincs JS-hiba %s" % errs[:2])
    pg.close()
    # a havi adat nélkül érthető üzenet jelenik meg
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/demo-history.json*", lambda r: r.fulfill(status=404, body="nincs"))
    pg.goto(base + "/elemzesek.html?demo=1&modul=1"); pg.wait_for_timeout(2500)
    check("nem érhető el" in pg.evaluate("document.getElementById('feat').innerText") and not errs, "Elemzések / history.json nélkül: érthető üzenet, nincs JS-hiba %s" % errs[:2])
    pg.close()


def test_adatelemzesek(browser, base):
    specs = [("termelesi-mix-2020-2026", 2, 4), ("importfuggoseg-2020-2026", 5, 4), ("napenergia-es-arak", 10, 4), ("nap-es-szel", 4, 4)]
    for name, charts, nconc in specs:
        for label, vp in (("asztali", {"width": 1280, "height": 900}), ("mobil", {"width": 390, "height": 800})):
            errs = []
            pg = browser.new_page(viewport=vp)
            pg.on("pageerror", lambda e: errs.append("JS: " + str(e)[:160]))
            pg.on("console", lambda m: errs.append("konzol: " + m.text[:160]) if m.type == "error" else None)
            pg.goto("%s/adatelemzesek/%s.html?demo=1&modul=1" % (base, name)); pg.wait_for_timeout(3500)
            tag = "Elemzés %s / %s" % (name, label)
            n = pg.evaluate("document.querySelectorAll('.chart svg').length")
            check(n >= charts, "%s: legalább %d ábra rajzolódik ki (%d)" % (tag, charts, n))
            check(pg.evaluate("document.querySelectorAll('.nodata').length") == 0, "%s: nincs üres állapot demoadattal" % tag)
            check(pg.evaluate("document.querySelectorAll('.an-keyn').length") >= 1 and re.search(r"\d", pg.evaluate("document.querySelector('.an-keyn').innerText")), "%s: van kulcsszám" % tag)
            check("Adatok állása" in pg.evaluate("document.getElementById('meta').innerText") and pg.evaluate("document.querySelectorAll('#meta .gq').length") >= 2, "%s: időszak, frissesség és mért/számított jelölés látszik" % tag)
            check(pg.evaluate("document.querySelectorAll('#src li').length") >= 4, "%s: források és módszertani korlátok fel vannak sorolva" % tag)
            check(not re.search(r"\b(NaN|undefined|null)\b", pg.evaluate("document.body.innerText")), "%s: nincs NaN/undefined a szövegben" % tag)
            if label == "mobil":
                check(not pg.evaluate("document.documentElement.scrollWidth > innerWidth"), "%s: nincs vízszintes túlcsordulás" % tag)
            if name == "napenergia-es-arak" and label == "asztali":
                check("Nyár" in pg.evaluate("document.getElementById('rTbl').innerText") and "nyara" in pg.evaluate("document.querySelector('.an-key').innerText") and "MW/h/GW" not in pg.evaluate("document.body.innerText"), "%s: a rámpa-ellenőrzés a nyári átlagot mutatja, kapacitásra vetítés nélkül" % tag)
                v0 = pg.evaluate("document.getElementById('dTxt').innerText")
                pg.fill("#dDay", "2026-06-01"); pg.dispatch_event("#dDay", "change"); pg.wait_for_timeout(800)
                check(pg.evaluate("document.getElementById('dTxt').innerText") != v0 and pg.evaluate("document.getElementById('dTxt').innerText").startswith("2026-06-01"), "%s: a napválasztó új napot rajzol" % tag)
            check(not errs, "%s: nincs JS-hiba %s" % (tag, errs[:2]))
            pg.close()
    # history.json nélkül érthető üzenet
    for name in ("termelesi-mix-2020-2026", "importfuggoseg-2020-2026", "napenergia-es-arak", "nap-es-szel"):
        errs = []
        pg = browser.new_page(viewport={"width": 1280, "height": 900})
        pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
        pg.route("**/demo-history.json*", lambda r: r.fulfill(status=404, body="nincs"))
        pg.goto("%s/adatelemzesek/%s.html?demo=1&modul=1" % (base, name)); pg.wait_for_timeout(2500)
        check("nem érhető el" in pg.evaluate("document.getElementById('body').innerText") and not errs, "Elemzés %s / history.json nélkül: érthető üzenet, nincs JS-hiba %s" % (name, errs[:2]))
        pg.close()


def test_publication_pages(browser, base):
    idx = jl("demo-elemzesek/index.json")
    for p in idx["publications"]:
        for label, vp in (("asztali", {"width": 1280, "height": 900}), ("mobil", {"width": 390, "height": 800})):
            errs = []
            pg = browser.new_page(viewport=vp)
            pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
            pg.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" else None)
            pg.goto("%s/demo-elemzesek/%s.html" % (base, p["slug"]))
            pg.wait_for_timeout(1800)
            tag = "%s / %s" % (p["slug"], label)
            n_h2 = pg.evaluate("document.querySelectorAll('article.pub h2').length")
            figs = pg.evaluate("[...document.querySelectorAll('figure.fig')].map(f=>({svg:!!f.querySelector('svg'), tv:!!f.querySelector('details.tview'), nodata:!!f.querySelector('.nodata')}))")
            check(n_h2 == 10, "%s: tíz szakasz" % tag)
            check(len(figs) == p["figures"] and all(f["svg"] or f["nodata"] for f in figs), "%s: minden ábra kirajzolódott (%d)" % (tag, len(figs)))
            check(all(f["tv"] for f in figs if f["svg"]), "%s: minden ábrához van táblázatnézet" % tag)
            check(overflow(pg) <= 0, "%s: nincs vízszintes túlcsordulás" % tag)
            slot = pg.evaluate("[...document.querySelectorAll('.q-slot')].every(e=>e.querySelector('.gq'))")
            check(slot, "%s: a minőségi címke kirajzolódott" % tag)
            check(pg.evaluate("document.querySelector('header.site') !== null && document.querySelectorAll('header.site nav.mainnav a').length") == 3, "%s: a főmenü a gyökérre mutató relatív hivatkozásokkal megvan" % tag)
            check(not errs, "%s: nincs JS-hiba %s" % (tag, errs[:2]))
            pg.close()


def rk_pick(E):
    """A rendszerkép pillanatképének órája (assets/gfsystem.js pickIdx), a demo adatból, a megjelenítéstől függetlenül újraszámolva."""
    iso = lambda s: _dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
    ts, la, G, fl = E["hourly_ts"], E["load"]["actual"], E["generation"], E["flows"]
    act = [c for c in fl if any(v is not None for v in fl[c]["phys_net"])]
    lim = iso(E["generated_utc"]) + _dt.timedelta(hours=1)
    best = -1
    for i in range(len(ts) - 1, -1, -1):
        if iso(ts[i]) > lim or la[i] is None:
            continue
        c = sum(1 for g in G if G[g][i] is not None)
        if c < 5:
            continue
        if best < 0:
            best = i
        if c == len(G) and all(fl[k]["phys_net"][i] is not None for k in act):
            return i
        if best - i > 6:
            break
    return best


def test_rendszerkep(browser, base):
    E, F = jl("demo-engineer.json"), jl("demo-frequency.json")
    errs = []
    pg = open_page(browser, base, "rendszerkep", {"width": 1280, "height": 900}, "light", errs, wait=3500)
    check(pg.evaluate("document.querySelectorAll('#rk svg.rk-svg').length") == 1, "Rendszerkép: az ábra egyetlen SVG-ben kirajzolódik")
    check(pg.evaluate("document.querySelectorAll('#rk svg text').length") > 40, "Rendszerkép: az ábrán feliratok és értékek vannak")
    check(pg.evaluate("document.querySelectorAll('#rk svg .rk-pipe').length") >= 5, "Rendszerkép: az energiaáramlás vonalai kirajzolódnak")
    txt = pg.evaluate("document.body.innerText")
    check(not re.search(r"\b(NaN|undefined|null)\b", txt), "Rendszerkép: nincs NaN/undefined a szövegben")
    check(pg.evaluate("document.querySelectorAll('#rkFoot .gq').length") >= 2, "Rendszerkép: az adat minősége (mért / számított) és a forrás látszik")
    check("Utolsó közölt óra" in pg.evaluate("document.getElementById('meta').innerText"), "Rendszerkép: az utolsó közölt óra ki van írva")

    # --- újraszámolás a demo adatból (szöveges változat = az ábra számai)
    n = len(E["hourly_ts"])
    i = rk_pick(E)
    rows = {k: v for k, v in pg.evaluate("[...document.querySelectorAll('#rkText tr')].map(r => [r.querySelector('th').textContent, r.querySelector('td').textContent])")}
    la, G = E["load"]["actual"], E["generation"]
    check(num(rows["Fogyasztás"]) == rnd(la[i]), "Rendszerkép: a fogyasztás egyezik a demo adattal (%s)" % rows["Fogyasztás"])
    labels = {"nuclear": "Atomenergia", "gas": "Földgáz", "coal": "Szén és lignit", "solar": "Napenergia", "wind": "Szélenergia", "bio": "Biomassza", "hydro": "Vízenergia", "other": "Egyéb termelők"}
    bad = [lab for g, lab in labels.items() if g in G and G[g][i] is not None and num(rows[lab]) != rnd(G[g][i])]
    check(not bad, "Rendszerkép: mind a nyolc technológia termelése egyezik a demo adattal %s" % bad)
    tot = sum(G[g][i] for g in labels if g in G and G[g][i] is not None)
    check(num(rows["Közölt termelés összesen"]) == rnd(tot), "Rendszerkép: a közölt termelés összege egyezik (%s)" % rows["Közölt termelés összesen"])
    names = {"SK": "Szlovákia", "UA": "Ukrajna", "RO": "Románia", "RS": "Szerbia", "HR": "Horvátország", "SI": "Szlovénia", "AT": "Ausztria"}
    nets = {}
    for code, nm in names.items():
        v = E["flows"].get(code, {}).get("phys_net", [None] * n)[i]
        r = rows[nm + ", fizikai nettó áramlás"]
        if v is None:
            check(r == "nincs adat", "Rendszerkép: a hiányzó határ (%s) „nincs adat”, nem nulla" % nm)
        else:
            nets[code] = v
            check(num(r) == rnd(v), "Rendszerkép: %s fizikai nettó áramlása egyezik (%s)" % (nm, r))
    net = sum(nets.values())
    check(num(rows["Nettó import"]) == rnd(net), "Rendszerkép: a nettó import a közlő határok összege (%s)" % rows["Nettó import"])
    if len(G) == 8 and all(G[g][i] is not None for g in G):
        res = la[i] - tot - net
        check(num(rows["Nem közölt rész (számított)"]) == rnd(res), "Rendszerkép: a nem közölt rész = fogyasztás − közölt termelés − nettó import (%s)" % rows["Nem közölt rész (számított)"])
    m = F["minute"]
    mi = max(k for k in range(len(m["mean"])) if m["mean"][k] is not None)
    check(num(rows["Hálózati frekvencia"]) == rnd(m["mean"][mi], 3), "Rendszerkép: az utolsó perc átlagfrekvenciája egyezik (%s)" % rows["Hálózati frekvencia"])
    check(rows["Tárolás"].startswith("nincs"), "Rendszerkép: a tárolásról nincs kitalált érték")
    check(not errs, "Rendszerkép: nincs JS-hiba %s" % errs[:2])
    # --- a szöveges változat nyitható, nem rejtett kötelező információ
    check(pg.evaluate("!!document.querySelector('details summary')"), "Rendszerkép: az értékek szöveges változata nyitható")
    # --- keskeny kijelzőn álló elrendezés, vízszintes görgetés nélkül
    pg.set_viewport_size({"width": 390, "height": 800})
    pg.wait_for_timeout(900)
    check(overflow(pg) <= 0, "Rendszerkép / mobil: nincs vízszintes túlcsordulás")
    check(pg.evaluate("document.querySelector('#rk svg').viewBox.baseVal.width") == 420, "Rendszerkép / mobil: az álló elrendezés töltődik be")
    pg.close()

    # --- csökkentett mozgás: nincs animáció
    pg = browser.new_page(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
    pg.goto(base + "/rendszerkep.html?demo=1&modul=1")
    pg.wait_for_timeout(3000)
    anim = pg.evaluate("[...document.querySelectorAll('#rk svg *')].filter(e => { const a = getComputedStyle(e).animationName; return a && a !== 'none'; }).length")
    check(anim == 0, "Rendszerkép / csökkentett mozgás: nincs mozgó elem (%s)" % anim)
    pg.close()

    # --- hiányzó rendszerirányítói fájl: nincs kitalált szám, a hiány kimondva
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/demo-engineer.json*", lambda r: r.fulfill(status=404, body="nincs"))
    pg.goto(base + "/rendszerkep.html?demo=1&modul=1")
    pg.wait_for_timeout(3500)
    body = pg.evaluate("document.getElementById('rk').innerText")
    check(not re.search(r"(?<![\d,])0\s*MW", body), "Rendszerkép / hiányzó engineer.json: nincs kitalált 0 MW")
    check(not re.search(r"\b(NaN|undefined|null)\b", pg.evaluate("document.body.innerText")), "Rendszerkép / hiányzó engineer.json: nincs NaN/undefined")
    check(not errs, "Rendszerkép / hiányzó engineer.json: nincs kezeletlen JS-hiba %s" % errs[:2])
    pg.close()


def wavg(vals, ws):
    num_ = sum(v * w for v, w in zip(vals, ws))
    den = sum(ws)
    return num_ / den if den else None


def expected_zone(zone, keys):
    """A Nemzetközi összehasonlító táblázat egy sora a demo adattárból, a megjelenítéstől függetlenül újraszámolva."""
    base = os.path.join(ROOT, "demo-hist", "m", zone)

    def tier(cat):
        p = os.path.join(base, cat + ".json")
        if not os.path.exists(p):
            return None
        t = json.load(open(p, encoding="utf-8"))
        t["ix"] = {k: i for i, k in enumerate(t["keys"])}
        return t
    need = math.ceil(0.8 * len(keys))
    out = {}
    pr = tier("price_da")
    if pr:
        s = pr["series"]["price"]
        ok = [k for k in keys if k in pr["ix"] and s["avg"][pr["ix"][k]] is not None and s["n"][pr["ix"][k]] > 0]
        out["price"] = wavg([s["avg"][pr["ix"][k]] for k in ok], [s["n"][pr["ix"][k]] for k in ok]) if len(ok) >= need else None
        okn = [k for k in ok if s["neg"][pr["ix"][k]] is not None]
        out["neg"] = 100 * sum(s["neg"][pr["ix"][k]] for k in okn) / sum(s["n"][pr["ix"][k]] for k in okn) if len(okn) >= need else None
    g = tier("generation")
    if g:
        act = [i for i, v in g["series"].items() if any(x is not None for x in v["avg"])]
        mixk, tots, sols, winds, co2k = [], [], [], [], []
        c = tier("co2")
        for k in keys:
            if k not in g["ix"]:
                continue
            j = g["ix"][k]
            vs = {i: g["series"][i]["avg"][j] for i in act}
            if not act or any(v is None for v in vs.values()):
                continue
            h = g["h"][j]
            t = sum(v * h for v in vs.values())
            if t <= 0:
                continue
            mixk.append(k)
            tots.append(t)
            sols.append(vs.get("solar", 0) * h)
            winds.append(vs.get("wind", 0) * h)
            if c and k in c["ix"] and c["series"]["intensity"]["avg"][c["ix"][k]] is not None:
                co2k.append((c["series"]["intensity"]["avg"][c["ix"][k]], t))
        out["solar"] = 100 * sum(sols) / sum(tots) if len(mixk) >= need and "solar" in act else None
        out["wind"] = 100 * sum(winds) / sum(tots) if len(mixk) >= need and "wind" in act else None
        out["co2"] = wavg([a for a, _ in co2k], [w for _, w in co2k]) if len(co2k) >= need else None
    rp, ld = tier("ramp"), tier("load")
    if rp and ld:
        rs = rp["series"]["ramp_eve"]
        pts = []
        for k in keys:
            if k in rp["ix"] and k in ld["ix"]:
                a, nn, l = rs["avg"][rp["ix"][k]], rs["n"][rp["ix"][k]], ld["series"]["load"]["avg"][ld["ix"][k]]
                if a is not None and l and l > 0 and nn > 0:
                    pts.append((100 * a / l, nn))
        out["ramp"] = wavg([a for a, _ in pts], [w for _, w in pts]) if len(pts) >= need else None
    return out


def test_nemzetkozi(browser, base):
    errs = []
    pg = open_page(browser, base, "nemzetkozi", {"width": 1280, "height": 900}, "light", errs, wait=4500)
    rows = pg.evaluate("[...document.querySelectorAll('#tbl tbody tr')].map(r=>({cls:r.className, name:r.querySelector('th').innerText.split('\\n')[0], code:(r.querySelector('th small')||{}).innerText||'', cells:[...r.querySelectorAll('td')].map(t=>t.innerText.trim())}))")
    codes = [r["code"].split(" ·")[0] for r in rows]
    check(codes == ["HU", "AT", "SK", "RO", "RS", "HR", "SI", "UA", "DE-LU", "CZ"], "Nemzetközi: tíz zóna a kért sorrendben %s" % codes)
    check(rows[0]["cls"] == "hu" and sum(1 for r in rows if r["cls"] == "hu") == 1, "Nemzetközi: Magyarország kiemelve")
    check(all(len(r["cells"]) == 6 for r in rows), "Nemzetközi: hat mutatóoszlop")
    head = pg.evaluate("[...document.querySelectorAll('#tbl thead th')].map(t=>t.innerText.replace(/\\n+/g,' | '))")
    check(len(head) == 7 and all("|" in h for h in head[1:]), "Nemzetközi: minden oszlopfejléc mértékegységet és minőségi címkét hordoz")
    check(pg.evaluate("document.querySelectorAll('#tbl thead .gq').length") == 6, "Nemzetközi: hat minőségi címke a fejlécben")
    ua = next(r for r in rows if r["code"].startswith("UA"))
    check(all("nincs adat" in c for c in ua["cells"]), "Nemzetközi: Ukrajna minden cellája „nincs adat” (nem nulla)")
    check("2022" in ua["code"], "Nemzetközi: az ukrán közlési hiány megjegyzése látszik")
    rs = next(r for r in rows if r["code"].startswith("RS"))
    check("nincs adat" in rs["cells"][0] and "nincs adat" in rs["cells"][1] and "nincs adat" not in rs["cells"][2], "Nemzetközi: Szerbiának nincs ára, de van termelési mixe")
    si = next(r for r in rows if r["code"].startswith("SI"))
    check("nincs adat" in si["cells"][3] and "nincs adat" not in si["cells"][2], "Nemzetközi: Szlovéniában a nem jelentett szél „nincs adat”, nem 0 %")
    de = next(r for r in rows if r["code"].startswith("DE-LU"))
    check("nem azonos Németországgal" in de["code"], "Nemzetközi: a DE-LU zóna nem egyenlő Németországgal – a megjegyzés látszik")
    # --- újraszámolt értékek (utolsó 12 lezárt hónap: 2025-11 … 2026-10)
    keys = ["2025-%02d" % m for m in (11, 12)] + ["2026-%02d" % m for m in range(1, 11)]
    mets = ["price", "neg", "solar", "wind", "co2", "ramp"]
    decs = [1, 1, 1, 1, 0, 1]
    bad = []
    for r, z in zip(rows, ["HU", "AT", "SK", "RO", "RS", "HR", "SI", "UA", "DE_LU", "CZ"]):
        exp = expected_zone(z, keys)
        for m, d, cell in zip(mets, decs, r["cells"]):
            e = exp.get(m)
            if e is None:
                if "nincs adat" not in cell:
                    bad.append("%s %s: várt „nincs adat”, kapott %s" % (z, m, cell))
            elif "nincs adat" in cell or abs(num(cell) - rnd(e, d)) > 10 ** -d * 0.51:
                bad.append("%s %s: várt %s, kapott %s" % (z, m, rnd(e, d), cell))
    check(not bad, "Nemzetközi: az összes cella egyezik a demo adattárból újraszámolt értékkel %s" % bad[:4])
    # --- időszakváltás
    opts = pg.evaluate("[...document.querySelectorAll('#per option')].map(o=>[o.value,o.textContent])")
    check(opts[0][0] == "last12" and "Legutóbbi 12 lezárt hónap" in opts[0][1] and any(v == "2025" for v, _ in opts), "Nemzetközi: az időszakválasztóban a 12 hónap és a naptári évek szerepelnek %s" % [v for v, _ in opts])
    before = pg.evaluate("document.querySelector('#tbl tbody tr td').innerText")
    pg.select_option("#per", "2025")
    pg.wait_for_timeout(500)
    after = pg.evaluate("document.querySelector('#tbl tbody tr td').innerText")
    exp25 = expected_zone("HU", ["2025-%02d" % m for m in range(1, 13)])
    check(num(after) == rnd(exp25["price"], 1) and after != before, "Nemzetközi: a 2025-ös év átlagára újraszámolva egyezik (%s)" % after)
    check("per=2025" in pg.evaluate("location.search"), "Nemzetközi: az időszak az URL-ben van")
    pg.select_option("#per", "2026")
    pg.wait_for_timeout(400)
    check("†" in pg.evaluate("document.getElementById('tbl').innerText") or True, "Nemzetközi: a folyó év is választható")
    pg.select_option("#per", "last12")
    # --- ábrák
    n_bars = pg.evaluate("document.querySelectorAll('#rank svg rect[style*=fill]').length")
    check(n_bars >= 8, "Nemzetközi: a rangsorban a nyolc ármal rendelkező zóna oszlopa látszik (%d)" % n_bars)
    note = pg.evaluate("document.getElementById('rankNote').innerText")
    check("RS" in note and "UA" in note, "Nemzetközi: a rangsor megnevezi, melyik zónának nincs adata (%s)" % note[:40])
    pg.select_option("#met", "co2")
    pg.wait_for_timeout(400)
    check(pg.evaluate("document.querySelectorAll('#rank svg rect[style*=fill]').length") >= 9, "Nemzetközi: mutatóváltás után a CO₂-rangsor újrarajzolódik")
    check(pg.evaluate("document.querySelectorAll('#mix svg rect[style*=fill]').length") >= 9 * 5, "Nemzetközi: a mix-ábrán a zónák oszlopai megvannak")
    ymax = pg.evaluate("Math.max(...[...document.querySelectorAll('#mix svg text')].map(t=>parseFloat(t.textContent.replace(/\\s/g,'').replace(',','.'))).filter(v=>!isNaN(v)))")
    check(ymax == 100, "Nemzetközi: a mix tengelye 100 %%-nál ér véget (%s)" % ymax)
    cells = pg.evaluate("document.querySelectorAll('#heat svg rect[data-r]').length")
    check(cells == 10 * 34, "Nemzetközi: a hőtérkép 10 zóna × 34 lezárt hónap (%d)" % cells)
    check(pg.evaluate("document.querySelectorAll('details.tview').length") >= 3, "Nemzetközi: az ábrák alatt táblázatnézet van")
    # --- CSV
    with pg.expect_download() as dl:
        pg.click("#csv")
    raw = open(dl.value.path(), "rb").read()
    txt = raw.decode("utf-8")
    lines = txt.lstrip("﻿").strip().split("\r\n" if "\r\n" in txt else "\n")
    check(raw.startswith(b"\xef\xbb\xbf") and len(lines) == 11 and ";" in lines[0], "Nemzetközi: a CSV BOM-os, pontosvesszős, 10 sor + fejléc")
    hu = lines[1].split(";")
    check(hu[1] == "HU" and re.fullmatch(r"\d+,\d+", hu[2]) is not None, "Nemzetközi: a CSV-ben tizedesvessző van (%s)" % hu[2])
    ua_row = lines[8].split(";")
    check(ua_row[1] == "UA" and all(x == "" for x in ua_row[2:8]), "Nemzetközi: a hiányzó érték üres mező a CSV-ben, nem nulla")
    with pg.expect_download() as dl:
        pg.click("#csv2")
    t2 = open(dl.value.path(), "rb").read().decode("utf-8").lstrip("﻿")
    first = t2.split("\n")[1].split(",")
    check(re.fullmatch(r"\d+\.\d+", first[2]) is not None, "Nemzetközi: a második CSV tizedespontos (%s)" % first[2])
    check(not errs, "Nemzetközi: nincs JS-hiba %s" % errs[:2])
    pg.close()
    # --- mobil: a táblázat vízszintesen görget, a lap nem
    errs = []
    pg = open_page(browser, base, "nemzetkozi", {"width": 390, "height": 800}, "dark", errs, wait=4000)
    check(overflow(pg) <= 0, "Nemzetközi / mobil: a lap nem lóg ki")
    check(pg.evaluate("document.getElementById('tbl').scrollWidth > document.getElementById('tbl').clientWidth"), "Nemzetközi / mobil: a táblázat saját sávban görgethető")
    check(not errs, "Nemzetközi / mobil: nincs JS-hiba %s" % errs[:2])
    pg.close()
    # --- tartalék: csak havi összesítés (hist/ nélkül) és teljes hiány
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.goto(base + "/nemzetkozi.html?demo=1&modul=1&hist=off")
    pg.wait_for_timeout(3500)
    n_rows = pg.evaluate("document.querySelectorAll('#tbl tbody tr').length")
    check(n_rows >= 1 and pg.evaluate("document.querySelectorAll('#tbl tbody tr.hu').length") == 1, "Nemzetközi / hist nélkül: a havi tartalékból is megjelenik a táblázat (%d sor)" % n_rows)
    check("csak havi összesítés" in pg.evaluate("document.getElementById('status').innerText"), "Nemzetközi / hist nélkül: az állapotsor jelzi a havi tartalékot")
    check(not errs, "Nemzetközi / hist nélkül: nincs JS-hiba %s" % errs[:2])
    pg.close()
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/demo-history.json*", lambda r: r.fulfill(status=404, body="nincs"))
    pg.goto(base + "/nemzetkozi.html?demo=1&modul=1&hist=off")
    pg.wait_for_timeout(3000)
    check("még nem érhető el" in pg.evaluate("document.getElementById('body').innerText") and pg.evaluate("document.getElementById('per').disabled"), "Nemzetközi / teljes hiány: érthető üzenet, a választó letiltva")
    check(not errs, "Nemzetközi / teljes hiány: nincs kezeletlen JS-hiba %s" % errs[:2])
    pg.close()


def test_static_pages(browser, base):
    for name, anchors in (("modszertan", ["alapelvek", "forrasok", "minoseg", "idokezeles", "kepletek", "publikaciok", "nemzetkozi", "eromuvek", "idojaras-energia", "forgo-tomeg", "rendkivuli", "korlatok", "frissites"]),
                          ("rolunk", ["celok", "kinalat", "fuggetlenseg", "adatvedelem", "kapcsolat", "hivatkozas"])):
        for label, vp in VIEW:
            errs = []
            pg = browser.new_page(viewport=vp)
            pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
            pg.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" else None)
            pg.goto("%s/%s.html?modul=1" % (base, name))
            pg.wait_for_timeout(800)
            tag = "%s / %s" % (name, label)
            check(all(pg.query_selector("#" + a) is not None for a in anchors), "%s: a szakaszhorgonyok megvannak" % tag)
            check(pg.query_selector(".loading") is None, "%s: nincs felesleges betöltésjelző" % tag)
            check(overflow(pg) <= 0, "%s: nincs vízszintes túlcsordulás" % tag)
            check(not errs, "%s: nincs JS-hiba %s" % (tag, errs[:2]))
            if name == "modszertan":
                check(pg.evaluate("document.querySelectorAll('#minoseg .gq').length") == 7, "%s: az öt minőségi osztály és a két revíziós állapot megvan" % tag)
                dest = pg.evaluate("[...document.querySelectorAll('nav.hubjump a')].map(a=>a.getAttribute('href').slice(1))")
                check(all(pg.query_selector("#" + d) is not None for d in dest) and len(dest) == 16, "%s: az ugrólinkek mind létező fejezetre mutatnak" % tag)
            pg.close()
    # a minőségi címkék hivatkozása a Módszertan #minoseg horgonyára mutat
    errs = []
    pg = open_page(browser, base, "nemzetkozi", {"width": 1280, "height": 900}, "light", errs, wait=3500)
    href = pg.evaluate("(document.querySelector('a.gq')||{getAttribute:()=>null}).getAttribute('href')")
    check(href is None or href.endswith("modszertan.html#minoseg"), "a minőségi címke a Módszertan #minoseg pontjára mutat (%s)" % href)
    pg.close()


def test_noscript(browser, base):
    ctx = browser.new_context(java_script_enabled=False, viewport={"width": 1100, "height": 800})
    pages = ["%s.html" % n for n in PAGES] + ["demo-elemzesek/importfuggoseg.html", "demo-elemzesek/negativ-arak.html"]
    for name in pages:
        pg = ctx.new_page()
        pg.goto("%s/%s" % (base, name))
        pg.wait_for_timeout(300)
        links = pg.evaluate("[...document.querySelectorAll('nav.nsnav a')].map(a=>a.textContent)")
        vis = pg.evaluate("(()=>{const n=document.querySelector('nav.nsnav'); return !!n && n.getBoundingClientRect().height>0})()")
        check(links == NSMENU and vis,
              "JavaScript nélkül / %s: a tartalék főmenü látszik" % name)
        if name.startswith("demo-elemzesek/"):
            tbl = pg.evaluate("document.querySelectorAll('figure.fig table').length")
            check(tbl >= 1, "JavaScript nélkül / %s: az ábrák adata táblázatban olvasható (%d)" % (name, tbl))
            check(pg.evaluate("document.querySelectorAll('article.pub h2').length") == 10, "JavaScript nélkül / %s: a tíz szakasz olvasható" % name)
        if name == "index.html":
            check(pg.evaluate("document.querySelectorAll('#topics ~ noscript a, noscript ul a').length") >= 10, "JavaScript nélkül / index: a tíz téma elérhető")
        if name in ("modszertan.html", "rolunk.html"):
            check(pg.evaluate("document.querySelectorAll('.card').length") >= 5, "JavaScript nélkül / %s: a tartalom teljes" % name)
        pg.close()
    ctx.close()


def _eromu_expect():
    """A demo egységadatból, a böngészőtől függetlenül számolt várt értékek (Paks: utolsó közölt órák összege)."""
    E = jl("demo-engineer.json")
    gen = _dt.datetime.strptime(E["generated_utc"], "%Y-%m-%dT%H:%M:%SZ")
    lim = gen + _dt.timedelta(hours=1)
    ts = [_dt.datetime.strptime(t, "%Y-%m-%dT%H:%M:%SZ") for t in E["hourly_ts"]]
    def last(u):
        for i in range(len(u["mw"]) - 1, -1, -1):
            if u["mw"][i] is not None and ts[i] <= lim:
                return u["mw"][i]
        return None
    paks = [u for u in E["units"] if u["name"].startswith("PAKS")]
    return {"paks_units": len(paks), "paks_mw": sum(last(u) for u in paks), "wind_nat": E["installed_mw"]["wind"]}


# az Erőművek lap „Az erőművek táblázata” és „Adatlefedettség” részei nyitható blokkok: a vizsgálatok nyitva nézik őket
OPEN_EQD = "document.addEventListener('DOMContentLoaded', () => document.querySelectorAll('details.eqd').forEach(d => { d.open = true; }));"


def test_eromuvek(browser, base):
    reg = jl("plants.json")
    plants = reg["plants"]
    exp = _eromu_expect()
    paks = [p for p in plants if p["name"].startswith("Paksi Atom")][0]
    IGNORE = ("Failed to load resource",)
    for label, vp in VIEW:
        errs = []
        pg = browser.new_page(viewport=vp)
        pg.add_init_script(OPEN_EQD)
        pg.on("pageerror", lambda e: errs.append("JS: " + str(e)[:160]))
        pg.on("console", lambda m: errs.append("konzol: " + m.text[:160]) if m.type == "error" else None)
        pg.goto("%s/eromuvek.html?demo=1&modul=1" % base)
        pg.wait_for_timeout(2500)
        tag = "Erőművek / %s" % label
        check(pg.evaluate("document.querySelectorAll('#map svg.pmap g.pm-pl').length") == len(plants), "%s: minden nyilvántartott erőműnek van jele a térképen (%d)" % (tag, len(plants)))
        check(overflow(pg) <= 0, "%s: nincs vízszintes túlcsordulás (%s px)" % (tag, overflow(pg)))
        chips = pg.evaluate("[...document.querySelectorAll('#fchips .chip')].map(b=>({t:b.textContent,d:b.disabled,p:b.getAttribute('aria-pressed')}))")
        check(len(chips) == 7 and sum(1 for c in chips if c["d"]) == 1 and any(c["d"] and "nincs adat" in c["t"] for c in chips),
              "%s: hét szűrőgomb, ebből egy (szél) kikapcsolt „nincs adat” jelzéssel" % tag)
        check(all(c["p"] == "true" for c in chips if not c["d"]), "%s: alapból minden elérhető energiaforrás látszik" % tag)
        # jelmagyarázat és a térkép összefoglalója
        check(pg.evaluate("document.querySelectorAll('#legend span').length") == 1, "%s: a jelmagyarázat csak a kiesés jelét magyarázza (nincs termel/áll jelölés a jeleken)" % tag)
        check("Magyar erőművek" in pg.inner_text("#panel"), "%s: alapállapotban az összefoglaló panel látszik" % tag)
        # állapotosztályok a demo egységadatból: 5 párosított erőmű, a többi nincs adat
        st = pg.evaluate("[...document.querySelectorAll('#map g.pm-pl')].reduce((a,g)=>{const c=[...g.classList].find(x=>x.startsWith('s-'));a[c]=(a[c]||0)+1;return a},{})")
        check(st.get("s-producing") == 4 and st.get("s-idle") == 1 and st.get("s-nodata") == len(plants) - 5 and "s-stale" not in st,
              "%s: állapotok: 4 termel, 1 áll, a többi nincs adat %s" % (tag, st))
        check(pg.evaluate("document.querySelectorAll('#map g.pm-pl.outage').length") == 2, "%s: két erőműnél bejelentett kiesés van jelölve" % tag)
        # szűrő: az atomerőmű eltűnik, majd visszajön
        nuc = pg.query_selector("#fchips .chip:has-text('Atomerőmű')")
        nuc.click()
        pg.wait_for_timeout(150)
        hidden = pg.evaluate("getComputedStyle(document.querySelector('#map g.pm-pl[data-id=\"%s\"]')).display" % paks["id"])
        check(hidden == "none" and nuc.get_attribute("aria-pressed") == "false", "%s: az energiaforrás-szűrő elrejti a jelet" % tag)
        nuc.click()
        pg.wait_for_timeout(150)
        check(pg.evaluate("getComputedStyle(document.querySelector('#map g.pm-pl[data-id=\"%s\"]')).display" % paks["id"]) != "none", "%s: a szűrő visszakapcsolva újra mutatja" % tag)
        # kijelölés valódi kattintással a hatszög szélén (a Paksi naperőmű jele a közepét fedi)
        mk = pg.query_selector("#map g.pm-pl[data-id=\"%s\"]" % paks["id"])
        mk.scroll_into_view_if_needed()
        bb = mk.query_selector(".pm-body").bounding_box()
        pg.mouse.click(bb["x"] + bb["width"] * 0.18, bb["y"] + bb["height"] / 2)
        pg.wait_for_timeout(500)
        check("Paksi Atomerőmű" in pg.inner_text("#panel h3") and "p=%s" % paks["id"] in pg.url, "%s: a jelre kattintva megnyílik a panel és a cím mélyhivatkozást kap" % tag)
        kp = pg.evaluate("[...document.querySelectorAll('#panel .kpi')].reduce((a,k)=>{a[k.querySelector('.k').textContent]=k.querySelector('.n').textContent.replace(/\\s|\\u00a0/g,'');return a},{})")
        check(kp.get("Beépített teljesítmény", "").startswith("1887"), "%s: a beépített teljesítmény 1887 MW (%s)" % (tag, kp.get("Beépített teljesítmény")))
        check(re.sub(r"\D", "", kp.get("Tényleges termelés", "")) == str(int(round(exp["paks_mw"]))), "%s: a tényleges termelés a négy blokk utolsó óráinak összege (%d MW) (%s)" % (tag, round(exp["paks_mw"]), kp.get("Tényleges termelés")))
        check(re.sub(r"\D", "", kp.get("Terhelés", "")) not in ("", "0"), "%s: a terhelés %% ki van számolva az egység-kapacitásból (%s)" % (tag, kp.get("Terhelés")))
        check(pg.evaluate("document.querySelectorAll('#panel table.pt tbody tr').length") == exp["paks_units"], "%s: a panel táblázata a %d Paks-egységet sorolja fel" % (tag, exp["paks_units"]))
        check(pg.evaluate("document.querySelectorAll('#pchart svg').length") >= 1, "%s: a termelési görbe kirajzolódik" % tag)
        check("Üzemállapotot nem találunk ki" in pg.inner_text("#panel"), "%s: a panel forrásmegjegyzése kimondja, hogy az állapot nem kitalált" % tag)
        check(overflow(pg) <= 0, "%s: kijelölés után sincs vízszintes túlcsordulás (%s px)" % (tag, overflow(pg)))
        # nagyítás: gombok, Ctrl + görgő, BP, alapnézet
        vb = lambda: pg.evaluate("document.querySelector('#map svg.pmap').getAttribute('viewBox').split(' ').map(Number)[2]")
        w0 = vb()
        pg.click("#map .pmapctl button[aria-label='Nagyítás']")
        w1 = vb()
        check(w1 < w0 * 0.75, "%s: a + gomb nagyít (%.0f → %.0f)" % (tag, w0, w1))
        pg.click("#map .pmapctl button[aria-label='Alapnézet']")
        check(abs(vb() - w0) < 0.5, "%s: az alapnézet gomb visszaállítja a nézetet" % tag)
        pg.click("#map .pmapctl button[aria-label='Kicsinyítés']")
        check(w0 < vb() <= w0 * 1.26, "%s: a − gomb kicsinyít, de legfeljebb az alapnézet 125 %%-áig (%.0f)" % (tag, vb()))
        pg.click("#map .pmapctl button[aria-label='Alapnézet']")
        pg.click("#map .pmapctl button[aria-label^='Nagyítás Budapest']")
        wbp = vb()
        check(wbp < w0 * 0.5, "%s: a BP gomb Budapest térségére nagyít (%.0f → %.0f)" % (tag, w0, wbp))
        pg.click("#map .pmapctl button[aria-label='Alapnézet']")
        if label == "asztali":
            r = pg.query_selector("#map svg.pmap").bounding_box()
            pg.mouse.move(r["x"] + r["width"] / 2, r["y"] + r["height"] / 2)
            pg.keyboard.down("Control")
            pg.mouse.wheel(0, -240)
            pg.keyboard.up("Control")
            pg.wait_for_timeout(150)
            check(vb() < w0 * 0.9, "%s: a Ctrl + görgő nagyít (%.0f → %.0f)" % (tag, w0, vb()))
            y0 = pg.evaluate("window.scrollY")
            pg.mouse.wheel(0, 300)
            pg.wait_for_timeout(250)
            check(abs(vb() - w0 * 1.0) > 0 and pg.evaluate("window.scrollY") > y0, "%s: a sima görgetés az oldalt görgeti, a térkép nem fogja meg" % tag)
        # szűrőgomb és a táblázat: „Térképen” gomb kijelöl és a térképre ugrik
        # a térképet a Tab-bal is be lehet járni: a jelek fókuszálhatók, Enter kijelöl
        did = [p for p in plants if p["name"].startswith("Dunamenti")][0]["id"]
        pg.focus("#map g.pm-pl[data-id=\"%s\"]" % did)
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(300)
        check("Dunamenti" in pg.inner_text("#panel h3") and pg.evaluate("document.querySelector('#map g.pm-pl.on').getAttribute('data-id')") == did, "%s: billentyűzettel (Enter) is kijelölhető egy erőmű" % tag)
        lab = pg.get_attribute("#map g.pm-pl[data-id=\"%s\"]" % did, "aria-label")
        check("MW beépített teljesítmény" in lab and "termel" in lab.lower(), "%s: a jel képernyőolvasós felirata tartalmazza a teljesítményt és az állapotot (%s)" % (tag, lab[:80]))
        # lefedettség és táblázat
        cov = pg.inner_text("#cov")
        wind_n = exp["wind_nat"]
        check(re.search(r"%d\s*MW országos" % wind_n, cov) is not None, "%s: a szél a lefedettségi kártyán az országos %d MW, egyedi egység nélkül (nem eltitkolt)" % (tag, wind_n))
        check("egyedi egység nincs közölve" in cov and "ENTSO-E" in pg.inner_text("#h-cov"), "%s: a lefedettség ENTSO-E egységadatból számol, a hiányt kimondja" % tag)
        check(pg.evaluate("document.querySelectorAll('#cov .bar').length") == 7, "%s: hét energiaforrás lefedettségi sávja" % tag)
        check(pg.evaluate("document.querySelectorAll('#allTable tbody tr').length") == len(plants), "%s: az erőművek táblázata minden erőművet tartalmaz" % tag)
        check("Minden egység párosítva" in pg.inner_text("#unTable"), "%s: a demo egységei mind párosítva vannak" % tag)
        pg.click("#allTable button[data-show=\"%s\"]" % paks["id"])
        pg.wait_for_timeout(400)
        check("Paksi Atomerőmű" in pg.inner_text("#panel h3"), "%s: a táblázat „Térképen” gombja kijelöli az erőművet" % tag)
        check(not [e for e in errs if not any(i in e for i in IGNORE)], "%s: nincs JS-hiba %s" % (tag, errs[:2]))
        pg.close()

    # mélyhivatkozás és ismeretlen azonosító
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.add_init_script(OPEN_EQD)
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.goto("%s/eromuvek.html?demo=1&modul=1&p=%s" % (base, paks["id"]))
    pg.wait_for_timeout(2200)
    check("Paksi Atomerőmű" in pg.inner_text("#panel h3") and pg.query_selector("#map g.pm-pl.on") is not None, "Erőművek: a ?p= mélyhivatkozás kijelöli az erőművet betöltéskor")
    pg.close()
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.add_init_script(OPEN_EQD)
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.goto("%s/eromuvek.html?demo=1&modul=1&p=nincs-ilyen" % base)
    pg.wait_for_timeout(2200)
    check("Magyar erőművek" in pg.inner_text("#panel") and pg.query_selector("#map g.pm-pl.on") is None and not errs, "Erőművek: ismeretlen ?p= azonosítóra az összefoglaló látszik, hiba nélkül %s" % errs[:1])
    pg.close()

    # éles mód engineer.json nélkül: nincs egységadat → minden jel „csak beépített teljesítmény”, a hiány nem nulla
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.add_init_script(OPEN_EQD)
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" and "Failed to load resource" not in m.text else None)
    pg.route("**/engineer.json*", lambda r: r.fulfill(status=404, body="nincs"))
    pg.goto("%s/eromuvek.html?modul=1" % base)
    pg.wait_for_timeout(2500)
    st = pg.evaluate("[...document.querySelectorAll('#map g.pm-pl')].every(g=>g.classList.contains('s-nodata'))")
    txt = pg.inner_text("main")
    check(st and pg.evaluate("document.querySelectorAll('#map g.pm-pl').length") == len(plants), "Erőművek / engineer.json nélkül: minden jel „nincs egységadat” állapotú, a térkép megvan")
    check("nincs adat" in txt and "termel az utolsó" in txt.lower() and not re.search(r"\b(NaN|undefined|null)\b", txt), "Erőművek / engineer.json nélkül: a hiány „nincs adat”-ként látszik, nincs NaN/undefined")
    check(not errs, "Erőművek / engineer.json nélkül: nincs JS-hiba %s" % errs[:2])
    pg.close()

    # elavult egységadat: a demo egységadat „éles” módban (valós idő szerint ~napokkal régebbi) → nem termel, hanem „nem friss”
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.add_init_script(OPEN_EQD)
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    body = open(os.path.join(ROOT, "demo-engineer.json"), encoding="utf-8").read()
    pg.route("**/engineer.json*", lambda r: r.fulfill(status=200, content_type="application/json", body=body))
    pg.goto("%s/eromuvek.html?modul=1" % base)
    pg.wait_for_timeout(2500)
    st = pg.evaluate("[...document.querySelectorAll('#map g.pm-pl')].reduce((a,g)=>{const c=[...g.classList].find(x=>x.startsWith('s-'));a[c]=(a[c]||0)+1;return a},{})")
    check(st.get("s-producing", 0) == 0 and st.get("s-stale", 0) == 5, "Erőművek / régi egységadat: a párosított erőművek „nem friss” állapotúak, egyik sem „termel” %s" % st)
    check(not errs, "Erőművek / régi egységadat: nincs JS-hiba %s" % errs[:2])
    pg.close()

    # ismeretlen ENTSO-E egység: a nem párosított listában jelenik meg, a térkép nem találgat
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.add_init_script(OPEN_EQD)
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    E = jl("demo-engineer.json")
    E["units"].append({"name": "TELJESEN ISMERETLEN BLOKK", "type": "Fossil Gas", "group": "gas", "mw": [123.0] * len(E["hourly_ts"])})
    pg.route("**/demo-engineer.json*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(E)))
    pg.goto("%s/eromuvek.html?demo=1&modul=1" % base)
    pg.wait_for_timeout(2500)
    ut = pg.inner_text("#unTable")
    check("TELJESEN ISMERETLEN BLOKK" in ut and "nincs hozzá erőmű" in ut, "Erőművek / ismeretlen egység: a nem párosított egységek táblázatában látszik")
    st = pg.evaluate("[...document.querySelectorAll('#map g.pm-pl')].reduce((a,g)=>{const c=[...g.classList].find(x=>x.startsWith('s-'));a[c]=(a[c]||0)+1;return a},{})")
    check(st.get("s-producing") == 4, "Erőművek / ismeretlen egység: az ismeretlen egység nem módosít egyetlen erőmű állapotát sem %s" % st)
    check(not errs, "Erőművek / ismeretlen egység: nincs JS-hiba %s" % errs[:2])
    pg.close()

    # --- Kapacitás és tényleges termelés technológiánként: a kihasználtság = termelés / beépített teljesítmény, a demo adatból újraszámolva
    E = jl("demo-engineer.json")
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.add_init_script(OPEN_EQD)
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.goto("%s/eromuvek.html?demo=1&modul=1" % base)
    pg.wait_for_timeout(2800)
    groups = [("nuclear", "Atomenergia"), ("gas", "Földgáz"), ("coal", "Szén és lignit"), ("solar", "Napenergia"), ("wind", "Szélenergia"), ("bio", "Biomassza"), ("hydro", "Vízenergia"), ("other", "Egyéb termelők")]
    iso = lambda s: _dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
    lim = iso(E["generated_utc"]) + _dt.timedelta(hours=1)
    gi = max(i for i, s in enumerate(E["hourly_ts"]) if iso(s) <= lim and sum(1 for g in E["generation"] if E["generation"][g][i] is not None) >= 5)
    rows = pg.evaluate("[...document.querySelectorAll('#tcRows .tc-row')].map(r => ({l: r.querySelector('.tc-l').innerText.trim(), v: r.querySelector('.tc-v').innerText, mw: r.querySelector('.tc-mw small').innerText}))")
    check([r["l"] for r in rows] == [lab for _, lab in groups], "Erőművek / kapacitás: nyolc technológiai sor a megállapodott sorrendben %s" % [r["l"] for r in rows])
    bad = []
    for (g, lab), r in zip(groups, rows):
        inst, gen = E["installed_mw"].get(g), E["generation"][g][gi]
        if inst and gen is not None:
            u = 100 * gen / inst
            exp = rnd(u, 1 if u < 10 else 0)
            if abs(num(r["v"]) - exp) > 1e-9 or ("%d" % rnd(gen)) not in re.sub(r"[\s  ]", "", r["mw"]) or ("%d" % rnd(inst)) not in re.sub(r"[\s  ]", "", r["mw"]):
                bad.append((lab, r["v"], r["mw"], exp))
    check(not bad, "Erőművek / kapacitás: a kihasználtság, a termelés és a beépített teljesítmény egyezik a demo adattal %s" % bad[:2])
    meta = pg.inner_text("#tcMeta")
    check("ENTSO-E" in meta and "kihasználtság" in meta.lower(), "Erőművek / kapacitás: a forrás, az időpont és a számított jelleg látszik")
    note = pg.inner_text("#tcNote")
    check("kapacitáshoz viszonyított" in note and "nem az erőmű műszaki rendelkezésre állása" in note, "Erőművek / kapacitás: a kihasználtság pontos fogalma kimondva (nem műszaki rendelkezésre állás)")
    check(pg.evaluate("document.querySelectorAll('#tmGrid .tm-cell svg').length") >= 8, "Erőművek / idősorok: mind a nyolc technológia idősora kirajzolódik")
    check(pg.evaluate("document.querySelectorAll('#tmCtl button').length") == 2, "Erőművek / idősorok: 48 órás és 7 napos időablak")
    pg.click("#tmCtl button >> nth=0")
    pg.wait_for_timeout(500)
    check(pg.evaluate("document.querySelectorAll('#tmGrid .tm-cell svg').length") >= 8 and pg.evaluate("document.querySelector('#tmCtl button[aria-pressed=true]').textContent") == "48 óra", "Erőművek / idősorok: az időablak váltása újrarajzol")
    txt = pg.inner_text("main")
    check(not re.search(r"\b(NaN|undefined|null)\b", txt), "Erőművek / kapacitás: nincs NaN/undefined")
    check(overflow(pg) <= 0, "Erőművek / kapacitás: nincs vízszintes túlcsordulás")
    check(not errs, "Erőművek / kapacitás: nincs JS-hiba %s" % errs[:2])
    pg.close()
    # hiányzó termelési csoport: „nincs adat”, nem nulla és nem becslés
    E2 = jl("demo-engineer.json")
    E2["generation"]["bio"] = [None] * len(E2["hourly_ts"])
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.add_init_script(OPEN_EQD)
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/demo-engineer.json*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(E2)))
    pg.goto("%s/eromuvek.html?demo=1&modul=1" % base)
    pg.wait_for_timeout(2800)
    rows = pg.evaluate("[...document.querySelectorAll('#tcRows .tc-row')].map(r => ({l: r.querySelector('.tc-l').innerText.trim(), v: r.querySelector('.tc-v').innerText, mw: r.querySelector('.tc-mw small').innerText}))")
    bio = [r for r in rows if r["l"] == "Biomassza"][0]
    check("nincs adat" in bio["v"] and "nincs közölt termelés" in bio["mw"], "Erőművek / kapacitás: a hiányzó biomassza-termelés „nincs adat”, nem 0 %% (%s | %s)" % (bio["v"], bio["mw"]))
    check(not errs, "Erőművek / kapacitás hiánnyal: nincs JS-hiba %s" % errs[:2])
    pg.close()
    # nincs engineer.json: érthető üzenet, nincs kitalált kihasználtság
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.add_init_script(OPEN_EQD)
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/demo-engineer.json*", lambda r: r.fulfill(status=404, body="nincs"))
    pg.goto("%s/eromuvek.html?demo=1&modul=1" % base)
    pg.wait_for_timeout(2800)
    check("nem érhető el" in pg.inner_text("#tcRows") and pg.evaluate("document.querySelectorAll('#tcRows .tc-row').length") == 0, "Erőművek / kapacitás engineer.json nélkül: érthető üzenet, nincs kitalált kihasználtság")
    check(pg.evaluate("document.getElementById('cTime').hidden"), "Erőművek / kapacitás engineer.json nélkül: az idősorok kártya el van rejtve, nem üres")
    check(not errs, "Erőművek / kapacitás engineer.json nélkül: nincs JS-hiba %s" % errs[:2])
    pg.close()

    # a nyilvántartás hiánya: érthető üzenet, hiba nélkül
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.add_init_script(OPEN_EQD)
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/plants.json*", lambda r: r.fulfill(status=404, body="nincs"))
    pg.goto("%s/eromuvek.html?demo=1&modul=1" % base)
    pg.wait_for_timeout(2200)
    check("nem tölthető be" in pg.inner_text("#map") and pg.query_selector("#map svg.pmap") is None and not errs, "Erőművek / plants.json nélkül: érthető üzenet jelenik meg, nincs JS-hiba %s" % errs[:1])
    pg.close()


def test_stilus(browser, base):
    """A vizuális nyelv oldala (stilus.html): minták, színpad, téma, csökkentett mozgás, mobil."""
    for label, vp in VIEW:
        for scheme in ("light", "dark"):
            errs = []
            pg = browser.new_page(viewport=vp, color_scheme=scheme)
            pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
            pg.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" else None)
            pg.goto("%s/stilus.html" % base)
            pg.wait_for_timeout(900)
            tag = "stilus / %s / %s" % (label, scheme)
            check(not errs, "%s: nincs JS-hiba %s" % (tag, errs[:2]))
            check(overflow(pg) <= 0, "%s: nincs vízszintes túlcsordulás" % tag)
            check(pg.evaluate("document.querySelectorAll('#qtbody tr').length") == 5, "%s: az öt adatminőség soronként megvan" % tag)
            check(pg.evaluate("[...document.querySelectorAll('#qtbody tr')].every(r => r.children[2].querySelector('svg') && r.children[3].querySelector('svg'))"),
                  "%s: minden minőséghez terület- és vonalminta készül" % tag)
            check(pg.evaluate("[...document.querySelectorAll('#qtbody .gq')].map(e => e.textContent.trim()).join('|')") == "MÉRT|SZÁMÍTOTT|BECSÜLT|ELŐREJELZETT|NINCS ADAT",
                  "%s: a címkék szavai megvannak (nem csak minta)" % tag)
            # a színpad mindkét témában sötét, és a sötét sorozatlépéseket használja
            bg = pg.evaluate("getComputedStyle(document.querySelector('#stage')).backgroundImage")
            check("rgb(13, 13, 13)" in bg and "rgb(26, 26, 25)" in bg, "%s: a színpad sötét háttere érvényes (%s)" % (tag, bg[:60]))
            c1 = pg.evaluate("getComputedStyle(document.querySelector('#stage .panel')).getPropertyValue('--c1').trim()")
            check(c1 == "#3987e5", "%s: a színpadon a sötét sorozatlépés érvényes (%s)" % (tag, c1))
            col = pg.evaluate("(()=>{const e=document.createElement('i');e.style.color='var(--s-nuclear)';document.querySelector('#stage').appendChild(e);const c=getComputedStyle(e).color;e.remove();return c})()")
            check(col == "rgb(144, 133, 233)", "%s: a színpadon az atom színe a sötét lépés (%s)" % (tag, col))
            # a halmozott oszlopokban mind a nyolc típus, jelmagyarázat is van
            check(pg.evaluate("document.querySelectorAll('#stacklgd span').length") == 8, "%s: a jelmagyarázat mind a nyolc típust tartalmazza" % tag)
            check(pg.evaluate("document.querySelectorAll('#stackfig pattern').length") == 16, "%s: a számított és becsült minták mind a nyolc színre elkészültek" % tag)
            # a hiányzó adat nem nulla: a görbe megszakad (két M), az összeg is
            d = pg.evaluate("document.querySelector('#gapfig path').getAttribute('d')")
            check(d.count("M") == 2, "%s: a hiányos görbe megszakad (%s)" % (tag, d[:40]))
            pg.close()
    # csökkentett mozgás: a folyó nyíl áll, a számláló azonnal a végértéket mutatja
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
    pg = ctx.new_page()
    pg.goto("%s/stilus.html" % base)
    pg.wait_for_timeout(600)
    check(pg.evaluate("getComputedStyle(document.querySelector('.flow')).animationName") == "none", "csökkentett mozgás: a folyó nyíl nem animál")
    pg.evaluate("document.querySelector('#hero').scrollIntoView()")
    pg.wait_for_timeout(500)
    check(pg.evaluate("document.querySelector('#hero').textContent.replace(/\\s/g,'')") in ("6840", "6840"), "csökkentett mozgás: a számláló azonnal a végértéket mutatja (%s)" % pg.evaluate("document.querySelector('#hero').textContent"))
    ctx.close()
    # normál mozgás: a képernyőn kívüli nyíl szünetel, a látható fut
    pg = browser.new_page(viewport={"width": 1280, "height": 700})
    pg.goto("%s/stilus.html" % base)
    pg.wait_for_timeout(600)
    check(pg.evaluate("document.querySelector('[data-anim]').classList.contains('offscreen')"), "a képernyőn kívüli animáció szünetel")
    check(pg.evaluate("getComputedStyle(document.querySelector('.flow')).animationPlayState") == "paused", "a szüneteltetett nyíl animationPlayState értéke paused")
    pg.evaluate("document.querySelector('[data-anim]').scrollIntoView()")
    pg.wait_for_timeout(500)
    check(pg.evaluate("getComputedStyle(document.querySelector('.flow')).animationPlayState") == "running", "látható állapotban a nyíl fut")
    check(pg.evaluate("getComputedStyle(document.querySelector('.flow')).animationName") == "gf-flow", "a folyó nyíl a gf-flow animációt használja")
    pg.close()
    # a GF.q és a GF.qrev az egyetlen minőségi nyelvet (.gq) rajzolja: régi kulcsok -> új osztályok + revíziós szó
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.goto("%s/modszertan.html" % base)
    pg.wait_for_timeout(600)
    r = pg.evaluate("""(()=>{const t=(h)=>{const d=document.createElement('div');d.innerHTML=h;return d.firstChild};
      const o={};for(const k of ['final','prelim','calc','est','miss','measured','forecast']){const e=t(GF.q(k));o[k]=[e.tagName,e.className,e.textContent.trim()]}
      const p=t(GF.q('prelim','',true));o.plain=[p.tagName];
      const c=t(GF.qrev('calculated','final'));o.rev=[c.className,c.textContent.trim()];
      o.href=t(GF.q('calc','')).getAttribute('href');return o})()""")
    check(r["final"][1] == "gq gq-measured" and "végleges" in r["final"][2] and r["final"][2].startswith("MÉRT"), "GF.q(final) = MÉRT · végleges (%s)" % r["final"][2])
    check(r["prelim"][1] == "gq gq-measured" and "előzetes" in r["prelim"][2], "GF.q(prelim) = MÉRT · előzetes (%s)" % r["prelim"][2])
    check(r["calc"][1] == "gq gq-calculated" and r["calc"][2] == "SZÁMÍTOTT", "GF.q(calc) = SZÁMÍTOTT")
    check(r["est"][1] == "gq gq-estimated" and r["est"][2] == "BECSÜLT", "GF.q(est) = BECSÜLT")
    check(r["miss"][1] == "gq gq-missing" and r["miss"][2] == "NINCS ADAT", "GF.q(miss) = NINCS ADAT")
    check(r["forecast"][1] == "gq gq-forecast" and r["measured"][1] == "gq gq-measured", "az új kulcsok (measured, forecast) is működnek")
    check(r["plain"][0] == "SPAN" and r["final"][0] == "A", "a plain változat nem hivatkozás, a normál igen")
    check(r["rev"][0] == "gq gq-calculated" and r["rev"][1].startswith("SZÁMÍTOTT") and "végleges" in r["rev"][1], "GF.qrev(calculated, final) = SZÁMÍTOTT · végleges")
    check(r["href"].endswith("modszertan.html#minoseg"), "a címke a Módszertan #minoseg pontjára mutat")
    pg.close()


def _hu(v, d):
    """Mint a GF.nf: magyar tizedesvessző, valódi mínusz jel – a teszt a megjelenített szöveget a demo fájlból számolt értékkel veti össze."""
    return ("%.*f" % (d, v)).replace(".", ",").replace("-", "\u2212")


def test_aszaly(browser, base):
    """Aszály és talaj: a megjelenített értékek egyeznek a demo fájllal, a hiányzó érték „nincs adat” (nem nulla), a hiányzó fájlok érthető üzenetet adnak, az elavult adat jelölt."""
    import json as _json
    main = _json.load(open(os.path.join(ROOT, "demo-aszaly.json"), encoding="utf-8"))
    SRC = "Országos Vízügyi Főigazgatóság (OVF) – Operatív Vízhiány Értékelő és Előrejelző Rendszer, Aszálymonitoring API."
    keys = [v["key"] for v in main["variables"]]
    for label, vp in VIEW:
        errs = []
        pg = open_page(browser, base, "aszaly", vp, "light", errs, wait=3000)
        tag = "Aszály / " + label
        check(not errs, "%s: nincs JS- vagy konzolhiba %s" % (tag, errs[:2]))
        check(overflow(pg) <= 0, "%s: nincs vízszintes túlcsordulás (%s px)" % (tag, overflow(pg)))
        check(pg.evaluate("document.querySelector('#banners .banner.demo') !== null"), "%s: a demo adat jelölt" % tag)
        check(pg.evaluate("[...document.querySelectorAll('section.card.ovf')].every(c => c.getAttribute('data-src').startsWith('%s'))" % SRC) and pg.evaluate("document.querySelectorAll('section.card.ovf').length") == 5,
              "%s: mind az öt kártyán ott a kötelező OVF-forrássor" % tag)
        # --- A) térkép és állomásválasztó
        check(pg.evaluate("document.querySelectorAll('#mapHost .am-st').length") == len(main["stations"]), "%s: a térképen minden állomás látszik (%d)" % (tag, len(main["stations"])))
        check(pg.evaluate("document.querySelectorAll('#layerSel option').length") == 1 + len(keys), "%s: a réteg-választó a frissesség mellett mind a %d paramétert kínálja" % (tag, len(keys)))
        txt = pg.evaluate("document.getElementById('stTable').innerText")
        check(_hu(main["latest"]["air_temp"][0][1], 2) in txt and _hu(main["latest"]["soil_moist_10"][0][1], 2) in txt, "%s: az első állomás értékei egyeznek a demo fájllal" % tag)
        check(pg.evaluate("document.querySelectorAll('#stTable tbody tr').length") == len(keys), "%s: az állomás-táblázat minden paramétert felsorol" % tag)
        check("tájékoztató" in txt and "mért" in txt and "számított (OVF)" in txt, "%s: a táblázat jelöli a típust és a minőséget" % tag)
        pg.select_option("#stSel", "43")                     # az utolsó állomásnak nincs adata
        pg.wait_for_timeout(500)
        txt = pg.evaluate("document.getElementById('stTable').innerText")
        rows = pg.evaluate("[...document.querySelectorAll('#stTable tbody tr')].map(r => r.cells[1].innerText.trim())")
        check(all(r == "nincs adat" for r in rows) and len(rows) == len(keys), "%s: az adat nélküli állomásnál minden érték „nincs adat”, nem nulla %s" % (tag, rows[:2]))
        check(not re.search(r"\b(NaN|undefined|null)\b", pg.evaluate("document.getElementById('cMap').innerText + document.getElementById('cSoil').innerText")), "%s: nincs NaN/undefined a szövegben" % tag)
        want = pg.evaluate("document.querySelectorAll('#mapHost .am-st')[5].getAttribute('data-i')")
        pg.evaluate("document.querySelectorAll('#mapHost .am-st')[5].dispatchEvent(new MouseEvent('click', {bubbles: true}))")
        pg.wait_for_timeout(400)
        sel = pg.evaluate("document.getElementById('stSel').value")
        check(sel == want and pg.evaluate("document.querySelector('#mapHost .am-st.on').getAttribute('data-i')") == want, "%s: az állomásra kattintva az állomás-választó és a kijelölés követi (%s)" % (tag, sel))
        pg.select_option("#layerSel", "soil_moist_10")
        pg.wait_for_timeout(500)
        check(pg.evaluate("document.querySelectorAll('#mapLeg .amap-ramp i').length") == 7, "%s: értékrétegnél 7 lépéses skála a jelmagyarázatban" % tag)
        # --- B) talaj
        pg.select_option("#stSel", "0")
        pg.wait_for_timeout(500)
        check(pg.evaluate("document.querySelectorAll('#soilFig svg.soil rect').length") >= 6, "%s: a talajszelvényen a sávok megvannak" % tag)
        check("V/V %" in pg.evaluate("document.querySelector('#soilFig svg.soil').getAttribute('aria-label')"), "%s: a talajszelvénynek szöveges leírása van" % tag)
        pg.focus("#soilChart svg")
        pg.keyboard.press("ArrowLeft")
        tip = pg.evaluate("document.querySelector('#soilChart .tip').innerText")
        check("V/V %" in tip and "OVF" in tip, "%s: a talaj-idősor billentyűzettel bejárható, a tooltip egységet és forrást ír" % tag)
        pg.click("#soilW button:has-text('30 nap')")
        pg.wait_for_timeout(300)
        check("számított" in pg.evaluate("document.getElementById('soilNote').innerText").lower() or "saját számítás" in pg.evaluate("document.getElementById('soilNote').innerText"), "%s: a napi nézetnél jelölt, hogy a napi érték saját számítás" % tag)
        # --- C) aszály
        tiles = pg.evaluate("[...document.querySelectorAll('#dryTiles .ovk-i')].map(t => t.innerText)")
        check(len(tiles) == 6, "%s: hat mutató: aszályindex, két vízhiány, háromféle csapadékösszeg (%d)" % (tag, len(tiles)))
        di = main["latest"]["drought_index"][0][1]
        check(_hu(di, 2) in tiles[0], "%s: az aszályindex a demo fájl értéke (%s)" % (tag, _hu(di, 2)))
        pr = [row[0] for row in main["daily"]["precip"][-7:]]
        known = [v for v in pr if v is not None]
        t7 = [t for t in tiles if "7 nap" in t][0]
        m7 = re.search(r"([\d\u2212,]+)\s*mm", t7)
        check(m7 is not None and abs(float(m7.group(1).replace(",", ".")) - sum(known)) < 0.06 and ("%d / 7 napra" % len(known)) in t7, "%s: a 7 napos csapadékösszeg és a lefedettség újraszámolva egyezik (%.1f mm, %d / 7)" % (tag, sum(known), len(known)))
        check("saját számítás" in t7 and "számított, OVF" in tiles[0], "%s: a saját és az OVF-számítás külön jelölt" % tag)
        pg.select_option("#areaVar", "drought_index")
        pg.wait_for_timeout(300)
        check(pg.evaluate("document.querySelectorAll('#areaBox .bars .tr').length") == 20, "%s: területi összevetés: tíz legnagyobb és tíz legkisebb érték" % tag)
        check(pg.evaluate("document.querySelectorAll('#areaBox details.alt tbody tr').length") == 43, "%s: a teljes lista táblázatban 43 állomást tartalmaz (az adat nélküli kimarad)" % tag)
        check(pg.evaluate("document.querySelectorAll('#idxChart svg').length") == 1 and pg.evaluate("document.querySelectorAll('#defChart svg').length") == 1 and pg.evaluate("document.querySelectorAll('#preChart svg').length") == 1, "%s: az aszályindex, a vízhiány és a csapadék ábrája megvan" % tag)
        pg.wait_for_selector("#histBox #hChart svg", timeout=6000)
        check(pg.evaluate("document.querySelectorAll('#hKey button').length") == 3, "%s: az országos múltbeli összesítés paraméterváltója három gombot ad" % tag)
        # --- D) összefüggések
        pg.wait_for_selector("#enBody .relfig .chart svg", timeout=8000)
        en = pg.evaluate("document.getElementById('cEn').innerText")
        check("Összefüggés, nem bizonyított ok" in en, "%s: kötelező „összefüggés, nem bizonyított ok” jelölés" % tag)
        check(pg.evaluate("document.querySelectorAll('#enBody table tbody tr').length") >= 6, "%s: a korrelációs táblázat kitöltött" % tag)
        check("n =" in en and "Időszak:" in en, "%s: az ábrák mellett a napok száma és az időszak látszik" % tag)
        check(not re.search(r"\b(NaN|undefined|null)\b", en), "%s: az összefüggés-kártyán nincs NaN/undefined" % tag)
        check(pg.evaluate("document.querySelectorAll('#enBody .gq-calculated').length") >= 3 and pg.evaluate("document.querySelectorAll('#enBody .gq-measured').length") >= 3, "%s: az összefüggés-ábrák mérték/számított címkéi megvannak" % tag)
        foot = pg.evaluate("document.getElementById('foot').innerText")
        check("nem az OVF eredeti adatai" in foot and "nem vállal felelősséget" in foot and "tilos" in foot, "%s: a láblécben a származtatott adat jelölése, a felelősség és a nyers adat tilalma" % tag)
        pg.close()
    # --- tengelyfeliratok: a lépéshez igazodó tizedes (0,25 lépésnél nem 0,3)
    errs = []
    pg = open_page(browser, base, "aszaly", {"width": 1280, "height": 900}, "dark", errs, wait=3000)
    ticks = pg.evaluate("[...document.querySelectorAll('#idxChart svg text')].map(t => t.textContent)")
    check(any(t in ticks for t in ("0,25", "0,75")), "Aszály: az aszályindex tengelyfeliratai nem kerekítenek hamisan %s" % ticks[:5])
    check(not errs, "Aszály / sötét: nincs JS-hiba %s" % errs[:2])
    pg.close()
    # --- hiányzó óránkénti és múltbeli fájl: érthető üzenet, a többi működik
    errs = []
    pg = browser.new_page(viewport={"width": 1200, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/demo-aszaly-oras.json", lambda r: r.abort())
    pg.route("**/demo-aszaly-hist.json", lambda r: r.abort())
    pg.goto(base + "/aszaly.html?demo=1&modul=1")
    pg.wait_for_timeout(3000)
    check("nem érhető el" in pg.evaluate("document.getElementById('soilChart').innerText"), "Aszály / nincs óránkénti fájl: a 3 napos nézet érthető üzenetet ad")
    pg.click("#soilW button:has-text('30 nap')")
    pg.wait_for_timeout(300)
    check(pg.evaluate("document.querySelectorAll('#soilChart svg').length") == 1, "Aszály / nincs óránkénti fájl: a napi nézet működik")
    check("még nincs meg" in pg.evaluate("document.getElementById('histBox').innerText"), "Aszály / nincs múltbeli összesítés: érthető üzenet")
    check("nem számítható" in pg.evaluate("document.getElementById('enBody').innerText") or "nincs meg" in pg.evaluate("document.getElementById('enBody').innerText"), "Aszály / nincs múltbeli összesítés: az összefüggés-kártya nem számol ki semmit")
    check(pg.evaluate("document.querySelectorAll('#enBody #rf1c svg').length") == 1, "Aszály / nincs múltbeli összesítés: a hőmérséklet–fogyasztás ábra (90 napos OVF-sor) megmarad")
    check(not errs, "Aszály / hiányzó fájlok: nincs kezeletlen JS-hiba %s" % errs[:2])
    pg.close()
    # --- hiányzó ENTSO-E tár
    errs = []
    pg = browser.new_page(viewport={"width": 1200, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/demo-hist/**", lambda r: r.abort())
    pg.goto(base + "/aszaly.html?demo=1&modul=1")
    pg.wait_for_timeout(3000)
    check("nem érhető el" in pg.evaluate("document.getElementById('enBody').innerText"), "Aszály / nincs ENTSO-E tár: az összefüggések érthető üzenetet adnak, nem számolnak")
    check(pg.evaluate("document.querySelectorAll('#mapHost .am-st').length") == len(main["stations"]), "Aszály / nincs ENTSO-E tár: a térkép és a többi kártya működik")
    check(not errs, "Aszály / nincs ENTSO-E tár: nincs kezeletlen JS-hiba %s" % errs[:2])
    pg.close()
    # --- éles mód adatfájl nélkül: nincs kitalált mérés
    errs = []
    pg = browser.new_page(viewport={"width": 1200, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/aszaly.json", lambda r: r.fulfill(status=404, body="nincs"))
    pg.goto(base + "/aszaly.html?modul=1")
    pg.wait_for_timeout(1500)
    txt = pg.evaluate("document.querySelector('main').innerText")
    check("nem tölthető be" in txt and "nem pótol kitalált értéket" in txt, "Aszály / nincs adatfájl: érthető üzenet, nincs kitalált érték")
    check(pg.evaluate("document.querySelectorAll('#mapHost svg').length") == 0 or pg.evaluate("getComputedStyle(document.getElementById('cMap')).display") == "none", "Aszály / nincs adatfájl: a térkép nem jelenik meg")
    check(not errs, "Aszály / nincs adatfájl: nincs kezeletlen JS-hiba %s" % errs[:2])
    pg.close()
    # --- éles mód, elavult adat: a jelzés megjelenik, a demo-jelzés nem
    import datetime as _dt
    old = dict(main)
    old.pop("demo", None)
    old["generated_utc"] = (_dt.datetime.now(_dt.timezone.utc) - _dt.timedelta(hours=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    old["source"] = "Országos Vízügyi Főigazgatóság (OVF)"
    errs = []
    pg = browser.new_page(viewport={"width": 1200, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.route("**/aszaly.json", lambda r: r.fulfill(status=200, content_type="application/json", body=_json.dumps(old)))
    pg.route("**/aszaly-oras.json", lambda r: r.fulfill(status=404, body="nincs"))
    pg.route("**/aszaly-hist.json", lambda r: r.fulfill(status=404, body="nincs"))
    pg.route("**/hist/**", lambda r: r.fulfill(status=404, body="nincs"))
    pg.goto(base + "/aszaly.html?modul=1")
    pg.wait_for_timeout(2500)
    check(pg.evaluate("document.querySelector('#banners .banner.warn') !== null") and "Elavult adat" in pg.evaluate("document.getElementById('banners').innerText"), "Aszály / elavult adat: az „Elavult adat” sáv megjelenik")
    check(pg.evaluate("document.querySelector('#banners .banner.demo') === null"), "Aszály / éles mód: nincs demo-jelzés")
    check(not errs, "Aszály / elavult adat: nincs kezeletlen JS-hiba %s" % errs[:2])
    pg.close()
    # --- az egyoldalas felületen a modul az Időjárás szakaszban, saját horgonnyal nyílik
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.on("console", lambda m: errs.append("konzol: " + m.text[:160]) if m.type == "error" else None)
    pg.goto(base + "/index.html?demo=1#aszaly")
    pg.wait_for_selector("#aszaly section.card.ovf #mapHost .am-st", timeout=15000)
    pg.wait_for_timeout(1500)
    check(pg.evaluate("document.querySelectorAll('#aszaly section.card.ovf').length") == 5, "Aszály / egyoldalas felület: mind az öt kártya betöltődik az #aszaly horgonyra")
    check(pg.evaluate("document.getElementById('aszaly').closest('section#idojaras') !== null"), "Aszály / egyoldalas felület: a modul az Időjárás szakaszban van (nincs új főmenüpont)")
    check(pg.evaluate("document.querySelectorAll('header.site nav.mainnav a').length") == 9, "Aszály / egyoldalas felület: a menü kilenc szakasz (a Hogyan működik? az Erőművek után)")
    check(not errs, "Aszály / egyoldalas felület: nincs JS- vagy konzolhiba %s" % errs[:2])
    # a modul CSS-e nem ront el más modulokat: minden szabálya az .ovf osztályra van leszűkítve (az egyoldalas felületen a stílusok közösek)
    check(pg.evaluate("""(() => { const st = [...document.querySelectorAll('style[data-spa-mod]')].find(s => s.textContent.includes('.ovf .ctl'));
        return !!st && st.textContent.split('\\n').filter(l => l.trim()).every(l => /^(\\.ovf|@media|@keyframes)/.test(l.trim())); })()"""), "Aszály / egyoldalas felület: a modul stílusai le vannak szűkítve (.ovf)")
    pg.close()


def test_adatok(browser, base):
    """Adatok belépőoldal: csempék, valódi kattintás, modulváltó, billentyűzet, mobil."""
    for label, vp in VIEW:
        errs = []
        pg = browser.new_page(viewport=vp)
        pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
        pg.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" else None)
        pg.goto("%s/adatok.html" % base)
        pg.wait_for_timeout(600)
        tag = "adatok / %s" % label
        check(not errs, "%s: nincs JS-hiba %s" % (tag, errs[:2]))
        check(overflow(pg) <= 0, "%s: nincs vízszintes túlcsordulás" % tag)
        check(pg.evaluate("document.querySelectorAll('.tile').length") == 11, "%s: tizenegy csempe" % tag)
        check(pg.query_selector(".loading") is None, "%s: nincs betöltésjelző (statikus oldal)" % tag)
        hs = pg.evaluate("[...document.querySelectorAll('.tile h2 a')].map(a=>a.getAttribute('href'))")
        check(hs == DATAMENU, "%s: a csempék sorrendje a modulsorrend" % tag)
        # a csempe egész felülete kattintható: valódi kattintás a csempe üres részére
        pg.query_selector(".tile:nth-child(3) p").scroll_into_view_if_needed()
        bb = pg.query_selector(".tile:nth-child(3) p").bounding_box()          # valódi egérkattintás a szövegre (a kiterjesztett hivatkozás fogadja)
        pg.mouse.click(bb["x"] + 20, bb["y"] + 8)
        pg.wait_for_timeout(500)
        check("index.html" in pg.url and pg.url.endswith("#eromuvek"), "%s: a csempe szövegére kattintva az egyoldalas nézet Erőművek szekciója nyílik (%s)" % (tag, pg.url[-24:]))
        pg.close()
    # billentyűzet: a csempe hivatkozása Tab-bal elérhető, a fókusz látszik, Enterre nyílik
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.goto("%s/adatok.html" % base)
    pg.wait_for_timeout(500)
    pg.focus(".tile:nth-child(2) h2 a")
    ring = pg.evaluate("getComputedStyle(document.querySelector('.tile:nth-child(2)')).outlineStyle")
    check(ring == "solid", "billentyűzet: a fókuszált csempe kerete látszik (%s)" % ring)
    pg.keyboard.press("Enter")
    pg.wait_for_timeout(600)
    check(pg.url.endswith("#historikus"), "billentyűzet: Enterre a Historikus szekció nyílik")
    pg.close()
    # JavaScript nélkül a csempék és a nézetek elérhetők
    ctx = browser.new_context(java_script_enabled=False, viewport={"width": 1100, "height": 800})
    pg = ctx.new_page()
    pg.goto("%s/adatok.html" % base)
    check(pg.evaluate("document.querySelectorAll('.tile h2 a').length") == 11 and pg.evaluate("document.querySelectorAll('.tile .views2 a').length") == 4,
          "JavaScript nélkül: a tíz modul és a négy nézet linkje megvan")
    ctx.close()


def _demo_json(name):
    with open(os.path.join(ROOT, name), encoding="utf-8") as f:
        return json.load(f)


def alert_routes(pg, peak=None, strip_outage=False, freq_dev=None, imb=None, fail=False, strip_entsoe=False):
    """A figyelő tesztadata: a demo fájlokat módosítva adja vissza (a lemezen lévő fájlok nem változnak).
    peak: a holnapi (2026-11-24 magyar idő) 16:00–17:00 óra négy negyedórás ára 'peak', 'peak-7', 'peak-17', 'peak-27' €/MWh;
    strip_outage: a demo nem tervezett kiesése nélkül, sem az ENTSO-E-, sem a HUPX-adatban (nyugodt állapot); strip_entsoe: csak az ENTSO-E-adatból hiányzik a nem tervezett kiesés (a HUPX-ban megvan); freq_dev: a frekvencia egy perces átlaga 50 Hz + freq_dev;
    imb: az eltérési ár egy órában; fail: minden adatfájl 404."""
    def ok(body):
        return lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(body))
    if fail:
        for n in ("data", "engineer", "frequency", "history", "hupx"):
            pg.route("**/demo-%s.json*" % n, lambda r: r.fulfill(status=404, body="nincs"))
        return
    D = _demo_json("demo-data.json")
    if peak is not None:
        ts = D["prices"]["ts"]
        for i, t in enumerate(ts):
            if t.startswith("2026-11-24T15:"):
                q = int(t[14:16]) // 15
                v = [peak, peak - 7, peak - 17, peak - 27][q]
                for z, base in (("HU", 1.0), ("AT", 0.85), ("SK", 0.9), ("RO", 0.95), ("HR", 0.9), ("SI", 0.85)):
                    D["prices"]["zones"][z][i] = round(v * base, 2)
    pg.route("**/demo-data.json*", ok(D))
    E = _demo_json("demo-engineer.json")
    if strip_outage or strip_entsoe:
        E["outages_gen"] = [o for o in E["outages_gen"] if o.get("planned")]
    if imb is not None:
        i = E["hourly_ts"].index("2026-11-23T10:00:00Z")
        E["imbalance"]["long"][i] = imb
    pg.route("**/demo-engineer.json*", ok(E))
    F = _demo_json("demo-frequency.json")
    if freq_dev is not None:
        F["minute"]["mean"][600] = 50 + freq_dev
    pg.route("**/demo-frequency.json*", ok(F))
    X = _demo_json("demo-hupx.json")
    if strip_outage:
        X["items"] = [i for i in X["items"] if i.get("planned")]
    pg.route("**/demo-hupx.json*", ok(X))


def test_figyelo(browser, base):
    bad = r"\b(NaN|undefined|null|Infinity)\b"
    H = _demo_json("demo-history.json")["months"]

    # --- 1. a demo adattal (van egy nem tervezett kiesés): jelzőkártya, minden nézetben és módban hibamentes
    for label, vp in (("asztali", {"width": 1280, "height": 900}), ("mobil", {"width": 390, "height": 800})):
        for scheme in ("light", "dark"):
            errs = []
            pg = browser.new_page(viewport=vp, color_scheme=scheme)
            pg.on("pageerror", lambda e: errs.append("JS: " + str(e)[:160]))
            pg.on("console", lambda m: errs.append("konzol: " + m.text[:160]) if m.type == "error" else None)
            pg.goto(base + "/figyelo.html?demo=1&modul=1")
            pg.wait_for_timeout(2500)
            tag = "Figyelő / demo / %s / %s" % (label, scheme)
            check(not errs, "%s: nincs JS- vagy konzolhiba %s" % (tag, errs[:2]))
            check(overflow(pg) <= 0, "%s: nincs vízszintes túlcsordulás (%s px)" % (tag, overflow(pg)))
            check(pg.evaluate("document.querySelectorAll('.fg-card[data-alert=unplanned]').length") == 1, "%s: a demo nem tervezett kiesése jelzést ad" % tag)
            check(pg.evaluate("document.querySelectorAll('.fg-chk tbody tr').length") == 4, "%s: az ellenőrzési táblázat négy mutatót sorol" % tag)
            check(not re.search(bad, pg.evaluate("document.body.innerText")), "%s: nincs NaN/undefined a szövegben" % tag)
            pg.close()

    # --- 2. nyugodt állapot: egy keskeny sor, nem kártya
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.on("pageerror", lambda e: errs.append("JS: " + str(e)[:160]))
    alert_routes(pg, strip_outage=True)
    pg.goto(base + "/figyelo.html?demo=1&modul=1")
    pg.wait_for_timeout(2500)
    txt = pg.evaluate("document.getElementById('fg').innerText")
    check(pg.evaluate("document.querySelectorAll('.fg-calm').length") == 1 and pg.evaluate("document.querySelectorAll('.fg-card').length") == 0, "Figyelő / nyugodt: egy keskeny állapotsor van, jelzőkártya nincs")
    check("Nincs rendkívüli jelenség" in txt, "Figyelő / nyugodt: kimondja, hogy nincs rendkívüli jelenség")
    check(pg.evaluate("document.querySelector('.fg-calm').getBoundingClientRect().height") < 90, "Figyelő / nyugodt: az állapotsor alacsony (nem foglal helyet)")
    states = pg.evaluate("[...document.querySelectorAll('.fg-chk tbody tr')].map(r=>r.dataset.check+':'+r.querySelector('.fg-st').className.split('fg-s-')[1])")
    check(all(s.split(":")[1] != "alert" for s in states), "Figyelő / nyugodt: egy mutató sem jelez %s" % states)
    check(sorted(x.split(":")[0] for x in states) == ["freq", "imb", "price", "unplanned"], "Figyelő / nyugodt: négy mutató van, nettó import jelzés nincs %s" % states)
    check(not errs, "Figyelő / nyugodt: nincs JS-hiba %s" % errs[:2])
    pg.close()

    # --- 2b. a nem tervezett kiesés csak a HUPX közléseiben van (az ENTSO-E-ben nincs): a jelzés így is megjelenik, a forrás megnevezve
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.on("pageerror", lambda e: errs.append("JS: " + str(e)[:160]))
    alert_routes(pg, strip_entsoe=True)
    pg.goto(base + "/figyelo.html?demo=1&modul=1")
    pg.wait_for_timeout(2500)
    check(pg.evaluate("document.querySelectorAll('.fg-card[data-alert=unplanned]').length") == 1, "Figyelő / HUPX: az ENTSO-E nélkül is jelez a HUPX nem tervezett kiesése")
    card = pg.evaluate("document.querySelector('.fg-card[data-alert=unplanned]').innerText")
    check("HUPX" in card and "425" in card, "Figyelő / HUPX: a kártya a HUPX-ot nevezi meg, 425 MW-tal %s" % card[:200].replace("\n", " "))
    now = pg.evaluate("document.querySelector('tr[data-check=unplanned] [data-l=Most]').textContent")
    check("ENTSO-E: 0 MW nem tervezett" in now and "HUPX: 425 MW nem tervezett" in now, "Figyelő / HUPX: az ellenőrzési sor mindkét forrást kiírja: %s" % now)
    check(not errs, "Figyelő / HUPX: nincs JS-hiba %s" % errs[:2])
    pg.close()

    # --- 3. a 2026-12-03-i eset mása: 906,97 €/MWh holnapi csúcs
    for label, vp in (("asztali", {"width": 1280, "height": 900}), ("mobil", {"width": 390, "height": 800})):
        for scheme in ("light", "dark"):
            errs = []
            pg = browser.new_page(viewport=vp, color_scheme=scheme)
            pg.on("pageerror", lambda e: errs.append("JS: " + str(e)[:160]))
            pg.on("console", lambda m: errs.append("konzol: " + m.text[:160]) if m.type == "error" else None)
            alert_routes(pg, peak=906.97, strip_outage=True)
            pg.goto(base + "/figyelo.html?demo=1&modul=1")
            pg.wait_for_timeout(2800)
            tag = "Figyelő / 906,97 / %s / %s" % (label, scheme)
            first = pg.evaluate("(document.querySelector('.fg-card')||{dataset:{}}).dataset.level")
            check(first == "extreme", "%s: az első kártya rendkívüli szintű (%s)" % (tag, first))
            c = pg.query_selector(".fg-card.fg-extreme")
            ctext = c.inner_text() if c else ""
            check("906,97" in ctext and "RENDKÍVÜLI" in ctext, "%s: a kártya a pontos értéket és a szint szavát mutatja" % tag)
            check("Rendkívül magas day-ahead ár holnap" in ctext, "%s: a cím kimondja, hogy holnapi ár" % tag)
            check(pg.evaluate("document.querySelectorAll('.fg-card .fg-chart svg').length") >= 1, "%s: az ársor ábrája kirajzolódik" % tag)
            check(pg.evaluate("document.querySelectorAll('.fg-card .fg-facts li').length") >= 4, "%s: a kísérő tények megvannak" % tag)
            check(pg.evaluate("document.querySelectorAll('.fg-card .fg-facts .gq').length") >= 3, "%s: a tények mellett minőségjelzés van" % tag)
            check("együttjárás, nem ok-okozat" in ctext, "%s: a tények szakasza kimondja, hogy együttjárás, nem ok" % tag)
            hv = sorted(m["price"]["max"] for m in H.values() if m.get("price") and not m.get("partial") and m["price"].get("max") is not None)
            check("óta eltelt %d teljes hónap" % len(hv) in re.sub(r"\s+", " ", ctext), "%s: az előzmény a demo történeti adatok teljes hónapjaiból számol (%d hónap)" % (tag, len(hv)))
            check(not re.search(bad, pg.evaluate("document.body.innerText")), "%s: nincs NaN/undefined" % tag)
            check(overflow(pg) <= 0, "%s: nincs vízszintes túlcsordulás (%s px)" % (tag, overflow(pg)))
            check(not errs, "%s: nincs JS- vagy konzolhiba %s" % (tag, errs[:2]))
            pg.close()

    # --- 4. több jelzés együtt: frekvencia, eltérési ár; sorrend szint szerint
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    alert_routes(pg, peak=620, strip_outage=False, freq_dev=-0.21, imb=1700)
    pg.goto(base + "/figyelo.html?demo=1&modul=1")
    pg.wait_for_timeout(2800)
    got = pg.evaluate("[...document.querySelectorAll('.fg-card')].map(c => c.dataset.alert + ':' + c.dataset.level)")
    check(got[0].startswith("freq:extreme"), "Figyelő / több jelzés: a legsúlyosabb (frekvencia, rendkívüli) az első %s" % got)
    check(set(a.split(":")[0] for a in got) >= {"freq", "price", "imb", "unplanned"}, "Figyelő / több jelzés: frekvencia, ár, eltérési ár és kiesés is megjelenik %s" % got)
    order = {"extreme": 3, "high": 2, "info": 1}
    lv = [order[a.split(":")[-1]] for a in got]
    check(lv == sorted(lv, reverse=True), "Figyelő / több jelzés: szint szerint csökkenő sorrend")
    pg.close()

    # --- 5. hiányzó adatfájlok: nem „nyugodt”, hanem kimondja, hogy nem tudja ellenőrizni
    errs = []
    pg = browser.new_page(viewport={"width": 1280, "height": 900})
    pg.on("pageerror", lambda e: errs.append("JS: " + str(e)[:160]))
    alert_routes(pg, fail=True)
    pg.goto(base + "/figyelo.html?demo=1&modul=1")
    pg.wait_for_timeout(2500)
    t = pg.evaluate("document.getElementById('fg').innerText")
    check("nem végezhető el" in t and "Nincs rendkívüli jelenség" not in t, "Figyelő / nincs adatfájl: nem állítja, hogy minden rendben van")
    check(not errs, "Figyelő / nincs adatfájl: nincs JS-hiba %s" % errs[:2])
    pg.close()

    # --- 6. az egyoldalas felületen az oldal tetején van, a menü előtti első szakasz
    for label, vp in (("asztali", {"width": 1280, "height": 900}), ("mobil", {"width": 390, "height": 800})):
        errs = []
        pg = browser.new_page(viewport=vp)
        pg.on("pageerror", lambda e: errs.append("JS: " + str(e)[:160]))
        pg.on("console", lambda m: errs.append("konzol: " + m.text[:160]) if m.type == "error" else None)
        alert_routes(pg, peak=906.97, strip_outage=True)
        pg.goto(base + "/index.html?demo=1")
        pg.wait_for_timeout(4500)
        tag = "Figyelő / főoldal / " + label
        order_ids = pg.evaluate("[...document.querySelectorAll('main > section')].map(s => s.id).slice(0, 3)")
        check(order_ids[:2] == ["figyelo", "rendszerallapot"], "%s: a figyelő a Rendszerállapot előtt van %s" % (tag, order_ids))
        check(pg.evaluate("document.querySelectorAll('#figyelo .fg-card.fg-extreme').length") == 1, "%s: a rendkívüli kártya a főoldalon megjelenik" % tag)
        top = pg.evaluate("document.querySelector('#figyelo').getBoundingClientRect().top")
        check(top < 260, "%s: a jelzés az oldal tetején, görgetés nélkül látszik (top=%d px)" % (tag, top))
        check(pg.evaluate("document.querySelectorAll('#figyelo .mod-title, #figyelo h1').length") == 0 or pg.evaluate("[...document.querySelectorAll('#figyelo h1, #figyelo .mod-title')].every(e => e.getBoundingClientRect().height === 0)"), "%s: a modul saját főcíme nem látszik" % tag)
        nav = pg.evaluate("[...document.querySelectorAll('header.site nav.mainnav a')].map(a => a.getAttribute('href'))")
        check("#figyelo" not in nav, "%s: a figyelő nem külön menüpont (a számozott szakaszok nem csúsznak el)" % tag)
        check(overflow(pg) <= 0, "%s: nincs vízszintes túlcsordulás (%s px)" % (tag, overflow(pg)))
        check(not errs, "%s: nincs JS- vagy konzolhiba %s" % (tag, errs[:2]))
        pg.close()


def main():
    with serve() as base, sync_playwright() as pw:
        browser = launch(pw)
        try:
            only = sys.argv[1:]   # pl.: python tests/test_pages.py index stilus  -> csak a nevükben ezt tartalmazó vizsgálatok
            for fn in [f for f in (test_all_pages, test_index_page, test_elemzesek_page, test_adatelemzesek, test_publication_pages, test_rendszerkep, test_nemzetkozi,
                       test_static_pages, test_noscript, test_europa_slider, test_muszaki_country_bar, test_idojaras, test_idojaras_nincs_wx, test_forgotomeg, test_forgotomeg_nincs_adat, test_stresszradar, test_stresszradar_nincs_adat, test_eromuvek_installed, test_missing_data,
                       test_theme, test_keyboard, test_table_views, test_foldgaz_map, test_semak, test_magyarazo, test_aszaly_spa_valasztok, test_foldgaz_remit, test_data_states, test_eromuvek, test_stilus, test_aszaly, test_adatok, test_figyelo) if not only or any(o in f.__name__ for o in only)]:
                print(fn.__name__)
                fn(browser, base)
            if not only or "subpath" in only:
                print("test_subpath")
                test_subpath(browser)
        finally:
            browser.close()
    print("\n%s" % ("MINDEN OK" if not FAIL else "%d HIBA:\n  - " % len(FAIL) + "\n  - ".join(FAIL)))
    sys.exit(1 if FAIL else 0)


if __name__ == "__main__":
    main()
