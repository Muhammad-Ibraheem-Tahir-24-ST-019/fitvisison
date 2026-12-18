"""FitVision local server. Start: python server.py
Original application code. See README for setup and deployment constraints.
"""
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
import hashlib, hmac, json, os, secrets, sqlite3, time, re, urllib.request, threading
from local_voice import voice, voice_backend
from typing import Literal, Optional
from urllib.parse import urlparse
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent
DB = Path(os.environ.get('FITVISION_DB', str(ROOT / 'data' / 'fitvision.db')))
DB.parent.mkdir(parents=True, exist_ok=True)
SECURE = os.environ.get('FITVISION_SECURE_COOKIE', '0') == '1'
ALLOWED = {s.strip() for s in os.environ.get('FITVISION_ORIGINS', 'http://127.0.0.1:8000,http://localhost:8000').split(',')}
VERSION='1.1.0'
app = FastAPI(title='FitVision API', version=VERSION)

@contextmanager
def db():
    conn = sqlite3.connect(DB, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys=ON')
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

with db() as c:
    c.executescript('''
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS auth_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_auth_user ON auth_sessions(user_id);
CREATE TABLE IF NOT EXISTS workouts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,exercise TEXT NOT NULL,reps INTEGER NOT NULL,target INTEGER NOT NULL,duration INTEGER NOT NULL,source TEXT NOT NULL,tracking INTEGER NOT NULL,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_workouts_user_date ON workouts(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS rate_limits(key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
''')
    if 'rep_details' not in {r['name'] for r in c.execute('PRAGMA table_info(workouts)')}:
        c.execute("ALTER TABLE workouts ADD COLUMN rep_details TEXT NOT NULL DEFAULT '[]'")

def password_hash(password):
    salt = secrets.token_bytes(16)
    value = hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1, dklen=32)
    return salt.hex() + ':' + value.hex()

def password_matches(password, stored):
    salt, expected = stored.split(':')
    value = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1, dklen=32)
    return hmac.compare_digest(value.hex(), expected)

DUMMY_HASH = password_hash(secrets.token_hex(20))
def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()

def current_user(request):
    token = request.cookies.get('fv_session', '')
    with db() as c:
        row = c.execute('SELECT users.* FROM auth_sessions JOIN users ON users.id=auth_sessions.user_id WHERE token_hash=? AND expires>?', (token_hash(token), int(time.time()))).fetchone()
    if not row:
        raise HTTPException(401, 'Sign in to continue.')
    return dict(row)

def public_user(row):
    return {key: row[key] for key in ('id','name','email','role')}

def establish_session(user_id, response):
    token = secrets.token_urlsafe(32)
    with db() as c:
        c.execute('DELETE FROM auth_sessions WHERE expires<=?', (int(time.time()),))
        c.execute('INSERT INTO auth_sessions VALUES(?,?,?)', (token_hash(token), user_id, int(time.time())+60*60*24*7))
    response.set_cookie('fv_session', token, max_age=60*60*24*7, httponly=True, secure=SECURE, samesite='strict', path='/')

def rate_limit(request, email):
    # Persist across process restarts. IP and account limits are independent.
    # X-Forwarded-For is deliberately not trusted.
    now = int(time.time())
    ip = request.client.host if request.client else 'local'
    blocked = False
    with db() as c:
        c.execute('BEGIN IMMEDIATE')
        c.execute('DELETE FROM rate_limits WHERE expires<=?', (now,))
        for raw, cap in [('ip:'+ip, 40), ('email:'+email, 12)]:
            key = token_hash(raw)
            row = c.execute('SELECT count FROM rate_limits WHERE key=?', (key,)).fetchone()
            if row and row['count'] >= cap:
                blocked = True
            c.execute('INSERT INTO rate_limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1', (key,now+900))
    if blocked:
        raise HTTPException(429, 'Too many attempts. Try again in 15 minutes.')

@app.middleware('http')
async def protections(request: Request, call_next):
    if request.method in ('POST','PUT','PATCH','DELETE'):
        origin = request.headers.get('origin')
        if origin and origin not in ALLOWED:
            return Response('Origin not allowed', status_code=403)
        if request.headers.get('sec-fetch-site') == 'cross-site':
            return Response('Cross-site requests rejected', status_code=403)
        if request.url.path != '/api/auth/logout' and request.method != 'DELETE' and 'application/json' not in request.headers.get('content-type',''):
            return Response('JSON required',status_code=415)
        # Count actual streamed bytes as Content-Length is untrusted.
        size = request.headers.get('content-length')
        if size and (not size.isdigit() or int(size)>32768):
            return Response('Request too large',status_code=413)
        payload = await request.body()
        if len(payload) > 32768:
            return Response('Request too large',status_code=413)
    response = await call_next(request)
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['Referrer-Policy']='same-origin'
    response.headers['Permissions-Policy']='camera=(self), microphone=()'
    response.headers['X-Frame-Options']='SAMEORIGIN'
    response.headers['Content-Security-Policy']="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'" 
    if request.url.path.startswith('/api/'):
        response.headers['Cache-Control']='no-store'
    return response

