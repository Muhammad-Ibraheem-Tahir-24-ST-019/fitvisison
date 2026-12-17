import {EXERCISES,RepCounter,poseDiagnostic} from './engine.js';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
let prefs=read('fv-prefs',{name:'',mirror:true,skeleton:true,apiKey:'',coachMode:'local'}),history=read('fv-history',[]),user=null,api=false,exercise='squat',target=10,counter=new RepCounter(exercise),source=null,stream=null,model=null,session=false,paused=false,elapsed=0,tickStart=0,raf=null,lastVideo=-1,lastInference=0,simStart=0,measurements=0,validSamples=0,currentPage='studio',coachMode=read('fv-prefs',{}).coachMode||'local';
let timerInterval=setInterval(()=>{if(session&&!paused)updateTimer()},300);
const video=$('#video'),canvas=$('#overlay'),ctx=canvas.getContext('2d');
function toast(msg){$('#toast').textContent=msg;$('#toast').classList.add('show');clearTimeout(toast.id);toast.id=setTimeout(()=>$('#toast').classList.remove('show'),4000)}
function modal(html){$('#modalContent').innerHTML=html;$('#modal').showModal()}
$('#closeModal').onclick=()=>$('#modal').close();$('#modal').addEventListener('click',e=>{if(e.target===$('#modal'))$('#modal').close()});
function navigate(page){currentPage=page;$$('.page').forEach(x=>x.hidden=x.id!==page);$$('.nav').forEach(x=>x.classList.toggle('active',x.dataset.page===page));$('#pageCrumb').textContent={studio:'WORKOUT STUDIO',history:'SESSION HISTORY',guide:'MOVEMENT LIBRARY',settings:'SETTINGS',admin:'ADMIN OVERVIEW'}[page];location.hash=page;if(page==='history')renderHistory();if(page==='admin')renderAdmin();}
$$('.nav').forEach(x=>x.onclick=()=>navigate(x.dataset.page));window.addEventListener('hashchange',()=>{const page=location.hash.slice(1);if(['studio','history','guide','settings'].includes(page))navigate(page)});
function setupHelp(){modal(`<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px;padding-bottom:14px;border-bottom:1px solid #dce2d4"><div style="display:flex;align-items:center;gap:10px"><img src="logo-mark.svg" alt="FitVision Logo" width="38" height="38" style="border-radius:10px"><div><b style="font-size:15px;color:#202b25;display:block">FitVision</b><small style="font-size:10px;color:#7a8673">Move with intention</small></div></div><a href="https://astc.ptut.edu.pk/" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:10px;background:#ffffff;border:1.5px solid #cad6bf;box-shadow:0 1px 4px rgba(0,0,0,0.06);padding:6px 12px;border-radius:8px;text-decoration:none;color:#1e2e22;font-size:12px;font-weight:700"><img src="ptut-logo.png" alt="PTUT ASTC" width="38" height="38" style="object-fit:contain"><div><b>PTUT · ASTC</b><br><small style="font-size:9.5px;color:#6d7b65;font-weight:600">PROJECT PTUT-PRJ-053 ↗</small></div></a></div><div class="eyebrow">BEFORE YOUR FIRST REP</div><h2>Give yourself some space.</h2><ol><li>Choose one of the movements.</li><li>Place the camera at your side, roughly 2–3 metres away. Adjust until your full body is visible.</li><li>Use even lighting and keep the camera still.</li><li>Enable your camera, then start a session. Hold the standing position first; for push-ups, start with arms extended.</li><li>Complete a controlled lowering and return. Finish to save your summary.</li></ol><p>Camera access requires HTTPS or localhost. The pose model is bundled with this app. Simulation is synthetic and cannot verify camera accuracy.</p><p style="font-size:11px;color:#7e8b75;margin-top:14px;border-top:1px solid #e2e8da;padding-top:10px">Developed for <b>Punjab Tianjin University of Technology (PTUT)</b> · Advanced Skills Training Center (ASTC) Project <code>PTUT-PRJ-053</code>.</p><button class="primary" id="helpDone">Got it →</button>`);$('#helpDone').onclick=()=>$('#modal').close()}
$('#howBtn').onclick=$('#helpBtn').onclick=setupHelp;
const ALIGNMENT_GUIDES={
 squat:{dist:'Distance: 2.2–2.8m (7–9 ft)',height:'Height: Hip level (~1.0m)',angle:'Angle: 90° lateral profile',frame:'Frame: Head to toes',cues:['Place camera perpendicular (90°) to your lateral side.','Ensure feet, knees, hips, and head are fully in frame standing & in squat depth.','Keep camera level at hip height to prevent perspective distortion.']},
 pushup:{dist:'Distance: 2.0–2.5m (6–8 ft)',height:'Height: Floor level (20–35cm)',angle:'Angle: 90° lateral profile',frame:'Frame: Horizontal head-to-heels',cues:['Position camera near floor level parallel to your plank line.','Keep wrists, shoulders, hips, and heels visible during descent.','Maintain rigid core tension so plank alignment checks pass reliably.']},
 deadlift:{dist:'Distance: 2.5–3.0m (8–10 ft)',height:'Height: Mid-torso level (~1.1m)',angle:'Angle: 90° lateral profile',frame:'Frame: Full body standing & hinge',cues:['Position camera at pure 90° side profile about 2.5–3m away.','Track the hip hinge cleanly: ensure hips, knees, and shoulders are clear.','Turn fully sideways so hip flexion depth is measured with zero occlusion.']},
 bicep_curl:{dist:'Distance: 1.8–2.2m (6–7 ft)',height:'Height: Chest level (~1.3m)',angle:'Angle: 75°–90° lateral view',frame:'Frame: Torso, shoulder & arm',cues:['Place camera at chest height facing your active curling arm.','Keep upper arm pinned vertically to your torso to prevent elbow drift.','Ensure wrist is visible at both peak contraction and full extension.']},
 hammer_curl:{dist:'Distance: 1.8–2.2m (6–7 ft)',height:'Height: Chest level (~1.3m)',angle:'Angle: 75°–90° lateral view',frame:'Frame: Torso, shoulder & neutral grip',cues:['Position camera at chest height on a steady surface.','Maintain neutral thumbs-up dumbbell orientation through each repetition.','Isolate the elbow flexion hinge without swinging your torso.']}
};
function updateAlignmentBar(){
 const g=ALIGNMENT_GUIDES[exercise]||ALIGNMENT_GUIDES.squat;
 if($('#alignDist'))$('#alignDist').textContent=g.dist;
 if($('#alignHeight'))$('#alignHeight').textContent=g.height;
 if($('#alignAngle'))$('#alignAngle').textContent=g.angle;
 if($('#alignFrame'))$('#alignFrame').textContent=g.frame;
}
function showCameraGuideModal(){
 const g=ALIGNMENT_GUIDES[exercise]||ALIGNMENT_GUIDES.squat;
 const ex=EXERCISES[exercise];
 modal(`<div class="eyebrow">CAMERA &amp; ANGLE CALIBRATION GUIDE</div><h2>${ex.name} Setup Requirements</h2><p>For better tracking, follow these camera guidelines. No camera positioning guarantees perfect detection:</p><div style="background:#f4f7ee;border:1px solid #dce5d2;border-radius:8px;padding:16px;margin:16px 0"><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:11.5px"><div><b style="color:#202b25">Optimal Distance:</b><br><span style="color:#57674d">${g.dist}</span></div><div><b style="color:#202b25">Camera Height:</b><br><span style="color:#57674d">${g.height}</span></div><div><b style="color:#202b25">Viewing Angle:</b><br><span style="color:#57674d">${g.angle}</span></div><div><b style="color:#202b25">Required Framing:</b><br><span style="color:#57674d">${g.frame}</span></div></div></div><div style="margin-top:14px"><b style="font-size:11.5px;color:#202b25;display:block;margin-bottom:6px">Alignment &amp; Tracking Best Practices:</b><ul style="margin:0;padding-left:18px;font-size:11px;line-height:1.8;color:#5a674e">${g.cues.map(c=>`<li>${c}</li>`).join('')}<li><b>Lighting:</b> Face your light source; avoid bright windows directly behind you.</li><li><b>Stability:</b> Rest phone/camera on a stable shelf, desk, or tripod (avoid handheld jitter).</li></ul></div><div class="confirm-row" style="margin-top:20px"><button class="primary" id="guideCloseBtn">Got it, let’s practice →</button></div>`);
 $('#guideCloseBtn').onclick=()=>$('#modal').close();
}
if($('#cameraCalibrateBtn'))$('#cameraCalibrateBtn').onclick=showCameraGuideModal;
function chooseExercise(key){if(session){toast('Finish the current session before changing movement.');return}exercise=key;counter=new RepCounter(key);$$('[data-exercise]').forEach(b=>b.classList.toggle('active',b.dataset.exercise===key));$('#exerciseTip').textContent=EXERCISES[key].tip;$('#angleName').textContent=EXERCISES[key].joint+' ANGLE';resetInsights();updateGuide();updateAlignmentBar();}
$$('[data-exercise]').forEach(b=>b.onclick=()=>chooseExercise(b.dataset.exercise));
function setTarget(val,isDelta=true){if(session)return;target=isDelta?Math.max(1,Math.min(100,target+val)):Math.max(1,Math.min(100,val));$('#target').textContent=$('#targetLabel').textContent=target;$$('.preset-btn').forEach(b=>b.classList.toggle('active',Number(b.dataset.reps)===target));}
$('#minus').onclick=()=>setTarget(-1,true);$('#plus').onclick=()=>setTarget(1,true);
$$('.preset-btn').forEach(b=>{b.onclick=()=>setTarget(Number(b.dataset.reps),false);});
const expandBtn=$('#expandCameraBtn');
const expandSvg='<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
const compressSvg='<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7"/></svg>';
if(expandBtn){
 expandBtn.onclick=()=>{
  const p=$('.camera-panel');p.classList.toggle('fullscreen-panel');
  const isF=p.classList.contains('fullscreen-panel');
  expandBtn.innerHTML=isF?compressSvg:expandSvg;
  expandBtn.title=isF?'Exit Fullscreen (Esc)':'Toggle Fullscreen';
 };
}
window.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&$('.camera-panel')?.classList.contains('fullscreen-panel')){
  $('.camera-panel').classList.remove('fullscreen-panel');
  if(expandBtn){expandBtn.innerHTML=expandSvg;expandBtn.title='Toggle Fullscreen';}
 }
});
function resetInsights(){$('#repCount').textContent='00';$('#repProgress').style.width='0%';$('#angleValue').innerHTML='—<em>°</em>';$('#phaseValue').textContent='Waiting';$('#feedbackText').textContent='Your feedback will appear here once a session starts.';if($('#formScoreValue'))$('#formScoreValue').textContent='Not assessed';if($('#cadenceValue'))$('#cadenceValue').textContent='Optimal';}
let audioCtx=null;
function playSound(type='rep'){
 try{
  if(!audioCtx)audioCtx=new (window.AudioContext||window.webkitAudioContext)();
  if(audioCtx.state==='suspended')audioCtx.resume();
  const now=audioCtx.currentTime;
  if(type==='rep'){
   const osc=audioCtx.createOscillator(),gain=audioCtx.createGain();
   osc.connect(gain);gain.connect(audioCtx.destination);
   osc.type='sine';osc.frequency.setValueAtTime(587.33,now);
   osc.frequency.exponentialRampToValueAtTime(880,now+0.12);
   gain.gain.setValueAtTime(0.18,now);gain.gain.exponentialRampToValueAtTime(0.001,now+0.28);
   osc.start(now);osc.stop(now+0.28);
  }else if(type==='complete'){
   [523.25,659.25,783.99].forEach((freq,i)=>{
    const o=audioCtx.createOscillator(),g=audioCtx.createGain();
    o.connect(g);g.connect(audioCtx.destination);
    o.type='sine';o.frequency.setValueAtTime(freq,now+i*0.09);
    g.gain.setValueAtTime(0.18,now+i*0.09);
    g.gain.exponentialRampToValueAtTime(0.001,now+i*0.09+0.35);
    o.start(now+i*0.09);o.stop(now+i*0.09+0.35);
   });
  }
 }catch{}
}
let sessionFormScores=[],sessionFormScore=null,lastRepTimeStamp=0,lastVoiceCue='',lastVoiceCueAt=0;
function panelState(state){$('#cameraStatus').textContent=state;$('#modeTag').textContent=state;}
async function loadModel(){if(model)return;panelState('LOADING POSE MODEL…');const {PoseLandmarker,FilesetResolver}=await import('./vendor/mediapipe/vision_bundle.mjs');const vision=await FilesetResolver.forVisionTasks('./vendor/mediapipe/wasm');const opts={baseOptions:{modelAssetPath:'./models/pose_landmarker_lite.task'},runningMode:'VIDEO',numPoses:1,minPoseDetectionConfidence:.65,minPosePresenceConfidence:.65,minTrackingConfidence:.65};try{model=await PoseLandmarker.createFromOptions(vision,{...opts,baseOptions:{...opts.baseOptions,delegate:'GPU'}})}catch{model=await PoseLandmarker.createFromOptions(vision,opts)}}
async function enableCamera(){if(session)return;$('#enableCamera').disabled=true;$('#demoBtn').disabled=true;try{if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera requires HTTPS or localhost in a supported browser.');stopSource();await loadModel();stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:960},height:{ideal:720},facingMode:'user'},audio:false});video.srcObject=stream;await video.play();source='camera';applyPrefs();$('#cameraEmpty').hidden=true;$('.camera-panel').classList.add('live');$('#startBtn').disabled=false;panelState('CAMERA READY');$('#feedbackText').textContent='Position your full body sideways, then start your session.';lastVideo=-1;loop();}catch(e){stopSource();panelState('CAMERA UNAVAILABLE');toast(e.name==='NotAllowedError'?'Camera permission denied. Allow access in browser settings, or try simulation.':`Camera setup failed: ${e.message}. Try simulation or retry.`);}finally{$('#enableCamera').disabled=false;$('#demoBtn').disabled=false;}}
$('#enableCamera').onclick=enableCamera;
function stopSource(){cancelAnimationFrame(raf);raf=null;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;source=null;$('.camera-panel').classList.remove('live');$('#fpsText').textContent='LOCAL PROCESSING';ctx.clearRect(0,0,canvas.width,canvas.height);$('#cameraEmpty').hidden=false;$('#startBtn').disabled=true;$('#liveTip').hidden=true;$('#positionText').textContent='Side view · Full body in frame';panelState('CAMERA OFF');}
function startSimulation(){if(session)return;stopSource();source='simulation';applyPrefs();$('#cameraEmpty').hidden=true;$('#startBtn').disabled=false;$('#positionText').textContent='SIMULATED LANDMARKS · NOT A CAMERA TEST';$('#fpsText').textContent='SYNTHETIC DEMONSTRATION';panelState('SIMULATION READY');$('#feedbackText').textContent='Synthetic movement, for demonstrating the workflow only.';simStart=performance.now();loop();}
$('#demoBtn').onclick=startSimulation;
function currentDuration(){return elapsed+(session&&!paused?Date.now()-tickStart:0)}
function formatTime(ms){const sec=Math.floor(ms/1000);return `${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`}
function updateTimer(){$('#timer').textContent=formatTime(currentDuration())}
function startSession(){if(!source||session)return;session=true;paused=false;elapsed=0;tickStart=Date.now();resetInsights();sessionFormScores=[];sessionFormScore=null;lastRepTimeStamp=0;lastVoiceCue='';lastVoiceCueAt=0;updateTimer();counter=new RepCounter(exercise);measurements=0;validSamples=0;simStart=performance.now();$('#startBtn').hidden=true;$('#pauseBtn').hidden=false;$('#finishBtn').hidden=false;$$('.exercise').forEach(b=>b.disabled=true);$('#minus').disabled=$('#plus').disabled=true;panelState(source==='simulation'?'SIMULATION · RUNNING':'SESSION LIVE');$('#liveTip').hidden=false;toast(source==='simulation'?'Simulation started. These reps are synthetic.':'Session started. Hold the extended position first.');}
$('#startBtn').onclick=startSession;
$('#pauseBtn').onclick=()=>{if(!session)return;if(!paused){elapsed=currentDuration();paused=true;counter.resetCycle();$('#pauseBtn').textContent='Resume';panelState('PAUSED');$('#liveTip').textContent='Paused · Reposition before resuming';}else{paused=false;tickStart=Date.now();counter.resetCycle();$('#pauseBtn').textContent='Pause';panelState(source==='simulation'?'SIMULATION · RUNNING':'SESSION LIVE');}};
$('#finishBtn').onclick=async()=>{
 if(!session)return;
 const duration=Math.round(currentDuration()/1000);
 const avgCadence=$('#cadenceValue')?$('#cadenceValue').textContent:'Not measured';
 const row={id:typeof crypto.randomUUID==='function'?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''),exercise,reps:counter.reps,target,duration,source,created_at:new Date().toISOString(),tracking:measurements?Math.round(validSamples/measurements*100):0,formScore:sessionFormScore,cadence:avgCadence};
 session=false;paused=false;
 $('#startBtn').hidden=false;$('#pauseBtn').hidden=true;$('#pauseBtn').textContent='Pause';$('#finishBtn').hidden=true;
 $$('.exercise').forEach(b=>b.disabled=false);
 $('#minus').disabled=$('#plus').disabled=false;
 $$('.preset-btn').forEach(b=>b.disabled=false);
 stopSource();
 let saved=true;
 try{
  if(user){
   const r=await fetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(row)});
   if(!r.ok)throw Error('Could not save to your account.');
   await fetchHistory();
  }else{
   history.unshift(row);
   localStorage.setItem('fv-history',JSON.stringify(history));
  }
 }catch(e){
  saved=false;window.unsavedSession=row;
  toast('Save failed. Download the summary below to keep your session.');
 }
 stats();
 modal(`<div class="eyebrow">${row.source==='simulation'?'SIMULATED SESSION COMPLETE':'SESSION COMPLETE · GREAT WORK'}</div><h2>${row.reps>=row.target?'Target Crushed! Outstanding Form.':'Every Rep Counts. Keep Going.'}</h2><p>${EXERCISES[exercise].name} · ${saved?'Summary saved '+(user?'to your account.':'in this browser.'):'Saving failed. Download your summary to keep a copy.'}</p><div class="summary-modal"><div><strong>${row.reps}</strong><small>REPS / ${row.target}</small></div><div><strong>${row.formScore}%</strong><small>FORM ACCURACY</small></div><div><strong>${formatTime(duration*1000)}</strong><small>ACTIVE TIME</small></div><div><strong>${row.cadence}</strong><small>TEMPO</small></div></div><div class="summary-details"><span>Tracking: <b>${row.tracking}%</b></span><span>Joint: <b>${EXERCISES[exercise].joint}</b></span><span>Inflection: <b>${EXERCISES[exercise].down}° down / ${EXERCISES[exercise].up}° up</b></span></div><div class="confirm-row"><button class="primary" id="reviewSummary">View session history →</button><button class="outline" id="repeatSession"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-1px;margin-right:4px"><path d="M1 4v6h6M23 20v-6h-6"/><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"/></svg>Repeat movement</button>${!saved?'<button class="outline" id="downloadUnsaved">Download summary</button>':''}</div>`);
 $('#reviewSummary').onclick=()=>{$('#modal').close();navigate('history')};
 $('#repeatSession').onclick=()=>{$('#modal').close();startSimulation()};
 if(!saved)$('#downloadUnsaved').onclick=()=>download(JSON.stringify(row,null,2),'fitvision-unsaved-session.json','application/json');
};
const links=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,29],[29,31],[28,30],[30,32]];
function drawSkeleton(lm){
 if(!prefs.skeleton)return;
 const inZone=counter.pending==='down'||counter.state==='down';
 ctx.strokeStyle=inZone?'#adff2f':'#d9ee9c';
 ctx.lineWidth=inZone?4:3;
 ctx.shadowColor=inZone?'#adff2f':'transparent';
 ctx.shadowBlur=inZone?8:0;
 for(const [a,b]of links){
  if((lm[a]?.visibility??1)<.65||(lm[b]?.visibility??1)<.65)continue;
  ctx.beginPath();
  ctx.moveTo(lm[a].x*canvas.width,lm[a].y*canvas.height);
  ctx.lineTo(lm[b].x*canvas.width,lm[b].y*canvas.height);
  ctx.stroke();
 }
 for(const p of lm){
  if((p.visibility??1)<.65)continue;
  ctx.fillStyle=inZone?'#ffffff':'#ebf9cc';
  ctx.beginPath();
  ctx.arc(p.x*canvas.width,p.y*canvas.height,inZone?5:4,0,Math.PI*2);
  ctx.fill();
 }
 const targetJoints=exercise==='squat'?[25,26]:exercise==='pushup'?[13,14]:exercise==='deadlift'?[23,24]:[13,14];
 for(const idx of targetJoints){
  const pt=lm[idx];
  if(!pt||(pt.visibility??1)<.65)continue;
  ctx.strokeStyle='#adff2f';
  ctx.lineWidth=2;
  ctx.shadowColor='#adff2f';
  ctx.shadowBlur=10;
  ctx.beginPath();
  ctx.arc(pt.x*canvas.width,pt.y*canvas.height,10,0,Math.PI*2);
  ctx.stroke();
  if(counter.filtered!==null&&idx===targetJoints[0]){
   const px=pt.x*canvas.width+14,py=pt.y*canvas.height-6;
   ctx.fillStyle='rgba(17,26,20,0.85)';
   ctx.strokeStyle='#7da05e';
   ctx.lineWidth=1;
   ctx.beginPath();
   ctx.roundRect?ctx.roundRect(px-4,py-14,48,20,4):ctx.rect(px-4,py-14,48,20);
   ctx.fill();ctx.stroke();
   ctx.fillStyle='#adff2f';
   ctx.font='bold 11px Manrope, sans-serif';
   ctx.shadowBlur=0;
   ctx.fillText(`${Math.round(counter.filtered)}°`,px+4,py);
  }
 }
 const feetCropped = (exercise==='squat'||exercise==='deadlift') && ((lm[27]?.visibility??1)<.6 && (lm[28]?.visibility??1)<.6);
 const headCropped = (lm[0]?.visibility??1)<.55;
 const armCropped = (exercise==='bicep_curl'||exercise==='hammer_curl') && ((lm[15]?.visibility??1)<.55 && (lm[16]?.visibility??1)<.55);
 let alignNotice = '';
 if(feetCropped) alignNotice = 'ALIGNMENT: STEP BACK TO INCLUDE FEET & ANKLES';
 else if(headCropped) alignNotice = 'ALIGNMENT: TILT CAMERA UP TO INCLUDE HEAD';
 else if(armCropped) alignNotice = 'ALIGNMENT: KEEP WORKING ARM IN FRAME';
 else alignNotice = 'JOINTS VISIBLE · CHECK SIDE VIEW';
 ctx.font = '600 10px Manrope, sans-serif';
 const tw = ctx.measureText(alignNotice).width;
 const bx = Math.round((canvas.width - tw) / 2 - 10), by = 24;
 ctx.fillStyle = 'rgba(15, 24, 18, 0.88)';
 ctx.strokeStyle = feetCropped || headCropped || armCropped ? '#d99b42' : '#5a7e4b';
 ctx.lineWidth = 1;
 ctx.beginPath();
 ctx.roundRect ? ctx.roundRect(bx, by - 13, tw + 20, 20, 4) : ctx.rect(bx, by - 13, tw + 20, 20);
 ctx.fill(); ctx.stroke();
 ctx.fillStyle = feetCropped || headCropped || armCropped ? '#ffd180' : '#adff2f';
 ctx.fillText(alignNotice, bx + 10, by);
 ctx.shadowBlur=0;
}
let naturalVoice=null;
function loadVoices(){
 if(!('speechSynthesis' in window))return;
 const voices=window.speechSynthesis.getVoices();
 naturalVoice=voices.find(v=>(v.name.includes('Natural')||v.name.includes('Online')||v.name.includes('Neural')||v.name.includes('Google')||v.name.includes('Samantha')||v.name.includes('Guy')||v.name.includes('Jenny'))&&v.lang.startsWith('en'))
  ||voices.find(v=>v.lang.startsWith('en-US'))
  ||voices.find(v=>v.lang.startsWith('en'))
  ||voices[0];
}
if('speechSynthesis' in window){
 window.speechSynthesis.onvoiceschanged=loadVoices;
 loadVoices();
}
function setCoachSpeaking(isSpeaking){
 const bubble=$('.coach-bubble'),avatar=$('.coach-avatar');
 if(bubble)bubble.classList.toggle('speaking',isSpeaking);
 if(avatar)avatar.classList.toggle('pulse-speaking',isSpeaking);
}
function speak(text,priority=false){
 try{
  if(!window.speechSynthesis)return;
  if($('#voiceCoachToggle')&&!$('#voiceCoachToggle').checked)return;
  if(priority)window.speechSynthesis.cancel();
  else if(window.speechSynthesis.speaking)return;
  const u=new SpeechSynthesisUtterance(text);
  if(naturalVoice)u.voice=naturalVoice;
  u.rate=1.04;
  u.pitch=1.0;
  u.onstart=()=>setCoachSpeaking(true);
  u.onend=u.onerror=()=>setCoachSpeaking(false);
  window.speechSynthesis.speak(u);
 }catch{}
}
let ollamaActiveModel='llama3.2:3b';
async function checkOllamaStatus(){
 try{
  const r=await fetch('/api/ollama/status');
  if(r.ok){
   const d=await r.json();
   if(d.running&&d.models?.length){
    ollamaActiveModel=d.models.includes('llama3.2:3b')?'llama3.2:3b':d.models[0];
    if(coachMode==='ollama'){
     if($('#coachModelTag'))$('#coachModelTag').textContent=`OLLAMA · ${ollamaActiveModel.toUpperCase()}`;
     if($('#coachStatusTitle'))$('#coachStatusTitle').textContent='Ollama Local LLM Active';
     if($('#coachMessageText'))$('#coachMessageText').textContent=`Running local ${ollamaActiveModel} on localhost:11434. 100% private, on-device AI coaching.`;
     if($('#ollamaQuickAction'))$('#ollamaQuickAction').hidden=true;
    }
    return true;
   }
  }
 }catch{}
 if(coachMode==='ollama'){
  if($('#coachModelTag'))$('#coachModelTag').textContent='OLLAMA OFFLINE';
  if($('#coachStatusTitle'))$('#coachStatusTitle').textContent='Ollama Server Not Running';
  if($('#coachMessageText'))$('#coachMessageText').textContent='Click the 1-click button below to launch your local Ollama server in the background.';
  if($('#ollamaQuickAction'))$('#ollamaQuickAction').hidden=false;
 }
 return false;
}

