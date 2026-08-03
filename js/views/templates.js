/**
 * views/templates.js — program editor.
 *
 * Routes:
 *   #/program      → list of workout days: reorder rotation, add,
 *                    duplicate, delete
 *   #/program/:id  → edit one day: add / rename / delete / reorder
 *                    exercises (drag & drop or arrows), set counts
 *
 * All edits save automatically (debounced) — no explicit save button.
 */

import {
  getTemplates, getTemplate, saveTemplate, createTemplate, duplicateTemplate,
  deleteTemplate, moveTemplate, reorderExercises, renameExerciseInHistory,
  exerciseDirectory, previousEntryForExercise, uid,
} from '../workout.js';
import { BODY_PARTS } from '../seed.js';
import { esc, toast, confirmDialog, debounce } from '../ui.js';

/* ================= Day list (#/program) ================= */

export function renderProgram(container) {
  const templates = getTemplates();
  container.innerHTML = `
    <div class="page-head">
      <div><h1>Program</h1><div class="sub">Your workout rotation, top to bottom</div></div>
      <button class="btn btn-primary btn-sm" id="btn-add-day">+ New day</button>
    </div>
    ${templates.length === 0 ? '<div class="empty-state"><div class="big">📋</div><p>No workout days yet — add one.</p></div>' : ''}
    <div id="day-list">
      ${templates.map((t, i) => `
        <div class="card" data-id="${esc(t.id)}">
          <div class="session-item">
            <div class="meta">
              <div class="title">${i + 1}. ${esc(t.name)}</div>
              <div class="sub">${t.exercises.length} exercises · ${t.exercises.reduce((n, e) => n + e.sets, 0)} working sets</div>
            </div>
            <div class="row-actions">
              <button class="icon-btn" data-act="up" title="Move up" ${i === 0 ? 'disabled' : ''}>▲</button>
              <button class="icon-btn" data-act="down" title="Move down" ${i === templates.length - 1 ? 'disabled' : ''}>▼</button>
              <button class="icon-btn" data-act="dup" title="Duplicate">⧉</button>
              <button class="icon-btn danger" data-act="del" title="Delete">🗑</button>
              <a class="btn btn-sm" href="#/program/${esc(t.id)}">Edit</a>
            </div>
          </div>
        </div>`).join('')}
    </div>
  `;

  container.querySelector('#btn-add-day').onclick = async () => {
    const t = await createTemplate('New Workout');
    location.hash = `#/program/${t.id}`;
  };

  container.querySelector('#day-list').addEventListener('click', async e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('[data-id]').dataset.id;
    const act = btn.dataset.act;
    if (act === 'up') await moveTemplate(id, -1);
    else if (act === 'down') await moveTemplate(id, +1);
    else if (act === 'dup') { await duplicateTemplate(id); toast('Day duplicated'); }
    else if (act === 'del') {
      const t = getTemplate(id);
      const ok = await confirmDialog(
        `Delete "${t.name}" from your rotation? Logged workouts are kept.`,
        { title: 'Delete workout day?', okLabel: 'Delete', danger: true });
      if (!ok) return;
      await deleteTemplate(id);
      toast('Day deleted', { kind: 'danger' });
    }
    renderProgram(container);
  });
}

/* ================= Day editor (#/program/:id) ================= */

