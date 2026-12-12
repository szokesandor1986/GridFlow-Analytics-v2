(function () {
  "use strict";
  const tr = (a, b) => (window.GFI18n?.language === "en" ? b : a);
  const ns = "http://www.w3.org/2000/svg";
  function mount(host) {
    if (!host || host.querySelector(".gf-engineering")) return;
    const section = document.createElement("section");
    section.className = "gf-engineering";
    host.append(section);
    let selected = "ccgt";
    const types = [
      ["ccgt", "Kombinált ciklusú gázturbinás erőmű", "Combined-cycle gas turbine power plant"],
      ["nuclear", "Nyomottvizes atomerőmű", "Pressurised water reactor"],
      ["wind", "Szélerőmű", "Wind turbine"],
      ["solar", "Naperőmű", "Solar power plant"],
      ["sub", "Alállomás", "Substation"],
      ["battery", "Akkumulátoros tároló", "Battery storage"],
    ];
    function render() {
      section.replaceChildren();
      const select = document.createElement("select");
      select.setAttribute("aria-label", tr("Technológia", "Technology"));
      for (const [id, hu, en] of types) select.add(new Option(tr(hu, en), id));
      select.value = selected;
      select.onchange = () => {
        selected = select.value;
        render();
        section.querySelector("select").focus({ preventScroll: true });
      };
      section.append(select);
      const h = document.createElement("h3");
      h.textContent = tr(...types.find((t) => t[0] === selected).slice(1));
      section.append(h);
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", "0 0 640 260");
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", h.textContent);
      svg.style.cssText = "width:100%;height:auto;max-height:360px;color:inherit";
      const scroll = document.createElement("div");
      scroll.className = "engineering-scroll";
      scroll.tabIndex = 0;
      scroll.setAttribute("aria-label", tr("Görgethető műszaki ábra", "Scrollable technical diagram"));
      scroll.append(svg);
      section.append(scroll);
      const defs = document.createElementNS(ns, "defs");
      svg.append(defs);
      for (const [id, color] of [
        ["heat", "#d39a55"],
        ["water", "#65a5b8"],
      ]) {
        const m = document.createElementNS(ns, "marker");
        for (const [k, v] of Object.entries({
          id: "gfeng-" + id,
          viewBox: "0 0 8 8",
          refX: 7,
          refY: 4,
          markerWidth: 5,
          markerHeight: 5,
          orient: "auto-start-reverse",
        }))
          m.setAttribute(k, v);
        const p = document.createElementNS(ns, "path");
        p.setAttribute("d", "M0 0L8 4L0 8Z");
        p.setAttribute("fill", color);
        m.append(p);
        defs.append(m);
      }
      function el(tag, attrs, txt) {
        const e = document.createElementNS(ns, tag);
        for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
        if (txt) e.textContent = txt;
        svg.append(e);
        return e;
      }
      function box(x, y, w, h, label) {
        el("rect", {
          x,
          y,
          width: w,
          height: h,
          rx: 5,
          fill: "var(--surface)",
          stroke: "currentColor",
          "stroke-width": 1.5,
        });
        el(
          "text",
          {
            x: x + w / 2,
            y: y + h / 2 + 4,
            "text-anchor": "middle",
            fill: "currentColor",
            "font-size": 12,
            "font-weight": 500,
          },
          label,
        );
      }
      function pipe(d, color) {
        el("path", {
          d,
          fill: "none",
          stroke: color,
          "stroke-width": 3,
          "stroke-linejoin": "round",
          ...(color === "#8d9ba8"
            ? { "stroke-dasharray": "5 3" }
            : { "marker-end": "url(#gfeng-" + (color === "#d39a55" ? "heat" : "water") + ")" }),
        });
      }
      function caption(text) {
        const note = document.createElement("p");
        note.textContent = text;
        section.append(note);
      }
      function label(x, y, text, size = 12) {
        return el("text", { x, y, "font-size": size, "text-anchor": "middle", fill: "currentColor" }, text);
      }
      function symbol(d, stroke = "currentColor") {
        return el("path", {
          d,
          stroke,
          "stroke-width": 2,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          fill: "none",
        });
      }
      function pump(x, y) {
        el("circle", { cx: x, cy: y, r: 10, fill: "var(--surface)", stroke: "#65a5b8", "stroke-width": 2 });
        el("path", { d: "M" + (x + 5) + " " + (y - 6) + "l-11 6 11 6Z", fill: "#65a5b8" });
      }
      if (selected === "sub") {
        const spatial = document.createElement("div");
        section.insertBefore(spatial, scroll);
        window.GFIsoSubstation?.mount(spatial);
        svg.setAttribute("viewBox", "0 0 640 300");
        const line = (d) => el("path", { d, fill: "none", stroke: "currentColor", "stroke-width": 2 });
        const label = (x, y, t) =>
          el("text", { x, y, fill: "currentColor", "font-size": 12, "text-anchor": "middle" }, t);
        line("M80 30H560M320 30V65M320 85V110M320 145V165M320 205V235M80 235H560");
        el("rect", { x: 310, y: 65, width: 20, height: 20, fill: "none", stroke: "currentColor" });
        line("M320 110L335 130M320 145V140");
        for (const y of [177, 193])
          el("circle", { cx: 320, cy: y, r: 12, fill: "none", stroke: "currentColor", "stroke-width": 2 });
        label(320, 18, tr("Nagyfeszültségű gyűjtősín", "High-voltage busbar"));
        label(410, 79, tr("Megszakító", "Circuit breaker"));
        label(410, 130, tr("Szakaszoló", "Disconnector"));
        label(420, 190, tr("Transzformátor", "Transformer"));
        label(320, 255, tr("Kisebb feszültségű gyűjtősín", "Lower-voltage busbar"));
        label(
          320,
          283,
          tr(
            "Elvi egyvonalas rajz, nem kapcsolási utasítás",
            "Conceptual single-line diagram, not switching instructions",
          ),
        );
        return;
      }
      if (selected === "nuclear") {
        svg.setAttribute("viewBox", "0 0 640 320");
        box(20, 65, 125, 65, tr("Reaktor", "Reactor"));
        box(210, 65, 125, 65, tr("Gőzfejlesztő", "Steam generator"));
        box(410, 65, 100, 65, tr("Gőzturbina", "Steam turbine"));
        box(535, 65, 95, 65, tr("Generátor", "Generator"));
        box(410, 205, 100, 45, tr("Kondenzátor", "Condenser"));
        box(210, 205, 125, 45, tr("Tápszivattyú", "Feedwater pump"));
        pipe("M145 82H210", "#d39a55");
        pipe("M210 114H145", "#d39a55");
        pump(178, 114);
        label(111, 157, tr("Keringtető szivattyú", "Coolant pump"));
        symbol("M166 149L178 126");
        pipe("M335 82H410", "#65a5b8");
        pipe("M460 130V205", "#65a5b8");
        pipe("M410 228H335", "#65a5b8");
        pipe("M272 205V130", "#65a5b8");
        symbol("M510 94H535M510 102H535");
        label(523, 51, tr("Tengely", "Shaft"));
        el(
          "text",
          { x: 20, y: 35, fill: "currentColor", "font-size": 13 },
          tr("Primer kör – zárt hűtőközeg", "Primary circuit – closed coolant loop"),
        );
        el(
          "text",
          { x: 288, y: 170, fill: "currentColor", "font-size": 11 },
          tr("Szekunder víz–gőz kör", "Secondary water–steam circuit"),
        );
        el(
          "text",
          { x: 20, y: 300, fill: "currentColor", "font-size": 11 },
          tr(
            "Elvi ábra; a hűtővízkör és a segédrendszerek nincsenek ábrázolva.",
            "Conceptual diagram; cooling-water circuit and auxiliary systems omitted.",
          ),
        );
        return;
      }
      if (selected !== "ccgt") {
        const storage = selected === "battery",
          solar = selected === "solar";
        const labels = storage
          ? [
              tr("Akkumulátor", "Battery"),
              tr("DC védelem", "DC protection"),
              tr("Kétirányú PCS", "Bidirectional PCS"),
              tr("Transzformátor", "Transformer"),
            ]
          : solar
            ? [
                tr("PV-modulok", "PV modules"),
                tr("DC gyűjtés", "DC collection"),
                tr("Inverter", "Inverter"),
                tr("Transzformátor", "Transformer"),
              ]
            : [
                tr("Rotor", "Rotor"),
                tr("Generátor", "Generator"),
                tr("Átalakító", "Converter"),
                tr("Transzformátor", "Transformer"),
              ];
        const nodes = [77, 239, 401, 563];
        const wires = storage || solar ? ["DC", "DC", "AC"] : [tr("Tengely", "Shaft"), "AC", "AC"];
        nodes.forEach((x, i) => {
          box(x - 60, 62, 120, 104, "");
          label(x, 148, labels[i]);
          if (i === 3) return;
          const a = x + 61,
            b = x + 101;
          if (!solar && !storage && i === 0) symbol("M" + a + " 108H" + b + "M" + a + " 114H" + b);
          else
            el("path", {
              d: "M" + a + " 111H" + b,
              stroke: "#65a5b8",
              "stroke-width": 2,
              "marker-end": "url(#gfeng-water)",
              ...(storage ? { "marker-start": "url(#gfeng-water)" } : {}),
            });
          label(x + 81, 49, wires[i], 11);
        });
        if (storage) {
          symbol("M46 86H105V121H46ZM106 98H111V109H106M56 104H68M62 98V110M85 104H97");
          symbol("M207 106H222M255 106H271M223 106L251 87");
          label(320, 199, tr("Töltés ←    ·    → Kisütés", "Charge ←    ·    → Discharge"), 14);
          caption(
            tr(
              "Töltéskor a PCS váltakozó áramot alakít egyenárammá. Kisütéskor az energia útja megfordul.",
              "During charging the PCS converts AC to DC. During discharge the energy flow reverses.",
            ),
          );
        } else if (solar) {
          symbol("M55 84H108L99 120H46ZM72 84L63 120M90 84L81 120M51 102H103M73 121V129");
          symbol("M210 88H238V122H210M210 105H269");
          label(320, 199, tr("Egyenáram → váltakozó áram", "DC to AC conversion"), 14);
          caption(
            tr(
              "A modulok egyenáramot termelnek. Az inverter a hálózattal szinkron váltakozó áramot állít elő.",
              "PV modules supply direct current. The inverter produces alternating current synchronised with the grid.",
            ),
          );
        } else {
          symbol("M77 101L73 76L81 78ZM77 101L102 110L96 117ZM77 101L57 118L54 111ZM77 103V128");
          el("circle", { cx: 239, cy: 102, r: 22, stroke: "currentColor", "stroke-width": 2, fill: "none" });
          label(239, 108, "G", 18);
          label(
            320,
            199,
            tr("Mechanikai teljesítmény → villamos teljesítmény", "Mechanical power to electrical power"),
            14,
          );
          caption(
            tr(
              "Példa teljes teljesítményű átalakítóval működő szélerőműre. A generátor változó frekvenciájú kimenetét az átalakító illeszti a hálózathoz.",
              "Example of a full-converter wind turbine. The converter matches the variable-frequency generator output to the grid.",
            ),
          );
        }
        symbol("M371 81H431V125H371ZM371 125L431 81M406 116q4-10 9-4t9-4");
        if (solar || storage) symbol("M378 90H399M378 96H385M392 96H399");
        else symbol("M377 96q4-10 9-4t9-4");
        for (const cx of [553, 573])
          el("circle", { cx, cy: 104, r: 17, fill: "none", stroke: "currentColor", "stroke-width": 2 });
        label(
          320,
          238,
          tr("Elvi energiaút · nem üzemi mérés", "Conceptual energy flow · no operational measurements"),
          11,
        );
        return;
      }
      box(18, 30, 110, 48, tr("Kompresszor", "Compressor"));
      box(156, 30, 110, 48, tr("Égéstér", "Combustor"));
      box(294, 30, 110, 48, tr("Gázturbina", "Gas turbine"));
      box(450, 30, 145, 48, tr("Generátor 1", "Generator 1"));
      pipe("M128 54H156", "#d39a55");
      pipe("M266 54H294", "#d39a55");
      pipe("M211 11V30", "#d39a55");
      symbol("M404 50H450M404 58H450M349 30V5H72V30");
      label(421, 20, tr("Tengely", "Shaft"), 11);
      box(294, 112, 110, 48, tr("Hőhasznosító", "HRSG"));
      pipe("M349 78V112", "#d39a55");
      pipe("M294 136H81V91", "#d39a55");
      symbol("M66 158L72 88M96 158L90 88");
      label(156, 119, tr("Füstgáz", "Exhaust gas"));
      label(81, 180, tr("Kémény", "Stack"));
      box(450, 112, 145, 48, tr("Gőzturbina + G2", "Steam turbine + G2"));
      pipe("M404 136H450", "#65a5b8");
      box(450, 194, 145, 42, tr("Kondenzátor", "Condenser"));
      pipe("M522 160V194", "#65a5b8");
      pipe("M450 215H349V160", "#65a5b8");
      pump(393, 215);
      label(393, 244, tr("Tápszivattyú", "Feedwater pump"));
      el("text", { x: 18, y: 19, fill: "currentColor", "font-size": 12 }, tr("Levegő →", "Air →"));
      el(
        "text",
        { x: 258, y: 19, fill: "currentColor", "font-size": 12, "text-anchor": "middle" },
        tr("Földgáz", "Natural gas"),
      );
      el(
        "text",
        { x: 18, y: 245, fill: "currentColor", "font-size": 11 },
        tr("Elvi kapcsolás · nem konkrét erőmű", "Conceptual diagram · not a specific plant"),
      );
      const p = document.createElement("p");
      p.textContent = tr(
        "A gázturbina kipufogógázának hője gőzt termel. A gőzturbina további villamos energiát állít elő. Az ábra nem üzemi mérés.",
        "Gas turbine exhaust heat produces steam. The steam turbine generates additional electricity. This is not operational measurement data.",
      );
      section.append(p);
    }
    function onLanguage() {
      if (!section.isConnected) return document.removeEventListener("gf-language", onLanguage);
      render();
    }
    document.addEventListener("gf-language", onLanguage);
    render();
  }
  window.GFEngineering = { mount };
})();
