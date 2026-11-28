#!/usr/bin/env bash
# Gyors helyi ellenőrzés commit előtt (kb. 1 perc): minden böngésző nélküli teszt + a megadott oldalak böngészős vizsgálata.
# Használat:  bash scripts/gyors_teszt.sh            -> csak a böngésző nélküli tesztek
#             bash scripts/gyors_teszt.sh index adatok -> + a nevükben ezt tartalmazó böngészős vizsgálatok
# A teljes böngészős sor (kb. 10 perc): python -I tests/test_pages.py   (nagyobb változtatás előtt/után elég egyszer)
set -u
cd "$(dirname "$0")/.."
fail=0
for t in tests/test_*.py; do
  case "$t" in *test_pages.py) continue;; esac
  python -I "$t" >/tmp/gt.out 2>&1 && echo "ok   $t" || { echo "HIBA $t"; tail -5 /tmp/gt.out; fail=1; }
done
for t in tests/test_*.js; do node "$t" >/tmp/gt.out 2>&1 && echo "ok   $t" || { echo "HIBA $t"; tail -5 /tmp/gt.out; fail=1; }; done
if [ $# -gt 0 ]; then python -I tests/test_pages.py "$@" || fail=1; fi
[ $fail -eq 0 ] && echo "MINDEN OK" || echo "VAN HIBA"
exit $fail