export function renderProgramDay(container, { templateId }) {
  const template = getTemplate(templateId);
  if (!template) { container.innerHTML = '<div class="empty-state">Workout day not found.</div>'; return; }

  const save = debounce(() => saveTemplate(template), 400);
  // Known exercises (for the add-exercise datalist / search).
  const directory = [...exerciseDirectory().values()].sort((a, b) => a.name.localeCompare(b.name));

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Edit day</h1><div class="sub">Changes save automatically</div></div>
      <a class="btn btn-ghost btn-sm" href="#/program">← All days</a>
    </div>

    <div class="card">
      <label class="field-label" style="margin-top:0">Day name</label>
      <input id="day-name" value="${esc(template.name)}" placeholder="e.g. Chest, Shoulders, Triceps">
    </div>

    <div class="section-title">Exercises — drag ☰ to reorder</div>
    <div id="ex-list"></div>

    <div class="card">
      <h3>Add exercise</h3>
      <div class="field-row" style="margin-top:0.5rem">
        <input id="new-ex-name" list="ex-suggestions" placeholder="Search or type a name…" style="flex:2">
        <select id="new-ex-bp">${BODY_PARTS.map(bp => `<option>${bp}</option>`).join('')}</select>
      </div>
      <datalist id="ex-suggestions">
        ${directory.map(d => `<option value="${esc(d.name)}">`).join('')}
      </datalist>
      <button class="btn btn-primary btn-block" id="btn-add-ex" style="margin-top:0.6rem">+ Add exercise</button>
    </div>
  `;

  const exList = container.querySelector('#ex-list');

  function renderList() {
    exList.innerHTML = template.exercises.length === 0
      ? '<p class="muted small">No exercises yet — add your first one below.</p>'
      : template.exercises.map((ex, i) => `
      <div class="drag-row" draggable="true" data-index="${i}">
        <span class="drag-handle" title="Drag to reorder">☰</span>
        <input class="ex-name-input" value="${esc(ex.name)}" data-field="name" aria-label="Exercise name">
        <select class="ex-bp-select" data-field="bodyPart" aria-label="Body part">
          ${BODY_PARTS.map(bp => `<option ${bp === ex.bodyPart ? 'selected' : ''}>${bp}</option>`).join('')}
        </select>
        <input class="ex-sets-input" type="number" inputmode="numeric" min="1" max="10"
               value="${ex.sets}" data-field="sets" aria-label="Working sets" title="Working sets">
        <div class="row-actions">
          <button class="icon-btn" data-move="-1" title="Move up" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button class="icon-btn" data-move="1" title="Move down" ${i === template.exercises.length - 1 ? 'disabled' : ''}>▼</button>
          <button class="icon-btn danger" data-del title="Delete">✕</button>
        </div>
      </div>`).join('');
    wireDrag();
  }

  renderList();

  /* ---------- field edits ---------- */

  container.querySelector('#day-name').addEventListener('input', e => {
    template.name = e.target.value.trim() || 'Untitled';
    save();
  });

  exList.addEventListener('input', e => {
    const row = e.target.closest('.drag-row');
    if (!row || !e.target.dataset.field) return;
    const ex = template.exercises[Number(row.dataset.index)];
    const field = e.target.dataset.field;
    if (field === 'sets') {
      ex.sets = Math.max(1, Math.min(10, Number(e.target.value) || 1));
    } else if (field === 'name') {
      ex.pendingName = e.target.value; // committed on blur (rename flow below)
      return;
    } else {
      ex[field] = e.target.value;
    }
    save();
  });

  // Rename commits on blur so we can offer to carry history along.
  exList.addEventListener('focusout', async e => {
    if (!e.target.matches('[data-field="name"]')) return;
    const row = e.target.closest('.drag-row');
    const ex = template.exercises[Number(row.dataset.index)];
    const newName = (ex.pendingName ?? e.target.value).trim();
    delete ex.pendingName;
    if (!newName || newName === ex.name) { e.target.value = ex.name; return; }
    const oldName = ex.name;
    ex.name = newName;
    save.flush();
    // If the old name has logged history, offer to rename it there too.
    if (previousEntryForExercise(oldName)) {
      const ok = await confirmDialog(
        `Also rename "${oldName}" to "${newName}" in your workout history? ` +
        'This keeps all progress and PRs under the new name.',
        { title: 'Update history?', okLabel: 'Rename history' });
      if (ok) {
        const n = await renameExerciseInHistory(oldName, newName);
        toast(`Updated ${n} workout${n === 1 ? '' : 's'}`);
      }
    }
  });

  exList.addEventListener('click', async e => {
    const row = e.target.closest('.drag-row');
    if (!row) return;
    const i = Number(row.dataset.index);
    if (e.target.closest('[data-del]')) {
      const ex = template.exercises[i];
      const ok = await confirmDialog(`Remove "${ex.name}" from this day? History is kept.`,
        { title: 'Remove exercise?', okLabel: 'Remove', danger: true });
      if (!ok) return;
      template.exercises.splice(i, 1);
      save.flush();
      renderList();
    } else if (e.target.closest('[data-move]')) {
      const dir = Number(e.target.closest('[data-move]').dataset.move);
      const j = i + dir;
      if (j < 0 || j >= template.exercises.length) return;
      await reorderExercises(template.id, i, j);
      renderList();
    }
  });

  /* ---------- drag & drop ---------- */

  function wireDrag() {
    let fromIndex = null;
    exList.querySelectorAll('.drag-row').forEach(row => {
      row.addEventListener('dragstart', e => {
        fromIndex = Number(row.dataset.index);
        row.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', String(fromIndex)); } catch { /* IE */ }
      });
      row.addEventListener('dragend', () => {
        row.classList.remove('dragging');
        exList.querySelectorAll('.drag-over').forEach(r => r.classList.remove('drag-over'));
      });
      row.addEventListener('dragover', e => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        row.classList.add('drag-over');
      });
      row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
      row.addEventListener('drop', async e => {
        e.preventDefault();
        const toIndex = Number(row.dataset.index);
        if (fromIndex === null || fromIndex === toIndex) return;
        await reorderExercises(template.id, fromIndex, toIndex);
        fromIndex = null;
        renderList();
      });
    });
  }

  /* ---------- add exercise ---------- */

  const nameInput = container.querySelector('#new-ex-name');
  const bpSelect = container.querySelector('#new-ex-bp');

  // Auto-pick the body part when a known exercise is chosen from suggestions.
  nameInput.addEventListener('input', () => {
    const hit = directory.find(d => d.name.toLowerCase() === nameInput.value.trim().toLowerCase());
    if (hit) bpSelect.value = hit.bodyPart;
  });

  function addExercise() {
    const name = nameInput.value.trim();
    if (!name) { toast('Type an exercise name first'); return; }
    template.exercises.push({ id: uid(), name, bodyPart: bpSelect.value, sets: 3, notes: '' });
    save.flush();
    nameInput.value = '';
    renderList();
    toast(`${name} added`);
  }
  container.querySelector('#btn-add-ex').onclick = addExercise;
  nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') addExercise(); });
}
