/**
 * seed.js — default program data and app constants.
 * Everything here is only a starting point: templates are fully editable
 * and nothing below is referenced after first-run seeding.
 */

export const BODY_PARTS = [
  'Chest', 'Back', 'Shoulders', 'Triceps', 'Biceps',
  'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs', 'Other',
];

export const DEFAULT_SETTINGS = {
  key: 'app',
  schemaVersion: 1,
  units: 'lbs',        // display label only — no conversion is applied
  restSeconds: 120,    // default rest timer duration
};

/** [name, bodyPart, workingSets] */
const DAYS = [
  ['Chest, Shoulders, Triceps', [
    ['Bench Press', 'Chest', 3],
    ['Incline Dumbbell Press', 'Chest', 3],
    ['Cable Fly', 'Chest', 3],
    ['Seated Dumbbell Shoulder Press', 'Shoulders', 3],
    ['Lateral Raise', 'Shoulders', 3],
    ['Triceps Pushdown', 'Triceps', 3],
    ['Overhead Triceps Extension', 'Triceps', 3],
  ]],
  ['Back, Biceps', [
    ['Lat Pulldown', 'Back', 3],
    ['Barbell Row', 'Back', 3],
    ['Seated Cable Row', 'Back', 3],
    ['Rear Delt Fly', 'Shoulders', 3],
    ['Barbell Curl', 'Biceps', 3],
    ['Hammer Curl', 'Biceps', 3],
  ]],
  ['Legs (Hamstring Dominant)', [
    ['Romanian Deadlift', 'Hamstrings', 3],
    ['Lying Leg Curl', 'Hamstrings', 3],
    ['Hip Thrust', 'Glutes', 3],
    ['Back Extension', 'Glutes', 3],
    ['Standing Calf Raise', 'Calves', 3],
  ]],
  ['Shoulders, Arms', [
    ['Overhead Press', 'Shoulders', 3],
    ['Lateral Raise', 'Shoulders', 3],
    ['Rear Delt Fly', 'Shoulders', 3],
    ['EZ Bar Curl', 'Biceps', 3],
    ['Incline Dumbbell Curl', 'Biceps', 3],
    ['Skull Crusher', 'Triceps', 3],
    ['Cable Kickback', 'Triceps', 3],
  ]],
  ['Chest, Back', [
    ['Incline Barbell Press', 'Chest', 3],
    ['Weighted Dip', 'Chest', 3],
    ['Cable Fly', 'Chest', 3],
    ['Pull-Up', 'Back', 3],
    ['Chest-Supported Row', 'Back', 3],
    ['Straight-Arm Pulldown', 'Back', 3],
  ]],
  ['Legs (Quad Dominant)', [
    ['Squat', 'Quads', 3],
    ['Leg Press', 'Quads', 3],
    ['Leg Extension', 'Quads', 3],
    ['Walking Lunge', 'Quads', 3],
    ['Seated Calf Raise', 'Calves', 3],
  ]],
];

/**
 * Build the default templates with fresh ids.
 * @param {() => string} uid id generator
 */
export function buildDefaultTemplates(uid) {
  return DAYS.map(([name, exercises], i) => ({
    id: uid(),
    name,
    order: i,
    notes: '',
    exercises: exercises.map(([exName, bodyPart, sets]) => ({
      id: uid(),
      name: exName,
      bodyPart,
      sets,
      notes: '',
    })),
  }));
}
