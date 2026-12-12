(function () {
  "use strict";
  const tr = (hu, en) => (window.GFI18n?.language === "en" ? en : hu);
  function mount(box, api, signal) {
    if (box.querySelector(".network-inspector")) return;
    const data = window.GFGridDataHU;
    if (!data) return;
    const map = box.querySelector("#nowMap"),
      legend = box.querySelector("#nowLegend"),
      key = box.querySelector("#nowKey");
    const details = document.createElement("details");
    details.className = "map-explain";
    const summary = document.createElement("summary");
    legend.before(details);
    details.append(summary, legend, key);
    const panel = document.createElement("section");
    panel.className = "network-inspector";
    const h = document.createElement("h3"),
      sel = document.createElement("select"),
      dl = document.createElement("dl"),
      nav = document.createElement("nav");
    dl.setAttribute("aria-live", "polite");
    panel.append(h, sel, dl, nav);
    box.append(panel);
    const entries = [
      ...data.lines.map((l, i) => ({ line: l, i })),
      ...data.subs.map((a, i) => ({ sub: a, i })),
    ];
    let selected = -1;
    function render() {
      dl.replaceChildren();
      if (selected < 0) return;
      const e = entries[selected],
        l = e.line,
        a = e.sub,
        na = tr("Nem elérhető", "Unavailable"),
        nc = tr("Nem közölt", "Not reported");
      const rows = l
        ? [
            [tr("Típus", "Type"), tr("Távvezeték-szakasz", "Transmission line segment")],
            [tr("Névleges feszültség", "Nominal voltage"), l.v + " kV"],
            [tr("Áramkörök", "Circuits"), l.c ?? nc],
            [tr("Országjelölés", "Country code"), l.o || nc],
            [
              tr("Kivágaton belüli hossz", "Length within map extent"),
              l.l == null ? nc : window.GFI18n.number(l.l) + " km",
            ],
            [
              tr("Forrás", "Source"),
              l.s === "osm"
                ? "OpenStreetMap"
                : l.s === "entsoe"
                  ? tr("ENTSO-E 2024 – rajzkivonat", "ENTSO-E 2024 – map extract")
                  : nc,
            ],
          ]
        : [
            [tr("Típus", "Type"), tr("Alállomás", "Substation")],
            [tr("Név", "Name"), GFMap.subName(a)],
            [tr("Feszültségosztály", "Voltage class"), a[2] + " kV"],
            [tr("Forrás", "Source"), "© OpenStreetMap (ODbL)"],
          ];
      rows.push(
        [tr("Üzemi feszültség", "Operating voltage"), na],
        [tr("Hatásos / meddő teljesítmény", "Active / reactive power"), na],
        [tr("Kapcsolási állapot", "Switching status"), na],
      );
      for (const [k, v] of rows) {
        const dt = document.createElement("dt"),
          dd = document.createElement("dd");
        dt.textContent = k;
        dd.textContent = v;
        dl.append(dt, dd);
      }
    }
    function pick(i) {
      selected = i;
      sel.value = String(i);
      render();
    }
    function labels() {
      summary.textContent = tr(
        "Erőművi jelmagyarázat és értelmezés",
        "Power plant legend and interpretation",
      );
      h.textContent = tr("Hálózati elem műszaki adatlapja", "Network element technical data");
      sel.setAttribute("aria-label", tr("Hálózati elem kiválasztása", "Select network element"));
      sel.replaceChildren(new Option(tr("Válassz hálózati elemet", "Select a network element"), "-1"));
      entries.forEach((e, i) =>
        sel.add(
          new Option(
            e.line
              ? e.line.v + " kV · " + (e.line.o || "—") + " · " + (e.i + 1)
              : GFMap.subName(e.sub) + " · " + e.sub[2] + " kV · " + (e.i + 1),
            String(i),
          ),
        ),
      );
      sel.value = String(selected);
      nav.replaceChildren();
      for (const [id, hu, en] of [
        ["eromuvek", "Erőművi termelés", "Power plant generation"],
        ["halozat", "Hálózat és JAO", "Grid and JAO"],
        ["piac", "Energiapiac", "Energy market"],
      ]) {
        const a = document.createElement("a");
        a.href = "#" + id;
        a.textContent = tr(hu, en);
        nav.append(a);
      }
      render();
    }
    const nodes = map.querySelectorAll(".gm-sub[data-sub-index]");
    function nodeLabels() {
      nodes.forEach((g) => {
        const sub = data.subs[+g.dataset.subIndex];
        g.setAttribute("aria-label", GFMap.subName(sub) + " · " + sub[2] + " kV");
      });
    }
    sel.addEventListener("change", () => {
      const entry = entries[Number(sel.value)];
      if (!entry) return api.clearSelection();
      const grid = box.querySelector("#nlGrid");
      if (!grid.checked) grid.click();
      const key = entry.line ? entry.line.k : entry.sub[2];
      const level = box.querySelector('#nowGridLg li[data-k="' + key + '"].off');
      if (level) level.click();
      api.selectGrid(entry.line ? "line" : "sub", entry.i);
    });
    map.addEventListener("gm:select", ({ detail }) =>
      pick(!detail ? -1 : detail.index + (detail.type === "sub" ? data.lines.length : 0)),
    );
    nodes.forEach((g) => {
      const index = +g.dataset.subIndex;
      g.setAttribute("tabindex", "0");
      g.setAttribute("role", "button");
      g.setAttribute("aria-pressed", "false");
      const choose = () => api.selectGrid("sub", selected === data.lines.length + index ? -1 : index);
      g.addEventListener("click", choose);
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          choose();
        }
      });
    });
    document.addEventListener(
      "gf-language",
      () => {
        labels();
        nodeLabels();
      },
      { signal },
    );
    labels();
    nodeLabels();
  }
  window.GFNetworkInspector = { mount };
})();
