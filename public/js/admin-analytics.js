// Shared pieces for Admin > Dashboard and Admin > Business Analytics:
// number formats, change-vs-before badges, ranked bars, a funnel and the
// Chart.js time charts (self-hosted in /vendor). Admin pages only.
(function () {
  // Two series at most per chart; validated for colour-blind separation.
  const C = { green: "#166534", amber: "#d97706", grid: "#eef1ea", ink: "#374151", muted: "#6b7280", tip: "#0f1a12" };

  const money = (n) => `K ${Math.round(Number(n) || 0).toLocaleString("en-US")}`;
  const compact = (n) => {
    const v = Math.round(Number(n) || 0);
    if (Math.abs(v) >= 1e6) return `K ${(v / 1e6).toFixed(Math.abs(v) >= 1e7 ? 0 : 1)}M`;
    if (Math.abs(v) >= 1e4) return `K ${Math.round(v / 1e3)}k`;
    return money(v);
  };
  const int = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
  const pct = (n) => (n === null || n === undefined ? "–" : `${Number(n).toLocaleString("en-US", { maximumFractionDigits: 1 })}%`);
  const hours = (mins) => {
    if (mins === null || mins === undefined) return "–";
    if (mins < 60) return `${mins} min`;
    if (mins < 48 * 60) return `${Math.round(mins / 6) / 10} hrs`;
    return `${Math.round(mins / 144) / 10} days`;
  };
  const initials = (s) => String(s || "?").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const esc = (s) => (typeof escapeHtml === "function" ? escapeHtml(s) : String(s ?? ""));

  const RANGE_WORDS = { "7d": "7 days", "30d": "30 days", "90d": "90 days", "12m": "12 months" };

  // "+12% vs previous 30 days". `better` = "up" when a rise is good.
  function delta(now, before, range, { better = "up", money: isMoney = false } = {}) {
    if (before === null || before === undefined || !RANGE_WORDS[range]) return "";
    const words = `vs previous ${RANGE_WORDS[range]}`;
    if (!before && !now) return `<span class="an-delta flat">No change</span><span>${words}</span>`;
    if (!before) return `<span class="an-delta ${better === "up" ? "up" : "down"}">New</span><span>${words}</span>`;
    const change = ((now - before) / before) * 100;
    const r = Math.round(change);
    const dir = r === 0 ? "flat" : (r > 0) === (better === "up") ? "up" : "down";
    const arrow = r > 0 ? "↑" : r < 0 ? "↓" : "";
    const title = isMoney ? `${money(before)} before` : `${int(before)} before`;
    return `<span class="an-delta ${dir}" title="${title}">${arrow} ${Math.abs(r)}%</span><span>${words}</span>`;
  }

  function kpi({ label, value, title, foot = "", hero = false }) {
    return `<div class="an-kpi${hero ? " is-hero" : ""}">
      <p class="an-kpi-label">${label}</p>
      <p class="an-kpi-value" title="${esc(title || value)}">${value}</p>
      <div class="an-kpi-foot">${foot}</div>
    </div>`;
  }

  // Ranked bars in plain HTML: rows [{ label, value, text, sub, href }].
  function bars(rows, { empty = "Nothing for this period yet.", color = C.green } = {}) {
    const list = rows.filter((r) => r.value > 0);
    if (!list.length) return `<p class="text-sm" style="color:var(--a-faint)">${empty}</p>`;
    const max = Math.max(...list.map((r) => r.value));
    return `<ul class="an-bars">${list.map((r) => {
      const label = r.href ? `<a href="${r.href}" class="hover:underline">${esc(r.label)}</a>` : esc(r.label);
      return `<li>
        <div class="an-bar-top"><span>${label}</span><b>${r.text ?? int(r.value)}${r.sub ? `<small>${r.sub}</small>` : ""}</b></div>
        <div class="an-bar-track"><div class="an-bar-fill" style="width:${Math.max(2, (r.value / max) * 100)}%;background:${color}"></div></div>
      </li>`;
    }).join("")}</ul>`;
  }

  // Funnel: steps [{ label, value }], each with its rate from the step before.
  function funnel(steps) {
    const top = Math.max(1, steps[0].value);
    return `<ol class="an-funnel">${steps.map((s, i) => {
      const w = Math.max(0, (s.value / top) * 100);
      const prev = i ? steps[i - 1].value : null;
      const rate = i ? (prev ? `${Math.round((s.value / prev) * 1000) / 10}%` : "–") : "";
      return `<li>
        <span class="an-funnel-label">${s.label}</span>
        <span class="an-funnel-track" title="${int(s.value)}"><span class="an-funnel-fill" style="display:block;width:${w}%"></span><b class="${w < 18 ? "is-out" : ""}" style="${w < 18 ? `left:calc(${w}% + 8px)` : ""}">${int(s.value)}</b></span>
        <span class="an-funnel-rate" title="${i ? `of ${steps[i - 1].label.toLowerCase()}` : ""}">${rate}</span>
      </li>`;
    }).join("")}</ol>`;
  }

  // Bucket label for a chart axis.
  function tick(t, bucket) {
    const d = new Date(`${t}T00:00:00`);
    if (bucket === "month") return d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }
  function tipTitle(t, bucket) {
    const d = new Date(`${t}T00:00:00`);
    if (bucket === "month") return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    if (bucket === "week") return `Week of ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
    return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }

  const charts = {};
  function setDefaults() {
    if (!window.Chart) return false;
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.font.size = 12;
    Chart.defaults.color = C.muted;
    Chart.defaults.maintainAspectRatio = false;
    Chart.defaults.plugins.legend.display = false;
    Object.assign(Chart.defaults.plugins.tooltip, { backgroundColor: C.tip, padding: 10, cornerRadius: 8, boxPadding: 4, titleFont: { weight: "600" } });
    return true;
  }

  function emptyNote(canvas, show, text) {
    const box = canvas.parentElement;
    let note = box.querySelector(".an-empty");
    if (show && !note) {
      note = document.createElement("p");
      note.className = "an-empty";
      box.appendChild(note);
    }
    if (note) {
      note.textContent = text || "Nothing for this period yet.";
      note.hidden = !show;
    }
    canvas.style.visibility = show ? "hidden" : "visible";
  }

  // Draws a hover line where the pointer is, so values line up by period.
  const crosshair = {
    id: "crosshair",
    afterDatasetsDraw(chart) {
      const active = chart.tooltip && chart.tooltip.getActiveElements();
      if (!active || !active.length) return;
      const x = active[0].element.x;
      const { top, bottom } = chart.chartArea;
      const ctx = chart.ctx;
      ctx.save();
      ctx.strokeStyle = "rgba(15,26,18,.25)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
      ctx.restore();
    },
  };

  // series: [{ t, ... }]; sets: [{ key, label, color, money }]; type "line" | "bar".
  function timeChart(id, series, bucket, sets, { type = "line", empty } = {}) {
    const canvas = document.getElementById(id);
    if (!canvas || !setDefaults()) return;
    const total = sets.reduce((s, set) => s + series.reduce((a, r) => a + (Number(r[set.key]) || 0), 0), 0);
    emptyNote(canvas, !total, empty);
    if (charts[id]) charts[id].destroy();
    const isMoney = sets.some((s) => s.money);
    const many = series.length > 40;
    charts[id] = new Chart(canvas, {
      type,
      data: {
        labels: series.map((r) => tick(r.t, bucket)),
        datasets: sets.map((set) => {
          const base = { label: set.label, data: series.map((r) => Number(r[set.key]) || 0), borderColor: set.color, backgroundColor: set.color };
          if (type === "bar") return { ...base, borderRadius: 4, borderSkipped: "bottom", maxBarThickness: 18, categoryPercentage: 0.7, barPercentage: 0.9, borderWidth: 0 };
          return {
            ...base,
            borderWidth: 2,
            cubicInterpolationMode: "monotone",
            pointRadius: many ? 0 : 2.5,
            pointHoverRadius: 5,
            pointBackgroundColor: "#fff",
            pointBorderWidth: 2,
            pointHoverBorderWidth: 2,
            fill: sets.length === 1 ? { target: "origin", above: set.fill || "rgba(22,101,52,.08)" } : false,
          };
        }),
      },
      options: {
        interaction: { mode: "index", intersect: false },
        plugins: {
          tooltip: {
            callbacks: {
              title: (items) => tipTitle(series[items[0].dataIndex].t, bucket),
              label: (ctx) => ` ${ctx.dataset.label}: ${sets[ctx.datasetIndex].money ? money(ctx.parsed.y) : int(ctx.parsed.y)}`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 14, padding: 6 } },
          y: {
            beginAtZero: true,
            grid: { color: C.grid, drawTicks: false },
            border: { display: false },
            ticks: { padding: 8, precision: 0, maxTicksLimit: 5, callback: (v) => (isMoney ? compact(v) : int(v)) },
          },
        },
      },
      plugins: type === "line" ? [crosshair] : [],
    });
  }

  function legend(items) {
    return `<div class="an-legend">${items.map((i) => `<span><i style="background:${i.color}"></i>${i.label}</span>`).join("")}</div>`;
  }

  // Range buttons: <div class="an-range" data-range-host>; remembers the choice.
  function rangePicker(host, { ranges, value, storeKey, onChange }) {
    let current = value;
    try { current = localStorage.getItem(storeKey) || value; } catch {}
    if (!ranges.some((r) => r[0] === current)) current = value;
    host.setAttribute("role", "group");
    host.setAttribute("aria-label", "Time period");
    host.innerHTML = ranges.map(([k, label]) => `<button type="button" data-range="${k}" aria-pressed="${k === current}">${label}</button>`).join("");
    host.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      current = b.dataset.range;
      host.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      try { localStorage.setItem(storeKey, current); } catch {}
      onChange(current);
    }));
    return current;
  }

  window.AN = { C, money, compact, int, pct, hours, initials, delta, kpi, bars, funnel, timeChart, legend, rangePicker, RANGE_WORDS };
})();
