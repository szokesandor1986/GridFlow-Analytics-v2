(function () {
  "use strict";
  const tr = (a, b) => (window.GFI18n?.language === "en" ? b : a);
  const fmt = (v, u) =>
    typeof v === "number" && Number.isFinite(v)
      ? (window.GFI18n?.number(v, { maximumFractionDigits: 1 }) || String(v)) + " " + u
      : tr("Nem közölt", "Not reported");
  function mount(box, map, model, plants, selectPlant, signal, snapshot) {
    if (box.querySelector(".network-modes")) return;
    const bar = document.createElement("div"),
      panel = document.createElement("section"),
      title = document.createElement("h3"),
      body = document.createElement("div");
    bar.className = "network-modes";
    panel.className = "network-mode-data";
    panel.append(title, body);
    box.querySelector(".now-ctl").before(bar);
    box.querySelector("#nowMap").after(panel);
    let mode = "system",
      chosen = null,
      J = null,
      loading = false,
      E = null,
      priceLoading = false;
    const modes = [
      ["system", "Rendszerkép", "System overview"],
      ["grid", "Hálózat", "Grid"],
      ["plants", "Erőművek", "Power plants"],
      ["cnec", "Korlátok", "Constraints"],
      ["eu", "Európa", "Europe"],
    ];
    function row(k, v) {
      const p = document.createElement("p"),
        b = document.createElement("b");
      b.textContent = k + ": ";
      p.append(b, document.createTextNode(v));
      body.append(p);
    }
    function link(id, hu, en) {
      const a = document.createElement("a");
      a.href = "#" + id;
      a.textContent = tr(hu, en);
      body.append(a);
    }
    function layers(flow, plant, grid) {
      for (const [id, on] of [
        ["nlFlow", flow],
        ["nlPlants", plant],
        ["nlGrid", grid],
      ]) {
        const el = box.querySelector("#" + id);
        if (el.checked !== on) {
          el.checked = on;
          el.dispatchEvent(new Event("change"));
        }
      }
    }
    function paint() {
      for (const p of map.layers.europe.querySelectorAll("[data-c]")) {
        p.style.removeProperty("fill");
        p.querySelectorAll("title[data-price]").forEach((t) => t.remove());
      }
      if (mode === "eu") {
        const P = window.GFMarket3;
        const now = snapshot.demo ? snapshot.nowMs : Date.now();
        const i = E && P ? P.idxOfTs(E.ts, now) : -1;
        const step = E?.ts?.some((t) => Date.parse(t) % 3600000) ? 900000 : 3600000;
        const valid = i >= 0 && now - Date.parse(E.ts[i]) < step;
        if (!valid)
          row(
            tr("Zónaárak", "Zone prices"),
            priceLoading
              ? tr("Betöltés…", "Loading…")
              : tr("Nincs ár az adott időszakra.", "No price for this interval."),
          );
        if (i >= 0)
          row(
            tr("Ár időpontja (budapesti idő)", "Price timestamp (Budapest time)"),
            new Intl.DateTimeFormat(window.GFI18n.locale(), {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "Europe/Budapest",
            }).format(Date.parse(E.ts[i])) + (snapshot.demo ? " · DEMO" : ""),
          );
        if (valid) {
          const countries = P.countries(E);
          const available = countries.filter((c) => Number.isFinite(P.priceAt(E, c, i)?.v));
          row(
            tr("Árral rendelkező országok", "Countries with prices"),
            available.length + "/" + countries.length,
          );
          row(
            tr("Árak", "Prices"),
            tr(
              "€/MWh; többzónás országok: elérhető zónák egyszerű átlaga.",
              "€/MWh; multi-zone countries: simple mean of available zones.",
            ),
          );
          for (const p of map.layers.europe.querySelectorAll("[data-c]")) {
            const a = P.priceAt(E, p.dataset.c, i);
            if (!a || !Number.isFinite(a.v)) continue;
            p.style.fill = P.css(P.priceColor(a.v, document.documentElement.dataset.theme));
            const t = map.el("title", { "data-price": "1" }, p);
            t.textContent = p.dataset.c + " · " + fmt(a.v, "€/MWh") + " · " + a.n + "/" + a.of;
          }
        }
      }
      map.clear("cnec");
      if (mode !== "cnec" || !J) return;
      const C = window.GFCnec,
        rows = C.rank(J, "hu"),
        loc = C.makeLocator(window.GFGridDataHU?.subs, (a, b) => map.project(a, b)),
        result = C.mapSegments(rows, loc, null);
      for (const g of result.segs) {
        const p = map.el(
          "path",
          {
            d: "M" + g.a.join(" ") + "L" + g.b.join(" "),
            fill: "none",
            stroke: g.m == null ? "currentColor" : g.m < 0.5 ? "#d97757" : g.m < 0.65 ? "#d6a64f" : "#65a99b",
            "stroke-width": 3,
            "vector-effect": "non-scaling-stroke",
          },
          map.layers.cnec,
        );
        const t = map.el("title", {}, p);
        t.textContent = g.na + " – " + g.nb + " · RAM/Fmax " + fmt(g.m == null ? null : g.m * 100, "%");
      }
      row(tr("Geometria", "Geometry"), tr("A szakaszok az azonosított végpontokat kötik össze. A nyomvonal tájékoztató jellegű.", "Segments connect identified endpoints. They do not trace the physical lines."));
      row(tr("Térképezett végpontpárok", "Mapped endpoint pairs"), String(result.segs.length));
      row(tr("Nem lokalizált párok", "Unlocated pairs"), String(result.miss.length));
    }
    function render() {
      if (signal.aborted) return;
      const focus = bar.contains(document.activeElement) ? document.activeElement.dataset.mode : null;
      bar.replaceChildren();
      for (const [id, hu, en] of modes) {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.mode = id;
        b.textContent = tr(hu, en);
        b.setAttribute("aria-pressed", String(mode === id));
        b.onclick = () => set(id);
        bar.append(b);
        if (focus === id) b.focus({ preventScroll: true });
      }
      title.textContent = tr(modes.find((x) => x[0] === mode)[1], modes.find((x) => x[0] === mode)[2]);
      box.dataset.mapMode = mode;
      body.replaceChildren();
      if (mode === "system" || mode === "eu") {
        const borders = model?.borders || [];
        const count = borders.filter(b=>Number.isFinite(b.net)).length;
        row(tr("Közölt határok","Reported borders"), count + "/7");
        for (const b of borders) {
          row(b.code, fmt(b.net, "MW"));
          if (Number.isFinite(b.net)) body.lastElementChild.className = "border-value";
        }
        row(
          tr("Előjel", "Sign"),
          tr(
            "Pozitív: nettó import; negatív: nettó export.",
            "Positive: net imports; negative: net exports.",
          ),
        );
        if (mode === "eu") link("piac", "Európai árak és piac", "European prices and market");
      }
      if (mode === "grid")
        row(
          tr("Adatok", "Data"),
          tr(
            "Statikus hálózati geometria; nem üzemi mérés.",
            "Static grid geometry; not operational measurements.",
          ),
        );
      if (mode === "plants") {
        const p = plants.find((p) => p.id === chosen);
        if (p) {
          row(tr("Erőmű", "Plant"), p.name);
          row(tr("Névleges teljesítmény", "Nameplate capacity"), fmt(p.mw, "MW"));
          row(tr("Állapot", "Status"), GFPlants3.statusText(p.st));
          row(tr("Utolsó közölt teljesítmény", "Last reported output"), fmt(p.st?.mw, "MW"));
          if (p.out) row(tr("Kiesés", "Outage"), GFOutage.markerText(p.out));
          if (p.st?.t != null && Number.isFinite(new Date(p.st.t).getTime()))
            row(
              tr("Adatidő (budapesti idő)", "Data timestamp (Budapest time)"),
              new Intl.DateTimeFormat(window.GFI18n?.locale() || "hu-HU", {
                dateStyle: "short",
                timeStyle: "short",
                timeZone: "Europe/Budapest",
              }).format(new Date(p.st.t)),
            );
          if (
            p.mw > 0 &&
            Number.isFinite(p.st?.mw) &&
            !p.st.partial &&
            ["producing", "idle"].includes(p.st.state)
          ) {
            row(
              tr(
                "Kihasználtság (névleges teljesítmény alapján)",
                "Utilisation (relative to nameplate capacity)",
              ),
              fmt((100 * p.st.mw) / p.mw, "%"),
            );
            row(
              tr("Rendelkezésre állás", "Availability"),
              tr("Kihasználtságból nem állapítható meg.", "Cannot be inferred from utilisation."),
            );
          }
          const b = document.createElement("button");
          b.textContent = tr("Részletes erőművi adatok", "Detailed plant data");
          b.onclick = () => selectPlant(p.id);
          body.append(b);
        } else
          row(
            tr("Kiválasztás", "Selection"),
            tr("Válassz erőművet a térképen.", "Select a plant on the map."),
          );
      }
      if (mode === "cnec") {
        row(
          "JAO Core",
          tr(
            "Napi előre számított piaci kapacitás, nem mért fizikai terhelés.",
            "Day-ahead calculated market capacity, not measured physical loading.",
          ),
        );
        if (J) {
          const C = window.GFCnec,
            s = C.summary(J);
          row(tr("Adatidő", "Market time unit"), J.mtu || "—");
          row(tr("MAVIR elemek", "MAVIR elements"), String(s.mavir));
          if (s.tight) {
            row(tr("Legkisebb RAM/Fmax", "Lowest RAM/Fmax"), fmt(C.margin(s.tight) == null ? null : C.margin(s.tight) * 100, "%"));
            row("RAM", fmt(s.tight.ram, "MW"));
            row("Fmax", fmt(s.tight.fmax, "MW"));
          }
        } else
          row(
            tr("Állapot", "Status"),
            loading ? tr("Betöltés", "Loading") : tr("Adat nem elérhető", "Data unavailable"),
          );
        link("halozat", "Részletes JAO elemzés", "Detailed JAO analysis");
      }
      paint();
    }
    function set(id) {
      if (id !== mode) map.clearSelection();
      mode = id;
      map.select(id === "plants" ? chosen : null, false);
      layers(id === "system" || id === "eu", id === "system" || id === "plants", id !== "plants");
      if (id === "eu") {
        map.europe();
        Promise.resolve(map.setEurope()).then(() => {
          if (mode === "eu") render();
        });
        if (!E && !priceLoading) {
          priceLoading = true;
          window.GF.getJson(snapshot.demo ? "demo-europe.json" : "europe.json")
            .then((v) => {
              E = v;
            })
            .catch(() => {})
            .finally(() => {
              priceLoading = false;
              if (mode === "eu") render();
            });
        }
      } else if (map.host.classList.contains("gm-eu-view"))
        map.goTo(1, window.GFMapData.w / 2, window.GFMapData.h / 2);
      if (id === "cnec" && !J && !loading) {
        loading = true;
        window.GF.getJson(/[?&]demo\b/.test(location.search) ? "demo-jao-core.json" : "jao_core.json")
          .then((v) => {
            J = v;
          })
          .catch(() => {})
          .finally(() => {
            loading = false;
            render();
          });
      }
      render();
    }
    document.addEventListener("gf-language", render, { signal });
    document.addEventListener("gf-theme", render, { signal });
    render();
    return {
      plant(id) {
        chosen = id;
        set("plants");
      },
    };
  }
  window.GFNetworkModes = { mount };
})();
