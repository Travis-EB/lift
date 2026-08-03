/**
 * analytics.js — progressive-overload math. Pure functions over session
 * data: no DOM, no storage. Every consumer passes in the sessions array
 * (already sorted newest-first by workout.js).
 */

import { exerciseKey, loggedSets } from './workout.js';
import { parseISODate, toISODate } from './ui.js';

/* ================= Core formulas ================= */

/** Estimated 1RM — Epley: w × (1 + reps/30). A single rep is just w. */
export function epley(weight, reps) {
  if (!weight || !reps) return 0;
  return reps <= 1 ? weight : weight * (1 + reps / 30);
}

export function setVolume(set) {
  return (set.weight ?? 0) * (set.reps ?? 0);
}

export function entryVolume(entry) {
  return loggedSets(entry).reduce((sum, s) => sum + setVolume(s), 0);
}

export function sessionVolume(session) {
  return session.entries.reduce((sum, e) => sum + entryVolume(e), 0);
}

/** Totals for a whole session: sets, reps, volume. */
export function sessionStats(session) {
  let sets = 0, reps = 0, volume = 0;
  for (const e of session.entries) {
    for (const s of loggedSets(e)) {
      sets += 1;
      reps += s.reps;
      volume += setVolume(s);
    }
  }
  return { sets, reps, volume, exercises: session.entries.filter(e => loggedSets(e).length > 0).length };
}

/* ================= Per-exercise history ================= */

/**
 * Flat history rows for one exercise, oldest first.
 * [{date, sessionId, templateName, setIndex, weight, reps, e1rm, volume}]
 */
