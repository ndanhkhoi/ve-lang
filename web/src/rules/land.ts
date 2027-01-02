/** Which plots there are, which lie in one row, and what it takes to work those that are not open from the start. */

/** Six plots a row on three beds of two rows; only the first two beds are open at the beginning. */
const COLUMNS = 6;
const HOME_ROWS = 6;
const HOME = COLUMNS * HOME_ROWS;
/** The third bed lies wild until somebody pays for clearing it. */
export const WILD_FROM = 24;
export const CLEARING = 150;
/** At the east end of every bed two more plots can be won from poor ground, bed by bed. */
export const WIDENING = [90, 140, 200] as const;
/** Bà Bảy's field across the lane, let by the week. */
export const LEASE = { days: 7, rent: 80, friendly: 60, from: HOME + HOME_ROWS, rows: 2 } as const;
export const PLOT_COUNT = LEASE.from + LEASE.rows * COLUMNS;

/** The plots of each row from west to east. */
const ROWS: number[][] = [
  ...Array.from({ length: HOME_ROWS }, (_, row) => [...Array.from({ length: COLUMNS }, (_, i) => row * COLUMNS + i), HOME + row]),
  ...Array.from({ length: LEASE.rows }, (_, row) => Array.from({ length: COLUMNS }, (_, i) => LEASE.from + row * COLUMNS + i)),
];
/** The plots to the left and right of one. */
export function beside(index: number): number[] {
  const row = ROWS.find((some) => some.includes(index))!;
  const at = row.indexOf(index);
  return [row[at - 1], row[at + 1]].filter((i) => i !== undefined);
}

/** Why a plot can't be worked yet: a wild bed, poor ground at the end of bed `bed`, or somebody else's field. */
export type Shut = { kind: 'wild' } | { kind: 'poor'; bed: number } | { kind: 'lease' };
export type Holding = { cleared: boolean; widened: boolean[]; leasedUntil: number; day: number };
export function shutBy(index: number, { cleared, widened, leasedUntil, day }: Holding): Shut | null {
  if (index >= LEASE.from) return day <= leasedUntil ? null : { kind: 'lease' };
  const bed = index < HOME ? Math.floor(index / (COLUMNS * 2)) : Math.floor((index - HOME) / 2);
  if (bed === 2 && !cleared) return { kind: 'wild' };
  return index < HOME || widened[bed] ? null : { kind: 'poor', bed };
}
