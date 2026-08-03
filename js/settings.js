/**
 * settings.js — settings view plus backup (export/import JSON).
 * The export format is versioned (`formatVersion`) so future schema
 * changes can migrate old backups in `migrateSnapshot`.
 */

import { storage } from './storage.js';
import {
  getSettings, updateSettings, exportSnapshot, importSnapshot, resetAllData, getSessions,
} from './workout.js';
import { esc, toast, confirmDialog, toISODate } from './ui.js';

/* ---------------- Backup helpers ---------------- */

/** Download the full data snapshot as a JSON file. */
export function downloadBackup() {
  const snapshot = exportSnapshot();
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lift-backup-${toISODate()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Validate + migrate an imported snapshot. Throws with a readable message
 * on invalid input. Future format versions add migration steps here.
 */
export function migrateSnapshot(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Not a JSON object.');
  if (raw.app !== 'lift-tracker') throw new Error('This file was not exported by Lift.');
  if (typeof raw.formatVersion !== 'number') throw new Error('Missing format version.');
  if (raw.formatVersion > 1) throw new Error(`Backup format v${raw.formatVersion} is newer than this app understands.`);
  const data = raw.data ?? {};
  if (!Array.isArray(data.templates) || !Array.isArray(data.sessions)) {
    throw new Error('Backup is missing templates or sessions.');
  }
  // v1 → current: nothing to migrate yet.
  return raw;
}

async function handleImportFile(file, rerender) {
  let snapshot;
  try {
    snapshot = migrateSnapshot(JSON.parse(await file.text()));
  } catch (err) {
    toast(`Import failed: ${err.message}`, { kind: 'danger', duration: 4200 });
    return;
  }
  const n = snapshot.data.sessions.length;
  const ok = await confirmDialog(
    `This will replace ALL current data with the backup (${n} workout${n === 1 ? '' : 's'}, ` +
    `${snapshot.data.templates.length} templates). This cannot be undone.`,
    { title: 'Import backup?', okLabel: 'Replace data', danger: true },
  );
  if (!ok) return;
  await importSnapshot(snapshot);
  toast('Backup imported', { kind: 'good' });
  rerender();
}

/* ---------------- Settings view ---------------- */

export function renderSettings(container) {
  const s = getSettings();
  container.innerHTML = `
    <div class="page-head"><div><h1>Settings</h1>
      <div class="sub">Storage backend: ${esc(storage.backendName)} · ${getSessions().length} workouts saved</div>
    </div></div>

    <div class="card">
      <h2>Preferences</h2>
      <label class="field-label" for="set-units">Weight units (label only)</label>
      <select id="set-units">
        <option value="lbs" ${s.units === 'lbs' ? 'selected' : ''}>lbs</option>
        <option value="kg" ${s.units === 'kg' ? 'selected' : ''}>kg</option>
      </select>
      <label class="field-label" for="set-rest">Rest timer (seconds)</label>
      <input id="set-rest" type="number" inputmode="numeric" min="10" max="900" step="5" value="${s.restSeconds}">
    </div>

    <div class="card">
      <h2>Backup</h2>
      <p class="text-2 small">All data lives in this browser. Export regularly — clearing site data deletes your history.</p>
      <div class="btn-row">
        <button class="btn btn-primary" id="btn-export">⬇ Export JSON</button>
        <button class="btn" id="btn-import">⬆ Import JSON</button>
        <input type="file" id="import-file" accept="application/json,.json" class="hidden">
      </div>
    </div>

    <div class="card">
      <h2>Keyboard shortcuts</h2>
      <p class="small text-2">
        <span class="kbd">Ctrl</span>+<span class="kbd">S</span> — save the open workout &nbsp;·&nbsp;
        <span class="kbd">Enter</span> — jump to next field while logging &nbsp;·&nbsp;
        <span class="kbd">T</span> — start rest timer &nbsp;·&nbsp;
        <span class="kbd">Esc</span> — close dialog
      </p>
    </div>

    <div class="card">
      <h2 style="color:var(--danger)">Danger zone</h2>
      <p class="text-2 small">Deletes every workout, template and setting, then restores the default program.</p>
      <button class="btn btn-danger" id="btn-reset">Delete all data</button>
    </div>
  `;

  container.querySelector('#set-units').onchange = e => updateSettings({ units: e.target.value });
  container.querySelector('#set-rest').onchange = e => {
    const v = Math.max(10, Math.min(900, Number(e.target.value) || 120));
    e.target.value = v;
    updateSettings({ restSeconds: v });
  };

  container.querySelector('#btn-export').onclick = () => { downloadBackup(); toast('Backup exported'); };

  const fileInput = container.querySelector('#import-file');
  container.querySelector('#btn-import').onclick = () => fileInput.click();
  fileInput.onchange = () => {
    if (fileInput.files?.[0]) handleImportFile(fileInput.files[0], () => renderSettings(container));
    fileInput.value = '';
  };

  container.querySelector('#btn-reset').onclick = async () => {
    const ok = await confirmDialog(
      'Every workout, template and setting will be permanently deleted from this browser.',
      { title: 'Delete ALL data?', okLabel: 'Delete everything', danger: true },
    );
    if (!ok) return;
    await resetAllData();
    toast('All data deleted — defaults restored', { kind: 'danger' });
    location.hash = '#/';
  };
}
