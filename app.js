'use strict';
const $ = s => document.querySelector(s);
const stage = $('#stage'), statusLine = $('#status'), mic = $('#mic'), type = $('#type'), form = $('form'), go = $('#go');
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let turn = 0, recognition, lastTopic = 0, cancelAudio, listenAllowed = true, started = false;
const explained = new Set();
const answers = [3,4,5,6,7,10,11];
const topics = [
 [11,/개인정보|개인 정보|저장|보관|기록|유출|해킹|음성 데이터|노트북|수강생 정보|학습 데이터/],
 [10,/인공지능|에이아이|\bai\b|gpu|지피유|발음|교정|채점|평가/],
 [7,/집에서|카페|원외|밖에서|어디서|어디에서|이용 장소|원내/],
 [4,/도입|가입|개인 결제|등록 절차|별도 결제|계약 방식/],
 [6,/새.{0,5}문제|문항|튜터|사진|일정표|문제 생성/],
 [5,/수업 구성|특강 구성|단계|커리큘럼|수업.{0,6}진행|과정/],
 [3,/강점|장점|차이|특징|뭐가 달|뭐 하는|뭐하는|어떤 솔루션|무슨|소개해/]
];
function classify(text){
 const s=text.toLowerCase().trim();
 if(/(가지|열지|이동하지|연결하지)\s*마|안 갈|안 가|나중에/.test(s))return 0;
 if(/(페이지|홈피|사이트|홈페이지).*(가자|갈래|가줘|가 줘|보여|열어|안내해|연결해|이동해|들어갈|가고 싶)/.test(s))return 9;
 if(/가격|금액|얼마|할인|점수 보장/.test(s))return 8;
 if(/^(다시|한번 더|한 번 더)( 말해| 설명해| 들려|요|줘|주세요|$)/.test(s)&&lastTopic)return lastTopic;
 return topics.find(([,re])=>re.test(s))?.[0]??8;
}
function stopListen(){stage.dataset.mode="idle";delete stage.dataset.heard;if(recognition){const old=recognition;recognition=null;old.onend=old.onerror=old.onresult=null;old.abort();}}
const retry = $('#retry'), panel = $('#tools'), voice = $('#voice');
let onTail, audioFrame=0;
// Speech breath: syllable beats are read from each clip's level track (25 frames per second).
const beatCache={}, INHALE=.15, EXHALE=.22;
function beatsFor(id){
 if(beatCache[id])return beatCache[id];
 const v=window.TORO_LEVELS?.[id]||[], s=v.map((x,i)=>i&&i<v.length-1?(v[i-1]+2*x+v[i+1])/4:x), beats=[];
 let trough=Infinity;
 for(let i=1;i<s.length-1;i++){
  trough=Math.min(trough,s[i]);
  if(s[i]>=s[i-1]&&s[i]>s[i+1]&&s[i]>=30&&s[i]-trough>=12){
   const last=beats[beats.length-1];
   if(last&&i-last.i<7){if(s[i]>last.v){last.i=i;last.v=s[i];last.t=(i+.5)/25;}continue;}
   beats.push({i,v:s[i],t:(i+.5)/25});trough=s[i];
  }
 }
 return beatCache[id]=beats;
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
function interrupt(){turn++;stopListen();if(cancelAudio)cancelAudio();return turn;}
function play(id){
 stage.dataset.mode=id===0?"opening":"speaking";
 stage.dataset.mood = ({1:'curious',2:'warm',8:'thoughtful',9:'warm',11:'thoughtful'})[id] || 'focused';
 return new Promise(resolve=>{
  let active=true, fallback=false, tone=0, previous=performance.now();
  const beats=id===0?[]:beatsFor(id);
  function animate(){
   if(!active)return;
   const level=voice.paused?0:(window.TORO_LEVELS[id]?.[Math.floor(voice.currentTime*25)]||0);
   const now=performance.now();
   tone+=(level/100-tone)*(1-Math.exp(-(now-previous)/450));previous=now;
   stage.style.setProperty('--voice-energy',String(id===0?0:tone));
   stage.style.setProperty('--breath',voice.paused?'0':breathAt(beats,voice.currentTime).toFixed(3));
   if(onTail && voice.duration-voice.currentTime<=(id===0?2:1.8))onTail();
   audioFrame=requestAnimationFrame(animate);
  }
  function finish(ok){
   if(!active)return;
   active=false;stage.dataset.mode="idle";cancelAnimationFrame(audioFrame);voice.onended=voice.onerror=null;
   retry.hidden=true;retry.onclick=null;cancelAudio=null;voice.pause();stage.style.setProperty('--voice-energy','0');stage.style.setProperty('--breath','0');resolve(ok);
  }
  function start(){
   retry.hidden=true;
   voice.play().catch(()=>{if(active){retry.hidden=false;retry.onclick=start;}});
  }
  const key=String(id).padStart(2,'0');
  cancelAudio=()=>finish(false);voice.onended=()=>finish(true);
  voice.onerror=()=>{
   if(!active)return;
   if(!fallback){fallback=true;voice.src='sound/'+key+'.wav';start();}
   else{retry.hidden=false;retry.onclick=()=>{voice.load();start();};}
  };
  const url=window.TORO_AUDIO?.[key] || 'audio/'+key+'.mp3';
  if(voice.getAttribute('src')!==url)voice.src=url;
  start();animate();
 });
}
function controls(){mic.hidden=!Recognition;type.hidden=false;go.hidden=false;}
function listen(){
 stage.dataset.mood='listening';
 if(stage.dataset.scene!=='talking')return;
 interrupt();controls();
 if(!Recognition||!listenAllowed){statusLine.textContent='글로 질문하거나 소개 페이지를 열어보세요';return;}
 const r=new Recognition();recognition=r;r.lang='ko-KR';r.continuous=false;r.interimResults=false;
 statusLine.textContent='듣고 있어요…';let retry=true;
 r.onstart=()=>{if(recognition===r)stage.dataset.mode='listening';};
 r.onspeechstart=()=>{if(recognition===r)stage.dataset.heard='yes';};
 r.onspeechend=()=>{if(recognition===r)delete stage.dataset.heard;};
 r.onresult=e=>{const t=e.results[0][0].transcript;stopListen();respond(t);};
 r.onerror=e=>{retry=false;if(e.error==='not-allowed'||e.error==='service-not-allowed')listenAllowed=false;statusLine.textContent='말하기를 다시 누르거나 글로 질문해 주세요';};
 r.onend=()=>{if(recognition===r){recognition=null;stage.dataset.mode="idle";delete stage.dataset.heard;if(retry)statusLine.textContent='말하려면 말하기를 눌러주세요';}};
 try{r.start()}catch{recognition=null;statusLine.textContent='글로 질문해 주세요';}
}
function destination(){try{const u=new URL(window.TORO_CONFIG.landingUrl);return /^https?:$/.test(u.protocol)?u.href:null;}catch{return null;}}
async function leave(id){
 const token=interrupt();form.hidden=true;mic.hidden=type.hidden=go.hidden=true;
 statusLine.textContent='토로가 인사드립니다';panel.hidden=true;
 const fade=()=>{if(token===turn)stage.dataset.scene='leaving';};
 onTail=fade;const speech=play(id);
 await speech;onTail=null;if(token!==turn)return;
 if(stage.dataset.scene!=='leaving'){fade();await wait(1800);}
 const url=destination();if(url){location.assign(url);return;}
 stage.dataset.scene='talking';controls();statusLine.textContent='소개 페이지 주소를 준비 중입니다. 계속 질문하실 수 있어요.';
}
const promptBox = $('#permission');
let promptSerial=0;
function closePrompt(){
 promptSerial++;promptBox.hidden=true;
 window.speechSynthesis?.cancel();
}
function askToOpen(){
 interrupt();panel.hidden=true;form.hidden=true;promptBox.hidden=false;
 const serial=++promptSerial;
 const question=promptBox.querySelector('p').textContent;
 const resume=()=>{if(serial===promptSerial&&!promptBox.hidden)listen();};
 if(!window.speechSynthesis || !window.SpeechSynthesisUtterance){resume();return;}
 const utterance=new SpeechSynthesisUtterance(question);
 utterance.lang='ko-KR';utterance.rate=.94;
 utterance.onend=utterance.onerror=resume;
 window.speechSynthesis.speak(utterance);
}
function confirmOpen(){
 if(promptBox.hidden)return;
 closePrompt();leave(9);
}
function declineOpen(){closePrompt();listen();}
$('#accept').onclick=confirmOpen;
$('#decline').onclick=declineOpen;
function affirmative(text){
 const value=text.toLowerCase().replace(/[\s.,!?。]+/g,'');
 return /^(?:(?:네|예|응|예스|yes|네네|그래요|그래|좋아요|좋습니다|오케이|okay|ok)(?:열어주세요|열어줘|부탁해요|보여주세요|연결해주세요|이동해주세요|가주세요)?|열어주세요|열어줘|연결해주세요|이동해주세요|보여주세요)$/.test(value);
}
async function respond(text){
 if(!promptBox.hidden){
  if(affirmative(text)){confirmOpen();return;}
  if(/아니|싫|나중|말고|됐|말아|하지 마|^no$/i.test(text)){declineOpen();return;}
  if(classify(text)===8 || classify(text)===9){askToOpen();return;}
  closePrompt();
 }
 const token=interrupt();form.hidden=true;panel.hidden=true;statusLine.textContent='질문을 듣고 있어요';let id=classify(text);
 const done=/질문.{0,4}(없|끝)|물어볼.{0,4}없|궁금한.{0,4}없|다 들었/.test(text);
 if(done && id!==9)id=8;
 if(!done && id!==0&&id!==9){
 try{const res=await fetch('/api/topic',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:text,previous:lastTopic}),signal:AbortSignal.timeout(4500)});if(res.ok){const j=await res.json();if([0,3,4,5,6,7,8,10,11].includes(j.topic))id=j.topic;}}catch{}
 }
 if(token!==turn)return;if(id===0){listen();return;}if(id===9){askToOpen();return;}
 const next=answers.find(n=>!explained.has(n));
 const replay=/다시|한\s*번\s*더/.test(text);
 if(id===8 || (next && explained.has(id) && !replay)){
  if(next)id=next;
  else if(done){askToOpen();return;}
  else{
   askToOpen();
   return;
  }
 }
 lastTopic=id;statusLine.textContent='토로가 답하고 있어요';const ok=await play(id);
 if(token===turn){if(ok){explained.add(id);listen();}else statusLine.textContent='음성을 재생하지 못했습니다. 다시 질문해 주세요.';}
}
$('#seal').onclick=async()=>{
 if(started)return;voice.muted=false;voice.volume=1;started=true;$('#seal').disabled=true;stage.dataset.scene='opening';statusLine.textContent='';
 const openingSound=play(0);
 await wait(3000);
 stage.dataset.scene='revealing';
 await wait(5000);
 stage.dataset.scene='wandering';
 await Promise.all([wait(4600),openingSound]);
 stage.dataset.scene='talking';statusLine.textContent='';
 const token=turn;controls();statusLine.textContent='토로가 인사드립니다';
 for(const id of [1,2]){if(token!==turn)return;await play(id);}
 if(token===turn)listen();
};
$('.toro').onclick=()=>{if(stage.dataset.scene!=='talking')return;controls();panel.hidden=!panel.hidden;if(panel.hidden)form.hidden=true;};
mic.onclick=()=>{panel.hidden=true;listenAllowed=true;form.hidden=true;listen();};type.onclick=()=>{interrupt();form.hidden=false;statusLine.textContent='궁금한 점을 적어주세요';$('#q').focus();};
form.onsubmit=e=>{e.preventDefault();const input=$('#q');const t=input.value.trim();if(t){input.value='';respond(t);}};
go.onclick=askToOpen;window.addEventListener('pagehide',interrupt);

$('#open-caption').onclick=()=>$('#seal').click();
