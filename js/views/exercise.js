/**
 * views/exercise.js — detail page for one exercise (#/exercise/:name):
 * PR stats, weight / e1RM / volume charts, recent sessions and full history.
 */

import { getSessions, getSettings, exerciseDirectory, exerciseKey } from '../workout.js';
import { exerciseSummary } from '../analytics.js';
import { lineChart, barChart, PALETTE } from '../charts.js';
import { esc, fmtNum, fmtCompact, fmtPct, fmtDate } from '../ui.js';

export function renderExercise(container, { name }) {
  const sessions = getSessions();
  const units = getSettings().units;
  const dir = exerciseDirectory().get(exerciseKey(name));
  const displayName = dir?.name ?? name;
  const summary = exerciseSummary(sessions, name);

  if (!summary) {
    container.innerHTML = `
      <div class="page-head"><div><h1>${esc(displayName)}</h1>
        ${dir ? `<div class="sub">${esc(dir.bodyPart)}</div>` : ''}</div></div>
      <div class="empty-state"><div class="big">📊</div>
        <p>No logged sets for this exercise yet.</p>
        <a class="btn btn-primary" href="#/log">Log a workout</a></div>`;
    return;
  }

  const per = summary.sessions; // oldest first
  const recent = [...per].reverse().slice(0, 5);

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1>${esc(displayName)}</h1>
        <div class="sub">${esc(dir?.bodyPart ?? '')} · ${per.length} sessions ·
          first ${fmtDate(summary.firstDate, { weekday: false })}</div>
      </div>
      <button class="btn btn-ghost btn-sm" onclick="history.back()">← Back</button>
    </div>

    <div class="stat-grid">
      <div class="stat">
        <div class="stat-value">${fmtNum(summary.maxWeight.value)} <span class="small muted">${esc(units)}</span></div>
        <div class="stat-label">Highest weight</div>
        <div class="stat-sub">×${summary.maxWeight.reps} · ${fmtDate(summary.maxWeight.date, { weekday: false })}</div>
      </div>
      <div class="stat">
        <div class="stat-value">${fmtNum(summary.maxE1rm.value)} <span class="small muted">${esc(units)}</span></div>
        <div class="stat-label">Best est. 1RM</div>
        <div class="stat-sub">${fmtNum(summary.maxE1rm.weight)}×${summary.maxE1rm.reps} · ${fmtDate(summary.maxE1rm.date, { weekday: false })}</div>
      </div>
      <div class="stat">
        <div class="stat-value">${fmtNum(summary.avgWeight)}</div>
        <div class="stat-label">Avg weight</div>
        <div class="stat-sub">avg reps ${fmtNum(summary.avgReps)}</div>
      </div>
      <div class="stat">
        <div class="stat-value ${summary.improvement != null && summary.improvement >= 0 ? 'delta-up' : 'delta-down'}">${fmtPct(summary.improvement)}</div>
        <div class="stat-label">e1RM change</div>
        <div class="stat-sub">first → latest session</div>
      </div>
    </div>

    <div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">
      <div class="stat"><div class="stat-value">${fmtCompact(summary.totalVolume)}</div><div class="stat-label">Total volume (${esc(units)})</div></div>
      <div class="stat"><div class="stat-value">${fmtNum(summary.totalReps)}</div><div class="stat-label">Total reps</div></div>
      <div class="stat"><div class="stat-value">${summary.totalSets}</div><div class="stat-label">Total sets</div></div>
    </div>

    <div class="card-grid cols-2">
      <div class="card chart-card"><h3>Top-set weight <span class="muted small">(${esc(units)})</span></h3>
        <div class="chart-box" id="ch-weight"></div></div>
      <div class="card chart-card"><h3>Estimated 1RM <span class="muted small">(Epley, ${esc(units)})</span></h3>
        <div class="chart-box" id="ch-e1rm"></div></div>
    </div>
    <div class="card chart-card"><h3>Volume per session <span class="muted small">(${esc(units)})</span></h3>
      <div class="chart-box" id="ch-volume"></div></div>

    <div class="section-title">Recent sessions</div>
    <div class="table-wrap"><table>
      <thead><tr><th>Date</th><th class="num">Top set</th><th class="num">Sets</th><th class="num">Volume</th><th></th></tr></thead>
      <tbody>
        ${recent.map(s => `
          <tr>
            <td><strong>${fmtDate(s.date, { weekday: false })}</strong></td>
            <td class="num">${fmtNum(s.topWeight)} ${esc(units)}</td>
            <td class="num">${s.sets}</td>
            <td class="num">${fmtCompact(s.volume)}</td>
            <td><a href="#/session/${esc(s.sessionId)}" class="small">edit</a></td>
          </tr>`).join('')}
      </tbody>
    </table></div>

    <div class="section-title">Complete history — every set</div>
    <div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Workout</th><th class="num">Set</th><th class="num">Weight</th><th class="num">Reps</th><th class="num">e1RM</th></tr></thead>
      <tbody>
        ${[...summary.rows].reverse().map(r => `
          <tr>
            <td>${fmtDate(r.date, { weekday: false })}</td>
            <td>${esc(r.templateName)}</td>
            <td class="num">${r.setIndex}</td>
            <td class="num"><strong>${fmtNum(r.weight)}</strong></td>
            <td class="num">${r.reps}</td>
            <td class="num">${fmtNum(r.e1rm)}</td>
          </tr>`).join('')}
      </tbody>
    </table></div>
  `;

  const labels = per.map(s => fmtDate(s.date, { weekday: false }));
  lineChart('ch-weight', {
    labels, data: per.map(s => s.topWeight),
    label: 'Top-set weight', color: PALETTE.blue, tooltipSuffix: ` ${units}`,
  });
  lineChart('ch-e1rm', {
    labels, data: per.map(s => Math.round(s.bestE1rm * 10) / 10),
    label: 'Estimated 1RM', color: PALETTE.aqua, tooltipSuffix: ` ${units}`,
  });
  barChart('ch-volume', {
    labels, data: per.map(s => Math.round(s.volume)),
    label: 'Volume', tooltipSuffix: ` ${units}`,
  });
}
