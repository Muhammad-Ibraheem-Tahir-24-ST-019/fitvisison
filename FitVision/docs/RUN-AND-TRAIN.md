# Running, testing, and improving FitVision

Reviewed 30 October 2026.

## Start on this computer

Open PowerShell and run:

```powershell
cd C:\Users\User\Downloads\FitVision-source\FitVision
.venv\Scripts\python.exe server.py
```

Open http://127.0.0.1:8000 in Chrome or Edge. Keep the terminal running. If the server is already running, just open the address. Stop it with Ctrl+C in its terminal. START-WINDOWS.bat is an alternative that installs dependencies before launching.

For a fresh extracted copy:

```powershell
py -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.venv\Scripts\python.exe server.py
```

Virtual environments are machine-specific; create a new one when moving the project to another computer. Node is needed only for the JavaScript tests, not normal app use.

## Repeat the checks

```powershell
.venv\Scripts\python.exe -m pytest tests/test_api.py -q
node --test tests/engine.test.mjs
.venv\Scripts\python.exe -m pip check
```

The API tests use a separate temporary SQLite database. They do not use your saved account database.

Manual check: choose simulation, start, observe reps, pause, resume, finish, open history, and reload. Camera check: open in Chrome/Edge, enable camera, allow access, use a side view with the required joints in frame, start extended, perform 10 labelled full reps and some partial reps, then compare the saved count. Repeat for all three exercises. Simulation bypasses real landmark inference and cannot establish accuracy.

## Common problems

| Symptom | Action |
|---|---|
| Browser says connection refused | Start server.py and wait for Uvicorn's running message. |
| Port 8000 is already in use | Check whether FitVision already works at the address. Stop only the conflicting process you recognize. |
| Missing fastapi or pytest | Install requirements-dev.txt using the same .venv Python as the start/test command. |
| Camera fails | Use localhost or HTTPS, allow camera access, close other camera apps, and ensure dist/vendor/mediapipe and dist/models are present. |
| No reps count | Begin fully extended; use a side view, good lighting and visible joints; complete lowering and return. A long tracking loss resets an incomplete rep. |
| Account option missing | Run server.py; a static-only server has no account API. |
| Login temporarily blocked | The existing limiter requires waiting 15 minutes after too many attempts. |
| History seems missing | Guest data belongs to this browser and origin; account data belongs to the signed-in account. localhost and 127.0.0.1 have different browser storage. |
| Save fails | Use Download summary in the completion dialog to keep the workout. |

Account summaries are in data/fitvision.db. Stop the server before making a simple file-copy backup. Do not delete this file to fix startup. Guest history is in browser storage.

## What training means for this project

There is no train.py, dataset loader, or trainable exercise classifier in this repository. The browser loads Google's pretrained Pose Landmarker Lite, estimates joint angles, and applies rules in dist/engine.js. The SQLite database contains workout totals, not training examples. Exported history CSVs cannot train pose detection or exercise form classification because they contain no frame-level landmarks or labels.

MediaPipe's documented task outputs image and world landmarks, and its web task requires a compatible trained model bundle:
https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker
https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker/web_js

### First improve and evaluate the existing rules

1. Collect consented recordings covering squat, push-up and unloaded hip hinge, with full repetitions, partial repetitions, pauses, occlusion and different lighting. Keep originals outside the source repository.
2. Have a reviewer label rep start/end times, completed rep counts, and any precisely defined faults. Assign anonymous participant and recording IDs.
3. Build an offline extractor using the same pose model. Save timestamped image/world landmarks, confidence, joint angle and exercise for each frame. This extractor is additional work; the app deliberately does not currently save landmarks or video.
4. Split recordings by participant into training/calibration, validation and final test groups. Never randomly distribute adjacent frames from the same video across groups.
5. Tune the down/up thresholds and temporal rules on calibration/validation data. Keep down below up. Replay timestamped angles through RepCounter, including missing detections, preserving the original frame timing.
6. Freeze settings and evaluate once on held-out people. Report mean absolute rep-count error per clip, exact-count percentage, false counts on partial motions, tracking availability, and runtime latency. Break down results by exercise and recording condition.

Suggested clip label CSV (a proposed format, not an existing importer):

```csv
clip_id,participant_id,exercise,split,expected_reps
squat_001,p01,squat,train,10
squat_002,p02,squat,validation,8
squat_003,p03,squat,test,10
```

Suggested frame data: clip_id, timestamp_ms, angle_deg (missing if untracked), confidence, phase_label. Keep full landmarks separately if training a classifier.

### If you need a learned exercise/form model

Keep MediaPipe as the landmark extractor. Train a separate model on normalized landmark sequences or angle sequences with human-labelled exercise/phase/form targets. Start with a simple baseline before trying a temporal neural network. Normalize coordinates relative to the hips and body scale, preserve time information, and handle low-confidence/missing frames explicitly. Fit preprocessing only on the training partition.

Evaluate classification with per-class precision/recall and a confusion matrix, plus end-to-end repetition error on held-out participants. Export and integrate that classifier into the browser or a separate inference service with documented input shapes and preprocessing. A generic classification model cannot simply replace the pose_landmarker .task file: their input/output contracts differ.

Before implementing training, choose the target (exercise recognition, rep phase, or a particular form fault) and provide the dataset path, labels, size and intended hardware. No model has been trained during this review because no labelled dataset was supplied.

## Review results and remaining limits

- Python server starts on port 8000; actual browser loads the application.
- 15 JavaScript engine tests pass, including three new regression cases.
- 3 API integration tests pass: authentication, persistence, ownership, admin protection, input rejection, origin/content-type guards and rate limits.
- One dependency deprecation warning: installed Starlette recommends httpx2 for its test client. Existing httpx tests currently pass; migrate separately after checking compatibility.
- Browser simulation produced 11 reps, paused/resumed, saved, and persisted after reload.
- Fixed invalid numeric landmark handling and fallback to a usable alternate body side; account sign-out now refreshes visible history; starting a session resets insights/timer immediately.
- Removed a broken source-download link whose ZIP was absent.
- Physical camera inference, accuracy across people/devices, production load/security review and custom training remain unverified. Passing these checks does not mean every possible workflow is perfect.
- The middleware currently reads a complete request body before applying its 32 KiB limit. For public hosting, enforce a streaming/proxy body limit before accepting arbitrary internet traffic.


## Follow-up: camera zero-count investigation

A deterministic continuous angle replay reproduced five squat cycles counting at 75 ms sampling but zero at 150/250 ms sampling with the original per-frame filter. Time-based smoothing now counts five at each interval. This is an algorithm regression test, not a measured human accuracy result. At 400 ms sampling the replay still misses cycles; the UI warns above 350 ms that inference is too slow for reliable counting.

Removed the unrelated ankle crop gate for elbow tracking. Camera preview now displays measured angles before Start, with an explicit not-counting message. During a session, feedback distinguishes missing person, low confidence, cropped joints, invalid 3D coordinates, starting extension and movement thresholds. No footage or landmarks are stored by these diagnostics. All 35 engine tests pass, including continuous full/partial cycles at three sampling rates across all exercises.
