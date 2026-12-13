"""Run from the repository root with Python Playwright and local Chrome.
Only local demo fixtures are served. Optional screenshots go to GRIDFLOW_TEST_OUTPUT.
"""
import os
import xml.etree.ElementTree as ET
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(browser, url, width, theme):
    p = browser.new_page(viewport={"width": width, "height": 900}, has_touch=True, reduced_motion="reduce")
    errors = []
    p.on("pageerror", lambda exc: errors.append(str(exc)))
    p.set_default_timeout(12000)
    p.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
    p.goto(url + "index.html?demo&lang=en")
    loc = p.locator
    p.wait_for_selector(".network-inspector")
    if loc("html").get_attribute("data-theme") != theme:
        loc("#themeBtn").click()
    assert loc("html").get_attribute("data-theme") == theme
    out = os.environ.get("GRIDFLOW_TEST_OUTPUT")

    def snapshot(sel, name):
        if out:
            loc(sel).first.screenshot(path=str(Path(out) / f"{width}-{theme}-{name}.png"), animations="disabled", style="body>header, .gfbar, #gfbar, .gftop, .topbar { visibility:hidden!important; }")

    def settle():
        p.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1"), (width, theme, "overflow")
        assert not errors, errors

    settle()
    assert "reported generation and unit data" in loc("#eromuvek .sec-sub").first.text_content()
    assert "Gas storage, cross-border gas flows" in loc("#gaz .sec-sub").first.text_content()
    snapshot("#nowMapBox", "map")
    loc("#nowWatch summary").first.click()
    p.wait_for_selector("#nowWatch .fg-how", state="attached")
    p.wait_for_function("document.querySelector('#nowWatch .banner.demo')?.textContent.includes('DEMO DATA')")
    loc("#nowWatch .fg-how summary").click()
    settle()
    assert loc("#nowWatch [data-check]").count() == 4
    assert "Unplanned outages" in loc("#nowWatch").inner_text()
    assert loc("#nowWatch [data-check] td").first.get_attribute("data-l") == "Indicator"
    snapshot("#nowWatch", "monitor")
    p.evaluate("GFI18n.set('hu')")
    assert "Nem tervezett kiesés" in loc("#nowWatch").inner_text()
    assert "érvényes óra" in loc("#nowEnergySummary").inner_text()
    assert "Napi termelési szerkezet" in loc("#nowGenerationSummary").inner_text()
    assert "névleges" in loc("#nowMap .gm-p").first.get_attribute("aria-label").lower()
    p.evaluate("GFI18n.set('en')")
    settle()
    assert loc("#nowWatch .fg-how").evaluate("d=>d.open")
    assert loc("#nowEnergySummary > div").count() == 6
    assert "valid hours" in loc("#nowEnergySummary").inner_text()
    assert loc("#nowGenerationSummary strong").count() == 8
    assert "Daily generation mix" in loc("#nowGenerationSummary").inner_text()
    assert "Nameplate" in loc("#nowMap .gm-p").first.get_attribute("aria-label")
    loc('#nowMap .gm-p[data-id="paks"]').press("Enter")
    assert "Last reported output" in loc(".network-mode-data").inner_text()
    snapshot("#nowMapBox", "plant")
    loc('[data-mode="grid"]').first.click()
    sel = loc(".network-inspector select")
    sel.select_option("0")
    assert loc("#nowMap path.gm-sel").get_attribute("d") == p.evaluate("GFGridDataHU.lines[0].d")
    loc('#nowGridLg li[data-k="110"]').click()
    assert sel.input_value() == "-1"
    assert not loc(".network-inspector dd").count()
    sub = loc('#nowMap [data-sub-index="0"]')
    sub.evaluate("g=>g.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))")
    assert "Pécs" in loc(".network-inspector dl").inner_text()
    assert sub.get_attribute("aria-pressed") == "true"
    loc("#nlGrid").uncheck()
    assert sel.input_value() == "-1"
    loc("#nlGrid").check()
    loc('#nowMap [data-z="in"]').click()
    if width < 500:
        svg = loc("#nowMap .gm-svg")
        assert svg.evaluate("""node=>{
          const v=node.querySelector(".gm-vp");
          const before=v.getAttribute("transform");
          const event=(type,id,x)=>node.dispatchEvent(new PointerEvent(type,{bubbles:true,
            pointerType:"touch",pointerId:id,clientX:x,clientY:100}));
          event("pointerdown",1,100);event("pointerdown",2,140);
          event("pointermove",2,180);
          const changed=v.getAttribute("transform")!==before;
          event("pointerup",1,100);event("pointerup",2,180);
          return changed;
        }""")
    loc('#nowMap [data-z="reset"]').click()
    for mode in ["cnec", "eu", "system"]:
        loc(f'#nowMapBox [data-mode="{mode}"]').click()
        if mode == "eu":
            p.wait_for_function("document.querySelector('.network-mode-data').innerText.includes('Countries with prices')")
        settle()
    p.evaluate("GFSpa.ensure('piac')")
    loc("#pmRange").wait_for()
    loc('#prHost [data-t="delta"]').click()
    interval = loc("#pmRange").input_value()
    assert "Physical flows and market constraints require separate data." in loc("#pmHelp").inner_text()
    assert loc("#pmPlay").get_attribute("aria-label") == "Play"
    p.evaluate("GFI18n.set('hu')")
    assert "piaci kapacitáskorlátokat" in loc("#pmHelp").inner_text()
    assert loc('#prHost [data-t="delta"]').get_attribute("aria-pressed") == "true"
    assert loc("#pmRange").input_value() == interval
    p.evaluate("GFI18n.set('en')")
    assert "Countries ranked by price" in loc("#pmRank").inner_text()
    settle()
    loc("#wxRange").wait_for()
    rain = loc('#wxHost [data-l="precipitation"]')
    rain.click()
    loc("#wxRange").press("Home")
    loc("#wxParks").check()
    plant = loc("#wxMap .gm-p").first
    plant.press("Enter")
    selected = loc("#wxPick h3").inner_text()
    assert loc("#wxMap .gm-p.gm-sel").count() == 1
    def weather_probe():
        loc("#wxMap .gm-svg").evaluate("""svg=>{
          const pin = svg.querySelector(".gm-wxpin");
          const point = svg.createSVGPoint().matrixTransform(pin.getScreenCTM());
          svg.dispatchEvent(new PointerEvent("pointermove", {
            pointerType:"mouse", clientX:point.x, clientY:point.y, bubbles:true
          }));
        }""")
        return loc("#wxMap .gm-tip").inner_text()

    assert "Precipitation:" in weather_probe()
    assert "Source: synthetic demo data" in loc("#wxSrc").inner_text()
    assert "Precipitation (mm/h)" in loc("#wxLegend").inner_text()
    assert loc("#wxRange").get_attribute("aria-label") == "Forecast time"
    assert "Estimated generation for this hour" in loc("#wxEst").inner_text()
    p.evaluate("GFI18n.set('hu')")
    assert "Csapadék (mm/óra)" in loc("#wxLegend").inner_text()
    assert "Csapadék:" in weather_probe()
    assert loc("#wxPick h3").inner_text() == selected
    assert loc("#wxMap .gm-p.gm-sel").count() == 1
    assert rain.get_attribute("aria-pressed") == "true"
    assert loc("#wxRange").input_value() == "0"
    assert loc("#wxParks").is_checked()
    p.evaluate("GFI18n.set('en')")
    assert "national average and selected location" in loc("#wxChart svg").get_attribute("aria-label")
    assert "Precipitation (mm/h)" in loc("#wxLegend").inner_text()
    settle()
    snapshot("#wxHost", "weather")
    loc("#gzRange").wait_for()
    storage = loc('#gzHost [data-t="storage"]')
    flows = loc('#gzHost [data-t="flows"]')
    lng = loc('#gzHost [data-t="lng"]')
    pipes = loc('#gzHost [data-t="pipes"]')
    assert "Countries ranked by storage fullness" in loc("#gzRank").inner_text()
    loc('#gzRank [data-c="DE"]').click()
    assert loc("#gzSel h3").inner_text() == "Germany"
    loc("#gzRange").press("ArrowLeft")
    gas_day = loc("#gzRange").input_value()
    p.evaluate("GFI18n.set('hu')")
    assert loc("#gzSel h3").inner_text() == "Németország"
    assert storage.get_attribute("aria-pressed") == "true"
    assert loc("#gzRange").input_value() == gas_day
    p.evaluate("GFI18n.set('en')")
    assert loc("#gzRange").get_attribute("aria-label") == "Gas day"
    assert loc('#gzMap .gm-cn[data-c="SK"]').text_content() == "Slovakia"
    if width < 500:
        flows.tap()
    else:
        flows.click()
    assert "border points reported data" in loc("#gzSel").inner_text()
    assert "GWh/day" in loc("#gzSel").inner_text()
    assert "imports + exports" in loc("#gzChart svg").get_attribute("aria-label")
    lng.click()
    assert "terminals reported data" in loc("#gzSel").inner_text()
    assert loc("#gzMap .gz-lng").count() > 0
    pipes.click()
    assert "Actual pipeline flows are unavailable." in loc("#gzSel").inner_text()
    assert loc("#gzMap .gz-pp").count() > 0
    assert "Compressor station" in loc("#gzLegend").inner_text()
    legend = loc("#gzLegend").bounding_box()
    gas_map = loc("#gzMap").bounding_box()
    if width <= 560:
        assert legend["y"] >= gas_map["y"] + gas_map["height"]
    else:
        assert legend["y"] < gas_map["y"] + gas_map["height"]
    assert "synthetic demo data" in loc("#gzSrc").inner_text()
    settle()
    snapshot("#gzHost", "gas-pipes")
    network = loc("#halozat")
    assert "How the grid balances generation and demand" in network.locator(".sec-sub").inner_text()
    assert "Generation and demand (ENTSO-E)" in network.locator(".sec-data").inner_text()
    technical = network.locator('.mod[data-src="muszaki.html"]')
    technical.locator("#fq_minLegend").get_by_text("Minute mean", exact=True).wait_for()
    technical.locator('#fq_win [data-k="14"]').click()
    assert technical.locator("#fq_histLegend").get_by_text("Past 14 days", exact=True).count() == 1
    stress = network.locator('.mod[data-src="stresszradar.html"]')
    indicator = stress.locator('[data-id="imb_short_avg"]')
    p.evaluate("history.replaceState(history.state, '', '#halozat')")
    indicator.click()
    assert "bal-ind=imb_short_avg" in p.url and p.url.endswith("#halozat") and "lang=en" in p.url
    assert stress.locator("#detTitle").inner_text() == "Shortfall imbalance price, daily mean"
    assert "at least 30 prior days are required" in stress.locator("#cHow").inner_text()
    network.locator('details.mod-fold').filter(has=loc('.mod[data-src="forgotomeg.html"]')).locator(":scope > summary").click()
    inertia = network.locator('.mod[data-src="forgotomeg.html"]')
    inertia.locator("#chE svg").first.wait_for()
    if width <= 390:
        assert inertia.locator("#cWin").evaluate("e => getComputedStyle(e).position") == "static"
    inertia.locator("#dpChips").get_by_role("button", name="1,000 MW").click()
    assert "inertia-dp=1000" in p.url and "bal-ind=imb_short_avg" in p.url
    assert "Estimated rotational energy" in inertia.locator("#chE").get_attribute("aria-label")
    assert "The model uses H = 0 for solar and wind plants." in inertia.locator("#cHow").inner_text()
    assert inertia.locator(".inertia-age").count() == 0
    p.evaluate("GFI18n.set('hu')")
    assert "Percátlag" in technical.locator("#fq_minLegend").inner_text()
    assert technical.locator('#fq_win [data-k="14"]').get_attribute("aria-pressed") == "true"
    assert stress.locator("#detTitle").inner_text() == "Hiány-oldali eltérési ár, napi átlag"
    assert indicator.get_attribute("aria-pressed") == "true"
    assert "Becsült forgó tömeg" in inertia.locator("#chE").get_attribute("aria-label")
    assert "A nap- és szélerőművek H értéke nulla." in inertia.locator("#cHow").inner_text()
    assert "1" in inertia.locator('#dpChips [aria-pressed="true"]').inner_text()
    p.evaluate("GFI18n.set('en')")
    assert "Minute mean" in technical.locator("#fq_minLegend").inner_text()
    assert "Initial RoCoF" in inertia.locator("#chRoc").get_attribute("aria-label")
    settle()
    snapshot("#halozat #fq_cMin", "frequency")
    snapshot('#halozat .mod[data-src="stresszradar.html"] #cDet', "balancing")
    snapshot('#halozat .mod[data-src="forgotomeg.html"] #cE', "inertia")
    gas = loc('#gaz .mod[data-src="foldgaz.html"]').locator
    loc("#gaz details.mod-fold > summary").first.click()
    gas("#gz_areaChips button").first.wait_for()
    gas('#gz_cWin [data-k="30"]').click()
    assert gas("#gz_cWin").evaluate("e => getComputedStyle(e).position") == ("static" if width <= 640 else "sticky")
    gas("#gz_areaChips").get_by_role("button", name="Germany", exact=True).click()
    gas("#gz_flowMap > svg[role=img]").wait_for()
    gas("#gz_mapSlider").press("ArrowLeft")
    gas_date = gas("#gz_mapSlider").input_value()
    assert gas("#gz_cSeason h2").inner_text() == "Storage fullness by gas year"
    assert "Source: GIE AGSI+" in gas("#gz_cSeason").evaluate("e => getComputedStyle(e, '::after').content")
    assert gas("#gz_flowTable th").first.inner_text() == "Border point"
    assert "Demo data" in gas("#meta").inner_text()
    p.evaluate("GFI18n.set('hu')")
    assert gas("#gz_cSeason h2").inner_text() == "Töltöttség gázévenként"
    assert "Forrás: GIE AGSI+" in gas("#gz_cSeason").evaluate("e => getComputedStyle(e, '::after').content")
    assert gas('#gz_areaChips [aria-pressed="true"]').inner_text() == "Németország"
    assert gas('#gz_cWin [data-k="30"]').get_attribute("aria-pressed") == "true"
    assert gas("#gz_mapSlider").input_value() == gas_date
    p.evaluate("GFI18n.set('en')")
    assert gas('#gz_areaChips [aria-pressed="true"]').inner_text() == "Germany"
    assert gas("#gz_lngCountries th").first.inner_text() == "Country"
    assert gas("#gz_cRemit h2").inner_text() == "Gas infrastructure outages reported by HUPX"
    loc("#gaz .fold-nav[data-auto]").get_by_role("button", name="Storage fullness by gas year").wait_for()
    settle()
    snapshot('#gaz .mod[data-src="foldgaz.html"] #gz_cSeason', "gas-year")
    weather = loc('#idojaras .mod[data-src="idojaras.html"]').locator
    loc("#idojaras details.mod-fold > summary").first.click()
    weather("#winChips button").first.wait_for()
    weather("#winChips button").first.click()
    weather("#placeChips button").filter(has_text="Budapest").click()
    assert "Synthetic demo data" in weather("#meta").inner_text()
    assert "Hungary now and over the next 24 hours" in weather("#cNow h2").inner_text()
    assert "Global irradiance" in weather("#sunChart svg[tabindex]").get_attribute("aria-label")
    assert weather("#placeTable th").first.inner_text() == "Location"
    weather("#relBody .relfig").first.wait_for()
    relation_year = weather('#relYears [aria-pressed="true"]').inner_text()
    assert "Weather and electricity system correlations" == weather("#h-rel").inner_text()
    p.evaluate("GFI18n.set('hu')")
    assert "±1 nap" == weather('#winChips [aria-pressed="true"]').inner_text()
    assert weather("#placeChips button").filter(has_text="Budapest").get_attribute("aria-pressed") == "true"
    assert weather('#relYears [aria-pressed="true"]').inner_text() == relation_year
    assert weather("#placeTable th").first.inner_text() == "Hely"
    p.evaluate("GFI18n.set('en')")
    assert weather('#winChips [aria-pressed="true"]').inner_text() == "±1 day"
    assert weather("#tempChart svg[tabindex]").get_attribute("aria-label").startswith("Temperature")
    weather("#relBody").get_by_text("Chart data table", exact=True).first.wait_for()
    assert weather("#h-rel").inner_text() == "Weather and electricity system correlations"
    settle()
    snapshot('#idojaras .mod[data-src="idojaras.html"] #cSun', "weather-analysis")
    for tech in ["ccgt", "nuclear", "wind", "solar", "sub", "battery"]:
        loc(".gf-engineering select").first.select_option(tech)
        assert loc(".gf-engineering svg").first.get_attribute("aria-label")
        settle()
        if tech == "sub":
            panel = loc(".gfiso-sub")
            assert panel.locator("[data-iso-part]").count() == 6
            assert panel.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
            panel.locator('button[data-id="3"]').click()
            assert "Circuit breaker" in panel.locator('[aria-live="polite"]').inner_text()
        if tech == "battery":
            assert loc(".gf-engineering [marker-start]").count() == 3
        if width == 1440:
            snapshot(".gf-engineering", tech)
    loc("#gfHistoryCompare input").fill("2025")
    loc("#gfHistoryCompare > button").click()
    p.wait_for_selector(".history-coverage tr", state="attached")
    loc(".history-coverage summary").click()
    assert loc(".history-coverage tr").count() == 25
    settle()
    snapshot("#gfHistoryCompare", "history")
    if width == 1440:
        assert loc("#historyPriceChart").get_attribute("aria-label").find("last value") >= 0
        for chart in ("historyPriceChart", "nowDayPower", "nowDayPrice", "nowRelations"):
            with p.expect_download() as downloaded:
                loc(f"#{chart} button[aria-label^='Download SVG']").click()
            data = downloaded.value.path().read_bytes()
            root = ET.fromstring(data)
            assert root.tag.endswith("svg") and b"DEMO" in data and b"data-cursor" not in data
            assert b"var(--" not in data
            if out and chart == "historyPriceChart":
                downloaded.value.save_as(str(Path(out) / f"demo-{theme}.svg"))
        p.route("**/demo-hist/manifest.json*", lambda r:r.abort())
        loc("#gfHistoryCompare > button").click()
        p.wait_for_function("document.querySelector('#gfHistoryCompare p').innerText.includes('fallback')")
        assert loc(".history-coverage tr td:last-child").evaluate_all("els=>els.length===24 && els.every(el=>el.textContent==='–')")
        p.goto(url+"index.html?demo")
        p.wait_for_selector(".network-inspector")
        assert loc("html").get_attribute("lang") == "en"
        assert loc("html").get_attribute("data-theme") == theme
    p.evaluate("GFSpa.ensure('eromuvek');GFPlants3.requestSelect('paks')")
    p.wait_for_selector("#pvSide .pv-state",state="attached")
    assert "Last reported" in loc("#pvSide .pv-state").text_content()
    p.evaluate("GFI18n.set('hu')")
    assert "Utolsó közlés" in loc("#pvSide .pv-state").text_content()
    p.evaluate("GFI18n.set('en')")
    settle()
    p.close()
    print(width, theme, "OK", flush=True)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(channel=os.getenv("GRIDFLOW_CHROME", "chrome"), headless=True)
        for width in (1440, 390, 320):
            for theme in ("dark", "light"):
                check(browser, f"http://127.0.0.1:{server.server_port}/", width, theme)
        browser.close()
        server.shutdown()
