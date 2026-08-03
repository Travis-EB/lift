/**
 * charts.js — thin wrappers around Chart.js with the app's dark theme
 * baked in. Views only call the helpers here; they never touch Chart.js
 * directly. If the Chart.js CDN failed to load (offline), every helper
 * renders a friendly fallback message instead of throwing.
 *
 * Design rules applied throughout: single y-axis per chart, one hue for
 * magnitude (bars), recessive grid, legends only when there are ≥2 series.
 */

/* Dark-surface validated palette (see styles.css --series-*) */
export const PALETTE = {
  blue: '#3987e5',
  orange: '#d95926',
  aqua: '#199e70',
  yellow: '#c98500',
  magenta: '#d55181',
  grid: '#2c2c2a',
  ink: '#c3c2b7',
  muted: '#898781',
  surface: '#1a1a19',
  good: '#0ca30c',
};

const live = new Set(); // every mounted chart, destroyed on view change

export function chartsAvailable() {
  return typeof window.Chart !== 'undefined';
}

/** Set global Chart.js defaults once at startup. */
export function initChartDefaults() {
  if (!chartsAvailable()) return;
  const C = window.Chart;
  C.defaults.color = PALETTE.ink;
  C.defaults.borderColor = PALETTE.grid;
  C.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  C.defaults.font.size = 11;
  C.defaults.plugins.legend.labels.boxWidth = 12;
  C.defaults.plugins.legend.labels.boxHeight = 12;
  C.defaults.plugins.tooltip.backgroundColor = '#2c2c2a';
  C.defaults.plugins.tooltip.borderColor = 'rgba(255,255,255,0.16)';
  C.defaults.plugins.tooltip.borderWidth = 1;
  C.defaults.plugins.tooltip.titleColor = '#ffffff';
  C.defaults.plugins.tooltip.bodyColor = PALETTE.ink;
  C.defaults.plugins.tooltip.padding = 10;
  C.defaults.plugins.tooltip.cornerRadius = 8;
  C.defaults.animation.duration = 350;
}

/** Destroy every chart created since the last call (run on view change). */
export function destroyCharts() {
  for (const c of live) c.destroy();
  live.clear();
}

/**
 * Mount a chart into the .chart-box container with the given id.
 * Renders a fallback message when Chart.js is missing or data is empty.
 */
function mount(boxId, config, { empty = false, emptyMsg = 'Not enough data yet — log a few workouts.' } = {}) {
  const box = document.getElementById(boxId);
  if (!box) return null;
  if (!chartsAvailable()) {
    box.innerHTML = `<div class="chart-empty">Charts need the Chart.js CDN — connect to the internet and reload.</div>`;
    return null;
  }
  if (empty) {
    box.innerHTML = `<div class="chart-empty">${emptyMsg}</div>`;
    return null;
  }
  box.innerHTML = '<canvas></canvas>';
  const chart = new window.Chart(box.querySelector('canvas'), config);
  live.add(chart);
  return chart;
}

const axisDefaults = {
  grid: { color: PALETTE.grid, drawTicks: false },
  ticks: { color: PALETTE.muted, maxRotation: 0, autoSkip: true, autoSkipPadding: 12 },
  border: { color: '#383835' },
};

function baseScales({ yTitle } = {}) {
  return {
    x: { ...axisDefaults, grid: { display: false } },
    y: {
      ...axisDefaults,
      beginAtZero: false,
      title: yTitle ? { display: true, text: yTitle, color: PALETTE.muted, font: { size: 10 } } : undefined,
    },
  };
}

/** Single-series line chart (weight over time, e1RM over time…). */
export function lineChart(boxId, { labels, data, label, color = PALETTE.blue, yTitle, tooltipSuffix = '' }) {
  return mount(boxId, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label,
        data,
        borderColor: color,
        backgroundColor: color,
        borderWidth: 2,
        pointRadius: labels.length > 30 ? 0 : 3,
        pointHoverRadius: 5,
        tension: 0.25,
        fill: false,
        spanGaps: true,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false }, // single series — the card title names it
        tooltip: { callbacks: { label: ctx => ` ${ctx.parsed.y.toLocaleString(undefined, { maximumFractionDigits: 1 })}${tooltipSuffix}` } },
      },
      scales: baseScales({ yTitle }),
    },
  }, { empty: !labels?.length });
}

/** Single-hue bar chart (weekly/monthly volume, session volume…). */
export function barChart(boxId, { labels, data, label, color = PALETTE.blue, yTitle, tooltipSuffix = '', horizontal = false }) {
  const scales = horizontal
    ? { x: { ...axisDefaults, beginAtZero: true }, y: { ...axisDefaults, grid: { display: false } } }
    : { ...baseScales({ yTitle }), y: { ...axisDefaults, beginAtZero: true, title: yTitle ? { display: true, text: yTitle, color: PALETTE.muted, font: { size: 10 } } : undefined } };
  return mount(boxId, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label,
        data,
        backgroundColor: color,
        borderRadius: 4,
        borderSkipped: 'start', // rounded data-end, flat baseline end
        maxBarThickness: 36,
        categoryPercentage: 0.7,
      }],
    },
    options: {
      indexAxis: horizontal ? 'y' : 'x',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => ` ${(horizontal ? ctx.parsed.x : ctx.parsed.y).toLocaleString(undefined, { maximumFractionDigits: 0 })}${tooltipSuffix}` } },
      },
      scales,
    },
  }, { empty: !labels?.length || data.every(v => !v) });
}

/** Scatter timeline of PR events. `points` = [{x: 'YYYY-MM-DD', y, label}]. */
export function prTimelineChart(boxId, { points, tooltipSuffix = '' }) {
  const labels = [...new Set(points.map(p => p.x))].sort();
  const idx = new Map(labels.map((d, i) => [d, i]));
  return mount(boxId, {
    type: 'scatter',
    data: {
      datasets: [{
        label: 'PR',
        data: points.map(p => ({ x: idx.get(p.x), y: p.y, meta: p })),
        backgroundColor: PALETTE.good,
        pointRadius: 5,
        pointHoverRadius: 7,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: items => items[0]?.raw?.meta?.label ?? '',
            label: ctx => ` ${ctx.raw.meta.x} — ${ctx.parsed.y.toLocaleString(undefined, { maximumFractionDigits: 1 })}${tooltipSuffix}`,
          },
        },
      },
      scales: {
        x: {
          ...axisDefaults,
          grid: { display: false },
          ticks: {
            color: PALETTE.muted,
            callback: v => labels[Math.round(v)] ?? '',
            maxTicksLimit: 6,
          },
        },
        y: { ...axisDefaults, beginAtZero: false },
      },
    },
  }, { empty: points.length === 0, emptyMsg: 'No personal records yet — beat a previous weight or e1RM to land here.' });
}
