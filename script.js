"use strict";
const $ = id => document.getElementById(id);
const canvas = $("art"), ctx = canvas.getContext("2d");
const themes = {
 dusk:{bg:"#382547",accent:"#d77a75",text:"#fff3df",overlay:15},
 cream:{bg:"#f3e5d0",accent:"#bd8a64",text:"#342418",overlay:0},
 blue:{bg:"#09172e",accent:"#416aa0",text:"#e4f0ff",overlay:10},
 green:{bg:"#132e27",accent:"#78a488",text:"#e8f2dd",overlay:13}
};
const fallback='Pretendard, "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const fontMap={pretendard:fallback,gmarket:'"Gmarket Sans", '+fallback,noto:'"Noto Sans KR", '+fallback,gowun:'"Gowun Dodum", '+fallback,batang:'"Gowun Batang", serif',nanum:'"Nanum Myeongjo", serif',inter:'Inter, '+fallback,dm:'"DM Sans", '+fallback,space:'"Space Grotesk", '+fallback,playfair:'"Playfair Display", "Gowun Batang", serif',cormorant:'"Cormorant Garamond", "Gowun Batang", serif',caveat:'Caveat, "Gowun Dodum", cursive',mono:'"DM Mono", '+fallback,barlow:'"Barlow Condensed", '+fallback};
let tracks=[],activeId=null,background=null,objectImage=null,theme="cream",idCounter=0,job=null,toastTimer,customFontCount=0;
const controls=["title","subtitle","layout","font","track-font","list-size","font-size","text-color","track-color","align","bg-color","bg-accent","bg-mode","overlay","zoom","fade","fade-color","blur","object-color","object-accent","cd-mode","play-position","play-seconds","mp3-display","object-zoom","object-x","object-y","bg-x","bg-y","image-credit","list-panel-mode","list-panel-color","list-panel-opacity"];
const assets={};
const MP3_SCREEN=[429/242,-104/242,70/180,307/180,90,194];
const assetsReady=Promise.all(Object.entries({mp3:"object-mp3.png?v=mp3-new",player:"object-player.png",cd:"object-vinyl.png"}).map(async ([key,url])=>{const im=new Image();im.src="./"+url;await im.decode();assets[key]=im;})).catch(()=>{notify("오브젝트 이미지를 불러오지 못했어요. 파일 3개를 확인해 주세요.");});
async function prepareFonts(){
 const sample=[$("image-credit").value,$("title").value,$("subtitle").value,...tracks.flatMap(t=>[t.title,t.artist])].join(" ").slice(0,1200)||"Playlist 한글";
 const fonts=[$("font").value,$("track-font").value].map(k=>fontMap[k]||fallback).concat(fallback);
 if($("layout").value==="mp3")fonts.push('"DM Mono"','"Gmarket Sans"');
 await Promise.race([Promise.allSettled(fonts.flatMap(f=>[document.fonts.load("400 32px "+f,sample),document.fonts.load("700 32px "+f,sample)])),new Promise(r=>setTimeout(r,3500))]);
}
let fontTimer;function refreshFonts(){clearTimeout(fontTimer);fontTimer=setTimeout(()=>prepareFonts().then(redraw),120);}
const fmt = t => Number.isFinite(t)&&t>=0 ? [Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,"0")).join(":") : "—";
const trackById=id=>tracks.find(t=>t.id===id);
function representativeTrack(playing=null){return trackById(activeId)||playing||tracks[0]||null;}
// MP3 representative mode tracks the actual song only for video frames.
function objectTrackForFrame(playing=null,running=false){
 return running&&playing&&$("layout").value==="mp3"&&$("mp3-display").value==="text"?playing:representativeTrack(playing);
}
function mp3ListMode(){return $("layout").value==="mp3"&&$("mp3-display").value==="list";}
function trackLabel(t){return (t.title||"제목 없음")+(t.artist?" · "+t.artist:"");}
function syncObjectTrack(){
 const select=$("object-track");select.replaceChildren();
 const auto=document.createElement("option");auto.value="";auto.textContent="자동 · 첫 곡 / 영상의 재생 곡";select.append(auto);
 for(const [i,t] of tracks.entries()){const option=document.createElement("option");option.value=String(t.id);option.textContent=String(i+1).padStart(2,"0")+". "+trackLabel(t);select.append(option);}
 if(activeId!==null&&!trackById(activeId))activeId=null;
 select.value=activeId===null?"":String(activeId);select.disabled=tracks.length===0;
 const selected=representativeTrack(),preview=$("object-track-preview"),cover=$("object-track-cover");
 preview.hidden=!selected||mp3ListMode();$("object-track-name").textContent=selected?trackLabel(selected):"";
 cover.hidden=$("layout").value==="mp3"||!selected?.cover;if(selected?.cover)cover.src=selected.cover.src;else cover.removeAttribute("src");
 $("object-track-picker").hidden=mp3ListMode();$("object-track-note").textContent=mp3ListMode()?"MP3 목록은 긴 제목과 가수를 자동으로 줄바꿈하고, 화면 안에 들어가는 줄까지만 표시합니다.":!selected?"곡을 추가하면 여기에서 선택할 수 있어요.":$("layout").value==="mp3"?"선택한 대표곡은 미리보기와 이미지에 표시되고, 영상에서는 실제 재생 중인 곡으로 자동 전환돼요.":$("layout").value==="player"&&objectImage?"직접 삽입한 이미지가 우선 표시됩니다. 이미지 제거 시 선택한 곡이 표시돼요.":activeId===null?"이미지는 첫 곡, 영상은 실제 재생 곡을 표시해요.":"선택한 곡이 이미지와 동영상에서 고정 표시돼요.";
}

