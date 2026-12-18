"""Run with the complete repo: pip install playwright; playwright install chromium."""
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
    env={**os.environ,'FITVISION_DB':str(Path(tmp)/'smoke.db')}
    proc=subprocess.Popen([sys.executable,'server.py'],cwd=ROOT,env=env)
    try:
        for _ in range(60):
            try:
                with urlopen('http://127.0.0.1:8000/api/health',timeout=1):
                    break
            except OSError:
                time.sleep(.25)
        else:
            raise RuntimeError("Server not ready")
        with sync_playwright() as playwright:
            browser=playwright.chromium.launch(headless=True,args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
            page=browser.new_page(viewport={'width':1440,'height':900},permissions=['camera'])
            errors=[];external=[]
            page.on('pageerror',lambda error:errors.append(str(error)))
            page.on('request',lambda r:external.append(r.url) if not r.url.startswith(('http://127.0.0.1:8000','data:','blob:')) else None)
            page.goto('http://127.0.0.1:8000/')
            page.locator('#demoBtn').click()
            page.locator('#startBtn').click()
            for _ in range(80):
                if int(page.locator('#repCount').inner_text())>=1:break
                page.wait_for_timeout(250)
            else: raise AssertionError('Simulation did not count a rep: '+str(errors))
            page.locator('#finishBtn').click()
            page.wait_for_selector('#reviewSummary')
            assert 'TRACKING AVAILABILITY' in page.locator('#modal').inner_text()
            assert 'Rep breakdown' in page.locator('#modal').inner_text()
            page.locator('#reviewSummary').click()
            assert 'SIMULATION' in page.locator('.history-entry').first.inner_text()
            page.locator('.view-reps').first.click()
            assert 'Range' in page.locator('#modal').inner_text()
            page.locator('#closeModal').click()
            page.locator('[data-page=studio]').click()
            page.locator('#enableCamera').click()
            for _ in range(180):
                state=page.locator('#cameraStatus').inner_text()
                if 'CAMERA READY' in state:break
                if 'UNAVAILABLE' in state or 'ERROR' in state:
                    raise AssertionError(state+': '+page.locator('#toast').inner_text())
                page.wait_for_timeout(500)
            else: raise AssertionError('Camera initialization did not finish: '+str(errors))
            page.wait_for_timeout(1000)
            assert page.locator('#cameraStatus').inner_text() != 'ANALYSIS ERROR'
            assert not errors,errors
            assert not external,external
            browser.close()
            print('Browser simulation/history and fake-device camera initialization passed.')
    finally:
        proc.terminate()
        try: proc.wait(timeout=10)
        except subprocess.TimeoutExpired: proc.kill()
