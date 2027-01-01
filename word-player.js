// Download only the voice packs needed by this phrase. Retrying is safe after a network error.
(() => {
 const loads=new Map();
 function load(file) {
   if(loads.has(file))return loads.get(file);
   const request=new Promise(resolve=>{
     const tag=document.createElement('script');
     tag.src=file;
     tag.onload=()=>{tag.remove();resolve(true)};
     tag.onerror=()=>{tag.remove();loads.delete(file);resolve(false)};
     document.head.append(tag);
   });
   loads.set(file,request);
   return request;
 }
 function normal(word){return word.toLowerCase().replaceAll('’',"'").replaceAll('·','')}
 async function get(voice,word) {
   const key=normal(word);
   if(window.augtiWords?.[voice]?.[key])return window.augtiWords[voice][key];
   const file=window.augtiWordPacks?.[voice]?.[key];
   if(!file || !/^audio\/words-[a-z_0-9]+-[a-f0-9]+\.js$/.test(file))return null;
   await load(file);
   return window.augtiWords?.[voice]?.[key]||null;
 }
 function preload(voice,text){
   for(const word of text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[’'][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu)||[])get(voice,word);
 }
 window.wordPlayer={get,preload};
})();
