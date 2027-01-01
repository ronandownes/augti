const assert=require('node:assert/strict');
const {plan,spokenText}=require('../scripts/build-lesson-audio.cjs');
assert.equal(spokenText('Ačiū! Stengiuosi. 😊'),'Ačiū! Stengiuosi.');
const pair=['Nauja frazė. 😊','A new phrase. 😊'];
const {jobs,paths}=plan([pair,pair],{});
assert.equal(jobs.length,4);
assert.equal(new Set(jobs.map(j=>j.file)).size,4);
for(const job of jobs){
  const key=pair[['ingute','reginute1'].includes(job.voice)?0:1];
  assert.equal(job.text,spokenText(key));
  assert.equal(job.file,paths[job.voice][key]);
}
assert.equal(plan([pair],{ingute:{[pair[0]]:'recording'}}).jobs.length,3);
console.log('New phrases use all four Piper voices without duplicate clips.');
const {words}=require('../scripts/word-audio.cjs');
assert.deepEqual(words('Gal einam pasivaikščioti?'),['gal','einam','pasivaikščioti']);
assert.deepEqual(words('I’m learning English. 😊'),["i'm",'learning','english']);
assert.deepEqual(words('4 laipsniai.'),['4','laipsniai']);

assert.deepEqual(words('Mielieji! ❤️'),['mielieji']);
assert.deepEqual(words('❤️ 🥂 😊'),[]);
assert.deepEqual(words('ačiū'),['ačiū']);
