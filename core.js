'use strict';
function parseMidi(buffer){
 const v=new DataView(buffer); let pos=0, limit=v.byteLength
 const fail=()=>{throw Error('MIDIの形式またはデータが正しくありません。')}
 function read(n){
   if(pos+n>limit) fail()
   let x=0; while(n--) x=x*256+v.getUint8(pos++)
   return x
 }
 function variable(){
   let x=0
   for(let i=0;i<4;i++){const b=read(1); x=x*128+(b&127); if(b<128)return x}
   fail()
 }
 function decode(n){
   const bytes=new Uint8Array(buffer,pos,n)
   try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
   catch{return new TextDecoder('shift_jis').decode(bytes)}
 }
 if(read(4)!==0x4d546864) fail()
 const header=read(4),format=read(2),tracks=read(2),ppq=read(2)
 if(header<6||format>1||!ppq||ppq&32768) throw Error('SMF形式 0・1（四分音符基準）のMIDIを選択してください。')
 pos=8+header
 const tempos=[{tick:0,us:500000}],parts=[],lyrics=[]
 for(let t=1;t<=tracks;t++){
   limit=v.byteLength
   if(read(4)!==0x4d54726b) fail()
   const len=read(4); limit=pos+len
   if(limit>v.byteLength) fail()
   let tick=0,status=0,name=''
   const active={},channels={}
   while(pos<limit){
     tick+=variable()
     let b=read(1)
     if(b<128){if(!status) fail();pos--;b=status}
     status=b<240?b:0
     if(b===255||b===240||b===247){
       const type=b===255?read(1):-1,n=variable()
       if(pos+n>limit)fail()
       if(type===81&&n===3){const us=read(3);if(!us)fail();tempos.push({tick,us});continue}
       if(type===3)name=decode(n)
       if(type===5)lyrics.push({tick,t,text:decode(n)})
       pos+=n;continue
     }
     if(b>=240)fail()
     const op=b>>4,ch=(b&15)+1,key=read(1),value=op===12||op===13?0:read(1)
     if(key>127||value>127)fail()
     const id=ch*128+key
     if(op===9&&value)active[id]=tick
     else if((op===8||op===9)&&id in active){
       if(tick>active[id])(channels[ch]??=[]).push({key,start:active[id],end:tick})
       delete active[id]
     }
   }
   for(const [ch,notes] of Object.entries(channels)) parts.push({t,ch,name,notes})
 }
 if(!parts.length)throw Error('歌唱ノートが見つかりません。')
 tempos.sort((a,b)=>a.tick-b.tick)
 let last=tempos[0];last.sec=0
 for(const e of tempos){e.sec=last.sec+(e.tick-last.tick)*last.us/1e6/ppq;last=e}
 function seconds(tick){
   let a=0,b=tempos.length
   while(b-a>1){const m=(a+b)>>1;if(tempos[m].tick<=tick)a=m;else b=m}
   const e=tempos[a];return e.sec+(tick-e.tick)*e.us/1e6/ppq
 }
 for(const p of parts){
   p.notes.sort((a,b)=>a.start-b.start||b.key-a.key)
   const mono=[]
   for(const n of p.notes){
     const prev=mono.at(-1)
     n.start=seconds(n.start);n.end=seconds(n.end)
     if(prev?.start===n.start)continue
     if(prev)prev.end=Math.min(prev.end,n.start)
     mono.push(n)
   }
   p.poly=mono.length!==p.notes.length;p.notes=mono
   p.lyrics=lyrics.filter(l=>l.t===p.t)
   if(!p.lyrics.length)p.lyrics=lyrics
   p.lyrics=p.lyrics.map(l=>({start:seconds(l.tick),text:l.text})).sort((a,b)=>a.start-b.start)
 }
 return parts.sort((a,b)=>rank(b)-rank(a))
 function rank(p){return (/vocal|melody|歌|メロ/i.test(p.name)?4:0)+(p.ch==='10'?0:2)+Number(!p.poly)}
}

