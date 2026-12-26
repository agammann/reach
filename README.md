# Reach

Reach records whether a browser game progresses through menu, play, pause, recovery and finish with keyboard or discrete single-action controls. It includes a sample game, a Playwright adapter, per-step screenshots and a local viewer for the outcomes and human observations. Its reports are functional test evidence. Accessibility evaluation also requires intended players, appropriate assistive hardware and usability research.

**[Try the four-key accessibility check](https://project-demos.alx21.chatgpt.site/reach/)** · [Demo source](https://github.com/agammann/reach/blob/main/docs/try-it.html)

Four separate presses of **Space** take the player to `finish` in the [working browser example](test/browser.e2e.ts#L13-L25). With the simulated `held-only` fault the player reaches `recover` and **cannot finish**.

In the online demo, choose **Pause control fails**, focus the gold button and press **Space** twice. The player stays at `play`. Only `pause` is blocked. The test stops before trying `recover` or `finish`. Choose **Reset** for a clean run.

## Try the example without a browser

From the project root, run the synthetic example and core tests with **Node.js 24**. Neither needs npm dependencies or a browser.

```sh
node examples/demo.ts
node --test test/*.test.ts
```

Open `example-report.json` and `example-guide.md` in the project root. Running the example again overwrites both files.

**Expected outcomes**

- `menu`, `play`, `pause` and `recover` each show `reached`.
- `finish` shows `blocked` because the `held-only` fault prevents the single-action profile from leaving `recover`. The example does not measure how long a key is held.

## Try the browser sample

Browser tests and screenshots require npm, Playwright and Chromium. Run these commands from the project root to install the locked dependencies and test the sample.

```sh
npm ci
npx playwright install chromium
node --test test/browser.e2e.ts
```

Alternatively, if Chrome or Edge is already installed, set `REACH_BROWSER_CHANNEL` to `chrome` or `msedge` before running the browser commands. The default uses Playwright-managed Chromium.

Run either sample from the same directory. Look for `completed` and an evidence path in the terminal (exit 0). Open the report there to check all five steps in order.

```sh
# Enter, Escape, R, Enter
# keyboard normal: completed — menu → play → pause → recover → finish
node examples/browser-run.ts keyboard

# Four separate Space presses
# single-action normal: completed — menu → play → pause → recover → finish
node examples/browser-run.ts single-action
```

Each journey that returns a report creates a new directory under `evidence/` and prints its path. Open `index.html` in a browser to inspect the outcomes, notes and screenshots. The directory also contains the JSON report and Markdown guide. Earlier runs are preserved. Set `REACH_EVIDENCE_ROOT` to choose another directory. Files stay local and can contain sensitive content. Inspect them before sharing. Git ignores the default evidence directory.

Read the terminal result and the last step’s `outcome` in `report.json` together.

- **Completed (exit 0)** — every checkpoint was reached.
- **Blocked (exit 1)** — the check ran and the game did not reach the expected state. Inspect the last screenshot and input.
- **Test execution error (exit 2)** — the adapter could not deliver input or check the state. Read the error in the report and fix the test before drawing conclusions about the game. Invalid arguments, observations and setup failures also exit 2 and can occur before a report exists.

Screenshot failures appear separately as `captureError` and leave the checkpoint result unchanged.

Use `keyboard` or `single-action`. Omitting the profile selects `keyboard`.

To see a blocked report, try a simulated fault. Each command intentionally exits 1 and stops at the first failed checkpoint. The last screenshot shows the state where the game got stuck.

```sh
node examples/browser-run.ts keyboard trap           # blocked at play (still in menu)
node examples/browser-run.ts keyboard unpausable     # blocked at pause (still in play)
node examples/browser-run.ts single-action held-only # blocked at finish (still in recover)
```

Repeat without the fault argument to see the corrected journey in a new directory.

For observations, put a JSON array like `[{"step":1,"note":"Focus was difficult to find"}]` in a local file and set `REACH_OBSERVATIONS` to its path. The `step` field is a **zero-based index**. The guide and HTML viewer number steps from 1 and show the matching index beside each observation. The example above annotates **2. play**.

| Displayed step | JSON `step` | Screenshot |
| --- | --- | --- |
| 1. menu | 0 | `step-0.png` |
| 2. play | 1 | `step-1.png` |
| 3. pause | 2 | `step-2.png` |
| 4. recover | 3 | `step-3.png` |
| 5. finish | 4 | `step-4.png` |

Notes do not override outcomes. The runner stops at the first blocked checkpoint. Seed 42 selects the sample's visual variant. The elapsed time covers input and checkpoint observation, not screenshot capture.

## Integrating a game

The browser adapter in `src/playwright-adapter.ts` demonstrates Playwright input and screenshots for the sample game's `data-checkpoint` attribute. Implement `Adapter` in `src/reach.ts` for another game: reset with a seed, deliver actions, observe the named checkpoints and capture evidence. The game must expose trustworthy semantic checkpoints and the adapter must supply deterministic setup, appropriate timeouts and input mappings. The bundled adapter is specific to the sample, has immediate checks and is not a general game recorder. Screenshots are optional in the core contract; capture failures are recorded separately and do not change a checkpoint outcome.

If you reuse a `BrowserAdapter`, each run closes the previous browser and opens a fresh one. Call `await adapter.close()` in a `finally` block after the last run, as in the [browser example](examples/browser-run.ts). Use a new evidence directory for each journey to preserve earlier screenshots.

The browser suite exercises both profiles and three intentionally blocked sample journeys. Other games need their own adapter and verification, including any asynchronous transitions and evaluation with intended players.

## Context

[Ubisoft Chroma](https://github.com/ubisoft/Chroma) focuses on color-vision simulation. [GameDriver](https://www2.gamedriver.io/en-us/pricing) offers broader commercial game/XR automation. Reach explores a narrower checkpoint and human-observation contract for browser-game input journeys; this comparison does not establish novelty or exhaust the field.

Original code is MIT licensed. Playwright is a separate Apache-2.0 dependency; see its notices in its installed package.
