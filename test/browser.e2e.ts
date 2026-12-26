import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {run} from '../src/reach.ts';
import {BrowserAdapter} from '../src/playwright-adapter.ts';
const source = process.env.REACH_PLAYWRIGHT ? pathToFileURL(resolve(process.env.REACH_PLAYWRIGHT)).href : 'playwright';
const {chromium} = await import(source);
for (const [profile, fault, expected] of [['keyboard',undefined,'finish'],['single-action',undefined,'finish'],['keyboard','trap','play'],['keyboard','unpausable','pause'],['single-action','held-only','finish']] as const) {
  test(`${profile} ${fault || 'normal'} browser journey`, async () => {
    const directory = await mkdtemp(join(tmpdir(),'reach-e2e-'));
    const adapter = new BrowserAdapter({chromium,gamePath:'examples/game.html',evidenceDir:directory,profile,fault});
    try {
      const report = await run(adapter,profile,42,[{step:0,note:'human observation'}]);
      assert.equal(report.steps.at(-1)?.checkpoint,expected);
      assert.equal(report.steps.at(-1)?.passed,!fault);
      assert.equal(report.steps[0].observation,'human observation');
      for (const step of report.steps) {
        assert.ok(step.screenshot);
        const png = await readFile(join(directory,step.screenshot!));
        assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
      }
    } finally { await adapter.close(); await rm(directory,{recursive:true,force:true}); }
  });
}

test('holding Enter on the focused Start button stops at play', async () => {
  const browser = await chromium.launch({headless:true, ...(process.env.REACH_BROWSER_CHANNEL ? {channel:process.env.REACH_BROWSER_CHANNEL} : {})});
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(resolve('examples/game.html')).href + '?profile=keyboard');
    const checkpoint = () => page.locator('body').getAttribute('data-checkpoint');
    await page.getByRole('button', {name:'Start'}).focus();
    assert.equal(await checkpoint(), 'menu');
    await page.keyboard.down('Enter');
    assert.equal(await checkpoint(), 'play');
    for (let repeat = 0; repeat < 3; repeat++) {
      await page.keyboard.down('Enter');
      assert.equal(await checkpoint(), 'play');
    }
    await page.keyboard.up('Enter');
    assert.equal(await checkpoint(), 'play');
    await page.keyboard.press('Escape');
    assert.equal(await checkpoint(), 'pause');
    await page.keyboard.press('r');
    assert.equal(await checkpoint(), 'recover');
    await page.keyboard.press('Enter');
    assert.equal(await checkpoint(), 'finish');
  } finally {
    await browser.close();
  }
});

test('the demo marks only the failed checkpoint and leaves later steps untested', async () => {
  const browser = await chromium.launch({headless:true, ...(process.env.REACH_BROWSER_CHANNEL ? {channel:process.env.REACH_BROWSER_CHANNEL} : {})});
  try {
    const page = await browser.newPage({viewport: {width: 360, height: 800}});
    await page.goto(pathToFileURL(resolve('docs/try-it.html')).href);
    await page.getByLabel('Additional simulated fault').selectOption('pause');
    const key = page.locator('#key');
    await key.press('Space');
    await key.press('Space');
    await key.press('Space');
    assert.equal(await page.locator('tbody tr').count(), 3);
    assert.equal(await page.locator('.meter li.blocked').count(), 1);
    assert.equal(await page.locator('.meter li.blocked').getAttribute('aria-label'), 'pause, blocked');
    assert.equal(await page.locator('.meter li[aria-label$="not tested"]').count(), 2);
    await page.getByRole('button', {name:'Reset'}).click();
    for (let step = 0; step < 4; step++) await key.press('Space');
    assert.equal(await page.locator('.meter li.reached').count(), 5);
    assert.equal(await page.locator('.meter li.blocked').count(), 0);
  } finally {
    await browser.close();
  }
});

test('resetting a browser adapter releases its previous browser', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'reach-reset-'));
  const adapter = new BrowserAdapter({chromium, gamePath: 'examples/game.html', evidenceDir: directory, profile: 'keyboard'});
  try {
    await adapter.reset(1);
    const first = adapter.browser;
    try {
      await adapter.reset(2);
      assert.equal(first.isConnected(), false);
      assert.equal(await adapter.at('menu'), true);
    } finally {
      await first.close();
    }
  } finally {
    await adapter.close();
    await rm(directory, {recursive: true, force: true});
  }
});

test('a blocked CLI journey preserves evidence and returns exit 1', async () => {
  const root = await mkdtemp(join(tmpdir(), 'reach-blocked-'));
  const exec = promisify(execFile);
  try {
    await assert.rejects(exec(process.execPath, ['examples/browser-run.ts', 'keyboard', 'trap'], {
      env: {...process.env, REACH_EVIDENCE_ROOT: root},
    }), {code: 1});
    const entries = await readdir(root);
    assert.equal(entries.length, 1);
    const directory = join(root, entries[0]);
    const report = JSON.parse(await readFile(join(directory, 'report.json'), 'utf8'));
    assert.deepEqual(report.steps.map(step => [step.checkpoint, step.passed]), [['menu', true], ['play', false]]);
    assert.ok((await readdir(directory)).includes('step-1.png'));
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

test('repeated browser runs preserve all previous evidence', async () => {
  const root = await mkdtemp(join(tmpdir(),'reach-repeat-'));
  const exec = promisify(execFile);
  const options = {env:{...process.env, REACH_EVIDENCE_ROOT:root}};
  await exec(process.execPath, ['examples/browser-run.ts','keyboard'], options);
  const [first] = await readdir(root);
  assert.ok(first);
  const names = await readdir(join(root,first));
  assert.ok(names.includes('report.json') && names.includes('step-0.png') && names.includes('index.html'));
  const original = await Promise.all(names.map(name => readFile(join(root,first,name))));
  await exec(process.execPath, ['examples/browser-run.ts','keyboard'], options);
  const directories = await readdir(root);
  assert.equal(directories.length,2);
  assert.ok(directories.includes(first));
  const currentNames = await readdir(join(root,first));
  assert.deepEqual(currentNames,names);
  for (const [i,name] of names.entries()) assert.deepEqual(await readFile(join(root,first,name)), original[i]);
});
