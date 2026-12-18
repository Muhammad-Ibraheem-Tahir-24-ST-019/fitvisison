"""Launch the desktop edition in the user's browser, with verified local health."""
import os
import sys
import threading
import time
import urllib.request
import json
import webbrowser
import socket
from pathlib import Path

ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
os.environ["FITVISION_LOCAL_COACH"] = "1"
os.environ["FITVISION_SECURE_COOKIE"] = "0"
os.environ["FITVISION_ORIGINS"] = "http://127.0.0.1:8000,http://localhost:8000"
HOST = "127.0.0.1"
PORT = 8000
URL = f"http://{HOST}:{PORT}"
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

def healthy():
    try:
        with opener.open(URL + "/api/health", timeout=1) as response:
            return json.loads(response.read(1024)).get("service") == "fitvision"
    except (OSError, ValueError):
        return False

def open_when_ready():
    for _ in range(60):
        if healthy():
            print("FitVision is ready at " + URL, flush=True)
            webbrowser.open(URL)
            return
        time.sleep(.25)
    print("Server did not become ready. See terminal errors.", flush=True)

if __name__ == "__main__":
    if healthy():
        print("An existing FitVision server is running. Opening it.")
        webbrowser.open(URL)
        sys.exit(0)
    with socket.socket() as sock:
        try:
            sock.bind((HOST, PORT))
        except OSError:
            sys.exit("Port 8000 is occupied by another service. Stop it manually before starting FitVision.")
    required = ["dist/index.html", "dist/models/pose_landmarker_lite.task",
                "dist/vendor/mediapipe/vision_bundle.mjs", "dist/vendor/mediapipe/wasm/vision_wasm_internal.wasm",
                "dist/vendor/mediapipe/wasm/vision_wasm_nosimd_internal.wasm"]
    absent = [path for path in required if not (ROOT / path).is_file()]
    if absent:
        sys.exit("Incomplete package. Obtain the full repository: " + ", ".join(absent))
    import uvicorn
    from server import app
    threading.Thread(target=open_when_ready, daemon=True).start()
    print("Keep the terminal open. Ctrl+C stops this FitVision instance.")
    uvicorn.run(app, host=HOST, port=PORT)
