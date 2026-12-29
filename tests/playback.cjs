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
  return {
    children:[], dataset:{}, style:{}, classList:{add(){}, remove(){}, toggle(){}},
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
console.log('Verified pause, resume, speed, stop, replay, navigation and queued words.');
