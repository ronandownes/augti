// Run with node tests/playback.cjs. No browser, timers or audio hardware needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.split('<script>').pop().split('</script>')[0];

class AudioStub extends EventTarget {
  constructor() {
    super();
    this.paused = true;
    this.ended = false;
    this.currentTime = 0;
    this.duration = 8;
    this.plays = 0;
  }
  get src() { return this.url; }
  set src(url) { this.url = url; this.currentTime = 0; this.ended = false; }
  emit(name) {
    const event = new Event(name);
    this.dispatchEvent(event);
    this['on'+name]?.(event);
  }
  play() {
    this.plays++;
    if (this.ended) this.currentTime = 0;
    this.ended = this.paused = false;
    this.emit('play');
    this.emit('playing');
    return Promise.resolve();
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.emit('pause');
  }
  finish() {
    this.currentTime = this.duration;
    this.ended = true;
    this.pause();
    this.emit('ended');
  }
}

function element() {
  const classes = new Set();
  return {
    children:[], dataset:{}, style:{}, classList:{
      add(cls){classes.add(cls)}, remove(cls){classes.delete(cls)},
      contains(cls){return classes.has(cls)}, toggle(){}
    },
    get options(){return this.children},
    append(...items){this.children.push(...items)},
    replaceChildren(...items){this.children = items},
    setAttribute(key,value){this[key]=value},
    removeAttribute(key){delete this[key]},
    addEventListener(){}
  };
}
const nodes = {};
const byId = id => nodes[id] ??= element();
const timers = new Set();
const flush = () => { for(const fn of [...timers]) if(timers.delete(fn)) fn(); };
const context = vm.createContext({
  Audio:AudioStub, URLSearchParams, location:{hash:'',search:'?learn=lt&scene=10&line=3'},
  window:{piperBanks:{ingute:new Proxy({},{get:(_,key)=>'audio/'+key+'.mp3'})}},
  document:{
    documentElement:element(), getElementById:byId, createElement:element,
    querySelector:byId, querySelectorAll:()=>[], addEventListener(){}
  },
  localStorage:{getItem:key=>key==='augti-pace'?'0.5':null,setItem(){}},
  setTimeout(fn){ timers.add(fn); return fn; }, clearTimeout(fn){ timers.delete(fn); }
});
const {player,togglePlayback:toggle,stopPlayback:stop,playPartList,step} =
  vm.runInContext(script+'\n;({player,togglePlayback,stopPlayback,playPartList,step})',context);

function state(action,paused) {
  assert.ok(byId('playNormal').textContent.includes(action), 'Expected '+action+' control');
  assert.equal(byId('stopPlayback').disabled,action==='Play','Stop availability for '+action);
  assert.equal(player.paused,paused,'Audio state for '+action);
}
function speed(rate) {
  byId('paceChoice').value = String(rate);
  byId('paceChoice').onchange();
}

state('Play',true);
toggle();
state('Pause',false);
assert.equal(player.playbackRate,0.5);
player.currentTime=2.75;
toggle();
state('Resume',true);
speed(0.8);
state('Resume',true);
assert.equal(player.plays,1,'Changing speed while paused must not play audio');
toggle();
state('Pause',false);
assert.equal(player.currentTime,2.75,'Resume must preserve position');
assert.equal(player.playbackRate,0.8);
speed(1);
assert.equal(player.currentTime,2.75,'Changing speed must not restart the clip');
assert.equal(player.plays,2);
for(const paused of [false,true]) {
  player.currentTime=4;
  if(paused) toggle();
  stop();
  state('Play',true);
  assert.equal(player.currentTime,0,'Stop must rewind the clip');
  toggle();
  state('Pause',false);
  assert.equal(player.currentTime,0);
}
player.finish();
state('Play',true);
toggle();
assert.equal(player.currentTime,0);
player.currentTime=1.5;
toggle();
const first = player.src;
step(1);
state('Pause',false);
assert.notEqual(player.src,first,'Next should play a different phrase');
assert.equal(player.currentTime,0);
stop();

