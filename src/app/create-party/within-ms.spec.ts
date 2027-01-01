import { withinMs } from './within-ms';

describe('withinMs: a follow-up step never holds party creation', () => {
  it('resolves when the step succeeds, fails, or takes too long', async () => {
    await withinMs(Promise.resolve(1), 50);
    await withinMs(Promise.reject(new Error('x')), 50);
    const t = Date.now();
    await withinMs(new Promise(() => {}), 30);
    expect(Date.now() - t).toBeLessThan(1000);
  });
});
