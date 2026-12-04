/**
 * 날짜는 시간대 문제를 피하기 위해 "UTC 기준 일(day) 번호"로 계산한다.
 * 입력/출력은 ISO 날짜 문자열 `YYYY-MM-DD`.
 */
const MS_PER_DAY = 86400000;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function parseIsoDay(iso: string): number {
  const parts = iso.split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!y || !m || !d) {
    throw new Error(`Invalid ISO date: ${iso}`);
  }
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function dayToIso(day: number): string {
  const d = new Date(day * MS_PER_DAY);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** 로컬 달력 기준 Date → ISO 날짜. */
export function dateToIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** ISO 날짜 → 로컬 자정 Date (DatePicker 등 UI 컨트롤용). */
export function isoToDate(iso: string): Date {
  const parts = iso.split('-');
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

export function todayIso(now: Date = new Date()): string {
  return dateToIso(now);
}

/** `2024-07-15` → `2024.07.15` */
export function formatIso(iso: string): string {
  return iso.split('-').join('.');
}

/** `2024-07-15` → `2024.07` */
export function formatYearMonth(iso: string): string {
  const parts = iso.split('-');
  return `${parts[0]}.${parts[1]}`;
}

export function yearOfDay(day: number): number {
  return new Date(day * MS_PER_DAY).getUTCFullYear();
}

/** 일 수를 "1년 3개월", "4개월", "12일" 형태로 표기. */
export function formatDuration(days: number): string {
  if (days < 31) {
    return `${days}일`;
  }
  const months = Math.round(days / 30.4375);
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years === 0) {
    return `${months}개월`;
  }
  return rest === 0 ? `${years}년` : `${years}년 ${rest}개월`;
}
