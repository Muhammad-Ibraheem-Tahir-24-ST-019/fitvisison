// Original exercise rules; heuristic thresholds require field validation.
export const EXERCISES={
 squat:{name:'Bodyweight squat',joint:'KNEE',triples:[[23,25,27],[24,26,28]],down:105,up:160,min:65,tip:'Feet about shoulder-width apart. Turn sideways to the camera and keep your whole body visible.',cues:['Keep your whole foot grounded.','Lower with control, then stand tall.','Keep your knees tracking with your toes.']},
 pushup:{name:'Push-up',joint:'ELBOW',triples:[[11,13,15],[12,14,16]],down:100,up:155,min:55,tip:'Place the camera at your side, near floor height. Keep shoulders, hips, and ankles visible.',cues:['Start in a steady plank.','Bend your elbows with control.','Keep your torso and hips moving together.']},
 deadlift:{name:'Hip hinge / deadlift',joint:'HIP',triples:[[11,23,25],[12,24,26]],down:110,up:160,min:55,tip:'Start with an unloaded hip hinge. Film from the side, with shoulders, hips, knees, and feet visible.',cues:['Practice without weights first.','Push your hips back with soft knees.','Return to standing without leaning backward.']},
 bicep_curl:{name:'Dumbbell bicep curl',joint:'ELBOW',triples:[[11,13,15],[12,14,16]],down:70,up:150,min:35,tip:'Keep elbows pinned close to your torso. Stand sideways to the camera and curl weights upward.',cues:['Keep your upper arms stationary.','Curl with control to full flexion.','Lower completely to full extension before next rep.']},
 hammer_curl:{name:'Neutral hammer curl',joint:'ELBOW',triples:[[11,13,15],[12,14,16]],down:75,up:150,min:35,tip:'Hold weights in a neutral handshake grip (thumbs up). Stand tall and curl toward shoulders.',cues:['Maintain a neutral palm-inward grip.','Keep elbows stationary by your ribs.','Avoid swinging your torso for momentum.']}
};
export function angle(a,b,c){
 if([a,b,c].some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||(p.z!==undefined&&!Number.isFinite(p.z))))return null;
 const u=[a.x-b.x,a.y-b.y,(a.z??0)-(b.z??0)],v=[c.x-b.x,c.y-b.y,(c.z??0)-(b.z??0)];
 const den=Math.hypot(...u)*Math.hypot(...v);
 if(!Number.isFinite(den)||den<1e-9)return null;
 return Math.acos(Math.max(-1,Math.min(1,u.reduce((s,x,i)=>s+x*v[i],0)/den)))*180/Math.PI;
}
export function poseMeasurement(landmarks,world,exercise){
 if(!landmarks||!world||!EXERCISES[exercise])return null;
 const choices=EXERCISES[exercise].triples.map(t=>({t,confidence:Math.min(...t.map(i=>landmarks[i]?.visibility??0))})).sort((a,b)=>b.confidence-a.confidence);
 for(const {t,confidence} of choices){
  if(!Number.isFinite(confidence)||confidence<.65)continue;
  const required=t;
  if(required.some(i=>!landmarks[i]||!Number.isFinite(landmarks[i].x)||!Number.isFinite(landmarks[i].y)||landmarks[i].x<.02||landmarks[i].x>.98||landmarks[i].y<.02||landmarks[i].y>.98))continue;
  const value=angle(...t.map(i=>world[i]));
  if(value===null)continue;
  let alignment=null;
  if(exercise==='pushup'){
   const side=t[0]===11?[11,23,27]:[12,24,28];
   if(side.every(i=>(landmarks[i]?.visibility??0)>.65))alignment=angle(...side.map(i=>world[i]));
  }else if(exercise==='bicep_curl'||exercise==='hammer_curl'){
   const side=t[0]===11?[23,11,13]:[24,12,14];
   if(side.every(i=>(landmarks[i]?.visibility??0)>.65))alignment=angle(...side.map(i=>world[i]));
  }
  return {angle:value,confidence,alignment};
 }
 return null;
}
export function poseDiagnostic(landmarks,world,exercise){
 const measurement=poseMeasurement(landmarks,world,exercise);
 if(measurement)return {measurement,reason:''};
 if(!landmarks?.length)return {measurement:null,reason:'No person detected. Move into view and improve lighting.'};
 const visible=EXERCISES[exercise].triples.filter(t=>t.every(i=>Number.isFinite(landmarks[i]?.visibility)&&landmarks[i].visibility>=.65));
 if(!visible.length)return {measurement:null,reason:'Joint confidence is too low. Show one side clearly; improve lighting and avoid overlapping limbs.'};
 const inside=visible.some(t=>t.every(i=>Number.isFinite(landmarks[i]?.x)&&Number.isFinite(landmarks[i]?.y)&&landmarks[i].x>=.02&&landmarks[i].x<=.98&&landmarks[i].y>=.02&&landmarks[i].y<=.98));
 if(!inside)return {measurement:null,reason:'Required joints are cropped. Squat: show hip/knee/ankle. Push-up/Curl: shoulder/elbow/wrist. Hinge: shoulder/hip/knee.'};
 return {measurement:null,reason:'3D joint coordinates are unavailable or invalid. Reposition sideways.'};
}
export class RepCounter{
 constructor(exercise){this.config=EXERCISES[exercise];this.reps=0;this.resetCycle();this.lastRep=-Infinity;this.lostSince=null;this.lastValid=null;}
 resetCycle(){this.state='unready';this.pending=null;this.since=0;this.started=0;this.filtered=null;this.filterTime=null;}
 update(value,time){if(!Number.isFinite(value)||value<0||value>180){if(this.lostSince===null)this.lostSince=time;if(time-this.lostSince>700)this.resetCycle();return {reps:this.reps,phase:'Reposition',angle:null,counted:false};}if(this.lastValid!==null&&time-this.lastValid>700)this.resetCycle();this.lastValid=time;this.lostSince=null;const dt=this.filterTime===null?0:Math.max(0,time-this.filterTime);const alpha=1-Math.exp(-dt/100);this.filtered=this.filtered===null?value:alpha*value+(1-alpha)*this.filtered;this.filterTime=time;const a=this.filtered;const zone=a>=this.config.up?'up':a<=this.config.down?'down':'middle';if(zone!==this.pending){this.pending=zone;this.since=time;}let counted=false;if(time-this.since>=140){if(this.state==='unready'&&zone==='up')this.state='ready';else if(this.state==='ready'&&zone==='down'){this.state='down';this.started=time;}else if(this.state==='down'&&zone==='up'){if(time-this.started>=350&&time-this.lastRep>900){this.reps++;counted=true;this.lastRep=time;}this.state='ready';}}
 return {reps:this.reps,phase:this.state==='unready'?'Find start':this.state==='down'?'Return up':zone==='down'?'Lowered':zone==='middle'?'Moving':'Ready',angle:a,counted};}
}
