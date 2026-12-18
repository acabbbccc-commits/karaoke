const {detector,grade,parseMidi}=require('./core')
const assert=require('node:assert/strict')
const {filterShortNotes}=require('./core')
const shortTest=[{start:0,end:.039},{start:10,end:10.04},{start:11,end:11.5}]
assert.deepEqual(filterShortNotes(shortTest,40),shortTest.slice(1))
assert.equal(filterShortNotes(shortTest,0).length,3)
assert.equal(filterShortNotes(shortTest,600).length,3)
const midi=Buffer.from('4d546864000000060000000100604d54726b000000130090456060ff51030f42406080450000ff2f00','hex')
const notes=parseMidi(Uint8Array.from(midi).buffer)[0].notes
assert.equal(notes[0].end,1.5)
assert.equal(grade(notes,[],2).score,0)
assert.equal(grade(notes,Array(150).fill(57),2,true).score,100)
const gradeOffset=cents=>grade(notes,Array(150).fill(69+cents/100),2)
for(const sign of [-1,1]){
 assert.equal(gradeOffset(sign*30).score,100)
 assert.equal(gradeOffset(sign*75).accuracy,100)
 assert.equal(gradeOffset(sign*76).accuracy,0)
}
assert.ok(gradeOffset(100).score>50 && gradeOffset(100).score<60)
assert.ok(gradeOffset(200).score<5)
// Same channel across tracks and two channels within a track.
function track(name,events){
 const body=Buffer.from([0,255,3,name.length,...Buffer.from(name),...events,0,255,47,0])
 return Buffer.concat([Buffer.from('MTrk'),Buffer.from([0,0,0,body.length]),body])
}
const multi=Buffer.concat([
 Buffer.from('4d54686400000006000100020060','hex'),
 track('Piano',[0,144,60,96,0x82,32,128,60,0]),
 track('Band',[0,144,67,96,48,145,69,96,0x81,64,129,69,0,48,128,67,0])
])
const parts=parseMidi(Uint8Array.from(multi).buffer)
assert.equal(parts.length,3)
const vocal=parts.find(p=>p.t===2&&p.ch==='2')
assert.deepEqual(vocal.notes,[{key:69,start:.25,end:1.25}])
assert.equal(grade(vocal.notes,Array(150).fill(69),2).score,100)
let max=0
for(const rate of [44100,48000]){
 const d=detector(rate)
 assert.equal(d.detect(new Float32Array(d.length)),null)
 for(let k=36;k<=84;k++){
   const hz=440*2**((k-69)/12)
   const audio=Float32Array.from({length:d.length},(_,i)=>{
     const x=2*Math.PI*i*hz/rate
     return .35*Math.sin(x)+.23*Math.sin(2*x)+.14*Math.sin(3*x)
   })
   const err=Math.abs(d.detect(audio)-k)*100
   max=Math.max(max,err)
 }
}
console.log('max cents',max)
assert.ok(max<3)
// Deterministic vibrato, changing harmonics and additive noise.
let seed=42,phase=0
const rate=48000,det=detector(rate),errors=[]
const target=t=>57+.4*Math.sin(2*Math.PI*5*t)
const voice=Float32Array.from({length:rate*3},(_,i)=>{
 const t=i/rate
 phase+=2*Math.PI*440*2**((target(t)-69)/12)/rate
 seed=(1664525*seed+1013904223)>>>0
 return .25*Math.sin(phase)+(.25+.1*Math.cos(4*t))*Math.sin(2*phase)+.12*Math.sin(3*phase)+.04*(seed/2**31-1)
})
for(let i=0;i+det.length<voice.length;i+=480){
 errors.push(Math.abs(det.detect(voice,i)-target((i+det.length/2)/rate))*100)
}
errors.sort((a,b)=>a-b)
console.log('vibrato p95 cents',errors[Math.floor(errors.length*.95)])
assert.ok(errors[Math.floor(errors.length*.95)]<15)
if(process.argv.includes('--ui'))run().catch(e=>{console.error(e);process.exit(1)})
async function run(){
 const b=await require('playwright').chromium.launch({channel:'msedge',args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
 const p=await b.newPage({viewport:{width:1280,height:900}})
 const errors=[]
 p.on('pageerror',e=>{console.error(e);errors.push(e)})
 await p.goto(require('url').pathToFileURL(__dirname+(process.argv.includes('--bundle')?'/Pitchline.html':'/index.html')).href)
 await p.screenshot({path:'preview.jpg'})
 assert.equal(await p.locator('#name').textContent(),'きらきら星')
 assert.equal(await p.locator('#duration').textContent(),'0:48')
 const refrain='きらきらひかる　おそらのほしよ'
 const expected=[refrain,'まばたきしては　みんなをみてる',refrain,refrain,'みんなのうたが　とどくといいな',refrain]
 for(const [i,line] of expected.entries()){
   await p.evaluate(i=>{time=.25+i*8;draw()},i)
   assert.equal(await p.locator('#lyrics').textContent(),line)
   assert.equal(await p.locator('#lyrics span').textContent(),line[0])
   assert.equal(await p.locator('#next').textContent(),expected[i+1]||'')
 }
 await p.setInputFiles('#midi',{name:'test.mid',mimeType:'audio/midi',buffer:midi})
 await p.waitForSelector('h1:text("test")')
 await p.click('#sing')
 await p.waitForTimeout(4200)
 console.log(await p.locator('#info').innerText())
 assert.equal(await p.locator('#state').innerText(),'採点結果')
 const wav=Buffer.alloc(44+48000*3)
 wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8)
 ;[16,65537,48000,96000,1048578].forEach((x,i)=>wav.writeUInt32LE(x,16+i*4))
 wav.write('data',36);wav.writeUInt32LE(wav.length-44,40)
 for(let i=0;i<72000;i++)wav.writeInt16LE(16000*Math.sin(2*Math.PI*i*440/48000),44+i*2)
 await p.setInputFiles('#voice',{name:'test.wav',mimeType:'audio/wav',buffer:wav})
 await p.waitForTimeout(800)
 console.log(await p.locator('#score').innerText())
 assert.match(await p.locator('#score').innerText(),/100/)
 await p.setInputFiles('#midi',{name:'band.mid',mimeType:'audio/midi',buffer:multi})
 const picker=p.locator('#picker')
 await picker.waitFor()
 assert.equal(await picker.locator('input').count(),3)
 const row=picker.locator('.row').filter({hasText:'Tr 2 ・ Ch 2'})
 await row.getByText('試聴').click()
 await row.getByText('停止').waitFor()
 assert.ok(await row.locator('input').isChecked())
 await picker.getByText('採点基準に設定').click()
 assert.match(await p.locator('#partName').innerText(),/Tr 2 ・ Ch 2/)
 assert.equal(await p.locator('#score').innerText(),'—')
 async function checkScore(expected){
   await p.setInputFiles('#voice',{name:'same.wav',mimeType:'audio/wav',buffer:wav})
   await p.waitForSelector('#state:text("採点結果")')
   assert.equal(await p.locator('#score').innerText(),expected)
 }
 await checkScore('100.0 点')
 await p.click('#part')
 await picker.getByText('Piano').click()
 await p.click('#cancelPart')
 assert.equal(await p.locator('#score').innerText(),'100.0 点')
 await p.click('#part')
 assert.ok(await row.locator('input').isChecked())
 await picker.getByText('Piano').click()
 await picker.getByText('採点基準に設定').click()
 assert.equal(await p.locator('#score').innerText(),'—')
 await checkScore('0.0 点')
 console.log('MIDI selection: vocal 100, piano 0')
 assert.equal(errors.length,0)
 await b.close()
}
