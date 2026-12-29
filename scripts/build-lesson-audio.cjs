// Plan clips from Augti's lesson list and voice banks. Piper runs once per batch.
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const digest=text=>createHash('sha256').update(text).digest('hex');
const spokenText=text=>text.replace(/\p{Extended_Pictographic}|[\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]/gu,'').replace(/\s+/gu,' ').trim();
const voices={ingute:0,reginute1:0,alan:1,jenny_dioco:1};

function plan(pairs,banks) {
  const paths={}, jobs=new Map();
  for(const [voice,lang] of Object.entries(voices)){
    const bank=banks[voice] || {};
    const table=paths[voice]={};
    for(const pair of pairs) {
      const key=pair[lang];
      if(bank[key] || bank[key.replaceAll('’',"'")])continue;
      const text=spokenText(key);
      assert(text,'Missing text for '+voice);
      const file='audio/'+voice+'-'+digest(voice+'\n'+text).slice(0,32)+'.mp3';
      table[key]=file;
      if(!fs.existsSync(file))jobs.set(file,{voice,text,file});
    }
  }
  return {paths,jobs:[...jobs.values()]};
}

function build(render) {
  const html=fs.readFileSync('index.html','utf8');
  const js=html.split('<script>').pop().split('</script>')[0];
  const start=js.indexOf('const dialogs='), end=js.indexOf('const topics=',start);
  assert(start>=0 && end>start,'Missing lesson data');
  const animals=js.split('\n').filter(l=>/^const (lines|whole)=/.test(l)).join('\n');
  const pairs=vm.runInNewContext(animals+'\n'+js.slice(start,end)+
    '\n;[...lines,...dialogs.flat(),...englishAlternatives.values(),...whole,["Ant katės.","At the cat."]]');
  const context=vm.createContext({window:{}});
  for(const [,file] of html.matchAll(/<script src="([^"?]+)/g)){
    if(!/^(?:ingute|reginute1|alan|jenny_dioco)(?:-next)?\.js$|^(school|tour|mirror)-voices\.js$/.test(file))continue;
    vm.runInContext(fs.readFileSync(file,'utf8'),context,{filename:file});
  }
  const {paths,jobs}=plan(pairs,context.window.piperBanks);
  fs.mkdirSync('audio',{recursive:true});
  console.log(pairs.length,'phrases and practice items. Missing Piper clips:',jobs.length);
  if(jobs.length)render(jobs);
  for(const table of Object.values(paths))for(const file of Object.values(table)){
    assert(fs.statSync(file).size>500,'Empty audio '+file);
  }
  const data='window.piperBanks ||= {};\n'+Object.entries(paths).map(([v,table])=>
    'Object.assign(window.piperBanks.'+v+' ||= {}, '+JSON.stringify(table)+');\n').join('');
  fs.writeFileSync('audio/voices.js',data);
  const tag='<script src="audio/voices.js?v='+digest(data).slice(0,12)+'"></script>';
  const anchor='<script src="jenny_dioco-parts.js"></script>';
  assert(html.includes(anchor));
  const words=require('./word-audio.cjs').buildWords(pairs,voices,render);
  const next=html.replace(/<script src="audio\/voices\.js\?v=\w+"><\/script>/g,'').replace(anchor,anchor+tag)
    .replace(/audio\/words\.js\?v=\w+/g,'audio/words.js?v='+words.version);
  if(next!==html)fs.writeFileSync('index.html',next);
  return jobs.length+words.count;
}
if(require.main===module)build(jobs=>execFileSync('python3',['scripts/render-piper.py'],
  {input:JSON.stringify(jobs),stdio:['pipe','inherit','inherit']}));
module.exports={plan,build,spokenText};
