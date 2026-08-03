/**
 * views/log.js — workout logging.
 *
 * Routes handled:
 *   #/log                → pick a workout day to start
 *   #/log/:templateId    → log a NEW workout (draft autosaved while typing)
 *   #/session/:id        → edit an EXISTING workout
 *
 * Speed features: previous weights/reps autofilled, numeric keypads,
 * Enter jumps to the next field, green flash when a weight beats the
 * all-time best, one-tap finish, PR toast on save.
 */

import {
  getTemplates, getTemplate, getSession, getSessions, getSettings,
  newSessionFromTemplate, previousEntryForExercise, lastSessionForTemplate,
  saveSession, deleteSession, getDraft, saveDraft, clearDraft,
  sessionHasData, loggedSets, exerciseKey,
} from '../workout.js';
import { prsInSession, exerciseSummary } from '../analytics.js';
import { esc, toast, confirmDialog, debounce, clone, toISODate, fmtDate, fmtNum } from '../ui.js';
import { startTimer } from '../timer.js';

/* ================= Workout picker (#/log) ================= */

export function renderLogPicker(container) {
  const templates = getTemplates();
  container.innerHTML = `
    <div class="page-head">
      <div><h1>Log a workout</h1><div class="sub">Pick today's session</div></div>
      <a class="btn btn-ghost btn-sm" href="#/program">Edit program</a>
    </div>
    ${templates.length === 0 ? `
      <div class="empty-state"><div class="big">📋</div><p>No workout days yet.</p>
      <a class="btn btn-primary" href="#/program">Create your program</a></div>` : ''}
    ${templates.map(t => {
      const draft = getDraft(t.id);
      const last = lastSessionForTemplate(t.id);
      return `
      <div class="card">
        <div class="session-item">
          <div class="meta">
            <div class="title">${esc(t.name)}</div>
            <div class="sub">${t.exercises.length} exercises${last ? ` · last: ${fmtDate(last.date, { weekday: false })}` : ''}</div>
          </div>
          <a class="btn ${draft ? '' : 'btn-primary'}" href="#/log/${esc(t.id)}">${draft ? 'Resume ⏸' : 'Start ▶'}</a>
        </div>
      </div>`;
    }).join('')}
  `;
}

/* ================= Logging view ================= */

// Module-level handle so app.js keyboard shortcuts can trigger a save.
let activeSave = null;
export function saveActiveWorkout() {
  if (activeSave) { activeSave(); return true; }
  return false;
}
export function clearActiveWorkout() { activeSave = null; }

