'use strict';
const $=id=>document.getElementById(id)
const media=$('media')
const songButtons=Object.keys(catalog).sort((a,b)=>catalog[a].title.localeCompare(catalog[b].title,'ja')).map(id=>{
 const {title,artist,sync}=catalog[id]
 const button=document.createElement('button'),name=document.createElement('b'),detail=document.createElement('small')
 button.dataset.song=id;button.setAttribute('aria-pressed','false')
 name.textContent=title;detail.textContent=artist;button.append(name,detail)
 $(sync?'withLyrics':'withoutLyrics').append(button)
 return button
})
$('withCount').textContent=$('withLyrics').childElementCount+'曲'
$('withoutCount').textContent=$('withoutLyrics').childElementCount+'曲'
function filterSongs(){
 $('withoutColumn').hidden=$('syncedOnly').checked
 $('count').textContent=$('syncedOnly').checked?$('withCount').textContent:songButtons.length+'曲'
}
filterSongs()
$('syncedOnly').onchange=filterSongs
$('browse').onclick=()=>document.querySelector('.library').scrollIntoView()
const paths={
 down:'M6 9l6 6 6-6',
 settings:'M4 7h7m4 0h5M4 17h3m4 0h9M11 4v6h4V4zM7 14v6h4v-6z',
 file:'M4 3h10l6 6v12H4zM14 3v6h6M12 18v-6m-3 3 3-3 3 3',
 full:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
 reset:'M5 5v14m14-14L8 12l11 7z',play:'M6 4v16l13-8z',stop:'M5 5h14v14H5z',
 mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0m-7 7v4m-4 0h8',
 sound:'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14',mute:'M3 9h4l5-5v16l-5-5H3zM16 10l5 5m0-5-5 5',
 award:'M5 3h14v5a7 7 0 0 1-14 0zM5 5H2q0 7 5 7m12-7h3q0 7-5 7m-5 3v6m-5 0h10',
 target:'M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 9-9m-4 0v4h4',
 wave:'M2 12h4l3-9 5 18 3-9h5',upload:'M12 16V3M7 8l5-5 5 5M4 15v5h16v-5'
}

