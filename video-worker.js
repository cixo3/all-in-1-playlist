"use strict";
// Offline encoder. All media timestamps are derived from PCM sample counts.
const RATE=48000,FPS=24,VT=90000;
const enc=new TextEncoder();
const bytes=(...a)=>Uint8Array.from(a);
const cat=(...a)=>{a=a.flat();const b=new Uint8Array(a.reduce((n,x)=>n+x.length,0));let p=0;for(const x of a){b.set(x,p);p+=x.length;}return b;};
const u16=n=>bytes(n>>>8,n),u24=n=>bytes(n>>>16,n>>>8,n),u32=n=>bytes(n>>>24,n>>>16,n>>>8,n),u64=n=>cat(u32(Math.floor(n/4294967296)),u32(n%4294967296));
const str=s=>enc.encode(s),zero=n=>new Uint8Array(n);
const box=(type,...parts)=>{const content=cat(...parts);return cat(u32(content.length+8),str(type),content);};
const full=(type,v,flags,...p)=>box(type,bytes(v),u24(flags),...p);
const fixed=n=>u32(n*65536);
const matrix=cat(fixed(1),zero(12),fixed(1),zero(12),u32(0x40000000));
const lang=u16(0x55c4);
const descriptor=(tag,data)=>{let n=data.length,a=[n&127];while((n>>=7))a.unshift((n&127)|128);return cat(bytes(tag,...a),data);};
// Some WebKit AAC encoders return an MPEG-4 ES_Descriptor instead of the
// raw AudioSpecificConfig. Extract its DecoderSpecificInfo before muxing.
function aacSpecificConfig(description){
 const data=new Uint8Array(description);
 const error=()=>Error("AAC 오디오 설정을 읽지 못했어요. 브라우저를 최신 버전으로 업데이트해 주세요.");
 function read(pos,limit){
  if(pos>=limit)throw error();
  const tag=data[pos++];let length=0,complete=false;
  for(let i=0;i<4;i++){
   if(pos>=limit)throw error();
   const b=data[pos++];length=length*128+(b&127);
   if(!(b&128)){complete=true;break;}
  }
  if(!complete||pos+length>limit)throw error();
  return {tag,start:pos,end:pos+length};
 }
 function find(tag,start,end){
  for(let pos=start;pos<end;){
   const d=read(pos,end);if(d.tag===tag)return d;pos=d.end;
  }
  throw error();
 }
 let asc=data;
 if(data[0]===3||data[0]===4){
  let decoder;
  if(data[0]===3){
   const es=read(0,data.length);let p=es.start+3;
   if(p>es.end)throw error();
   const flags=data[es.start+2];
   if(flags&128)p+=2;
   if(flags&64){if(p>=es.end)throw error();p+=1+data[p];}
   if(flags&32)p+=2;
   decoder=find(4,p,es.end);
  }else decoder=read(0,data.length);
  if(decoder.start+13>decoder.end)throw error();
  const specific=find(5,decoder.start+13,decoder.end);
  asc=data.slice(specific.start,specific.end);
 }
 // The exporter requests AAC-LC, 48 kHz, 2 channels. Reject invalid
 // metadata rather than writing a silently unplayable MP4 audio track.
 if(asc.length<2||(asc[0]>>3)!==2||(((asc[0]&7)<<1)|(asc[1]>>7))!==3||((asc[1]>>3)&15)!==2)throw error();
 return asc.slice();
}
function esds(asc){return full("esds",0,0,descriptor(3,cat(u16(1),bytes(0),descriptor(4,cat(bytes(0x40,0x15),u24(0),u32(192000),u32(192000),descriptor(5,asc))),descriptor(6,bytes(2)))));}
function stts(durations){const runs=[];for(const d of durations){const last=runs[runs.length-1];if(last&&last[1]===d)last[0]++;else runs.push([1,d]);}return full("stts",0,0,u32(runs.length),runs.map(x=>cat(u32(x[0]),u32(x[1]))));}
function mp4Mux(video,audio,width,height,pcm){
 const movieDuration=Math.round(pcm/RATE*1000),videoDuration=Math.round(pcm/RATE*VT);
 const ftyp=box("ftyp",str("isom"),u32(512),str("isomiso2avc1mp41"));
 const all=[...video.samples,...audio.samples];const total=all.reduce((n,s)=>n+s.data.length,0);
 if(total>0xffffffff-8)throw Error("영상이 너무 커요. 길이를 나누어 저장해 주세요.");
 // One contiguous chunk per track. Sample tables explicitly record durations.
 const vOffset=ftyp.length+8,aOffset=vOffset+video.samples.reduce((n,s)=>n+s.data.length,0);
 function trak(track,isVideo,offset){
  const scale=isVideo?VT:RATE,samples=track.samples,mediaDuration=isVideo?videoDuration:samples.length*1024;
  const durations=isVideo?samples.map((s,i)=>Math.max(1,(i+1<samples.length?Math.round(samples[i+1].ts*VT/1e6):videoDuration)-Math.round(s.ts*VT/1e6))):samples.map(()=>1024);
  const sampleEntry=isVideo?box("avc1",zero(6),u16(1),zero(16),u16(width),u16(height),fixed(72),fixed(72),zero(4),u16(1),zero(32),u16(24),u16(65535),box("avcC",track.config)):
    box("mp4a",zero(6),u16(1),zero(8),u16(2),u16(16),zero(4),fixed(RATE),esds(track.config));
  const stbl=box("stbl",full("stsd",0,0,u32(1),sampleEntry),stts(durations),full("stsc",0,0,u32(1),u32(1),u32(samples.length),u32(1)),full("stsz",0,0,u32(0),u32(samples.length),samples.map(s=>u32(s.data.length))),full("stco",0,0,u32(1),u32(offset)),...(isVideo?[full("stss",0,0,u32(samples.filter(s=>s.key).length),samples.flatMap((s,i)=>s.key?[u32(i+1)]:[]))]:[]));
  const minf=box("minf",isVideo?full("vmhd",0,1,zero(8)):full("smhd",0,0,zero(4)),box("dinf",full("dref",0,0,u32(1),full("url ",0,1))),stbl);
  const mdia=box("mdia",full("mdhd",0,0,zero(8),u32(scale),u32(mediaDuration),lang,zero(2)),full("hdlr",0,0,zero(4),str(isVideo?"vide":"soun"),zero(12),str(isVideo?"VideoHandler\0":"SoundHandler\0")),minf);
  const tkhd=full("tkhd",0,7,zero(8),u32(isVideo?1:2),zero(4),u32(movieDuration),zero(8),zero(4),u16(isVideo?0:256),zero(2),matrix,fixed(isVideo?width:0),fixed(isVideo?height:0));
  // AAC may include an encoder priming frame and end padding. Trim the track to the PCM duration.
  const priming=isVideo?0:Math.max(0,Math.round(-samples[0].ts*RATE/1e6));
  const edts=box("edts",full("elst",0,0,u32(1),u32(movieDuration),u32(priming),u16(1),u16(0)));
  return box("trak",tkhd,edts,mdia);
 }
 const moov=box("moov",full("mvhd",0,0,zero(8),u32(1000),u32(movieDuration),fixed(1),u16(256),zero(10),matrix,zero(24),u32(3)),trak(video,true,vOffset),trak(audio,false,aOffset));
 return new Blob([ftyp,u32(total+8),str("mdat"),...all.map(s=>s.data),moov],{type:"video/mp4"});
}
// WebM alternative for environments without an AAC/H.264 encoder.
const vint=n=>{for(let len=1;len<=8;len++){if(n<2**(7*len)-1){const b=new Uint8Array(len);for(let i=len-1;i>=0;i--){b[i]=n%256;n=Math.floor(n/256);}b[0]|=1<<(8-len);return b;}}throw Error("WebM 크기 초과");};
const hex=s=>bytes(...s.match(/../g).map(x=>parseInt(x,16)));
const uint=n=>{let a=[n%256];while((n=Math.floor(n/256)))a.unshift(n%256);return bytes(...a);};
const dbl=n=>{const a=new Uint8Array(8);new DataView(a.buffer).setFloat64(0,n);return a;};
const eb=(id,...data)=>{const p=cat(...data);return cat(hex(id),vint(p.length),p);};
const eu=(id,n)=>eb(id,uint(n)),es=(id,s)=>eb(id,str(s));
function webmMux(video,audio,width,height,pcm){
 const head=eb("1a45dfa3",eu("4286",1),eu("42f7",1),eu("42f2",4),eu("42f3",8),es("4282","webm"),eu("4287",4),eu("4285",2));
 const info=eb("1549a966",eu("2ad7b1",1000000),eb("4489",dbl(pcm/RATE*1000)),es("4d80","Playlist offline"),es("5741","Playlist offline"));
 const opus=audio.config||cat(str("OpusHead"),bytes(1,2,56,1,128,187,0,0,0,0,0));
 const delay=opus?.length>=12?(opus[10]+opus[11]*256)*1e9/RATE:6500000;
 const tr=eb("1654ae6b",eb("ae",eu("d7",1),eu("73c5",1),eu("83",1),es("86","V_VP8"),eu("23e383",Math.round(1e9/FPS)),eb("e0",eu("b0",width),eu("ba",height))),eb("ae",eu("d7",2),eu("73c5",2),eu("83",2),es("86","A_OPUS"),eb("63a2",opus),eu("56aa",Math.round(delay)),eu("56bb",80000000),eb("e1",eb("b5",dbl(RATE)),eu("9f",2))));
 const ordered=[...video.samples.map(s=>({...s,track:1})),...audio.samples.map(s=>({...s,track:2}))].sort((a,b)=>a.ts-b.ts||a.track-b.track);
 const clusters=[];let base=0,parts=[];const finish=()=>{if(parts.length)clusters.push(eb("1f43b675",eu("e7",base),parts));parts=[];};
 for(const s of ordered){const ts=Math.max(0,Math.round(s.ts/1000));if(ts-base>=5000){finish();base=ts;}const delta=ts-base;parts.push(eb("a3",bytes(128+s.track,delta>>8,delta,s.key||s.track===2?128:0),s.data));}finish();
 const size=info.length+tr.length+clusters.reduce((n,b)=>n+b.length,0);
 return new Blob([head,hex("18538067"),vint(size),info,tr,...clusters],{type:"video/webm"});
}
let video,audio,ve,ae,format,width,height,c,ctx,pcm=0,nextFrame=0,estimate=1,failed=null,lastProgress=0;
const report=(type,data={})=>postMessage({type,...data});
function output(track,chunk,meta){if(meta?.decoderConfig?.description){let desc;try{desc=track===audio&&format==="mp4"?aacSpecificConfig(meta.decoderConfig.description):new Uint8Array(meta.decoderConfig.description);}catch(e){failed=e;return;}if(track.config&&format==="mp4"&&(track.config.length!==desc.length||track.config.some((x,i)=>x!==desc[i]))){failed=Error("인코더 설정이 변경되었어요.");return;}track.config=desc.slice();}
 const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);track.samples.push({data,ts:chunk.timestamp,key:chunk.type==="key"});}
