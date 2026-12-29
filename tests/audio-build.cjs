// Build twice in an isolated folder and ensure the second pass does no work.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {build,record,spokenText}=require('../scripts/build-lesson-audio.cjs');
const root=process.cwd();
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'augti-test-'));
try {
  assert.equal(spokenText('Ačiū! Stengiuosi. 😊'),'Ačiū! Stengiuosi.');
  const html='extra-speech.js?v=00000000\nconst dialogs=[];const englishAlternatives=new Map();\n'+
    'dialogs.push([["Labas rytas 😊","Good morning 😊"],["Labas rytas 😊","Good morning 😊"]]);\nconst topics=[];';
  fs.writeFileSync(path.join(temp,'index.html'),html);
  fs.writeFileSync(path.join(temp,'extra-speech.js'),'Object.assign(window.speechBank ||= {}, {});\n');
  process.chdir(temp);
  const calls=[];
  assert.equal(build((lang,text,file)=>{
    calls.push([lang,text]);
    if(process.argv.includes('--synthesise')) record(lang,text,file);
    else fs.writeFileSync(file,Buffer.alloc(500));
  }),2);
  assert.deepEqual(calls,[['lt','Labas rytas'],['en','Good morning']]);
  assert.match(fs.readFileSync('extra-speech.js','utf8'),/"lt:Labas rytas 😊": "audio\/lt-[a-f0-9]+\.mp3"/);
  assert.notEqual(fs.readFileSync('index.html','utf8').match(/extra-speech\.js\?v=\w+/)[0],html.match(/extra-speech\.js\?v=\w+/)[0]);
  assert.equal(build(()=>assert.fail('Generated an existing recording')),0);
} finally {
  process.chdir(root);
  fs.rmSync(temp,{recursive:true,force:true});
}
