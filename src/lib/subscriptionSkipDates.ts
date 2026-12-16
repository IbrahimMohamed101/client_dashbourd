/** Consecutive YYYY-MM-DD dates starting at startDate; empty when the input is invalid. */
export function buildSkipDates(startDate: string, days: number): string[] {
  const start = new Date(`${startDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || !Number.isInteger(days) || days < 1) return [];
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    return date.toISOString().split("T")[0];
  });
}
