'use strict';
// Toro's invitation: the envelope opens, Toro appears, gives one speech, vanishes,
// and the line to the introduction page writes itself in. No microphone is ever requested.
const $ = s => document.querySelector(s);
const stage = $('#stage'), statusLine = $('#status'), retry = $('#retry'), voice = $('#voice'), link = $('#landing-link'), storyLine = $('#story-line'), directLine = $('#direct-line');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let started = false, cancelAudio = null, audioFrame = 0;

// Speech breath: syllable beats are read from the speech's level track (25 frames per second).
const beatCache = {}, INHALE = .15, EXHALE = .22;
function beatsFor(key){
 if(beatCache[key])return beatCache[key];
 const v=window.TORO_LEVELS?.[key]||[], s=v.map((x,i)=>i&&i<v.length-1?(v[i-1]+2*x+v[i+1])/4:x), beats=[];
 let trough=Infinity;
 for(let i=1;i<s.length-1;i++){
  trough=Math.min(trough,s[i]);
  if(s[i]>=s[i-1]&&s[i]>s[i+1]&&s[i]>=30&&s[i]-trough>=12){
   const last=beats[beats.length-1];
   if(last&&i-last.i<7){if(s[i]>last.v){last.i=i;last.v=s[i];last.t=(i+.5)/25;}continue;}
   beats.push({i,v:s[i],t:(i+.5)/25});trough=s[i];
  }
 }
 return beatCache[key]=beats;
}
function breathAt(beats,t){
 let out=0;
 for(const b of beats){
  const d=t-b.t;
  if(d<-INHALE)break;
  if(d>EXHALE)continue;
  const amp=.82+.18*Math.min(1,(b.v-30)/50);
  const k=d<0?1-Math.pow(-d/INHALE,3):Math.pow(1-d/EXHALE,2);
  out=Math.max(out,amp*k);
 }
 return out;
}

// The speech and the vanishing sound are fetched while the envelope opens, so they start without a gap.
const sources = {'00':'audio/00.mp3', speech:'audio/speech.mp3', vanish:'audio/vanish.mp3', narration:'audio/narration.mp3'};
const fallbacks = {'00':'sound/00.wav'};
const ready = {};
function prefetch(key){
 ready[key]=fetch(sources[key]).then(r=>r.ok?r.blob():Promise.reject()).then(b=>URL.createObjectURL(b)).catch(()=>null);
}
function sourceFor(key){
 const p=ready[key];if(!p)return Promise.resolve(sources[key]);
 // Use the fetched copy if it is already there; otherwise stream the file directly.
 return Promise.race([p.then(u=>u||sources[key]),wait(150).then(()=>sources[key])]);
}

// One audio element plays everything, because a phone unlocks sound for the element tapped at the start.
function play(key,{onStart}={}){
 stage.dataset.mode=key==='speech'?'speaking':key==='00'?'opening':key==='narration'?'narrating':'effect';
 return new Promise(async resolve=>{
  let active=true, fallback=false, tone=0, previous=performance.now(), began=false;
  const beats=key==='speech'?beatsFor(key):[];
  function animate(){
   if(!active)return;
   if(key==='speech'){
    const level=voice.paused?0:(window.TORO_LEVELS?.speech?.[Math.floor(voice.currentTime*25)]||0);
    const now=performance.now();
    tone+=(level/100-tone)*(1-Math.exp(-(now-previous)/450));previous=now;
    stage.style.setProperty('--voice-energy',String(tone));
    stage.style.setProperty('--breath',voice.paused?'0':breathAt(beats,voice.currentTime).toFixed(3));
   }else if(key==='narration'){
    // The light breathes with Stephanie's voice: it rises quickly as she speaks and settles slowly in her pauses.
    const level=voice.paused?0:(window.TORO_NARRATION?.[Math.floor(voice.currentTime*10)]||0)/100;
    const now=performance.now(), dt=now-previous;previous=now;
    tone+=(level-tone)*(1-Math.exp(-dt/(level>tone?140:700)));
    stage.style.setProperty('--glow',tone.toFixed(3));
   }
   audioFrame=requestAnimationFrame(animate);
  }
  function finish(ok){
   if(!active)return;
   active=false;stage.dataset.mode='idle';cancelAnimationFrame(audioFrame);voice.onended=voice.onerror=voice.onplaying=null;
   retry.hidden=true;retry.onclick=null;cancelAudio=null;voice.pause();
   stage.style.setProperty('--voice-energy','0');stage.style.setProperty('--breath','0');stage.style.setProperty('--glow','0');resolve(ok);
  }
  function start(){
   retry.hidden=true;
   voice.play().catch(()=>{if(active){retry.hidden=false;retry.onclick=start;}});
  }
  cancelAudio=()=>finish(false);
  voice.onended=()=>finish(true);
  voice.onplaying=()=>{if(!began){began=true;onStart?.();}};
  voice.onerror=()=>{
   if(!active)return;
   if(!fallback&&fallbacks[key]){fallback=true;voice.src=fallbacks[key];start();}
   else if(!fallback&&voice.src.startsWith('blob:')){fallback=true;voice.src=sources[key];start();}
   else{retry.hidden=false;retry.onclick=()=>{voice.load();start();};}
  };
  const url=await sourceFor(key);
  if(!active)return;
  if(voice.getAttribute('src')!==url)voice.src=url;
  start();animate();
 });
}