const total=()=>tracks.filter(t=>t.type==="audio").reduce((n,t)=>n+(t.duration||0),0);
function notify(message){const node=$("toast");node.textContent=message;node.classList.add("visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove("visible"),3500);}
function fitText(text,max){text=String(text||"");if(ctx.measureText(text).width<=max)return text;const chars=Array.from(text);while(chars.length&&ctx.measureText(chars.join("")+"…").width>max)chars.pop();return chars.join("")+"…";}
function rect(x,y,w,h,r,fill,stroke=null,lw=1){ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=lw;ctx.stroke();}}
function circle(x,y,r,fill,stroke=null,lw=1){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=lw;ctx.stroke();}}
function imageCover(c,img,x,y,w,h,zoom=1){const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight)*zoom;const iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;c.drawImage(img,x+(w-iw)/2,y+(h-ih)/2,iw,ih);}
function objectImagePlacement(img,x,y,w,h,zoom=1,px=0,py=0){
 const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight)*zoom;
 const iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;
 return {x:x+(w-iw)/2+px*w/2,y:y+(h-ih)/2+py*h/2,w:iw,h:ih};
}
function drawInsertedImage(x,y,w,h){
 if(!objectImage)return;
 const z=Number($("object-zoom").value)/100,px=Number($("object-x").value)/100,py=Number($("object-y").value)/100;
 const p=objectImagePlacement(objectImage,x,y,w,h,z,px,py);
 ctx.drawImage(objectImage,p.x,p.y,p.w,p.h);
}
function syncImageAdjustments(){
 for(const id of ["object-zoom","object-x","object-y"]){const el=$(id);el.disabled=!objectImage;$(id+"-label").textContent=(id==="object-zoom"||Number(el.value)<=0?"":"+")+el.value+"%";}
 $("reset-object-transform").disabled=!objectImage;
}
function resetObjectTransform(){$("object-zoom").value="100";$("object-x").value="0";$("object-y").value="0";syncImageAdjustments();}
function picture(img,x,y,w,h,r=0){ctx.save();ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.clip();ctx.fillStyle="#a1a3a8";ctx.fillRect(x,y,w,h);if(img)imageCover(ctx,img,x,y,w,h);ctx.restore();}
function textLine(text,x,y,size,font,color,align="left",max=Infinity,weight=400){ctx.font=weight+" "+size+"px "+font;ctx.textAlign=align;ctx.textBaseline="middle";ctx.fillStyle=color;ctx.fillText(fitText(text,max),x,y);}
const dotCache=new Map(),dotMeasure=document.createElement("canvas").getContext("2d");
document.fonts.addEventListener("loadingdone",()=>{dotCache.clear();if(!job)draw();});
const DOT_STEP=1.5,DOT_STEP_X=1.42;
function dotFont(size){return "bold "+Math.round(size/DOT_STEP)+'px "DM Mono", "Gmarket Sans", monospace';}
function dotWidth(value,size){dotMeasure.font=dotFont(size);return Math.ceil(dotMeasure.measureText(value).width)*DOT_STEP_X;}
function dotUnits(value){return typeof Intl.Segmenter==="function"?Array.from(new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(value),x=>x.segment):Array.from(value);}
function dotText(text,x,y,size,max,ink){
 const fw=Math.round(size/DOT_STEP),w=Math.max(1,Math.floor(max/DOT_STEP_X)),h=fw+6;
 const key=[text,fw,w].join("|");let mask=dotCache.get(key);
 if(!mask){
  const c=document.createElement("canvas");c.width=w;c.height=h;const d=c.getContext("2d");
  d.font=dotFont(size);d.textBaseline="middle";
  const chars=dotUnits(String(text||""));while(chars.length&&dotWidth(chars.join(""),size)>max)chars.pop();
  d.fillStyle="#000";d.fillText(chars.join(""),0,h/2);
  mask=d.getImageData(0,0,w,h).data;dotCache.set(key,mask);if(dotCache.size>150)dotCache.delete(dotCache.keys().next().value);
 }
 ctx.fillStyle=ink;
 for(let iy=0;iy<h;iy++)for(let ix=0;ix<w;ix++){
  if(mask[(iy*w+ix)*4+3]>80)ctx.fillRect(x+ix*DOT_STEP_X,y-h*DOT_STEP/2+iy*DOT_STEP,DOT_STEP_X*.94,DOT_STEP*.94);
 }
}
// Wrap each numbered track to the measured LCD width; continuation lines align
// with the title, not with the track number. Even long unbroken words can wrap.
function wrapMp3Track(prefix,body,size,width,maxLines){
 const indent=dotWidth(prefix,size),lines=[],chars=dotUnits(body.replace(/\s+/g," ").trim());
 let offset=0;
 for(let line=0;line<maxLines&&(offset<chars.length||line===0);line++){
  const lead=line===0?prefix:"",available=width-(line===0?0:indent);
  let end=offset;
  while(end<chars.length&&dotWidth(lead+chars.slice(offset,end+1).join(""),size)<=available)end++;
  if(end===offset&&end<chars.length){end++;}
  lines.push({text:lead+chars.slice(offset,end).join("").trimEnd(),indent:line===0?0:indent});
  offset=end;while(chars[offset]===" ")offset++;
 }
 return lines;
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
function drawMp3TrackList(){
 const size=20,lineHeight=24,bottom=170,width=218;
 let y=15;
 for(let i=0;i<tracks.length;i++){
  const remaining=Math.floor((bottom-y-size/2)/lineHeight)+1;if(remaining<=0)break;
  const t=tracks[i],prefix=(i+1)+". ",body=(t.title||"Untitled")+(t.artist?" - "+t.artist:"");
  for(const line of wrapMp3Track(prefix,body,size,width,remaining)){
   dotText(line.text,12+line.indent,y,size,width-line.indent,"#aee0bd");
   y+=lineHeight;
  }
 }
}
const bgLayer=document.createElement("canvas"),blurLayer=document.createElement("canvas");
let bgKey="",bgVersion=0;
function backgroundPlacement(img,w,h,zoom,px,py){
 return objectImagePlacement(img,0,0,w,h,zoom,px,py);
}
function syncBackgroundAdjustments(){
 const enabled=!!background&&$("bg-mode").value==="image";
 for(const id of ["zoom","bg-x","bg-y"]){
  const el=$(id);el.disabled=!enabled;
  $(id+"-label").textContent=(id!=="zoom"&&Number(el.value)>0?"+":"")+el.value+"%";
 }
 $("reset-bg-transform").disabled=!enabled;
}
function resetBackgroundTransform(){
 $("zoom").value="100";$("bg-x").value="0";$("bg-y").value="0";
 syncBackgroundAdjustments();
}
function creditText(source){
 const value=String(source||"").trim().replace(/^[©ⓒ]\s*/,"");
 return value?"ⓒ "+value+" | cixo3_":"cixo3_";
}
function drawCredit(w,h,color){
 const source=$("image-credit").value;
 const size=Math.round(Math.min(w,h)*.018),pad=Math.round(Math.min(w,h)*.031);
 const ink=color||"#283239",rgb=ink.match(/[0-9a-f]{2}/gi)?.map(x=>parseInt(x,16))||[40,50,57];
 const edge=(rgb[0]*.299+rgb[1]*.587+rgb[2]*.114)>145?"rgba(0,0,0,.55)":"rgba(255,255,255,.68)";
 ctx.save();
 ctx.font="400 "+size+"px "+fallback;ctx.textAlign="right";ctx.textBaseline="bottom";
 const full=creditText(source);let label=full;
 const suffix=" | cixo3_",max=w-pad*2;
 if(full.endsWith(suffix)&&ctx.measureText(full).width>max){
  label=fitText(full.slice(0,-suffix.length),Math.max(1,max-ctx.measureText(suffix).width))+suffix;
 }
 ctx.lineJoin="round";ctx.lineWidth=Math.max(1,size*.11);ctx.strokeStyle=edge;
 ctx.strokeText(label,w-pad,h-pad);ctx.fillStyle=ink;ctx.fillText(label,w-pad,h-pad);ctx.restore();
}
function paintBackground(w,h){
 const mode=$("bg-mode").value,bg=$("bg-color").value,accent=$("bg-accent").value,fade=$("fade").value,fadeColor=$("fade-color").value,blur=$("blur").value,zoom=$("zoom").value,overlay=$("overlay").value,px=Number($("bg-x").value)/100,py=Number($("bg-y").value)/100;
 const key=[w,h,mode,bg,accent,fade,fadeColor,blur,zoom,px,py,overlay,bgVersion].join("|");
 if(key!==bgKey){
  bgKey=key;bgLayer.width=w;bgLayer.height=h;const b=bgLayer.getContext("2d");b.fillStyle=bg;b.fillRect(0,0,w,h);
  if(mode==="gradient"){const g=b.createLinearGradient(0,0,w,h*.28);g.addColorStop(0,bg);g.addColorStop(1,accent);b.fillStyle=g;b.fillRect(0,0,w,h);}
  if(mode==="image"&&background){const p=backgroundPlacement(background,w,h,Number(zoom)/100,px,py);b.drawImage(background,p.x,p.y,p.w,p.h);
   if(Number(blur)>0){blurLayer.width=w;blurLayer.height=h;const bc=blurLayer.getContext("2d");bc.filter="blur("+Math.round(Math.min(w,h)*.055*Number(blur)/100)+"px)";bc.drawImage(bgLayer,0,0);bc.filter="none";bc.globalCompositeOperation="destination-in";const mask=bc.createLinearGradient(0,0,w*.74,0);mask.addColorStop(0,"#000");mask.addColorStop(1,"transparent");bc.fillStyle=mask;bc.fillRect(0,0,w,h);b.drawImage(blurLayer,0,0);}
  }
  const f=b.createLinearGradient(0,0,w*.83,0);const v=Number(fade)/100;f.addColorStop(0,fadeColor+Math.round(v*255).toString(16).padStart(2,"0"));f.addColorStop(.48,fadeColor+Math.round(v*90).toString(16).padStart(2,"0"));f.addColorStop(1,fadeColor+"00");b.fillStyle=f;b.fillRect(0,0,w,h);b.fillStyle="rgba(0,0,0,"+Number(overlay)/100+")";b.fillRect(0,0,w,h);
 }
 ctx.drawImage(bgLayer,0,0);
}
function displayState(t,elapsed,duration){const d=duration??(Number.isFinite(t?.duration)?t.duration:0);const e=elapsed??($("play-seconds").value!==""?Number($("play-seconds").value):d*Number($("play-position").value)/100);const p=d>0?Math.max(0,Math.min(1,e/d)):Number($("play-position").value)/100;return {d,e:Math.max(0,d>0?Math.min(e,d):e),p};}
const vinylLayer=document.createElement("canvas");let vinylKey="";
function drawObject(kind,box,t,state,spin,running){
 const {x,y,w,h}=box,im=assets[kind];if(!im)return;
 const scale=Math.min(w/im.naturalWidth,h/im.naturalHeight)*(kind==="cd"?1.02:.95);
 const iw=im.naturalWidth,ih=im.naturalHeight;
 ctx.save();ctx.translate(x+w/2,y+h/2);ctx.scale(scale,scale);
 if(kind==="cd"){
  ctx.rotate(running?spin:0);ctx.translate(-iw/2,-ih/2);
  const mode=$("cd-mode").value,c1=$("object-color").value,c2=$("object-accent").value, key=[mode,c1,c2].join("|");
  if(mode==="original")ctx.drawImage(im,0,0);
  else{
   if(vinylKey!==key){vinylKey=key;vinylLayer.width=iw;vinylLayer.height=ih;const c=vinylLayer.getContext("2d");c.drawImage(im,0,0);c.globalCompositeOperation="source-atop";const g=c.createLinearGradient(0,0,iw,ih);g.addColorStop(0,c1);g.addColorStop(1,mode==="gradient"?c2:c1);c.globalAlpha=.63;c.fillStyle=g;c.fillRect(0,0,iw,ih);c.globalAlpha=1;c.globalCompositeOperation="source-over";c.save();c.beginPath();c.arc(314,320,105,0,Math.PI*2);c.clip();c.drawImage(im,0,0);c.restore();}
   ctx.drawImage(vinylLayer,0,0);
  }
  if(objectImage){ctx.save();ctx.beginPath();ctx.arc(315,319,104,0,Math.PI*2);ctx.clip();drawInsertedImage(211,215,208,208);ctx.restore();circle(315,319,7,"#e2e2e2");}
 }else{
  ctx.translate(-iw/2,-ih/2);ctx.drawImage(im,0,0);
  if(kind==="player"){
   const cover=t?.cover;
   if(objectImage){ctx.save();ctx.beginPath();ctx.roundRect(41,39,390,361,22);ctx.clip();ctx.fillStyle="#a1a3a8";ctx.fillRect(41,39,390,361);drawInsertedImage(41,39,390,361);ctx.restore();}
   else if(cover)picture(cover,41,39,390,361,22);
   else if(t)picture(null,41,39,390,361,22);
   if(t){rect(41,403,390,43,3,"#686868");textLine(t.title||"Untitled",41,415,19,fallback,"#fff","left",390,650);textLine(t.artist||"",41,434,13,fallback,"#dedede","left",390);}
   // Replace only the decorative progress line, retaining the supplied photo-like controls.
   const g=ctx.createLinearGradient(0,450,0,490);g.addColorStop(0,"#676767");g.addColorStop(1,"#666666");rect(40,449,390,38,5,g);
   rect(47,464,375,4,2,"#bcbcbc");rect(47,464,Math.max(2,375*state.p),4,2,"#eee");circle(47+375*state.p,466,7,"#fff");
   textLine(fmt(state.e),47,483,12,fallback,"#dedede","left");textLine(state.d?"−"+fmt(Math.max(0,state.d-state.e)):"—",422,483,12,fallback,"#dedede","right");
  }else{
   // Align the LCD to the angled screen in the replacement photograph.
   ctx.save();ctx.transform(...MP3_SCREEN);
   ctx.beginPath();ctx.roundRect(0,0,242,180,5);ctx.clip();
   ctx.fillStyle="#171a19";ctx.fillRect(0,0,242,180);
   if($("mp3-display").value==="list")drawMp3TrackList();
   else{
    dotText("NOW PLAYING",12,24,15,218,"#8fbfa0");
    if(t){dotText(t.title||"Untitled",12,67,20,218,"#aee0bd");dotText(t.artist||"",12,94,17,218,"#b4cbbd");}
    else dotText("NO TRACK",12,67,20,218,"#aee0bd");
    drawMp3Progress(ctx,t?state:{p:0,e:0,d:0});
   }
   ctx.restore();
  }
 }
 ctx.restore();
}
function draw(playing=null,elapsed=null,duration=null,animationTime=null,skipObject=false){
 const w=canvas.width,h=canvas.height,s=Math.min(w,h),narrow=w/h<.8;
 paintBackground(w,h);
 const t=playing||representativeTrack(),running=animationTime!==null;
 const objectTrack=objectTrackForFrame(playing,running);
 const state=objectTrack===playing?displayState(objectTrack,elapsed,duration):displayState(objectTrack,null,null);
 const kind=$("layout").value, titleColor=$("text-color").value,trackColor=$("track-color").value,font=fontMap[$("font").value]||fallback,trackFont=fontMap[$("track-font").value]||fallback;
 const obj={x:w*.035,y:h*.08,w:w*.365,h:h*.84};
 if(!skipObject)drawObject(kind,obj,objectTrack,state,(animationTime??state.e)*.74,running);
 const left=w*.45,right=w*.925,avail=right-left,top=h*(narrow?.13:.14),align=$("align").value,tx=align==="right"?right:align==="center"?(left+right)/2:left;
 let ts=Math.min(h*.075,avail*.12)*Number($("font-size").value)/100;const title=$("title").value.trim()||"Untitled playlist";
 ctx.font="700 "+ts+"px "+font;while(ctx.measureText(title).width>avail&&ts>s*.027){ts*=.94;ctx.font="700 "+ts+"px "+font;}
 textLine(title,tx,top,ts,font,titleColor,align,avail,700);
 const sub=$("subtitle").value.trim();if(sub)textLine(sub,tx,top+ts*.86,Math.min(s*.027,avail*.055),font,titleColor,align,avail);
 const y0=top+ts*.7+(sub?ts*.63:0)+h*.05,bottom=h*.91,listScale=Number($("list-size").value)/100,rowMin=Math.max(32,48*listScale),rowMax=76*listScale;
 const maxRows=Math.max(1,Math.floor((bottom-y0)/rowMin)),omitted=tracks.length>maxRows,visible=tracks.slice(0,Math.max(1,maxRows-(omitted&&maxRows>1?1:0))),rows=visible.length+(omitted?1:0);
 const row=Math.max(1,Math.min(rowMax,(bottom-y0)/Math.max(1,rows))),coverSize=row*.72;
 // One box behind the list only: it follows the number and size of visible rows.
 if(tracks.length&&$("list-panel-mode").value==="on"){
  const opacity=Number($("list-panel-opacity").value)/100,px=Math.min(s*.026,left*.08,w-right),py=Math.min(s*.018,row*.28);
  ctx.save();ctx.globalAlpha=opacity;ctx.fillStyle=$("list-panel-color").value;ctx.fillRect(left-px,y0-py,avail+px*2,row*rows+py*2);ctx.restore();
 }
 if(!tracks.length){textLine("곡을 추가해 주세요",left,y0+row*.5,Math.min(s*.035,avail*.055),font,trackColor,"left",avail);}
 for(let i=0;i<visible.length;i++){
  const it=visible[i],cy=y0+row*(i+.5),titleX=left+coverSize+row*.20,ds=Math.min(row*.29,avail*.054),dt=Math.min(row*.36,avail*.063),durationW=Math.max(avail*.16,ds*3.4);
  if(t?.id===it.id && running){ctx.save();ctx.globalAlpha=.11;rect(left-row*.09,cy-row*.46,avail+row*.14,row*.92,row*.09,trackColor);ctx.restore();}
  picture(it.cover,left,cy-coverSize/2,coverSize,coverSize,coverSize*.07);
  textLine(it.title||"Untitled",titleX,cy-row*.13,dt,trackFont,trackColor,"left",Math.max(1,right-durationW-titleX-row*.12),650);
  ctx.globalAlpha=.75;textLine(it.artist||"",titleX,cy+row*.21,ds,trackFont,trackColor,"left",Math.max(1,right-durationW-titleX-row*.12));ctx.globalAlpha=1;
  textLine(fmt(it.duration),right,cy,ds,trackFont,trackColor,"right",durationW);
 }
 if(omitted)textLine("+ "+(tracks.length-visible.length)+"곡",left,y0+row*(visible.length+.5),Math.min(row*.3,avail*.05),font,trackColor,"left",avail);
 drawCredit(w,h,titleColor);
}
let projectChanged=()=>{};
function redraw(){if(!job)draw();projectChanged();}
function setTheme(next){theme=next;const t=themes[next];$("bg-color").value=t.bg;$("bg-accent").value=t.accent;$("bg-mode").value="gradient";$("text-color").value=t.text;$("track-color").value=t.text;$("overlay").value=t.overlay;document.querySelectorAll("[data-theme]").forEach(b=>b.classList.toggle("selected",b.dataset.theme===next));rangeLabels();redraw();}
function rangeLabels(){$("list-panel-options").hidden=$("list-panel-mode").value!=="on";$("list-panel-opacity-label").textContent=$("list-panel-opacity").value+"%";syncImageAdjustments();syncBackgroundAdjustments();$("credit-example").textContent=creditText($("image-credit").value);const kind=$("layout").value;$("object-track-settings").hidden=kind==="cd";$("mp3-display-settings").hidden=kind!=="mp3";for(const id of ["font-size","list-size","overlay","zoom","fade","blur","play-position"])$(id+"-label").textContent=$(id).value+"%";$("cd-settings").hidden=$("layout").value!=="cd";$("object-image-settings").hidden=kind==="mp3";$("player-settings").hidden=kind!=="player"&&(kind!=="mp3"||mp3ListMode());}
controls.forEach(id=>$(id).addEventListener("input",()=>{rangeLabels();if(id==="layout"||id==="mp3-display")syncObjectTrack();redraw();if(!["object-x","object-y","object-zoom","zoom","bg-x","bg-y","list-panel-mode","list-panel-color","list-panel-opacity","text-color","track-color"].includes(id))refreshFonts();}));
$("reset-bg-transform").onclick=()=>{resetBackgroundTransform();redraw();};
$("reset-object-transform").onclick=()=>{resetObjectTransform();redraw();};
$("object-track").addEventListener("change",()=>{const value=$("object-track").value;activeId=value===""?null:Number(value);updateList();});
$("themes").addEventListener("click",e=>{const b=e.target.closest("[data-theme]");if(b)setTheme(b.dataset.theme);});
async function toImage(data){const img=new Image();if(!data.startsWith("data:")&&!data.startsWith("blob:"))img.crossOrigin="anonymous";img.src=data;await img.decode();const c=document.createElement("canvas");c.width=c.height=1;c.getContext("2d").drawImage(img,0,0,1,1);c.toDataURL();return img;}
async function fileImage(file,max=1600){const url=URL.createObjectURL(file);try{const img=await toImage(url),c=document.createElement("canvas"),k=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));c.getContext("2d").drawImage(img,0,0,c.width,c.height);const data=c.toDataURL("image/webp",.88);return {img:await toImage(data),data};}finally{URL.revokeObjectURL(url);}}
let backgroundData=null,objectData=null;
for(const [id,isBg] of [["image-input",true],["object-input",false]])$(id).onchange=async e=>{const file=e.target.files[0];e.target.value="";if(!file)return;try{const result=await fileImage(file,isBg?2000:1200);if(isBg){background=result.img;backgroundData=result.data;bgVersion++;$("bg-mode").value="image";resetBackgroundTransform();rangeLabels();}else{objectImage=result.img;objectData=result.data;resetObjectTransform();syncObjectTrack();}redraw();notify("이미지를 적용했어요.");}catch{notify("이미지를 읽지 못했어요.");}};
$("remove-image").onclick=()=>{background=null;backgroundData=null;bgVersion++;$("bg-mode").value="gradient";resetBackgroundTransform();rangeLabels();redraw();};$("remove-object").onclick=()=>{objectImage=null;objectData=null;resetObjectTransform();syncObjectTrack();redraw();};
function readData(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});}
// Custom fonts are stored on this device, never uploaded to a server.
const privateFonts=new Map();
const knownNames={
 "holidayfree.otf":"Holiday",
 "golden plains - demo.ttf":"Golden Plains (Demo)",
 "angelaangela-owpb4 2.otf":"Angela",
 "roxie rossa.ttf":"Roxie Rossa",
 "온글잎 콘콘체.ttf":"온글잎 콘콘체",
 "gmarketsansttfbold.ttf":"Gmarket Sans Bold"
};
const fontKey=name=>name.normalize("NFC").toLowerCase();
function fontDB(){
 return new Promise((resolve,reject)=>{
  if(!window.indexedDB)return reject(Error("브라우저 저장소를 사용할 수 없어요."));
  const req=indexedDB.open("moodlist-private-fonts",1);
  req.onupgradeneeded=()=>req.result.createObjectStore("fonts",{keyPath:"key"});
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error("저장소가 다른 탭에서 사용 중이에요."));
 });
}
async function fontStore(mode,op){
 const db=await fontDB();try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction("fonts",mode);const req=op(tx.objectStore("fonts"));tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error("저장 취소"));
 });}finally{db.close();}
}
async function registerPrivateFont(record){
 const old=privateFonts.get(record.key);
 const family=old?.family||"MoodlistCustom"+(++customFontCount);
 const face=new FontFace(family,record.bytes);
 await face.load();
 if(old)document.fonts.delete(old.face);
 document.fonts.add(face);fontMap[family]=family+", "+fallback;
 if(!old){for(const id of ["font","track-font"]){
  const o=document.createElement("option");o.value=family;o.textContent=record.label;$(id).append(o);
 }}
 privateFonts.set(record.key,{family,face,label:record.label});
 return family;
}
function fontPreferences(){
 try{const saved={};for(const id of ["font","track-font"]){
  const value=$(id).value;const entry=[...privateFonts].find(([,f])=>f.family===value);
  saved[id]=entry?{key:entry[0]}:{value};
 }localStorage.setItem("moodlist-font-choices",JSON.stringify(saved));}catch{}
}
function privateFontNote(extra=""){
 $("font-note").textContent=privateFonts.size
 ? privateFonts.size+"개 내 글꼴 · 이 브라우저에서 사용 가능"+(extra?" · "+extra:"")
 : "내 글꼴은 현재 브라우저에 저장됩니다. TTF, OTF, WOFF, WOFF2 여러 개 추가 가능."+(extra?" "+extra:"");
 $("clear-fonts").hidden=privateFonts.size===0;
}
let restoring=true;
const restorePrivateFonts=(async()=>{
 try{const records=await fontStore("readonly",s=>s.getAll());
 for(const r of records){try{await registerPrivateFont(r);}catch{}}
 privateFontNote("저장된 글꼴 불러옴");
 if(privateFonts.size===0)privateFontNote();
 }catch{privateFontNote("저장소 사용 불가: 이번 작업에서만 사용 가능");}
 try{const saved=JSON.parse(localStorage.getItem("moodlist-font-choices")||"{}");
 for(const id of ["font","track-font"]){const entry=saved[id];const v=entry?.key?privateFonts.get(entry.key)?.family:entry?.value;if(v&&[...$(id).options].some(o=>o.value===v))$(id).value=v;}
 }catch{}
 restoring=false;redraw();refreshFonts();
})();
for(const id of ["font","track-font"])$(id).addEventListener("change",()=>{if(!restoring)fontPreferences();});
$("font-input").onchange=async e=>{
 const files=Array.from(e.target.files);e.target.value="";await restorePrivateFonts;let failedSave=false;
 for(const f of files){try{
  if(f.size>20e6)throw Error("글꼴은 20MB 이하만 지원합니다.");
  const key=fontKey(f.name),record={key,label:knownNames[key]||f.name.normalize("NFC").replace(/\.[^.]+$/,""),bytes:await f.arrayBuffer()};
  const family=await registerPrivateFont(record);$("font").value=family;
  try{await fontStore("readwrite",s=>s.put(record));}catch{failedSave=true;}
 }catch(err){notify(f.name+": "+(err.message||"글꼴을 읽지 못했어요."));}}
 fontPreferences();privateFontNote(failedSave?"일부 저장 실패: 새로고침하면 사라질 수 있어요":"이 브라우저에 저장됨");redraw();refreshFonts();
};
$("clear-fonts").onclick=async()=>{
 if(!confirm("이 브라우저에 저장된 내 글꼴을 모두 지울까요?"))return;
 try{await fontStore("readwrite",s=>s.clear());}catch{notify("저장된 글꼴을 삭제하지 못했어요.");return;}
 for(const {family,face} of privateFonts.values()){document.fonts.delete(face);delete fontMap[family];for(const id of ["font","track-font"]){const el=$(id);if(el.value===family)el.value="pretendard";[...el.options].find(o=>o.value===family)?.remove();}}
 privateFonts.clear();fontPreferences();privateFontNote();redraw();refreshFonts();
};
const providers=[
 {key:"melon",label:"멜론",hosts:["melon.com"]},
 {key:"genie",label:"지니",hosts:["genie.co.kr"]},
 {key:"bugs",label:"벅스",hosts:["bugs.co.kr"]},
 {key:"flo",label:"FLO",hosts:["music-flo.com","flo.co.kr"]},
 {key:"vibe",label:"VIBE",hosts:["vibe.naver.com"]},
 {key:"soundcloud",label:"SoundCloud",hosts:["soundcloud.com","on.soundcloud.com"]},
 {key:"tidal",label:"TIDAL",hosts:["tidal.com"]},
 {key:"deezer",label:"Deezer",hosts:["deezer.com"]}
];
function externalLink(value){
 let u;try{u=new URL(value.trim());}catch{return null;}
 if(!["https:","http:"].includes(u.protocol)||u.username||u.password)return null;
 u.protocol="https:";const host=u.hostname.toLowerCase();
 const yt=videoIdFromUrl(u.href);
 if(yt)return {provider:host==="music.youtube.com"?"ytmusic":"youtube",label:host==="music.youtube.com"?"YouTube Music":"YouTube",id:yt,url:"https://"+(host==="music.youtube.com"?"music.youtube.com":"www.youtube.com")+"/watch?v="+yt};
 if(["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com","youtu.be","www.youtube-nocookie.com","youtube-nocookie.com"].includes(host))return null;
 if(host==="open.spotify.com"){
  const match=u.pathname.match(/\/(?:intl-[a-z-]+\/)?(?:embed\/)?track\/([a-zA-Z0-9]{22})(?:\/|$)/);
  if(!match)return null;return {provider:"spotify",label:"Spotify",id:match[1],url:"https://open.spotify.com/track/"+match[1]};
 }
 if(host==="spotify.link"||host==="spoti.fi")return {provider:"spotify",label:"Spotify",url:u.href};
 if(["music.apple.com","itunes.apple.com"].includes(host)){
  const match=u.pathname.match(/\/(album|song)\/(?:[^/]+\/)?(\d+)\/?$/);
  const id=u.searchParams.get("i")||(match?.[1]==="song"?match[2]:null);
  if(!id||!/^\d+$/.test(id))return null;
  const country=u.pathname.split("/")[1];return {provider:"apple",label:"Apple Music",id,country:/^[a-z]{2}$/i.test(country)?country:"kr",url:u.href};
 }
 for(const p of providers)if(p.hosts.some(h=>host===h||host.endsWith("."+h))){
  if(p.key==="melon"){const id=u.searchParams.get("songId")||u.searchParams.get("songid");if(id&&/^\d+$/.test(id))u=new URL("https://www.melon.com/song/detail.htm?songId="+id);}
  return {provider:p.key,label:p.label,url:u.href};
 }
 return {provider:"other",label:"외부 링크",url:u.href};
}
function cleanImageUrl(value){try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password?u.href:null;}catch{return null;}}
async function getJSON(url,ms=6500){
 const ac=new AbortController();const timer=setTimeout(()=>ac.abort(),ms);
 try{const res=await fetch(url,{signal:ac.signal,credentials:"omit",referrerPolicy:"no-referrer"});if(!res.ok)throw Error("정보를 가져올 수 없어요.");return await res.json();}finally{clearTimeout(timer);}
}
let appleRequestId=0;
async function appleLookup(link){
 const url="https://itunes.apple.com/lookup?id="+encodeURIComponent(link.id)+"&country="+encodeURIComponent(link.country)+"&entity=song";
 try{return await getJSON(url,3500);}catch{
  return await new Promise((resolve,reject)=>{
   const cb="moodlistApple_"+(++appleRequestId),script=document.createElement("script");let timer;
   const finish=()=>{clearTimeout(timer);script.remove();delete window[cb];};
   window[cb]=data=>{finish();resolve(data);};
   script.onerror=()=>{finish();reject(Error("Apple Music 정보 조회 실패"));};
   timer=setTimeout(()=>{finish();reject(Error("Apple Music 정보 조회 시간 초과"));},5000);
   script.src=url+"&callback="+cb;script.referrerPolicy="no-referrer";document.head.append(script);
  });
 }
}
const externalMetaCache=new Map();
async function fetchExternalMetadata(link,force=false){
 if(!force&&externalMetaCache.has(link.url))return externalMetaCache.get(link.url);
 let out={};
 if(link.provider==="youtube"||link.provider==="ytmusic"){
  out.coverUrl="https://i.ytimg.com/vi/"+link.id+"/hqdefault.jpg";
  try{const d=await getJSON("https://www.youtube.com/oembed?format=json&url="+encodeURIComponent("https://www.youtube.com/watch?v="+link.id));out.title=d.title;out.artist=d.author_name;out.coverUrl=d.thumbnail_url||out.coverUrl;}catch{}
 }else if(link.provider==="spotify"){
  try{const d=await getJSON("https://open.spotify.com/oembed?url="+encodeURIComponent(link.url));out={title:d.title,artist:d.author_name,coverUrl:d.thumbnail_url};}catch{}
 }else if(link.provider==="apple"){
  try{const d=await appleLookup(link);
   const song=d.results?.find(r=>String(r.trackId)===link.id&&r.kind==="song");
   if(song)out={title:song.trackName,artist:song.artistName,duration:song.trackTimeMillis/1000,coverUrl:song.artworkUrl100};
  }catch{}
 }else if(link.provider==="soundcloud"){
  try{const d=await getJSON("https://soundcloud.com/oembed?format=json&url="+encodeURIComponent(link.url));out={title:d.title,artist:d.author_name,coverUrl:d.thumbnail_url};}catch{}
 }
 // For other stores, only an exact catalog URL relation is trusted; no guessed album.
 if(!out.coverUrl&&["melon","genie","bugs","flo","vibe","tidal","deezer"].includes(link.provider)){
  try{
   const d=await getJSON("https://musicbrainz.org/ws/2/url?resource="+encodeURIComponent(link.url)+"&inc=recording-rels+release-rels&fmt=json",4500);
   const rel=d.relations?.find(r=>r.release?.id);
   if(rel?.release?.id&&/^[a-f0-9-]{36}$/i.test(rel.release.id))out.coverUrl="https://coverartarchive.org/release/"+rel.release.id+"/front-500";
   const rec=d.relations?.find(r=>r.recording?.id)?.recording;
   if(rec){out.title=rec.title;out.duration=rec.length?rec.length/1000:undefined;}
  }catch{}
 }
 out.coverUrl=cleanImageUrl(out.coverUrl);if(out.title||out.coverUrl)externalMetaCache.set(link.url,out);return out;
}
async function loadExternalCover(t,url){
 url=cleanImageUrl(url);if(!url)return false;
 const revision=t.coverRevision||0;
 try{const image=await Promise.race([toImage(url),new Promise((_,reject)=>setTimeout(()=>reject(Error("이미지 시간 초과")),6500))]);if(trackById(t.id)&&!t.coverData&&(t.coverRevision||0)===revision){t.cover=image;t.coverUrl=url;return true;}}catch{}
 return false;
}
async function autoCover(t,force=false){
 if(t.type!=="external"||t.coverData)return;
 const request=(t.metaRequest||0)+1;t.metaRequest=request;t.coverStatus="loading";updateList();
 const m=await fetchExternalMetadata(t.link,force);
 if(!trackById(t.id)||t.metaRequest!==request)return;
 if(!t.titleEdited&&m.title)t.title=String(m.title).slice(0,160);
 if(!t.artistEdited&&m.artist)t.artist=String(m.artist).slice(0,120);
 if(!t.durationEdited&&Number.isFinite(m.duration)&&m.duration>0)t.duration=m.duration;
 t.coverUrl=m.coverUrl||t.coverUrl;
 const loaded=t.coverData?true:await loadExternalCover(t,t.coverUrl);
 if(!trackById(t.id)||t.metaRequest!==request)return;
 t.coverStatus=t.coverData?"manual":loaded?"ready":"missing";updateList();
}

