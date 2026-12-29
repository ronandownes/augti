// Exercise the same voice packs and playback code as index.html.
// Run with node tests/audio.cjs, including on machines without installed voices.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const js = html.split('<script>').pop().split('</script>')[0];
const context = vm.createContext({window:{}});
for (const [,file] of html.matchAll(/<script src="([^"?]+)/g)) {
  if (file.endsWith('-photos.js') || file.endsWith('-parts.js')) continue;
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, {filename:file});
}
const section = (start,end) => {
  const a=js.indexOf(start), b=js.indexOf(end,a);
  assert(a >= 0 && b > a, 'Missing code section '+start);
  return js.slice(a,b);
};
const elements = {playNormal:{classList:{toggle(){}}},stopPlayback:{},partTokens:{children:[]},msg:{},statusAudio:{},voiceLabel:{}};
const player = {
  paused:true, addEventListener(){}, pause(){this.paused=true},
  play(){this.paused=false; return Promise.resolve()}
};
Object.assign(context, {player, el:id=>elements[id], clearTimeout});
const data = js.split('\n').filter(l=>/^const (lines|whole|ui|voiceNames)=/.test(l)).join('\n');
const app = vm.runInContext([
  data, section('const dialogs=', 'const topics='),
  'let dialect=false,hiddenReply=false,lang=0,voiceChoice,current,preferredRate=0.8;',
  section('function recordingFor(', 'let preferredRate='),
  section('function say(', 'function phrase('),
  `({
    lessons:[lines,...dialogs], alternatives:englishAlternatives, practice:[...whole,['Ant katės.','At the cat.']],
    run(voice, language, pair, hidden=false, local=false) {
      current=pair; lang=language; voiceChoice=voice; hiddenReply=hidden; dialect=local;
      player.src=''; audioLabel(); say(); return recordingFor(pair[lang]);
    }
  })`
].join('\n'),context);
const keys=new Set();
let count=0;
for(const [voice,language] of [['ingute',0],['reginute1',0],['alan',1],['jenny_dioco',1]]) {
  for(const pair of [...app.lessons.flat(), ...app.practice]) {
    const word=pair[language];
    const found=app.run(voice,language,pair);
    assert.ok(found?.clip, 'Missing '+voice+' audio for '+word);
    const external=found.clip.startsWith('audio/');
    assert.equal(player.src,external ? found.clip : 'data:audio/mpeg;base64,'+found.clip,word);
    assert.equal(player.playbackRate,0.8);
    assert.ok(elements.statusAudio.textContent.includes(found.label));
    const bank=context.window.piperBanks[voice];
    const preferred=bank[word] || bank[word.replaceAll('’',"'")];
    assert.ok(preferred,'Missing Piper recording for '+voice+' '+word);
    assert.equal(found.clip,preferred,voice+' '+word);
    const bytes=external ? fs.readFileSync(path.join(root,found.clip)) : Buffer.from(found.clip,'base64');
    assert.ok(bytes.length>200 && (bytes.toString('ascii',0,3)==='ID3' ||
      (bytes[0]===255 && (bytes[1]&224)===224)), 'Invalid MP3 for '+word);
    keys.add(bytes.toString('base64')); count++;
  }
  if(language) for(const pair of app.alternatives.values()){
    assert.ok(app.run(voice,1,pair)?.clip,pair[1]);
  }
  app.run(voice,language,app.lessons[10][1],true);
  assert.equal(player.src,'','Do not reveal hidden answers');
}
assert.equal(elements.msg.textContent,undefined);
assert.equal(app.run('ingute',0,['Labas!'],false,true),null);
assert.equal(player.src,'','Do not replace Samogitian with standard Lithuanian');
console.log(count,'playback checks passed with',keys.size,'distinct recordings.');
if (process.argv.includes('--decode')) {
  const {spawnSync}=require('node:child_process');
  for(const key of keys) {
    const result=spawnSync('ffmpeg',['-v','error','-xerror','-i','pipe:0','-f','null','-'],{input:Buffer.from(key,'base64')});
    assert.equal(result.status,0,result.stderr?.toString() || 'Install ffmpeg to check MP3 decoding');
  }
  console.log('All tested MP3 files decoded.');
}

// Simulate loading the same lazy packs that a browser requests, then compare every token.
(async()=>{
 const loads=new Set();
 context.document={
   createElement(){return {remove(){}}},
   head:{append(script){
     assert(!loads.has(script.src),'Re-downloaded '+script.src);loads.add(script.src);
     vm.runInContext(fs.readFileSync(path.join(root,script.src),'utf8'),context);
     script.onload();
   }}
 };
 const {words}=require('../scripts/word-audio.cjs');
 for(const [voice,lang] of Object.entries({ingute:0,reginute1:0,alan:1,jenny_dioco:1})){
   const pairs=[...app.lessons.flat(),...app.practice,...app.alternatives.values()];
   for(const pair of pairs){
     context.window.wordPlayer.preload(voice,pair[lang]);
     for(const word of words(pair[lang])){
       const encoded=await context.window.wordPlayer.get(voice,word);
       assert(encoded,voice+' '+word);
       const bytes=Buffer.from(encoded,'base64');
       assert(bytes.length>500&&(bytes.toString('ascii',0,3)==='ID3'||bytes[0]===255));
     }
   }
 }
 assert.notEqual(await context.window.wordPlayer.get('ingute','pasivaikščioti'),await context.window.wordPlayer.get('reginute1','pasivaikščioti'));
 console.log('Individual words covered for all lessons and voices in',loads.size,'packs.');
})().catch(err=>{console.error(err);process.exitCode=1});
