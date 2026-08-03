/**
 * timer.js — floating rest timer.
 * A single global timer that survives view changes. Beeps (WebAudio) and
 * vibrates (where supported) when time is up.
 */

import { getSettings } from './workout.js';

let remaining = 0;
let intervalId = null;
let root = null;

function ensureRoot() {
  root = document.getElementById('rest-timer-root');
}

function render() {
  if (!root) return;
  if (intervalId === null && remaining <= 0) {
    root.innerHTML = '';
    return;
  }
  const mm = String(Math.floor(Math.max(0, remaining) / 60));
  const ss = String(Math.max(0, remaining) % 60).padStart(2, '0');
  const done = remaining <= 0;
  root.innerHTML = `
    <div class="rest-timer ${done ? 'done' : ''}" role="timer" aria-label="Rest timer">
      <span class="time">${done ? 'GO!' : `${mm}:${ss}`}</span>
      <button class="icon-btn" data-act="plus" title="+30 seconds">+30</button>
      <button class="icon-btn danger" data-act="stop" title="Stop timer">✕</button>
    </div>`;
  root.querySelector('[data-act="stop"]').onclick = () => stopTimer();
  root.querySelector('[data-act="plus"]').onclick = () => { remaining += 30; if (intervalId === null) tickStart(); render(); };
}

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;
    [0, 0.25, 0.5].forEach(offset => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.2, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
      osc.start(now + offset); osc.stop(now + offset + 0.2);
    });
  } catch { /* audio blocked — vibration/visual still fire */ }
  navigator.vibrate?.([200, 100, 200]);
}

function tickStart() {
  clearInterval(intervalId);
  intervalId = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      clearInterval(intervalId);
      intervalId = null;
      remaining = 0;
      beep();
      render();
      // Auto-dismiss the "GO!" pill after a few seconds.
      setTimeout(() => { if (intervalId === null && remaining === 0) { root.innerHTML = ''; } }, 5000);
      return;
    }
    render();
  }, 1000);
}

/** Start (or restart) the rest timer. Defaults to the configured duration. */
export function startTimer(seconds = null) {
  ensureRoot();
  remaining = seconds ?? getSettings().restSeconds ?? 120;
  tickStart();
  render();
}

export function stopTimer() {
  clearInterval(intervalId);
  intervalId = null;
  remaining = 0;
  render();
}

export function timerRunning() {
  return intervalId !== null;
}
