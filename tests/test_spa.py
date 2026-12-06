"""Egyoldalas szerkezet (index.html): szekciók, menü, lusta betöltés, olvasó, mobil menü, hibamentesség.
Futtatás:  python -I tests/test_spa.py   (Playwright nélkül kihagyja magát)"""
import contextlib, functools, http.server, os, socketserver, sys, threading
try:
    from playwright.sync_api import sync_playwright
except ImportError:
    print("KIHAGYVA: a Playwright nincs telepítve"); sys.exit(0)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAIL = []
SECS = ["rendszerallapot", "terkepek", "elemzesek", "piac", "eromuvek", "magyarazo", "idojaras", "historikus", "modszertan"]

def check(c, m):
    print(("  ok   " if c else "  HIBA ") + m)
    if not c: FAIL.append(m)

@contextlib.contextmanager
def serve():
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    s = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    try: yield "http://127.0.0.1:%d" % s.server_address[1]
    finally: s.shutdown()

def page(b, base, w, errs, bad):
    pg = b.new_page(viewport={"width": w, "height": 900})
    pg.on("pageerror", lambda e: errs.append("JS: " + str(e)[:160]))
    pg.on("console", lambda m: errs.append("konzol: " + m.text[:160]) if m.type == "error" else None)
    pg.on("response", lambda r: bad.append(r.url) if r.status >= 400 else None)
    pg.goto(base + "/index.html?demo=1"); pg.wait_for_timeout(1500)
    return pg

def scroll_all(pg):
    pg.evaluate("document.querySelectorAll('details.mod-fold').forEach(d=>d.open=true)")
    H = pg.evaluate("document.body.scrollHeight"); y = 0
    while y < H:
        pg.evaluate("window.scrollTo({top:%d,behavior:'instant'})" % y); pg.wait_for_timeout(150); y += 900
        H = pg.evaluate("document.body.scrollHeight")
    pg.wait_for_timeout(3000)

