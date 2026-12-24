// Core data model. Every synced record carries updatedAt (ms) + deleted flag (soft delete)
// + dirty flag (1 = changed locally, not yet pushed to the Drive database).

export type SyncFields = {
  updatedAt: number
  deleted: 0 | 1
  dirty: 0 | 1
}

/**
 * Named colour slots. Each theme defines the actual colour for every slot (a light-mode and a
 * dark-mode step). The ORDER below is the validated categorical order (colour-blind safe for
 * neighbours in stacked charts) – charts stack series in this order. 'slate' is the neutral "other".
 */
export type ColorName = 'blue' | 'coral' | 'teal' | 'amber' | 'pink' | 'green' | 'violet' | 'red' | 'slate'

export const COLOR_NAMES: ColorName[] = ['blue', 'coral', 'teal', 'amber', 'pink', 'green', 'violet', 'red', 'slate']

export function colorRank(c: ColorName | undefined): number {
  const i = COLOR_NAMES.indexOf(c ?? 'slate')
  return i < 0 ? COLOR_NAMES.length : i
}

export interface Area extends SyncFields {
  id: string
  name: string
  color: ColorName
  icon: string
  order: number
}

/**
 * check    – done / not done
 * duration – minutes (has a live timer)
 * count    – amount, summed per day (reps, pages, drinks…)
 * scale    – 1..N rating (mood, energy…), one value per day
 * metric   – a "current state" measurement (max pull-ups, 5 km time, weight). Lives on the Records tab.
 */
export type TrackerKind = 'check' | 'duration' | 'count' | 'scale' | 'metric'

export interface Goal {
  per: 'day' | 'week' | 'month'
  /** days = number of days the habit is done; total = summed amount (minutes / count) */
  measure: 'days' | 'total'
  /** days, or the amount (minutes for duration trackers) */
  target: number
  /** duration totals: how the editor shows the target (the value is always minutes) */
  unit?: 'h' | 'min'
}

/** How often a chore comes back (Tasks tab), counted from the last time it was done. */
export interface Every {
  n: number
  unit: 'day' | 'week' | 'month'
}

/**
 * A day counter (Records → Days, milestone 13/C).
 * since   – counts up from `date`; each entry of the tracker is one restart
 * until   – counts down to `date`, once or every month / year (the first date keeps its year: a birthday)
 * between – a period from `date` to `end`
 */
export interface Counter {
  kind: 'since' | 'until' | 'between'
  /** calendar day (YYYY-MM-DD) */
  date: string
  end?: string
  repeat?: 'month' | 'year'
}

export interface Tracker extends SyncFields {
  id: string
  name: string
  areaId: string
  kind: TrackerKind
  icon: string
  /** overrides the area colour */
  color?: ColorName
  unit?: string
  /** extra words the quick-log bar understands ("pullups", "pu") */
  aliases?: string[]
  /** quick-add buttons (minutes for duration, amount for count) */
  quick?: number[]
  /** count / duration: one tap on Today logs this amount (a long press opens the details) */
  defaultValue?: number
  /** duration: starting the timer opens the full-screen focus view (default on) */
  focusScreen?: boolean
  /**
   * check (good habits): from this logical day on, a day counts as done unless it is marked as skipped
   * (an entry with value 0). Days before it keep their own logs.
   */
  defaultDoneFrom?: string
  goal?: Goal
  /** bad habits: doing them breaks the streak, not doing them builds it */
  polarity: 'good' | 'bad'
  scaleMax?: number
  /** metric only */
  better?: 'higher' | 'lower' | 'none'
  /** metric only: how to show the value. 'seconds' → m:ss */
  format?: 'number' | 'seconds'
  /** check-in trackers are shown as the compact rating strip on Today */
  checkin?: boolean
  /**
   * Upkeep (milestone 10): a recurring chore on the Tasks tab instead of a habit. Always kind 'check' with
   * showOnToday false; each entry (value 1) is one time it was done. Left out of Today, Stats and goals.
   */
  every?: Every
  /**
   * A day counter instead of a habit. Like upkeep: kind 'check', showOnToday false, left out of Today's tiles,
   * Stats and goals.
   */
  counter?: Counter
  /** the hidden tracker that holds the days off (lib/dayoff.ts); its entries are the days, their note the reason */
  dayOff?: boolean
  /** bad habits: the last time it happened before it was tracked here; clean days count from the next day */
  lastSlip?: string
  /** bad habits: what a week of it used to cost, in any unit (money, hours) */
  saves?: { perWeek: number; unit: string }
  /** upkeep and counters: a short note (where, who to call…) */
  note?: string
  showOnToday: boolean
  archived: boolean
  order: number
  createdAt: number
}

export interface Entry extends SyncFields {
  id: string
  trackerId: string
  /** logical day (YYYY-MM-DD), respects the "day starts at" setting */
  date: string
  /** value 0: this habit is let off on this day, so its streak and goals wait (never set on a real log) */
  excused?: boolean
  /** check: 1 (0 = skipped a "done by default" habit), duration: minutes, count: amount, scale: rating, metric: measured value */
  value: number
  /** timed sessions: epoch ms. start without end = timer still running */
  start?: number
  end?: number
  /** timer breaks (epoch ms); an open one (no `to`) means the timer is paused. The logged minutes leave them out. */
  pauses?: Pause[]
  /** a session run on the full-screen focus view */
  focus?: FocusInfo
  note?: string
  source: 'app' | 'timer' | 'quick' | 'shortcut' | 'import' | 'demo'
  createdAt: number
}

export interface Pause {
  from: number
  to?: number
  /** started because the app was left while "Leaving Orbit: Pause" was on */
  auto?: boolean
}

