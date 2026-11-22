import {Vector3} from 'three';
import {cameraEye,cameraPathMode,pathMiddle,initialBend} from './camera-path.js';
// 顶视图只存在于编辑器。全片视频始终使用导演摄影机。
export function floorplan(canvas,{get,commit,select}){
 const g=canvas.getContext('2d');let basis=null,drag=null,marks=[];
 function draw(){
  const {project:p,shot:s,key,selected}=get(),set=p.sets.find(v=>v.id===s.scene),edge=key?'end':'start',cam=s.cameras[key];
  // 拖弯点时只预览临时偏移，松手一次写入历史，撤销能恢复整次拖动。
  let pathShot=s;
  if(drag?.hit.kind==='bend')pathShot={...s,cameraBend:drag.bend.map((v,i)=>v+(i===0?drag.dx:i===2?drag.dz:0))};
  const route=Array.from({length:41},(_,i)=>cameraEye(pathShot,i/40,new Vector3()));
  const boxes=set.blocks||[],points=[...s.actions.flatMap(a=>[a.start,a.end]),...boxes.map(v=>[v.x,v.z]),...route.map(pt=>[pt.x,pt.z])];
  const xx=points.map(v=>v[0]),zz=points.map(v=>v[1]);let xmin=Math.min(...xx),xmax=Math.max(...xx),zmin=Math.min(...zz),zmax=Math.max(...zz);
  const w=canvas.width,h=canvas.height;
  const view=drag?.view||{x:(xmin+xmax)/2,z:(zmin+zmax)/2,scale:Math.min((w-140)/Math.max(5,xmax-xmin),(h-100)/Math.max(3,zmax-zmin))};
  basis=view;const xy=(x,z)=>[w/2+(x-view.x)*view.scale,h/2+(z-view.z)*view.scale];marks=[];
  g.fillStyle='#182633';g.fillRect(0,0,w,h);g.strokeStyle='#304150';g.lineWidth=1;
  let spacing=view.scale;while(spacing<25)spacing*=5;
  const origin=xy(0,0);
  g.beginPath();for(let x=origin[0]%spacing;x<w;x+=spacing){g.moveTo(x,0);g.lineTo(x,h);}for(let y=origin[1]%spacing;y<h;y+=spacing){g.moveTo(0,y);g.lineTo(w,y);}g.stroke();
  g.font='16px system-ui';g.textBaseline='middle';
  function handle(kind,id,point,color,label){
    const [x,y]=point;marks.push({kind,id,x,y});
    g.beginPath();g.arc(x,y,kind==='actor'?10:7,0,Math.PI*2);g.fillStyle=color;g.fill();
    if(id===selected){g.strokeStyle='#fff';g.lineWidth=3;g.stroke();}
    g.fillStyle='#edf2f8';g.fillText(label,x+13,y-6);
  }
  for(const b of boxes){
    const [x,y]=xy(b.x,b.z);g.save();g.translate(x,y);g.rotate(-b.yaw*Math.PI/180);g.fillStyle='#405465';g.fillRect(-b.w*b.scale*view.scale/2,-b.d*b.scale*view.scale/2,b.w*b.scale*view.scale,b.d*b.scale*view.scale);g.restore();
    handle('block',b.id,[x,y],'#a6b5bc',b.name);
  }
  for(const a of s.actions){
    const r=p.roles.find(v=>v.id===a.actor),start=xy(...a.start.slice(0,2)),end=xy(...a.end.slice(0,2));
    g.strokeStyle=r.color;g.lineWidth=2;g.setLineDash([6,5]);g.beginPath();g.moveTo(...start);
    if(a.via)g.quadraticCurveTo(...xy(...a.via),...end);else g.lineTo(...end);g.stroke();g.setLineDash([]);
    const pt=key?end:start,ang=a[edge][2]*Math.PI/180;g.beginPath();g.moveTo(...pt);g.lineTo(pt[0]+19*Math.sin(ang),pt[1]+19*Math.cos(ang));g.stroke();
    handle('actor',r.id,pt,r.color,r.name);
  }
  g.strokeStyle='#a5c4ff';g.lineWidth=3;g.beginPath();
  route.forEach((pt,i)=>{const coords=xy(pt.x,pt.z);if(i)g.lineTo(...coords);else g.moveTo(...coords);});g.stroke();
  if(cameraPathMode(s)==='曲线'){
   const m=pathMiddle(pathShot);handle('bend','bend',xy(m[0],m[2]),'#f5c270','弯点');
  }
  const eye=xy(cam.eye[0],cam.eye[2]),aim=xy(cam.aim[0],cam.aim[2]);g.strokeStyle='#93b7ff';g.beginPath();g.moveTo(...eye);g.lineTo(...aim);g.stroke();handle('camera','cam',eye,'#a5c4ff','机位');
  g.fillStyle='#c1cdd8';g.font='14px system-ui';g.fillText('网格 '+Math.round(spacing/view.scale)+' 米',16,h-16);
 }
 function cursor(e){const b=canvas.getBoundingClientRect();return [(e.clientX-b.x)*canvas.width/b.width,(e.clientY-b.y)*canvas.height/b.height];}
 canvas.onpointerdown=e=>{const [x,y]=cursor(e),hit=marks.filter(v=>Math.hypot(v.x-x,v.y-y)<24).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];if(!hit)return;canvas.focus();drag={hit,view:basis,x,y,dx:0,dz:0,bend:get().shot.cameraBend||initialBend(get().shot)};canvas.setPointerCapture(e.pointerId);select(hit);};
 canvas.onpointermove=e=>{if(!drag)return;const [x,y]=cursor(e);drag.dx=(x-drag.x)/drag.view.scale;drag.dz=(y-drag.y)/drag.view.scale;draw();if(drag.hit.kind==='bend')return;g.strokeStyle='#d7e6ff';g.beginPath();g.moveTo(drag.x,drag.y);g.lineTo(x,y);g.stroke();g.beginPath();g.arc(x,y,9,0,Math.PI*2);g.stroke();};
 canvas.onpointercancel=()=>{drag=null;draw();};
 canvas.onpointerup=e=>{if(!drag)return;const [x,y]=cursor(e),{hit,view,x:x0,y:y0}=drag;drag=null;if(Math.hypot(x-x0,y-y0)>2)commit(hit,(x-x0)/view.scale,(y-y0)/view.scale);draw();};
 return draw;
}
