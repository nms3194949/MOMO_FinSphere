/* MOMO Fund 3D — isolated renderer; no financial calculations. */
(function(){
'use strict';
const CDN='https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js';
let library, instance;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function load(){ if(!library) library=import(CDN).catch(e=>{library=null;throw e;}); return library; }
function domain(values,key){
  if(key==='corr') return {lo:-1,hi:1,step:.5};
  const nums=values.filter(Number.isFinite);
  let lo=Math.min(0,...nums),hi=Math.max(0,...nums);
  if(!(hi>lo)){hi=lo+1;}
  const raw=(hi-lo)/5,p=10**Math.floor(Math.log10(raw));
  const step=([1,2,2.5,5,10].find(x=>x*p>=raw)||10)*p;
  return {lo:Math.floor(lo/step)*step,hi:Math.ceil(hi/step)*step,step};
}
function color(T,v,range){
  if(!Number.isFinite(v)) return new T.Color('#9199a5');
  const t=clamp((v-range[0])/(range[1]-range[0]||1),0,1);
  const a=new T.Color('#3d5a80'),b=new T.Color('#9da8b1'),c=new T.Color('#b4562b');
  return t<.5?a.lerp(b,t*2):b.lerp(c,(t-.5)*2);
}
class View {
  constructor(T,el){
    this.T=T;this.el=el;this.scene=new T.Scene();this.scene.background=new T.Color('#fffdf8');
    this.renderer=new T.WebGLRenderer({antialias:true,alpha:false});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
    this.renderer.outputColorSpace=T.SRGBColorSpace;
    this.el.replaceChildren(this.renderer.domElement);
    this.renderer.domElement.style.cssText='display:block;width:100%;height:100%;touch-action:none;cursor:grab';
    this.camera=new T.OrthographicCamera(-7,7,5,-5,.1,100);
    this.az=.78;this.elev=.38;this.zoom=1;
    this.scene.add(new T.HemisphereLight(0xfff9ee,0x61748a,2.1));
    const key=new T.DirectionalLight(0xfff5e5,2.5);key.position.set(-5,9,7);this.scene.add(key);
    const fill=new T.DirectionalLight(0xffffff,.65);fill.position.set(7,3,-5);this.scene.add(fill);
    this.group=new T.Group();this.scene.add(this.group);
    this.ray=new T.Raycaster();this.pointer=new T.Vector2();
    this.labels=document.createElement('div');this.labels.className='f3d-labels';el.append(this.labels);
    this.tip=document.createElement('div');this.tip.className='f3d-tip';this.tip.hidden=true;el.append(this.tip);
    this.sphere=new T.SphereGeometry(1,28,20);this.diamond=new T.OctahedronGeometry(1,0);
    this.material=new T.MeshStandardMaterial({color:0xffffff,roughness:.37,metalness:.04});
    this.gold=new T.MeshStandardMaterial({color:0xc19a45,roughness:.3,metalness:.18});
    this.bind();
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(el);
    this.resize();
  }
  resize(){
    const w=this.el.clientWidth,h=this.el.clientHeight;if(!w||!h)return;
    this.w=w;this.h=h;this.renderer.setSize(w,h,false);
    const half=Math.max(5.6,6.1/(w/h));this.camera.left=-half*w/h;this.camera.right=half*w/h;
    this.camera.top=half;this.camera.bottom=-half;
    this.updateCamera();if(this.config)this.build();
  }
  updateCamera(){
    const r=19;this.camera.position.set(r*Math.cos(this.elev)*Math.sin(this.az),r*Math.sin(this.elev),r*Math.cos(this.elev)*Math.cos(this.az));
    this.camera.zoom=this.zoom;this.camera.lookAt(0,-.15,0);this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld();
  }
  reset(){this.az=.78;this.elev=.38;this.zoom=1;this.updateCamera();this.draw();}
  set(config){this.config=config;this.tip.hidden=true;this.build();}
  clear(){
    this.group.traverse(o=>{if(o.geometry&&o.geometry!==this.sphere&&o.geometry!==this.diamond)o.geometry.dispose();if(o.material&&o.material!==this.material&&o.material!==this.gold)o.material.dispose();if(o.isInstancedMesh)o.dispose();});
    this.group.clear();this.labels.replaceChildren();this.labelItems=[];this.meshes=[];this.entries=[];this.guide=null;this.ring=null;this.hover=null;
  }
  line(points,hex,opacity=1){
    const T=this.T,g=new T.BufferGeometry().setFromPoints(points.map(p=>new T.Vector3(...p)));
    const m=new T.LineBasicMaterial({color:hex,transparent:opacity<1,opacity});
    const line=new T.LineSegments(g,m);this.group.add(line);return line;
  }
  label(txt,p,kind){
    const node=document.createElement('span');node.className='f3d-label '+kind;node.textContent=txt;this.labels.append(node);
    this.labelItems.push({node,p:new this.T.Vector3(...p),kind});
  }
  build(){
    if(!this.w||!this.h||!this.config)return;
    this.clear();const T=this.T,c=this.config,L=3.65,H=2.55;
    const ds=c.keys.map((k,i)=>domain(c.all.map(o=>c.value(o,k)),k));
    const norm=(v,i)=>clamp((v-ds[i].lo)/(ds[i].hi-ds[i].lo),0,1);
    const pos=o=>new T.Vector3(-L+2*L*norm(c.value(o,c.keys[0]),0),-H+2*H*norm(c.value(o,c.keys[2]),2),L-2*L*norm(c.value(o,c.keys[1]),1));
    const grid=[],axes=[];
    for(let i=0;i<3;i++){
      const d=ds[i];
      for(let v=d.lo,j=0;v<=d.hi+d.step/100&&j<30;v+=d.step,j++){
        const t=norm(v,i),x=-L+2*L*t,z=L-2*L*t,y=-H+2*H*t;
        const txt=c.keys[i]==='corr'?Number(v.toFixed(2)).toString():Number(v.toFixed(2)).toString();
        if(i===0){grid.push([x,-H,-L],[x,-H,L],[x,-H,-L],[x,H,-L]);this.label(txt,[x,-H,L],'tick tick-x');}
        if(i===1){grid.push([-L,-H,z],[L,-H,z],[-L,-H,z],[-L,H,z]);this.label(txt,[L,-H,z],'tick tick-z');}
        if(i===2){grid.push([-L,y,-L],[-L,y,L],[-L,y,-L],[L,y,-L]);this.label(txt,[-L,y,L],'tick tick-y');}
      }
    }
    this.line(grid,0xd9d0bf,.8);
    axes.push([-L,-H,L],[L,-H,L],[L,-H,L],[L,-H,-L],[-L,-H,L],[-L,H,L],[-L,-H,-L],[-L,H,-L],[-L,H,-L],[L,H,-L],[-L,H,-L],[-L,H,L]);
    this.line(axes,0x8d96a1,.9);
    this.label(c.titles[0],[0,-H,L],'axis axis-x');this.label(c.titles[1],[L,-H,0],'axis axis-z');this.label(c.titles[2],[-L,H,L],'axis axis-y');
    // Zero references on the appropriate planes; no invented target bounds.
    if(ds[1].lo<0&&ds[1].hi>0){const z=L-2*L*norm(0,1);this.line([[-L,-H,z],[L,-H,z],[-L,-H,z],[-L,H,z]],0xa88a3d,.8);}
    const valid=c.points.filter(o=>c.keys.every(k=>Number.isFinite(c.value(o,k))));
    const funds=valid.filter(o=>!o.isPf),pfs=valid.filter(o=>o.isPf);
    const diameterToRadius=px=>px*(this.camera.top-this.camera.bottom)/this.h/2;
    const temp=new T.Object3D();
    if(funds.length){
      const mesh=new T.InstancedMesh(this.sphere,this.material,funds.length);
      funds.forEach((o,i)=>{
        const p=pos(o),r=diameterToRadius(c.size(o));temp.position.copy(p);temp.scale.setScalar(r);temp.rotation.set(0,0,0);temp.updateMatrix();mesh.setMatrixAt(i,temp.matrix);
        mesh.setColorAt(i,color(T,o[c.colorKey],c.range));this.entries.push({o,p,r,mesh,index:i});
      });
      mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();this.group.add(mesh);this.meshes.push(mesh);mesh.userData.items=funds;
    }
    pfs.forEach(o=>{
      const p=pos(o),r=diameterToRadius(Math.max(17,c.size(o)));
      const mesh=new T.Mesh(this.diamond,this.gold);mesh.position.copy(p);mesh.scale.setScalar(r*1.2);mesh.rotation.y=.4;this.group.add(mesh);this.meshes.push(mesh);mesh.userData.item=o;
      this.entries.push({o,p,r,mesh});this.label(o.short,[p.x,p.y+r,p.z],'portfolio');
    });
    this.entries.filter(e=>!e.o.isPf&&c.highlight.includes(e.o.name)).forEach(e=>this.label(e.o.short,[e.p.x,e.p.y+e.r,e.p.z],'highlight'));
    if(this.selected)this.select(this.selected,false);
    this.draw();
  }
  select(name,notify=true){
    this.selected=name;
    if(this.guide){this.group.remove(this.guide);this.guide.geometry.dispose();this.guide.material.dispose();this.guide=null;}
    if(this.ring){this.group.remove(this.ring);this.ring.geometry.dispose();this.ring.material.dispose();this.ring=null;}
    const e=this.entries.find(x=>x.o.name===name);if(!e){this.draw();return;}
    const p=e.p,L=3.65,H=2.55;
    this.guide=this.line([[p.x,p.y,p.z],[p.x,-H,p.z],[p.x,p.y,p.z],[-L,p.y,p.z],[p.x,p.y,p.z],[p.x,p.y,-L]],0xa88a3d,.9);
    const T=this.T;
    this.ring=new T.Mesh(new T.RingGeometry(e.r*1.28,e.r*1.43,40),new T.MeshBasicMaterial({color:0xa88a3d,side:T.DoubleSide,transparent:true,opacity:.95,depthTest:false}));
    this.ring.position.copy(p);this.ring.renderOrder=5;this.group.add(this.ring);
    if(notify)this.config.onSelect(e.o.name);this.draw();
  }
  draw(){
    if(!this.w||!this.h)return;
    if(this.ring)this.ring.quaternion.copy(this.camera.quaternion);
    this.renderer.render(this.scene,this.camera);
    const placed=[];
    for(const item of this.labelItems||[]){
      const q=item.p.clone().project(this.camera),x=(q.x+1)*this.w/2,y=(1-q.y)*this.h/2;
      let dx=0,dy=0;const k=item.kind;
      if(k==='tick tick-x'){dy=12;}if(k==='tick tick-z'){dy=12;dx=5;}if(k==='tick tick-y'){dx=-16;}
      if(k==='axis axis-x'){dy=34;}if(k==='axis axis-z'){dy=36;dx=8;}if(k==='axis axis-y'){dy=-22;}
      if(k==='portfolio'||k==='highlight'){
        dy=-15;const width=item.node.offsetWidth||80;
        const cx=clamp(x,width/2+3,this.w-width/2-3);dx=cx-x;
        for(let tries=0;tries<6&&placed.some(b=>Math.abs(b.y-(y+dy))<23&&Math.abs(b.x-cx)<(b.w+width)/2+4);tries++)dy-=24;
        placed.push({x:cx,y:y+dy,w:width});
      }
      item.node.style.left=(x+dx)+'px';item.node.style.top=(y+dy)+'px';
      item.node.style.visibility=q.z<-1||q.z>1?'hidden':'visible';
    }
  }
  pick(e){
    const r=this.renderer.domElement.getBoundingClientRect();this.pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);
    this.ray.setFromCamera(this.pointer,this.camera);
    const hit=this.ray.intersectObjects(this.meshes,false)[0];
    return hit?(hit.object.userData.item||hit.object.userData.items[hit.instanceId]):null;
  }
  bind(){
    const canvas=this.renderer.domElement;let drag=null;
    canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};canvas.setPointerCapture(e.pointerId);this.tip.hidden=true;canvas.style.cursor='grabbing';});
    canvas.addEventListener('pointermove',e=>{
      if(drag&&drag.id===e.pointerId){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>2)drag.moved=true;
        this.az-=dx*.009;this.elev=clamp(this.elev+dy*.007,.08,1.35);drag.x=e.clientX;drag.y=e.clientY;this.updateCamera();this.draw();return;}
      if(!this.config)return;const o=this.pick(e);canvas.style.cursor=o?'pointer':'grab';this.tip.hidden=!o;
      if(o){this.tip.textContent=this.config.describe(o);const r=this.el.getBoundingClientRect();this.tip.style.left=clamp(e.clientX-r.left+12,4,Math.max(4,this.w-220))+'px';this.tip.style.top=clamp(e.clientY-r.top+12,4,Math.max(4,this.h-115))+'px';}
    });
    canvas.addEventListener('pointerup',e=>{if(!drag||drag.id!==e.pointerId)return;const moved=drag.moved;drag=null;canvas.style.cursor='grab';if(!moved&&this.config){const o=this.pick(e);if(o)this.select(o.name);}});
    canvas.addEventListener('pointercancel',()=>{drag=null;canvas.style.cursor='grab';});canvas.addEventListener('pointerleave',()=>{this.tip.hidden=true;});
    canvas.addEventListener('wheel',e=>{e.preventDefault();this.zoom=clamp(this.zoom*Math.exp(-e.deltaY*.001),.65,2.5);this.updateCamera();this.draw();},{passive:false});
  }
}
window.MOMO_F3D_RENDER={
  async render(el,config,isCurrent){
    const T=await load();if(!isCurrent())return;
    if(!instance)instance=new View(T,el);
    instance.set(config);instance.resize();
  },
  reset(){if(instance)instance.reset();},
  select(name){if(instance)instance.select(name,false);}
};
})();
