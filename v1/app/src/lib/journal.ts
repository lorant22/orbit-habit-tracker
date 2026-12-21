// Journal (milestone 11): a private entry per day, with optional sections. Written offline, saved while
// typing, synced to the "Journal" tab of Orbit DB (backend 3 or newer).

import { useLiveQuery } from 'dexie-react-hooks'
import { db, stamp } from './db'
import { addDays } from './dates'
import { uid } from './ids'
import { toast } from './toast'
import type { JournalEntry } from './types'

export type JournalSection = 'thoughts' | 'feelings' | 'plans'

export const JOURNAL_SECTIONS: { key: JournalSection; label: string; hint: string }[] = [
  { key: 'thoughts', label: 'Thoughts', hint: 'What is on your mind?' },
  { key: 'feelings', label: 'Feelings', hint: 'How did you feel today, and why?' },
  { key: 'plans', label: 'Plans', hint: 'What do you want to do next?' },
]

const FIELDS = ['text', 'thoughts', 'feelings', 'plans'] as const

/**
 * Characters an entry may hold in all. The backend refuses records over 40 000 characters of JSON
 * (a Sheets cell holds 50 000); this leaves room for line breaks and quotes, which JSON writes as two.
 */
export const MAX_JOURNAL_CHARS = 30000
/**
 * The stored size of the text fields. Line breaks, quotes and backslashes take two characters in JSON, so
 * a text made mostly of them could pass the backend's 40 000 even under MAX_JOURNAL_CHARS; the backend
 * would then drop the record without a word. The rest of the record (id, date, times) is under 200.
 */
export const MAX_JOURNAL_JSON = 39000

export function journalJson(e: Pick<JournalEntry, (typeof FIELDS)[number]>): number {
  return JSON.stringify(FIELDS.map((f) => e[f] ?? '')).length
}

export function journalChars(e: Pick<JournalEntry, (typeof FIELDS)[number]>): number {
  return FIELDS.reduce((n, f) => n + (e[f]?.length ?? 0), 0)
}

export function hasContent(e: JournalEntry): boolean {
  return !e.deleted && FIELDS.some((f) => !!e[f]?.trim())
}

export function wordCount(e: JournalEntry): number {
  return FIELDS.reduce((n, f) => n + (e[f]?.split(/\s+/).filter(Boolean).length ?? 0), 0)
}

/** The first words of an entry, for lists and the Today row. */
export function preview(e: JournalEntry, chars = 160): string {
  const all = FIELDS.map((f) => e[f]?.trim()).filter(Boolean).join(' · ').replace(/\s+/g, ' ')
  return all.length > chars ? all.slice(0, chars).replace(/\s+\S*$/, '') + '…' : all
}

/** Entries with something written, newest day first. */
export function useJournal(): JournalEntry[] | undefined {
  return useLiveQuery(async () => (await db.journal.toArray()).filter(hasContent).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.createdAt - b.createdAt)), [])
}

/** All entries of one day, empty ones included (the editor needs them), oldest first. */
export function useJournalDay(date: string): JournalEntry[] | undefined {
  return useLiveQuery(async () => (await db.journal.where('date').equals(date).toArray()).filter((e) => !e.deleted).sort((a, b) => a.createdAt - b.createdAt), [date])
}

export function newJournal(date: string): JournalEntry {
  const now = Date.now()
  return { id: uid('j'), date, text: '', createdAt: now, updatedAt: now, deleted: 0, dirty: 1 }
}

/** Saves quietly (called while typing). */
export async function saveJournal(e: JournalEntry) {
  await db.journal.put(stamp(e))
}

export async function deleteJournal(e: JournalEntry) {
  await db.journal.put(stamp({ ...e, deleted: 1 as const }))
  toast('Journal entry deleted', { undo: () => db.journal.put(stamp({ ...e, deleted: 0 as const })).then(() => undefined) })
}

/** Days in a row with an entry, up to today (or up to yesterday while today is still unwritten). */
export function writingStreak(days: Set<string>, t0: string): number {
  let d = days.has(t0) ? t0 : addDays(t0, -1)
  let n = 0
  while (days.has(d)) {
    n++
    d = addDays(d, -1)
  }
  return n
}

/** lower case without accents, so "kave" finds "kávé" */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Where the query appears in the entry: a short piece of text around the first hit, or null. */
export function findIn(e: JournalEntry, q: string): { before: string; hit: string; after: string } | null {
  const needle = fold(q.trim())
  if (!needle) return null
  for (const f of FIELDS) {
    const text = e[f]
    if (!text) continue
    // folding keeps the length for Latin letters with accents, so the index fits the original text
    const i = fold(text).indexOf(needle)
    if (i < 0) continue
    const from = Math.max(0, i - 60)
    const to = Math.min(text.length, i + needle.length + 100)
    return {
      before: (from > 0 ? '…' : '') + text.slice(from, i).replace(/\s+/g, ' ').replace(/^\S*\s/, from > 0 ? '' : '$&'),
      hit: text.slice(i, i + needle.length),
      after: text.slice(i + needle.length, to).replace(/\s+/g, ' ') + (to < text.length ? '…' : ''),
    }
  }
  return null
}
