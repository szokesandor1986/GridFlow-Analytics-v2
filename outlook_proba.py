#!/usr/bin/env python3
"""Próba: az outlook.py lekéréseit valódi adaton futtatja, és elmenti a nyers válaszokat meg a feldolgozott eredményt.

Nem tesz közzé semmit. A kulcs csak a SECURITY_TOKEN fejlécben megy, fájlba és naplóba nem kerül.
Használat: python outlook_proba.py CÉLMAPPA
"""
import datetime as dt
import json
import os
import sys
import time

import outlook

MAX_RAW = 300_000   # egy nyers válaszból legfeljebb ennyi bájtot mentünk


def main():
    token = os.environ.get("ENTSOE_TOKEN", "").strip()
    if not token:
        sys.exit("Hiányzik az ENTSOE_TOKEN.")
    dest = sys.argv[1]
    os.makedirs(dest, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc)
    data, errors, raw = {}, {}, {}
    for key, parse, params in outlook.queries(now):
        try:
            content = outlook.http_get(token, params)
            docs = outlook.xml_documents(content)
            raw[key] = {"documents": len(docs), "bytes": sum(len(d) for d in docs)}
            if docs:
                with open(os.path.join(dest, key + ".xml"), "wb") as f:
                    f.write(docs[0].replace(token.encode(), b"***")[:MAX_RAW])
            series = outlook.parse_series(content)
            raw[key]["series"] = len(series)
            data[key] = parse(series)
        except Exception as e:   # egy adatkör hibája nem állítja meg a többit
            errors[key] = ("%s: %s" % (type(e).__name__, e)).replace(token, "***")[:300]
        print("%-22s %s" % (key, errors.get(key, "rendben")))
        time.sleep(1)
    result = {"generated_utc": outlook.iso(now), "data": data, "errors": errors, "raw": raw}
    with open(os.path.join(dest, "outlook.json"), "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
