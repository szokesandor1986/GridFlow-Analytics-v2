(function () {
  "use strict";
  const tr = (hu, en) => window.GFI18n?.language === "en" ? en : hu;
  function init() {
    const host = document.getElementById("gfHistoryCompare");
    if (!host) return;
    const demo = new URLSearchParams(location.search).has("demo");
    const create = tag => document.createElement(tag);
    const h = create("h3"), year = create("input"), button = create("button");
    const status = create("p"), chart = create("div"), details = create("details");
    const summary = create("summary"), table = create("table");
    chart.id = "historyPriceChart";
    details.hidden = true;
    details.className = "history-coverage";
    details.append(summary, table);
    status.setAttribute("role", "status");
    host.append(h, year, button, status, chart, details);
    year.type = "number";
    year.required = true;
    year.min = 2016;
    year.max = new Intl.DateTimeFormat("en", {year:"numeric",timeZone:"Europe/Budapest"}).format(Date.now());
    year.value = year.max - 1;
    button.type = "button";
    let result, seq = 0, state = "idle";

    function labels() {
      h.textContent = tr("Éves havi árprofil összehasonlítása", "Annual monthly price profile comparison");
      year.setAttribute("aria-label", tr("Vizsgált év", "Selected year"));
      button.textContent = tr("Összehasonlítás", "Compare");
      summary.textContent = tr("Adatlefedettség – mintaszám és időszak", "Data coverage – sample count and period");
      if (state === "loading") status.textContent = tr("Betöltés…", "Loading…");
      if (state === "error") status.textContent = tr("Az adatsor nem érhető el.", "Series unavailable.");
      if (result) draw();
    }

    function draw() {
      const locale = window.GFI18n?.locale() || "hu-HU";
      const names = new Intl.DateTimeFormat(locale, {month:"short", timeZone:"UTC"});
      const pct = new Intl.NumberFormat(locale, {style:"percent", maximumFractionDigits:2});
      const months = Array.from({length:12}, (_, i) => names.format(Date.UTC(2020, i, 1)));
      const columns = [tr("Hónap","Month"), tr("Közölt minták","Reported samples"),
        tr("Időszak órái","Period hours"), tr("Mintavételi egység","Sample unit"), tr("Órás lefedettség","Hourly coverage")];
      table.replaceChildren();
      const head = table.insertRow();
      for (const label of columns) {
        const th = create("th");
        th.scope = "col";
        th.textContent = label;
        head.append(th);
      }
      const series = result.data.map((q, idx) => {
        const y = result.year - idx, id = Object.keys(q.series)[0];
        const values = months.map((_, i) => {
          const key = y + "-" + String(i + 1).padStart(2, "0");
          const j = q.keys.indexOf(key), n = q.n?.[id]?.[j], hours = q.h?.[j];
          const unit = j < 0 || result.fallback ? null : q.per;
          const valid = unit === "h" && Number.isInteger(n) && n >= 0 && n <= hours && hours > 0;
          const row = table.insertRow();
          for (const value of [key, n, hours, unit, valid ? pct.format(n / hours) : null])
            row.insertCell().textContent = value ?? "–";
          return j < 0 ? null : q.series[id]?.[j] ?? null;
        });
        return {id:idx ? "previous":"current", label:String(y), values,
          color:idx ? "#94a3b8":"#168779", dash:idx ? "5 4":undefined};
      });
      const hasData = series.some(s => s.values.some(Number.isFinite));
      if (hasData) GFChart.line(chart, {exportLabel:(result.year-1)+"–"+result.year+(demo?" · DEMO":"")+(result.fallback?tr(" · Havi tartalék"," · Monthly fallback"):""),labels:months, series, unit:result.data[0].unit, title:h.textContent, height:300, zero:true});
      const info = result.fallback
        ? tr("Havi tartalékadat. A mintaszám és a lefedettség ismeretlen.", "Monthly fallback. Sample counts and coverage are unknown.")
        : tr("A lefedettség az órás összesítésekre vonatkozik. A nyers negyedórák teljességét nem igazolja.", "Coverage refers to hourly aggregates. It does not establish completeness of raw quarters.");
      status.textContent = (demo ? "DEMO · " : "") + (hasData ?
        tr("A hiányzó hónapok üresen maradnak. A részleges hónapok eltérő időszakot fedhetnek le. ", "Missing months appear as gaps. Partial months may cover different periods. ") :
        tr("Nincs közölt ár a két évben. ", "No prices reported for either year. ")) + info;
      details.hidden = false;
    }

    button.onclick = async () => {
      if (!year.reportValidity()) return;
      const token = ++seq, y = year.valueAsNumber;
      result = null;
      state = "loading";
      details.hidden = true;
      GFChart.destroy(chart);
      labels();
      try {
        const reader = GFHist.createReader();
        const info = await reader.init({root:demo ? "demo-hist/":"hist/", fallbackUrl:demo ? "demo-history.json":"history.json"});
        if (info.mode === "none") throw new Error("Missing archive");
        const query = y => reader.query({zone:"HU",cat:"price_da",res:"m",from:y+"-01-01",to:y+"-12-31",stat:"avg"});
        const data = await Promise.all([query(y), query(y - 1)]);
        if (token !== seq) return;
        result = {year:y, data, fallback:info.mode === "monthly"};
        state = "ready";
        draw();
      } catch (error) {
        if (token !== seq) return;
        result = null;
        state = "error";
        labels();
      }
    };
    document.addEventListener("gf-language", labels);
    labels();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