class Credentials(BaseModel):
    email: str = Field(min_length=3,max_length=254)
    password: str = Field(min_length=10,max_length=128)

class Registration(Credentials):
    name: str = Field(min_length=1,max_length=60)

def email_normalized(value):
    value=value.strip().lower()
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',value):
        raise HTTPException(422,'Enter a valid email address.')
    return value

@app.get('/api/health')
def health():
    with db() as c:
        c.execute('SELECT 1')
    return {'service':'fitvision','status':'ok','version':VERSION}

@app.post('/api/auth/register',status_code=201)
def register(data: Registration, request: Request, response: Response):
    email=email_normalized(data.email)
    name=data.name.strip()
    if not name:
        raise HTTPException(422,'Enter your name.')
    rate_limit(request,email)
    user={'id':secrets.token_hex(16),'name':name,'email':email,'role':'user'}
    try:
        with db() as c:
            c.execute('INSERT INTO users VALUES(?,?,?,?,?,?)',(user['id'],name,email,password_hash(data.password),'user',datetime.now(timezone.utc).isoformat()))
    except sqlite3.IntegrityError:
        raise HTTPException(409,'An account with this email already exists.')
    establish_session(user['id'],response)
    return user

@app.post('/api/auth/login')
def login(data: Credentials, request: Request, response: Response):
    email=email_normalized(data.email)
    rate_limit(request,email)
    with db() as c:
        row=c.execute('SELECT * FROM users WHERE email=?',(email,)).fetchone()
    valid=password_matches(data.password,row['password'] if row else DUMMY_HASH)
    if not row or not valid:
        raise HTTPException(401,'Email or password is incorrect.')
    old=request.cookies.get('fv_session')
    if old:
        with db() as c:
            c.execute('DELETE FROM auth_sessions WHERE token_hash=?',(token_hash(old),))
    establish_session(row['id'],response)
    return public_user(row)

@app.get('/api/auth/me')
def me(request: Request):
    return public_user(current_user(request))

@app.post('/api/auth/logout')
def logout(request: Request, response: Response):
    with db() as c:
        c.execute('DELETE FROM auth_sessions WHERE token_hash=?',(token_hash(request.cookies.get('fv_session','')),))
    response.delete_cookie('fv_session',path='/')
    return {'ok':True}

class RepDetail(BaseModel):
    index: int = Field(ge=1,le=10000)
    min: int = Field(ge=0,le=180)
    max: int = Field(ge=0,le=180)
    seconds: float = Field(ge=0,le=86400,allow_inf_nan=False)
    side: Optional[Literal['left','right']] = None
    cue: bool = False

class Workout(BaseModel):
    id: str = Field(min_length=1,max_length=80)
    exercise: Literal['squat','pushup','deadlift','bicep_curl','hammer_curl']
    reps: int = Field(ge=0,le=10000)
    target: int = Field(ge=1,le=100)
    duration: int = Field(ge=0,le=86400)
    source: Literal['camera','simulation']
    tracking: int = Field(ge=0,le=100)
    created_at: datetime
    rep_details: list[RepDetail] = Field(default_factory=list,max_length=100)

@app.get('/api/sessions')
def sessions(request: Request):
    user=current_user(request)
    with db() as c:
        rows = [dict(x) for x in c.execute('SELECT id,exercise,reps,target,duration,source,tracking,created_at,rep_details FROM workouts WHERE user_id=? ORDER BY created_at DESC LIMIT 5000',(user['id'],)).fetchall()]
        for row in rows:
            row['rep_details'] = json.loads(row['rep_details'])
        return rows

@app.post('/api/sessions',status_code=201)
def save_workout(data: Workout,request: Request):
    user=current_user(request)
    if any(r.index>data.reps or r.min>r.max for r in data.rep_details):
        raise HTTPException(422,'Invalid rep details.')
    if len({r.index for r in data.rep_details}) != len(data.rep_details):
        raise HTTPException(422,'Duplicate rep details.')
    values=(data.id,user['id'],data.exercise,data.reps,data.target,data.duration,data.source,data.tracking,data.created_at.isoformat(),json.dumps([r.model_dump() for r in data.rep_details]))
    try:
        with db() as c:
            c.execute('INSERT INTO workouts(id,user_id,exercise,reps,target,duration,source,tracking,created_at,rep_details) VALUES(?,?,?,?,?,?,?,?,?,?)',values)
    except sqlite3.IntegrityError:
        raise HTTPException(409,'Session already saved.')
    return {'id':data.id,'saved':True}

@app.delete('/api/sessions/{session_id}')
def delete_workout(session_id: str,request: Request):
    user=current_user(request)
    with db() as c:
        result=c.execute('DELETE FROM workouts WHERE id=? AND user_id=?',(session_id,user['id']))
        if result.rowcount==0:
            raise HTTPException(404,'Session not found.')
    return {'deleted':True}

