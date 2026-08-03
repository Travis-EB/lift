/**
 * views/history.js — searchable, filterable workout history.
 * Filters: free-text search, exercise, body part, workout day, date range.
 * Each row opens the session editor; delete is available inline.
 */

import { getSessions, getTemplates, getSettings, exerciseDirectory, exerciseKey, deleteSession, loggedSets } from '../workout.js';
import { sessionStats, prEvents } from '../analytics.js';
import { BODY_PARTS } from '../seed.js';
import { esc, fmtDate, fmtCompact, toast, confirmDialog, debounce } from '../ui.js';

// Filter state survives navigation within a session of use.
const filters = { q: '', exercise: '', bodyPart: '', template: '', from: '', to: '' };

export function renderHistory(container) {
  const units = getSettings().units;
  const exercises = [...exerciseDirectory().values()].sort((a, b) => a.name.localeCompare(b.name));
  const templates = getTemplates();

  container.innerHTML = `
    <div class="page-head"><div><h1>History</h1><div class="sub" id="hist-count"></div></div></div>

    <div class="filters">
      <input class="full" id="f-q" type="search" placeholder="Search exercises, notes, workouts…  ( / )"
             value="${esc(filters.q)}">
      <select id="f-exercise">
        <option value="">All exercises</option>
        ${exercises.map(e => `<option value="${esc(e.key)}" ${filters.exercise === e.key ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}
      </select>
      <select id="f-bp">
        <option value="">All body parts</option>
        ${BODY_PARTS.map(bp => `<option ${filters.bodyPart === bp ? 'selected' : ''}>${bp}</option>`).join('')}
      </select>
      <select id="f-template">
        <option value="">All workout days</option>
        ${templates.map(t => `<option value="${esc(t.id)}" ${filters.template === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
      </select>
      <input id="f-from" type="date" value="${esc(filters.from)}" title="From date">
      <input id="f-to" type="date" value="${esc(filters.to)}" title="To date">
    </div>

    <div id="hist-list"></div>
  `;

  const list = container.querySelector('#hist-list');
  const count = container.querySelector('#hist-count');

  function apply() {
    const sessions = getSessions().filter(s => {
      if (filters.template && s.templateId !== filters.template) return false;
      if (filters.from && s.date < filters.from) return false;
      if (filters.to && s.date > filters.to) return false;
      if (filters.exercise && !s.entries.some(e => exerciseKey(e.name) === filters.exercise && loggedSets(e).length)) return false;
      if (filters.bodyPart && !s.entries.some(e => e.bodyPart === filters.bodyPart && loggedSets(e).length)) return false;
      if (filters.q) {
        const q = filters.q.toLowerCase();
        const hay = [s.templateName, s.notes, ...s.entries.flatMap(e => [e.name, e.notes])].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Which sessions produced PRs (badge on the row).
    const prSessions = new Set(prEvents(getSessions()).map(p => p.sessionId));

    count.textContent = `${sessions.length} workout${sessions.length === 1 ? '' : 's'}`;
    list.innerHTML = sessions.length === 0
      ? '<div class="empty-state"><div class="big">🔍</div><p>No workouts match these filters.</p></div>'
      : sessions.map(s => {
        const st = sessionStats(s);
        return `
        <div class="card clickable" data-id="${esc(s.id)}">
          <div class="session-item">
            <div class="meta">
              <div class="title">${esc(s.templateName)}${prSessions.has(s.id) ? '<span class="pr-badge">PR</span>' : ''}</div>
              <div class="sub">${fmtDate(s.date)} · ${st.exercises} exercises · ${st.sets} sets${s.notes ? ' · 📝' : ''}</div>
            </div>
            <div class="figures">
              ${fmtCompact(st.volume)} ${esc(units)}<br>
              <button class="btn btn-ghost btn-sm" data-del="${esc(s.id)}" title="Delete workout">🗑</button>
            </div>
          </div>
        </div>`;
      }).join('');
  }

  apply();

  const debouncedApply = debounce(apply, 250);
  container.querySelector('#f-q').addEventListener('input', e => { filters.q = e.target.value; debouncedApply(); });
  container.querySelector('#f-exercise').onchange = e => { filters.exercise = e.target.value; apply(); };
  container.querySelector('#f-bp').onchange = e => { filters.bodyPart = e.target.value; apply(); };
  container.querySelector('#f-template').onchange = e => { filters.template = e.target.value; apply(); };
  container.querySelector('#f-from').onchange = e => { filters.from = e.target.value; apply(); };
  container.querySelector('#f-to').onchange = e => { filters.to = e.target.value; apply(); };

  list.addEventListener('click', async e => {
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      const ok = await confirmDialog('Permanently delete this workout from history?',
        { title: 'Delete workout?', okLabel: 'Delete', danger: true });
      if (ok) {
        await deleteSession(del.dataset.del);
        toast('Workout deleted', { kind: 'danger' });
        apply();
      }
      return;
    }
    const card = e.target.closest('[data-id]');
    if (card) location.hash = `#/session/${card.dataset.id}`;
  });
}

/** Focus the history search box (used by the "/" keyboard shortcut). */
export function focusHistorySearch() {
  document.getElementById('f-q')?.focus();
}
