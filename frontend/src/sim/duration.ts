/** "1 minute", "2 minutes" or "45 seconds": a length of time for players. No imports, so the intro pulls nothing else into entry.js (#413). */
export function duration(seconds: number): string {
  if (seconds % 60 !== 0) {
    return `${String(seconds)} seconds`;
  }
  const minutes = seconds / 60;

  return minutes === 1 ? '1 minute' : `${String(minutes)} minutes`;
}
