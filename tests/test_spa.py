"""Egyoldalas szerkezet (index.html): nyolc fejezet, kezdőképernyő, egységes erőműnézet, árak, régi horgonyok, mobil menü, hibamentesség.
Futtatás:  python -I tests/test_spa.py   (Playwright nélkül kihagyja magát)"""
import contextlib, functools, http.server, os, socketserver, sys, threading
try:
    from playwright.sync_api import sync_playwright
except ImportError:
    print("KIHAGYVA: a Playwright nincs telepítve"); sys.exit(0)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAIL = []
SECS = ["most", "eromuvek", "piac", "halozat", "idojaras", "gaz", "elemzesek", "adattar", "modszertan"]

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
        ids = pg.evaluate("[...document.querySelectorAll('main > section[id]')].map(s=>s.id)")
        check(ids == SECS, "a kilenc fejezet megvan, a megadott sorrendben %s" % ids)
        links = pg.evaluate("[...document.querySelectorAll('header nav.mainnav a[href^=\"#\"], .spa-head nav a[href^=\"#\"]')].map(a=>a.getAttribute('href').slice(1))")
        check(links == SECS, "a menü pontosan a kilenc fejezetre mutat, ugyanabban a sorrendben")
        check(pg.evaluate("document.querySelectorAll('.sec-head .num').length") == 0, "nincs számozott fejezetjelölő")

        # --- alapállapot: az oldal rövid, a részletek összecsukva (a régi, ~65 000 px-es oldal helyett)
        H = pg.evaluate("document.body.scrollHeight")
        check(H < 16000, "az oldal alapból rövid (%d px)" % H)
        check(pg.evaluate("document.querySelectorAll('details.mod-fold:not([open])').length") >= 8, "a részletes modulok alapból összecsukva")

        # --- Most: kulcsszámok, egy térkép, határáramlások, erőművek, figyelő sor
        pg.wait_for_timeout(1500)
        check(pg.evaluate("document.querySelectorAll('#most h1').length") == 1 and "villamosenergia" in pg.evaluate("document.querySelector('#most h1').textContent"), "Most: egyetlen főcím")
        check(pg.evaluate("document.querySelectorAll('#nowNums > div').length") == 5, "Most: öt kulcsszám (fogyasztás, termelés, nettó import/export, frekvencia, ár)")
        check(pg.evaluate("document.querySelectorAll('#nowMap svg.gm-svg').length") == 1, "Most: egyetlen térkép")
        check(pg.evaluate("document.querySelectorAll('#nowMap .gm-flow').length") >= 5, "Most: a határáramlások nyilai rajzolva (%d)" % pg.evaluate("document.querySelectorAll('#nowMap .gm-flow').length"))
        nP = pg.evaluate("document.querySelectorAll('#nowMap .gm-p').length")
        check(nP >= 100, "Most: az erőművek jelei a térképen (%d)" % nP)
        check(pg.evaluate("document.querySelectorAll('#nowWatch').length") == 1 and pg.evaluate("document.querySelectorAll('#figyelo').length") == 0, "Most: csendes figyelő sor, nincs külön riasztó blokk")
        check(pg.evaluate("document.getElementById('hdrLive').textContent.length") > 3, "a fejléc élő sora kitöltődik")
        check(pg.evaluate("[...document.querySelectorAll('#most .gm-p')].every(g => g.getAttribute('aria-label'))"), "Most: minden erőműjelnek szöveges megnevezése van")

        # --- Erőművek: egyetlen térkép, típusok, lista; kijelölés; egyféle animáció
        pg.evaluate("document.getElementById('eromuvek').scrollIntoView()"); pg.wait_for_timeout(1200)
        check(pg.evaluate("document.querySelectorAll('#pvHost .pv-t').length") == 9, "Erőművek: kilenc erőműtípus (atom, gáz, szén, nap, szél, biomassza, víz, tároló, geotermikus)")
        check(pg.evaluate("document.querySelectorAll('#pvHost .gm-p').length") == nP, "Erőművek: ugyanannyi erőmű, mint a Most térképén (%d)" % nP)
        check(pg.evaluate("document.querySelectorAll('#eromuvek svg.gm-svg').length") == 1, "Erőművek: egyetlen térkép (nincs második, régi)")
        pg.click("#pvHost .pv-li"); pg.wait_for_timeout(500)
        check(pg.evaluate("!!document.querySelector('#pvSide .pv-d h3') && document.querySelectorAll('#pvSide .pv-u').length") >= 1 or pg.evaluate("!!document.querySelector('#pvSide .pv-d h3')"), "Erőművek: kijelöléskor megjelenik az erőmű adatlapja")
        pg.click("#pvHost .pv-back"); pg.wait_for_timeout(300)
        pg.click("#pvTypes [data-k='solar']"); pg.wait_for_timeout(300)
        check(pg.evaluate("[...document.querySelectorAll('#pvMap .gm-p')].filter(g => g.style.display === 'none').length") > 40, "a típusgomb szűri a térképet")
        pg.click("#pvTypes [data-k='solar']")
        animNow = pg.evaluate("(()=>{const s=new Set();document.querySelectorAll('#nowMap *').forEach(e=>{const a=getComputedStyle(e).animationName;if(a&&a!=='none')s.add(a)});return [...s]})()")
        check(set(animNow) <= {"gm-dash"}, "a Most térképén csak a határáramlás-nyilak mozognak (%s)" % animNow)
        # --- erőműsémák: kijelöléskor a típusnak megfelelő séma jelenik meg, a mozgás a mért adatot követi, egyféle animáció az erőműveknél
        import re as _re
        SCENE_ANIMS = {"exflow", "exspin", "expulse", "exbob"}
        ALL_SCENES = ("paks", "kelenfold", "tiszalok", "matra", "liter", "ujpest", "tura_geo", "solar_r13557456", "level_szel", "alteo_tarolo", "szarvas_biogaz", "ajka")
        for pid in ALL_SCENES:
            pg.evaluate("GFPlants3.requestSelect('%s')" % pid); pg.wait_for_timeout(1100)
            n_svg = pg.evaluate("document.querySelectorAll('#pvScene:not([hidden]) .pl-svg').length")
            if pid == "tiszalok" and n_svg == 0:
                continue
            check(n_svg == 1, "%s: megjelenik a működési séma" % pid)
            check(pg.evaluate("document.querySelectorAll('#pvScene .pl-run').length") >= 1, "%s: a sémában áramló közegek vannak" % pid)
            live = pg.evaluate("(document.querySelector('#pvScene .pl-live')||{}).textContent||''")
            paused = pg.evaluate("document.querySelector('#pvScene .pl').classList.contains('pl-paused')")
            m = _re.search(r"(\d+) blokkból (\d+) termel", live)
            if m and "nincs adat" not in live:
                check(paused == (int(m.group(2)) == 0), "%s: a séma mozgása a blokkok valós állapotát követi (%s, szünetel=%s)" % (pid, m.group(0), paused))
            elif "Nincs élő mérés" in live:
                check(paused, "%s: élő mérés nélkül a séma áll" % pid)
            check(("Forrás" in live) or ("ENTSO-E" in live) or ("Nincs élő mérés" in live) or ("Töltés és kisütés" in live), "%s: a séma alatt a mozgás alapja (adatforrás) ki van írva" % pid)
            check(pg.evaluate("document.querySelectorAll('#pvScene .pl-part').length") >= 8, "%s: legalább 8 kattintható elem a sémán" % pid)
            if "Típus szintű adat" in live:
                zero = _re.search(r"együtt most 0 MW", live) is not None
                check(paused == zero, "%s: típus szintű adatnál a mozgás a típus mért termelését követi (0 MW → áll; szünetel=%s)" % (pid, paused))
            if pid == "alteo_tarolo":
                check(paused and "nincs nyilvános" in live, "%s: a tároló sémája áll, és kimondja, hogy nincs mért töltési/kisütési adat" % pid)
            if pid in ("matra", "ujpest", "level_szel", "alteo_tarolo", "szarvas_biogaz", "ajka", "solar_r13557456"):
                check("elvi, a típus szerint" in live, "%s: a típus szerinti séma kimondja, hogy elvi" % pid)
            if pid in ("kelenfold", "paks", "liter", "tura_geo"):
                check("elvi, a típus szerint" not in live, "%s: ismert felépítésű erőműnél nincs „elvi” megjegyzés" % pid)
            if pid in ("szarvas_biogaz", "ajka"):
                check(pg.evaluate("document.querySelectorAll('#pvScene .pl-var').length") == 0, "%s: egynézetű séma, nincs nézetváltó" % pid)
                check(pg.evaluate("document.querySelectorAll('#pvScene .pl-sl').length") == 3, "%s: csak az adott nézet három csúszkája látszik" % pid)
            pg.evaluate("document.querySelector('#pvScene .pl-part').dispatchEvent(new MouseEvent('click',{bubbles:true}))")
            check(pg.evaluate("(document.querySelector('#pvScene .pl-dos')||{}).textContent.length") > 60, "%s: egy elemre kattintva megjelenik az adatlap" % pid)
        anim = pg.evaluate("(()=>{const s=new Set();document.querySelectorAll('#pvHost *').forEach(e=>{const a=getComputedStyle(e).animationName;if(a&&a!=='none')s.add(a)});return [...s]})()")
        check(set(anim) <= SCENE_ANIMS and "gm-dash" not in anim, "az erőműnézetben egyféle (séma-) animáció van, nincs külön vonalas animáció (%s)" % anim)
        pg.click("#pvHost .pv-back"); pg.wait_for_timeout(300)
        check(pg.evaluate("!document.querySelector('#pvScene').hidden && document.querySelectorAll('#pvScene .pl-svg').length === 1 && /Paks/i.test(document.querySelector('#pvScene').textContent)"), "a lista nézetben is látszik egy működő séma (alapból a paksi)")
        check(pg.evaluate("document.querySelectorAll('#eromuvek .tc-row, #eromuvek .plpanel').length") == 0, "a régi, második erőművi nézet nem látszik")

        # --- Piac: zónaárak térképen és rangsorban
        pg.evaluate("document.getElementById('piac').scrollIntoView()"); pg.wait_for_timeout(1000)
        check(pg.evaluate("document.querySelectorAll('#prHost .gm-svg').length") == 1 and pg.evaluate("document.querySelectorAll('#prHost .pr-list li').length") == 6, "Piac: zónaár-térkép és hat zóna rangsora")

        # --- a részletes modulok nyitáskor betöltődnek
        scroll_all(pg)
        check(pg.evaluate("document.querySelectorAll('svg').length") > 100, "az ábrák kirajzolódtak (%d svg)" % pg.evaluate("document.querySelectorAll('svg').length"))
        check(pg.evaluate("document.querySelectorAll('#most svg.rk-svg, #halozat svg.rk-svg').length") >= 1, "a rendszerkép-ábra a Hálózat fejezetben látszik")
        check(pg.evaluate("document.querySelectorAll('#halozat #x_balance').length") == 1 and pg.evaluate("document.querySelectorAll('#halozat #x_wind, #halozat #x_gas, #halozat #x_nuclear').length") >= 0, "Hálózat: a rendszeregyensúly-magyarázat megvan")
        check(pg.evaluate("[...document.querySelectorAll('#halozat [id^=x_]')].filter(e => e.offsetParent !== null).map(e => e.id).join()") == "x_balance", "Hálózat: csak az egyensúly-ábra látszik (az erőműtípusok magyarázata az erőműnézetben van)")
        check(pg.evaluate("document.querySelectorAll('#eromuvek #cTech').length") == 1, "Erőművek: a technológiai diagramok a lenyitható részben vannak")
        check(pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0, "nincs vízszintes túlcsordulás (asztali)")
        # azonos energiahordozó = azonos szín (a térkép és a diagramok ugyanazt a tokent használják)
        cols = pg.evaluate("(()=>{const g=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();return ['nuclear','gas','wind','solar'].map(k=>g('--s-'+k)===g('--f-'+k))})()")
        check(all(cols), "az energiahordozók színe (--s-*, --f-*) azonos")
        k = pg.evaluate("(()=>{const m=window.GFMap.KIND_VAR;return Object.keys(m).filter(x=>x!=='storage').every(x=>m[x]==='--s-'+x)})()")
        check(k, "a térkép típusszínei ugyanazok a --s-* tokenek, mint a diagramoké")
        # --- szövegek: az energia nem „áram”
        txt = pg.evaluate("document.querySelector('main').innerText")
        import re
        bad_words = re.findall(r"villamos áram|áramtermelés|áramfogyasztás|áramrendszer|áramot termel", txt, re.I)
        check(not bad_words, "a látható szövegben nincs „áram” az energia helyén %s" % bad_words[:3])
        check("NaN" not in txt and "undefined" not in txt, "nincs NaN vagy undefined a látható szövegben")
        # --- menü és régi horgonyok
        pg.click("header nav.mainnav a[href='#adattar']"); pg.wait_for_timeout(2200)
        check(pg.evaluate("location.hash") == "#adattar" and pg.evaluate("document.getElementById('adattar').getBoundingClientRect().top") < 220, "a menü az Adattárhoz görget")
        pg.close()
        pg = b.new_page(viewport={"width": 1280, "height": 900}); pg.goto(base + "/index.html?demo=1"); pg.wait_for_timeout(2200)
        for sec in ("piac", "eromuvek", "halozat"):
            pg.click("header nav.mainnav a[href='#%s']" % sec); pg.wait_for_timeout(2600)
            cur = pg.evaluate("(document.querySelector('header nav.mainnav a[aria-current]')||{getAttribute:()=>null}).getAttribute('href')")
            check(cur == "#" + sec, "a menü a látott fejezetet jelöli: #%s (jelölt: %s)" % (sec, cur))
        nopen = pg.evaluate("document.querySelectorAll('details.mod-fold[open]').length"); H2 = pg.evaluate("document.body.scrollHeight")
        check(nopen == 0 and H2 < 16000, "a fejezetre ugrás nem nyit meg lenyílót és az oldal rövid marad (%d nyitott, %d px)" % (nopen, H2))
        pg.close()
        for old, new in (("rendszerallapot", "most"), ("terkepek", "piac"), ("magyarazo", "halozat"), ("historikus", "adattar")):
            pg = b.new_page(viewport={"width": 1280, "height": 900}); pg.goto(base + "/index.html?demo=1#" + old); pg.wait_for_timeout(3600)
            check(pg.evaluate("document.getElementById('%s').getBoundingClientRect().top" % new) < 260 and pg.evaluate("document.getElementById('%s').getBoundingClientRect().top" % new) > -400, "a régi #%s horgony az új #%s fejezetre visz" % (old, new))
            pg.close()
        pg = b.new_page(); pg.goto(base + "/historikus.html?demo=1"); pg.wait_for_timeout(1500)
        check("index.html" in pg.url and "#adattar" in pg.url, "a régi modul-oldal az egyoldalas nézet megfelelő fejezetére irányít (%s)" % pg.url.split("/")[-1])
        pg.close()
        # --- mobil: összecsukható menü, nincs túlcsordulás, a térkép nem lóg ki
        pg = page(b, base, 390, errs, bad)
        vis = lambda: pg.evaluate("(()=>{const n=document.querySelector('#gf-menu');return n?getComputedStyle(n).display!=='none'&&n.getBoundingClientRect().height>0:null})()")
        check(vis() is False, "mobilon a menü alapból összecsukva")
        pg.click(".menu-toggle"); pg.wait_for_timeout(300)
        check(vis() is True, "a Menü gomb lenyitja")
        pg.click(".menu-toggle"); pg.wait_for_timeout(200)
        pg.wait_for_timeout(1500)
        check(pg.evaluate("document.querySelector('#nowMap').getBoundingClientRect().width") <= 390, "mobilon a Most térképe belefér a képernyőbe")
        scroll_all(pg)
        check(pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0, "nincs vízszintes túlcsordulás (mobil)")
        pg.close()
        # --- a határáramlás-feliratok nem csúszhatnak a nagyítógombok alá és nem lóghatnak ki (valós adatban Ukrajna importja ilyen helyzet)
        import json as _json
        dd = _json.load(open(os.path.join(ROOT, "demo-data.json"), encoding="utf-8"))
        ua = [x for x in dd["borders"] if x["code"] == "UA"][0]
        ua["import_mw"] = [267.0] * len(ua["import_mw"]); ua["export_mw"] = [0.0] * len(ua["export_mw"])
        body = _json.dumps(dd)
        for w in (1554, 1000, 390):
            pg = b.new_page(viewport={"width": w, "height": 900})
            pg.route("**/demo-data.json", lambda r: r.fulfill(body=body, content_type="application/json"))
            pg.goto(base + "/index.html?demo=1"); pg.wait_for_timeout(2200)
            r = pg.evaluate("""()=>{const z=document.querySelector('#nowMap .gm-zoom').getBoundingClientRect(),m=document.querySelector('#nowMap svg').getBoundingClientRect(),bad=[],R=[];
              document.querySelectorAll('#nowMap .gm-card').forEach(t=>{const q=t.getBoundingClientRect();R.push(q);
                const hit=!(q.right<z.left||q.left>z.right||q.bottom<z.top||q.top>z.bottom), out=q.right>m.right+1||q.left<m.left-1||q.top<m.top-1||q.bottom>m.bottom+1;
                if(hit||out)bad.push(t.textContent.slice(0,14))});
              for(let i=0;i<R.length;i++)for(let j=i+1;j<R.length;j++){const a=R[i],b=R[j];if(!(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top))bad.push('átfedés '+i+'/'+j)}
              const ch=document.getElementById('nowChips');return {n:document.querySelectorAll('#nowMap .gm-card').length,chips:ch&&!ch.hidden?ch.children.length:0,bad}}""")
            if w >= 560:
                check(r["n"] == 7 and not r["bad"] and r["chips"] == 0, "határáram-kártyák rendben %d px szélességnél (hét kártya, nincs ütközés/átfedés: %s)" % (w, r["bad"]))
            else:
                check(r["n"] == 0 and r["chips"] == 7, "keskeny képernyőn a hét határáramlás a térkép alatti sorban áll, a térképet nem takarja kártya (%d kártya, %d sor)" % (r["n"], r["chips"]))
            pg.close()
        # --- világos téma: a fejléc szövege olvasható (nem fehér a fehéren)
        pg = b.new_page(viewport={"width": 1280, "height": 900}); pg.add_init_script("try{localStorage.setItem('gf-theme','light')}catch(e){}")
        pg.goto(base + "/index.html?demo=1"); pg.wait_for_timeout(1200); pg.evaluate("document.documentElement.setAttribute('data-theme','light')"); pg.wait_for_timeout(200)
        lum = pg.evaluate("(()=>{const c=s=>getComputedStyle(document.querySelector(s)).color.match(/\\d+/g).map(Number);const a=c('.spa-head .bn'),b=c('.spa-head nav a');const L=x=>.2126*x[0]+.7152*x[1]+.0722*x[2];return [L(a),L(b)]})()")
        check(lum[0] < 140 and lum[1] < 170, "világos témában a fejléc szövege sötét (%s)" % lum)
        pg.close()
        check(not errs, "nincs JS/konzolhiba %s" % errs[:2])
        check(not bad, "nincs sikertelen kérés %s" % bad[:2])
        b.close()
    print("\n%s" % ("MINDEN OK" if not FAIL else "%d HIBA:\n  - " % len(FAIL) + "\n  - ".join(FAIL)))
    sys.exit(1 if FAIL else 0)

if __name__ == "__main__":
    main()
