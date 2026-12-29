// Run from the repository root with Node, espeak-ng and ffmpeg installed.
// Reuse the shipped recordings. Only new phrases need separate MP3s.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const digest = value => createHash('sha256').update(value).digest('hex');
const prefix = 'Object.assign(window.speechBank ||= {}, ';
const manifest = 'extra-speech.js';
const source = 'index.html';
const spokenText = text => text.replace(/\p{Extended_Pictographic}|[\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]/gu,'').replace(/\s+/gu,' ').trim();

function record(voice, text, file) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'augti-'));
  try {
    const wav = path.join(temp,'phrase.wav');
    execFileSync('espeak-ng',['-v',voice,'-s','135','-w',wav,'--',text]);
    execFileSync('ffmpeg',['-v','error','-y','-i',wav,'-ac','1','-b:a','32k',file]);
    execFileSync('ffmpeg',['-v','error','-xerror','-i',file,'-f','null','-']);
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
}

function build(synthesise=record) {
  const html = fs.readFileSync(source,'utf8');
  const start = html.indexOf('const dialogs=');
  const end = html.indexOf('const topics=',start);
  assert(start>=0 && end>start, 'Missing lesson data');
  const pairs = new Function(html.slice(start,end)+
    ';return [...dialogs.flat(), ...englishAlternatives.values()];')();
  const original = fs.readFileSync(manifest,'utf8');
  assert(original.startsWith(prefix) && original.trimEnd().endsWith(');'), 'Unrecognised audio index');
  const bank = JSON.parse(original.slice(prefix.length,original.lastIndexOf(');')));
  const additions=[];
  for(const [lt,en] of pairs) {
    for(const [voice,key] of [['lt',lt],['en',en]]) {
      const phrase=spokenText(key);
      assert(phrase, 'Missing spoken text for '+key);
      const id=voice+':'+key;
      const previous=bank[id] || bank[key];
      if (previous && (!previous.startsWith('audio/') || fs.existsSync(previous))) continue;
      const file = 'audio/'+voice+'-'+digest(voice+'\n'+phrase).slice(0,32)+'.mp3';
      fs.mkdirSync('audio',{recursive:true});
      if(!fs.existsSync(file)) synthesise(voice,phrase,file);
      assert(fs.statSync(file).size>200, 'Empty audio for '+key);
      bank[id]=file;
      additions.push(key);
    }
  }
  if(additions.length) {
    const json='{'+Object.entries(bank).map(([k,v])=>JSON.stringify(k)+': '+JSON.stringify(v)).join(', ')+'}';
    const updated=prefix+json+');\n';
    const version='extra-speech.js?v='+digest(updated).slice(0,12);
    assert(/extra-speech\.js\?v=[0-9a-f]+/.test(html),'Missing recording index link');
    fs.writeFileSync(manifest,updated);
    fs.writeFileSync(source,html.replace(/extra-speech\.js\?v=[0-9a-f]+/,version));
  }
  console.log('Checked',pairs.length,'bilingual lesson lines. Added',additions.length,'recordings.');
  return additions.length;
}
if (require.main === module) build();
module.exports={build,record,spokenText};
