/**
 * Weekend helpers for the master prep board.
 *
 * A "weekend" defaults to the upcoming Friday–Sunday in local time. Passing
 * a date returns the Fri/Sat/Sun range that contains (or follows) it.
 */

export interface WeekendRange {
  /** ISO date string YYYY-MM-DD — Friday */
  friday: string;
  /** ISO date string YYYY-MM-DD — Sunday */
  sunday: string;
  /** Friday as a Date at local midnight */
  fridayDate: Date;
  /** Sunday as a Date at local 23:59:59.999 */
  sundayDate: Date;
  /** e.g. "Mar 7 – 9, 2026" */
  label: string;
}

function atMidnight(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function atEndOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(23, 59, 59, 999);
  return copy;
}

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns the Fri–Sun range containing `anchor` (or the upcoming weekend).
 *
 * Rules:
 *  - Sun–Thu: returns the NEXT Fri–Sun
 *  - Fri: returns Fri (today) – Sun
 *  - Sat: returns Fri (yesterday) – Sun
 *  - Sun: returns Fri – Sun (today)
 */
export function getWeekendRange(anchor: Date = new Date()): WeekendRange {
  const d = atMidnight(anchor);
  const day = d.getDay(); // 0 = Sun, 5 = Fri, 6 = Sat

  let friday: Date;
  if (day === 5) {
    friday = new Date(d);
  } else if (day === 6) {
    friday = new Date(d);
    friday.setDate(d.getDate() - 1);
  } else if (day === 0) {
    friday = new Date(d);
    friday.setDate(d.getDate() - 2);
  } else {
    // Sun (0) handled above. Mon–Thu → next Fri.
    const daysUntilFri = (5 - day + 7) % 7;
    friday = new Date(d);
    friday.setDate(d.getDate() + daysUntilFri);
  }

  const sunday = new Date(friday);
  sunday.setDate(friday.getDate() + 2);

  return {
    friday: isoDate(friday),
    sunday: isoDate(sunday),
    fridayDate: atMidnight(friday),
    sundayDate: atEndOfDay(sunday),
    label: formatWeekendLabel(friday, sunday),
  };
}

/** Shift the weekend by N weeks (positive = forward, negative = back). */
export function shiftWeekend(range: WeekendRange, weeks: number): WeekendRange {
  const newAnchor = new Date(range.fridayDate);
  newAnchor.setDate(newAnchor.getDate() + weeks * 7);
  return getWeekendRange(newAnchor);
}

function formatWeekendLabel(fri: Date, sun: Date): string {
  const monthFri = fri.toLocaleDateString('en-US', { month: 'short' });
  const monthSun = sun.toLocaleDateString('en-US', { month: 'short' });
  const year = sun.getFullYear();
  if (monthFri === monthSun) {
    return `${monthFri} ${fri.getDate()} – ${sun.getDate()}, ${year}`;
  }
  return `${monthFri} ${fri.getDate()} – ${monthSun} ${sun.getDate()}, ${year}`;
}

/**
 * Does the event overlap the weekend? Uses event_start_date and event_end_date.
 * Also includes events whose load_by_date falls within or before the range
 * (so the prep board sees events that need to be prepped THIS weekend for
 * a show early next week).
 */
export function eventOverlapsWeekend(
  event: { event_start_date?: string; event_end_date?: string; load_by_date?: string },
  range: WeekendRange,
): boolean {
  const friISO = range.friday;
  const sunISO = range.sunday;

  // Show events that happen during the weekend
  if (event.event_start_date && event.event_end_date) {
    if (event.event_end_date >= friISO && event.event_start_date <= sunISO) return true;
  }
  // Also show events that need to load this weekend (load_by within range)
  if (event.load_by_date && event.load_by_date >= friISO && event.load_by_date <= sunISO) {
    return true;
  }
  return false;
}
