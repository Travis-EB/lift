/**
 * views/calendar.js — month calendar of workouts.
 * Workout days are highlighted with the split name; past days with no
 * workout (since your first session) are marked as missed. Clicking a
 * workout day opens its details below the grid.
 */

import { getSessions, getSettings } from '../workout.js';
import { sessionStats } from '../analytics.js';
import { esc, fmtCompact, fmtDate, toISODate } from '../ui.js';

// Remember the displayed month across re-renders.
let cursor = null; // Date at the first of the displayed month

export function renderCalendar(container) {
  const sessions = getSessions();
  const units = getSettings().units;
  const today = toISODate();
  const firstWorkoutDate = sessions.length ? sessions[sessions.length - 1].date : null;

  if (!cursor) {
    const now = new Date();
    cursor = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  const byDate = new Map(); // 'YYYY-MM-DD' -> [session, ...]
  for (const s of sessions) {
    if (!byDate.has(s.date)) byDate.set(s.date, []);
    byDate.get(s.date).push(s);
  }

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDow; i++) {
    const d = new Date(year, month, -firstDow + i + 1);
    cells.push({ date: toISODate(d), out: true });
  }
  for (let d = 1; d <= daysInMonth; d++) cells.push({ date: toISODate(new Date(year, month, d)), out: false });
  while (cells.length % 7 !== 0) {
    const d = new Date(year, month, daysInMonth + (cells.length - firstDow - daysInMonth) + 1);
    cells.push({ date: toISODate(d), out: true });
  }

  container.innerHTML = `
    <div class="page-head"><div><h1>Calendar</h1>
      <div class="sub">${sessions.length} workouts total</div></div></div>

    <div class="card">
      <div class="cal-nav">
        <button class="icon-btn" id="cal-prev" title="Previous month">◀</button>
        <h2 style="margin:0">${cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
        <button class="icon-btn" id="cal-next" title="Next month">▶</button>
      </div>
      <div class="cal-grid">
        ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="cal-dow">${d}</div>`).join('')}
        ${cells.map(c => {
          const daySessions = byDate.get(c.date) ?? [];
          const has = daySessions.length > 0;
          const missed = !has && !c.out && c.date < today && firstWorkoutDate && c.date >= firstWorkoutDate;
          const classes = ['cal-day', c.out ? 'out' : '', c.date === today ? 'today' : '',
            has ? 'has-workout' : '', missed ? 'missed' : ''].filter(Boolean).join(' ');
          return `
          <div class="${classes}" ${has ? `data-date="${esc(c.date)}"` : ''} ${has ? 'role="button" tabindex="0"' : ''}>
            <span class="cal-date">${Number(c.date.slice(8))}</span>
            ${has ? `<span class="cal-tag">${esc(shorten(daySessions[0].templateName))}${daySessions.length > 1 ? ' +' : ''}</span>` : ''}
          </div>`;
        }).join('')}
      </div>
      <div class="cal-legend">
        <span><span class="dot" style="background:var(--accent-soft);border:1px solid var(--accent)"></span>Workout</span>
        <span><span class="dot" style="background:var(--surface-3)"></span>Missed / rest</span>
        <span><span class="dot" style="border:1px solid var(--accent)"></span>Today</span>
      </div>
    </div>

    <div id="cal-detail"></div>
  `;

  container.querySelector('#cal-prev').onclick = () => { cursor = new Date(year, month - 1, 1); renderCalendar(container); };
  container.querySelector('#cal-next').onclick = () => { cursor = new Date(year, month + 1, 1); renderCalendar(container); };

  const detail = container.querySelector('#cal-detail');

  function showDay(date) {
    const daySessions = byDate.get(date) ?? [];
    detail.innerHTML = `
      <div class="section-title">${fmtDate(date)}</div>
      ${daySessions.map(s => {
        const st = sessionStats(s);
        return `
        <div class="card clickable" data-session="${esc(s.id)}">
          <div class="session-item">
            <div class="meta">
              <div class="title">${esc(s.templateName)}</div>
              <div class="sub">${st.exercises} exercises · ${st.sets} sets${s.notes ? ` · “${esc(s.notes.slice(0, 60))}”` : ''}</div>
            </div>
            <div class="figures">${fmtCompact(st.volume)} ${esc(units)}<br><span class="muted small">tap to view</span></div>
          </div>
        </div>`;
      }).join('')}
    `;
    detail.querySelectorAll('[data-session]').forEach(el => {
      el.onclick = () => { location.hash = `#/session/${el.dataset.session}`; };
    });
    detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  container.querySelector('.cal-grid').addEventListener('click', e => {
    const day = e.target.closest('[data-date]');
    if (day) showDay(day.dataset.date);
  });
  container.querySelector('.cal-grid').addEventListener('keydown', e => {
    const day = e.target.closest('[data-date]');
    if (day && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showDay(day.dataset.date); }
  });
}

/** "Chest, Shoulders, Triceps" → "CST"; short names pass through. */
function shorten(name) {
  if (name.length <= 9) return name;
  const words = name.replace(/[()]/g, '').split(/[\s,]+/).filter(Boolean);
  if (words.length === 1) return name.slice(0, 8);
  return words.map(w => w[0].toUpperCase()).join('');
}