export function exerciseRows(sessions, name) {
  const key = exerciseKey(name);
  const rows = [];
  for (const s of sessions) {
    for (const e of s.entries) {
      if (exerciseKey(e.name) !== key) continue;
      e.sets.forEach((set, i) => {
        if (set.weight == null || !set.reps) return;
        rows.push({
          date: s.date,
          sessionId: s.id,
          templateName: s.templateName,
          setIndex: i + 1,
          weight: set.weight,
          reps: set.reps,
          e1rm: epley(set.weight, set.reps),
          volume: setVolume(set),
        });
      });
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.setIndex - b.setIndex);
  return rows;
}

/**
 * Per-session aggregates for one exercise, oldest first:
 * [{date, sessionId, topWeight, bestE1rm, volume, sets, reps}]
 */
export function exerciseSessions(sessions, name) {
  const rows = exerciseRows(sessions, name);
  const byWorkout = new Map(); // sessionId -> aggregate (a date can hold 2 workouts)
  for (const r of rows) {
    let agg = byWorkout.get(r.sessionId);
    if (!agg) {
      agg = { date: r.date, sessionId: r.sessionId, topWeight: 0, bestE1rm: 0, volume: 0, sets: 0, reps: 0 };
      byWorkout.set(r.sessionId, agg);
    }
    agg.topWeight = Math.max(agg.topWeight, r.weight);
    agg.bestE1rm = Math.max(agg.bestE1rm, r.e1rm);
    agg.volume += r.volume;
    agg.sets += 1;
    agg.reps += r.reps;
  }
  return [...byWorkout.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Full summary card data for one exercise. */
export function exerciseSummary(sessions, name) {
  const rows = exerciseRows(sessions, name);
  const perSession = exerciseSessions(sessions, name);
  if (rows.length === 0) return null;

  let maxWeight = { value: 0, date: null, reps: 0 };
  let maxE1rm = { value: 0, date: null, weight: 0, reps: 0 };
  let totalReps = 0, totalVolume = 0, weightSum = 0;

  for (const r of rows) {
    if (r.weight > maxWeight.value) maxWeight = { value: r.weight, date: r.date, reps: r.reps };
    if (r.e1rm > maxE1rm.value) maxE1rm = { value: r.e1rm, date: r.date, weight: r.weight, reps: r.reps };
    totalReps += r.reps;
    totalVolume += r.volume;
    weightSum += r.weight;
  }

  // Trend: best e1RM of the first session vs the latest session.
  const first = perSession[0], last = perSession[perSession.length - 1];
  const improvement = first.bestE1rm > 0 ? (last.bestE1rm - first.bestE1rm) / first.bestE1rm : null;

  return {
    name,
    sessions: perSession,
    rows,
    maxWeight,
    maxE1rm,
    totalSets: rows.length,
    totalReps,
    totalVolume,
    avgReps: totalReps / rows.length,
    avgWeight: weightSum / rows.length,
    improvement,
    firstDate: first.date,
    lastDate: last.date,
  };
}

/* ================= Personal records ================= */

/**
 * Chronological PR events across all exercises.
 * A PR = a session whose top weight or best e1RM beats every prior session
 * for that exercise. Returns oldest-first:
 * [{date, sessionId, name, bodyPart, type:'weight'|'e1rm', value, prev}]
 * The very first session of an exercise is a baseline, not a PR.
 */
export function prEvents(sessions) {
  const chronological = [...sessions].sort((a, b) => a.date.localeCompare(b.date) || String(a.finishedAt ?? '').localeCompare(String(b.finishedAt ?? '')));
  const best = new Map(); // key -> {weight, e1rm, seen}
  const events = [];

  for (const s of chronological) {
    for (const e of s.entries) {
      const sets = loggedSets(e);
      if (sets.length === 0) continue;
      const key = exerciseKey(e.name);
      const topWeight = Math.max(...sets.map(x => x.weight));
      const bestE = Math.max(...sets.map(x => epley(x.weight, x.reps)));
      const b = best.get(key);
      if (!b) {
        best.set(key, { weight: topWeight, e1rm: bestE });
        continue; // baseline session — not a PR
      }
      if (topWeight > b.weight) {
        events.push({ date: s.date, sessionId: s.id, name: e.name, bodyPart: e.bodyPart, type: 'weight', value: topWeight, prev: b.weight });
        b.weight = topWeight;
      }
      if (bestE > b.e1rm + 0.01) {
        events.push({ date: s.date, sessionId: s.id, name: e.name, bodyPart: e.bodyPart, type: 'e1rm', value: bestE, prev: b.e1rm });
        b.e1rm = bestE;
      }
    }
  }
  return events;
}

/** PR events achieved *by* one specific session (used for the finish-workout toast). */
export function prsInSession(sessions, sessionId) {
  return prEvents(sessions).filter(e => e.sessionId === sessionId);
}

/* ================= Time bucketing ================= */

function startOfWeek(d) {
  const x = new Date(d);
  const day = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - day);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** Weekly volume for the last `weeks` weeks (current week last). */
export function weeklyVolume(sessions, weeks = 12) {
  const buckets = [];
  const thisWeek = startOfWeek(new Date());
  for (let i = weeks - 1; i >= 0; i--) {
    const start = new Date(thisWeek);
    start.setDate(start.getDate() - i * 7);
    buckets.push({ key: toISODate(start), label: start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), volume: 0, workouts: 0 });
  }
  const byKey = new Map(buckets.map(b => [b.key, b]));
  for (const s of sessions) {
    const key = toISODate(startOfWeek(parseISODate(s.date)));
    const b = byKey.get(key);
    if (b) { b.volume += sessionVolume(s); b.workouts += 1; }
  }
  return buckets;
}

/** Monthly volume for the last `months` months (current month last). */
export function monthlyVolume(sessions, months = 12) {
  const buckets = [];
  const now = new Date();
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    buckets.push({ key, label: d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }), volume: 0, workouts: 0 });
  }
  const byKey = new Map(buckets.map(b => [b.key, b]));
  for (const s of sessions) {
    const b = byKey.get(s.date.slice(0, 7));
    if (b) { b.volume += sessionVolume(s); b.workouts += 1; }
  }
  return buckets;
}

/* ================= Aggregates ================= */

/** Sum of volume per body part, optionally restricted to the last N days. */
export function volumeByBodyPart(sessions, { sinceDays = null } = {}) {
  const since = sinceDays ? toISODate(new Date(Date.now() - sinceDays * 86400000)) : null;
  const map = new Map();
  for (const s of sessions) {
    if (since && s.date < since) continue;
    for (const e of s.entries) {
      const v = entryVolume(e);
      if (v <= 0) continue;
      const bp = e.bodyPart || 'Other';
      map.set(bp, (map.get(bp) ?? 0) + v);
    }
  }
  return [...map.entries()].map(([bodyPart, volume]) => ({ bodyPart, volume }))
    .sort((a, b) => b.volume - a.volume);
}