/** What happens when the app is left during a focus session (only on the device that runs it). */
export type FocusGuard = 'off' | 'count' | 'pause'

export interface FocusInfo {
  /** session length in minutes; none = open-ended */
  target?: number
  guard: FocusGuard
  /** the device that watches the session (random id, per device) */
  device: string
  /** times the app was left for 5 s or more */
  interruptions?: number
}

/** One row per wake-up date. Filled from the Google Health API (or demo data). */
export interface HealthDay extends SyncFields {
  date: string
  sleepMin?: number
  deepMin?: number
  remMin?: number
  lightMin?: number
  awakeMin?: number
  /** epoch ms */
  sleepStart?: number
  sleepEnd?: number
  efficiency?: number
  restingHr?: number
  hrv?: number
  steps?: number
  spo2?: number
  weightKg?: number
  /** minutes asleep in naps that day (outside the main sleep) */
  napMin?: number
  /** breaths per minute during sleep */
  breathRate?: number
  /** nightly skin temperature minus the personal baseline, °C */
  skinTempDelta?: number
  source: 'google-health' | 'apple-health' | 'manual' | 'demo'
}

/**
 * Big goals on the Records tab (milestone 9).
 * value     – reach a value on a record (10 s front lever, 5 km under 22:00)
 * amount    – add up a habit's total from a start day (100 hours of Italian)
 * milestone – tick off steps (Italian C1 exam)
 */
export type BigGoalKind = 'value' | 'amount' | 'milestone'

export interface GoalStep {
  id: string
  title: string
  /** logical day it was ticked off */
  doneAt?: string
}

export interface BigGoal extends SyncFields {
  id: string
  title: string
  kind: BigGoalKind
  /** value: the record (metric tracker); amount: the habit whose total counts */
  trackerId?: string
  /** value: the value to reach (seconds for m:ss records); amount: minutes for time habits, days for check habits */
  target?: number
  /** value: the record's value when the goal was set; the planned pace starts from it */
  startValue?: number
  /** logical day the goal starts: amount goals count from here, the planned pace starts here */
  startDate: string
  /** milestone goals */
  steps?: GoalStep[]
  /** habits that feed the goal (their weekly rhythm shows on the goal page) */
  linked: string[]
  /** optional logical day */
  deadline?: string
  /** colour for goals without a tracker (milestones) */
  areaId?: string
  icon?: string
  note?: string
  /** logical day the goal was reached: it moves to Past goals */
  doneAt?: string
  /** logical day it was archived without being reached */
  archivedAt?: string
  /** false after "Reopen": the app no longer marks it done by itself */
  autoDone?: boolean
  order: number
  createdAt: number
}

/** Device-local key/value store (never synced). */
export interface KV {
  key: string
  value: unknown
}

/** Synced settings, one record per item (a saved design variant, the 'prefs' record, or the areas and projects of the to-dos). */
export interface Setting extends SyncFields {
  id: string
  type: 'variant' | 'prefs' | 'todo-lists'
  value: unknown
}

/**
 * iPhone screen time of one calendar day (milestone 12), sent by the shortcut on the phone. The app only
 * reads these rows.
 */
export interface ScreenDay extends SyncFields {
  date: string
  /** all apps together; websites are not added, their time already counts for the browser */
  totalMin: number
  /** minutes on websites, as one sum (their names are never stored) */
  webMin?: number
  /** longest first; apps under a minute only count in the total */
  apps: { name: string; min: number }[]
  source: 'iphone' | 'demo'
}

/**
 * Journal (milestone 11): what you wrote about a day. Normally one per day; if two devices start the same
 * day offline, both entries are kept and shown together (a shared id would let one overwrite the other).
 * The optional sections (Thoughts, Feelings, Plans) can be switched on in the journal settings.
 */
export interface JournalEntry extends SyncFields {
  id: string
  /** logical day (YYYY-MM-DD) */
  date: string
  text: string
  thoughts?: string
  feelings?: string
  plans?: string
  createdAt: number
}

/** roughly how long a to-do takes, in minutes (5 min, 30 min, 1–2 h, half a day) */
export type Effort = 5 | 30 | 90 | 240
/** who a to-do is with; 'review': Claude prepared it, you check it */
export type TodoWho = 'me' | 'claude' | 'review' | 'waiting'
/** fields that change together; each group keeps the time of its last edit */
export type TodoGroup = 'title' | 'done' | 'when' | 'area' | 'effort' | 'who' | 'project' | 'parent' | 'deleted'

/** A one-off thing to do (milestone 14), shared with the Notion task list when that is set up. */
export interface Todo extends SyncFields {
  id: string
  title: string
  done: boolean
  /** the day it was ticked off */
  doneAt?: string
  due?: string
  /** HH:mm, only together with `due` */
  time?: string
  /** name of the area, as in Notion */
  area?: string
  effort?: Effort
  who?: TodoWho
  /** Notion id of the project */
  projectId?: string
  /** the to-do this one is a step of */
  parentId?: string
  /** last edit of each field group (ms), for merging (lib/todomerge.ts) */
  at: Partial<Record<TodoGroup, number>>
  createdAt: number
  // written by the Orbit Notion script only
  notionId?: string
  url?: string
  /** Claude's note on the task */
  note?: string
  /** the values both sides had when they were last the same */
  base?: Record<string, unknown>
  syncedAt?: number
}

/** Areas and projects a to-do can have (settings record 'todo-lists', written by the Orbit Notion script). */
export interface TodoLists {
  areas: { name: string; color: string }[]
  projects: { id: string; name: string; active: boolean }[]
  /** they come from Notion */
  notion: boolean
}
