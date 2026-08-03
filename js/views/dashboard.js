/**
 * views/dashboard.js — home page: next workout CTA, headline stats,
 * last workout, recent PRs, favorite exercises.
 */

import { getSessions, getSettings, nextScheduledTemplate, getTemplates } from '../workout.js';
import {
  sessionStats, weeklyVolume, monthlyVolume, prEvents, currentStreakWeeks,
  lifetimeStats, exerciseFrequency,
} from '../analytics.js';
import { esc, fmtCompact, fmtNum, fmtDate, fmtRelative } from '../ui.js';

export function renderDashboard(container) {
  const sessions = getSessions();
  const units = getSettings().units;
  const next = nextScheduledTemplate();

  /* Empty program AND no history → onboarding */
  if (getTemplates().length === 0 && sessions.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="big">🏋️</div>
        <h1>Welcome to Lift</h1>
        <p>Build your program first, then start logging.</p>
        <a class="btn btn-primary" href="#/program">Set up program</a>
      </div>`;
    return;
  }

  const last = sessions[0] ?? null;
  const lastStats = last ? sessionStats(last) : null;
  const weekVol = weeklyVolume(sessions, 1)[0]?.volume ?? 0;
  const monthVol = monthlyVolume(sessions, 1)[0]?.volume ?? 0;
  const streak = currentStreakWeeks(sessions);
  const life = lifetimeStats(sessions);
  const recentPRs = prEvents(sessions).slice(-5).reverse();
  const favorites = exerciseFrequency(sessions).slice(0, 5);

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Dashboard</h1><div class="sub">${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div></div>
      <a class="btn btn-ghost btn-sm" href="#/program">Edit program</a>
    </div>

    ${next ? `
    <div class="card" style="border-color: rgba(57,135,229,0.45)">
      <div class="session-item">
        <div class="meta">
          <div class="small muted">Next workout</div>
          <div class="title" style="font-size:1.15rem">${esc(next.name)}</div>
          <div class="sub">${next.exercises.length} exercises</div>
        </div>
        <a class="btn btn-primary" href="#/log/${esc(next.id)}">Start ▶</a>
      </div>
    </div>` : ''}

    <div class="stat-grid">
      <div class="stat"><div class="stat-value">${life.workouts}</div><div class="stat-label">Total workouts</div></div>
      <div class="stat"><div class="stat-value">${streak}</div><div class="stat-label">Week streak</div></div>
      <div class="stat"><div class="stat-value">${fmtCompact(weekVol)}</div><div class="stat-label">Volume this week</div><div class="stat-sub">${esc(units)}</div></div>
      <div class="stat"><div class="stat-value">${fmtCompact(monthVol)}</div><div class="stat-label">Volume this month</div><div class="stat-sub">${esc(units)}</div></div>
    </div>

    ${last ? `
    <div class="section-title">Last workout</div>
    <div class="card clickable" id="last-workout">
      <div class="session-item">
        <div class="meta">
          <div class="title">${esc(last.templateName)}</div>
          <div class="sub">${fmtRelative(last.date)} · ${lastStats.exercises} exercises · ${lastStats.sets} sets</div>
        </div>
        <div class="figures">${fmtCompact(lastStats.volume)} ${esc(units)}<br><span class="muted small">volume</span></div>
      </div>
    </div>` : `
    <div class="card"><p class="muted" style="margin:0">No workouts logged yet. Hit <strong>Start</strong> above to log your first one.</p></div>`}

    <div class="card-grid cols-2 mt-1">
      <div class="card">
        <h2>Recent PRs 🏆</h2>
        ${recentPRs.length ? recentPRs.map(pr => `
          <a class="list-link" href="#/exercise/${encodeURIComponent(pr.name)}">
            <span>${esc(pr.name)} <span class="muted small">${fmtDate(pr.date, { weekday: false })}</span></span>
            <span class="lv">${fmtNum(pr.value)} ${pr.type === 'e1rm' ? 'e1RM' : esc(units)}</span>
          </a>`).join('') : '<p class="muted small" style="margin:0">Beat a previous best to see PRs here.</p>'}
      </div>
      <div class="card">
        <h2>Favorite exercises</h2>
        ${favorites.length ? favorites.map(f => `
          <a class="list-link" href="#/exercise/${encodeURIComponent(f.name)}">
            <span>${esc(f.name)} <span class="muted small">${esc(f.bodyPart ?? '')}</span></span>
            <span class="lv">${f.count}×</span>
          </a>`).join('') : '<p class="muted small" style="margin:0">Your most-trained lifts will show up here.</p>'}
      </div>
    </div>
  `;

  if (last) {
    container.querySelector('#last-workout').onclick = () => { location.hash = `#/session/${last.id}`; };
  }
}
