"""A földgáz-vezetékréteg építése (scripts/build_gas.py): üzemeltető-osztályok, rövid nevek, szűrések, a kimeneti fájl épsége."""
import json, os, re, sys, importlib.util

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
spec = importlib.util.spec_from_file_location("build_gas", os.path.join(ROOT, "scripts", "build_gas.py"))
B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
n = fail = 0


def ok(c, m):
    global n, fail
    n += 1
    if not c:
        fail += 1
        print("  HIBA", m)


ok(B.cls("FGSZ Zrt.") == "hu" and B.cls("FGSZ ZRt") == "hu" and B.cls("FGSZ Földgázszállító Zrt.") == "hu", "az FGSZ minden írásmódja magyar átviteli")
ok(B.cls("Gas Connect Austria GmbH") == "tso" and B.cls("Trans Austria Gasleitung GmbH") == "tso" and B.cls("eustream, a.s.") == "tso" and B.cls("Plinacro") == "tso" and B.cls("Укртрансгаз") == "tso", "a szomszédos átviteli üzemeltetők")
ok(B.cls("Wiener Netze") == "dist" and B.cls("") == "dist" and B.cls(None) == "dist", "elosztó és ismeretlen üzemeltető")
ok(B.short("FGSZ Földgázszállító Zrt.") == "FGSZ" and B.short("Netz Niederösterreich GmbH") == "Netz NÖ" and B.short("Gasconnect Austria GmbH") == "Gas Connect Austria" and B.short("") == "", "rövid üzemeltetőnevek")
ok(abs(B.km([[19.0, 47.0], [19.0, 48.0]]) - 110.57) < 0.5 and B.km([[19, 47]]) == 0, "vonalhossz km-ben")
d = {"source": "t", "fetched": "2026-01-01", "bbox": "0,0,1,1",
     "lines": [{"o": "Wiener Netze", "l": [[16.0001, 48.0001], [16.0002, 48.0002]]},            # kerekítés után egy pont: kiesik
               {"o": "FGSZ Zrt.", "d": 800.0, "p": 75.0, "n": "Gerincvezeték", "l": [[19.0, 47.0], [19.0, 47.5], [19.0, 47.5], [19.2, 47.9]]},
               {"o": "Plinacro", "l": [[16.0, 45.0], [16.5, 45.5]]}, {"l": [[17, 46], [17.4, 46.2]]}],
     "sites": [{"n": "Városföld kompresszorállomás", "x": 19.12345, "y": 46.9, "o": "FGSZ Zrt."}, {"n": "Gáz fáklya", "x": 1, "y": 1}, {"n": "Légsűrítő kompresszor", "x": 1, "y": 1},
               {"n": "Erdgasspeicher Schönkirchen", "x": 16.9, "y": 48.4, "o": "OMV"}, {"n": "Valami", "x": 17, "y": 47}, {"n": "Kompresszor", "o": "FGSZ"}]}
g = B.build(d)
ok(len(g["lines"]) == 3, "az egy pontra kerekedő vonal kiesik (%d)" % len(g["lines"]))
ok(g["lines"][-1]["c"] == "hu" or g["lines"][0]["c"] == "dist", "a magyar vezeték kerül utolsónak (legfelülre rajzolva) (%s)" % [o["c"] for o in g["lines"]])
hu = [o for o in g["lines"] if o["c"] == "hu"][0]
ok(hu["d"] == 800 and hu["p"] == 75 and hu["n"] == "Gerincvezeték" and hu["o"] == "FGSZ" and len(hu["l"]) == 3, "az ismétlődő pont kiesik, az átmérő egész szám (%s)" % hu)
ok(hu["l"][0] == [19.0, 47.0] and all(len(str(c).split(".")[-1]) <= 3 for p in hu["l"] for c in p), "3 tizedesre kerekített koordináta")
ok(len(g["sites"]) == 2 and {s["k"] for s in g["sites"]} == {"comp", "stor"}, "csak kompresszor és tároló marad; fáklya, légsűrítő, névtelen, koordináta nélküli kimarad (%s)" % g["sites"])
ok(g["sites"][0]["x"] == 19.123 and g["sites"][0]["o"] == "FGSZ", "a létesítmény koordinátája kerekített, az üzemeltető rövid")
ok(g["km"]["hu"] > 80 and g["km"]["tso"] > 50, "osztályonkénti hossz")
# a valódi kimenet (ha van)
out = os.path.join(ROOT, "assets", "gfgrid-gas.js")
if os.path.exists(out):
    t = open(out, encoding="utf-8").read()
    ok(t.startswith("/* GridFlow") and "window.GFGasPipes=" in t, "a kimenet a várt fejléccel indul")
    j = json.loads(t[t.index("{"):t.rindex("}") + 1])
    ok(len(j["lines"]) > 100 and len(j["sites"]) > 3 and set(j["km"]) <= {"hu", "tso", "dist"}, "a valódi kimenet tartalma elég")
    ok(all(14 < p[0] < 26 and 44 < p[1] < 50 for o in j["lines"] for p in o["l"]), "minden pont a Kárpát-medence környékén van")
    ok(all(o["c"] in ("hu", "tso", "dist") and len(o["l"]) >= 2 for o in j["lines"]), "minden vonalnak osztálya és legalább két pontja van")
    ok("ODbL" in j["src"], "a forrásmegjelölés (ODbL) a fájlban van")
print("HIBA: %d / %d" % (fail, n) if fail else "Gázréteg-építés: minden teszt rendben (%d)" % n)
sys.exit(1 if fail else 0)
