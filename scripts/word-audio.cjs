// Each small, immutable pack holds words in one voice. Never re-render a known word.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const hash=data=>createHash('sha256').update(data).digest('hex').slice(0,20);
function words(text){
  return (text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[’'][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu)||[])
    .map(t=>t.toLowerCase().replaceAll('’',"'"));
}
function spoken(word,language){
  if(language===0)return ({'4':'keturi','7':'septyni',en:'E en'})[word]||word;
  return word==='en'?'E N':word;
}
function buildWords(pairs,voices,render){
  const ctx=vm.createContext({window:{}});
  const manifest='audio/words.js';
  const read=file=>vm.runInContext(fs.readFileSync(file,'utf8'),ctx,{filename:file});
  if(fs.existsSync(manifest))read(manifest);
  const existing=ctx.window.augtiWordPacks||{};
  for(const file of new Set(Object.values(existing).flatMap(Object.values))){
    assert(/^audio\/words-[a-z0-9_]+-[0-9a-f]+\.js$/.test(file));
    read(file);
  }
  const banks=ctx.window.augtiWords||{};
  const jobs=[],map={};
  const folder=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'augti-words-'));
  try{
    for(const [voice,lang] of Object.entries(voices)){
      const dictionary=map[voice]=Object.create(null);
      const all=new Set(pairs.flatMap(pair=>words(pair[lang])));
      for(const key of all){
        const src=existing[voice]?.[key];
        if(src&&banks[voice]?.[key]?.length>500){dictionary[key]=src;continue}
        jobs.push({voice,text:spoken(key,lang),key,file:path.join(folder,String(jobs.length)+'.mp3')});
      }
    }
    console.log(jobs.length,'new individual word recordings');
    if(jobs.length)render(jobs);
    for(const voice of Object.keys(voices)){
      let pack=Object.create(null),size=0;
      function flush(){
        if(!size)return;
        const script='window.augtiWords ||= {};\nObject.assign(window.augtiWords.'+voice+' ||= {}, '+JSON.stringify(pack)+');\n';
        const file='audio/words-'+voice+'-'+hash(script)+'.js';
        fs.writeFileSync(file,script);
        for(const key of Object.keys(pack))map[voice][key]=file;
        size=0;pack=Object.create(null);
      }
      for(const job of jobs.filter(j=>j.voice===voice)){
        const bytes=fs.readFileSync(job.file);
        assert(bytes.length>500,'Empty word audio for '+job.key);
        const data=bytes.toString('base64');
        if(size+data.length>500000)flush();
        pack[job.key]=data;size+=data.length;
      }
      flush();
    }
    // Preserve lesson order so repeated builds produce byte-identical manifests.
    for(const voice in map)map[voice]=Object.fromEntries(Object.entries(map[voice]).sort(([a],[b])=>a<b?-1:a>b?1:0));
    const data='window.augtiWordPacks = '+JSON.stringify(map)+';\n';
    fs.writeFileSync(manifest,data);
    return {count:jobs.length,version:hash(data)};
  }finally{fs.rmSync(folder,{recursive:true,force:true})}
}
module.exports={words,buildWords};
