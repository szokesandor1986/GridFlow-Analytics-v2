#!/usr/bin/env python3
"""Friss-e még egy már közzétett adatfájl? Ezzel nem kérdezzük le újra feleslegesen a forrásokat.

Használat (a workflow-ból):  python freshness.py FÁJL PERC
Kilépési kód 0: a fájl `generated_utc` mezője PERC percnél fiatalabb, a lekérés kihagyható.
Kilépési kód 1: nincs ilyen fájl, nem olvasható, nincs benne időbélyeg, vagy elég régi: le kell kérni.
"""
import datetime as dt
import json
import sys


def age_minutes(path, now=None):
    """A fájl kora percben a saját `generated_utc` mezője szerint; None, ha nem állapítható meg."""
    try:
        with open(path, encoding="utf-8-sig") as f:
            stamp = json.load(f).get("generated_utc")
        when = dt.datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))
        if when.tzinfo is None:
            return None
    except (OSError, ValueError, AttributeError):
        return None
    now = now or dt.datetime.now(dt.timezone.utc)
    return (now - when).total_seconds() / 60


def is_fresh(path, minutes, now=None):
    age = age_minutes(path, now)
    return age is not None and -5 <= age < minutes


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 2:
        print(__doc__)
        return 2
    path, minutes = argv[0], float(argv[1])
    if is_fresh(path, minutes):
        print("Friss (%.0f perces, küszöb %.0f): a forrást most nem kérdezzük." % (age_minutes(path), minutes))
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
