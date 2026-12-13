# FitVision

<p align="center">
  <a href="https://astc.ptut.edu.pk/" target="_blank">
    <img src="docs/logo-ptut.svg" alt="FitVision and PTUT ASTC Logo" width="580">
  </a>
</p>

Camera-based workout practice web application for [Punjab Tianjin University of Technology (PTUT)](https://astc.ptut.edu.pk/) Advanced Skills Training Center (ASTC) project **PTUT-PRJ-053**.

## Run on Windows

Install Python 3.11 or newer. Extract this project, open its folder in a terminal, and run:

```powershell
py -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python server.py
```

Open http://127.0.0.1:8000 in Chrome or Edge. Keep the terminal open. The MediaPipe library, WASM runtime, and pose model are bundled locally; camera setup does not require CDN access. Fonts also load online, with system-font fallbacks. Do not double-click index.html; browser modules and the camera need a server.

macOS/Linux: replace `.venv\Scripts\python` with `.venv/bin/python` and `py` with `python3`.

## What works

- Responsive workout studio, movement library, settings and history.
- Camera pose detection via MediaPipe Pose Landmarker; 3D joint-angle calculation, smoothing, confidence gating, hysteresis and repetition state machine.
- Squat knee flexion, push-up elbow flexion and hip-hinge/deadlift hip flexion.
- Starting extension required; complete lower-and-return cycles count. Holds and long tracking gaps do not count additional reps.
- Start/pause/resume/finish, rep targets and automatic pause when the browser tab is hidden.
- Labelled synthetic demonstration; simulation sessions never inflate camera totals.
- Guest history in localStorage; account history in SQLite through the Python API.
- Registration, login, logout, salted scrypt password hashing, random server-side sessions with hashed tokens, HTTP-only SameSite cookies and per-user record isolation.
- Protected aggregate admin analytics, CSV export, session deletion, settings.
- Input validation, parameterized SQL, origin checks, bounded request bodies and database-backed authentication rate limits.

## Two editions

The hosted static edition is a browser-local guest demo. It does **not** run Python or offer secure account login. Run `server.py` for the complete account/database/admin edition. Guest data is deliberately not silently imported into an account. Each account sees its own history. Raw video and pose landmarks are not saved or uploaded by this app.

## Admin access

Register an account in the local app. In a second terminal, run:

```powershell
.venv\Scripts\python server.py --make-admin your-email@example.com
```

Sign out and back in to see Admin overview in the navigation. There is no default admin password. The server enforces the role on the endpoint; hiding the navigation is not the security control. Administrators see aggregate usage, not account passwords or raw footage.

## Demonstration

1. Start the Python server, create an account.
2. Choose Bodyweight squat, then enable the camera. Film from the side with your whole body in frame.
3. Start and hold a standing position briefly. Lower with control and return to full extension.
4. Watch angle, phase and repetition count. Finish & save, then open history.
5. Export a CSV and sign out/back in to demonstrate persistence.
6. Use “Explore a simulated session” if no camera is available. Explain clearly that this is synthetic, not a detector accuracy test.

## How to explain it in a viva

“MediaPipe detects body landmarks in my browser. My JavaScript calculates joint angles and uses a state machine to count complete movements. Python handles authentication and stores session summaries in SQLite. Camera frames stay in the browser.”

The app does not train a new neural network. It uses a pretrained pose model with original application code and heuristic rules. Explain the pretrained component and its limitations honestly. No third-party GitHub project was copied.

## Validation and limitations

Automated rules tests cover geometry, full cycles, partial movement, holds, jitter, lost tracking and low landmark confidence. API integration tests cover auth, storage, ownership boundaries, admin enforcement, invalid input, logout, cross-origin protection and rate limits. Browser smoke tests check the guest simulation/save/history workflow.

Real exercise accuracy has not been measured on a labelled dataset or validated by a qualified trainer. Joint thresholds are heuristic and require supervised trials with different users, cameras, angles and lighting before a final academic evaluation. A single camera cannot reliably validate spinal alignment, load, injury risk, or all form errors. There is no fabricated “form score out of 100”; tracking percentage measures landmark availability only. No claim of injury prevention or clinical use is made.

Deadlift is an unloaded hip-hinge tracker. Start without weights. Stop if exercise causes pain.

Not yet completed: trainer-reviewed validation, formal academic report/slides, human usability study, password recovery/email verification, or a production cloud deployment of the Python backend. The provided hosted demo is static. Your university's Week 10 coverage target must be measured separately; this project does not claim 70% coverage.

## Developer commands

```bash
node --test tests/engine.test.mjs
python -m pip install -r requirements-dev.txt
python -m pytest tests/test_api.py -q
```

Python API docs: http://127.0.0.1:8000/docs. See `docs/ENGINEERING.md` for database/API details.

## Deployment

Use the static `dist/` directory for a browser-only demo. For full functionality, host the Python app on a Python-capable service with persistent storage, an HTTPS reverse proxy, and regular database backups. Set `FITVISION_SECURE_COOKIE=1` and `FITVISION_ORIGINS=https://your-domain.example`; set `FITVISION_DB` to a durable disk path. The development entrypoint binds to localhost. For hosting use `python -m uvicorn server:app --host 0.0.0.0 --port 8000`. Do not host the database on ephemeral serverless disk. No free-hosting guarantee is made.

## Dependencies and attribution

Original frontend and Python application source were generated for this project. MediaPipe is Google's pretrained pose library (Apache-2.0): https://github.com/google-ai-edge/mediapipe . Model: https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker . MediaPipe tasks-vision 0.10.21 and its WASM assets are bundled in dist/vendor/mediapipe; the Google Pose Landmarker Lite float16 model is bundled in dist/models. FastAPI, Uvicorn and their dependencies retain their respective licenses. Fonts: DM Sans and Manrope via Google Fonts, under the SIL Open Font License. No photographs or copied template assets are used.

## Run, troubleshoot, and train on your data

See [the practical guide](docs/RUN-AND-TRAIN.md) for verified test results, startup fixes, dataset preparation, and the distinction between rule calibration and a new learned classifier.
