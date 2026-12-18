"""Small bounded queue for local OS speech. No microphone, cloud, or shell input."""
import os
import queue
import shutil
import subprocess
import threading

def voice_backend():
    if os.name == 'nt':
        path = shutil.which('powershell.exe')
        if path:
            return (path, '-NoProfile', '-NonInteractive', '-Command',
                    'Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Speak([Console]::In.ReadToEnd()); $s.Dispose()')
    binary = shutil.which('espeak-ng') or shutil.which('espeak')
    if binary:
        return (binary, '--stdin')
    return None

class LocalVoice:
    def __init__(self):
        self.pending = queue.Queue(maxsize=1)
        self.lock = threading.Lock()
        self.worker = None
        self.active = None
        self.generation = 0

    def _discard_pending(self):
        try:
            self.pending.get_nowait()
        except queue.Empty:
            pass

    def enqueue(self, text):
        cmd = voice_backend()
        if not cmd:
            return False
        with self.lock:
            if self.worker is None or not self.worker.is_alive():
                self.worker = threading.Thread(target=self._run, daemon=True)
                self.worker.start()
            self._discard_pending()
            self.pending.put_nowait((self.generation, cmd, text))
        return True

    def clear(self):
        with self.lock:
            self.generation += 1
            self._discard_pending()
            if self.active is not None and self.active.poll() is None:
                try: self.active.terminate()
                except OSError: pass

    def _run(self):
        while True:
            generation, cmd, text = self.pending.get()
            process = None
            try:
                with self.lock:
                    if generation != self.generation:
                        continue
                    process = subprocess.Popen(cmd, stdin=subprocess.PIPE, text=True,
                                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    self.active = process
                process.communicate(input=text, timeout=15)
            except (OSError, subprocess.SubprocessError):
                if process is not None and process.poll() is None:
                    process.kill()
                    process.communicate()
            finally:
                with self.lock:
                    if self.active is process:
                        self.active = None

voice = LocalVoice()
