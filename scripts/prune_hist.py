#!/usr/bin/env python3
"""A KÖZZÉTETT hist/ mappa karcsúsítása: a forgó tömeg óránkénti partícióiból csak a HU, a CE és a NORD marad.

A teljes tár (a data ágon) minden zóna óránkénti forgó tömeg adatát tartalmazza; a közzétett oldalnak a többi zónához elég a napi, heti,
havi és éves összesítő. A manifestet is javítja: a kihagyott partíciók évei és fájljai kikerülnek belőle, hogy az oldal ne kérjen
nem létező fájlt. Használat:  python scripts/prune_hist.py dist/hist
"""
import json
import os
import sys

KEEP_ZONES = ("HU", "CE", "NORD")
PRUNE_CATS = ("inertia", "inv_gen")


def prune(root):
    """Visszaadja (törölt fájlok száma, felszabadított bájtok)."""
    base = os.path.join(root, "h")
    removed, freed, gone = 0, 0, set()
    if not os.path.isdir(base):
        return 0, 0
    for zone in sorted(os.listdir(base)):
        if zone in KEEP_ZONES:
            continue
        zd = os.path.join(base, zone)
        for year in sorted(os.listdir(zd)):
            yd = os.path.join(zd, year)
            for cat in PRUNE_CATS:
                f = os.path.join(yd, cat + ".json")
                if os.path.isfile(f):
                    freed += os.path.getsize(f)
                    os.remove(f)
                    removed += 1
                    gone.add((zone, cat))
                    gone.add(f"h/{zone}/{year}/{cat}.json")
            if not os.listdir(yd):
                os.rmdir(yd)
        if not os.listdir(zd):
            os.rmdir(zd)
    mp = os.path.join(root, "manifest.json")
    if os.path.isfile(mp):
        with open(mp, encoding="utf-8") as fh:
            man = json.load(fh)
        for zone, cat in [g for g in gone if isinstance(g, tuple)]:
            c = man.get("zones", {}).get(zone, {}).get("cats", {}).get(cat)
            if c is not None:
                c["years"] = []
        man["files"] = {k: v for k, v in man.get("files", {}).items() if k not in gone}
        with open(mp, "w", encoding="utf-8") as fh:
            json.dump(man, fh, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return removed, freed


def main():
    if len(sys.argv) != 2:
        sys.exit("használat: prune_hist.py <hist könyvtár>")
    n, b = prune(sys.argv[1])
    print(f"Karcsúsítás: {n} óránkénti forgó tömeg partíció kihagyva, {b / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
