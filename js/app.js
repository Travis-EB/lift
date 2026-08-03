/**
 * app.js — application shell: bootstrapping, hash router, navigation,
 * global keyboard shortcuts. Views own their DOM; this file only decides
 * which view renders and provides app-wide chrome.
 */

import { initState } from './workout.js';
import { initChartDefaults, destroyCharts } from './charts.js';
import { closeModal, toast } from './ui.js';
import { startTimer } from './timer.js';

import { renderDashboard } from './views/dashboard.js';
import { renderLogPicker, renderLog, saveActiveWorkout, clearActiveWorkout } from './views/log.js';
import { renderProgram, renderProgramDay } from './views/templates.js';
import { renderProgress } from './views/progress.js';
import { renderExercise } from './views/exercise.js';
import { renderHistory, focusHistorySearch } from './views/history.js';
import { renderCalendar } from './views/calendar.js';
import { renderSettings } from './settings.js';

/* ---------------- Navigation ---------------- */

const NAV_ITEMS = [
  { hash: '#/', icon: '🏠', label: 'Home' },
  { hash: '#/log', icon: '💪', label: 'Log' },
  { hash: '#/progress', icon: '📈', label: 'Progress' },
  { hash: '#/history', icon: '🗒️', label: 'History' },
  { hash: '#/calendar', icon: '📅', label: 'Calendar' },
  { hash: '#/settings', icon: '⚙️', label: 'Settings' },
];

function renderNav() {
  document.getElementById('main-nav').innerHTML =
    NAV_ITEMS.map(n => `<a href="${n.hash}" data-nav="${n.hash}">${n.label}</a>`).join('');
  document.getElementById('tab-bar').innerHTML =
    NAV_ITEMS.map(n => `<a href="${n.hash}" data-nav="${n.hash}"><span class="tab-icon">${n.icon}</span>${n.label}</a>`).join('');
}

function setActiveNav(hash) {
  // Section = first path segment; sub-routes highlight their section tab.
  const section = '#/' + (hash.split('/')[1] ?? '');
  const alias = { '#/session': '#/history', '#/exercise': '#/progress', '#/program': '#/log' };
  const active = alias[section] ?? section;
  document.querySelectorAll('[data-nav]').forEach(a => {
    a.classList.toggle('active', a.dataset.nav === (active === '#/' ? '#/' : active));
  });
}

/* ---------------- Router ---------------- */

/**
 * Route table. Keys are the first path segment; each handler receives
 * (container, param) where param is the (decoded) second segment.
 */
const routes = {
  '': c => renderDashboard(c),
  'log': (c, param) => (param ? renderLog(c, { templateId: param }) : renderLogPicker(c)),
  'session': (c, param) => renderLog(c, { sessionId: param }),
  'program': (c, param) => (param ? renderProgramDay(c, { templateId: param }) : renderProgram(c)),
  'progress': c => renderProgress(c),
  'exercise': (c, param) => renderExercise(c, { name: param }),
  'history': c => renderHistory(c),
  'calendar': c => renderCalendar(c),
  'settings': c => renderSettings(c),
};

function route() {
  const hash = location.hash || '#/';
  const [, segment = '', rawParam = ''] = hash.replace(/^#\//, '').match(/^([^/]*)\/?(.*)$/) ?? [];
  const container = document.getElementById('view');

  destroyCharts();      // free Chart.js instances from the previous view
  closeModal();
  clearActiveWorkout(); // Ctrl+S only works while a log view is open

  const handler = routes[segment] ?? routes[''];
  try {
    handler(container, rawParam ? decodeURIComponent(rawParam) : '');
  } catch (err) {
    console.error('[router]', err);
    container.innerHTML = `<div class="empty-state"><div class="big">⚠️</div>
      <p>Something went wrong rendering this page.</p>
      <a class="btn" href="#/">Back to dashboard</a></div>`;
  }
  setActiveNav(hash);
  container.scrollTop = 0;
  window.scrollTo({ top: 0 });
}

/* ---------------- Keyboard shortcuts ---------------- */

function isTyping(e) {
  return e.target.matches?.('input, textarea, select, [contenteditable]');
}

function wireShortcuts() {
  document.addEventListener('keydown', e => {
    // Ctrl/Cmd+S — save the open workout (works even while typing).
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (!saveActiveWorkout()) toast('Nothing to save — open a workout first');
      return;
    }
    if (e.key === 'Escape') { closeModal(); return; }
    if (isTyping(e)) return;
    if (e.key.toLowerCase() === 't') { startTimer(); toast('Rest timer started'); }
    if (e.key === '/' && location.hash.startsWith('#/history')) { e.preventDefault(); focusHistorySearch(); }
  });
}

/* ---------------- Boot ---------------- */

async function main() {
  renderNav();
  wireShortcuts();
  try {
    await initState();
  } catch (err) {
    console.error('[boot]', err);
    document.getElementById('view').innerHTML =
      `<div class="empty-state"><div class="big">⚠️</div><p>Could not open local storage: ${err?.message ?? err}</p></div>`;
    return;
  }
  initChartDefaults();
  window.addEventListener('hashchange', route);
  route();
  registerServiceWorker();
}

/** Offline support (PWA). Service workers need https or localhost. */
function registerServiceWorker() {
  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if ('serviceWorker' in navigator && secure) {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('[sw] registration failed:', err));
  }
}

main();