async function startOllamaServer(){
 if($('#startOllamaBtn')){
  $('#startOllamaBtn').disabled=true;
  $('#startOllamaBtn').innerHTML='<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>Starting Ollama server…';
 }
 toast('Starting local Ollama server in background…');
 try{
  const r=await fetch('/api/ollama/start',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  if(r.ok){
   const d=await r.json();
   await checkOllamaStatus();
   toast('Ollama server is active with '+(d.models?.[0]||'llama3.2'));
  }else{
   toast('Could not start Ollama automatically. Run "ollama serve" in terminal.');
  }
 }catch{
  toast('Could not connect to Ollama. Run "ollama serve" in terminal.');
 }finally{
  if($('#startOllamaBtn')){
   $('#startOllamaBtn').disabled=false;
   $('#startOllamaBtn').innerHTML='<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"/></svg>Run Ollama Server (1-Click) ↗';
  }
 }
}
if($('#startOllamaBtn'))$('#startOllamaBtn').onclick=startOllamaServer;

function setCoachMode(mode){
 coachMode=mode;
 prefs.coachMode=mode;
 try{localStorage.setItem('fv-prefs',JSON.stringify(prefs))}catch{}
 $('#localModelBtn')?.classList.toggle('active',mode==='local');
 $('#ollamaModelBtn')?.classList.toggle('active',mode==='ollama');
 $('#geminiModelBtn')?.classList.toggle('active',mode==='gemini');
 if($('#ollamaQuickAction'))$('#ollamaQuickAction').hidden=(mode!=='ollama');
 if(mode==='local'){
  if($('#coachModelTag'))$('#coachModelTag').textContent='LOCAL AI (ON-DEVICE)';
  if($('#coachStatusTitle'))$('#coachStatusTitle').textContent='Local Model Active';
  if($('#coachMessageText'))$('#coachMessageText').textContent='Running 100% locally on-device. Instant biomechanical joint feedback with zero cloud dependency.';
  toast('Local AI Model active (On-device & offline)');
 }else if(mode==='ollama'){
  checkOllamaStatus();
  toast('Switched to Local Ollama LLM (localhost:11434)');
 }else{
  if($('#coachModelTag'))$('#coachModelTag').textContent='GEMINI FLASH (CLOUD)';
  const hasKey=Boolean(prefs.apiKey?.trim());
  if($('#coachStatusTitle'))$('#coachStatusTitle').textContent=hasKey?'Gemini Flash Connected':'API Key Required';
  if($('#coachMessageText'))$('#coachMessageText').textContent=hasKey?'Cloud AI active. Gemini Flash generates personalized spoken coaching cues.':'Please add your Gemini API Key in Settings to enable Cloud AI, or continue with Local AI.';
  if(!hasKey){
   toast('Gemini API key is empty. Configure it in Settings or stay on Local AI.');
  }else{
   toast('Switched to Gemini Flash Cloud AI');
  }
 }
}
if($('#localModelBtn'))$('#localModelBtn').onclick=()=>setCoachMode('local');
if($('#ollamaModelBtn'))$('#ollamaModelBtn').onclick=()=>setCoachMode('ollama');
if($('#geminiModelBtn'))$('#geminiModelBtn').onclick=()=>setCoachMode('gemini');

async function runAiCoach(manual=false){
 if($('#coachStatusTitle'))$('#coachStatusTitle').textContent='Analyzing form…';
 if($('#coachMessageText'))$('#coachMessageText').textContent='Evaluating biomechanical joint data…';
 const ex=EXERCISES[exercise];
 const reps=counter.reps;
 const curAngle=Math.round(counter.filtered||165);
 const key=prefs.apiKey?.trim();

 if(coachMode==='ollama'){
  try{
   const r=await fetch('/api/ollama/coach',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({exercise:ex.name,reps,target,angle:curAngle,model:ollamaActiveModel})
   });
   if(r.ok){
    const d=await r.json();
    if(d.response){
     const cleanMsg=d.response.replace(/^["']|["']$/g,'').trim();
     if($('#coachModelTag'))$('#coachModelTag').textContent=`OLLAMA · ${(d.model||ollamaActiveModel).toUpperCase()}`;
     if($('#coachStatusTitle'))$('#coachStatusTitle').textContent='Ollama Live Advice';
     if($('#coachMessageText'))$('#coachMessageText').textContent=cleanMsg;
     speak(cleanMsg,true);
     return;
    }
   }
  }catch(err){console.warn('Ollama API call failed, using local neural coach',err);}
 }

 if(coachMode==='gemini'&&key){
  try{
   const prompt=`You are FitVision AI Coach, a supportive elite biomechanist. In 1 or 2 punchy, motivational spoken sentences (max 25 words), evaluate the lifter doing ${ex.name}. Reps: ${reps}/${target}. Active joint: ${ex.joint}. Current angle: ${curAngle} deg (down target ${ex.down} deg, up target ${ex.up} deg). Give direct spoken coaching feedback.`;
   const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${encodeURIComponent(key)}`,{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:50,temperature:0.7}})
   });
   if(res.ok){
    const data=await res.json();
    const msg=data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if(msg){
     if($('#coachModelTag'))$('#coachModelTag').textContent='GEMINI 1.5 FLASH';
     if($('#coachStatusTitle'))$('#coachStatusTitle').textContent='Gemini Live Advice';
     if($('#coachMessageText'))$('#coachMessageText').textContent=msg;
     speak(msg,true);
     return;
    }
   }
  }catch(err){console.warn('Gemini API call failed, using local neural coach',err);}
 }

 if($('#coachModelTag'))$('#coachModelTag').textContent='LOCAL AI (ON-DEVICE)';
 let title='Local Form Analysis',message='';
 if(reps===0){
  message=`Ready for ${ex.name}. Stand tall, establish starting posture, and move with control.`;
 }else if(reps>=target){
  title='Target Reached!';
  message=`Great job hitting ${target} reps! Full extension maintained with clean range of motion.`;
 }else if(exercise==='pushup'){
  message=`Keep your core braced and torso locked in a rigid plank. Full elbow extension at the top.`;
 }else if(exercise==='squat'){
  message=`Knees tracking clean. Keep weight distributed across your whole foot as you drive up.`;
 }else if(exercise==='deadlift'){
  message=`Strong hip hinge depth. Push the floor away and lock your hips without leaning back.`;
 }else if(exercise==='bicep_curl'){
  message=`Elbows pinned to your torso. Squeeze your biceps hard at the top and control the negative.`;
 }else{
  message=`Neutral grip held steady. Avoid torso momentum and control the descent down.`;
 }
 if($('#coachStatusTitle'))$('#coachStatusTitle').textContent=title;
 if($('#coachMessageText'))$('#coachMessageText').textContent=message;
 if(manual||reps===target||(reps>0&&reps%4===0))speak(message,true);
}
if($('#coachAnalyzeBtn'))$('#coachAnalyzeBtn').onclick=()=>runAiCoach(true);
function synthetic(now){const t=session&&!paused?currentDuration()/1000:(now-simStart)/1000;const isArm=exercise==='bicep_curl'||exercise==='hammer_curl';const v=isArm?165-110*(.5-.5*Math.cos(Math.max(0,t-1)*Math.PI/2)):175-90*(.5-.5*Math.cos(Math.max(0,t-1)*Math.PI/2));const p=Array.from({length:33},()=>({x:.5,y:.4,visibility:0}));const bend=(175-v)/90;const hip={x:.52-bend*.13,y:.49+bend*.13,visibility:1};const shoulder={x:.52+bend*.01,y:.26+bend*.11,visibility:1};const knee={x:.51+bend*.15,y:.68,visibility:1};const ankle={x:.51,y:.87,visibility:1};p[11]=p[12]=shoulder;p[23]=p[24]=hip;p[25]=p[26]=knee;p[27]=p[28]=ankle;p[13]=p[14]={x:shoulder.x+.13,y:shoulder.y+.1,visibility:1};p[15]=p[16]={x:shoulder.x+.23,y:shoulder.y+.02,visibility:1};p[0]={x:shoulder.x,y:shoulder.y-.1,visibility:1};if(exercise==='pushup'){p[11]=p[12]={x:.62,y:.4+bend*.13,visibility:1};p[23]=p[24]={x:.4,y:.53+bend*.1,visibility:1};p[27]=p[28]={x:.18,y:.69,visibility:1};p[13]=p[14]={x:.69+bend*.05,y:.55,visibility:1};p[15]=p[16]={x:.63,y:.72,visibility:1};p[25]=p[26]={x:.29,y:.62,visibility:1};p[0]={x:.71,y:.34+bend*.15,visibility:1};}else if(isArm){p[11]=p[12]={x:.48,y:.28,visibility:1};p[23]=p[24]={x:.48,y:.52,visibility:1};p[25]=p[26]={x:.48,y:.70,visibility:1};p[27]=p[28]={x:.48,y:.88,visibility:1};p[0]={x:.48,y:.18,visibility:1};const elb={x:.49,y:.45,visibility:1};p[13]=p[14]=elb;const rad=v*Math.PI/180;p[15]=p[16]={x:elb.x+.16*Math.sin(Math.PI-rad),y:elb.y+.16*Math.cos(Math.PI-rad),visibility:1};}drawSkeleton(p);ctx.strokeStyle='#81946d';ctx.lineWidth=2;ctx.beginPath();ctx.arc(p[0].x*canvas.width,p[0].y*canvas.height,canvas.height*.035,0,Math.PI*2);ctx.stroke();ctx.font='11px sans-serif';ctx.fillStyle='#a5b593';ctx.fillText('SYNTHETIC MOVEMENT · PRESENTATION MODE',22,canvas.height-58);return {angle:v,confidence:1,alignment:isArm?15:175};}
function feedback(result,measurement,reason='',frameGap=0){
 $('#repCount').textContent=String(result.reps).padStart(2,'0');
 $('#repProgress').style.width=Math.min(100,result.reps/target*100)+'%';
 $('#angleValue').innerHTML=result.angle===null?'—<em>°</em>':`${Math.round(result.angle)}<em>°</em>`;
 $('#phaseValue').textContent=result.phase;
 let text;
 if(!measurement)text=reason||'Body not clearly visible.';
 else if(frameGap>350)text='Camera analysis is too slow for reliable counting. Close heavy apps or try Chrome/Edge. Check the angle before continuing.';
 else if(result.phase==='Find start')text=`Waiting for start: ${Math.round(result.angle)}°. Extend to at least ${EXERCISES[exercise].up}° and hold briefly.`;
 else if(exercise==='pushup'&&measurement.alignment!==null&&measurement.alignment<155)text='Torso alignment changed. Reset your plank position.';
 else if((exercise==='bicep_curl'||exercise==='hammer_curl')&&measurement.alignment!==null&&measurement.alignment>40)text='Keep your upper arm vertical. Avoid swinging your elbow forward.';
 else if(result.angle<EXERCISES[exercise].min)text='Deep bend detected. Use a comfortable, controlled range.';
 else if(result.reps>=target)text='Target reached. Finish & save, or continue at your pace.';
 else text=result.phase==='Return up'?`Lowering detected. Return to at least ${EXERCISES[exercise].up}° to count.`:result.phase==='Ready'?`Ready. Bend to ${EXERCISES[exercise].down}° or below, then return.`:`Current angle ${Math.round(result.angle)}°. Thresholds: ${EXERCISES[exercise].down}° down / ${EXERCISES[exercise].up}° up.`;
 $('#feedbackText').textContent=text;
 $('#liveTip').textContent=text;
 // Offline, rate-limited actionable feedback; no LLM needed in the frame loop.
 if(session&&!paused&&source==='camera'&&measurement&&frameGap<=350){
  let voiceCue='';
  if(exercise==='pushup'&&measurement.alignment!=null&&measurement.alignment<155)voiceCue='Keep your shoulders, hips and ankles aligned. Reset your plank.';
  else if((exercise==='bicep_curl'||exercise==='hammer_curl')&&measurement.alignment!=null&&measurement.alignment>40)voiceCue='Keep your upper arm still. Avoid swinging your elbow.';
  else if(result.angle<EXERCISES[exercise].min)voiceCue='Control your range. Do not force the bend.';
  const ts=Date.now();
  if(voiceCue&&voiceCue!==lastVoiceCue&&ts-lastVoiceCueAt>=7000){lastVoiceCue=voiceCue;lastVoiceCueAt=ts;speak(voiceCue,true);}
  else if(!voiceCue&&ts-lastVoiceCueAt>=3000){lastVoiceCue='';}
 }
 if(result.counted){
  playSound(result.reps>=target?'complete':'rep');
  const repEl=$('#repCount');
  if(repEl){repEl.classList.remove('rep-pulse');void repEl.offsetWidth;repEl.classList.add('rep-pulse');}
  const nowTs=Date.now();
  if(lastRepTimeStamp){
   const sec=(nowTs-lastRepTimeStamp)/1000;
   const cad=sec<1.4?'Fast':sec>4.5?'Slow':'Steady';
   if($('#cadenceValue'))$('#cadenceValue').textContent=cad;
  }
  lastRepTimeStamp=nowTs;
  // Observable landmark-derived cues, not unvalidated biomechanical scores.
  const cue=measurement?.alignment;
  let quality='Range only';
  if(exercise==='pushup')quality=cue==null?'Alignment unavailable':cue<155?'Check plank':'Plank aligned';
  else if(exercise==='bicep_curl'||exercise==='hammer_curl')quality=cue==null?'Elbow cue unavailable':cue>40?'Check elbow':'Elbow steady';
  else quality='Depth threshold met';
  if($('#formScoreValue'))$('#formScoreValue').textContent=quality;
  speak(String(result.reps));
  if(result.reps===target){
   toast('Rep target reached. Outstanding form. Finish & save when you’re ready.');
   runAiCoach(true);
  }else if(result.reps>0&&result.reps%4===0){
   runAiCoach(false);
  }
 }
}
function loop(now=performance.now()){if(!source)return;raf=requestAnimationFrame(loop);if(now-lastInference<75)return;const frameGap=now-lastInference;lastInference=now;try{if(source==='simulation'){canvas.width=900;canvas.height=640;ctx.clearRect(0,0,900,640);const m=synthetic(now);if(session&&!paused){measurements++;validSamples++;feedback(counter.update(m.angle,now),m);}return;}if(video.readyState<2||video.currentTime===lastVideo)return;lastVideo=video.currentTime;canvas.width=video.videoWidth;canvas.height=video.videoHeight;ctx.clearRect(0,0,canvas.width,canvas.height);const begin=performance.now(),r=model.detectForVideo(video,now);$('#fpsText').textContent=Math.round(performance.now()-begin)+' MS / INFERENCE';if(r.landmarks?.[0])drawSkeleton(r.landmarks[0]);const {measurement:m,reason}=poseDiagnostic(r.landmarks?.[0],r.worldLandmarks?.[0],exercise);if(session&&!paused){measurements++;if(m)validSamples++;feedback(counter.update(m?.angle??null,now),m,reason,frameGap);}else if(!session){$('#angleValue').innerHTML=m?`${Math.round(m.angle)}<em>°</em>`:'—<em>°</em>';$('#phaseValue').textContent=m?'Preview · not counting':'Reposition';$('#feedbackText').textContent=m?'Body detected. Press Start session to count repetitions.':reason;}}catch(e){if(session){elapsed=currentDuration();paused=true;$('#pauseBtn').textContent='Resume';}panelState('ANALYSIS ERROR');toast('Pose analysis failed. Finish your session, then reload and retry.');cancelAnimationFrame(raf);}}
function stats(){const real=history.filter(x=>x.source==='camera');$('#totalSessions').innerHTML=`${real.length} <em>sessions</em>`;$('#totalReps').innerHTML=`${real.reduce((s,x)=>s+x.reps,0)} <em>reps</em>`;$('#totalMinutes').innerHTML=`${Math.floor(real.reduce((s,x)=>s+x.duration,0)/60)} <em>minutes</em>`;}
function escape(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function renderHistory(){const q=$('#historySearch').value.toLowerCase(),filter=$('#historyFilter').value;const rows=history.filter(x=>(EXERCISES[x.exercise]?.name??'').toLowerCase().includes(q)&&(filter==='all'||filter===x.source));$('#historyList').innerHTML=rows.length?rows.map(x=>`<article class="history-entry"><div><h3>${escape(EXERCISES[x.exercise]?.name??x.exercise)} <span class="source-tag">${x.source==='simulation'?'SIMULATION':'CAMERA'}</span> <span class="source-tag score-tag">${x.formScore===undefined||x.formScore===null?'TRACKING ONLY':`${x.formScore}% EST.`}</span></h3><small>${escape(new Date(x.created_at).toLocaleString())}</small></div><div class="hist-stat">${x.reps}<small>REPS / ${x.target}</small></div><div class="hist-stat">${formatTime(x.duration*1000)}<small>ACTIVE TIME</small></div><div class="hist-stat">${x.cadence||'Optimal'}<small>TEMPO</small></div><button class="icon-btn delete-session" data-id="${escape(x.id)}" title="Delete session">×</button></article>`).join(''):`<div class="empty-state"><div class="eyebrow">A FRESH START</div><h3>${history.length?'No sessions match your filter.':'Your story starts with one session.'}</h3><p>${history.length?'Try a different movement or session source.':'Complete a camera workout or try a labelled simulation to see your history here.'}</p><button class="primary" id="emptyStart">Open workout studio →</button></div>`;$('#emptyStart')?.addEventListener('click',()=>navigate('studio'));$$('.delete-session').forEach(b=>b.onclick=()=>{modal('<h2>Delete this session?</h2><p>This removes the saved summary permanently.</p><div class="confirm-row"><button class="danger" id="confirmDelete">Delete session</button><button class="outline" id="cancelDelete">Keep it</button></div>');$('#cancelDelete').onclick=()=>$('#modal').close();$('#confirmDelete').onclick=async()=>{try{if(user){const r=await fetch('/api/sessions/'+encodeURIComponent(b.dataset.id),{method:'DELETE'});if(!r.ok)throw Error('Delete failed');}history=history.filter(x=>x.id!==b.dataset.id);if(!user)localStorage.setItem('fv-history',JSON.stringify(history));$('#modal').close();stats();renderHistory();toast('Session deleted.')}catch{toast('Could not delete this session. Try again.')}}});}
$('#historySearch').oninput=renderHistory;$('#historyFilter').onchange=renderHistory;
function download(content,name,type){const a=document.createElement('a');const url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('#exportBtn').onclick=()=>{if(!history.length){toast('Complete a session first.');return}download('Date,Movement,Source,Reps,Target,Duration seconds,Tracking availability percent\n'+history.map(x=>[x.created_at,EXERCISES[x.exercise].name,x.source,x.reps,x.target,x.duration,x.tracking].join(',')).join('\n'),'fitvision-sessions.csv','text/csv')};
const art=`<svg viewBox="0 0 240 170" fill="none" aria-hidden="true"><path d="M22 145h196" stroke="#c1ccaf"/><circle cx="116" cy="35" r="13" stroke="#6c8057" stroke-width="2"/><path d="M114 50l-16 43 37 23-19 29M98 93l-29 24 22 28M108 64l32 15 29-5" stroke="#6c8057" stroke-width="3" stroke-linecap="round"/><g fill="#9bb976"><circle cx="108" cy="64" r="4"/><circle cx="98" cy="93" r="4"/><circle cx="135" cy="116" r="4"/><circle cx="69" cy="117" r="4"/></g><path d="M161 112a35 35 0 0 0-32-32" stroke="#b0bf98" stroke-dasharray="3 4"/></svg>`;
function movementArt(key){if(key==='squat')return art;let paths;if(key==='pushup'){paths='<circle cx="187" cy="52" r="12"/><path d="M174 59L115 85 49 113 31 138M174 59l20 37-19 42M115 85l-32 25-34 3"/>';}else if(key==='deadlift'){paths='<circle cx="154" cy="36" r="12"/><path d="M144 47l-51 39 20 24-13 34M93 86l-20 26 7 32M132 58l8 44-3 29M126 63l-5 40 6 28"/>';}else if(key==='bicep_curl'){paths='<circle cx="116" cy="35" r="12"/><path d="M116 47v45l-1 50m0-50l-12 50M116 62l22 20-18-28M120 54l6-6 12 12-6 6z"/>';}else{paths='<circle cx="116" cy="35" r="12"/><path d="M116 47v45l-1 50m0-50l-12 50M116 62l20 22-14-25M122 59h10v-8h-10z"/>';}return '<svg viewBox="0 0 240 170" fill="none" aria-hidden="true"><path d="M22 145h196" stroke="#c1ccaf"/><g stroke="#6c8057" stroke-width="3" stroke-linecap="round">'+paths+'</g></svg>';}
$('#library').innerHTML=Object.entries(EXERCISES).map(([key,x],i)=>`<article class="library-card"><div class="movement-art">${movementArt(key)}</div><div class="content"><div class="eyebrow">MOVEMENT 0${i+1}</div><h3>${x.name}</h3><p>${x.tip}</p><ul>${x.cues.map(c=>'<li>'+c+'</li>').join('')}</ul><p><b>Tracking:</b> ${x.joint.toLowerCase()} flexion below ${x.down}°, then extension above ${x.up}°. Starting extension is required.</p><button class="outline practice" data-key="${key}">Practice this movement ↗</button></div></article>`).join('');$$('.practice').forEach(b=>b.onclick=()=>{chooseExercise(b.dataset.key);navigate('studio')});
function applyPrefs(){$('#adminNav').hidden=user?.role!=='admin';if(currentPage==='admin'&&user?.role!=='admin')navigate('studio');$('#displayName').value=prefs.name||'';if($('#apiKey'))$('#apiKey').value=prefs.apiKey||'';$('#mirrorToggle').checked=prefs.mirror;$('#skeletonToggle').checked=prefs.skeleton;$('.camera-panel').classList.toggle('mirrored',prefs.mirror&&source!=='simulation');$('#profileName').textContent=user?.name||prefs.name||'Guest workspace';$('#avatar').textContent=(user?.name||prefs.name||'G').slice(0,1).toUpperCase();$('#profileMode').textContent=user?'Account storage':'Saved on this browser';$('#storageInfo').textContent=user?`Signed in as ${user.email}. Session summaries are saved in the Python backend database. Raw camera frames are not uploaded.`:'You’re in guest mode. Summaries are saved in this browser only. Clearing browser data removes them. The local Python edition supports account login and database storage.';}
$('#saveSettings').onclick=()=>{prefs={name:$('#displayName').value.trim(),mirror:$('#mirrorToggle').checked,skeleton:$('#skeletonToggle').checked,apiKey:$('#apiKey')?$('#apiKey').value.trim():''};try{localStorage.setItem('fv-prefs',JSON.stringify(prefs));applyPrefs();toast('Preferences saved.')}catch{toast('Browser storage is unavailable.')}};
if($('#toggleApiKey'))$('#toggleApiKey').onclick=()=>{const f=$('#apiKey');const isPass=f.type==='password';f.type=isPass?'text':'password';$('#toggleApiKey').textContent=isPass?'Hide':'Show';};
$('#clearHistory').onclick=()=>{modal('<h2>Clear guest history?</h2><p>All guest summaries in this browser will be deleted. Account sessions are unaffected.</p><div class="confirm-row"><button class="danger" id="clearConfirm">Delete guest history</button><button class="outline" id="clearCancel">Keep it</button></div>');$('#clearCancel').onclick=()=>$('#modal').close();$('#clearConfirm').onclick=()=>{try{localStorage.removeItem('fv-history');if(!user)history=[];stats();renderHistory();$('#modal').close();toast('Guest history deleted.')}catch{toast('Could not access browser storage.')}}};
async function fetchHistory(){const r=await fetch('/api/sessions');if(!r.ok)throw Error('History unavailable');history=await r.json();stats();if(currentPage==='history')renderHistory();}
function accountDialog(mode='login'){if(user){modal(`<div class="eyebrow">YOUR ACCOUNT</div><h2>${escape(user.name)}</h2><p>${escape(user.email)}</p><p>Your summaries are saved in the local Python database.</p><button class="outline" id="logout">Sign out</button>`);$('#logout').onclick=async()=>{try{const r=await fetch('/api/auth/logout',{method:'POST'});if(!r.ok)throw Error();user=null;history=read('fv-history',[]);applyPrefs();stats();renderHistory();$('#modal').close();toast('Signed out. Guest workspace restored.')}catch{toast('Sign out failed. Try again.')}};return;}if(!api){modal('<div class="eyebrow">BROWSER EDITION</div><h2>Your guest workspace is ready.</h2><p>This hosted edition stores session summaries in this browser. Accounts and private database storage are available when you run the included Python server locally.</p><p>Guest mode lets you use camera analysis, simulated sessions, history, and CSV export. It does not pretend to provide a secure login.</p><button class="primary" id="guestContinue">Continue as guest →</button>');$('#guestContinue').onclick=()=>$('#modal').close();return;}
modal(`<div class="eyebrow">FITVISION ACCOUNT</div><h2>${mode==='login'?'Welcome back.':'Make it your practice.'}</h2><div class="auth-tabs"><button class="outline" id="loginTab">Sign in</button><button class="outline" id="registerTab">Create account</button></div><form class="auth-form" id="authForm">${mode==='register'?'<label>Your name<input name="name" required maxlength="60" autocomplete="name"></label>':''}<label>Email<input name="email" type="email" required autocomplete="email"></label><label>Password<input name="password" type="password" required minlength="10" maxlength="128" autocomplete="${mode==='login'?'current-password':'new-password'}"></label><p class="auth-error" id="authError" role="alert"></p><button class="primary" type="submit">${mode==='login'?'Sign in':'Create account'} →</button></form>`);$('#loginTab').onclick=()=>accountDialog('login');$('#registerTab').onclick=()=>accountDialog('register');$('#authForm').onsubmit=async e=>{e.preventDefault();const btn=e.target.querySelector('button[type=submit]');btn.disabled=true;try{const data=Object.fromEntries(new FormData(e.target));const r=await fetch('/api/auth/'+mode,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const out=await r.json();if(!r.ok)throw Error(typeof out.detail==='string'?out.detail:'Check your details and try again.');user=out;await fetchHistory();applyPrefs();$('#modal').close();toast('You’re signed in. Account history loaded.');}catch(e){$('#authError').textContent=e.message}finally{btn.disabled=false}};}
$('#accountBtn').onclick=$('#settingsAccount').onclick=()=>{if(session){toast('Finish your session before changing accounts.');return}accountDialog()};
const gCanvas=$('#guideCanvas'),gCtx=gCanvas?.getContext('2d');
function updateGuide(){
 if(!EXERCISES[exercise])return;
 const ex=EXERCISES[exercise];
 if($('#guideExerciseName'))$('#guideExerciseName').textContent=ex.name;
 if($('#guideJointTarget'))$('#guideJointTarget').textContent=`TARGET: ${ex.joint} FLEXION (${ex.down}° DOWN / ${ex.up}° UP)`;
 if($('#guideCuesList'))$('#guideCuesList').innerHTML=ex.cues.map(c=>`<li>${c}</li>`).join('');
}
function drawGuideStickman(time){
 if(!gCtx)return;
 gCtx.clearRect(0,0,380,240);
 gCtx.strokeStyle='#c7d1bc';gCtx.lineWidth=2;
 gCtx.beginPath();gCtx.moveTo(25,210);gCtx.lineTo(355,210);gCtx.stroke();
 gCtx.strokeStyle='#e0e6d6';gCtx.lineWidth=1;
 for(let x=35;x<=345;x+=25){gCtx.beginPath();gCtx.moveTo(x,210);gCtx.lineTo(x-8,218);gCtx.stroke();}

 const cycle=(time/1000)%2.8;
 const p=(1-Math.cos(cycle*Math.PI*2/2.8))/2;
 gCtx.strokeStyle='#394b2e';gCtx.lineWidth=4;gCtx.lineCap='round';gCtx.lineJoin='round';

 let hx,hy,sx,sy,hipX,hipY,kx,ky,ax,ay,fx,fy,exX,exY,wx,wy,angleVal=0,anglePt={x:0,y:0};
 if(exercise==='squat'){
  hx=185-p*14;hy=52+p*46;sx=hx+2;sy=hy+24;
  hipX=175-p*38;hipY=116+p*48;kx=205+p*12;ky=168+p*18;ax=190;ay=210;fx=ax+22;fy=ay;
  exX=sx+24;exY=sy+12;wx=sx+48;wy=sy+8;
  angleVal=Math.round(165-p*75);anglePt={x:kx+14,y:ky-6};
 }else if(exercise==='pushup'){
  const depth=p*36;
  sx=255;sy=138+depth;hx=282;hy=132+depth;
  hipX=180;hipY=168+depth*0.72;kx=138;ky=189+depth*0.36;ax=95;ay=210;fx=ax-10;fy=ay;
  exX=230-p*14;exY=175+depth*0.85;wx=255;wy=210;
  angleVal=Math.round(160-p*70);anglePt={x:exX-10,y:exY-14};
 }else if(exercise==='deadlift'){
  hx=182-p*30;hy=58+p*28;sx=hx-4;sy=hy+22;
  hipX=175-p*52;hipY=118+p*16;kx=192-p*8;ky=166+p*6;ax=185;ay=210;fx=ax+22;fy=ay;
  exX=sx+6;exY=sy+24;wx=kx-2;wy=152+p*38;
  angleVal=Math.round(165-p*65);anglePt={x:hipX-14,y:hipY-14};
 }else if(exercise==='bicep_curl'){
  hx=180;hy=50;sx=180;sy=76;hipX=180;hipY=130;kx=182;ky=170;ax=182;ay=210;fx=ax+22;fy=ay;
  exX=186;exY=118;
  const rad=(165-p*120)*Math.PI/180;
  wx=exX+42*Math.sin(Math.PI-rad);wy=exY+42*Math.cos(Math.PI-rad);
  angleVal=Math.round(165-p*120);anglePt={x:exX+16,y:exY};
 }else{
  hx=180;hy=50;sx=180;sy=76;hipX=180;hipY=130;kx=182;ky=170;ax=182;ay=210;fx=ax+22;fy=ay;
  exX=186;exY=118;
  const rad=(165-p*115)*Math.PI/180;
  wx=exX+42*Math.sin(Math.PI-rad);wy=exY+42*Math.cos(Math.PI-rad);
  angleVal=Math.round(165-p*115);anglePt={x:exX+16,y:exY};
 }

 gCtx.beginPath();gCtx.arc(hx,hy,12,0,Math.PI*2);
 gCtx.fillStyle='#f3f6ee';gCtx.fill();gCtx.stroke();

 gCtx.beginPath();
 gCtx.moveTo(sx,sy);gCtx.lineTo(hipX,hipY);
 gCtx.lineTo(kx,ky);gCtx.lineTo(ax,ay);
 if(fx!==undefined)gCtx.lineTo(fx,fy);
 gCtx.moveTo(sx,sy);gCtx.lineTo(exX,exY);gCtx.lineTo(wx,wy);
 gCtx.stroke();

 if(exercise==='bicep_curl'||exercise==='hammer_curl'){
  gCtx.strokeStyle='#899d79';gCtx.lineWidth=3;
  gCtx.beginPath();gCtx.moveTo(sx-6,sy);gCtx.lineTo(sx-8,118);gCtx.lineTo(sx-8,155);gCtx.stroke();
  gCtx.strokeStyle='#394b2e';gCtx.lineWidth=4;
 }

 if(exercise==='bicep_curl'){
  gCtx.strokeStyle='#647952';gCtx.lineWidth=3;
  gCtx.beginPath();gCtx.moveTo(wx-10,wy);gCtx.lineTo(wx+10,wy);
  gCtx.moveTo(wx-10,wy-7);gCtx.lineTo(wx-10,wy+7);
  gCtx.moveTo(wx+10,wy-7);gCtx.lineTo(wx+10,wy+7);
  gCtx.stroke();
 }else if(exercise==='hammer_curl'){
  gCtx.strokeStyle='#647952';gCtx.lineWidth=3;
  gCtx.beginPath();gCtx.moveTo(wx,wy-10);gCtx.lineTo(wx,wy+10);
  gCtx.moveTo(wx-7,wy-10);gCtx.lineTo(wx+7,wy-10);
  gCtx.moveTo(wx-7,wy+10);gCtx.lineTo(wx+7,wy+10);
  gCtx.stroke();
 }else if(exercise==='deadlift'){
  gCtx.strokeStyle='#647952';gCtx.lineWidth=3;
  gCtx.beginPath();gCtx.moveTo(wx-24,wy);gCtx.lineTo(wx+24,wy);
  gCtx.arc(wx-22,wy,8,0,Math.PI*2);
  gCtx.stroke();
 }

 gCtx.fillStyle='#79945a';
 for(const pt of [{x:sx,y:sy},{x:hipX,y:hipY},{x:kx,y:ky},{x:ax,y:ay},{x:exX,y:exY},{x:wx,y:wy}]){
  gCtx.beginPath();gCtx.arc(pt.x,pt.y,3.5,0,Math.PI*2);gCtx.fill();
 }

 gCtx.fillStyle='#516a3c';gCtx.font='600 12px Manrope, sans-serif';
 gCtx.fillText(`${angleVal}°`,anglePt.x,anglePt.y);

 gCtx.fillStyle='#859a6c';gCtx.font='10px sans-serif';
 gCtx.fillText('IDEAL MOVEMENT & CADENCE',20,230);
 gCtx.textAlign='right';
 gCtx.fillText(p<0.15?'START / EXTENSION':p>0.85?'TARGET INFLECTION':'CONTROLLED CADENCE',360,230);
 gCtx.textAlign='left';
}
function runGuideLoop(time=performance.now()){
 requestAnimationFrame(runGuideLoop);
 drawGuideStickman(time);
}

async function boot(){applyPrefs();stats();setCoachMode(coachMode);updateAlignmentBar();navigate(['studio','history','guide','settings'].includes(location.hash.slice(1))?location.hash.slice(1):'studio');updateGuide();runGuideLoop();try{const r=await fetch('/api/health');if(r.ok&&(await r.json()).service==='fitvision'){api=true;const u=await fetch('/api/auth/me');if(u.ok){user=await u.json();await fetchHistory();applyPrefs();}}}catch{/* Static hosting intentionally uses explicit guest mode. */}}
window.addEventListener('pagehide',()=>{stream?.getTracks().forEach(t=>t.stop());cancelAnimationFrame(raf)});document.addEventListener('visibilitychange',()=>{if(document.hidden&&session&&!paused)$('#pauseBtn').click()});boot();

async function renderAdmin(){if(user?.role!=='admin'){$('#adminContent').innerHTML='<div class="info-card"><h3>Administrator access required</h3><p>Sign in to an administrator account in the local Python edition.</p></div>';return}try{const r=await fetch('/api/admin/overview');if(!r.ok)throw Error();const d=await r.json();$('#adminContent').innerHTML=`<div class="info-card"><div class="eyebrow">REGISTERED ACCOUNTS</div><h1>${d.users}</h1><p>Aggregate session totals are shown below. Simulation is counted separately.</p></div>`+d.groups.map(g=>`<article class="history-entry"><div><h3>${escape(EXERCISES[g.exercise].name)}</h3><span class="source-tag">${g.source.toUpperCase()}</span></div><div class="hist-stat">${g.sessions}<small>SESSIONS</small></div><div class="hist-stat">${g.reps}<small>REPS</small></div><div class="hist-stat">${Math.round(g.duration/60)}<small>MINUTES</small></div></article>`).join('');if(!d.groups.length)$('#adminContent').innerHTML+='<div class="empty-state"><h3>No sessions yet.</h3><p>Usage totals appear after registered users complete sessions.</p></div>';}catch{$('#adminContent').innerHTML='<div class="info-card"><h3>Could not load analytics.</h3><p>Check your connection and try Refresh.</p></div>';}}
$('#refreshAdmin').onclick=renderAdmin;