// No queued word may start after Stop, including during the inter-word gap.
const parts = [{audio:'first'},{audio:'second'}];
const buttons = [element(),element()];
byId('partTokens').replaceChildren(...buttons);
playPartList(parts,buttons,0,false);
state('Pause',false);
player.finish();
const beforeStop = player.plays;
stop();
flush();
assert.equal(player.plays,beforeStop,'Stop must cancel the next word');
state('Play',true);
// A pause during the gap must advance exactly one word on resume.
playPartList(parts,buttons,0,false);
player.finish();
const beforePause = player.plays;
toggle();
state('Resume',true);
flush();
assert.equal(player.plays,beforePause);
toggle();
state('Pause',false);
assert.ok(player.src.endsWith('second'));
flush();
assert.equal(player.plays,beforePause+1);
player.finish();
state('Play',true);

async function checkWords() {
  const preload = [];
  const waiting = new Map();
  context.window.wordPlayer = {
    preload(voice, text) { preload.push([voice, text]); },
    get(voice, key) { return new Promise(resolve=>waiting.set(voice+':'+key,resolve)); }
  };
  context.window.augtiWords = {ingute:{'pasivaikščioti':'walk-only'}};
  const words = id=>byId(id).children.filter(b=>b.className==='playWord');
  const click = (b,detail=1)=>b.onclick({detail,stopPropagation(){}});
  const render = code=>vm.runInContext(code,context);
  render('openScene(3)');
  const lt=words('lt'), split=words('syllables');
  assert.deepEqual(preload.at(-1),['ingute','Gal einam pasivaikščioti?']);
  assert.deepEqual(lt.map(b=>b.textContent),['Gal','einam','pasivaikščioti']);
  assert.equal(split[2].textContent.replaceAll('·',''),lt[2].textContent);
  assert.equal(byId('lt').children.at(-1),'?');
  const before=player.plays;
  speed(.65);
  await click(lt[2]);await click(lt[2],2);await click(lt[2],3);
  assert.equal(player.plays,before+1,'Triple-click must trigger one word');
  assert.equal(player.src,'data:audio/mpeg;base64,walk-only');
  assert.equal(player.playbackRate,.65);
  assert.ok(lt[2].classList.contains('speaking') && split[2].classList.contains('speaking'));
  player.currentTime=.3;
  toggle();state('Resume',true);toggle();state('Pause',false);
  assert.equal(player.currentTime,.3);
  player.finish();state('Play',true);
  assert.ok(!lt[2].classList.contains('speaking'));
  await click(split[2],0); // Keyboard activation
  assert.equal(player.src,'data:audio/mpeg;base64,walk-only');
  stop();
  const sounds=words('respelling');
  assert.equal(sounds[2].textContent,'pah-sih-VYKSH-choh-tih');
  await click(sounds[2]);
  assert.equal(player.src,'data:audio/mpeg;base64,walk-only','Respelling uses real Lithuanian word');
  stop();toggle();
  assert.equal(player.src,'audio/Gal einam pasivaikščioti?.mp3','Play restores the whole phrase');
  const delayed=click(lt[1]);
  stop();
  waiting.get('ingute:einam')('late');
  await delayed;state('Play',true);
  const old=click(lt[0]);
  await click(lt[2]);
  waiting.get('ingute:gal')('older');
  await old;
  assert.equal(player.src,'data:audio/mpeg;base64,walk-only','Last tap wins');
  render('hiddenReply=true;renderTalk()');
  assert.equal(words('lt').length,0);
  assert.equal(words('syllables').length,0);
  assert.equal(byId('wordHint').hidden,true);
  render('switchTo(1,false);openScene(8,3)');
  assert.equal(words('lt')[0].textContent,'I’m');
  const contraction=click(words('lt')[0]);
  waiting.get("jenny_dioco:i'm")('English');
  await contraction;
  assert.equal(player.src,'data:audio/mpeg;base64,English');
  render('switchDialect(false)');
  assert.equal(words('lt').length,0);
  state('Play',true);
  console.log('Verified playback controls, queued parts, individual words, language and recall.');
}
checkWords().catch(error=>{console.error(error);process.exitCode=1;});