function destination(){try{const u=new URL(window.TORO_CONFIG.landingUrl);return /^https?:$/.test(u.protocol)?u.href:null;}catch{return null;}}

// Each line is split into letters that settle in one after another.
function writeLine(el){
 const text=el.textContent.trim();
 el.setAttribute('aria-label',text);
 el.textContent='';
 [...text].forEach((ch,i)=>{
  const span=document.createElement('span');
  span.className='ch';span.setAttribute('aria-hidden','true');
  span.style.setProperty('--i',i);span.textContent=ch;
  el.appendChild(span);
 });
}
function showLine(el){el.removeAttribute('aria-hidden');el.tabIndex=0;}

async function vanish(){
 statusLine.textContent='';
 let shown=false;
 const show=()=>{if(!shown){shown=true;stage.dataset.scene='leaving';}};
 // The picture follows the sound: the vanishing starts the moment the effect is audible.
 const sound=play('vanish',{onStart:show});
 await wait(700);show();
 await wait(2900);
 stage.dataset.scene='gone';
 showLine(directLine);showLine(storyLine);
 statusLine.textContent='앱에 담긴 이야기를 들으려면 아래 문구를 눌러주세요';
 await sound;
}

// The envelope cannot be opened until it has arrived (about 2.3 s after the page appears).
const ARRIVED_AT = 2300;
$('#seal').onclick=async()=>{
 if(started||performance.now()<ARRIVED_AT)return;
 started=true;voice.muted=false;voice.volume=1;$('#seal').disabled=true;
 stage.dataset.scene='opening';statusLine.textContent='';
 prefetch('speech');prefetch('vanish');
 const openingSound=play('00');
 await wait(3000);
 stage.dataset.scene='revealing';
 await wait(5000);
 stage.dataset.scene='wandering';
 await Promise.all([wait(4600),openingSound]);
 stage.dataset.scene='talking';
 await wait(400);
 statusLine.textContent='토로가 인사드립니다';
 const ok=await play('speech');
 if(!ok)return;
 // A farewell look first, then the vanishing with its sound.
 stage.dataset.mood='sad';
 await wait(900);
 await vanish();
};
// The story: the first line gives way, and after a quiet pause Stephanie's narration streams in.
// About three minutes in, the line to the landing page writes itself in and stays.
const LANDING_AT = 180;
storyLine.onclick=async()=>{
 if(storyLine.classList.contains('leave'))return;
 storyLine.classList.add('leave');storyLine.setAttribute('aria-hidden','true');storyLine.tabIndex=-1;
 directLine.classList.add('leave');directLine.setAttribute('aria-hidden','true');directLine.tabIndex=-1;
 voice.preload='auto';voice.src=sources.narration;voice.load();
 if(!window.TORO_NARRATION)fetch('narration-levels.json?v=43').then(r=>r.json()).then(a=>{window.TORO_NARRATION=a;}).catch(()=>{});
 stage.dataset.scene='story';statusLine.textContent='';
 const reveal=()=>{if(link.classList.contains('show'))return;link.classList.add('show');showLine(link);statusLine.textContent='랜딩 페이지로 이동하려면 아래 문구를 눌러주세요';};
 const watch=()=>{if(voice.currentTime>=LANDING_AT){voice.removeEventListener('timeupdate',watch);reveal();}};
 voice.addEventListener('timeupdate',watch);
 await wait(1500);
 await play('narration');
 voice.removeEventListener('timeupdate',watch);
 reveal();
};
$('#open-caption').onclick=()=>$('#seal').click();
window.addEventListener('pagehide',()=>{if(cancelAudio)cancelAudio();});

{const url=destination();if(url){link.href=url;directLine.href=url;}writeLine(directLine);writeLine(storyLine);writeLine(link);}
