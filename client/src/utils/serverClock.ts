// Estimate server epoch time using a monotonic local clock. Wall-clock edits
// on the player's device cannot move game deadlines after synchronization.
export function createServerClock(monotonicNow = () => performance.now(), wallNow = () => Date.now()) {
  let anchor: { server: number; local: number } | null = null;
  let samples: Array<{ rtt: number; offset: number }> = [];
  return {
    now: () => anchor ? anchor.server + monotonicNow() - anchor.local : wallNow(),
    reset() { anchor = null; samples = []; },
    // First room/tick timestamps bootstrap timing before the first heartbeat.
    observe(serverTime: number | undefined) {
      if (!Number.isFinite(serverTime) || samples.length) return;
      anchor = { server: serverTime!, local: monotonicNow() };
    },
    sync(serverTime: number | undefined, sent: number, received = monotonicNow()) {
      const rtt = received - sent;
      if (!Number.isFinite(serverTime) || !Number.isFinite(rtt) || rtt < 0 || rtt > 8000) return;
      samples.push({ rtt, offset: serverTime! + rtt / 2 - received });
      samples = samples.slice(-8);
      // Prefer the least queued round trip; the window lets old samples age out.
      const best = samples.reduce((a, b) => b.rtt <= a.rtt ? b : a);
      anchor = { server: received + best.offset, local: received };
    },
  };
}

export const serverClock = createServerClock();
export const serverNow = () => serverClock.now();