def main():
    with serve() as base, sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH") or None)
        errs, bad = [], []
        pg = page(b, base, 1280, errs, bad)
        check(pg.evaluate("[...document.querySelectorAll('main section[id], section[id]')].map(s=>s.id).filter(i=>%s.includes(i))" % SECS) == SECS, "mind a nyolc szekció megvan, a megadott sorrendben")
        links = pg.evaluate("[...document.querySelectorAll('nav a[href^=\"#\"]')].map(a=>a.getAttribute('href').slice(1))")
        check(all(s in links for s in SECS), "a menü mind a nyolc szekcióra mutat")

        scroll_all(pg)
        check(pg.evaluate("document.querySelectorAll('svg').length") > 100, "az ábrák kirajzolódtak (%d svg)" % pg.evaluate("document.querySelectorAll('svg').length"))
        # --- Rendszerállapot: a rendszerkép közvetlenül látszik, a részletes rész kiemelt (nem nyitható blokk), az egységszintű kártyák nem ismétlődnek
        check(pg.evaluate("document.querySelectorAll('#rendszerallapot svg.rk-svg').length") == 1, "Rendszerállapot: az egységes rendszerkép-ábra közvetlenül látszik")
        check(pg.evaluate("!!document.querySelector('#rendszerallapot #reszletes') && document.querySelectorAll('#rendszerallapot details.mod-fold').length === 0"), "Rendszerállapot: a Részletes rendszerállapot önálló, nem összecsukott rész")
        check(pg.evaluate("['cGen', 'cLoad', 'fq_cNow', 'cBal'].every(id => { const e = document.querySelector('#rendszerallapot #' + id); return e && e.offsetParent !== null; }) && ['snap', 'cUnits', 'cOut', 'cHupx'].every(id => { const e = document.querySelector('#rendszerallapot #' + id); return !e || e.offsetParent === null; })"), "Rendszerállapot: a részletes mutatók (termelés, fogyasztás, frekvencia, egyensúly) látszanak; a pillanatkép és az egységszintű kártyák nem ismétlődnek")
        check(pg.evaluate("document.querySelectorAll('#rendszerallapot [data-src=\"muszaki.html\"] #freqL, #rendszerallapot .mod[data-src=\"muszaki.html\"] .card').length") > 5, "Rendszerállapot: a részletes kártyák betöltődtek")
        # --- Erőművek: kapacitás–termelés technológiánként, idősorok, egységszintű rész egyszer, a rendszerállapot adata nem ismétlődik
        check(pg.evaluate("document.querySelectorAll('#eromuvek #tcRows .tc-row').length") == 8, "Erőművek: nyolc technológiai sor a kapacitás és a tényleges termelés mellett")
        check(pg.evaluate("document.querySelectorAll('#eromuvek #tmGrid .tm-cell svg').length") >= 8, "Erőművek: mind a nyolc technológia idősora kirajzolódik")
        check(pg.evaluate("!!document.querySelector('#eromuvek #blkMod #unitHeat svg') && !!document.querySelector('#eromuvek #blkMod #outTx')"), "Erőművek: a blokkszintű termelés és a kiesések az Erőművek szakaszban jelennek meg")
        check(pg.evaluate("[...document.querySelectorAll('#eromuvek #blkMod > *')].filter(e => e.offsetParent !== null).map(e => e.id).sort().join()") == "cHupx,cOut,cUnits", "Erőművek: az egységszintű modul csak a három egységszintű kártyát mutatja %s" % pg.evaluate("[...document.querySelectorAll('#eromuvek #blkMod > *')].filter(e => e.offsetParent !== null).map(e => e.id).sort().join()"))
        check(pg.evaluate("document.querySelectorAll('#eromuvek .mod-title').length") == 0 or pg.evaluate("[...document.querySelectorAll('#eromuvek .mod-title')].every(e => e.offsetParent === null)"), "Erőművek: nincs ismétlődő szakaszcím")
        check(pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0, "nincs vízszintes túlcsordulás (asztali)")
        # azonos energiahordozó = azonos szín
        cols = pg.evaluate("(()=>{const g=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();return ['nuclear','gas','wind','solar'].map(k=>g('--s-'+k)===g('--f-'+k))})()")
        check(all(cols), "az energiahordozók színe (--s-*, --f-*) azonos")
        pg.click("nav a[href='#historikus']"); pg.wait_for_timeout(900)
        check(pg.evaluate("location.hash") == "#historikus" and pg.evaluate("document.getElementById('historikus').getBoundingClientRect().top") < 200, "a menü a Historikus szekcióhoz görget")
        pg.close()
        # régi modul-URL átirányít az egyoldalas nézetre
        pg = b.new_page(); pg.goto(base + "/historikus.html?demo=1"); pg.wait_for_timeout(1200)
        check("index.html" in pg.url, "a régi modul-oldal az egyoldalas nézetre irányít (%s)" % pg.url.split("/")[-1])
        pg.close()
        # mobil: összecsukható menü
        pg = page(b, base, 390, errs, bad)
        vis = lambda: pg.evaluate("(()=>{const n=document.querySelector('nav .links, nav ul, #navLinks');return n?getComputedStyle(n).display!=='none'&&n.getBoundingClientRect().height>0:null})()")
        check(vis() is False, "mobilon a menü alapból összecsukva")
        pg.click(".menu-toggle"); pg.wait_for_timeout(300)
        check(vis() is True, "a Menü gomb lenyitja")
        scroll_all(pg)
        check(pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0, "nincs vízszintes túlcsordulás (mobil)")
        pg.close()
        check(not errs, "nincs JS/konzolhiba %s" % errs[:2])
        check(not bad, "nincs sikertelen kérés %s" % bad[:2])
        b.close()
    print("\n%s" % ("MINDEN OK" if not FAIL else "%d HIBA:\n  - " % len(FAIL) + "\n  - ".join(FAIL)))
    sys.exit(1 if FAIL else 0)

if __name__ == "__main__":
    main()
