import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const source=readFileSync(new URL('../dist/engine.js',import.meta.url),'utf8');
const {angle,RepCounter,poseMeasurement,poseDiagnostic}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
function feed(counter,values){let time=0;for(const [value,duration] of values){for(let i=0;i<duration;i+=50){counter.update(value,time);time+=50}}return time}
test('joint geometry and degenerate inputs',()=>{assert.equal(angle({x:0,y:0},{x:1,y:0},{x:1,y:1}),90);assert.equal(angle({x:0,y:0},{x:0,y:0},{x:1,y:1}),null)});
for(const key of ['squat','pushup','deadlift']){
test(key+' counts complete cycles, no repeated hold reps',()=>{const c=new RepCounter(key);feed(c,[[175,700],[85,1400],[175,1000],[175,3000],[85,1000],[175,1000]]);assert.equal(c.reps,2)});
test(key+' rejects partial motion and starting from bottom',()=>{const c=new RepCounter(key);feed(c,[[85,800],[175,800],[130,1000],[175,1000]]);assert.equal(c.reps,0)});
test(key+' resets a partial cycle on lost tracking',()=>{const c=new RepCounter(key);feed(c,[[175,700],[85,1000],[null,1100],[175,1000]]);assert.equal(c.reps,0)});
}
for(const key of ['bicep_curl','hammer_curl']){
test(key+' counts complete cycles, no repeated hold reps',()=>{const c=new RepCounter(key);feed(c,[[165,700],[55,1400],[165,1000],[165,3000],[55,1000],[165,1000]]);assert.equal(c.reps,2)});
test(key+' rejects partial motion and starting from bottom',()=>{const c=new RepCounter(key);feed(c,[[55,800],[165,800],[110,1000],[165,1000]]);assert.equal(c.reps,0)});
test(key+' resets a partial cycle on lost tracking',()=>{const c=new RepCounter(key);feed(c,[[165,700],[55,1000],[null,1100],[165,1000]]);assert.equal(c.reps,0)});
}
test('landmark confidence rejects occlusion',()=>{const p=Array.from({length:33},()=>({x:.5,y:.5,z:0,visibility:.2}));assert.equal(poseMeasurement(p,p,'squat'),null)});
test('rapid jitter cannot count a repetition',()=>{const c=new RepCounter('squat');feed(c,[[175,700],...Array.from({length:30},(_,i)=>[i%2?175:90,50])]);assert.equal(c.reps,0)});

test('non-finite coordinates are rejected',()=>{
 for(const bad of [NaN,Infinity,-Infinity]){
  assert.equal(angle({x:bad,y:0},{x:1,y:0},{x:1,y:1}),null);
  assert.equal(angle({x:0,y:0,z:bad},{x:1,y:0},{x:1,y:1}),null);
 }
});
function validPose(){
 const lm=Array.from({length:33},()=>({x:.5,y:.5,visibility:.9}));
 const world=Array.from({length:33},()=>({x:0,y:0,z:0}));
 for(const [a,b,c] of [[23,25,27],[24,26,28]]){world[a]={x:0,y:0,z:0};world[b]={x:1,y:0,z:0};world[c]={x:1,y:1,z:0};}
 return {lm,world};
}
test('uses visible alternate side when preferred side is cropped',()=>{
 const {lm,world}=validPose();lm[23].x=0;
 const result=poseMeasurement(lm,world,'squat');assert.equal(result.angle,90);
 lm[24].x=1;assert.equal(poseMeasurement(lm,world,'squat'),null);
});
test('invalid world and image coordinates cannot count as valid tracking',()=>{
 const {lm,world}=validPose();world[23].x=NaN;world[24].z=Infinity;
 assert.equal(poseMeasurement(lm,world,'squat'),null);
 const p=validPose();p.lm[23].x=NaN;p.lm[24].visibility=NaN;
 assert.equal(poseMeasurement(p.lm,p.world,'squat'),null);
});

for(const exercise of ['squat','pushup','deadlift'])for(const dt of [75,150,250]){
 test(`${exercise}: continuous cycles at ${dt}ms inference intervals`,()=>{
  const c=new RepCounter(exercise);
  for(let t=0;t<12000;t+=dt)c.update(t<1000?175:130+45*Math.cos((t-1000)/2000*2*Math.PI),t);
  assert.equal(c.reps,5);
 });
 test(`${exercise}: partial motion at ${dt}ms does not count`,()=>{
  const c=new RepCounter(exercise);
  for(let t=0;t<12000;t+=dt)c.update(t<1000?175:150+25*Math.cos((t-1000)/2000*2*Math.PI),t);
  assert.equal(c.reps,0);
 });
}
test('push-up elbows measurable with ankles out of frame',()=>{
 const {lm,world}=validPose();
 for(const [a,b,c]of [[11,13,15],[12,14,16]]){world[a]={x:0,y:0};world[b]={x:1,y:0};world[c]={x:1,y:1};}
 lm[27].x=-1;lm[28].x=2;
 assert.equal(poseMeasurement(lm,world,'pushup').angle,90);
});
test('diagnostics distinguish no person, confidence and crop failures',()=>{
 assert.match(poseDiagnostic(null,null,'squat').reason,/No person/);
 const {lm,world}=validPose();lm.forEach(p=>p.visibility=.2);
 assert.match(poseDiagnostic(lm,world,'squat').reason,/confidence/);
 lm.forEach(p=>p.visibility=.9);lm[23].x=-1;lm[24].x=-1;
 assert.match(poseDiagnostic(lm,world,'squat').reason,/cropped/);
});

test('locked side prevents combining landmarks across limbs',()=>{
 const {lm,world}=validPose();
 const left=poseMeasurement(lm,world,'squat','left');
 assert.equal(left.side,'left'); assert.equal(left.difference,0);
 lm[23].visibility=.1;
 assert.equal(poseMeasurement(lm,world,'squat','left'),null);
 assert.equal(poseMeasurement(lm,world,'squat','right').difference,null);
});
test('switching tracked side invalidates an unfinished repetition',()=>{
 const c=new RepCounter('squat');let t=0;
 for(const [angle,duration,side] of [[175,700,'left'],[85,1400,'left'],[175,1000,'right']]){
  for(let i=0;i<duration;i+=50)c.update(angle,t+=50,{side});
 }
 assert.equal(c.reps,0);
});
test('per-rep evidence records a full range and time',()=>{
 const c=new RepCounter('squat');let t=0,rep;
 for(const [a,d] of [[175,700],[85,1400],[175,1000]])for(let i=0;i<d;i+=50){
  const r=c.update(a,t+=50,{side:'left'});if(r.rep)rep=r.rep;
 }
 assert.equal(c.reps,1);assert.equal(rep.side,'left');assert.ok(rep.min<=105&&rep.max>=160);assert.ok(rep.seconds>0);
});
test('form cue observed during rep survives return to start',()=>{
 const c=new RepCounter('pushup');let t=0,rep;
 for(const [a,d,alignment] of [[175,700,175],[85,1400,130],[175,1000,175]])for(let i=0;i<d;i+=50){
  const r=c.update(a,t+=50,{side:'left',alignment});if(r.rep)rep=r.rep;
 }
 assert.equal(rep.cue,true);
});
test('cropped or occluded alignment joints do not produce an alignment claim',()=>{
 const {lm,world}=validPose();
 for(const [a,b,c] of [[11,13,15],[12,14,16]]){world[a]={x:0,y:0};world[b]={x:1,y:0};world[c]={x:1,y:1};}
 lm[27].x=-1;lm[28].x=2;
 assert.equal(poseMeasurement(lm,world,'pushup').alignment,null);
});
