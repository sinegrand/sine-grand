// Sine Grand, the picture of the microphones: the open grand lit and shadowed for real (WebGL 2), and a pair of microphones that can be taken from the strings out in front of the lid.
// draw() needs a 2D canvas, the size, and far: 0 close to 1 far | turn, tilt: where the eye stands, radians | look: which piano | rest: the microphones cannot be moved | held: somebody has hold of them.
// It answers {at, path, more}: where the microphones are, the way they can take, and whether calling it again with the same words makes the picture finer (24 times, then it rests).
// Without a real graphics card it falls back to a plain drawing. No picture files, nothing is loaded. Drawn by GPT-6.3 Astra to our description. tools/build.py takes the indents out.
const Mics = (() => {
  "use strict";
  const {sin, cos, PI, sqrt, min, max, abs, hypot} = Math;
  const add = (a,b) => [a[0]+b[0],a[1]+b[1],a[2]+b[2]],
    sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]],
    mul = (a,k) => [a[0]*k,a[1]*k,a[2]*k],
    dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
    cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
    unit = a => mul(a,1/(hypot(...a)||1)),
    mix = (a,b,k) => add(a,mul(sub(b,a),k)),
    X=[1,0,0], Y=[0,1,0], Z=[0,0,1], O=[0,0,0],
    up=(p,z)=>[p[0],p[1],z], lift=(p,z)=>[p[0],p[1],p[2]+z],
    angle=.731, C=cos(angle), S=sin(angle), hinge=.086,
    lid=([x,y,z])=>[x*C-z*S,y,hinge+x*S+z*C],
    legs=[[.123,.185,0],[1.437,.185,0],[.46,2.43,0]],
    feet=[[.305,.076,0],[-.218,.226,0],[-.087,-.302,0]];
  const piano=[[1.56,.32,0],[1.56,.626,0]];
  function curve(a,b,c,n) {
    const p=piano[piano.length-1];
    for(let i=1;i<=n;i++){
      const t=i/n,s=1-t;
      piano.push([0,1,2].map(j=>s*s*s*p[j]+3*s*s*t*a[j]+3*s*t*t*b[j]+t*t*t*c[j]));
    }
  }
  curve([1.56,1.085,0],[1.082,1.199,0],[1.082,1.855,0],36);
  curve([1.082,2.381,0],[.994,2.74,0],[.488,2.74,0],30);
  curve([.183,2.74,0],[0,2.607,0],[0,2.30,0],24);
  piano.push([0,.32,0]);
  function inset(path,w) {
    return path.map((p,i)=>{
      let u=unit(sub(path[i+1]||p,path[i-1]||p));
      return add(p,mul([-u[1],u[0],0],w));
    });
  }
  const outline=inset(piano,-.014).map(p=>[p[0],max(.414,p[1]),0]);
  const top=outline.map(p=>lid(up(p,.035)));
  const prop=[[1.468,.745,.053],lid([1.45,.862,0])];
  function mic(t,close=false) {
    // Rise away from the dampers before travelling across the rim.
    const u=min(1,t/.485),travel=t*(.194+.806*u*u*(3-2*u));
    if(close)return [.78+1.33*travel,.981+.06*travel-.42*travel*travel+.098*sin(PI*t)**2,.229+.239*t+.275*sin(PI*t)*(.34+.66*min(1,t/.415))];
    return [.78+1.58*travel,.945+.075*travel+.055*sin(PI*t)**2,.223+.704*t+.144*sin(PI*t)];
  }
  function pair(t,close) {
    const p=mic(t,close), a=.32+.46*t, bar=[sin(a),cos(a),0];
    return [-1,1].map(s=>{
      const k=s*(.088+.409*t)-.181+.3*t, v=1.058-.29*t;
      const d=[-cos(k)*cos(v),sin(k)*cos(v),-sin(v)];
      return [add(p,mul(bar,.098*s)),d];
    });
  }
  // A fixed dolly and asymmetric crop. Include the full sweep, not just today's rig.
  function camera(W,H,turn,tilt,close) {
    if(close)tilt*=.91;
    const r=[cos(turn),sin(turn),0], v=[r[1]*cos(tilt),-r[0]*cos(tilt),sin(tilt)],
      u=cross(v,r), target=[1,1.16,.015], dist=close?6.7:7.8, eye=add(target,mul(v,dist)),
      stand=[2.292,1.166+max(0,turn-.75)*1.63,0];
    function project(p) {
      let d=sub(p,target), f=dist/(dist-dot(d,v));
      return [dot(r,d)*f,-dot(u,d)*f];
    }
    let l=99,b=-99,h=99,k=-99;
    function bound(p,pad=0) {
      const [x,y]=project(p);
      l=min(l,x-pad);k=max(k,x+pad);h=min(h,y-pad);b=max(b,y+pad);
    }
    if(!close){
    for(let i=0;i<piano.length;i+=2) {
      bound(top[i],.014);bound(up(piano[i],.08));bound(up(piano[i],-.28));
    }
    for(let x of [0,1.56]) {
      bound([x,-.017,-.261]);bound([x,-.017,-.036]);
      bound(lid([x,.425,.066]));
    }
    for(let p of legs)bound(up(p,-.98),.042);
    for(let p of feet)bound(up(add(stand,p),-.98),.014);
    for(let i=0;i<=4;i++){
      let t=i/4,pivot=up(stand,.615+.248*t);
      bound(add(pivot,mul(unit(sub(pivot,lift(mic(t),.124-.058*t))),.118)),.035);
    }
    }
    for(let i=0;i<=16;i++)for(let [p,d] of pair(i/16,close)){
      bound(add(p,mul(d,.158)),.035);bound(add(p,mul(d,-.158)),.035);
    }
    let scale=min(.925*W/(k-l),.91*H/(b-h));
    let x0=W*.5-(l+k)*scale*.5,y0=H*.494-(h+b)*scale*.5;
    if(close){
      scale=min(W/1.55,H/1.22,.91*W/(k-l),.8*H/(b-h));
      const [cx,cy]=project([.984,1.03,.15]);
      x0=min(.956*W-k*scale,max(.044*W-l*scale,.5*W-cx*scale));
      y0=min(.915*H-b*scale,max(.071*H-h*scale,.48*H-cy*scale));
    }
    function xy(p){let [x,y]=project(p);return [x0+x*scale,y0+y*scale]}
    const row=(a,m)=>[...mul(a,m),-dot(target,a)*m];
    const lidY=close?Math.max(...outline.map(p=>xy(lid(p))[1]))+scale*.05:H;
    return {xy,eye,stand,scale,close,lidFraction:min(1,max(0,lidY/H)),right:r,up:u,view:v,dist, r:row(r,2*scale/W),u:row(u,2*scale/H),
      v:[...mul(v,-1/dist),dot(eye,v)/dist], bias:[2*x0/W-1,1-2*y0/H]};
  }

  // Interleaved triangle stream. The last three channels carry the string axis.
  const BLACK=0, METAL=1, BRASS=2, IVORY=3, EBONY=4, WOOD=5, FELT=6, DARK=7,
    SILVER=8, LID=9, BASS=10, WIRE=11, FLOOR=12, MIC=13, GRILL=14, ROSE=15, EDGE=16, TUBE=17, DAMPER=18;
  let buf, count, transform;
  function begin(size=300000) {buf=new Float32Array(size); count=0;transform=null}
  function vert(p,n,m,a=1,s=0,t=0){
    if(count+10>buf.length){const f=new Float32Array(buf.length*2);f.set(buf);buf=f}
    if(transform){
      p=lid(p);
      n=[n[0]*C-n[2]*S,n[1],n[0]*S+n[2]*C];
    }
    buf[count++]=p[0];buf[count++]=p[1];buf[count++]=p[2];
    buf[count++]=n[0];buf[count++]=n[1];buf[count++]=n[2];
    buf[count++]=m;buf[count++]=a;buf[count++]=s;buf[count++]=t;
  }
  function quad(a,b,c,d,m,n,light=1,nb=n,nc=nb,nd=n) {
    if(!n)n=nb=nc=nd=unit(cross(sub(b,a),sub(d,a)));
    vert(a,n,m,light);vert(b,nb,m,light);vert(c,nc,m,light);
    vert(c,nc,m,light);vert(d,nd,m,light);vert(a,n,m,light);
  }
  // Closed planar polygon, including the concave treble waist.
  function face(path,z,m,n=Z,a=1) {
    let pts=path.map(p=>up(p,z));
    function side(p,q,r){return (q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])}
    for(let i=0,miss=0;pts.length>=3 && miss<pts.length;){
      let j=pts.length; i%=j;
      const x=pts[(i+j-1)%j],y=pts[i],w=pts[(i+1)%j];
      if(side(x,y,w)<1e-10||pts.some(p=>p!==x&&p!==y&&p!==w&&side(x,y,p)>=0&&side(y,w,p)>=0&&side(w,x,p)>=0)){
        miss++;i++;continue;
      }
      vert(x,n,m,a);vert(y,n,m,a);vert(w,n,m,a);
      pts.splice(i,1);miss=0;
    }
  }
  function sweep(path,profile,m,light=1) {
    const normals=path.map((p,i)=>{
      const d=sub(path[i+1]||p,path[i-1]||p);
      return unit([d[1],-d[0],0]);
    });
    const point=(i,[w,z])=>lift(add(path[i],mul(normals[i],-w)),z);
    for(let j=1;j<profile.length;j++){
      let a=profile[j-1],b=profile[j], dz=b[1]-a[1], dw=b[0]-a[0];
      const normal=i=>unit(lift(mul(normals[i],dz),dw));
      const joint=(k,i)=>{
        if(k===0||k===profile.length-1||abs(dz)>.12)return normal(i);
        const r=profile[k-1],s=profile[k],t=profile[k+1];
        const dir=(e,f)=>unit(lift(mul(normals[i],f[1]-e[1]),f[0]-e[0]));
        const a=dir(r,s),b=dir(s,t);
        return dot(a,b)>.19?unit(add(a,b)):normal(i);
      };
      let p=point(0,a),q=point(0,b);
      for(let i=1;i<path.length;i++){
        const e=point(i,a),f=point(i,b);
        quad(p,e,f,q,b[2]??m,joint(j-1,i-1),b[3]??light,joint(j-1,i),joint(j,i),joint(j,i-1));
        p=e;q=f;
      }
    }
  }
  function box(x,y,z,w,d,h,m,a=1,bevel=0) {
    const e=min(.004,bevel), p=[[x,y,z],[x+w,y,z],[x+w,y+d,z],[x,y+d,z]];
    const q=p.map(([s,t])=>[s+(s===x?e:-e),t+(t===y?e:-e),z+h]);
    quad(...q,m,Z,a);
    quad(...p,m,[0,0,-1],a*.65);
    for(let i=0;i<4;i++){
      const j=(i+1)%4,r=lift(p[i],h-e),s=lift(p[j],h-e);
      quad(p[i],p[j],s,r,m,null,a);
      if(e){
        const side=unit(cross(sub(s,r),Z));
        quad(r,s,q[j],q[i],m===BLACK||m===EBONY?EDGE:m,side,a,side,Z,Z);
      }
    }
  }
  // Turned parts share rings. Each profile entry is [distance, radius, material].
  function lathe(p,d,profile,m,N=12,a=1) {
    const b=unit(cross(abs(d[2])>.9?Y:Z,d)), c=cross(d,b);
    let r=[],last;
    for(let i=0;i<N;i++)r.push(add(mul(b,cos(i*2*PI/N)),mul(c,sin(i*2*PI/N))));
    for(let j=0;j<profile.length;j++){
      let [h,w,mat=m,k=a]=profile[j],mid=add(p,mul(d,h)), ring=r.map(u=>add(mid,mul(u,w)));
      if(j){
        let dh=h-profile[j-1][0],dr=profile[j-1][1]-w;
        let norm=dh===0 ? r.map(()=>mul(d,Math.sign(dr))) :
          dr===0 ? r : r.map(u=>unit(add(mul(u,dh),mul(d,dr))));
        for(let i=0;i<N;i++){
          let l=(i+1)%N;
          quad(last[i],last[l],ring[l],ring[i],mat,norm[i],k,norm[l],norm[l],norm[i]);
        }
      }
      last=ring;
    }
  }
  function rod(p,q,w,m,N=10,a=1,cap=false){
    let d=sub(q,p),l=hypot(...d);
    if(l>.0001)lathe(p,mul(d,1/l),cap?[[0,0],[0,w],[l,w],[l,0]]:[[0,w],[l,w]],m,N,a);
  }
  function rail(p,q,w,h,m,bevel=.004,a=1) {
    bevel=min(.004,bevel);
    let d=unit(sub(q,p)), n=unit(cross(d,Z));
    let u=mul(n,w/2), v=mul(n,w/2-bevel);
    for(let s of [-1,1]){
      let t=mul(u,s),b=add(p,t),c=add(q,t),e=lift(c,h-bevel),f=lift(b,h-bevel);
      quad(b,c,e,f,m,mul(n,s),a*.88);
      quad(f,e,lift(add(q,mul(v,s)),h),lift(add(p,mul(v,s)),h),m,mul(n,s),a,mul(n,s),Z,Z);
    }
    quad(lift(add(p,v),h),lift(add(q,v),h),lift(sub(q,v),h),lift(sub(p,v),h),m,Z,a);
    for(let end of [p,q]){
      quad(add(end,u),sub(end,u),lift(sub(end,v),h),lift(add(end,v),h),m,mul(d,end===q?1:-1),a*.86);
    }
  }

  function keyboard(){
    box(.007,-.023,-.273,1.546,.477,.066,BLACK,1,.008);
    box(.022,-.014,-.215,1.516,.334,.065,DARK);
    box(.051,-.019,-.223,1.458,.022,.018,BLACK,1,.003);
    for(let x of [0,1.494]) {
      box(x,-.022,-.257,.066,.376,.216,BLACK,1,.007);
  
      for(let i=0;i<24;i++){
        let a=i*PI/48,b=(i+1)*PI/48;
        const point=(x,t)=>[x,.206+.129*sin(t),-.046+.124*(1-cos(t))];
    
        quad(point(x,a),point(x+.066,a),point(x+.066,b),point(x,b),BLACK,unit([0,-sin(a),cos(a)]));
        for(let s of [x,x+.066]){
          let p=point(s,a),q=point(s,b);
          quad(p,q,[s,.347,q[2]],[s,.347,p[2]],BLACK,[s===x?-1:1,0,0]);
        }
      }
      box(x,.335,-.239,.066,.089,.319,BLACK,1,.004);
    }
    const dx=1.42/52;
    for(let i=0;i<52;i++){
      const x=.07+i*dx,j=(i+5)%7;
      box(x,-.01,-.154,dx-.00125,.223,.042,IVORY,1,.0015);
      if(i<51 && j!==2 && j!==6){
        const s=x+dx-.008+[-.002,.002,0,-.0024,0,.0024,0][j];
        box(s,.081,-.112,.016,.131,.028,EBONY,1,.0024);
      }
    }
    box(.064,.207,-.114,1.432,.008,.028,EBONY);
    box(.064,.205,-.089,1.432,.01,.008,FELT,.66);
    box(.058,.215,-.157,1.444,.096,.162,BLACK,1,.007);
    rod([.07,.215,-.069],[1.49,.215,-.069],.0024,BRASS);
    box(.049,.307,-.173,1.462,.044,.242,BLACK,1,.004);
    box(.036,.348,.003,1.488,.025,.072,BLACK,1,.005);
  }
  function undercarriage(){
    for(const p of legs){
      let [x,y]=p;
      box(x-.082,y-.084,-.356,.164,.168,.095,BLACK,1,.009);
      const rect=(z,w)=>[[-1,-1],[1,-1],[1,1],[-1,1]].flatMap(([a,b])=>
        [[x+w*a*(a===b?1:.86),y+w*b*(a===b?.86:1),z],[x+w*a*(a===b?.86:1),y+w*b*(a===b?1:.86),z]]);
      let hi=rect(-.34,.062),lo=rect(-.87,.033);
      for(let i=0;i<8;i++){
        const j=(i+1)%8;
        quad(lo[i],lo[j],hi[j],hi[i],BLACK);
      }
      lathe(up(p,-.924),Z,[[0,.014],[.018,.014],[.018,.039],[.023,.044],[.06,.044],[.064,.039],[.064,0]],BRASS,16);
      let axle=lift(p,-.945);
      for(let s of [-1,1]){
        const a=add(axle,mul(X,s*.021));
        lathe(a,mul(X,s),[[-.012,.03],[-.009,.035],[.008,.035],[.012,.031],[.012,.019],[.014,.015,DARK],[.014,0]],BRASS,16);
      }
      box(x-.009,y-.012,-.952,.018,.03,.046,BRASS);
    }
    for(let x of [.699,.861]){
      box(x-.019,.31,-.84,.038,.049,.55,BLACK,1,.004);
      rod([x,.354,-.787],[x,.827,-.26],.009,EDGE);
      rod([x,.313,-.78],[x,.313,-.326],.004,BRASS);
    }
    box(.65,.284,-.343,.26,.112,.083,BLACK,1,.008);
    box(.65,.259,-.859,.26,.12,.078,BLACK,1,.01);
    // A slim shank flows into a broad, flattened brass toe.
    for(let x of [.715,.78,.845]){
      rod([x,.29,-.821],[x,.315,-.333],.005,BRASS);
      let last;
      for(const [y,w,h] of [[.28,.012,.006],[.211,.013,.008],[.171,.022,.009],
        [.134,.026,.009],[.104,.025,.009],[.089,.021,.008],[.082,.013,.006],[.08,0,0]]){
        const z=-.836+.084*(y-.28);
        const ring=Array.from({length:16},(_,i)=>{
          const a=i*PI/8,c=cos(a),s=sin(a);
          return [[x+w*c,y,z+h*s],unit([.38*c,-.084*s,s])];
        });
        if(last)for(let i=0;i<16;i++){
          const j=(i+1)%16,[a,b,c,d]=[last[i],last[j],ring[j],ring[i]];
          quad(a[0],b[0],c[0],d[0],BRASS,a[1],.99,b[1],c[1],d[1]);
        }
        last=ring;
      }
    }
  }
  function interior(){
    sweep(piano,[[.061,-.072],[.064,.024],[.073,.034],[.124,.034],[.135,.025],[.135,-.074]],METAL);
    sweep(piano,[[.091,.034],[.094,.038],[.098,.038],[.101,.034]],METAL);
    box(.061,.357,-.071,1.438,.163,.106,METAL,.95,.012);
    box(.082,.49,.034,1.389,.022,.009,METAL,.86);
    const wires=[];
    // Two dark inlays at the perimeter separate the casting from the polished rim.
    sweep(piano,[[.054,-.067],[.054,.026],[.062,.028]],ROSE,.53);
    sweep(piano,[[.116,.034],[.117,.036],[.12,.036],[.121,.034]],BRASS,.69);
    for(let m of [WIRE,BASS]){
      let bass=m===BASS,prev,prevBridge;
      const N=bass?24:64;
      for(let i=0;i<N;i++){
        let u=i/(N-1), x=bass?.124+.388*u:.196+1.22*u+.022*sin(PI*u),
          end=bass?.459+.392*u:.213+1.207*u+.035*sin(PI*2*u),
          y=bass?2.492-.608*u*u:2.442-1.666*Math.pow(u,1.19),
          z=bass?.032:.003, p=[x,.505,z],q=[end,y,z];
        if(!bass){
          if(end>.92)q[1]=min(y,1.655-(end-.92)*1.85);
          q[0]+=.079*(q[1]-.505)*(1-.54*u);
          if(q[0]>.92)q[1]=min(q[1],1.655-(q[0]-.92)*1.85);
        }
        const bridge=mix(p,q,.90);
        if(prev){
          rail(lift(prev,-.059),lift(q,-.059),.076,.049,METAL,.006,.84);
          rail(lift(prev,-.01),lift(q,-.01),.036,.006,METAL,.002);
          rail(lift(prevBridge,-.07),lift(bridge,-.07),.044,.065,ROSE,.004);
        }
        prev=q;prevBridge=bridge;
        // Ten single, fourteen bichord and sixty-four trichord courses.
        const strings=bass?(i<10?1:2):3;
        for(let j=0;j<strings;j++){
          const dx=(j-(strings-1)*.5)*(bass?.007:.00525);
          const radius=bass?.00149-.00064*u:.000517;
          wires.push([add(p,[dx,0,0]),add(q,[dx,0,0]),radius,m]);
        }
        rod(lift(q,-.012),lift(q,.009),.0046,BRASS,6,.86,true);
        let px=.117+(bass?i:i+24)*1.327/87;
        for(let j=0;j<(bass?(i<10?1:2):3);j++){
          const pt=[px+j*.0046,.466-.026*j,.035];
          lathe(pt,Z,[[0,.0046],[.014,.0046],[.016,.0039],[.016,0]],SILVER,6);
        }
      }
    }
    // Raised ribs have broad shoulders near the cross member and a burnished crest.
    const ribs=[[[.115,.519],[.159,2.502]],[[.427,.519],[.26,2.558]],[[.86,.519],[.983,1.775]],[[1.181,.519],[1.235,1.13]],[[1.434,.519],[1.438,.761]]];
    for(let [a,b] of ribs){
      let p=[...a,.036],q=[...b,.036];
      rail(p,q,.047,.034,METAL,.009);
      rail(lift(mix(p,q,.90),-.01),lift(q,-.014),.059,.05,METAL,.011,.88);
      rail(lift(p,.033),lift(q,.033),.014,.005,METAL,.002,1.12);
      rail(lift(p,-.037),lift(mix(p,q,.084),-.003),.067,.044,METAL,.004);
      for(let t of [.094,.925]){
        const point=lift(mix(p,q,t),.038);
        lathe(point,Z,[[0,.011],[.003,.012],[.005,.009],[.005,.007],[.008,.006,BRASS],[.008,0,BRASS]],METAL,12);
      }
    }
    for(let x of [.135,.494,.86,1.18,1.423]){
      lathe([x,.536,.067],Z,[[0,.012],[.005,.011],[.009,.008],[.009,0]],BRASS,10,.86);
    }
    rail([.093,.534,.023],[1.458,.534,.023],.047,.044,METAL,.009);
    box(.098,.547,.056,1.064,.064,.012,FELT,1.02);
    for(let i=0;i<67;i++){
      const x=.1+i*.01582;
      box(x,.556,.068,.0114,.049,.026,DAMPER,1,.002);
    }
    return wires;
  }
  function casework(){
    face(piano,-.282,BLACK,[0,0,-1]);
    sweep(piano,[[.051,-.282],[.009,-.282],[0,-.271],[0,.073],[.001,.077,EDGE],[.005,.081,EDGE],
      [.048,.081],[.053,.076],[.054,.065],[.054,-.276,BLACK,.67]],BLACK);
    sweep(piano,[[.001,-.263],[-.002,-.26],[-.002,-.253],[.0005,-.25,EDGE]],BLACK);
    box(.047,.25,-.284,1.465,.131,.127,BLACK,1,.008);
    keyboard();
    undercarriage();
    for(let y of [.558,1.28,2.05]){
      rod([0,y,.092],[0,y+.114,.092],.009,BRASS,10,1,true);
    }
    rod(...prop,.0075,19,24,.88);
    for(let t of [0,.965])rod(mix(...prop,t),mix(...prop,t+.036),.0155,BRASS);
    const lidStart=count/10;
    transform=lid;
    face(inset(outline,.005),0,LID,[0,0,-1]);
    face(inset(outline,.005),.035,BLACK);
    sweep(outline,[[.006,0],[.001,.003],[0,.008],[0,.028],[.002,.033,EDGE],[.006,.035,EDGE]],BLACK);
    box(-.011,.412,0,1.582,.012,.035,BLACK,1,.003);
    box(-.009,.412,.037,1.576,.306,.026,BLACK,1,.004);
    for(let x of [.075,.756,1.361])
      rod([x,.412,.036],[x+.097,.412,.036],.006,BRASS);
    transform=null;
    return lidStart;
  }

  // Static prototypes for the moving parts.
  // A short list of rigid transforms articulates its joints at draw time.
  function buildRig(){
    const parts={};
    function part(name,build){
      const first=count/10;build();parts[name]=[first,count/10-first];
    }
    part("base",()=>{
      lathe([0,0,-.975],Z,[[.098,0],[.098,.023],[.107,.031],[.154,.031],[.161,.016],
        [.91,.016],[.91,.023],[.966,.023],[.97,.012,SILVER]],TUBE,20,1.08);
      for(let f of feet){
        rod([0,0,-.846],up(f,-.967),.014,TUBE,16,1.03);
        rod(up(f,-.98),up(f,-.952),.019,DARK,12,1,true);
      }
      rod([0,0,-.063],[0,0,-.052],.022,SILVER);
    });
    part("pole",()=>rod(O,Z,.012,TUBE,20,1.15));
    part("boom",()=>lathe(O,Z,[[0,.009],[.56,.009],[.56,.012],[1,.012]],TUBE,20,1.03));
    part("weight",()=>{
      rod(O,[0,0,.118],.012,DARK);
      rod([0,0,.055],[0,0,.118],.026,DARK,12,1,true);
    });
    part("pivot",()=>{
      rod([0,0,-.021],[0,0,.024],.035,DARK,12,1,true);
      rod(O,[.044,0,0],.016,SILVER,10,.64,true);
    });
    part("bar",()=>rod(O,Z,.011,TUBE,16,.89,true));
    part("clip",()=>rod(O,Z,.011,TUBE,12,1.12,true));
    part("wire",()=>rod(O,Z,.004,TUBE,8,.62));
    part("collar",()=>lathe(O,Z,[[-.063,.024],[-.063,.027],[-.06,.029],[-.04,.029],[-.037,.027],[-.037,.024]],TUBE,20));
    part("joint",()=>lathe(O,Z,[[-.018,.014],[-.015,.022],[.014,.022],[.018,.016],[.018,0]],DARK));
    part("mic",()=>lathe(O,Z,[
      [-.169,0],[-.169,.008],[-.155,.009],[-.155,.021,MIC],[-.152,.024,MIC],
      [.102,.024,MIC],[.104,.0235,SILVER],[.106,.024,MIC],
      [.109,.024,MIC],[.149,.024,GRILL],[.154,.024,MIC],
      [.157,.021,MIC],[.157,.019,MIC],[.157,0,GRILL]],DARK,28));
    return parts;
  }
  function pose(parts,cam,t) {
    const list=[];
    function place(name,p,d=Z){
      const u=unit(cross(abs(d[2])>.9*hypot(...d)?Y:Z,d)),v=unit(cross(d,u));
      list.push([new Float32Array([...u,0,...v,0,...d,0,...p,1].map(stable)),...parts[name]]);
    }
    const base=cam.stand,hub=lift(mic(t,cam.close),.124-.058*t), pivot=up(base,.615+.248*t),boom=sub(pivot,hub);
    place("base",base);
    place("pole",lift(base,-.011),[0,0,pivot[2]+.011]);
    place("pivot",pivot);place("boom",hub,boom);place("weight",pivot,unit(boom));
    const mics=pair(t,cam.close),[a,b]=mics.map(([p,d])=>lift(add(p,mul(d,-.050)),.034));
    place("bar",a,sub(b,a)); place("joint",hub);
    place("clip",hub,sub(mix(a,b,.5),hub));
    for(const [p,d] of mics){
      place("mic",p,d);place("collar",p,d);
      place("clip",lift(add(p,mul(d,-.050)),.008),[0,0,.036]);
      const start=add(p,mul(d,-.168));
      const control=add(start,mul(d,-.092)),loop=add(lift(hub,.141),mul(unit(boom),.059));
      let last=start;
      for(let i=1;i<=10;i++){
        const u=i/10,mid=mix(control,loop,u);
        let e=mix(mix(mix(start,control,u),mid,u),mix(mid,mix(loop,hub,u),u),u);
        place("wire",last,sub(e,last));last=e;
      }
    }
    return list;
  }

  const header=`#version 300 es
  precision highp float;
  precision highp sampler2DShadow;
  precision highp sampler2D;
  `;
  const meshVS=header+`
  layout(location=0) in vec3 P;
  layout(location=1) in vec3 N;
  layout(location=2) in vec4 A;
  uniform mat4 projection;
  uniform float pixelWidth;
  out float coverage;
  centroid out vec3 p;
  centroid out vec3 normal;
  flat out int material;
  flat out vec3 axis;
  void main(){
    vec4 pos=vec4(P,1.);
    gl_Position=projection*pos;
    coverage=1.;
    if((A.x==10.||A.x==11.)&&pixelWidth>0.){
      float diameter=length(A.yzw),footprint=pixelWidth*gl_Position.w;
      coverage=min(1.,diameter/footprint);
      gl_Position+=projection*vec4(.5*max(0.,footprint-diameter)*N,0.);
    }
    p=pos.xyz; normal=N; material=int(A.x);axis=A.yzw;
  }`;
  const depthFS=header+"void main(){}";
  const litFS=header+`
  centroid in vec3 p;
  in float coverage;
  centroid in vec3 normal;
  flat in int material;
  flat in vec3 axis;
  uniform vec3 eye,light,sky;
  uniform mat4 keyVP,skyVP,rimVP;
  uniform highp sampler2DShadow keyDepth,skyDepth,rimDepth;
  uniform sampler2D mirror;
  uniform vec3 keyC,keyX,keyY,rimC,rimX,rimY;
  uniform vec2 texel,mirrorSize;
  uniform bool gold,reverseView,rest,preview,ldr;
  out vec4 frag;
  const float PI=3.14159265;
  float sat(float x){return clamp(x,0.,1.);}
  float hash(vec3 v){
    v=fract(v*vec3(.1031,.103,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
  }
  float shadow(sampler2DShadow tex,mat4 vp,vec3 pos,float bias,float spread){
    vec4 h=vp*vec4(pos,1.);
    vec3 q=.5+.5*h.xyz/h.w;
    if(any(greaterThan(abs(q-.5),vec3(.5))))return 1.;
    q.z-=bias;
    if(!preview||spread>.0018)return texture(tex,q);
    vec2 a=vec2(.83,.35)*spread;
    vec3 d=vec3(a,0.),e=vec3(-a.y,a.x,0.);
    return .25*(texture(tex,q+d)+texture(tex,q-d)+texture(tex,q+e)+texture(tex,q-e));
  }
  vec3 fresnel(vec3 f,float v){
    float x=1.-sat(v),x2=x*x;
    return f+(1.-f)*x2*x2*x;
  }
  // Trowbridge-Reitz distribution and correlated Smith masking.
  vec3 brdf(vec3 N,vec3 V,vec3 L,float a,vec3 f){
    vec3 H=normalize(V+L);
    float nh=sat(dot(N,H)),nl=sat(dot(N,L)),nv=max(.001,dot(N,V));
    float a2=a*a,b=nh*nh*(a2-1.)+1.;
    float D=a2/(PI*b*b);
    float G=.5/max(.0001,nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2));
    return fresnel(f,dot(H,V))*(D*G*nl);
  }
  // Intersect the reflected ray with a finite rectangular emitter. Its angular
  // extent filters the narrow GGX lobe without Monte Carlo fireflies.
  vec3 area(vec3 C,vec3 X,vec3 Y,vec3 L,vec3 N,vec3 V,vec3 base,vec3 f,float rough){
    vec3 delta=C-p, R=reflect(-V,N),F=normalize(cross(X,Y));
    float d2=max(.01,dot(delta,delta));
    float solid=4.*length(cross(X,Y))*abs(dot(F,delta))*inversesqrt(d2)/d2;
    float den=dot(R,F);
    float ray=dot(delta,F)/(abs(den)<.0001?.0001:den);
    vec3 at=R*ray-delta;
    vec2 extent=vec2(length(X),length(Y));
    vec2 dist=abs(vec2(dot(at,X),dot(at,Y)))/extent-extent;
    float a=rough*rough;
    vec2 size=max(vec2(.003),abs(ray)*a*1.75);
    vec2 edge=dist/size;
    vec2 weight=.5-.5*edge*inversesqrt(1.+edge*edge);
    float cover=ray>0.?weight.x*weight.y:0.;
    vec3 gloss=cover*fresnel(f,dot(N,V));
    vec3 spec=solid*brdf(N,V,L,max(a,.178),f);
    vec3 lambert=base*(1.-f)*(solid*sat(dot(N,L))/PI);
    if(f.x==0.)return lambert;
    return lambert+mix(gloss,spec,smoothstep(.21,.46,rough));
  }
  // Project the microfacet distribution along a sub-pixel cylinder.
  // Its tangent, not a sparsely sampled face normal, determines the highlight.
  vec3 cylinder(vec3 V,vec3 L,vec3 tint,float rough){
    float dl=length(L);
    L/=dl;
    float axial=dot(V+L,normalize(axis));
    float a=rough*rough/(dl*dl);
    float profile=a/(a+axial*axial);
    return tint*(.00018+.326*profile*profile)/(dl*dl);
  }
  void main(){
    int m=material;
    vec3 V=normalize(eye-p),L=normalize(light-p);
    bool filament=m==10||m==11;
    vec3 N=normalize(normal);
    if(dot(N,V)<0.)N=-N;
    vec3 Q=p+(filament?L*.003:N*.0025);
    float key=shadow(keyDepth,keyVP,Q,.00023,.00145);
    float gate=sat(dot(L,normalize(keyC-vec3(.86,1.,.012))));
    vec3 A=vec3(37.2,28.55,22.6)*key*pow(gate,13.);
    if(filament){
      vec3 f=m==10?vec3(.951,.469,.35):vec3(.71,.748,.78);
      vec3 c=A*cylinder(V,light-p,f,reverseView?.295:m==10?.154:.133);
      if(m==11)c*=vec3(.23,.295,.365);
      c=min(c+.001*f,vec3(14.));
      frag=vec4(ldr?c/(1.+c):c,coverage);
      return;
    }
    float grain=hash(floor(p*1280.))-.5;
    vec3 base=vec3(.00018),f=vec3(.048);
    float r=.036;
    if(m==16){base=vec3(.009);f=vec3(.14);r=.42;}
    else if(m==1){
      vec3 paint=gold?vec3(.78,.439,.131):vec3(.644,.686,.732);
      base=paint*.287; f=paint*.74;r=.358+.039*grain;
    }else if(m==2||m==8||m==14){
      base=vec3(.006);
      f=m==2?vec3(.86,.49,.135):vec3(.71,.748,.78);
      r=m==14?.44:m==2?.298:.286;
      if(m==14){
        base=vec3(.19);f*=.76;
      }
    }else if(m==5||m==15){
      float x=p.x+.334*p.y+.003*sin(p.y*6.+p.x*15.);
      float grain1=sin(512.*x+1.8*sin(57.*x))+.7*sin(206.*x);
      base=gold?vec3(.34,.115,.029):vec3(.449,.055,.026);
      base*=.91+.09*grain1+.13*hash(vec3(floor(13.*x)));
      base*=m==15?.24:.95;
      r=.435;
    }else if(m==3){base=vec3(.819,.757,.601);r=.24;}
    else if(m==6){base=gold?vec3(.174,.019,.028):vec3(.019,.083,.055);f=vec3(0.);r=1.;}
    else if(m==12){base=vec3(.061,.058,.055);r=.91;f=vec3(.003);}
    else if(m==13||m==7||m==17){
      base=m==13?vec3(.022):vec3(.013);
      f=m==13?vec3(.243):vec3(.074);r=m==13?.35:.278;
     }else if(m==19){base=vec3(.001);f=vec3(.017);r=.135;}
    else if(m==4||m==18){base=vec3(.006);r=.225;}
    r+=grain*.013;
    vec3 B=normalize(rimC-p);
    float rim=shadow(rimDepth,rimVP,Q,.00037,.002);
    float ao=shadow(skyDepth,skyVP,p+N*.004,.0008,.002);
    vec3 Bc=vec3(1.13,1.23,1.35)*rim;
    vec3 c=area(keyC,keyX,keyY,L,N,V,base,f,r)*A;
    c+=area(rimC,rimX,rimY,B,N,V,base,f,r)*Bc;
    c+=vec3(.099,.102,.108)*(base+(m==2?.92:(m==0||m==9||m==16?.026:.24))*f)*(.114+ao*(preview?.76:2.*sat(dot(N,sky))));
    if(m==2||m==17||m==0||m==7){
      vec3 R=reflect(-V,N);
      if(R.y<-.01){
        vec3 hit=p+R*((-1.58-p.y)/R.y);
        vec2 d=abs(hit.xz-vec2(-.22,-.36));
        vec2 edge=smoothstep(vec2(.41,.55),vec2(.74,1.),d);
        c+=(1.-edge.x)*(1.-edge.y)*fresnel(f,dot(N,V))*vec3(.49,.51,.53)/max(.8,dot(rimC-hit,rimC-hit));
      }
    }
    if(m==9&&!reverseView){
      vec2 point=max(vec2(0.),gl_FragCoord.xy*texel-.5);
      ivec2 a=ivec2(point),b=min(a+1,ivec2(mirrorSize) - 1);
      vec2 w=fract(point);
      vec3 bounce=mix(mix(texelFetch(mirror,a,0),texelFetch(mirror,ivec2(b.x,a.y),0),w.x),
                      mix(texelFetch(mirror,ivec2(a.x,b.y),0),texelFetch(mirror,b,0),w.x),w.y).rgb;
      if(ldr)bounce=bounce/max(vec3(.015),1.-bounce);
      c+=bounce*vec3(5.7,5.,4.5)*fresnel(f,dot(N,V));
    }else if(m==0){
      vec3 R=reflect(-V,N);
      if(R.z<-.01){
        vec3 ground=p-R*((.98+p.z)/R.z);
        vec3 D=keyC-ground;
        c+=fresnel(f,dot(N,V))*vec3(.046,.042,.036)*sat(D.z/length(D))/max(.4,dot(D,D));
      }
    }
    // Reflections from a narrow standing flag on the open side.
    if(m==0){
      vec3 ray=reflect(-V,N),F=fresnel(f,dot(N,V));
      if(ray.x>.02){
        vec3 hit=p+ray*((2.73-p.x)/ray.x);
        vec2 d=abs(hit.yz-vec2(1.787,-.42));
        vec2 edge=smoothstep(vec2(.008,.61),vec2(.028,.76),d);
        c+=(1.-edge.x)*(1.-edge.y)*F*vec3(2.7,2.48,2.36)/max(.8,dot(keyC-hit,keyC-hit));
      }
    }
    if(m==13||m==14||m==17||m==19){
      // Strip reflections on the brushed barrel, integrated along its axis.
      vec3 T=m==19?normalize(vec3(-.38,.10,1.)):normalize(axis);
      vec3 R=reflect(-V,N);
      vec3 D=normalize(R-T*dot(R,T));
      vec3 U=normalize(L-T*dot(L,T)),W=normalize(B-T*dot(B,T));
      float hot=pow(sat(dot(D,U)),95.)*key;
      float cool=pow(sat(dot(D,W)),134.)*rim;
      vec3 sheen=vec3(1.25,1.09,.96)*hot+vec3(.57,.6,.64)*cool;
      if(m==14){
        float axial=dot(p,T),phi=atan(dot(N,cross(T,U)),dot(N,U)+.0001);
        float weave=cos(31.*phi+axial*1280.)*cos(31.*phi-axial*1280.);
        float grid=.70+.63*weave;
        float shade=.027+.34*pow(sat(dot(N,L)),3.)+.28*pow(sat(dot(N,B)),4.);
        c=(.28*c+shade+.42*sheen)*grid;
      }else c+=sheen*(m==13?.454:m==19?.081:.147);
    }
    // Integrate the narrow curved edge over its pixel footprint.
    if(m==16){
      float side=sat(dot(N,B)),top=sat(dot(N,L));
      float lobe=pow(sat(dot(N,normalize(V+L))),12.);
      c=.43*c+fresnel(f,dot(V,N))*(.156*rim*(.16+side)+key*(.093+.245*top+1.42*lobe)*gate);
    }
    if(m==3||m==2||m==17)c*=m==17?2.73:2.07;
    if(rest&&(m==13||m==14))c*=.72;
    if(m==12)c*=1.-smoothstep(1.89,5.8,length(p.xy-vec2(.8,1.2)));
    c=min(c,vec3(14.));
    frag=vec4(ldr?c/(1.+c):c,1.);
  }`;

  const screenVS=header+`
  out vec2 uv;
  void main(){
    uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
    gl_Position=vec4(2.*uv-1.,0.,1.);
  }`;
  const sumFS=header+`
  uniform sampler2D sampleTex,previous;
  uniform float index;
  uniform bool ldr;
  in vec2 uv;out vec4 pixel;
  void main(){
    vec3 a=texelFetch(sampleTex,ivec2(gl_FragCoord.xy),0).rgb;
    vec3 b=index==0.?vec3(0.):texelFetch(previous,ivec2(gl_FragCoord.xy),0).rgb;
    if(ldr){
      a/=max(vec3(.008),1.-a);
      b/=max(vec3(.008),1.-b);
      a=(a+index*b)/(1.+index);
      pixel=vec4(a/(1.+a),1.);
    }else pixel=vec4(a+b,1.);
  }`;
  const filmFS=header+`
  uniform sampler2D accum,marks;
  uniform ivec4 strip;
  uniform float samples;
  uniform vec2 extent;
  uniform bool doubleSize;
  uniform bool ldr;
  in vec2 uv;out vec4 pixel;
  void main(){
    vec3 x=texelFetch(accum,ivec2(gl_FragCoord.xy),0).rgb;
    float weight=samples==2.?.61:.18*(1.-smoothstep(300.,615.,extent.x));
    if(doubleSize){
      // Separable four-tap [1,5,5,1] reconstruction via four bilinear reads.
      vec2 centre=2.*gl_FragCoord.xy,delta=vec2(.666667);
      vec2 lo=max(centre-delta,vec2(.5)),hi=min(centre+delta,2.*extent-.5);
      vec2 f=1./vec2(textureSize(accum,0));
      x=.25*(texture(accum,f*lo).rgb+texture(accum,f*hi).rgb+
             texture(accum,f*vec2(lo.x,hi.y)).rgb+texture(accum,f*vec2(hi.x,lo.y)).rgb);
    }else if(weight>0.){
      ivec2 t=ivec2(gl_FragCoord.xy),a=min(t+1,ivec2(extent)-1),b=max(t-1,ivec2(0));
      vec3 cross4=texelFetch(accum,ivec2(a.x,t.y),0).rgb+texelFetch(accum,ivec2(b.x,t.y),0).rgb+
                  texelFetch(accum,ivec2(t.x,a.y),0).rgb+texelFetch(accum,ivec2(t.x,b.y),0).rgb;
      x=mix(x,.25*cross4,weight);
    }
    x=ldr?x/max(vec3(.01),1.-x):x/samples;
    vec2 v=uv-.5;
    x*=1.18*(1.-.93*dot(v,v));
    vec3 mapped=x*(2.51*x+.03)/(x*(2.43*x+.59)+.14);
    vec3 rgb=pow(clamp(mapped,0.,1.),vec3(1./2.2));
    ivec2 p=ivec2(gl_FragCoord.x,extent.y-gl_FragCoord.y)-strip.xy;
    if(all(greaterThanEqual(p,ivec2(0)))&&all(lessThan(p,strip.zw))){
      vec4 mark=texelFetch(marks,p,0);
      rgb=mix(rgb,mark.rgb,mark.a);
    }
    pixel=vec4(rgb,1.);
  }`;

  let surface,gl,pending,renderer,disabled=false;
  // Keep tiny trigonometric roundoff from moving a shadow across a texel.
  const stable=x=>Math.round(x*1e7)*1e-7;
  const matrix=(...rows)=>new Float32Array([0,1,2,3].flatMap(i=>rows.map(r=>stable(r[i]))));
  const shifted=(r,v,k)=>r.map((x,i)=>x+v[i]*k);
  const hingeN=[S,0,-C], pivot=[0,0,hinge];
  function reflect(p){
    return sub(p,mul(hingeN,2*dot(sub(p,pivot),hingeN)));
  }
  function reflection(row){
    const d=2*dot(hingeN,row);
    return [...sub(row,mul(hingeN,d)),row[3]+d*dot(hingeN,pivot)];
  }
  const centre=[.96,1.14,.01];
  function panel(p,halfWidth,halfHeight){
    const n=unit(sub(centre,p)), x=unit(cross(n,Z));
    return [p,mul(x,halfWidth),mul(cross(x,n),halfHeight)];
  }
  const key=panel([2.11,1.946,.876],.132,.158);
  const rim=panel([1.64,-1.53,.35],.36,1.03);
  function shadowMatrix(from,parallel=false){
    const dir=parallel?mul(from,-1):unit(sub(centre,from));
    const a=unit(cross(dir,Z)),b=cross(a,dir);
    if(parallel){
      const row=(v,k)=>[...mul(v,k),-dot(centre,v)*k];
      return matrix(row(a,.453),row(b,.453),row(dir,.352),[0,0,0,1]);
    }
    const row=(v,k)=>[...mul(v,k),-dot(from,v)*k];
    const z=row(dir,1.15);z[3]-=1.28;
    return matrix(row(a,1.27),row(b,1.27),z,row(dir,1));
  }
  // Symmetric pairs in independent low-discrepancy dimensions. The first
  // pair shares the optical centre and uses filtered shadow comparisons.
  function radical(n,b){
    let s=0,k=1;
    for(;n;n=Math.floor(n/b)){k/=b;s+=k*(n%b)}
    return s;
  }
  function sample(cam,w,h,i,t){
    const k=1+(i>>1),sign=i%2?1:-1;
    const q=b=>sign*(2*radical(k,b)-1);
    const light=add(key[0],add(mul(key[1],k===1?.32*sign:q(2)),mul(key[2],q(3))));
    const az=i*2.39996323,z=i?.056+.94*radical(i,2):.91,s=sqrt(1-z*z);
    const sky=[s*cos(az),s*sin(az),z];
    const aperture=cam.close?.025:.019;
    const radius=i<2?0:aperture*sqrt(radical(i,5)),theta=2*PI*radical(i,7);
    const dx=radius*cos(theta),dy=radius*sin(theta);
    const eye=add(cam.eye,add(mul(cam.right,dx),mul(cam.up,dy)));
    const focus=lift(mic(t,cam.close),-.14);
    const focal=dot(sub(cam.eye,focus),cam.view)/cam.dist;
    function lens(row,bias,jitter,axis,offset){
      const d=hypot(...row.slice(0,3))*offset;
      const v=shifted(row,cam.v,bias+jitter/axis+d/focal);
      v[3]-=d;return v;
    }
    const distance=cam.v.map(x=>x*2.4);distance[3]-=2.4;
    const filter=1+.23*max(0,min(1,(660-w)/360));
    const rows=[lens(cam.r,cam.bias[0],q(5)*filter,w,dx),lens(cam.u,cam.bias[1],q(7)*filter,h,dy),distance,cam.v];
    const mirror=rows.map(reflection);
    mirror[0]=shifted(mirror[0],mirror[3],.0031*q(11));
    mirror[1]=shifted(mirror[1],mirror[3],.005*q(13));
    const rimPoint=add(rim[0],add(mul(rim[1],q(17)),mul(rim[2],.71*q(19))));
    return {eye,light,sky,rimVP:shadowMatrix(rimPoint),keyVP:shadowMatrix(light),skyVP:shadowMatrix(sky,true),
      view:matrix(...rows),mirror:matrix(...mirror)};
  }
  function prepare(G){
    function program(v,f){
      const id=G.createProgram();
      for(const [kind,src] of [[G.VERTEX_SHADER,v],[G.FRAGMENT_SHADER,f]]){
        const shader=G.createShader(kind);
        G.shaderSource(shader,src);G.compileShader(shader);
        G.attachShader(id,shader);G.deleteShader(shader);
      }
      G.linkProgram(id);
      return id;
    }
    const shaders=[program(meshVS,depthFS),program(meshVS,litFS),program(screenVS,sumFS),program(screenVS,filmFS)];
    G.disable(G.DITHER);G.blendFunc(G.SRC_ALPHA,G.ONE_MINUS_SRC_ALPHA);G.flush();
    begin(1200000);
    const wires=interior(),caseStart=count/10;
    const lidStart=casework(),woodStart=count/10;
    face(inset(piano,.042),-.077,WOOD);
    const floorStart=count/10;
    quad([-15,-15,-.98],[15,-15,-.98],[15,15,-.98],[-15,15,-.98],FLOOR,Z);
    // Retain real radii for depth, expand subpixel cylinders in the beauty pass.
    const start=floorStart+6;
    for(const [a,b,r,m] of wires){
      const first=count,t=mul(unit(sub(b,a)),2*r);
      rod(a,b,r,m,8);
      for(let k=first;k<count;k+=10)buf.set(t,k+7);
    }
    const strings=count/10-start;
    function upload(data,usage){
      const vao=G.createVertexArray(),vbo=G.createBuffer();
      G.bindVertexArray(vao);
      G.bindBuffer(G.ARRAY_BUFFER,vbo);
      G.bufferData(G.ARRAY_BUFFER,data,usage);
      for(let i=0;i<3;i++){
        G.enableVertexAttribArray(i);
        G.vertexAttribPointer(i,i===2?4:3,G.FLOAT,false,40,i*12);
      }
      return {vao,vbo};
    }
    const mesh=upload(buf.subarray(0,count),G.STATIC_DRAW).vao;
    begin(120000);
    const parts=buildRig(),source=buf.slice(0,count);
    buf=null;
    const vertices=pose(parts,camera(1,1,.74,.4,true),0).reduce((n,p)=>n+p[2],0);
    const out=new Float32Array(vertices*10),arm=upload(out.byteLength,G.DYNAMIC_DRAW);
    // Bake the changing pose once, then reuse the arm for all five views.
    function update(cam,t){
      let j=0;
      for(const [m,start,n] of pose(parts,cam,t)){
        for(let i=start*10;i<(start+n)*10;i+=10,j+=10){
          const x=source[i],y=source[i+1],z=source[i+2];
          const a=source[i+3],b=source[i+4],c=source[i+5];
          for(let k=0;k<3;k++){
            out[j+k]=m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12];
            out[j+k+3]=m[k]*a+m[k+4]*b+m[k+8]*c;
          }
          out[j+6]=source[i+6];
          out[j+7]=m[8];out[j+8]=m[9];out[j+9]=m[10];
        }
      }
      G.bindBuffer(G.ARRAY_BUFFER,arm.vbo);
      G.bufferSubData(G.ARRAY_BUFFER,0,out);
    }
    return {shaders,mesh,caseStart,lidStart,woodStart,floorStart,strings,arm,vertices,update};
  }
  function finish(G,{shaders,mesh,caseStart,lidStart,woodStart,floorStart,strings,arm,vertices,update}){
    const [depth,lit,sum,film]=shaders.map(id=>{
      if(!G.getProgramParameter(id,G.LINK_STATUS)){
        const info=G.getAttachedShaders(id).map(s=>G.getShaderInfoLog(s)).join(" ");
        throw Error(info+" "+G.getProgramInfoLog(id));
      }
      const u={use:()=>G.useProgram(id)};
      for(let i=G.getProgramParameter(id,G.ACTIVE_UNIFORMS)-1;i>=0;i--){
        const name=G.getActiveUniform(id,i).name;
        u[name]=G.getUniformLocation(id,name);
      }
      return u;
    });
    const half=G.getExtension("EXT_color_buffer_float")||G.getExtension("EXT_color_buffer_half_float");
    const ldr=half?0:1;
    function target(w,h,kind){
      const shadow=kind==="depth",fb=G.createFramebuffer(),tex=G.createTexture();
      G.bindFramebuffer(G.FRAMEBUFFER,fb);
      G.bindTexture(G.TEXTURE_2D,tex);
      G.texStorage2D(G.TEXTURE_2D,1,shadow?G.DEPTH_COMPONENT24:kind==='ui'?G.RGBA8:half?G.RGBA16F:G.RGBA8,w,h);
      function param(k,v){G.texParameteri(G.TEXTURE_2D,k,v)}
      param(G.TEXTURE_MIN_FILTER,G.LINEAR);param(G.TEXTURE_MAG_FILTER,G.LINEAR);
      param(G.TEXTURE_WRAP_S,G.CLAMP_TO_EDGE);param(G.TEXTURE_WRAP_T,G.CLAMP_TO_EDGE);
      let rb;
      if(shadow){
        param(G.TEXTURE_COMPARE_MODE,G.COMPARE_REF_TO_TEXTURE);
        param(G.TEXTURE_COMPARE_FUNC,G.LEQUAL);
        G.framebufferTexture2D(G.FRAMEBUFFER,G.DEPTH_ATTACHMENT,G.TEXTURE_2D,tex,0);
        G.drawBuffers([G.NONE]);G.readBuffer(G.NONE);
      }else{
        G.framebufferTexture2D(G.FRAMEBUFFER,G.COLOR_ATTACHMENT0,G.TEXTURE_2D,tex,0);
        if(kind==="scene"){
          rb=G.createRenderbuffer();G.bindRenderbuffer(G.RENDERBUFFER,rb);
          G.renderbufferStorage(G.RENDERBUFFER,G.DEPTH_COMPONENT24,w,h);
          G.framebufferRenderbuffer(G.FRAMEBUFFER,G.DEPTH_ATTACHMENT,G.RENDERBUFFER,rb);
        }
      }
      return {fb,tex,w,h,free(){G.deleteFramebuffer(fb);G.deleteTexture(tex);if(rb)G.deleteRenderbuffer(rb)}};
    }
    const format=half?G.RGBA16F:G.RGBA8;
    const aa=G.getInternalformatParameter(G.RENDERBUFFER,format,G.SAMPLES).includes(4);
    function coverage(w,h){
      const fb=G.createFramebuffer();G.bindFramebuffer(G.FRAMEBUFFER,fb);
      function attachment(channel,type){
        const r=G.createRenderbuffer();
        G.bindRenderbuffer(G.RENDERBUFFER,r);
        G.renderbufferStorageMultisample(G.RENDERBUFFER,4,type,w,h);
        G.framebufferRenderbuffer(G.FRAMEBUFFER,channel,G.RENDERBUFFER,r);
        return r;
      }
      const color=attachment(G.COLOR_ATTACHMENT0,format),z=attachment(G.DEPTH_ATTACHMENT,G.DEPTH_COMPONENT24);
      return {fb,w,h,free(){G.deleteFramebuffer(fb);G.deleteRenderbuffer(color);G.deleteRenderbuffer(z)}};
    }
    const sun=target(1024,1024,"depth"),ambient=target(512,512,"depth"),edge=target(512,512,"depth");

    function bind(b){G.bindFramebuffer(G.FRAMEBUFFER,b.fb);G.viewport(0,0,b.w,b.h)}
    function texture(index,b){
      G.activeTexture(G.TEXTURE0+index);G.bindTexture(G.TEXTURE_2D,b?b.tex:null);
    }
    const mat=(loc,v)=>G.uniformMatrix4fv(loc,false,v);
    lit.use();
    G.uniform1i(lit.ldr,ldr);
    for(let [name,data] of [["key",key],["rim",rim]]){
      for(let j=0;j<3;j++)G.uniform3fv(lit[name+"CXY"[j]],data[j]);
    }

    G.uniform1i(lit.keyDepth,0);G.uniform1i(lit.skyDepth,1);G.uniform1i(lit.rimDepth,2);G.uniform1i(lit.mirror,3);
    sum.use();G.uniform1i(sum.ldr,ldr);G.uniform1i(sum.previous,1);
    film.use();G.uniform1i(film.ldr,ldr);
    G.uniform1i(film.marks,4);
    let picture,ms,mirror,buckets,marks,previousKey="",n=0;
    function scene(u,vp,limit){
      mat(u.projection,vp);
      G.bindVertexArray(arm.vao);G.drawArrays(G.TRIANGLES,0,vertices);
      G.bindVertexArray(mesh);
      if(u===lit){
        // Draw opaque case and ribs before the soundboard to reject hidden fragments.
        const mirrorView=limit===lidStart;
        G.drawArrays(G.TRIANGLES,caseStart,(mirrorView?lidStart:woodStart)-caseStart);
        G.drawArrays(G.TRIANGLES,0,caseStart);
        G.drawArrays(G.TRIANGLES,woodStart,(mirrorView?floorStart:limit)-woodStart);
        G.enable(G.BLEND);
        G.enable(G.CULL_FACE);G.cullFace(limit===lidStart?G.FRONT:G.BACK);
        G.depthMask(false);
      }else G.drawArrays(G.TRIANGLES,0,limit);
      G.drawArrays(G.TRIANGLES,floorStart+6,strings);
      if(u===lit){
        G.depthMask(true);G.disable(G.CULL_FACE);G.disable(G.BLEND);
      }
    }
    function cast(b,vp){
      bind(b);G.clear(G.DEPTH_BUFFER_BIT);scene(depth,vp,floorStart);
    }
    function pass(cam,w,h,t){
      const j=sample(cam,w,h,n,t);
      G.enable(G.DEPTH_TEST);depth.use();
      cast(edge,j.rimVP);
      cast(sun,j.keyVP);cast(ambient,j.skyVP);
      lit.use();texture(0,sun);texture(1,ambient);texture(2,edge);texture(3,null);
      G.uniform1i(lit.preview,n<2?1:0);
      G.uniform3fv(lit.light,j.light.map(stable));G.uniform3fv(lit.sky,j.sky.map(stable));
      mat(lit.keyVP,j.keyVP);mat(lit.rimVP,j.rimVP);mat(lit.skyVP,j.skyVP);
      const visible=dot(sub(cam.eye,pivot),hingeN)>0;
      bind(mirror);G.viewport(0,0,Math.ceil(w/2),Math.ceil(h/2));G.clear(G.COLOR_BUFFER_BIT|G.DEPTH_BUFFER_BIT);
      if(visible&&cam.lidFraction>0){
        const lines=Math.ceil(cam.lidFraction*Math.ceil(h/2));
        G.enable(G.SCISSOR_TEST);G.scissor(0,Math.ceil(h/2)-lines,w,lines);
        G.uniform1i(lit.reverseView,1);G.uniform3fv(lit.eye,reflect(j.eye).map(stable));
        scene(lit,j.mirror,lidStart);G.disable(G.SCISSOR_TEST);
      }
      bind(ms||picture);G.viewport(0,0,w,h);G.clear(G.COLOR_BUFFER_BIT|G.DEPTH_BUFFER_BIT);
      texture(3,mirror);
      G.uniform1i(lit.reverseView,0);G.uniform3fv(lit.eye,j.eye.map(stable));
      scene(lit,j.view,floorStart+6);
      if(ms){
        G.bindFramebuffer(G.DRAW_FRAMEBUFFER,picture.fb);
        G.blitFramebuffer(0,0,w,h,0,0,w,h,G.COLOR_BUFFER_BIT,G.NEAREST);
      }
      G.disable(G.DEPTH_TEST);G.bindVertexArray(null);
      bind(buckets[n%2]);G.viewport(0,0,w,h);sum.use();
      texture(0,picture);texture(1,buckets[1-n%2]);
      G.uniform1f(sum.index,n);G.drawArrays(G.TRIANGLES,0,3);
      n++;
    }
    return (cam,width,height,gold,t,rest,keyString,overlay,scale)=>{
      const ss=width<330?2:1,w=width*ss,h=height*ss;
      if(previousKey!==keyString){
        // Keep capacity across resizes. Reclaim exceptionally large targets
        // after export. The viewport and sample footprint use the live size.
        if(!picture||w>picture.w||h>picture.h||
          (picture.w*picture.h>1300000&&w*h<500000)){
          const W=Math.ceil((w+1)/64)*64,H=Math.ceil((h+1)/64)*64;
          if(ms)ms.free();
          if(picture)for(const b of [picture,mirror,marks,...buckets])b.free();

          texture(0,null);
          ms=aa?coverage(W,H):null;
          picture=target(W,H,aa?"color":"scene");mirror=target(Math.ceil(W/2),Math.ceil(H/2),"scene");
          buckets=[target(W,H),target(W,H)];
          marks=target(W,H,"ui");texture(4,marks);
        }
        if(surface.width!==width)surface.width=width;
        if(surface.height!==height)surface.height=height;
        previousKey=keyString;n=0;update(cam,t);
        lit.use();G.uniform1i(lit.gold,+gold);G.uniform1i(lit.rest,+rest);
        G.uniform1f(lit.pixelWidth,1/scale);
        G.uniform2f(lit.texel,Math.ceil(w/2)/w,Math.ceil(h/2)/h);
        G.uniform2f(lit.mirrorSize,Math.ceil(w/2),Math.ceil(h/2));
        film.use();G.uniform2f(film.extent,width,height);G.uniform1i(film.doubleSize,ss===2?1:0);
        if(rest)G.uniform4i(film.strip,0,0,0,0);
        else{
          const {x,y,c}=overlay();
          texture(4,marks);
          G.texSubImage2D(G.TEXTURE_2D,0,0,0,G.RGBA,G.UNSIGNED_BYTE,c);
          G.uniform4i(film.strip,x,y,c.width,c.height);
        }
      }
      if(n===48)return false;
      pass(cam,w,h,t);pass(cam,w,h,t);
      G.bindFramebuffer(G.FRAMEBUFFER,null);G.viewport(0,0,width,height);
      film.use();texture(0,buckets[1-n%2]);
      G.uniform1f(film.samples,n);G.drawArrays(G.TRIANGLES,0,3);
      return n<48;
    };
  }

  function warm(){
    if(disabled||renderer||pending||typeof document==="undefined")return;
    try{
      if(!surface){
        surface=document.createElement("canvas");
        surface.addEventListener("webglcontextlost",e=>{
          e.preventDefault();pending=renderer=null;disabled=true;
        });
        surface.addEventListener("webglcontextrestored",()=>{
          pending=renderer=null;disabled=false;
        });
        gl=surface.getContext("webgl2",{antialias:false,preserveDrawingBuffer:true,alpha:false,depth:false,stencil:false,failIfMajorPerformanceCaveat:true});
        const card=gl&&gl.getExtension("WEBGL_debug_renderer_info");  // a card that is only software: a second for each picture, so take the simple one
        if(card&&/swiftshader|llvmpipe|basic render|software/i.test(gl.getParameter(card.UNMASKED_RENDERER_WEBGL)))gl=null;
      }
      if(gl)pending=prepare(gl);
      else disabled=true;
    }catch(e){disabled=true;console.warn("Mics",e.message)}
  }
  function render(g,W,H,cam,t,isGold,rest,stamp,path,at,held){
    warm();
    if(disabled||!gl||gl.isContextLost())return false;
    if(!renderer){renderer=finish(gl,pending);pending=null}
    const matrix=g.getTransform(),q=hypot(matrix.a,matrix.b)||1;
    const w=max(2,Math.round(q*W)),h=max(2,Math.round(q*H));
    const more=renderer(cam,w,h,isGold,t,rest,stamp+'|'+q,()=>overlay(q,cam,path,at,held,W,H),q*cam.scale);
    if(gl.isContextLost())return false;
    g.imageSmoothingEnabled=false;
    g.drawImage(surface,0,0,W,H);
    return {more};
  }

  function hint(g,cam,path,at,held){
    const s=cam.scale;
    let [x,y]=at,r=s*(held?.161:.134);
    let a=g.createRadialGradient(x,y,0,x,y,r);
    a.addColorStop(0,held?"#ffce7c30":"#ffce7c13");
    a.addColorStop(.43,held?"#ffce7c16":"#ffce7c09");
    a.addColorStop(1,"#ffcf8a00");
    g.save();g.globalCompositeOperation="lighter";
    g.fillStyle=a;g.fillRect(x-r,y-r,2*r,2*r);g.restore();
    g.strokeStyle=g.fillStyle=held?"#ffcf8ab0":"#d6b27435";
    g.lineWidth=max(.32,s*(held?.005:.003));g.lineCap="round";
    g.setLineDash([.024*s,.037*s]);
    const stroke=new Path2D();let active=false;
    for(let p of path){
      if(hypot(p[0]-x,p[1]-y)<.186*s){active=false;continue}
      if(active)stroke.lineTo(...p);else stroke.moveTo(...p);
      active=true;
    }
    g.stroke(stroke);g.setLineDash([]);
    for(let p of [path[0],path[40]]){
      if(hypot(p[0]-x,p[1]-y)>.186*s){
        const dot=new Path2D();dot.arc(...p,.009*s,0,2*PI);g.fill(dot);
      }
    }
  }
  // Painter's version for embedded browsers without a working GPU. All points
  // use the same camera and physical hinges as the depth-buffered version.
  function fallback(g,W,H,cam,t,warm,rest){
    const {xy,scale:s}=cam, frame=warm?"#cda363":"#c5c2be",felt=warm?"#9c1f2b":"#23705a";
    function trace(path){
      const a=new Path2D();a.moveTo(...xy(path[0]));
      for(let i=1;i<path.length;i++)a.lineTo(...xy(path[i]));
      return a;
    }
    function fill(path,c){g.fillStyle=c;g.fill(trace(path))}
    function line(path,c,w){g.strokeStyle=c;g.lineWidth=max(.32,s*w);g.stroke(trace(path))}
    function rect(x,y,z,w,d,c){fill([[x,y,z],[x+w,y,z],[x+w,y+d,z],[x,y+d,z]],c)}
    function grad(p,q,...colors) {
      const a=g.createLinearGradient(...xy(p),...xy(q));
      colors.forEach((c,i)=>a.addColorStop(i/(colors.length-1),c));return a;
    }
    function pool(p,r,k,c){
      const [x,y]=xy(p);g.save();g.translate(x,y);g.scale(1,k);
      let a=g.createRadialGradient(0,0,0,0,0,r*s);
      a.addColorStop(0,c);a.addColorStop(1,"#00000000");
      g.fillStyle=a;g.fillRect(-r*s,-r*s,2*r*s,2*r*s);g.restore();
    }
    const lacquer=grad([0,0,0],[1.2,2,0],"#151516","#303032","#08090a","#0e0e10","#39393b","#101012","#242427","#090a0b");
    const side=grad([0,.3,0],[0,.3,-.31],"#393b41","#14151b","#08090b");
    pool([1,.64,-.98],1.61,.55,"#4c4641");
    pool([.68,1,-.98],1.32,.52,"#000000ef");
    for(const p of legs){
      let foot=up(p,-.92);
      pool(foot,.17,.43,"#000000ed");
      line([foot,up(p,-.27)],"#08090c",.082);
      line([add(foot,[.009,-.026,0]),add(up(p,-.26),[.009,-.053,0])],"#41434a",.011);
      line([foot,up(p,-.85)],"#bb8c49",.063);
      line([up(p,-.965),up(p,-.925)],"#e1b76b",.039);
    }
    for(let x of [.7,.86]){
      line([[x,.32,-.82],[x,.32,-.23]],"#16171c",.044);
      line([[x,.305,-.8],[x,.305,-.23]],"#876336",.006);
    }
    line([[.66,.32,-.822],[.91,.32,-.822]],"#101116",.074);
    for(let x of [.715,.78,.845]){
      line([[x,.27,-.83],[x,.162,-.844]],"#bb8843",.024);
      fill([[x-.012,.206,-.84],[x+.012,.206,-.84],[x+.025,.115,-.85],
        [x+.018,.085,-.856],[x-.018,.085,-.856],[x-.025,.115,-.85]],"#e5b164");
    }
    function wall(a,b,c){
      fill([...a,...b.slice().reverse()],c);
    }
    const cap=piano.map(p=>up(p,.075)),board=inset(piano,.092).map(p=>up(p,.015));
    fill(cap,"#202027");
    fill(board,grad([.08,.61,0],[1.25,1.55,0],warm?"#543016":"#3e1813",warm?"#a47037":"#974932",warm?"#55351e":"#461d14"));
    g.save();g.clip(trace(board));
    for(let i=0;i<29;i++){
      let x=.14+.043*i;
      line([[x,.5,.022],[x+.037,2.56-1.75*(i/28)**1.29,.022]],warm?"#f4e3bd6e":"#eeeef27c",.005);
    }
    fill([[.132,.51,.038],[.51,.51,.038],[.932,1.87,.038],[.37,2.51,.038]],warm?"#734623":"#73341f");
    for(let i=0;i<12;i++)line([[.132+i*.034,.51,.038],[.37+i*.05,2.51-i*.052,.038]],"#df935f",.007);
    for(let [x,y] of [[.49,2.49],[.86,1.74],[1.18,1.17]]){
      let rib=[[x,.48,.047],[x-.05,y,.047]];
      line(rib,"#453532",.054);line(rib,frame,.036);
    }
    g.restore();
    line(board,frame,.054);
    rect(.078,.343,.049,1.393,.192,frame);
    for(let i=0;i<88;i++){
      let x=.117+i*.015;
      line([[x,.402,.051],[x,.402+i%3*.021,.062]],"#524844",.007);
    }
    line([[.093,.555,.06],[1.167,.555,.06]],felt,.021);
    for(let i=0;i<34;i++)rect(.1+i*.0312,.556,.075,.022,.058,"#0f0f11");
    let j=0;
    for(let i=1;i<cap.length;i++)if(xy(cap[i])[0]>xy(cap[j])[0])j=i;
    wall(cap.slice(0,j+1),cap.slice(0,j+1).map(p=>up(p,-.275)),lacquer);
    line(cap,"#747780",.009);
    for(let x of [0,1.499])rect(x,0,-.052,.061,.334,lacquer);
    wall([[0,0,-.155],[1.56,0,-.155]],[[0,0,-.276],[1.56,0,-.276]],side);
    rect(.066,0,-.12,1.428,.235,"#e9e2d5");
    const w=1.428/52;
    for(let i=0;i<52;i++){
      let x=.066+(i+1)*w;
      line([[x,0,-.12],[x,.204,-.12]],"#5b5752",.0028);
      if(i<51&&![2,6].includes((i+5)%7))rect(x-.008,.077,-.093,.016,.13,"#13141a");
    }
    line([[.064,.206,-.106],[1.493,.206,-.106]],felt,.008);
    wall([[0,.314,.071],[1.56,.314,.071]],[[0,.216,-.088],[1.56,.216,-.088]],side);
    const under=outline.map(lid);
    wall(top,under,"#454955");
    fill(under,grad(under[0],under[under.length-1],"#202228","#0a0a0c",warm?"#3a2d21":"#302728","#121317"));
    line(top,"#61636c",.008);
    line(prop,"#07080a",.021);line(prop,"#72737b",.005);
    const pole=up(cam.stand,.615+.248*t),hub=lift(mic(t,cam.close),.124-.058*t);
    pool(up(cam.stand,-.98),.37,.51,"#000000c2");
    for(let f of feet){
      let foot=up(add(cam.stand,f),-.98);
      pool(foot,.11,.43,"#000000e2");
      line([up(cam.stand,-.852),foot],"#414144",.024);
    }
    const shaft=[up(cam.stand,-.862),pole,hub];
    line(shaft,"#16171c",.026);line(shaft,"#676975",.008);
    let both=pair(t,cam.close);
    line(both.map(([p,d])=>add(p,mul(d,-.06))),"#383838",.019);
    for(let [p,d] of both){
      const at=x=>add(p,mul(d,x)),bar=(x,y,w,c)=>line([at(x),at(y)],c,w);
      line([at(-.16),at(-.204),lift(hub,.084),hub],"#2e2d2c",.005);
      bar(-.157,.157,.051,"#161616");bar(-.155,.155,.046,rest?"#1e1f21":"#2c2d2e");
      bar(-.152,.105,.014,rest?"#555657":"#737472");
      bar(.11,.15,.044,"#b8b7b3");bar(.11,.15,.014,"#939393");
    }
  }
  // Keep the thin UI marks out of the GPU path atlas, whose coverage may
  // round differently between frames. Only upload the strip around the path.
  let guide;
  function overlay(q,cam,path,at,held,W,H){
    const margin=cam.scale*.163+2/q;
    const xs=path.map(p=>p[0]),ys=path.map(p=>p[1]);
    const x=max(0,Math.floor(q*(min(...xs)-margin))),y=max(0,Math.floor(q*(min(...ys)-margin)));
    const w=Math.ceil(q*min(W,max(...xs)+margin))-x,h=Math.ceil(q*min(H,max(...ys)+margin))-y;
    if(!guide)guide=document.createElement("canvas").getContext("2d",{willReadFrequently:true});
    const c=guide.canvas;
    if(c.width!==w)c.width=w;
    if(c.height!==h)c.height=h;
    guide.setTransform(1,0,0,1,0,0);guide.clearRect(0,0,w,h);
    guide.setTransform(q,0,0,q,-x,-y);
    hint(guide,cam,path,at,held);
    return {x,y,c};
  }
  function draw(g,W,H,{far=0,turn=.74,tilt=.4,look="steinway",rest=false,held=false,crop="close"}={}){
    const t=min(1,max(0,far)),close=crop!=="whole",cam=camera(W,H,turn,tilt,close),warm=look==="salamander",
      at=cam.xy(mic(t,close)),path=Array.from({length:41},(_,i)=>cam.xy(mic(i/40,close)));
    let ok=false;
    g.save();
    try{
      g.clearRect(0,0,W,H);
      g.setLineDash([]);g.globalAlpha=1;g.globalCompositeOperation="source-over";
      g.shadowColor="transparent";g.filter="none";
      const stamp=[W,H,turn,tilt,t,look,rest,held,crop].join('|');
      try{ok=render(g,W,H,cam,t,warm,rest,stamp,path,at,held)}
      catch(e){disabled=true;console.warn("Mics",e.message)}
      if(!ok)fallback(g,W,H,cam,t,warm,rest);
      if(!ok&&!rest)hint(g,cam,path,at,held);
    }finally{g.restore()}
    return {at,path,more:!!ok.more};
  }
  function nearest(path,x,y){
    let best=Infinity,at=0;
    for(let i=1;i<path.length;i++){
      const [a,b]=path[i-1],u=path[i][0]-a,v=path[i][1]-b,
        t=min(1,max(0,((x-a)*u+(y-b)*v)/(u*u+v*v||1))),
        d=(x-a-t*u)**2+(y-b-t*v)**2;
      if(d<best){best=d;at=(i-1+t)/(path.length-1)}
    }
    return at;
  }
  return {draw,nearest,warm};
})();