const icon=k=>'<i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg></i>'
document.querySelectorAll('i').forEach(e=>e.outerHTML=icon(e.dataset.icon))
const canvas=document.querySelector('canvas'),g=canvas.getContext('2d'),dialog=document.querySelector('dialog')
let parts=[],notes=[],lines=[],duration=0,frames=[],preview=true,time=0,mode='',ctx,bus,mic,stream,backing,source,origin,index,timer,token=0,gate,delay,octave
const refrain='きらきらひかる　おそらのほしよ'
const demoLines=[
 refrain,'まばたきしては　みんなをみてる',refrain,
 refrain,'みんなのうたが　とどくといいな',refrain
]
const demoLyrics=[]
for(const line of demoLines){
 // Attach the phrase break to the next syllable so it takes no extra beat.
 const chars=[...line.replace('　','')]
 chars.forEach((c,i)=>{
   const start=demoNotes[demoLyrics.length].start
   demoLyrics.push({start,text:(i===0?'/':i===7?'　':'')+c})
 })
}
function guideNotes(p){
 return filterShortNotes(p.notes,Number($('minNote').value))
}
let currentPart
$('minNote').onchange=()=>select(currentPart)
function select(p){
 currentPart=p
 $('lyrics').dataset.key=''
 notes=guideNotes(p);duration=p.song?p.song.duration/1000:p.notes.at(-1).end+.35;lines=[]
 $('format').hidden=!p.song
 if(p.song){
   if(p.song.sync)lines=syncedLines(p.song.sync,p.notes)
   $('demo').hidden=false;$('demo').textContent=lines.length?'同期歌詞':'歌詞なし'
 }
 let group=[]
 for(const l of p.lyrics){
   if(!l.text||l.text.startsWith('@'))continue
   if(!group.length||/[\\/\r\n]/.test(l.text)||group.reduce((s,x)=>s+x.text.length,0)+l.text.length>18||l.start-group.at(-1).start>2){
     group=[];lines.push({start:l.start,group})
   }
   group.push({start:l.start,text:l.text.replace(/[\\/\r\n]/g,'')})
 }
 $('duration').textContent=clock(duration)
 reset()
 const removed=p.notes.length-notes.length
 const fallback=Number($('minNote').value)&&notes===p.notes
 $('info').textContent=(p.poly?'同時発音は最高音を採用します。':'')+
   (fallback?'全音が対象のため除去を見送りました。':removed?'短いノートを'+removed+'音除去しました。':'ヘッドホンを使うと、ガイド音のマイクへの回り込みを防げます。')
}
function clock(t){return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')}
function scores(result={}){
 for(const k of ['score','accuracy','coverage'])$(k).textContent=result[k]==null?'—':result[k].toFixed(k==='score'?1:0)+(k==='score'?' 点':' %')
}
function reset(){
 stop();frames=[];preview=!parts.length;time=preview?2.12:0
 $('state').textContent=preview?'プレビュー':'待機中';scores();draw()
}
function draw(){
 const w=canvas.clientWidth,h=canvas.clientHeight,r=devicePixelRatio
 if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){canvas.width=Math.round(w*r);canvas.height=Math.round(h*r)}
 g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,w,h)
 const head=w*.39,scale=w/(w<600?5:8),x=t=>head+(t-time)*scale
 let first=Math.max(0,atTime(notes,time-head/scale)),last=Math.max(first,atTime(notes,time+(w-head)/scale))
 let min=128,max=0
 for(let i=first;i<=last;i++){min=Math.min(min,notes[i].key);max=Math.max(max,notes[i].key)}
 const step=h/Math.max(13,max-min+4),mid=Math.round((max+min)/2),y=k=>h/2-(k-mid)*step
 g.font='12px Segoe UI';g.textBaseline='middle'
 for(let k=0;k<128;k++){
   const yy=y(k);if(yy<0||yy>h)continue
   g.fillStyle=k%12===0?'#789bc455':'#789bc429';g.fillRect(0,yy,w,1)
   if([0,4,7,9].includes(k%12)&&step>=9){
     g.fillStyle='#9cb1cf';g.fillText('C D EF G A B'[k%12]+(Math.floor(k/12)-1),10,yy)
   }
 }
 g.save();g.beginPath();g.rect(36,0,w-36,h);g.clip()
 for(let i=first;i<=last;i++){
   const n=notes[i],height=Math.min(13,step*.72)
   g.fillStyle='#ffd35d';g.shadowColor='#ffb32966';g.shadowBlur=7
   g.beginPath();g.roundRect(x(n.start)+2,y(n.key)-height/2,Math.max(2,x(n.end)-x(n.start)-4),height,5);g.fill()
 }
 g.shadowColor='#45ffe6';g.shadowBlur=9;g.strokeStyle='#48ffed';g.lineWidth=3;g.beginPath()
 let prev=null,dot
 for(let i=Math.max(0,Math.floor((time-head/scale)*100));i<=Math.round(time*100);i++){
   let k=frames[i]
   if(preview){
     const n=notes[atTime(notes,i/100)]
     if(!n||i/100>=n.end){prev=null;continue}
     k=n.key+.16*Math.sin(i*.27)+.08*Math.sin(i*.6)-1.1*Math.exp(-(i/100-n.start)*15)
   }
   if(k==null){prev=null;continue}
   if(octave&&!preview){const n=notes[atTime(notes,i/100)];if(n)k-=12*Math.round((k-n.key)/12)}
   const p=[x(i/100),y(k)]
   if(prev==null||Math.abs(prev-k)>4)g.moveTo(...p);else g.lineTo(...p)
   prev=k;dot=p
 }
 g.stroke();g.fillStyle='#76fff3';g.fillRect(head-1,0,2,h)
 g.beginPath();g.moveTo(head-7,0);g.lineTo(head+7,0);g.lineTo(head,9);g.fill()
 if(dot&&dot[0]>head-scale*.12){g.fillStyle='white';g.beginPath();g.arc(...dot,5,0,7);g.fill()}
 g.restore()
 $('elapsed').textContent=clock(Math.max(0,time));document.querySelector('progress').value=Math.max(0,time/duration)
 const l=lyricIndex(lines,time)
 const active=lines[l]?.group||[]
 const done=active.filter(a=>a.start<=time).map(a=>a.text).join('')
 const todo=active.filter(a=>a.start>time).map(a=>a.text).join('')
 const next=l<0?null:lines[l+1]
 const signature=JSON.stringify([done,todo,l,lines.length,next?.start,media.hidden])
 if($('lyrics').dataset.key!==signature){
   const span=document.createElement('span');span.textContent=done
   $('lyrics').replaceChildren(span,todo||(!active.length&&media.hidden?$('name').textContent:''))
   $('lyrics').hidden=!$('lyrics').textContent
   $('next').textContent=next?.group.map(a=>a.text).join('')||''
   $('lyrics').dataset.key=signature
 }
}
new ResizeObserver(draw).observe(canvas)
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen()
$('open').onclick=()=>$('midi').click()
for(const button of songButtons)button.onclick=()=>{
 const song=catalog[button.dataset.song]
 let data
 if(song.midi){
   const bytes=Uint8Array.from(atob(song.midi),c=>c.charCodeAt(0))
   data=parseMidi(bytes.buffer)
 }else{
   const notes=song.notes.map(([start,end,key])=>({start:start/1000,end:end/1000,key}))
   data=[{song,notes,lyrics:[],name:'ピアノ',t:1,ch:'1'}]
 }
 applyPart(data,data[0],song.title,button)
 window.scrollTo(0,0)
}
let selectedPart,audition
const picker=$('picker')
function partName(p){
 if(p.song)return 'ピアノ'
 return 'Tr '+p.t+' ・ Ch '+p.ch+(p.name?'　'+p.name:'')
}
function applyPart(data,p,song,source){
 if(data!==parts){
   for(const button of songButtons)button.setAttribute('aria-pressed',String(button===source))
   parts=data;$('name').textContent=song;$('demo').hidden=true
   $('clear').click()
 }else if(p===selectedPart)return
 selectedPart=p
 $('partName').textContent=partName(p)
 $('part').title=partName(p)+' のみを採点'
 select(p)
}
function stopAudition(){
 if(!audition)return
 clearTimeout(audition.timer)
 audition.gain.disconnect()
 audition.button.innerHTML=icon('play')+'試聴'
 audition=null
}
async function listen(p,button){
 const playing=audition?.button===button
 stopAudition()
 if(playing)return
 try{
   ctx??=new AudioContext({latencyHint:'interactive'})
   const gain=ctx.createGain()
   audition={gain,button}
   button.innerHTML=icon('stop')+'停止'
   await ctx.resume()
   if(audition?.gain!==gain)return
   gain.gain.value=.06;gain.connect(ctx.destination)
   const sample=guideNotes(p)
   const start=ctx.currentTime+.04,offset=start-sample[0].start
   const end=Math.min(start+8,offset+sample.at(-1).end)
   for(const n of sample){
     if(offset+n.start>=end)break
     playNote(n,offset,gain,end)
   }
   audition.timer=setTimeout(stopAudition,(end-start+.12)*1000)
 }catch{
   if(audition?.button===button)stopAudition()
   $('partHint').textContent='試聴できませんでした。音声出力を確認してください。'
 }
}
function choosePart(data,song){
 const initial=data===parts?selectedPart:data[0]
 $('songName').textContent=song
 function hint(p){
   $('partHint').textContent=p.poly?'同時に始まる音は最高音だけを採点します。':''
 }
 hint(initial)
 $('partList').replaceChildren()
 data.forEach((p,i)=>{
   const row=document.createElement('div'),label=document.createElement('label')
   const radio=document.createElement('input'),text=document.createElement('span')
   const detail=document.createElement('small'),button=document.createElement('button')
   row.className='row'
   radio.type='radio';radio.name='vocal';radio.value=i;radio.checked=p===initial
   radio.onchange=()=>{stopAudition();hint(p)}
   text.textContent=partName(p)
   const sample=guideNotes(p)
   detail.textContent=sample.length+'音 ・ '+clock(sample[0].start)+' から'+(p.poly?' ・ 同時発音あり':'')
   text.append(detail);label.append(radio,text)
   button.type='button';button.innerHTML=icon('play')+'試聴'
   button.onclick=()=>{
     if(!radio.checked)radio.click()
     listen(p,button)
   }
   row.append(label,button);$('partList').append(row)
 })
 $('choosePart').onsubmit=e=>{
   e.preventDefault()
   const p=data[e.currentTarget.elements.vocal.value]
   picker.close()
   applyPart(data,p,song)
 }
 picker.showModal()
 $('partList').querySelector(':checked').focus()
}
$('cancelPart').onclick=()=>picker.close()
picker.onclose=()=>{
 stopAudition()
 $('partList').replaceChildren()
 $('choosePart').onsubmit=null
}
$('midi').onchange=async e=>{
 const f=e.target.files[0];if(!f)return
 e.target.value=''
 try{
   const data=parseMidi(await f.arrayBuffer()),song=f.name.replace(/\.midi?$/i,'')
   if(data.length===1)applyPart(data,data[0],song)
   else choosePart(data,song)
 }catch(err){$('info').textContent=err.message}
}
$('part').onclick=()=>choosePart(parts,$('name').textContent)
$('settings').onclick=async()=>{
 dialog.showModal()
 const devices=await navigator.mediaDevices?.enumerateDevices()||[],old=$('device').value
 $('device').length=1
 devices.filter(d=>d.kind==='audioinput'&&d.deviceId).forEach((d,i)=>$('device').add(new Option(d.label||'マイク '+(i+1),d.deviceId)))
 $('device').value=old
}
$('clear').onclick=()=>{backing=null;$('back').value='';$('backName').textContent='MIDIと同じ開始位置の伴奏を選択してください。'}
$('back').onchange=async e=>{
 const f=e.target.files[0];if(!f)return
 backing=null;$('backName').textContent='読み込み中…'
 try{ctx??=new AudioContext();const b=await ctx.decodeAudioData(await f.arrayBuffer());if(e.target.files[0]===f){backing=b;$('backName').textContent=f.name}}
 catch{$('backName').textContent='読み込めませんでした。'}
}

