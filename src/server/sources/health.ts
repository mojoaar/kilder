/** A source is stale when it has had no successful run for three scrape intervals. */
export function isSourceStale(
  source: { lastOkAt: Date | null; createdAt: Date },
  intervalMinutes: number,
  now: Date = new Date(),
): boolean {
  const windowMs = intervalMinutes * 3 * 60_000;
  const since = source.lastOkAt ?? source.createdAt;
  return now.getTime() - since.getTime() > windowMs;
}
