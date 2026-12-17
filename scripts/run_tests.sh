#!/usr/bin/env bash
# Az automatikus tesztek (gyűjtők kitalált klienssel, hálózat nélkül; a böngészős kódrészek Node-ban). Az update.yml hívja.
# Új teszt felvétele: ide írjuk, nem a workflow-fájlba.
set -e
cd "$(dirname "$0")/.."
python -I tests/test_collector.py
python -I tests/test_freq.py
python -I tests/test_energycharts.py
python -I tests/test_hupx.py
python -I tests/test_ovf.py
python -I tests/test_outlook.py
node tests/test_gfovf.js
node tests/test_gfscheme.js
node tests/test_gfexplain.js
node tests/test_gfplant.js
python -I tests/test_jao.py
python -I tests/test_jao_core.py
python -I tests/test_weather.py
python -I tests/test_wxgrid.py
python -I tests/test_publish.py
python -I tests/test_site.py
python -I tests/test_plants.py
python -I tests/test_tokens.py
node tests/test_gfplants.js
node tests/test_gfhome.js
node tests/test_gfquality.js
node tests/test_gfday.js
node tests/test_gfwx.js
python -I tests/test_wxhist.py
python -I tests/test_status.py
python -I tests/test_fill_gaps.py
python -I tests/test_gentle.py
python -I tests/test_collector_errors.py
python -I tests/test_inertia.py
python -I tests/test_fingrid.py
node tests/test_gfinertia.js
node tests/test_gfhist.js
node tests/test_gfhomefb.js
node tests/test_gfan.js
node tests/test_gfmap.js
node tests/test_gffield.js
node tests/test_gfwx3.js
node tests/test_gfgas3.js
node tests/test_gfmarket3.js
python -I tests/test_gasbuild.py
node tests/test_gfplants3.js
node tests/test_gfoutage.js
node tests/test_gfcnec.js
node tests/test_gftour.js
node tests/test_gfsecdata.js
node tests/test_gfpano.js
node tests/test_gfmotion.js
python -I tests/test_entsoe_pdf.py
node tests/test_gfnow.js
node tests/test_gfsystem.js
node tests/test_gfsankey.js
node tests/test_gfalert.js
