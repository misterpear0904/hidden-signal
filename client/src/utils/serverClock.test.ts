import { describe, it, expect } from 'vitest';
import { createServerClock } from './serverClock';

describe('server clock', () => {
  function fixture() {
    const time = { mono: 100, wall: 8_000_000 };
    return { time, clock: createServerClock(() => time.mono, () => time.wall) };
  }

  it('bootstraps from snapshots despite large positive or negative device skew', () => {
    for (const skew of [-3_600_000, 3_600_000]) {
      const { time, clock } = fixture();
      time.wall = 1_000_000 + skew;
      clock.observe(1_000_000);
      time.mono += 300;
      time.wall -= 100_000;
      expect(clock.now()).toBe(1_000_300);
    }
  });

  it('compensates half a heartbeat round trip and ignores later device clock changes', () => {
    const { time, clock } = fixture();
    const sent = time.mono;
    time.mono += 80;
    clock.sync(1_000_000, sent);
    expect(clock.now()).toBe(1_000_040);
    time.mono += 300;
    time.wall += 10_000_000;
    expect(clock.now()).toBe(1_000_340);
    clock.observe(5);
    expect(clock.now()).toBe(1_000_340, 'one-way packets cannot override heartbeat sync');
  });

  it('prefers the least delayed sample, then ages it out', () => {
    const { time, clock } = fixture();
    clock.sync(1000, 80, 100); // offset 910; RTT 20
    time.mono = 200;
    clock.sync(1000, 100, 200); // RTT 100; ignore this more delayed sample
    expect(clock.now()).toBe(1110);
    for (let i = 0; i < 8; i++) clock.sync(2000, 100, 200);
    expect(clock.now()).toBe(2050, 'old best estimate expires after eight new samples');
  });

  it('rejects invalid probes and resets when reconnecting to another server', () => {
    const { clock } = fixture();
    clock.observe(1000);
    clock.sync(NaN, 10);
    clock.sync(2000, 101);
    clock.sync(2000, -10_000);
    expect(clock.now()).toBe(1000);
    clock.reset();
    clock.observe(3000);
    expect(clock.now()).toBe(3000);
  });
});
