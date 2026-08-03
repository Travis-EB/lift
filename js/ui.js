/**
 * ui.js — small presentation helpers shared by every view:
 * HTML escaping, formatting, toasts, modals, confirm dialogs, debounce.
 * No business logic lives here.
 */

/* ---------------- Escaping & formatting ---------------- */

/** Escape a string for safe interpolation into innerHTML templates. */
export function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** 12345.6 → "12,346"; keeps one decimal for small numbers. */
export function fmtNum(n) {
  if (n == null || Number.isNaN(n)) return '—';
  const abs = Math.abs(n);
  const opts = abs >= 100 ? { maximumFractionDigits: 0 } : { maximumFractionDigits: 1 };
  return Number(n).toLocaleString(undefined, opts);
}

/** Compact volume label: 12,400 → "12.4k". */
export function fmtCompact(n) {
  if (n == null || Number.isNaN(n)) return '—';
  if (Math.abs(n) >= 1000) return (n / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 }) + 'k';
  return fmtNum(n);
}

/** Signed percentage: 0.12 → "+12%". */
export function fmtPct(fraction) {
  if (fraction == null || !Number.isFinite(fraction)) return '—';
  const pct = fraction * 100;
  return (pct >= 0 ? '+' : '') + pct.toFixed(Math.abs(pct) < 10 ? 1 : 0) + '%';
}

/** Local date → 'YYYY-MM-DD'. */
export function toISODate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 'YYYY-MM-DD' → local Date (avoids UTC shift of new Date('YYYY-MM-DD')). */
export function parseISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** 'YYYY-MM-DD' → "Mon, Jul 28". Adds year when not the current year. */
export function fmtDate(iso, { weekday = true } = {}) {
  if (!iso) return '—';
  const d = parseISODate(iso);
  const opts = { month: 'short', day: 'numeric' };
  if (weekday) opts.weekday = 'short';
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(undefined, opts);
}

/** Relative label: "Today", "Yesterday", "5 days ago", else fmtDate. */
export function fmtRelative(iso) {
  if (!iso) return '—';
  const days = Math.round((parseISODate(toISODate()) - parseISODate(iso)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return fmtDate(iso);
}

/* ---------------- Toasts ---------------- */

export function toast(message, { kind = '', duration = 2600 } = {}) {
  const root = document.getElementById('toast-root');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity 0.3s ease';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 320);
  }, duration);
}

/* ---------------- Modals ---------------- */

let activeModal = null;

/**
 * Open a modal. `contentHTML` is trusted markup built by the caller
 * (caller is responsible for esc()-ing user data inside it).
 * Returns { el, close } — `el` is the .modal element for wiring events.
 */
export function openModal(contentHTML, { onClose } = {}) {
  closeModal();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${contentHTML}</div>`;
  backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
  document.getElementById('modal-root').appendChild(backdrop);

  function close() {
    backdrop.remove();
    activeModal = null;
    onClose?.();
  }
  activeModal = { close };
  return { el: backdrop.querySelector('.modal'), close };
}

export function closeModal() {
  activeModal?.close();
}

/** Promise-based confirm dialog. Resolves true/false. */
export function confirmDialog(message, { title = 'Are you sure?', okLabel = 'Confirm', danger = false } = {}) {
  return new Promise(resolve => {
    const { el, close } = openModal(`
      <h2>${esc(title)}</h2>
      <p class="text-2">${esc(message)}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-act="cancel">Cancel</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok">${esc(okLabel)}</button>
      </div>
    `, { onClose: () => resolve(false) });
    el.querySelector('[data-act="cancel"]').onclick = () => close();
    el.querySelector('[data-act="ok"]').onclick = () => {
      // Resolve before close() so the onClose(false) above doesn't win.
      resolve(true);
      el.closest('.modal-backdrop').remove();
    };
  });
}

/* ---------------- Utilities ---------------- */

export function debounce(fn, ms = 400) {
  let t;
  const wrapped = (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
  wrapped.flush = (...args) => { clearTimeout(t); fn(...args); };
  wrapped.cancel = () => clearTimeout(t);
  return wrapped;
}

/** Deep clone plain data. */
export function clone(obj) {
  return typeof structuredClone === 'function'
    ? structuredClone(obj)
    : JSON.parse(JSON.stringify(obj));
}