export function renderLog(container, { templateId = null, sessionId = null }) {
  const editing = !!sessionId;
  const units = getSettings().units;
  let session;

  if (editing) {
    const existing = getSession(sessionId);
    if (!existing) { container.innerHTML = '<div class="empty-state">Workout not found.</div>'; return; }
    session = clone(existing);
  } else {
    const template = getTemplate(templateId);
    if (!template) { container.innerHTML = '<div class="empty-state">Workout day not found.</div>'; return; }
    const draft = getDraft(templateId);
    if (draft && draft.date === toISODate()) {
      session = draft; // resume today's in-progress workout
    } else {
      session = newSessionFromTemplate(template);
      autofillFromPrevious(session);
    }
  }

  // Previous-workout hints + all-time best weights (for the PR flash).
  const prevByEntry = session.entries.map(e => previousEntryForExercise(e.name, { excludeSessionId: session.id }));
  const bestWeight = new Map();
  for (const e of session.entries) {
    const key = exerciseKey(e.name);
    if (bestWeight.has(key)) continue;
    const sum = exerciseSummary(getSessions().filter(s => s.id !== session.id), e.name);
    bestWeight.set(key, sum?.maxWeight.value ?? 0);
  }

  const persistDraft = debounce(() => { if (!editing) saveDraft(session.templateId, session); }, 500);

  /* ---------- render ---------- */

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1>${esc(session.templateName)}</h1>
        <div class="sub">${editing ? 'Editing — press Save when done' : 'Logging · autosaves as you type'}</div>
      </div>
      ${editing
        ? `<input type="date" id="log-date" value="${esc(session.date)}" style="width:auto">`
        : `<span class="muted small nowrap">${fmtDate(session.date)}</span>`}
    </div>

    ${!editing && lastSessionForTemplate(session.templateId, { excludeSessionId: session.id }) ? `
      <div class="btn-row" style="margin-bottom:0.85rem">
        <button class="btn btn-sm" id="btn-copy-prev">⧉ Copy previous workout</button>
      </div>` : ''}

    <div id="entries"></div>

    <div class="card">
      <label class="field-label" for="workout-notes" style="margin-top:0">Workout notes</label>
      <textarea id="workout-notes" placeholder="How did the session go?">${esc(session.notes)}</textarea>
    </div>

    <div class="log-actions">
      <button class="btn btn-timer" id="btn-timer" title="Rest timer (T)">⏱ Rest</button>
      <button class="btn btn-primary" id="btn-finish">${editing ? '✓ Save changes' : '✓ Finish workout'}</button>
      ${editing
        ? '<button class="btn btn-danger btn-timer" id="btn-delete" title="Delete workout">🗑</button>'
        : '<button class="btn btn-ghost btn-timer" id="btn-discard" title="Discard">✕</button>'}
    </div>
  `;

  const entriesRoot = container.querySelector('#entries');

  function renderEntries() {
    entriesRoot.innerHTML = session.entries.map((entry, ei) => {
      const prev = prevByEntry[ei];
      const prevText = prev
        ? `Last: ${loggedSets(prev.entry).map(s => `${fmtNum(s.weight)}×${s.reps}`).join(', ')} · ${fmtDate(prev.session.date, { weekday: false })}`
        : 'First time — no history yet';
      return `
      <div class="card exercise-card" data-entry="${ei}">
        <div class="exercise-head">
          <a class="exercise-name" href="#/exercise/${encodeURIComponent(entry.name)}">${esc(entry.name)}</a>
          <span class="exercise-bp">${esc(entry.bodyPart ?? '')}</span>
        </div>
        <div class="prev-hint">${esc(prevText)}</div>
        <div class="set-header"><span>Set</span><span>Weight (${esc(units)})</span><span>Reps ➜ failure</span><span></span></div>
        ${entry.sets.map((set, si) => `
          <div class="set-row">
            <span class="set-num">${si + 1}</span>
            <input type="number" inputmode="decimal" step="any" min="0" placeholder="—"
                   value="${set.weight ?? ''}" data-entry="${ei}" data-set="${si}" data-field="weight"
                   aria-label="${esc(entry.name)} set ${si + 1} weight">
            <input type="number" inputmode="numeric" step="1" min="0" placeholder="—"
                   value="${set.reps ?? ''}" data-entry="${ei}" data-set="${si}" data-field="reps"
                   aria-label="${esc(entry.name)} set ${si + 1} reps">
            <button class="icon-btn danger set-remove" data-remove-set="${ei}:${si}" title="Remove set">✕</button>
          </div>`).join('')}
        <div class="btn-row" style="margin-top:0.35rem">
          <button class="btn btn-ghost btn-sm" data-add-set="${ei}">+ Add set</button>
          <button class="btn btn-ghost btn-sm" data-toggle-notes="${ei}">📝 Notes</button>
        </div>
        <div class="exercise-notes ${entry.notes ? '' : 'hidden'}" data-notes-box="${ei}">
          <textarea placeholder="Exercise notes (form cues, machine settings…)"
                    data-entry-notes="${ei}">${esc(entry.notes ?? '')}</textarea>
        </div>
      </div>`;
    }).join('');
    flashPRs();
  }

  function flashPRs() {
    entriesRoot.querySelectorAll('input[data-field="weight"]').forEach(inp => {
      const entry = session.entries[Number(inp.dataset.entry)];
      const best = bestWeight.get(exerciseKey(entry.name)) ?? 0;
      const v = parseFloat(inp.value);
      inp.classList.toggle('pr-flash', best > 0 && v > best);
    });
  }

  renderEntries();

  /* ---------- events (delegated) ---------- */

  entriesRoot.addEventListener('input', e => {
    const t = e.target;
    if (t.matches('input[data-field]')) {
      const set = session.entries[Number(t.dataset.entry)].sets[Number(t.dataset.set)];
      const v = t.value === '' ? null : parseFloat(t.value);
      set[t.dataset.field] = Number.isFinite(v) ? v : null;
      if (t.dataset.field === 'weight') flashPRs();
      persistDraft();
    } else if (t.matches('textarea[data-entry-notes]')) {
      session.entries[Number(t.dataset.entryNotes)].notes = t.value;
      persistDraft();
    }
  });

  entriesRoot.addEventListener('click', e => {
    const add = e.target.closest('[data-add-set]');
    const rem = e.target.closest('[data-remove-set]');
    const notes = e.target.closest('[data-toggle-notes]');
    if (add) {
      const entry = session.entries[Number(add.dataset.addSet)];
      // New set starts from the last set's numbers for fast logging.
      const prev = entry.sets[entry.sets.length - 1];
      entry.sets.push({ weight: prev?.weight ?? null, reps: prev?.reps ?? null });
      renderEntries();
      persistDraft();
    } else if (rem) {
      const [ei, si] = rem.dataset.removeSet.split(':').map(Number);
      if (session.entries[ei].sets.length <= 1) { toast('Every exercise needs at least one set'); return; }
      session.entries[ei].sets.splice(si, 1);
      renderEntries();
      persistDraft();
    } else if (notes) {
      entriesRoot.querySelector(`[data-notes-box="${notes.dataset.toggleNotes}"]`)?.classList.toggle('hidden');
    }
  });

  // Enter moves to the next numeric input (fast keyboard logging).
  entriesRoot.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.matches('input[data-field]')) return;
    e.preventDefault();
    const inputs = [...entriesRoot.querySelectorAll('input[data-field]')];
    const next = inputs[inputs.indexOf(e.target) + 1];
    if (next) { next.focus(); next.select?.(); }
  });

  container.querySelector('#workout-notes').addEventListener('input', e => {
    session.notes = e.target.value;
    persistDraft();
  });

  container.querySelector('#log-date')?.addEventListener('change', e => {
    if (e.target.value) session.date = e.target.value;
  });

  container.querySelector('#btn-copy-prev')?.addEventListener('click', () => {
    const last = lastSessionForTemplate(session.templateId, { excludeSessionId: session.id });
    if (!last) return;
    copyFromSession(session, last);
    renderEntries();
    persistDraft();
    toast('Copied previous workout');
  });

  container.querySelector('#btn-timer').onclick = () => startTimer();

  /* ---------- finish / save ---------- */

  async function finish() {
    persistDraft.cancel();
    if (!sessionHasData(session)) {
      toast('Log at least one set first', { kind: 'danger' });
      return;
    }
    // Drop trailing never-touched sets so history stays clean.
    for (const e of session.entries) {
      while (e.sets.length > 1 && !loggedSets(e).includes(e.sets[e.sets.length - 1]) &&
             e.sets[e.sets.length - 1].weight == null && e.sets[e.sets.length - 1].reps == null) {
        e.sets.pop();
      }
    }
    session.finishedAt = new Date().toISOString();
    await saveSession(session);
    if (!editing) await clearDraft(session.templateId);

    const prs = prsInSession(getSessions(), session.id);
    if (prs.length > 0) {
      const top = prs.find(p => p.type === 'weight') ?? prs[0];
      toast(`🏆 ${prs.length} PR${prs.length > 1 ? 's' : ''}! ${top.name}: ${fmtNum(top.value)} ${top.type === 'e1rm' ? 'e1RM' : getSettings().units}`,
        { kind: 'good', duration: 4200 });
    } else {
      toast(editing ? 'Workout updated' : 'Workout saved 💪', { kind: 'good' });
    }
    activeSave = null;
    location.hash = editing ? '#/history' : '#/';
  }

  activeSave = finish;
  container.querySelector('#btn-finish').onclick = finish;

  container.querySelector('#btn-discard')?.addEventListener('click', async () => {
    const ok = await confirmDialog('Discard this workout? Entered sets will be lost.',
      { title: 'Discard workout?', okLabel: 'Discard', danger: true });
    if (!ok) return;
    persistDraft.cancel();
    await clearDraft(session.templateId);
    activeSave = null;
    location.hash = '#/log';
  });

  container.querySelector('#btn-delete')?.addEventListener('click', async () => {
    const ok = await confirmDialog('Permanently delete this workout from history?',
      { title: 'Delete workout?', okLabel: 'Delete', danger: true });
    if (!ok) return;
    await deleteSession(session.id);
    toast('Workout deleted', { kind: 'danger' });
    activeSave = null;
    location.hash = '#/history';
  });
}

/* ================= helpers ================= */

/** Prefill a fresh session's sets with each exercise's previous numbers. */
function autofillFromPrevious(session) {
  for (const entry of session.entries) {
    const prev = previousEntryForExercise(entry.name);
    if (!prev) continue;
    const prevSets = loggedSets(prev.entry);
    entry.sets.forEach((set, i) => {
      const src = prevSets[Math.min(i, prevSets.length - 1)];
      if (src) { set.weight = src.weight; set.reps = src.reps; }
    });
  }
}

/** Overwrite the session's sets with those of another session (copy-previous). */
function copyFromSession(session, source) {
  for (const entry of session.entries) {
    const srcEntry = source.entries.find(e => exerciseKey(e.name) === exerciseKey(entry.name));
    if (!srcEntry) continue;
    const src = loggedSets(srcEntry);
    if (src.length === 0) continue;
    entry.sets = src.map(s => ({ weight: s.weight, reps: s.reps }));
  }
}
