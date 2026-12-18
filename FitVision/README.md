# FitVision 1.1 · Local-first workout coach

Camera-based workout practice web application for Punjab Tianjin University of Technology (PTUT), Advanced Skills Training Center (ASTC), project **PTUT-PRJ-053**.

## Start on a laptop

### Windows 11

1. Install Python 3.11 or 3.12, enable PATH, and use Chrome or Edge.
2. Download or clone the complete repository, including the bundled model and WASM files.
3. Double-click the root `start.bat` (or `FitVision/START-WINDOWS.bat`).
4. The launcher checks the Python environment, installs its dependencies once when necessary, checks that the complete package exists, starts the localhost server and opens the browser only after a successful health response.
5. Press Ctrl+C in that terminal to stop only FitVision.

### Linux Mint

Install Python 3.11+ with venv support and an offline speech engine if wanted. Then at the repository root:

```bash
bash start.sh
```

For system voice on Linux Mint, install `espeak-ng` through your package manager. On Windows, enable an installed System Speech/SAPI voice. Browser voices are used only if the browser reports that they are local. Use **Test offline voice**; if neither is available, visible feedback remains functional. No microphone or paid voice API is required.

The first dependency installation needs internet. The bundled MediaPipe Lite pose model, JavaScript and WASM run locally after setup. Browser rendering uses system fonts; no remote fonts or cloud coach are contacted. Camera permission requires localhost or HTTPS; do not open the HTML file directly.

## Optional local Ollama

The immediate rule-based coach requires no LLM. On CPU-only laptops, install Ollama separately, start its service, and choose a small installed model. For example:

```bash
ollama serve
# In another terminal (one-time download):
ollama pull qwen2.5:0.5b
```

Select **Local Ollama** in the desktop edition. The rule engine remains responsible for observed movement feedback; on-demand LLM output is optional text encouragement only. Generation has a bounded context/output, timeout, single concurrent request, and built-in fallback. No model is automatically downloaded, no cloud API key is used, and the web app does not launch or stop other system processes. Local OS voice and Ollama API endpoints are disabled in the hosted server edition by default.

## Workout features

- Side-view camera tracking using the bundled MediaPipe Pose Landmarker Lite with CPU delegate and 640×480 capture target for modest hardware.
- Squats, push-ups, unloaded hip hinge, dumbbell biceps curls and hammer curls. Track the clearly visible side during each cycle. Hammer-curl wrist grip and load cannot be verified by pose landmarks.
- Confidence and framing checks, smoothing, completed flexion/extension cycles, tracking-gap reset and side locking to prevent double counts across limbs.
- Real-time range, upper-arm swing / plank-angle cues, spoken corrections, tracking availability and a left/right angle gap when both sides are visible.
- First 100 completed repetitions in each session include observed angle range, elapsed cycle time, side and whether an alignment cue occurred; view them in the completion dialog and history. Not an overall form score.
- Synthetic demonstration is clearly labelled and excluded from real camera totals.
- Guest history in localStorage; optional account history, login, SQLite persistence, CSV session summaries and protected aggregate admin analytics.
- For a local account, register and then run `python server.py --make-admin your-email@example.com` using the same virtual environment and database. There is no default admin credential.

## Deployment options

**Desktop release (recommended):** use root launchers. The server listens on 127.0.0.1 and keeps webcam frames on the device.

**Static hosted guest demo:** upload the complete `FitVision/dist/` directory to a static HTTPS host, including the model and all WASM files. Use appropriate MIME types for .mjs and .wasm. Accounts and local OS/Ollama endpoints are not available in this edition; browser-local voice may work when a local voice is installed.

**Full hosted server:** choose a Python-compatible service with persistent disk and TLS. From the FitVision directory install requirements and run:

```bash
FITVISION_SECURE_COOKIE=1 FITVISION_ORIGINS=https://your-domain.example FITVISION_DB=/data/fitvision.db FITVISION_LOCAL_COACH=0 python -m uvicorn server:app --host 0.0.0.0 --port 8000
```

Use a reverse proxy configured to preserve the external origin, enforce request-size and rate limits, and back up the database. Keep `FITVISION_LOCAL_COACH=0`. Do not expose Ollama port 11434. No public production host is provisioned by these commands alone.

## Verification

From `FitVision/`:

```bash
node --test tests/engine.test.mjs
python -m pip install -r requirements-dev.txt
python -m pytest tests/test_api.py -q
python -m pip install playwright
python -m playwright install chromium
python tests/browser_smoke.py
```

The repository-root GitHub workflow tests Windows and Linux; Linux also runs a browser smoke test with synthetic movement and fake camera initialization. The launcher checks the model/runtime file presence. Real-world exercise accuracy, audible voice, camera performance and actual Windows/Mint laptop behavior require real-device acceptance tests.

Before clinical or fitness-product claims, collect consented, labelled trials across body types, lighting, movement styles and camera angles, and review with a qualified trainer. This is a pose-based practice aid, not a medical assessment or injury prevention system. It cannot reliably assess spinal alignment, load, grip or safety. Stop if you experience pain. The camera-only tracking percentage measures available measurements, not form quality.

## References & attribution

- MediaPipe Tasks Vision and its bundled assets: Google, Apache-2.0. See `dist/vendor/mediapipe/LICENSE`.
- [FitVision-AI by sumit1kr](https://github.com/sumit1kr/FitVision-AI) (MIT): adapted the bilateral-angle gap and offline speech architecture to our browser/server design. License: [MIT](docs/licenses/FitVision-AI-MIT.txt). No need to install OpenCV or a second pose model.
- [FormCop by BryanYeeee](https://github.com/BryanYeeee/FormCop): feature reference for rep-by-rep measurement and review; no visible license was provided, so no source code or assets were copied. Implemented these concepts independently using our existing MediaPipe/SQLite stack.
- Original frontend, server, rule-engine and project assets are maintained in this repository.

Legacy engineering and training notes are retained under `docs/`; the instructions in this release README supersede old launcher and cloud-coach guidance.