/** How many sessions each exercise appears in (with logged sets). */
export function exerciseFrequency(sessions) {
  const map = new Map(); // key -> {name, bodyPart, count, lastDate}
  for (const s of sessions) {
    for (const e of s.entries) {
      if (loggedSets(e).length === 0) continue;
      const key = exerciseKey(e.name);
      const rec = map.get(key) ?? { name: e.name, bodyPart: e.bodyPart, count: 0, lastDate: s.date };
      rec.count += 1;
      if (s.date > rec.lastDate) { rec.lastDate = s.date; rec.name = e.name; }
      map.set(key, rec);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

/**
 * Full per-body-part report for the Progress page.
 * For each body part: workouts, volume, 30-day deltas, strongest and
 * most-improved exercises.
 */
export function bodyPartReport(sessions) {
  const parts = new Map();
  const now = Date.now();
  const d30 = toISODate(new Date(now - 30 * 86400000));
  const d60 = toISODate(new Date(now - 60 * 86400000));

  const get = bp => {
    if (!parts.has(bp)) {
      parts.set(bp, {
        bodyPart: bp, workouts: new Set(), volume: 0,
        volRecent: 0, volPrev: 0, weightRecent: [], weightPrev: [],
        exercises: new Map(), // key -> exercise name
      });
    }
    return parts.get(bp);
  };

  for (const s of sessions) {
    for (const e of s.entries) {
      const sets = loggedSets(e);
      if (sets.length === 0) continue;
      const p = get(e.bodyPart || 'Other');
      const vol = entryVolume(e);
      const top = Math.max(...sets.map(x => x.weight));
      p.workouts.add(s.id);
      p.volume += vol;
      p.exercises.set(exerciseKey(e.name), e.name);
      if (s.date >= d30) { p.volRecent += vol; p.weightRecent.push(top); }
      else if (s.date >= d60) { p.volPrev += vol; p.weightPrev.push(top); }
    }
  }

  const avg = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;

  return [...parts.values()].map(p => {
    // Strongest = highest all-time e1RM; most improved = biggest e1RM % gain.
    const summaries = [...p.exercises.values()]
      .map(name => exerciseSummary(sessions, name))
      .filter(Boolean);
    const strongest = [...summaries].sort((a, b) => b.maxE1rm.value - a.maxE1rm.value).slice(0, 3);
    const improved = summaries.filter(x => x.improvement != null && x.sessions.length >= 2)
      .sort((a, b) => b.improvement - a.improvement).slice(0, 3);
    const wRecent = avg(p.weightRecent), wPrev = avg(p.weightPrev);
    return {
      bodyPart: p.bodyPart,
      workouts: p.workouts.size,
      exerciseCount: p.exercises.size,
      volume: p.volume,
      volumeDelta: p.volPrev > 0 ? (p.volRecent - p.volPrev) / p.volPrev : null,
      weightDelta: wPrev > 0 && wRecent != null ? (wRecent - wPrev) / wPrev : null,
      strongest,
      improved,
    };
  }).sort((a, b) => b.volume - a.volume);
}

/* ================= Streak & totals ================= */

/** Current streak of consecutive calendar weeks with ≥1 workout. */
export function currentStreakWeeks(sessions) {
  if (sessions.length === 0) return 0;
  const weekKeys = new Set(sessions.map(s => toISODate(startOfWeek(parseISODate(s.date)))));
  let streak = 0;
  const cursor = startOfWeek(new Date());
  // The current week counts if it has a workout; otherwise start at last week.
  if (!weekKeys.has(toISODate(cursor))) cursor.setDate(cursor.getDate() - 7);
  while (weekKeys.has(toISODate(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 7);
  }
  return streak;
}

/** Lifetime totals across every session. */
export function lifetimeStats(sessions) {
  let volume = 0, reps = 0, sets = 0;
  for (const s of sessions) {
    const st = sessionStats(s);
    volume += st.volume; reps += st.reps; sets += st.sets;
  }
  return { workouts: sessions.length, volume, reps, sets };
}
