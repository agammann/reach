import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {access, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {run, guide} from '../src/reach.ts';
import {BrowserAdapter} from '../src/playwright-adapter.ts';
import {SyntheticGame} from '../examples/synthetic.ts';
import {viewer} from '../src/viewer.ts';

for (const profile of ['keyboard', 'single-action'] as const) test(`${profile} completes the journey`, async () => {
  const game = new SyntheticGame(); const r = await run(game, profile, 123);
  assert.equal(game.seed, 123); assert.deepEqual(r.steps.map(s => s.checkpoint), ['menu','play','pause','recover','finish']); assert.ok(r.steps.every(s => s.passed));
});
for (const [fault, profile, expected] of [['trap','keyboard','play'], ['unpausable','keyboard','pause'], ['held-only','single-action','finish']] as const) test(`${fault} blocks ${expected}`, async () => {
  const r = await run(new SyntheticGame(fault), profile, 42, [{step:1,note:'observer note'}]);
  assert.equal(r.steps.at(-1)?.checkpoint, expected); assert.equal(r.steps.at(-1)?.passed, false);
});
test('a missing checkpoint differs from a failed check even if capture fails', async () => {
  const game = Object.assign(new SyntheticGame('trap'), {
    async capture() { throw Error('image unavailable'); },
  });
  const blocked = await run(game, 'keyboard', 42);
  assert.equal(blocked.steps[0].outcome, 'reached');
  assert.equal(blocked.steps[1].outcome, 'blocked');
  assert.equal(blocked.steps[1].error, null);
  assert.match(viewer(blocked), /blocked — the check ran/);
  assert.doesNotMatch(guide(blocked), /Execution error/);
  for (const method of ['act', 'at'] as const) {
    const broken = Object.assign(new SyntheticGame(), {async [method]() { throw Error('fixture unavailable'); }});
    const report = await run(broken, 'keyboard', 42);
    const last = report.steps.at(-1)!;
    assert.equal(last.outcome, 'error');
    assert.equal(last.error, 'fixture unavailable');
    for (const text of [guide(report), viewer(report)]) {
      assert.match(text, /test execution error/);
      assert.doesNotMatch(text, /blocked/);
    }
  }
  assert.match(guide(blocked), /Screenshot error: Error: image unavailable/);
});
test('guide retains observations and explicitly marks missing screenshots', async () => {
  const r = await run(new SyntheticGame(), 'keyboard', 1, [{step:1,note:'manual observation'}]);
  assert.match(guide(r), /manual observation/); assert.match(guide(r), /not captured/); assert.match(guide(r), /not accessibility certification/);
});
test('observation indices match the numbered checkpoints in both views', async () => {
  const notes = [{step:0,note:'first'}, {step:1,note:'second'}, {step:4,note:'last'}];
  const report = await run(new SyntheticGame(), 'keyboard', 1, notes);
  assert.deepEqual(report.steps.map(s => s.observation), ['first', 'second', '', '', 'last']);
  for (const text of [guide(report), viewer(report)]) {
    const sections = text.split(/## |<h2>/);
    for (const {step, note} of notes) {
      assert.ok(sections[step + 1].startsWith(`${step + 1}. ${report.steps[step].checkpoint}`));
      assert.ok(sections[step + 1].includes(`Observation (zero-based step ${step}): ${note}`));
    }
  }
  await assert.rejects(run(new SyntheticGame(), 'keyboard', 1, [{step:5,note:'invalid'}]), /zero-based.*0 to 4/);
});
test('rejects invalid inputs', async () => {
  await assert.rejects(run(new SyntheticGame(), 'keyboard', NaN), /seed/);
  await assert.rejects(run(new SyntheticGame(), 'keyboard', 1, [{step:99,note:'x'}]), /observation/);
});
test('failed browser setup releases the browser and preserves the error', async () => {
  const error = new Error('sample page unavailable');
  let closes = 0;
  const chromium = {
    async launch() {
      return {
        async newPage() { return {async goto() { throw error; }}; },
        async close() { closes++; },
      };
    },
  };
  const adapter = new BrowserAdapter({chromium, gamePath: 'examples/game.html', evidenceDir: tmpdir(), profile: 'keyboard'});
  await assert.rejects(adapter.reset(42), error);
  assert.equal(closes, 1);
  await adapter.close();
  assert.equal(closes, 1);
});
test('invalid CLI profiles and observations leave no evidence directory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'reach-invalid-'));
  const evidence = join(root, 'evidence');
  const observations = join(root, 'observations.json');
  try {
    await writeFile(observations, '[null]');
    for (const [profile, expected] of [['keybord', /profile must be/], ['keyboard', /observations must be an array/]] as const) {
      const result = spawnSync(process.execPath, ['examples/browser-run.ts', profile], {
        encoding: 'utf8', env: {...process.env, REACH_OBSERVATIONS: observations, REACH_EVIDENCE_ROOT: evidence},
      });
      assert.ifError(result.error);
      assert.equal(result.status, 2);
      assert.match(result.stderr, expected);
      assert.equal(result.stdout, '');
      await assert.rejects(access(evidence), {code: 'ENOENT'});
    }
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});
test('viewer escapes observations and rejects arbitrary screenshot paths', async () => {
  const report = await run(new SyntheticGame(), 'keyboard', 1, [{step:0,note:'<script>alert(1)</script>'}]);
  report.steps[0].screenshot = '../private.png';
  const html = viewer(report);
  assert.match(html, /&lt;script&gt;/); assert.doesNotMatch(html, /<script>alert/); assert.doesNotMatch(html, /src="\.\.\/private/);
});
