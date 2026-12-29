// Exercise the same voice packs, fallbacks and playback code as index.html.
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
const elements = {partTokens:{children:[]},msg:{},statusAudio:{},voiceLabel:{}};
const player = {
  paused:true, addEventListener(){}, pause(){this.paused=true},
  play(){this.paused=false; return Promise.resolve()}
};
Object.assign(context, {player, el:id=>elements[id], clearTimeout});
const data = js.split('\n').filter(l=>/^const (clips|lines|whole|ui|voiceNames)=/.test(l)).join('\n');
const app = vm.runInContext([
  data, section('const dialogs=', 'const topics='),
  'let dialect=false,hiddenReply=false,lang=0,voiceChoice,current,preferredRate=0.8;',
  'Object.assign(clips,window.speechBank);',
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
    if(preferred) assert.equal(found.clip,preferred,voice+' '+word);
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
elements.msg.textContent=undefined;
assert.ok(app.run('missing-voice',0,['Ačiū! Stengiuosi. 😊'])?.clip);
for (const pair of [...app.lessons.slice(1).flat(),...app.alternatives.values()]) {
  for(const lang of [0,1]) {
    const {clip}=app.run('missing-voice',lang,pair);
    assert.ok(clip,pair[lang]);
    if(clip.startsWith('audio/')) {
      assert.ok(clip.startsWith(lang?'audio/en-':'audio/lt-'));
      assert.equal(player.src,clip);
      assert.ok(fs.statSync(path.join(root,clip)).size>200);
    }
  }
}
assert.equal(elements.msg.textContent,undefined);
console.log(count,'playback checks passed with',keys.size,'distinct recordings.');
if (process.argv.includes('--decode')) {
  const {spawnSync}=require('node:child_process');
  for(const key of keys) {
    const result=spawnSync('ffmpeg',['-v','error','-xerror','-i','pipe:0','-f','null','-'],{input:Buffer.from(key,'base64')});
    assert.equal(result.status,0,result.stderr?.toString() || 'Install ffmpeg to check MP3 decoding');
  }
  console.log('All tested MP3 files decoded.');
}
