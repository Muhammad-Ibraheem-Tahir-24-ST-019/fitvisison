import os, sys, tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
os.environ['FITVISION_DB']=str(Path(tempfile.mkdtemp())/'test.db')
from fastapi.testclient import TestClient
import server

def register(client,email='student@example.test'):
    return client.post('/api/auth/register',json={'name':'Test Student','email':email,'password':'CorrectHorse42!'})

def test_full_journey_and_ownership():
    a,b=TestClient(server.app),TestClient(server.app)
    assert a.get('/api/health').json()['status']=='ok'
    assert a.get('/api/sessions').status_code==401
    r=register(a)
    assert r.status_code==201
    assert 'httponly' in r.headers['set-cookie'].lower()
    assert register(b).status_code==409
    assert register(b,'second@example.test').status_code==201
    workout={'id':'test-1','exercise':'squat','reps':10,'target':10,'duration':60,'source':'camera','tracking':85,'created_at':'2026-10-23T12:00:00Z'}
    assert a.post('/api/sessions',json=workout).status_code==201
    assert a.post('/api/sessions',json=workout).status_code==409
    assert len(a.get('/api/sessions').json())==1
    assert b.get('/api/sessions').json()==[]
    assert b.delete('/api/sessions/test-1').status_code==404
    assert a.get('/api/admin/overview').status_code==403
    with server.db() as c:
        c.execute("UPDATE users SET role='admin' WHERE email='student@example.test'")
    assert a.get('/api/admin/overview').json()['users']==2
    assert a.post('/api/sessions',json={**workout,'id':'invalid','reps':-1}).status_code==422
    assert a.delete('/api/sessions/test-1').status_code==200
    assert a.post('/api/auth/logout').status_code==200
    assert a.get('/api/auth/me').status_code==401
    assert a.post('/api/auth/login',json={'email':'student@example.test','password':'wrongpassword'}).status_code==401
    assert a.post('/api/auth/login',json={'email':'student@example.test','password':'CorrectHorse42!'}).status_code==200

def test_origin_and_content_type_guards():
    c=TestClient(server.app)
    assert c.post('/api/auth/logout',headers={'Origin':'https://hostile.example'}).status_code==403
    assert c.post('/api/auth/login',content='x',headers={'Content-Type':'text/plain'}).status_code==415
    assert c.post('/api/auth/login',content='x'*33000,headers={'Content-Type':'application/json'}).status_code==413
    assert c.get('/').status_code==200

def test_hashes_salted_and_rate_limits():
    a=server.password_hash('long-enough-password')
    b=server.password_hash('long-enough-password')
    assert a!=b
    assert server.password_matches('long-enough-password',a)
    assert not server.password_matches('different-password',a)
    c=TestClient(server.app)
    for _ in range(12):
        assert c.post('/api/auth/login',json={'email':'limit@example.test','password':'wrongpassword'}).status_code==401
    assert c.post('/api/auth/login',json={'email':'limit@example.test','password':'wrongpassword'}).status_code==429


def test_bundled_camera_assets():
    client = TestClient(server.app)
    paths = [
        '/vendor/mediapipe/vision_bundle.mjs',
        '/vendor/mediapipe/wasm/vision_wasm_internal.js',
        '/vendor/mediapipe/wasm/vision_wasm_internal.wasm',
        '/vendor/mediapipe/wasm/vision_wasm_nosimd_internal.js',
        '/vendor/mediapipe/wasm/vision_wasm_nosimd_internal.wasm',
        '/models/pose_landmarker_lite.task',
    ]
    for path in paths:
        response = client.get(path)
        assert response.status_code == 200, path
        assert len(response.content) > 10000, path
        if path.endswith('.wasm'):
            assert response.content[:4] == b'\x00asm'
            assert response.headers['content-type'].startswith('application/wasm')
    source = client.get('/app.js').text
    assert 'cdn.jsdelivr.net' not in source
    assert "./vendor/mediapipe/vision_bundle.mjs" in source
    assert "./models/pose_landmarker_lite.task" in source

def test_rep_data_persists():
    c=TestClient(server.app)
    assert register(c,'reps@example.test').status_code==201
    workout={'id':'detailed','exercise':'bicep_curl','reps':1,'target':10,'duration':5,'source':'camera','tracking':85,'created_at':'2026-10-23T12:00:00Z',
             'rep_details':[{'index':1,'min':65,'max':160,'seconds':2.2,'side':'left','cue':True}]}
    assert c.post('/api/sessions',json=workout).status_code==201
    assert c.get('/api/sessions').json()[0]['rep_details']==workout['rep_details']
    assert c.post('/api/sessions',json={**workout,'id':'invalid-rep','rep_details':[{'index':2,'min':65,'max':160,'seconds':2.2}]}).status_code==422

def test_hosted_local_services_disabled():
    old=server.LOCAL_COACH
    try:
        server.LOCAL_COACH=False
        c=TestClient(server.app,base_url='http://127.0.0.1:8000',client=('127.0.0.1',40000))
        assert c.get('/api/voice/status').status_code==404
        assert c.get('/api/ollama/status').status_code==404
        assert c.post('/api/voice/speak',json={'text':'test'}).status_code==404
        assert c.post('/api/ollama/coach',json={'exercise':'squat'}).status_code==404
    finally:
        server.LOCAL_COACH=old

def test_local_voice_and_model_origin_guard():
    old=server.LOCAL_COACH
    old_status=server.get_ollama_status
    old_voice=server.voice_backend
    try:
        server.LOCAL_COACH=True
        server.get_ollama_status=lambda: {'running':False,'models':[]}
        server.voice_backend=lambda: None
        c=TestClient(server.app,base_url='http://127.0.0.1:8000',client=('127.0.0.1',40000))
        assert c.get('/api/voice/status').json()=={'available':False}
        assert c.post('/api/voice/speak',json={'text':'test'}).status_code==403
        headers={'Origin':'http://127.0.0.1:8000'}
        assert c.post('/api/ollama/coach',json={'exercise':'squat'},headers=headers).status_code==503
        assert c.post('/api/ollama/coach',json={'exercise':'anything'},headers=headers).status_code==422
        assert c.post('/api/voice/speak',json={'text':'x'*241},headers=headers).status_code==422
        remote=TestClient(server.app,base_url='http://127.0.0.1:8000',client=('192.0.2.10',40000))
        assert remote.get('/api/voice/status').status_code==404
    finally:
        server.LOCAL_COACH=old
        server.get_ollama_status=old_status
        server.voice_backend=old_voice