function lock(){
 for(const id of ['open','settings','upload','format','browse'])$(id).disabled=!!mode
 for(const button of songButtons)button.disabled=!!mode
 $('part').disabled=!!mode||!parts.length
 $('sing').disabled=!!mode&&mode!=='sing';$('play').disabled=!!mode&&mode!=='play'
 $('sing').innerHTML=mode==='sing'?icon('stop')+'採点終了':icon('mic')+'採点スタート'
 $('play').innerHTML=mode==='play'?icon('stop')+'停止':icon('play')+'お手本'
}
function stop(){
 token++;clearInterval(timer)
 media.pause();media.hidden=true
 if(media.hasAttribute('src')){media.removeAttribute('src');media.load()}
 stream?.getTracks().forEach(t=>t.stop());stream=null
 if(mic){mic.port.onmessage=null;mic.disconnect();mic=null}
 bus?.disconnect();bus=null;source?.stop();source=null;mode='';lock()
}
function finish(){
 const scored=mode!=='play'
 stop()
 $('state').textContent=scored?'採点結果':'停止中'
 if(scored){
   const result=grade(notes,frames,time,octave);scores(result)
   if(time<duration-.01)$('state').textContent='途中結果'
   $('info').textContent=(result.error==null?'歌声を検出できませんでした。マイクや入力の下限を確認してください。':'平均音程誤差 '+result.error.toFixed(1)+' セント　｜　正確率は検出した歌声のうち ±'+pitchToleranceCents+' セント以内の割合です。')+' バーをクリックして振り返れます。'
 }
 draw()
}
function volume(){
 media.volume=Number($('volume').value)/100
 if(bus)bus.gain.value=$('volume').value/500
 $('mute').innerHTML=icon(+$('volume').value?'sound':'mute')
}
$('volume').oninput=volume
$('mute').onclick=()=>{$('volume').value=+$('volume').value?0:35;volume()}
// Piano strings: slightly detuned unison, stretched partials and a short hammer attack.
const pianoPartials=[1,.56,.31,.16,.11,.065,.045,.03]
function playNote(n,offset,output,until=Infinity){
 const a=offset+n.start,b=Math.min(offset+n.end,until)
 if(b<=a)return
 const f=440*2**((n.key-69)/12)
 const attack=Math.min(a+.005,(a+b)/2)
 const release=Math.min(b+.18,until+.1)
 const damper=ctx.createGain()
 damper.gain.setValueAtTime(1,b).exponentialRampToValueAtTime(.001,release)
 damper.connect(output)
 function string(h,level,cents){
   const hz=f*h*Math.sqrt(1+.00018*(h*h-1))*2**(cents/1200)
   if(hz>=ctx.sampleRate/2)return
   const osc=ctx.createOscillator(),env=ctx.createGain()
   osc.frequency.value=hz
   // Higher harmonics fade first, leaving a softer sustained tone.
   const decay=(.65+.38*h**1.5)*Math.sqrt(f/440)
   const end=Math.min(release,attack+10/decay)
   env.gain.setValueAtTime(0,a).linearRampToValueAtTime(level,attack)
     .exponentialRampToValueAtTime(level*Math.exp(-decay*(end-attack)),end)
   osc.connect(env).connect(damper)
   osc.start(a);osc.stop(end)
 }
 pianoPartials.forEach((level,i)=>string(i+1,i===0 ? .64 : level,0))
 string(1,.36,2.4)
}
function schedule(){
 while(index<notes.length&&notes[index].start+origin<ctx.currentTime+1){
   playNote(notes[index++],origin,bus)
 }
}
function prepareMedia(song,format){
 return new Promise(resolve=>{
   const timeout=setTimeout(()=>complete(false),8000)
   function complete(ok){
     clearTimeout(timeout)
     media.oncanplay=media.onerror=media.onemptied=null
     resolve(ok&&Math.abs(media.duration-song.duration/1000)<.3)
   }
   media.oncanplay=()=>complete(true)
   media.onerror=media.onemptied=()=>complete(false)
   media.src='20261222/'+format+'/'+encodeURIComponent(song.file)+'.'+format
   media.preload='auto'
 })
}
let loaded=false
async function start(kind,file){
 if(mode){finish();return}
 const id=++token;mode=kind;lock();preview=false;frames=[];scores();time=0;draw()
 gate=10**(Number($('gate').value)/20);delay=Number($('delay').value)/1000;octave=$('oct').checked
 $('info').textContent=kind==='file'?'解析中…':'ヘッドホンを使い、ガイドに合わせて歌ってください。'
 $('state').textContent='準備中'
 try{
   ctx??=new AudioContext({latencyHint:'interactive'})
   await ctx.resume();if(id!==token)return
   const rate=ctx.sampleRate,d=detector(rate)
   function analyze(data,i,offset){
     if(i>=0&&offset>=0&&offset+d.length<=data.length)frames[i]=d.detect(data,offset,gate)
   }
   if(kind==='file'){
     const audio=await ctx.decodeAudioData(await file.arrayBuffer())
     const data=audio.getChannelData(0)
     for(let i=0;i<duration*100;i++){
       if(id!==token)return
       analyze(data,i,Math.round((i/100+delay)*rate-d.length/2))
       if(i%250===0){time=i/100;$('state').textContent='解析 '+Math.floor(time/duration*100)+'%';draw();await new Promise(r=>setTimeout(r,0))}
     }
     if(id===token){time=duration;finish()}return
   }
   const format=$('format').value
   const useMedia=currentPart.song&&format!=='guide'
   const videoDelay=format==='mp4'?(currentPart.song?.videoDelay||0)/1000:0
   const ready=useMedia&&await prepareMedia(currentPart.song,format)
   if(id!==token)return
   if(useMedia&&!ready)$('info').textContent=format.toUpperCase()+'を読み込めないため、ガイド音で演奏します。'
   let playing=false
   if(kind==='sing'){
     if(!loaded){
       const url='data:text/javascript;base64,'+btoa(`class Capture extends AudioWorkletProcessor{
        constructor(){super();this.buf=new Float32Array(512);this.i=0}
        process(inputs){
         const x=inputs[0][0]
         if(x)for(let j=0;j<x.length;j++){
           this.buf[this.i++]=x[j]
           if(this.i===512){this.port.postMessage([currentFrame+j-511,this.buf]);this.i=0}
         }
         return true
        }
       } registerProcessor('capture',Capture)`)
       await ctx.audioWorklet.addModule(url);loaded=true
     }
     if(id!==token)return
     const input=await navigator.mediaDevices.getUserMedia({audio:{deviceId:$('device').value||undefined,autoGainControl:false,noiseSuppression:false,echoCancellation:false,channelCount:1}})
     if(id!==token){input.getTracks().forEach(t=>t.stop());return}
     stream=input;mic=new AudioWorkletNode(ctx,'capture')
     const buf=new Float32Array(d.length+512)
     ctx.createMediaStreamSource(stream).connect(mic).connect(ctx.destination)
     mic.port.onmessage=({data:[frame,chunk]})=>{
       if(ready&&(!playing||media.readyState<3))return
       buf.copyWithin(0,512);buf.set(chunk,d.length)
       const base=(origin+delay)*rate-d.length/2
       let i=Math.ceil((frame-d.length-base)*100/rate)
       for(;;i++){
         const offset=Math.round(base+i*rate/100-frame+d.length)
         if(offset>=512)break
         analyze(buf,i,offset)
       }
     }
   }
   origin=ctx.currentTime+1.5;index=0
   bus=ctx.createGain();bus.connect(ctx.destination);volume()
   if(backing){source=ctx.createBufferSource();source.buffer=backing;source.connect(ctx.destination);source.start(origin)}
   if(ready){
     media.hidden=format!=='mp4'
     timer=setTimeout(async()=>{
       if(id!==token)return
       try{
         await media.play()
         if(id===token)playing=true
       }catch{
         if(id===token){stop();draw();$('state').textContent='停止中';$('info').textContent='音源を再生できませんでした。ガイド音を選択してください。'}
       }
     },1500)
   }else{schedule();timer=setInterval(schedule,150)}
   let last=-1
   function tick(){
     if(id!==token)return
     if(ready&&media.error){
       stop();draw();$('state').textContent='停止中';$('info').textContent='音源の読み込みが中断されました。';return
     }
     if(ready&&playing&&!media.ended)origin=ctx.currentTime-media.currentTime+videoDelay
     const t=ready&&!playing?Math.min(0,ctx.currentTime-origin):ctx.currentTime-origin
     time=Math.min(duration,t)
     $('state').textContent=t<0?'開始まで '+Math.ceil(-t):kind==='sing'?'採点中':'お手本再生'
     if(kind==='sing'&&t-last>.25){scores(grade(notes,frames,t-.05-Math.max(0,delay),octave));last=t}
     if(t>=duration+(kind==='sing'?Math.max(0,delay)+.08:0)){finish();return}
     draw();requestAnimationFrame(tick)
   }
   tick()
 }catch(err){
   if(id!==token)return
   stop();$('state').textContent='エラー';$('info').textContent=(kind==='sing'?'マイクの接続とブラウザの許可を確認してください。':'音声を読み込めませんでした。')+err.message
 }
}
$('reset').onclick=reset
$('sing').onclick=()=>start('sing')
$('play').onclick=()=>start('play')
$('upload').onclick=()=>$('voice').click()
$('voice').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)start('file',file)}
const progress=document.querySelector('progress')
progress.style.cursor='pointer'
progress.onclick=e=>{if(!mode){time=duration*e.offsetX/progress.clientWidth;draw()}}
select({notes:demoNotes,lyrics:demoLyrics})
