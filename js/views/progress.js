/**
 * views/progress.js — analytics dashboard: overall charts plus a
 * per-body-part breakdown with strongest / most-improved exercises.
 */

import { getSessions, getSettings } from '../workout.js';
import {
  weeklyVolume, monthlyVolume, volumeByBodyPart, exerciseFrequency,
  prEvents, bodyPartReport,
} from '../analytics.js';
import { barChart, prTimelineChart } from '../charts.js';
import { esc, fmtCompact, fmtNum, fmtPct } from '../ui.js';

export function renderProgress(container) {
  const sessions = getSessions();
  const units = getSettings().units;

  if (sessions.length === 0) {
    container.innerHTML = `
      <div class="page-head"><div><h1>Progress</h1></div></div>
      <div class="empty-state"><div class="big">📈</div>
        <p>Analytics appear after your first logged workout.</p>
        <a class="btn btn-primary" href="#/log">Log a workout</a>
      </div>`;
    return;
  }

  const report = bodyPartReport(sessions);

  container.innerHTML = `
    <div class="page-head"><div><h1>Progress</h1>
      <div class="sub">${sessions.length} workouts · tap any exercise for details</div></div></div>

    <div class="card-grid cols-2">
      <div class="card chart-card"><h3>Weekly volume <span class="muted small">(${esc(units)})</span></h3>
        <div class="chart-box" id="ch-weekly"></div></div>
      <div class="card chart-card"><h3>Monthly volume <span class="muted small">(${esc(units)})</span></h3>
        <div class="chart-box" id="ch-monthly"></div></div>
      <div class="card chart-card"><h3>Volume by body part <span class="muted small">(last 30 days)</span></h3>
        <div class="chart-box" id="ch-bodypart"></div></div>
      <div class="card chart-card"><h3>Exercise frequency <span class="muted small">(sessions)</span></h3>
        <div class="chart-box" id="ch-frequency"></div></div>
    </div>

    <div class="card chart-card"><h3>Personal record timeline <span class="muted small">(e1RM, ${esc(units)})</span></h3>
      <div class="chart-box" id="ch-prs"></div></div>

    <div class="section-title">By body part</div>
    <div class="card-grid cols-2">
      ${report.map(bp => `
        <div class="card">
          <div class="exercise-head">
            <h2 style="margin:0">${esc(bp.bodyPart)}</h2>
            <span class="exercise-bp">${bp.workouts} workout${bp.workouts === 1 ? '' : 's'}</span>
          </div>
          <div class="stat-grid" style="grid-template-columns:1fr 1fr;margin:0.6rem 0">
            <div class="stat" style="padding:0.55rem 0.7rem">
              <div class="stat-value" style="font-size:1.05rem">${fmtCompact(bp.volume)}</div>
              <div class="stat-label">Total volume</div>
            </div>
            <div class="stat" style="padding:0.55rem 0.7rem">
              <div class="stat-value" style="font-size:1.05rem">
                <span class="${deltaClass(bp.volumeDelta)}">${fmtPct(bp.volumeDelta)}</span>
              </div>
              <div class="stat-label">Volume 30d</div>
            </div>
            <div class="stat" style="padding:0.55rem 0.7rem">
              <div class="stat-value" style="font-size:1.05rem">
                <span class="${deltaClass(bp.weightDelta)}">${fmtPct(bp.weightDelta)}</span>
              </div>
              <div class="stat-label">Avg top weight 30d</div>
            </div>
            <div class="stat" style="padding:0.55rem 0.7rem">
              <div class="stat-value" style="font-size:1.05rem">${bp.exerciseCount}</div>
              <div class="stat-label">Exercises</div>
            </div>
          </div>
          <div class="small muted" style="margin-bottom:2px">Strongest (best e1RM)</div>
          ${bp.strongest.map(x => `
            <a class="list-link" href="#/exercise/${encodeURIComponent(x.name)}">
              <span>${esc(x.name)}</span><span class="lv">${fmtNum(x.maxE1rm.value)}</span>
            </a>`).join('') || '<p class="muted small">—</p>'}
          ${bp.improved.length ? `
            <div class="small muted" style="margin:0.6rem 0 2px">Most improved (e1RM change)</div>
            ${bp.improved.map(x => `
              <a class="list-link" href="#/exercise/${encodeURIComponent(x.name)}">
                <span>${esc(x.name)}</span>
                <span class="lv ${deltaClass(x.improvement)}">${fmtPct(x.improvement)}</span>
              </a>`).join('')}` : ''}
        </div>`).join('')}
    </div>
  `;

  /* ---------- charts ---------- */

  const weekly = weeklyVolume(sessions, 12);
  barChart('ch-weekly', {
    labels: weekly.map(b => b.label),
    data: weekly.map(b => Math.round(b.volume)),
    label: 'Volume', tooltipSuffix: ` ${units}`,
  });

  const monthly = monthlyVolume(sessions, 12);
  barChart('ch-monthly', {
    labels: monthly.map(b => b.label),
    data: monthly.map(b => Math.round(b.volume)),
    label: 'Volume', tooltipSuffix: ` ${units}`,
  });

  const byPart = volumeByBodyPart(sessions, { sinceDays: 30 });
  barChart('ch-bodypart', {
    labels: byPart.map(b => b.bodyPart),
    data: byPart.map(b => Math.round(b.volume)),
    label: 'Volume', horizontal: true, tooltipSuffix: ` ${units}`,
  });

  const freq = exerciseFrequency(sessions).slice(0, 10);
  barChart('ch-frequency', {
    labels: freq.map(f => f.name),
    data: freq.map(f => f.count),
    label: 'Sessions', horizontal: true, tooltipSuffix: ' sessions',
  });

  const prs = prEvents(sessions).filter(p => p.type === 'e1rm');
  prTimelineChart('ch-prs', {
    points: prs.map(p => ({ x: p.date, y: Math.round(p.value * 10) / 10, label: p.name })),
    tooltipSuffix: ` ${units}`,
  });
}

function deltaClass(fraction) {
  if (fraction == null || !Number.isFinite(fraction)) return 'muted';
  return fraction >= 0 ? 'delta-up' : 'delta-down';
}
