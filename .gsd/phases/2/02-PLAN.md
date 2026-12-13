---
phase: 2
plan: 02
wave: 2
depends_on: ["01"]
files_modified:
  - package.json
  - scripts/dev.mjs
  - server/__tests__/api.test.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "package.json provides working cross-platform dev, dev:server, dev:client, start, and non-hanging test scripts on Windows PowerShell and POSIX"
    - "API integration tests verify /api/health, /api/conditions, /api/samples, and /api/screen across all 7 skin conditions and blurry/dark uncertain flagging"
    - "API integration tests verify both multipart/form-data (PNG & JPEG) and JSON imageBase64 screening requests against ScreeningResultSchema"
    - "API integration tests verify HTTP 400, 413, 415, and 404 error paths and production static asset serving without breaking /api/* routes"
  artifacts:
    - "package.json"
    - "scripts/dev.mjs"
    - "server/__tests__/api.test.ts"
  key_links:
    - "scripts/dev.mjs coordinates dev:server and dev:client child processes with Windows-safe process tree teardown"
    - "server/__tests__/api.test.ts executes live HTTP requests via Node 24 fetch/FormData/Blob against createApp() without mocking screening logic"
---

# Plan 2.2: NPM Runner Scripts & API Integration Test Suite

## Objective
Update `package.json` scripts (`dev`, `dev:server`, `dev:client`, `start`, `test`) with a cross-platform `scripts/dev.mjs` launcher that works cleanly on Windows without shell hacks, and build a comprehensive unmocked HTTP integration test suite (`server/__tests__/api.test.ts`) verifying all Express API endpoints, multipart/JSON screening flows, blurry/dark uncertainty handling, error status codes (400/413/415/404), and production static serving.

Purpose: Empirically verify the entire Phase 2 backend API surface end-to-end and leave clean, reliable single-command dev/start/test scripts for Phase 3 UI development and Phase 4 verification.
Output: Updated `package.json`, `scripts/dev.mjs`, and passing `server/__tests__/api.test.ts`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- package.json
- shared/types.ts
- shared/schemas.ts
- server/fixtures/clinicalSamples.ts
- server/app.ts
- server/index.ts

## Tasks

<task type="auto">
  <name>Update package.json scripts and add cross-platform dev launcher</name>
  <files>
    package.json
    scripts/dev.mjs
  </files>
  <action>
    Update `package.json` scripts so `dev`, `dev:server`, `dev:client`, `start`, and `test` operate reliably on Windows PowerShell/cmd.exe and POSIX without adding external runner dependencies (`concurrently`/`cross-env`).

    Steps:
    1. Create `scripts/dev.mjs` (ESM):
       - Use `spawn` from `'node:child_process'` to start `npm run dev:server` and `npm run dev:client` with `stdio: 'inherit'` and `shell: true` (required on Windows Node 24 for `npm`).
       - Track both child processes and implement coordinated shutdown: on `SIGINT`, `SIGTERM`, or either child exiting unexpectedly, terminate the remaining child cleanly (using `taskkill /pid <pid> /t /f` with `stdio: 'ignore'` on `win32`, falling back to `child.kill('SIGTERM')`, and `child.kill('SIGTERM')` on POSIX) and exit with appropriate code.
    2. Update `package.json` `"scripts"`:
       - `"dev": "node scripts/dev.mjs"`
       - `"dev:client": "vite"`
       - `"dev:server": "tsx watch server/index.ts"`
       - `"start": "tsx server/index.ts --prod"` (avoids `NODE_ENV=production` cmd.exe syntax failure on Windows!)
       - `"build": "vite build"`
       - `"typecheck": "tsc --noEmit"`
       - `"test": "vitest run"` (prevents watch-mode hangs during automated verification)
       - `"test:watch": "vitest"`
       - `"test:run": "vitest run"`

    AVOID: Using POSIX `NODE_ENV=production ...` inside `package.json` scripts (fails in Windows `cmd.exe` which npm uses to execute scripts) or leaving `"test": "vitest"` in watch mode.
    USE: `--prod` flag handled in `server/index.ts` and `scripts/dev.mjs` using native Node `child_process`.
  </action>
  <verify>
    node --check scripts/dev.mjs; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx tsx -e "import { spawn } from 'node:child_process'; import fs from 'node:fs'; (async () => { const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')); for (const k of ['dev', 'dev:server', 'dev:client', 'start', 'test', 'test:run', 'build', 'typecheck']) { if (!pkg.scripts[k]) throw new Error('Missing script ' + k); } if (pkg.scripts.test !== 'vitest run') throw new Error('test should run once'); const child = spawn('npx', ['tsx', 'server/index.ts', '--prod'], { env: { ...process.env, PORT: '3099' }, shell: true, stdio: 'pipe' }); try { let ok = false; for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 200)); try { const res = await fetch('http://127.0.0.1:3099/api/health'); if (res.status === 200) { ok = true; break; } } catch {} } if (!ok) throw new Error('start server did not respond'); console.log('Scripts and start entrypoint verified'); } finally { if (process.platform === 'win32') { if (child.pid) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' }); } else { child.kill('SIGTERM'); } } })().catch((err) => { console.error(err); process.exit(1); })"
  </verify>
  <done>
    `scripts/dev.mjs` passes syntax check, `package.json` contains valid `dev`, `dev:server`, `dev:client`, `start`, and non-hanging `test` scripts, and `server/index.ts --prod` boots and answers `GET /api/health` with 200.
  </done>
</task>