@app.get('/api/admin/overview')
def admin_overview(request: Request):
    user=current_user(request)
    if user['role']!='admin':
        raise HTTPException(403,'Administrator access required.')
    with db() as c:
        count=c.execute('SELECT count(*) FROM users').fetchone()[0]
        rows=c.execute('SELECT exercise,source,count(*) sessions,sum(reps) reps,sum(duration) duration FROM workouts GROUP BY exercise,source').fetchall()
    return {'users':count,'groups':[dict(x) for x in rows]}

# Local OS/LLM services are disabled unless explicitly enabled on a loopback launch.
# Public deployment must leave this off; no HTTP endpoint starts system processes.
OLLAMA_URL = 'http://127.0.0.1:11434'
LOCAL_COACH = os.environ.get('FITVISION_LOCAL_COACH','1' if __name__=='__main__' else '0') == '1' and not SECURE
LOOPBACK = {'127.0.0.1','::1','localhost'}
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

local_http = urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
generation_lock = threading.Lock()

def local_only(request: Request, writing=False):
    if (not LOCAL_COACH or not request.client or request.client.host not in LOOPBACK
            or request.url.hostname not in LOOPBACK):
        raise HTTPException(404,'Local coach is disabled on this server.')
    if writing and request.headers.get('origin') not in {'http://127.0.0.1:8000','http://localhost:8000'}:
        raise HTTPException(403,'Local browser origin required.')

def get_ollama_status():
    try:
        with local_http.open(f'{OLLAMA_URL}/api/tags', timeout=1.5) as r:
            data = json.loads(r.read(1024*1024))
            models = [m['name'] for m in data.get('models', []) if isinstance(m.get('name'),str) and 'cloud' not in m['name'].lower()]
            return {'running': True, 'models': models}
    except (OSError, ValueError, KeyError, TypeError):
        return {'running': False, 'models': []}

@app.get('/api/ollama/status')
def ollama_status(request: Request):
    local_only(request)
    return get_ollama_status()

@app.get('/api/voice/status')
def voice_status(request: Request):
    local_only(request)
    return {'available':bool(voice_backend())}

class VoiceRequest(BaseModel):
    text: str = Field(min_length=1,max_length=240)

@app.post('/api/voice/speak',status_code=202)
def voice_speak(data: VoiceRequest, request: Request):
    local_only(request,True)
    if not voice.enqueue(data.text):
        raise HTTPException(503,'No local OS voice available.')
    return {'queued':True}

@app.post('/api/voice/clear')
def voice_clear(request: Request):
    local_only(request,True)
    voice.clear()
    return {'ok':True}

class OllamaCoachRequest(BaseModel):
    exercise: Literal['squat','pushup','deadlift','bicep_curl','hammer_curl']
    reps: int = Field(default=0,ge=0,le=10000)
    target: int = Field(default=10,ge=1,le=100)
    angle: Optional[float] = Field(default=None,ge=0,le=180,allow_inf_nan=False)
    cue: Literal['none','range','alignment','depth','tracking'] = 'none'
    model: Optional[str] = Field(default=None,max_length=100)

@app.post('/api/ollama/coach')
def ollama_coach(data: OllamaCoachRequest,request: Request):
    local_only(request,True)
    st = get_ollama_status()
    if not st['running'] or not st['models']:
        raise HTTPException(503,'No local Ollama model available. Use the built-in coach.')
    models = st['models']
    target_model = data.model if data.model in models else next((m for m in ('qwen2.5:0.5b','llama3.2:1b','llama3.2:3b') if m in models),models[0])
    # The measured rule is the authority. LLM is only optional encouragement.
    prompt = (f"Write one short encouraging sentence (12 words maximum) for a workout. "
              f"Exercise: {data.exercise}. Counted repetitions: {data.reps}/{data.target}. "
              "Do not assess form, give exercise instructions, or make medical claims.")
    if not generation_lock.acquire(blocking=False):
        raise HTTPException(429,'Local coach is busy.')
    try:
        payload = json.dumps({'model':target_model,'prompt':prompt,'stream':False,
                              'options':{'num_predict':24,'num_ctx':512,'temperature':0.3},
                              'keep_alive':'1m'}).encode()
        req = urllib.request.Request(f'{OLLAMA_URL}/api/generate',data=payload,headers={'Content-Type':'application/json'})
        with local_http.open(req,timeout=12) as r:
            text = str(json.loads(r.read(65536)).get('response','')).strip()[:160]
        return {'response':text,'model':target_model}
    except (OSError,ValueError,TypeError):
        raise HTTPException(503,'Local model unavailable. Use the built-in coach.')
    finally:
        generation_lock.release()

app.mount('/',StaticFiles(directory=ROOT/'dist',html=True),name='frontend')
if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument('--make-admin',metavar='EMAIL')
    args=parser.parse_args()
    if args.make_admin:
        with db() as c:
            result=c.execute("UPDATE users SET role='admin' WHERE email=?",(args.make_admin.strip().lower(),))
            print('Admin role assigned.' if result.rowcount else 'No account found. Register in the app first.')
    else:
        import uvicorn
        uvicorn.run(app,host='127.0.0.1',port=8000)
