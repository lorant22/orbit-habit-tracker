import type { Area, ColorName, Goal, Tracker, TrackerKind } from './types'

// Starter set. Everything here can be edited, archived or deleted in the app (More → Trackers).

const base = { updatedAt: 0, deleted: 0 as const, dirty: 1 as const }

function area(id: string, name: string, color: ColorName, icon: string, order: number): Area {
  return { ...base, id, name, color, icon, order }
}

export const STARTER_AREAS: Area[] = [
  area('a-workout', 'Workout', 'coral', 'dumbbell', 0),
  area('a-study', 'Study', 'blue', 'graduation-cap', 1),
  area('a-work', 'Work', 'violet', 'briefcase', 2),
  area('a-hobby', 'Hobby', 'amber', 'guitar', 3),
  area('a-health', 'Health', 'teal', 'heart-pulse', 4),
  area('a-mind', 'Mind', 'pink', 'brain', 5),
]

type TOpts = Partial<Omit<Tracker, 'id' | 'name' | 'areaId' | 'kind' | 'icon'>>

let order = 0
function tracker(id: string, name: string, areaId: string, kind: TrackerKind, icon: string, o: TOpts = {}): Tracker {
  return {
    ...base,
    id,
    name,
    areaId,
    kind,
    icon,
    polarity: 'good',
    showOnToday: kind !== 'metric',
    archived: false,
    order: order++,
    createdAt: 0,
    ...o,
  }
}

const wk = (target: number, measure: Goal['measure'] = 'days'): Goal => ({ per: 'week', measure, target })

export const STARTER_TRACKERS: Tracker[] = [
  // Workout
  tracker('t-gym', 'Gym', 'a-workout', 'duration', 'dumbbell', { quick: [45, 60, 90], goal: wk(3), aliases: ['lift', 'weights', 'strength'] }),
  tracker('t-run', 'Run', 'a-workout', 'duration', 'person-running', { quick: [20, 30, 45], goal: wk(2), aliases: ['running', 'jog'] }),
  tracker('t-mobility', 'Mobility', 'a-workout', 'check', 'person-arms-spread', { goal: wk(5), aliases: ['stretch', 'stretching', 'yoga'] }),
  // Study
  tracker('t-study', 'Study', 'a-study', 'duration', 'book-open', { quick: [25, 50, 90], goal: wk(600, 'total'), aliases: ['learn', 'learning', 'uni'] }),
  tracker('t-reading', 'Reading', 'a-study', 'duration', 'library', { quick: [15, 30, 60], aliases: ['read', 'book'] }),
  // Work
  tracker('t-deep', 'Deep work', 'a-work', 'duration', 'brain-circuit', { quick: [30, 60, 120], goal: wk(1200, 'total'), aliases: ['work', 'focus'] }),
  tracker('t-admin', 'Admin / email', 'a-work', 'duration', 'laptop', { quick: [15, 30, 60], aliases: ['email', 'admin', 'meetings'] }),
  // Hobby
  tracker('t-side', 'Side project', 'a-hobby', 'duration', 'code', { quick: [30, 60, 120], aliases: ['coding', 'project', 'app'] }),
  tracker('t-music', 'Music', 'a-hobby', 'duration', 'eighth-notes', { quick: [15, 30, 45], aliases: ['guitar', 'piano', 'practice'] }),
  // Health habits (inputs for the sleep analysis)
  tracker('t-meditate', 'Meditation', 'a-health', 'duration', 'flower', { quick: [5, 10, 20], aliases: ['meditate', 'breathe'] }),
  tracker('t-noscreens', 'No screens after 22:00', 'a-health', 'check', 'monitor-off', { aliases: ['noscreens', 'screens', 'screen'] }),
  tracker('t-water', 'Water', 'a-health', 'count', 'glass-water', { unit: 'glasses', quick: [1], goal: { per: 'day', measure: 'total', target: 8 }, aliases: ['drink', 'glass'] }),
  tracker('t-caffeine', 'Caffeine after 14:00', 'a-health', 'check', 'coffee', { polarity: 'bad', aliases: ['coffee', 'caffeine'] }),
  tracker('t-alcohol', 'Alcohol', 'a-health', 'count', 'wine', { polarity: 'bad', unit: 'drinks', quick: [1], aliases: ['beer', 'wine', 'drinks'] }),
  // Daily check-in (compact rating strip on Today)
  tracker('t-mood', 'Mood', 'a-mind', 'scale', 'face-slightly-smiling', { scaleMax: 5, checkin: true }),
  tracker('t-energy', 'Energy', 'a-mind', 'scale', 'zap', { scaleMax: 5, checkin: true }),
  tracker('t-stress', 'Stress', 'a-mind', 'scale', 'gauge', { scaleMax: 5, checkin: true }),
  tracker('t-focus', 'Focus', 'a-mind', 'scale', 'target', { scaleMax: 5, checkin: true }),
  // Records (current state)
  tracker('m-pullups', 'Max pull-ups', 'a-workout', 'metric', 'trophy', { unit: 'reps', better: 'higher', aliases: ['pullups', 'pull ups', 'pullup'] }),
  tracker('m-pushups', 'Max push-ups', 'a-workout', 'metric', 'medal', { unit: 'reps', better: 'higher', aliases: ['pushups', 'push ups'] }),
  tracker('m-plank', 'Plank hold', 'a-workout', 'metric', 'timer', { format: 'seconds', better: 'higher', aliases: ['plank'] }),
  tracker('m-hang', 'Dead hang', 'a-workout', 'metric', 'hand', { format: 'seconds', better: 'higher', aliases: ['hang', 'deadhang'] }),
  tracker('m-5k', '5 km run', 'a-workout', 'metric', 'person-running', { format: 'seconds', better: 'lower', aliases: ['5k'] }),
  tracker('m-weight', 'Body weight', 'a-health', 'metric', 'weight', { unit: 'kg', better: 'none', aliases: ['weight', 'kg'] }),
]

/**
 * Starter rows carry this tiny timestamp instead of "now": every device creates the same starter set
 * (fixed ids), and with last-write-wins sync a fresh device must never overwrite edits made elsewhere.
 */
export const STARTER_STAMP = 1

export function starterData(createdAt = Date.now()) {
  return {
    areas: STARTER_AREAS.map((a) => ({ ...a, updatedAt: STARTER_STAMP })),
    trackers: STARTER_TRACKERS.map((t) => ({ ...t, createdAt, updatedAt: STARTER_STAMP })),
  }
}

const IGNORE = new Set(['createdAt', 'updatedAt', 'dirty', 'deleted'])

/** True when a stored area/tracker is still exactly the starter definition (never edited). */
export function isUntouchedStarter(row: Area | Tracker): boolean {
  const def: Area | Tracker | undefined = STARTER_AREAS.find((a) => a.id === row.id) ?? STARTER_TRACKERS.find((t) => t.id === row.id)
  if (!def || row.deleted) return false
  const a = def as unknown as Record<string, unknown>
  const b = row as unknown as Record<string, unknown>
  const keys = new Set([...Object.keys(a), ...Object.keys(b)].filter((k) => !IGNORE.has(k)))
  return [...keys].every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]))
}