function make(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
function iconButton(text,label,action){const b=make("button","icon-btn",text);b.type="button";b.title=label;b.setAttribute("aria-label",label);b.onclick=action;return b;}
function updateList(){
 syncObjectTrack();
 $("track-count").textContent=tracks.length+"곡";$("total-time").textContent=fmt(tracks.reduce((n,t)=>n+(t.duration||0),0));
 const list=$("track-list"),focused=document.activeElement,focusKey=list.contains(focused)?focused.dataset.field:null,focusTrack=focusKey?focused.closest(".track")?.dataset.trackId:null,selection=focusKey&&typeof focused.selectionStart==="number"?[focused.selectionStart,focused.selectionEnd]:null;list.replaceChildren();
 if(!tracks.length){const empty=make("div","empty","아직 추가된 곡이 없어요.");list.append(empty);}
 tracks.forEach((t,i)=>{
  const row=make("div","track"+(t.id===activeId?" active":""));row.dataset.trackId=t.id;
  const head=make("div","track-head"),cover=make("img","track-art");cover.alt="";if(t.cover)cover.src=t.cover.src;else cover.src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const play=make("button","track-play",t.id===activeId?"★":"☆");play.title="오브젝트에 표시할 곡";play.setAttribute("aria-label",t.title+" 대표곡으로 선택");play.setAttribute("aria-pressed",String(t.id===activeId));play.onclick=()=>{activeId=activeId===t.id?null:t.id;updateList();};
  const meta=make("div","track-meta",String(i+1).padStart(2,"0")+" · "+fmt(t.duration)+(t.type==="external"?" · "+t.link.label:""));
  const actions=make("div","track-actions");
  const up=iconButton("↑","위로 이동",()=>move(i,-1)),down=iconButton("↓","아래로 이동",()=>move(i,1));up.disabled=i===0;down.disabled=i===tracks.length-1;
  actions.append(up,down,iconButton("×","곡 삭제",()=>removeTrack(t.id)));head.append(play,meta,actions);
  const name=make("input"),artist=make("input");name.value=t.title;artist.value=t.artist;name.dataset.field="title";artist.dataset.field="artist";name.placeholder="곡 제목";artist.placeholder="아티스트";name.maxLength=160;artist.maxLength=120;name.setAttribute("aria-label","곡 "+(i+1)+" 제목");artist.setAttribute("aria-label","곡 "+(i+1)+" 아티스트");
  name.oninput=()=>{t.title=name.value;t.titleEdited=true;syncObjectTrack();redraw();refreshFonts();};artist.oninput=()=>{t.artist=artist.value;t.artistEdited=true;syncObjectTrack();redraw();refreshFonts();};
  const artRow=make("div","track-cover-row"),artInput=make("input");artInput.type="file";artInput.accept="image/*";artInput.hidden=true;const artButton=make("button","button","앨범 커버");artButton.onclick=()=>artInput.click();artInput.onchange=()=>{const f=artInput.files[0];artInput.value="";if(f)openCoverCrop(t,f);};
  const clear=iconButton("×","앨범 커버 초기화",()=>{t.coverRevision=(t.coverRevision||0)+1;t.cover=null;t.coverData=null;updateList();autoCover(t,true);});
  artRow.append(cover,artButton,artInput,clear);row.append(head,name,artist,artRow);
  if(t.type==="external"){const l=make("label","track-duration","길이(초)");const d=make("input");d.type="number";d.min="0";d.max="86400";d.placeholder="직접 입력";d.value=Number.isFinite(t.duration)?t.duration.toFixed(0):"";d.onchange=()=>{t.durationEdited=true;t.duration=d.value===""?NaN:Math.max(0,Math.min(86400,Number(d.value)));updateList();};l.append(d);row.append(l);}
  if(t.type==="external"){
   const info=make("div","external-info"),source=make("a","source-link",t.link.label+"에서 열기 ↗");source.href=t.link.url;source.target="_blank";source.rel="noopener noreferrer";source.referrerPolicy="no-referrer";info.append(source);
   const status=make("span","cover-status",t.coverStatus==="loading"?"커버 불러오는 중…":t.coverData?"직접 지정한 커버":t.coverStatus==="ready"?"커버 적용됨":"자동 커버 없음");info.append(status);
   const buttons=make("div","external-actions"),retry=make("button","text-button","다시 가져오기"),urlBtn=make("button","text-button","커버 이미지 주소");
   retry.disabled=t.coverStatus==="loading"||!!t.coverData;retry.onclick=()=>autoCover(t,true);urlBtn.onclick=()=>{const value=prompt("앨범 커버 이미지의 HTTPS 주소를 입력하세요. 사용 권한이 있는 이미지로 지정해 주세요.");if(!value)return;const address=cleanImageUrl(value.trim());if(!address){notify("올바른 HTTPS 이미지 주소를 입력해 주세요.");return;}(async()=>{try{const img=await toImage(address);if(!trackById(t.id))return;t.coverRevision=(t.coverRevision||0)+1;t.cover=img;t.coverData=address;t.coverStatus="manual";updateList();}catch{notify("이미지 주소를 불러오지 못했어요. 파일로 직접 추가해 주세요.");}})();};buttons.append(retry,urlBtn);row.append(info,buttons);
  }
  list.append(row);
 });
 if(focusKey&&focusTrack){const next=[...list.querySelectorAll("input[data-field]")].find(el=>el.dataset.field===focusKey&&el.closest(".track").dataset.trackId===focusTrack);if(next){next.focus({preventScroll:true});if(selection)next.setSelectionRange(...selection);}}
 redraw();refreshFonts();
}
// Square cover crop: coordinates are in original-image pixels, independent of the preview size.
const cropDialog=$("cover-crop-dialog"),cropCanvas=$("crop-preview"),cropContext=cropCanvas.getContext("2d");
let cropSession=null;
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
function cropBounds(img,size,x,y){
 const max=Math.min(img.naturalWidth,img.naturalHeight),min=Math.min(max,Math.max(1,max/5));
 size=clamp(size,min,max);
 return {size,x:clamp(x,0,img.naturalWidth-size),y:clamp(y,0,img.naturalHeight-size)};
}
function cropFit(img){
 const scale=Math.min((cropCanvas.width-32)/img.naturalWidth,(cropCanvas.height-32)/img.naturalHeight);
 const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
 return {scale,x:(cropCanvas.width-w)/2,y:(cropCanvas.height-h)/2,w,h};
}
function renderCrop(){
 const s=cropSession;if(!s||!s.image)return;
 const {image:im,region:r}=s,f=cropFit(im),g=cropContext;
 const x=f.x+r.x*f.scale,y=f.y+r.y*f.scale,z=r.size*f.scale;
 g.clearRect(0,0,cropCanvas.width,cropCanvas.height);
 g.fillStyle="#24212b";g.fillRect(0,0,cropCanvas.width,cropCanvas.height);
 g.drawImage(im,f.x,f.y,f.w,f.h);
 g.fillStyle="rgba(15,12,21,.56)";g.beginPath();g.rect(f.x,f.y,f.w,f.h);g.rect(x,y,z,z);g.fill("evenodd");
 g.strokeStyle="#fff";g.lineWidth=2;g.strokeRect(x,y,z,z);
 g.strokeStyle="rgba(255,255,255,.55)";g.lineWidth=1;g.beginPath();
 for(const n of [1/3,2/3]){g.moveTo(x+z*n,y);g.lineTo(x+z*n,y+z);g.moveTo(x,y+z*n);g.lineTo(x+z,y+z*n);}g.stroke();
 g.strokeStyle="#fff";g.lineWidth=5;g.lineCap="square";
 const a=Math.min(17,z*.22);
 for(const [sx,sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
  const cx=x+(sx>0?z:0),cy=y+(sy>0?z:0);g.beginPath();g.moveTo(cx-sx*a,cy);g.lineTo(cx,cy);g.lineTo(cx,cy-sy*a);g.stroke();
 }
 const max=Math.min(im.naturalWidth,im.naturalHeight),zoom=Math.round(max/r.size*100);
 $("crop-zoom").value=zoom;$("crop-zoom-label").textContent=zoom+"%";
 const dx=im.naturalWidth-r.size,dy=im.naturalHeight-r.size;
 $("crop-x").disabled=dx<.001;$("crop-y").disabled=dy<.001;
 $("crop-x").value=dx>.001?Math.round(r.x/dx*100):50;$("crop-y").value=dy>.001?Math.round(r.y/dy*100):50;
}
function resetCrop(){
 const s=cropSession;if(!s?.image)return;
 const im=s.image,z=Math.min(im.naturalWidth,im.naturalHeight);
 s.region=cropBounds(im,z,(im.naturalWidth-z)/2,(im.naturalHeight-z)/2);renderCrop();
}
async function openCoverCrop(track,file){
 if(cropSession)return;
 const url=URL.createObjectURL(file),session=cropSession={track,url,image:null,region:null,saving:false,drag:null};
 try{
  const image=await toImage(url);
  if(cropSession!==session||trackById(track.id)!==track)return;
  session.image=image; $("crop-error").hidden=true; $("crop-error").textContent="";
  $("crop-apply").disabled=false;$("crop-cancel").disabled=false;
  resetCrop();cropDialog.showModal();cropCanvas.focus();
 }catch{notify("커버를 읽지 못했어요.");}
 finally{if(!cropDialog.open&&cropSession===session){URL.revokeObjectURL(url);cropSession=null;}}
}
function closeCrop(){
 if(cropSession?.saving)return;
 cropDialog.close();
}
cropDialog.addEventListener("close",()=>{if(cropSession)URL.revokeObjectURL(cropSession.url);cropSession=null;});
cropDialog.addEventListener("cancel",e=>{e.preventDefault();closeCrop();});
$("crop-cancel").onclick=closeCrop;$("crop-reset").onclick=resetCrop;
$("crop-zoom").addEventListener("input",()=>{
 const s=cropSession;if(!s?.image||s.saving)return;const r=s.region,z=Math.min(s.image.naturalWidth,s.image.naturalHeight)*100/Number($("crop-zoom").value);
 s.region=cropBounds(s.image,z,r.x+(r.size-z)/2,r.y+(r.size-z)/2);renderCrop();
});
for(const [id,axis,dim] of [["crop-x","x","naturalWidth"],["crop-y","y","naturalHeight"]]){
 $(id).addEventListener("input",()=>{const s=cropSession;if(!s?.image||s.saving)return;
  const r={...s.region};r[axis]=(s.image[dim]-r.size)*Number($(id).value)/100;s.region=cropBounds(s.image,r.size,r.x,r.y);renderCrop();
 });
}
function cropPointer(e,s){
 const b=cropCanvas.getBoundingClientRect(),f=cropFit(s.image);
 return {x:((e.clientX-b.left)*cropCanvas.width/b.width-f.x)/f.scale,y:((e.clientY-b.top)*cropCanvas.height/b.height-f.y)/f.scale,hit:22*cropCanvas.width/b.width/f.scale};
}
cropCanvas.addEventListener("pointerdown",e=>{
 const s=cropSession;if(!s?.image||s.saving||s.drag)return;
 e.preventDefault();cropCanvas.focus();const p=cropPointer(e,s),r=s.region;
 let corner=null;
 for(const [sx,sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){const x=r.x+(sx>0?r.size:0),y=r.y+(sy>0?r.size:0);if(Math.hypot(p.x-x,p.y-y)<=p.hit){corner={sx,sy,ax:r.x+(sx<0?r.size:0),ay:r.y+(sy<0?r.size:0)};break;}}
 if(!corner&&(p.x<r.x||p.x>r.x+r.size||p.y<r.y||p.y>r.y+r.size)){s.region=cropBounds(s.image,r.size,p.x-r.size/2,p.y-r.size/2);renderCrop();}
 s.drag={id:e.pointerId,p,region:{...s.region},corner};cropCanvas.setPointerCapture(e.pointerId);
});
cropCanvas.addEventListener("pointermove",e=>{
 const s=cropSession,d=s?.drag;if(!d||d.id!==e.pointerId||s.saving)return;
 const p=cropPointer(e,s),r=d.region,dx=p.x-d.p.x,dy=p.y-d.p.y;
 if(d.corner){
  const {sx,sy,ax,ay}=d.corner,max=Math.min(sx>0?s.image.naturalWidth-ax:ax,sy>0?s.image.naturalHeight-ay:ay);
  const min=Math.min(s.image.naturalWidth,s.image.naturalHeight)/5,z=clamp(r.size+(sx*dx+sy*dy)/2,min,max);
  s.region=cropBounds(s.image,z,sx>0?ax:ax-z,sy>0?ay:ay-z);
 }else s.region=cropBounds(s.image,r.size,r.x+dx,r.y+dy);
 renderCrop();
});
for(const event of ["pointerup","pointercancel","lostpointercapture"])cropCanvas.addEventListener(event,e=>{if(cropSession?.drag?.id===e.pointerId)cropSession.drag=null;});
cropCanvas.addEventListener("keydown",e=>{
 const s=cropSession;if(!s?.image||s.saving||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
 e.preventDefault();const r=s.region,n=r.size*(e.shiftKey?.08:.015),dx=e.key==="ArrowLeft"?-n:e.key==="ArrowRight"?n:0,dy=e.key==="ArrowUp"?-n:e.key==="ArrowDown"?n:0;
 s.region=cropBounds(s.image,r.size,r.x+dx,r.y+dy);renderCrop();
});
$("crop-apply").onclick=async()=>{
 const s=cropSession;if(!s?.image||s.saving)return;s.saving=true;
 $("crop-apply").disabled=true;$("crop-cancel").disabled=true;$("crop-error").hidden=true;
 try{
  const r=s.region,c=document.createElement("canvas");c.width=c.height=640;
  c.getContext("2d").drawImage(s.image,r.x,r.y,r.size,r.size,0,0,640,640);
  const data=c.toDataURL("image/webp",.9),im=await toImage(data);
  if(trackById(s.track.id)!==s.track)throw Error("곡을 찾을 수 없어요.");
  s.track.coverRevision=(s.track.coverRevision||0)+1;s.track.cover=im;s.track.coverData=data;s.track.coverStatus="manual";
  s.saving=false;cropDialog.close();updateList();notify("앨범 커버를 적용했어요.");
 }catch(e){s.saving=false;$("crop-apply").disabled=false;$("crop-cancel").disabled=false;$("crop-error").textContent="이미지를 자르지 못했어요. 다시 시도해 주세요.";$("crop-error").hidden=false;}
};
function move(i,delta){const j=i+delta;if(j<0||j>=tracks.length)return;[tracks[i],tracks[j]]=[tracks[j],tracks[i]];updateList();}
function removeTrack(id){const t=trackById(id);if(!t)return;if(activeId===id)activeId=null;tracks=tracks.filter(t=>t.id!==id);if(t.type==="audio"&&t.url)URL.revokeObjectURL(t.url);updateList();}
$("audio-input").addEventListener("change",e=>{
 const files=Array.from(e.target.files);e.target.value="";
 for(const file of files){
  const t={id:++idCounter,type:"audio",title:file.name.replace(/\.[^.]+$/,""),artist:"",file,url:URL.createObjectURL(file),duration:NaN};
  tracks.push(t);const probe=new Audio();probe.preload="metadata";probe.onloadedmetadata=()=>{t.duration=probe.duration;probe.removeAttribute("src");probe.load();if(trackById(t.id)){$("total-time").textContent=fmt(tracks.reduce((n,x)=>n+(x.duration||0),0));const row=$("track-list").children[tracks.indexOf(t)];if(row)row.querySelector(".track-meta").textContent=String(tracks.indexOf(t)+1).padStart(2,"0")+" · "+fmt(t.duration);redraw();}};probe.onerror=()=>{notify(file.name+" : 오디오 형식을 확인해 주세요.");};probe.src=t.url;
 }
 updateList();if(files.length)notify(files.length+"곡을 추가했어요.");
});
function videoIdFromUrl(value){
 let u;try{u=new URL(value);}catch{return null;}
 if(!["https:","http:"].includes(u.protocol))return null;
 const host=u.hostname.toLowerCase();let id=null;
 if(host==="youtu.be")id=u.pathname.split("/")[1];
 else if(["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com","www.youtube-nocookie.com","youtube-nocookie.com"].includes(host)){
  id=u.searchParams.get("v");if(!id&&/^\/(embed|shorts|live)\//.test(u.pathname))id=u.pathname.split("/")[2];
 }
 return id&&/^[\w-]{11}$/.test(id)?id:null;
}
$("youtube-open").onclick=()=>{$("youtube-error").textContent="";$("link-provider").textContent="";$("youtube-dialog").showModal();};
$("youtube-url").addEventListener("input",()=>{const link=externalLink($("youtube-url").value);$("link-provider").textContent=link?link.label+" 링크 · 곡 추가 후 커버를 자동으로 찾아요.":"";});
$("youtube-form").onsubmit=e=>{e.preventDefault();const link=externalLink($("youtube-url").value);if(!link){$("youtube-error").textContent="개별 곡의 공유 주소를 확인해 주세요. Apple Music은 앨범 전체가 아닌 곡 링크를 선택해 주세요.";return;}
 const title=$("youtube-title").value.trim(),artist=$("youtube-artist").value.trim(),rawDuration=$("youtube-duration").value;
 const t={id:++idCounter,type:"external",link,title:title||link.label+" 곡",artist,duration:rawDuration===""?NaN:Number(rawDuration),titleEdited:!!title,artistEdited:!!artist,durationEdited:rawDuration!=="",coverStatus:"loading"};
 tracks.push(t);e.target.reset();$("youtube-dialog").close();updateList();notify(link.label+" 링크를 추가했어요.");autoCover(t);
};
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>{if(!job)$(b.dataset.close).close();});
function filename(ext){const name=$("title").value.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g,"_").slice(0,100)||"playlist";return name+"."+ext;}
function download(blob,ext){const url=URL.createObjectURL(blob),a=make("a");a.href=url;a.download=filename(ext);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
async function imageExport(type,ext){await assetsReady;await prepareFonts();const t=representativeTrack(),d=Number.isFinite(t?.duration)?t.duration:0,e=$("play-seconds").value!==""?Number($("play-seconds").value):d*Number($("play-position").value)/100;draw(t,e,d);canvas.toBlob(blob=>{if(blob){download(blob,ext);notify(ext.toUpperCase()+" 이미지 저장을 시작했어요.");}else $("export-error").textContent="이미지를 저장하지 못했어요.";},type,.95);}
$("png").onclick=()=>imageExport("image/png","png");$("jpg").onclick=()=>imageExport("image/jpeg","jpg");
// Offline video encoding: no captureStream, live audio playback or animation clock.
const videoConfigCache={};let checkingFormats=null,formatsReady=false;
async function probeVideoFormats(){
 if(checkingFormats)return checkingFormats;
 checkingFormats=(async()=>{
  if(!window.Worker||!window.VideoEncoder||!window.AudioEncoder||!window.OffscreenCanvas||!window.OfflineAudioContext)return;
  for(const [format,codecs,acodec] of [["mp4",["avc1.420028","avc1.4d0028"],"mp4a.40.2"],["webm",["vp8"],"opus"]]){
   const audioConfig={codec:acodec,sampleRate:48000,numberOfChannels:2,bitrate:192000,...(format==="mp4"?{aac:{format:"aac"}}:{})};
   try{if(!(await AudioEncoder.isConfigSupported(audioConfig)).supported)continue;
    for(const codec of codecs){
     const videoConfig={codec,width:canvas.width,height:canvas.height,bitrate:2500000,framerate:24,latencyMode:"realtime",...(format==="mp4"?{avc:{format:"avc"}}:{})};
     if((await VideoEncoder.isConfigSupported(videoConfig)).supported){videoConfigCache[format]={videoConfig,audioConfig};break;}
    }
   }catch{}
  }
 })().finally(()=>{formatsReady=true;updateExport();});
 return checkingFormats;
}
function updateExport(){
 const local=tracks.filter(t=>t.type==="audio"),excluded=tracks.length-local.length,mp4=!!videoConfigCache.mp4,webm=!!videoConfigCache.webm,select=$("video-format");
 for(const option of select.options)option.disabled=!videoConfigCache[option.value];
 if(!videoConfigCache[select.value]&&(mp4||webm))select.value=mp4?"mp4":"webm";
 const format=select.value,supported=!!videoConfigCache[format];
 $("video-format-note").textContent=!formatsReady?"사용 가능한 인코더를 확인하는 중…":mp4?"실시간 녹화 없이 파일을 생성합니다. 다른 탭으로 이동해도 작업을 이어갈 수 있지만, 브라우저를 종료하거나 기기가 절전 상태가 되면 중단될 수 있어요.":webm?"이 기기는 MP4 인코더를 지원하지 않아 WebM으로 저장할 수 있어요. 실시간 녹화 없이 파일을 생성합니다.":"이 브라우저에서는 새 영상 인코딩 방식을 지원하지 않아요. 최신 Chrome 또는 Edge에서 시도해 주세요.";
 $("export-info").textContent=local.length+"곡 · "+fmt(total())+(excluded?" · 외부 링크 "+excluded+"곡 제외":"")+(supported?" · "+format.toUpperCase()+" · Full HD / 24fps":"");
 select.disabled=!!job||(!mp4&&!webm);
 $("video").textContent=supported?format.toUpperCase()+" 동영상 저장":"동영상 저장";
 $("video").disabled=!!job||!local.length||!supported;
}
$("video-format").addEventListener("change",updateExport);
$("export-open").onclick=()=>{$("export-error").textContent="";updateExport();$("export-dialog").showModal();probeVideoFormats();};
$("export-dialog").addEventListener("cancel",e=>{if(job)e.preventDefault();});
function setLocked(on){
 document.querySelectorAll("#export-dialog button:not(#cancel)").forEach(b=>b.disabled=on);
 $("recording-ui").hidden=!on;$("video-format").disabled=on;
 if(!on)updateExport();
}
$("cancel").onclick=()=>{if(job){job.cancelled=true;job.stop?.();$("record-label").textContent="취소하는 중…";}};
async function exportScene(t,duration){
 const kind=$("layout").value,w=canvas.width,h=canvas.height,box={x:w*.035,y:h*.08,w:w*.365,h:h*.84},selected=objectTrackForFrame(t,true);
 draw(t,0,duration,0,kind==="cd");
 const scene={base:await createImageBitmap(canvas)};
 if(kind==="cd"){
  const im=assets.cd,scale=Math.min(box.w/im.naturalWidth,box.h/im.naturalHeight)*1.02;
  const side=Math.ceil(Math.hypot(im.naturalWidth,im.naturalHeight)*scale)+4;
  // Draw a transparent sprite in the existing canvas, crop it and restore the preview.
  ctx.clearRect(0,0,w,h);
  const cx=box.x+box.w/2,cy=box.y+box.h/2;
  // Center the sprite on the canvas so the crop never clips the vinyl.
  const spriteBox={...box,x:(w-box.w)/2,y:(h-box.h)/2};
  drawObject(kind,spriteBox,selected,displayState(selected,0,duration),0,false);
  const crop=Math.min(side,h,w),sx=Math.floor((w-crop)/2),sy=Math.floor((h-crop)/2);
  scene.sprite=await createImageBitmap(canvas,sx,sy,crop,crop);scene.spritePosition={cx,cy};
 }else if(kind==="player"&&selected===t){
  const im=assets.player,scale=Math.min(box.w/im.naturalWidth,box.h/im.naturalHeight)*.95;
  scene.player={x:box.x+box.w/2-im.naturalWidth*scale/2,y:box.y+box.h/2-im.naturalHeight*scale/2,scale,duration};
 }else if(kind==="mp3"&&$("mp3-display").value==="text"&&selected===t){
  const im=assets.mp3,scale=Math.min(box.w/im.naturalWidth,box.h/im.naturalHeight)*.95;
  scene.mp3={x:box.x+box.w/2-im.naturalWidth*scale/2,y:box.y+box.h/2-im.naturalHeight*scale/2,scale,duration,screen:MP3_SCREEN};
 }
 // createImageBitmap snapshots are resolved before another draw.
 draw();return scene;
}
$("video").onclick=async()=>{
 if(job)return;
 const local=tracks.filter(t=>t.type==="audio"),format=$("video-format").value,configs=videoConfigCache[format];if(!local.length||!configs)return;
 const current=job={cancelled:false,stop:null};let worker,readyURL=null;
 setLocked(true);$("ready-video").hidden=true;const previous=$("ready-video");if(previous.dataset.url){URL.revokeObjectURL(previous.dataset.url);delete previous.dataset.url;previous.removeAttribute("href");}$("export-error").textContent="";$("progress").value=0;$("record-label").textContent="영상 준비 중…";
 try{
  await assetsReady;await prepareFonts();if(current.cancelled)return;
  if(total()>3600+.1)throw Error("한 번에 최대 60분까지 저장할 수 있어요.");
  const estimate=total()||1,decoder=new OfflineAudioContext(2,1,48000);
  worker=new Worker("./video-worker.js?v=mobile-aac-fix");let index=0,actual=0;
  const blob=await new Promise((resolve,reject)=>{
   current.stop=()=>{worker.terminate();reject(Error("취소됨"));};
   worker.onerror=e=>reject(Error(e.message||"영상 처리기를 실행하지 못했어요."));
   worker.onmessage=async({data:m})=>{try{
    if(current.cancelled)return;
    if(m.type==="error")throw Error(m.message);
    if(m.type==="done"){if(!m.blob?.size)throw Error("저장된 영상이 비어 있어요.");resolve(m.blob);return;}
    if(m.type==="progress"){
     $("progress").value=Math.min(99,m.seconds/estimate*100);
     $("record-label").textContent=m.finalizing?"영상 파일을 정리하는 중…":fmt(m.seconds)+" / 약 "+fmt(estimate)+" · 영상 생성 중";return;
    }
    if(m.type!=="next")return;
    actual=m.seconds;
    if(index===local.length){$("record-label").textContent="영상 파일을 정리하는 중…";worker.postMessage({type:"finish"});return;}
    const t=local[index++];$("record-label").textContent="오디오 준비: "+t.title;
    let buffer;try{buffer=await decoder.decodeAudioData(await t.file.arrayBuffer());}catch{throw Error("오디오를 읽을 수 없어요: "+t.title);}
    if(current.cancelled)return;if(!buffer.length||actual+buffer.duration>3600+.1)throw Error("한 번에 최대 60분까지 저장할 수 있어요.");
    const left=buffer.getChannelData(0).slice(),right=buffer.getChannelData(Math.min(1,buffer.numberOfChannels-1)).slice();
    const scene=await exportScene(t,buffer.duration);if(current.cancelled){scene.base.close();scene.sprite?.close();return;}
    $("record-label").textContent=fmt(actual)+" / 약 "+fmt(estimate)+" · 영상 생성 중";
    worker.postMessage({type:"track",...scene,left,right},[scene.base,...(scene.sprite?[scene.sprite]:[]),left.buffer,right.buffer]);
   }catch(e){reject(e);}};
   worker.postMessage({type:"init",format,width:canvas.width,height:canvas.height,estimate,...configs});
  });
  if(!current.cancelled){
   $("progress").value=100;$("record-label").textContent="영상 생성 완료 · 저장할 수 있어요.";
   readyURL=URL.createObjectURL(blob);const link=$("ready-video");if(link.dataset.url)URL.revokeObjectURL(link.dataset.url);
   link.href=readyURL;link.dataset.url=readyURL;link.download=filename(format);link.hidden=false;link.click();notify(format.toUpperCase()+" 동영상 저장을 시작했어요.");
  }
 }catch(e){if(!current.cancelled)$("export-error").textContent=e.message||"영상 저장에 실패했어요.";}
 finally{worker?.terminate();job=null;setLocked(false);updateList();draw();}
};

rangeLabels();updateList();assetsReady.then(redraw);document.fonts.ready.then(redraw);refreshFonts();

// Responsive editor tabs. Switch visibility only; keep form values and audio files intact.
{
 const mobile=window.matchMedia("(max-width:720px)");
 const buttons=[...document.querySelectorAll("[data-editor-pane]")];
 let pane=mobile.matches?"tracks":"style";
 function showPane(next){
  if(!mobile.matches&&next==="tracks")next="style";
  pane=next;document.body.dataset.editorPane=next;
  buttons.forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.editorPane===next)));
 }
 buttons.forEach(button=>button.addEventListener("click",()=>showPane(button.dataset.editorPane)));
 mobile.addEventListener("change",()=>showPane(pane));
 showPane(pane);
}

// One editable draft per site, stored entirely in IndexedDB on this browser.
// Files are stored as File/Blob values rather than temporary object URL strings.
{
 const key=(location.pathname.replace(/\/index\.html$/,"/").replace(/\/$/,"")||"/");
 const state={db:null,ready:false,paused:false,revision:0,saved:0,timer:0,writing:null};
 const cachedCovers=new WeakMap();
 const saveButton=$("save-project"),newButton=$("new-project"),status=$("save-status"),main=document.querySelector("main"),exportButton=$("export-open");
 const statusText=(v,kind="")=>{status.textContent=v;status.dataset.state=kind;};
 const time=()=>new Date().toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit"});
 function openDraftDB(){
  return new Promise((resolve,reject)=>{
   if(!window.indexedDB){reject(Error("저장소 미지원"));return;}
   const rq=indexedDB.open("all-in-1-playlist-drafts",1);
   rq.onupgradeneeded=()=>{if(!rq.result.objectStoreNames.contains("drafts"))rq.result.createObjectStore("drafts");};
   rq.onsuccess=()=>resolve(rq.result);rq.onerror=()=>reject(rq.error);rq.onblocked=()=>reject(Error("저장소가 다른 창에서 사용 중"));
  });
 }
 function transact(mode,op){
  return new Promise((resolve,reject)=>{
   try{
    const tx=state.db.transaction("drafts",mode),rq=op(tx.objectStore("drafts"));
    tx.oncomplete=()=>resolve(rq.result);tx.onabort=()=>reject(tx.error||Error("저장 취소"));tx.onerror=()=>reject(tx.error||rq.error);
   }catch(e){reject(e);}
  });
 }
 function localCover(img){
  if(!img)return null;
  if(cachedCovers.has(img))return cachedCovers.get(img);
  let data=null;
  try{
   if(img.src.startsWith("data:"))data=img.src;
   else{const c=document.createElement("canvas"),k=Math.min(1,640/Math.max(img.naturalWidth,img.naturalHeight));c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));c.getContext("2d").drawImage(img,0,0,c.width,c.height);data=c.toDataURL("image/webp",.88);}
  }catch{}
  cachedCovers.set(img,data);return data;
 }
 function snapshot(){
  const values=Object.fromEntries(controls.map(id=>[id,$(id).value]));
  const fontKeys={};
  for(const id of ["font","track-font"]){const entry=[...privateFonts].find(([,f])=>f.family===values[id]);if(entry)fontKeys[id]=entry[0];}
  const items=tracks.map(t=>({
   id:t.id,type:t.type,title:t.title,artist:t.artist,duration:t.duration,
   file:t.type==="audio"?t.file:undefined,link:t.link,
   titleEdited:!!t.titleEdited,artistEdited:!!t.artistEdited,durationEdited:!!t.durationEdited,
   coverData:t.coverData||null,coverUrl:t.coverUrl||null,savedCover:localCover(t.cover),
   coverStatus:t.coverStatus==="loading"?"missing":t.coverStatus
  }));
  return {schema:1,values,fontKeys,tracks:items,activeId,theme,idCounter,backgroundData,objectData,videoFormat:$("video-format").value,savedAt:Date.now()};
 }
 function schedule(){
  if(!state.ready||state.paused)return;
  state.revision++;statusText("자동저장 대기 중…","pending");
  clearTimeout(state.timer);state.timer=setTimeout(()=>saveDraft(false),450);
 }
 projectChanged=schedule;
 async function saveDraft(manual=false){
  if(!state.ready||state.paused)return false;
  clearTimeout(state.timer);
  // Serialize writes, so an earlier snapshot can never replace a newer one.
  while(state.writing){await state.writing;if(state.paused)return false;}
  if(!manual&&state.revision===state.saved)return true;
  const revision=state.revision;
  statusText("작업 저장 중…","pending");
  const writing=(async()=>{
   try{
    const draft=snapshot();
    await transact("readwrite",s=>s.put(draft,key));
    state.saved=revision;
    if(state.revision===revision)statusText("✓ 저장 완료 · "+time());
    if(manual)notify("편집 작업을 이 브라우저에 저장했어요.");
    return true;
   }catch(e){
    statusText(e?.name==="QuotaExceededError"?"저장 공간 부족 · 작업을 저장하지 못했어요.":"저장 실패 · 작업 저장을 다시 눌러 주세요.","error");
    if(manual)notify("작업 저장에 실패했어요. 현재 창을 닫지 마세요.");
    return false;
   }
  })();
  state.writing=writing;
  const success=await writing;
  if(state.writing===writing)state.writing=null;
  if(success&&state.revision!==state.saved&&!state.paused){clearTimeout(state.timer);state.timer=setTimeout(()=>saveDraft(false),150);}
  return success;
 }
 async function restoreDraft(draft){
  if(!draft||draft.schema!==1||!Array.isArray(draft.tracks))return false;
  const safeImage=async(data)=>{if(!data)return null;try{return await Promise.race([toImage(data),new Promise((_,reject)=>setTimeout(()=>reject(Error("이미지 시간 초과")),5000))]);}catch{return null;}};
  await restorePrivateFonts;
  let missing=0;
  const restoredTracks=await Promise.all(draft.tracks.map(async t=>{
   const restored={...t};
   delete restored.savedCover;
   if(t.type==="audio"){
    if(t.file instanceof Blob)restored.url=URL.createObjectURL(t.file);
    else{missing++;return null;}
   }
   const source=t.savedCover||t.coverData||t.coverUrl;
   restored.cover=await safeImage(source);
   if(source&&!restored.cover){missing++;restored.coverStatus="missing";}
   if(restored.cover&&!restored.coverData)restored.coverStatus="ready";
   return restored;
  }));
  const [bg,obj]=await Promise.all([safeImage(draft.backgroundData),safeImage(draft.objectData)]);
  backgroundData=draft.backgroundData||null;objectData=draft.objectData||null;background=bg;objectImage=obj;bgVersion++;
  if(backgroundData&&!bg)missing++;if(objectData&&!obj)missing++;
  tracks=restoredTracks.filter(Boolean);activeId=draft.activeId??null;
  idCounter=Math.max(Number(draft.idCounter)||0,...tracks.map(t=>t.id),0);
  theme=themes[draft.theme]?draft.theme:"cream";
  for(const id of controls){
   let value=draft.values?.[id];
   if(id==="mp3-display"&&["cover","both"].includes(value))value="text";
   if(id==="track-color"&&value===undefined)value=draft.values?.["text-color"];
   if(draft.fontKeys?.[id])value=privateFonts.get(draft.fontKeys[id])?.family||"pretendard";
   if(value===undefined)continue;
   const el=$(id);
   if(el.tagName==="SELECT"&&![...el.options].some(o=>o.value===value))continue;
   el.value=value;
  }
  if(["mp4","webm"].includes(draft.videoFormat))$("video-format").value=draft.videoFormat;
  document.querySelectorAll("[data-theme]").forEach(b=>b.classList.toggle("selected",b.dataset.theme===theme));
  rangeLabels();updateList();refreshFonts();fontPreferences();
  if(missing)notify("일부 파일 또는 이미지를 복원하지 못했어요. 원본을 다시 추가해 주세요.");
  return true;
 }
 saveButton.onclick=()=>saveDraft(true);
 $("video-format").addEventListener("change",schedule);
 newButton.onclick=async()=>{
  if(!state.ready||state.paused)return;
  if(!confirm("현재 저장된 플레이리스트와 편집 내용을 지우고 새 작업을 시작할까요? 내보낸 파일과 저장한 글꼴은 지워지지 않아요."))return;
  state.paused=true;clearTimeout(state.timer);saveButton.disabled=true;newButton.disabled=true;main.inert=true;exportButton.disabled=true;
  try{if(state.writing)await state.writing;await transact("readwrite",s=>s.delete(key));location.reload();}
  catch{state.paused=false;main.inert=false;exportButton.disabled=false;saveButton.disabled=false;newButton.disabled=false;statusText("새 작업을 시작하지 못했어요. 기존 작업은 유지됩니다.","error");}
 };
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&state.revision!==state.saved)saveDraft(false);});
 window.addEventListener("pagehide",()=>{if(state.revision!==state.saved)saveDraft(false);});
 window.addEventListener("beforeunload",e=>{if(state.ready&&!state.paused&&state.revision!==state.saved){e.preventDefault();e.returnValue="";}});
 // Keep the original data untouched until it has been fully restored.
 main.inert=true;exportButton.disabled=true;
 (async()=>{
  try{
   state.db=await openDraftDB();
   const draft=await transact("readonly",s=>s.get(key));
   const found=await restoreDraft(draft);
   statusText(found?"✓ 저장된 작업 불러옴 · 자동저장 켜짐":"자동저장 켜짐 · 이 브라우저에 저장");
   state.ready=true;saveButton.disabled=false;newButton.disabled=false;
  }catch{statusText("자동저장 사용 불가 · 브라우저 저장소 설정을 확인해 주세요.","error");}
  finally{main.inert=false;exportButton.disabled=false;}
 })();
}
