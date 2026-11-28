// currentX/Y already include travel through snapshotAt. Count only travel
// after that snapshot, and never count time spent waiting for deployment.
export function missileElapsedSeconds(snapshotAt: number, deployAt: number | undefined, now: number): number {
  return Math.max(0, Math.min(12, (now - Math.max(snapshotAt, deployAt ?? snapshotAt)) / 1000));
}