// Low-pass before decimation. Fixed comparison window for YIN's normalized difference.
function detector(rate){
 const stride=Math.max(1,Math.floor(rate/12000)),sr=rate/stride
 const hi=Math.ceil(sr/60),lo=Math.floor(sr/1100),size=hi*3
 const x=new Float64Array(size),d=new Float64Array(hi+2)
 const raw=new Float64Array(hi+2),length=size*stride
 function detect(samples,offset=0,gate=.005){
   let mean=0,power=0
   for(let i=0;i<size;i++){
     let y=0;for(let j=0;j<stride;j++)y+=samples[offset++]
     y/=stride;x[i]=y;mean+=y;power+=y*y
   }
   const rms=Math.sqrt(Math.max(0,power/size-(mean/size)**2))
   if(!(rms>gate))return null
   let total=0,best=lo
   d[0]=1
   for(let k=1;k<=hi+1;k++){
     let sum=0
     for(let j=0;j<hi*2-1;j++){const z=x[j]-x[j+k];sum+=z*z}
     raw[k]=sum;total+=sum;d[k]=total?sum*k/total:1
     if(k>lo){
       if(d[k-1]<d[best])best=k-1
       if(d[k-1]<.14&&d[k]>=d[k-1]){best=k-1;break}
     }
   }
   if(d[best]>.28)return null
   // Interpolate the original minimum to avoid bias from cumulative normalization.
   const a=raw[best-1],b=raw[best],c=raw[best+1]
   const lag=best+Math.max(-.5,Math.min(.5,.5*(a-c)/(a+c-2*b)||0))
   const hz=sr/lag
   return hz>=59&&hz<=1110?69+12*Math.log2(hz/440):null
 }
 return {length,detect}
}
function filterShortNotes(notes,minMs){
 if(!minMs)return notes
 const kept=notes.filter(n=>(n.end-n.start)*1000+1e-7>=minMs)
 return kept.length?kept:notes
}

function atTime(notes,t){
 let a=-1,b=notes.length
 while(b-a>1){const m=(a+b)>>1;if(notes[m].start<=t)a=m;else b=m}
 return a
}
const pitchToleranceCents=75
function grade(notes,frames,until,octave=false){
 let count=0,voiced=0,hits=0,points=0,abs=0
 for(const n of notes){
   if(n.start>=until)break
   const trim=Math.min(.06,(n.end-n.start)*.16)
   for(let i=Math.ceil((n.start+trim)*100);i<Math.min(until,n.end-trim)*100;i++){
     count++
     const pitch=frames[i]
     if(pitch==null)continue
     voiced++
     let delta=pitch-n.key
     if(octave)delta-=12*Math.round(delta/12)
     const cents=Math.abs(delta)*100
     abs+=cents
     if(cents<=pitchToleranceCents)hits++
     points+=Math.exp(-.5*(Math.max(0,cents-30)/65)**2)
   }
 }
 return {score:count?points*100/count:null,coverage:count?voiced*100/count:null,accuracy:voiced?100*hits/voiced:null,error:voiced?abs/voiced:null}
}
// The piano arrangements omit verses and change tempo. Each cue indexes a
// nonempty LRC line and a half-open range of notes in this particular recording.
function syncedLines(sync,notes){
 const {texts}=sync
 const result=[]
 let previous=0
 for(const [line,first,after] of sync.cues){
   if(!texts?.[line]||first<previous||after<=first||after>notes.length)return []
   const start=notes[first].start,end=notes[after-1].end
   result.push({start,end,group:[{start,text:texts[line]}]})
   previous=after
 }
 return result
}
function lyricIndex(lines,time){
 const i=atTime(lines,time)
 if(i>=0&&(lines[i].end==null||time<lines[i].end))return i
 const next=lines[i+1]
 return next&&(next.end==null||next.start-time<=2.5)?i+1:-1
}
if(typeof module!=='undefined')module.exports={parseMidi,detector,grade,filterShortNotes,syncedLines,lyricIndex}
