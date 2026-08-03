/**
 * workout.js — domain state and business logic.
 *
 * All data is held in an in-memory state object for synchronous reads;
 * every mutation writes through to the storage layer. Views never touch
 * storage.js directly.
 *
 * Exercise identity: history, analytics and autofill are keyed by
 * *normalized exercise name* (exerciseKey), not by template row id.
 * That way "Cable Fly" logged on two different days shares one history,
 * and renaming an exercise in the program can optionally carry its
 * history along (see renameExerciseInHistory).
 */

import { storage } from './storage.js';
import { buildDefaultTemplates, DEFAULT_SETTINGS } from './seed.js';
import { clone, toISODate } from './ui.js';

const state = {
  templates: [],   // [{id, name, order, notes, exercises:[{id,name,bodyPart,sets,notes}]}]
  sessions: [],    // [{id, templateId, templateName, date, startedAt, finishedAt, notes, entries:[...]}]
  settings: { ...DEFAULT_SETTINGS },
  drafts: {},      // key -> {key, session, updatedAt}
};

/** Generate a unique id. */
export function uid() {
  return (crypto.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
}

/** Normalized identity key for an exercise name. */
export function exerciseKey(name) {
  return String(name ?? '').trim().toLowerCase();
}

/* ================= Init & seeding ================= */

export async function initState() {
  await storage.init();
  const [templates, sessions, settingsRows, drafts] = await Promise.all([
    storage.getAll('templates'),
    storage.getAll('sessions'),
    storage.getAll('settings'),
    storage.getAll('drafts'),
  ]);

  state.templates = templates;
  state.sessions = sessions;
  state.settings = settingsRows.find(s => s.key === 'app') ?? { ...DEFAULT_SETTINGS };
  state.drafts = Object.fromEntries(drafts.map(d => [d.key, d]));

  // First run: seed the six default workout days.
  if (state.templates.length === 0 && state.sessions.length === 0) {
    state.templates = buildDefaultTemplates(uid);
    await storage.bulkPut('templates', state.templates);
    await storage.put('settings', state.settings);
  }
  sortSessions();
}

function sortSessions() {
  // Newest first; ties broken by finish timestamp.
  state.sessions.sort((a, b) =>
    b.date.localeCompare(a.date) || String(b.finishedAt ?? '').localeCompare(String(a.finishedAt ?? '')));
}

/* ================= Settings ================= */

export function getSettings() { return state.settings; }

export async function updateSettings(patch) {
  Object.assign(state.settings, patch);
  await storage.put('settings', state.settings);
}

/* ================= Templates (workout days) ================= */

export function getTemplates() {
  return [...state.templates].sort((a, b) => a.order - b.order);
}

export function getTemplate(id) {
  return state.templates.find(t => t.id === id) ?? null;
}

export async function saveTemplate(template) {
  const i = state.templates.findIndex(t => t.id === template.id);
  if (i >= 0) state.templates[i] = template; else state.templates.push(template);
  await storage.put('templates', template);
}

export async function createTemplate(name = 'New Workout') {
  const t = {
    id: uid(),
    name,
    order: Math.max(-1, ...state.templates.map(x => x.order)) + 1,
    notes: '',
    exercises: [],
  };
  await saveTemplate(t);
  return t;
}

export async function duplicateTemplate(id) {
  const src = getTemplate(id);
  if (!src) return null;
  const copy = clone(src);
  copy.id = uid();
  copy.name = `${src.name} (copy)`;
  copy.order = Math.max(-1, ...state.templates.map(x => x.order)) + 1;
  copy.exercises.forEach(ex => { ex.id = uid(); });
  await saveTemplate(copy);
  return copy;
}

export async function deleteTemplate(id) {
  state.templates = state.templates.filter(t => t.id !== id);
  await storage.remove('templates', id);
  await clearDraft(id);
  // Re-pack order values so rotation stays contiguous.
  const ordered = getTemplates();
  ordered.forEach((t, i) => { t.order = i; });
  await storage.bulkPut('templates', ordered);
}

/** Move a workout day up/down in the rotation. dir = -1 | +1 */
export async function moveTemplate(id, dir) {
  const ordered = getTemplates();
  const i = ordered.findIndex(t => t.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ordered.length) return;
  [ordered[i].order, ordered[j].order] = [ordered[j].order, ordered[i].order];
  await storage.bulkPut('templates', [ordered[i], ordered[j]]);
}

/** Reorder exercises inside a template (drag & drop). */
export async function reorderExercises(templateId, fromIndex, toIndex) {
  const t = getTemplate(templateId);
  if (!t) return;
  const [moved] = t.exercises.splice(fromIndex, 1);
  t.exercises.splice(toIndex, 0, moved);
  await saveTemplate(t);
}

/**
 * Rename an exercise inside all past sessions (history follows the rename).
 * Returns the number of sessions touched.
 */
export async function renameExerciseInHistory(oldName, newName) {
  const oldKey = exerciseKey(oldName);
  const touched = [];
  for (const s of state.sessions) {
    let hit = false;
    for (const e of s.entries) {
      if (exerciseKey(e.name) === oldKey) { e.name = newName; hit = true; }
    }
    if (hit) touched.push(s);
  }
  if (touched.length) await storage.bulkPut('sessions', touched);
  return touched.length;
}

/* ================= Sessions (logged workouts) ================= */

export function getSessions() { return state.sessions; }

export function getSession(id) {
  return state.sessions.find(s => s.id === id) ?? null;
}

export async function saveSession(session) {
  const i = state.sessions.findIndex(s => s.id === session.id);
  if (i >= 0) state.sessions[i] = session; else state.sessions.push(session);
  sortSessions();
  await storage.put('sessions', session);
}

export async function deleteSession(id) {
  state.sessions = state.sessions.filter(s => s.id !== id);
  await storage.remove('sessions', id);
}

/** A set counts as "logged" when it has a weight and at least one rep. */
export function isLoggedSet(set) {
  return set && set.weight != null && set.reps != null && set.reps > 0;
}

/** Logged sets of a session entry. */
export function loggedSets(entry) {
  return entry.sets.filter(isLoggedSet);
}

/** True if the session contains at least one logged set. */
export function sessionHasData(session) {
  return session.entries.some(e => loggedSets(e).length > 0);
}

/** Most recent session for a given template, optionally before a date/id. */
export function lastSessionForTemplate(templateId, { excludeSessionId } = {}) {
  return state.sessions.find(s => s.templateId === templateId && s.id !== excludeSessionId) ?? null;
}

/**
 * Most recent logged entry for an exercise name, across every workout day.
 * Used for autofilling weights/reps from the previous workout.
 */
export function previousEntryForExercise(name, { excludeSessionId } = {}) {
  const key = exerciseKey(name);
  for (const s of state.sessions) {
    if (s.id === excludeSessionId) continue;
    const entry = s.entries.find(e => exerciseKey(e.name) === key && loggedSets(e).length > 0);
    if (entry) return { session: s, entry };
  }
  return null;
}

/**
 * Next workout in the rotation: the day after the most recently logged
 * template (by rotation order), or the first day if there's no history.
 */
export function nextScheduledTemplate() {
  const ordered = getTemplates();
  if (ordered.length === 0) return null;
  const last = state.sessions[0];
  if (!last) return ordered[0];
  const i = ordered.findIndex(t => t.id === last.templateId);
  if (i < 0) return ordered[0];
  return ordered[(i + 1) % ordered.length];
}

/** Build a fresh (empty) session object for a template. */
export function newSessionFromTemplate(template) {
  return {
    id: uid(),
    templateId: template.id,
    templateName: template.name,
    date: toISODate(),
    startedAt: new Date().toISOString(),
    finishedAt: null,
    notes: '',
    entries: template.exercises.map(ex => ({
      name: ex.name,
      bodyPart: ex.bodyPart,
      notes: '',
      sets: Array.from({ length: ex.sets }, () => ({ weight: null, reps: null })),
    })),
  };
}

/**
 * Directory of every known exercise (from templates and history):
 * key -> { key, name, bodyPart }. Template definitions win on naming.
 */
export function exerciseDirectory() {
  const dir = new Map();
  for (const s of [...state.sessions].reverse()) {
    for (const e of s.entries) {
      dir.set(exerciseKey(e.name), { key: exerciseKey(e.name), name: e.name, bodyPart: e.bodyPart ?? 'Other' });
    }
  }
  for (const t of state.templates) {
    for (const ex of t.exercises) {
      dir.set(exerciseKey(ex.name), { key: exerciseKey(ex.name), name: ex.name, bodyPart: ex.bodyPart ?? 'Other' });
    }
  }
  return dir;
}

/* ================= Drafts (autosave) ================= */

export function getDraft(key) {
  return state.drafts[key]?.session ?? null;
}

export async function saveDraft(key, session) {
  const d = { key, session, updatedAt: new Date().toISOString() };
  state.drafts[key] = d;
  await storage.put('drafts', d);
}

export async function clearDraft(key) {
  if (!(key in state.drafts)) return;
  delete state.drafts[key];
  await storage.remove('drafts', key);
}

/* ================= Backup / restore ================= */

export function exportSnapshot() {
  return {
    app: 'lift-tracker',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    data: {
      templates: state.templates,
      sessions: state.sessions,
      settings: state.settings,
    },
  };
}

/** Replace all data with an imported snapshot (validated by settings.js). */
export async function importSnapshot(snapshot) {
  await storage.clearAll();
  state.templates = snapshot.data.templates ?? [];
  state.sessions = snapshot.data.sessions ?? [];
  state.settings = { ...DEFAULT_SETTINGS, ...(snapshot.data.settings ?? {}) };
  state.drafts = {};
  sortSessions();
  await storage.bulkPut('templates', state.templates);
  await storage.bulkPut('sessions', state.sessions);
  await storage.put('settings', state.settings);
}

/** Danger zone: wipe everything and reseed defaults. */
export async function resetAllData() {
  await storage.clearAll();
  state.sessions = [];
  state.drafts = {};
  state.settings = { ...DEFAULT_SETTINGS };
  state.templates = buildDefaultTemplates(uid);
  await storage.bulkPut('templates', state.templates);
  await storage.put('settings', state.settings);
}