function check(){if(failed)throw failed;}
async function drain(encoder,max){while(encoder.encodeQueueSize>max){check();await new Promise(resolve=>{const done=()=>{encoder.removeEventListener("dequeue",done);clearTimeout(timer);resolve();};const timer=setTimeout(done,100);encoder.addEventListener("dequeue",done,{once:true});});}check();}
async function init(m){
 ({format,width,height,estimate}=m);video={samples:[],config:null};audio={samples:[],config:null};
 const fail=e=>{failed=e;};c=new OffscreenCanvas(width,height);ctx=c.getContext("2d",{alpha:false});
 ve=new VideoEncoder({output:(...a)=>output(video,...a),error:fail});ae=new AudioEncoder({output:(...a)=>output(audio,...a),error:fail});
 ve.configure(m.videoConfig);ae.configure(m.audioConfig);
}
// Retro LCD in local screen coordinates. Preview and video use the same transform.
function drawMp3Progress(c,state){
 const ink="#aee0bd",dim="#52705a",digits={
  "0":["111","101","101","101","111"],"1":["010","110","010","010","111"],"2":["111","001","111","100","111"],"3":["111","001","111","001","111"],"4":["101","101","111","001","001"],"5":["111","100","111","001","111"],"6":["111","100","111","101","111"],"7":["111","001","010","010","010"],"8":["111","101","111","101","111"],"9":["111","101","111","001","111"],":":["000","010","000","010","000"],"-":["000","000","111","000","000"]};
 const time=t=>Number.isFinite(t)&&t>=0?String(Math.floor(t/60)).padStart(2,"0")+":"+String(Math.floor(t%60)).padStart(2,"0"):"--:--";
 const pixel=(label,x,y,right=false)=>{const step=8;if(right)x-=label.length*step-2;c.fillStyle=ink;for(let i=0;i<label.length;i++){const pattern=digits[label[i]]||digits["-"];for(let j=0;j<5;j++)for(let k=0;k<3;k++)if(pattern[j][k]==="1")c.fillRect(x+i*step+k*2,y+j*2,1.65,1.65);}};
 c.fillStyle="#171a19";c.fillRect(8,126,226,47);
 const p=Math.max(0,Math.min(1,Number(state.p)||0)),count=30,filled=Math.round(p*count);
 for(let i=0;i<count;i++){c.fillStyle=i<filled?ink:dim;for(let j=0;j<2;j++)c.fillRect(12+i*7,134+j*5,5,4);}
 pixel(time(state.e),12,155);pixel(time(state.d>0?state.d:NaN),223,155,true);
}
function paint(m,elapsed,global){
 ctx.drawImage(m.base,0,0);
 if(m.sprite){const {cx,cy}=m.spritePosition;ctx.save();ctx.translate(cx,cy);ctx.rotate(global*.74);ctx.drawImage(m.sprite,-m.sprite.width/2,-m.sprite.height/2);ctx.restore();}
 if(m.player){const {x,y,scale,duration}=m.player,p=Math.max(0,Math.min(1,elapsed/duration));ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
 const round=(x,y,w,h,r,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));ctx.fill();};
 const g=ctx.createLinearGradient(0,450,0,490);g.addColorStop(0,"#676767");g.addColorStop(1,"#666666");round(40,449,390,38,5,g);round(47,464,375,4,2,"#bcbcbc");round(47,464,Math.max(2,375*p),4,2,"#eee");ctx.beginPath();ctx.arc(47+375*p,466,7,0,Math.PI*2);ctx.fillStyle="#fff";ctx.fill();
 const fmt=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,"0")).join(":");ctx.font="12px sans-serif";ctx.textBaseline="middle";ctx.fillStyle="#dedede";ctx.textAlign="left";ctx.fillText(fmt(elapsed),47,483);ctx.textAlign="right";ctx.fillText("−"+fmt(Math.max(0,duration-elapsed)),422,483);ctx.restore();}
 if(m.mp3){const {x,y,scale,duration,screen}=m.mp3;ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.transform(...screen);drawMp3Progress(ctx,{p:duration>0?elapsed/duration:0,e:Math.min(elapsed,duration),d:duration});ctx.restore();}

}
async function track(m){
 const length=m.left.length,start=pcm,end=start+length;
 // Encode PCM in manageable chunks; timestamps do not depend on a playback clock.
 for(let i=0;i<length;i+=4096){check();const n=Math.min(4096,length-i),p=new Float32Array(n*2);p.set(m.left.subarray(i,i+n));p.set(m.right.subarray(i,i+n),n);
 const a=new AudioData({format:"f32-planar",sampleRate:RATE,numberOfFrames:n,numberOfChannels:2,timestamp:Math.round((start+i)*1e6/RATE),data:p});ae.encode(a);a.close();if(ae.encodeQueueSize>16)await drain(ae,8);}
 // Frame times span the entire playlist, with no gaps at song transitions.
 while(nextFrame*RATE/FPS<end){check();const ts=Math.round(nextFrame*1e6/FPS),local=Math.max(0,nextFrame/FPS-start/RATE);paint(m,local,nextFrame/FPS);
 const f=new VideoFrame(c,{timestamp:ts,duration:Math.round((nextFrame+1)*1e6/FPS)-ts});ve.encode(f,{keyFrame:nextFrame% (FPS*2)===0});f.close();nextFrame++;
 if(ve.encodeQueueSize>8)await drain(ve,4);
 if(nextFrame-lastProgress>=FPS*2){lastProgress=nextFrame;report("progress",{seconds:nextFrame/FPS,estimate});}
 }
 pcm=end;m.base.close();m.sprite?.close();report("next",{seconds:pcm/RATE});
}
async function finish(){await Promise.all([ve.flush(),ae.flush()]);check();ve.close();ae.close();if(!video.samples.length||!audio.samples.length||(format==="mp4"&&(!video.config||!audio.config)))throw Error("인코딩된 영상 또는 오디오가 없어요.");
 if(video.samples.some((s,i)=>i&&s.ts<=video.samples[i-1].ts))throw Error("영상 시간 정보가 올바르지 않아요.");
 report("progress",{seconds:pcm/RATE,estimate:pcm/RATE,finalizing:true});
 const blob=format==="mp4"?mp4Mux(video,audio,width,height,pcm):webmMux(video,audio,width,height,pcm);report("done",{blob,duration:pcm/RATE});}
self.onmessage=async e=>{try{const m=e.data;if(m.type==="init"){await init(m);report("next",{seconds:0});}else if(m.type==="track")await track(m);else if(m.type==="finish")await finish();}catch(e){report("error",{message:e.message||"영상 인코딩 실패"});}};