<task type="auto">
  <name>Create comprehensive Express API integration tests (server/__tests__/api.test.ts)</name>
  <files>
    server/__tests__/api.test.ts
  </files>
  <action>
    Write `server/__tests__/api.test.ts` exercising all Phase 2 Express API endpoints end-to-end against a real ephemeral HTTP server using Node 24 native `fetch`, `FormData`, and `Blob` (no mocks of Express, multer, or the screening pipeline).

    Steps:
    1. Set up lifecycle hooks (`beforeAll` / `afterAll`) starting `createApp({ staticDir: false })` on `127.0.0.1:0` and resolving `baseUrl`.
    2. Test `GET /api/health`: returns `200`, validates `HealthResponseSchema`, verifies `status === 'ok'`, `conditionCount === 7`, and `ieeeReference === '10.1109/ICCMC69250.2026.11625204'`.
    3. Test `GET /api/conditions`: returns `200`, validates `ConditionsResponseSchema`, confirms all 7 `CONDITION_IDS` are present, `ieeeComparison.gapsAddressed` has length 5, and `disclaimer === MEDICAL_DISCLAIMER`.
    4. Test `GET /api/samples`: returns `200`, validates `SamplesResponseSchema`, confirms 8 samples including `eczema`, `psoriasis`, `acne`, `tinea`, `urticaria_contact`, `pigmented_lesion`, `healthy`, and `low_quality_blurry_dark`, all with `data:image/png;base64,` URLs.
    5. Test `POST /api/screen` JSON mode:
       - Iterate through all 7 clear samples fetched from `/api/samples`, sending `{ imageBase64: sample.dataUrl, symptoms: sample.suggestedSymptoms }` and validating `200`, `ScreeningResultSchema.parse`, `result.condition === sample.expectedCondition`, `result.quality.passed === true`, `result.uncertainty.isUncertain === false`, probability sum ~1.0, `processedDimensions` 224x224, `disclaimer`, and `ieeeComparison`.
       - Also verify raw base64 (without `data:image/png;base64,` prefix) succeeds with `200`.
    6. Test `POST /api/screen` multipart mode (`FormData` + `Blob`):
       - Upload `psoriasis` PNG buffer under field `'image'` with `symptoms` JSON string -> `200`, `ScreeningResultSchema.parse`, `result.condition === 'psoriasis'`.
       - Encode a deterministic healthy-skin JPEG buffer via `jpeg-js` and upload as `image/jpeg` with flat form fields (`itching`, `redness`, `pain`, `swelling`, `duration`) -> `200`, `ScreeningResultSchema.parse`, `result.condition === 'healthy'`.
    7. Test `POST /api/screen` low-quality blurry/dark uncertainty flagging:
       - Submit `low_quality_blurry_dark` sample (both JSON and multipart) -> `200`, `result.quality.passed === false`, `result.uncertainty.isUncertain === true`, `result.quality.warnings.length >= 2` (covering dark & blurry), `result.uncertainty.calibratedConfidence < 0.5`.
    8. Test error handling (`400`, `413`, `415`, `404`):
       - `400`: out-of-range symptoms (`itching: 11`), invalid `duration`, missing `symptoms`, invalid JSON `symptoms` string in multipart, malformed JSON body, missing image file in multipart, corrupt PNG bytes, invalid base64 string, tiny `8x8` PNG.
       - `415`: `text/plain` file upload, raw WebP RIFF/WEBP magic bytes spoofed with `image/png` mimetype, `data:image/webp;base64,...` JSON body, `Content-Type: text/plain` POST body.
       - `413`: multipart upload >10 MB (`Buffer.alloc(10 * 1024 * 1024 + 1024)`) and JSON `imageBase64` whose decoded buffer exceeds 10 MB.
       - `404`: `GET /api/unknown-endpoint` returns `404` JSON `{ error, code, message }`.
    9. Test production static serving in an isolated `describe` block: create a temp directory via `fs.mkdtempSync(path.join(os.tmpdir(), 'skincare-static-'))` containing `index.html` (`<!doctype html><html><body>SkinCareProd</body></html>`), mount `createApp({ staticDir: tmpDir })` on `127.0.0.1:0`, verify `GET /` and `GET /results` return `200` `text/html` containing `SkinCareProd`, while `GET /api/health` returns JSON `200` and `GET /api/unknown` returns JSON `404`, and remove temp directory in `finally`/`afterAll`.

    AVOID: Mocking `runScreeningPipeline`, `multer`, or Express routes; tests must exercise real HTTP parsing, validation, decoding, and classification.
    USE: `server/__tests__/api.test.ts` with `127.0.0.1:0` ephemeral ports and `afterAll` server/temp cleanup so Vitest runs fast and deterministically in parallel or isolation.
  </action>
  <verify>
    npm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run build
  </verify>
  <done>
    `npm test` passes all Phase 1 (24 tests) and Phase 2 API integration tests with 0 failures/skips, `npm run typecheck` exits 0, and `npm run build` succeeds cleanly.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `npm test` runs full Vitest suite (Phase 1 engine + Phase 2 API tests) non-interactively and passes 100%
- [ ] `npm run typecheck` and `npm run build` exit 0
- [ ] `package.json` scripts `dev`, `dev:server`, `dev:client`, `start`, and `test` all work cleanly on Windows without POSIX-only environment syntax
- [ ] Every endpoint (`/api/health`, `/api/conditions`, `/api/samples`, `/api/screen`) and error status (`400`, `413`, `415`, `404`) plus static serving is empirically verified

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero regressions in Phase 1 screening engine tests
