const hash = /* glsl */ `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float dither(){ return (hash(gl_FragCoord.xy)-.5)/160.; }
`;

const noise3 = /* glsl */ `
float h3(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){
  vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);
}`;

const basicVert = /* glsl */ `
varying vec3 vPos; varying vec3 vWorld;
void main(){
  vPos=position;
  vec4 w=modelMatrix*vec4(position,1.);
  vWorld=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

/**
 * The iris door. Each blade owns the area beyond one side of a regular polygon,
 * so growing the polygon opens the door and the blades always interlock.
 */
export const door = {
  vert: basicVert,
  frag: /* glsl */ `
  #define N 11
  uniform float uOpen, uR, uPulse; uniform vec3 uA, uB; uniform vec2 uTorch;
  varying vec3 vPos;
  ${hash}
  void main(){
    vec2 p=vPos.xy; float r=length(p);
    vec3 col;
    float torch=exp(-dot(p-uTorch,p-uTorch)*.22);
    if(r<uR){
      float swirl=.42*r*(1.-.45*uOpen)-uOpen*1.5;
      float c=cos(swirl), s=sin(swirl);
      vec2 q=mat2(c,-s,s,c)*p;
      float ap=uOpen*uR*1.05;
      float dist[N]; float inside=-1e3;
      for(int i=0;i<N;i++){
        float a=6.2831853*float(i)/float(N);
        dist[i]=dot(q,vec2(cos(a),sin(a)))-ap;
        inside=max(inside,dist[i]);
      }
      if(inside<0.) discard;
      float sk=0., sn=0., id=0.;
      for(int i=0;i<N;i++){
        float nx=dist[i==N-1?0:i+1];
        if(dist[i]>=0. && nx<0.){ sk=dist[i]; sn=-nx; id=float(i); }
      }
      float ang=6.2831853*id/float(N)-swirl;
      vec2 n=vec2(cos(ang),sin(ang));
      float facing=.5+.5*dot(n,normalize(uTorch-p+vec2(.001)));
      float brushed=hash(vec2(floor(sk*90.),id))*.035;
      vec3 metal=mix(vec3(.055,.04,.17),vec3(.2,.18,.42),facing*torch);
      metal+=brushed*(.3+torch);
      metal*=.55+.45*smoothstep(0.,.55,sn);
      metal+=vec3(.35,.4,.65)*exp(-sn*70.)*(.12+torch*.5);
      float leak=exp(-sk*30.)+.34*exp(-sk*4.5);
      vec3 light=mix(uB,uA,smoothstep(.7,uR,r));
      col=metal+light*leak*(.7+.35*uPulse)*(1.-.35*uOpen);
      col*=1.-.5*smoothstep(uR-.35,uR,r);
    } else {
      float d=r-uR;
      float panel=min(abs(fract(vPos.x/2.4)-.5),abs(fract(vPos.y/2.4+.5)-.5));
      col=vec3(.03,.02,.1)+vec3(.05,.045,.12)*torch;
      col*=.75+.25*smoothstep(0.,.012,panel);
      if(d<.34){
        float bolt=length(vec2(fract(atan(p.y,p.x)*33./6.2831853)-.5,(d-.17)*1.75)*vec2(.55,1.));
        col=vec3(.09,.075,.22)*(.6+torch*1.6)*(.6+.4*smoothstep(.0,.05,min(d,.34-d)));
        col*=.45+.55*smoothstep(.045,.075,bolt);
      }
      col+=uA*exp(-abs(d-.42)*26.)*(.42+.3*uPulse);
      col+=uA*exp(-max(d-.4,0.)*1.5)*(.05+.05*uPulse);
    }
    gl_FragColor=vec4(col+dither(),1.);
  }`,
};

export const beam = {
  vert: /* glsl */ `
  varying float vAlong; varying vec3 vN; varying vec3 vV; varying vec3 vWorld;
  void main(){
    vAlong=position.z;
    vec4 w=modelMatrix*vec4(position,1.); vWorld=w.xyz;
    vec4 mv=viewMatrix*w; vV=-mv.xyz;
    vN=normalMatrix*normal;
    gl_Position=projectionMatrix*mv;
  }`,
  frag: /* glsl */ `
  uniform vec3 uColor; uniform float uPower, uLen, uTime;
  varying float vAlong; varying vec3 vN; varying vec3 vV; varying vec3 vWorld;
  ${noise3}
  void main(){
    float body=pow(abs(dot(normalize(vN),normalize(vV))),2.2);
    float fall=1./(1.+vAlong*uLen*.28)*smoothstep(1.,.7,vAlong);
    float haze=.5+.8*noise(vWorld*.75+vec3(uTime*.25,-uTime*.08,uTime*.12));
    float near=smoothstep(.4,2.5,length(vV));
    vec3 c=mix(uColor,vec3(1.),.35*exp(-vAlong*uLen*.9));
    gl_FragColor=vec4(c*body*fall*haze*near*uPower,1.);
  }`,
};

export const flare = {
  vert: /* glsl */ `
  uniform float uSize; varying vec2 vUv2;
  void main(){
    vUv2=position.xy*2.;
    vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);
    mv.xy+=position.xy*uSize;
    gl_Position=projectionMatrix*mv;
  }`,
  frag: /* glsl */ `
  uniform vec3 uColor; uniform float uPower; varying vec2 vUv2;
  void main(){
    float r=length(vUv2); if(r>1.) discard;
    float g=pow(1.-r,3.)*.7+smoothstep(.12,.04,r);
    gl_FragColor=vec4(mix(uColor,vec3(1.),smoothstep(.3,0.,r))*g*uPower,1.);
  }`,
};

/* ---- Liquid simulation ---- */

export const simVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;

const heart = /* glsl */ `
/* 1 inside a heart about one unit tall, soft at the edge. */
float heart(vec2 p){
  p=vec2(abs(p.x),p.y+.55);
  float d;
  if(p.y+p.x>1.) d=length(p-vec2(.25,.75))-.35355;
  else { vec2 a=p-vec2(0.,1.), b=p-.5*max(p.x+p.y,0.); d=sqrt(min(dot(a,a),dot(b,b)))*sign(p.x-p.y); }
  return smoothstep(.05,-.07,d);
}
`;

const strip = /* glsl */ `
/* The left, back and right walls unrolled into one 70 m strip. */
vec2 stripUv(vec3 w){
  float u=w.z<-23.95?24.+w.x+11.:(w.x<0.?-w.z:46.+w.z+24.);
  return vec2(u/70.,w.y/10.);
}`;

/** Floor: r = height, g = previous height, b and a = amount of each colour. */
export const floorSim = /* glsl */ `
#define MAX 8
uniform sampler2D uTex, uWalls; uniform vec2 uTexel; uniform float uFlow;
uniform vec4 uAt[MAX]; uniform vec2 uDye[MAX];
varying vec2 vUv;
${heart}
void main(){
  vec4 c=texture2D(uTex,vUv);
  vec4 l=texture2D(uTex,vUv-vec2(uTexel.x,0.)), r=texture2D(uTex,vUv+vec2(uTexel.x,0.));
  vec4 d=texture2D(uTex,vUv-vec2(0.,uTexel.y)), u=texture2D(uTex,vUv+vec2(0.,uTexel.y));
  float h=c.r+(c.r-c.g)*.986+(l.r+r.r+d.r+u.r-4.*c.r)*.24;
  h*=.998;
  vec2 slope=vec2(r.r-l.r,u.r-d.r);
  vec2 dye=texture2D(uTex,vUv+slope*uTexel*9.).ba;
  dye+=(l.ba+r.ba+d.ba+u.ba-4.*c.ba)*.02;
  dye=max(dye*.9972-.0006,0.);
  h*=uFlow; float was=c.r*uFlow; dye=mix(c.ba,dye,uFlow);
  vec2 p=vec2((vUv.x-.5)*22.,-vUv.y*24.);
  /* Whatever runs down the walls arrives here. */
  float edge=min(11.-abs(p.x),p.y+24.);
  if(uFlow>.5 && edge<.22){
    float s=p.y+24.<11.-abs(p.x)?24.+p.x+11.:(p.x<0.?-p.y:46.+p.y+24.);
    vec2 w=texture2D(uWalls,vec2(s/70.,.02)).rg;
    dye=max(dye,min(w,vec2(1.))*.55);
    h-=.012*step(.3,w.x+w.y);
  }
  for(int i=0;i<MAX;i++){
    if(uAt[i].z==0.) continue;
    vec2 q=(p-uAt[i].xy)/abs(uAt[i].z); float g=exp(-dot(q,q));
    h+=uAt[i].w*g*uFlow;
    /* Stretched away from the viewer, so it still reads as a heart at this angle. */
    dye+=uDye[i]*(uAt[i].z<0.?heart(vec2(q.x,-q.y*.62)):g);
  }
  gl_FragColor=vec4(clamp(h,-1.5,1.5),was,min(dye,vec2(1.6)));
}`;

/** Walls: r and g = amount of each colour. Some columns run faster, which makes the drips. */
export const wallSim = /* glsl */ `
#define MAX 8
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uFlow;
uniform vec4 uAt[MAX]; uniform vec2 uDye[MAX];
varying vec2 vUv;
${heart}
float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i),h1(i+1.),f); }
void main(){
  vec2 c=texture2D(uTex,vUv).rg;
  float u=vUv.x*70., y=vUv.y*10.;
  /* Each strip of wall has one drip in it, with its own place, width and speed.
     Slower at its edges than its middle, so every drip ends in a round bead. */
  float strip=u*1.25, id=floor(strip);
  float middle=.5+(h1(id)-.5)*.4, half_=.17+.13*h1(id+9.7);
  float across=abs(fract(strip)-middle)/half_;
  float drip=pow(max(0.,1.-pow(across,5.)),.6)*(.2+.8*h1(id*3.1+2.));
  float bend=(n1(y*.9+id*5.)-.5)*.012;
  vec2 above=texture2D(uTex,vUv+vec2(bend/70.,.0055)).rg;
  float amount=above.x+above.y;
  float speed=(.02+.6*drip)*smoothstep(.2,.42,amount);
  vec2 next=max(c*.9979-.0002,mix(c,above*.9985,speed));
  vec2 side=texture2D(uTex,vUv+vec2(uTexel.x,0.)).rg+texture2D(uTex,vUv-vec2(uTexel.x,0.)).rg;
  next=mix(next,side*.5,.02);
  next=mix(c,max(next,0.),uFlow);
  for(int i=0;i<MAX;i++){
    if(uAt[i].z==0.) continue;
    vec2 q=(vec2(u,y)-uAt[i].xy)/abs(uAt[i].z);
    next+=uDye[i]*(uAt[i].z<0.?heart(q):exp(-dot(q,q)*1.4));
  }
  gl_FragColor=vec4(min(next,vec2(1.6)),0.,1.);
}`;

/** Shared look for a layer of glowing liquid. */
const paint = /* glsl */ `
vec3 paintColour(vec2 d){ return mix(uA,uB,smoothstep(.25,.75,d.y/(d.x+d.y+1e-4))); }
float paintMask(vec2 d){ return smoothstep(.24,.34,d.x+d.y); }
`;

export const room = {
  vert: basicVert,
  frag: /* glsl */ `
  uniform vec3 uA, uB; uniform float uPulse; uniform sampler2D uWalls;
  varying vec3 vWorld;
  ${hash}${strip}${paint}
  /* Smooth (bicubic) reading of the simulation, so edges are curves rather than steps. */
  vec2 smoothRead(vec2 uv, vec2 size){
    vec2 p=uv*size-.5, f=fract(p); p-=f;
    vec2 f2=f*f, f3=f2*f;
    vec2 w0=(1.-3.*f+3.*f2-f3)/6., w1=(4.-6.*f2+3.*f3)/6., w3=f3/6., w2=1.-w0-w1-w3;
    vec2 g0=w0+w1, g1=w2+w3;
    vec2 a=(p-.5+w1/g0)/size, b=(p+1.5+w3/g1)/size;
    return (texture2D(uWalls,a).rg*g0.x+texture2D(uWalls,vec2(b.x,a.y)).rg*g1.x)*g0.y
          +(texture2D(uWalls,vec2(a.x,b.y)).rg*g0.x+texture2D(uWalls,b).rg*g1.x)*g1.y;
  }
  /* A simple picture of the club for the liquid to reflect: the light ring, side lights, floor glow. */
  vec3 club(vec3 r){
    vec3 c=mix(vec3(.03,.02,.08),uB*.35,smoothstep(.2,-.7,r.y));
    c+=mix(uA,vec3(1.),.6)*smoothstep(.09,.03,abs(r.y-.62))*1.3;
    c+=mix(uA,vec3(1.),.35)*smoothstep(.12,.06,abs(abs(r.x)-.55))*smoothstep(-.3,.1,r.y)*smoothstep(.55,.3,r.y)*.55;
    return c;
  }
  void main(){
    float side=step(10.9,abs(vWorld.x));
    float back=step(vWorld.z,-23.9);
    float u=side>.5?vWorld.z:vWorld.x;
    float rib=smoothstep(.1,.45,abs(fract(u*.8)-.5));
    float h=vWorld.y/10.;
    float wash=exp(-h*2.6)*(back>.5?.9:.5)+.06*exp(-(1.-h)*4.);
    vec3 col=vec3(.012,.008,.04)+uB*wash*(.05+.15*rib)*(.55+.25*uPulse);
    col+=uA*.035*rib*smoothstep(-24.,-8.,vWorld.z)*side;
    if(vWorld.y>9.95) col=vec3(.018,.01,.07);
    else {
      vec2 st=stripUv(vWorld), size=vec2(textureSize(uWalls,0)), e=vec2(1.2)/size;
      vec2 d=smoothRead(st,size); float t=d.x+d.y;
      float aa=max(fwidth(t),.004);
      float m=smoothstep(.3-aa,.3+aa,t);
      /* A soft contact shadow just below and beside the liquid lifts it off the wall. */
      vec2 sh=texture2D(uWalls,st+vec2(.0012,.011)).rg;
      col*=1.-.6*smoothstep(.2,.5,sh.x+sh.y);
      if(m>0.){
        vec2 dx=smoothRead(st+vec2(e.x,0.),size), dy=smoothRead(st+vec2(0.,e.y),size);
        vec2 metres=vec2(e.x*70.,e.y*10.);
        vec2 g=(vec2(dx.x+dx.y,dy.x+dy.y)-t)/metres;
        g*=.13*(1.-.6*smoothstep(.5,1.4,t));
        vec3 n=normalize(vec3(-g,1.));
        vec3 N=back>.5?vec3(0.,0.,1.):vec3(-sign(vWorld.x),0.,0.);
        /* Along the strip: left wall runs away from us, the right wall towards us. */
        vec3 T=back>.5?vec3(1.,0.,0.):vec3(0.,0.,sign(vWorld.x));
        vec3 w=normalize(T*n.x+vec3(0.,1.,0.)*n.y+N*n.z);
        vec3 v=normalize(cameraPosition-vWorld);
        vec3 c=paintColour(d); c=max(mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.5),0.);
        float fres=.07+.93*pow(1.-max(dot(w,v),0.),4.);
        float lit=max(dot(w,normalize(vec3(.25,.8,.0)+N*.55)),0.);
        float body=smoothstep(.3,.62,t);
        vec3 p=c*(.16+.62*lit+.06*uPulse)*(.45+.55*body);
        p+=club(reflect(-v,w))*(fres*.9+.1);
        vec3 half1=normalize(v+normalize(vec3(-.35,.8,0.)+N*.6)), half2=normalize(v+normalize(vec3(.6,.35,0.)+N*.6));
        p+=vec3(1.)*(pow(max(dot(w,half1),0.),160.)*1.1+pow(max(dot(w,half2),0.),90.)*.35);
        col=mix(col,p,m);
      }
    }
    gl_FragColor=vec4(col+dither(),1.);
  }`,
};

export const floorS = {
  vert: /* glsl */ `
  uniform mat4 uMirror; varying vec3 vWorld; varying vec4 vMirror;
  void main(){
    vec4 w=modelMatrix*vec4(position,1.); vWorld=w.xyz; vMirror=uMirror*w;
    gl_Position=projectionMatrix*viewMatrix*w;
  }`,
  frag: /* glsl */ `
  #define P 12
  uniform vec4 uPools[P]; uniform vec3 uA, uB; uniform float uPulse;
  uniform sampler2D uFloor, uReflect;
  varying vec3 vWorld; varying vec4 vMirror;
  ${hash}${paint}
  void main(){
    vec2 st=vec2(vWorld.x/22.+.5,-vWorld.z/24.), e=vec2(1./264.,1./288.);
    vec4 s=texture2D(uFloor,st);
    vec4 sx=texture2D(uFloor,st+vec2(e.x,0.))-texture2D(uFloor,st-vec2(e.x,0.));
    vec4 sy=texture2D(uFloor,st+vec2(0.,e.y))-texture2D(uFloor,st-vec2(0.,e.y));
    vec2 wave=vec2(sx.r,-sy.r);
    vec2 thick=vec2(sx.b+sx.a,-(sy.b+sy.a));
    float m=paintMask(s.ba);
    vec3 n=normalize(vec3(-wave.x*3.2-thick.x*1.3*m,1.,-wave.y*3.2-thick.y*1.3*m));
    vec3 v=normalize(cameraPosition-vWorld);
    float dist=length(cameraPosition-vWorld);
    float fres=.3+.7*pow(1.-max(dot(n,v),0.),3.);
    vec2 uv=vMirror.xy/vMirror.w+n.xz*vec2(.16,.3)/(1.+dist*.05);
    vec3 refl=texture2D(uReflect,clamp(uv,.002,.998)).rgb;

    float l=0.;
    for(int i=0;i<P;i++){
      vec2 d=(vWorld.xz-uPools[i].xy)*vec2(1.,.8);
      l+=uPools[i].z*exp(-dot(d,d)*1.1);
    }
    l=l/(1.+l*.5);
    vec3 col=vec3(.012,.008,.05)+refl*fres*1.05+uA*l*.16;
    float glint=pow(max(dot(reflect(-v,n),normalize(vec3(0.,.55,-1.))),0.),90.)*smoothstep(.004,.06,length(wave)+length(thick)*m);
    col+=mix(uA,vec3(1.),.5)*glint*.5;

    vec3 c=paintColour(s.ba);
    vec3 p=c*(.26+.42*l+.1*uPulse+.35*clamp(n.z*.8+.25,0.,1.))+refl*(.25+.4*fres)+glint*.9;
    float halo=smoothstep(0.,.24,s.b+s.a)*(1.-m);
    col=mix(col+c*halo*.12,p,m);
    gl_FragColor=vec4(col+dither(),1.);
  }`,
};

/** Drops in the air. */
export const drop = {
  vert: /* glsl */ `
  attribute float aMix; varying float vMix; varying vec3 vN; varying vec3 vV;
  void main(){
    vMix=aMix;
    vec4 mv=viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);
    vN=normalMatrix*mat3(instanceMatrix)*normal; vV=-mv.xyz;
    gl_Position=projectionMatrix*mv;
  }`,
  frag: /* glsl */ `
  uniform vec3 uA, uB; varying float vMix; varying vec3 vN; varying vec3 vV;
  void main(){
    vec3 n=normalize(vN), v=normalize(vV);
    float rim=pow(1.-abs(dot(n,v)),2.);
    float shine=pow(max(dot(n,normalize(vec3(-.4,.7,.6))),0.),30.);
    vec3 c=mix(uA,uB,vMix);
    gl_FragColor=vec4(c*(.45+.35*n.y+.5*rim)+shine,1.);
  }`,
};

/** The dancers. Joints come from the texture made in dance.ts, blended between frames. */
export const crowd = {
  vert: /* glsl */ `
  #define P 12
  attribute vec4 aNormal, aBone, aWeight, aTop; attribute vec3 aWho, aSkin, aHair, aBottom;
  uniform highp sampler2D uBones; uniform float uBeat, uDance; uniform vec4 uPools[P];
  varying vec3 vN, vV, vColour, vRest; varying float vY, vLit, vShine, vSkin, vCloth, vOpen;
  mat4 rows(int b, int row){
    int c=(int(aWho.x+.5)*19+b)*3;
    vec4 x=texelFetch(uBones,ivec2(c,row),0), y=texelFetch(uBones,ivec2(c+1,row),0), z=texelFetch(uBones,ivec2(c+2,row),0);
    return transpose(mat4(x,y,z,vec4(0.,0.,0.,1.)));
  }
  void main(){
    float f=fract((uBeat*uDance+aWho.z)/8.+1.)*96.;
    int base=int(aWho.y+.5)*96, f0=int(f), f1=(f0+1)%96;
    mat4 pose=mat4(0.);
    for(int i=0;i<3;i++){
      if(aWeight[i]<.02) continue;
      int b=int(aBone[i]+.5);
      pose+=(rows(b,base+f0)*(1.-fract(f))+rows(b,base+f1)*fract(f))*aWeight[i];
    }
    vec4 p=pose*vec4(position*2.5,1.); p/=p.w;
    vec4 w=modelMatrix*instanceMatrix*p;
    vec4 mv=viewMatrix*w;
    vN=mat3(instanceMatrix)*(mat3(pose)*aNormal.xyz); vV=cameraPosition-w.xyz;
    vY=w.y; vRest=position*2.5; vOpen=aWeight.w;
    float kind=aNormal.w*127.;
    vColour=kind<.5?aHair:kind<1.5?aSkin:kind<2.5?aTop.rgb:kind<3.5?aBottom:kind<4.5?vec3(.13,.12,.16):vec3(.95);
    vShine=kind>1.5&&kind<2.5?aTop.a:0.; vSkin=kind>.5&&kind<1.5?1.:0.; vCloth=kind<.5?-1.:kind>1.5&&kind<3.5?1.:0.;
    /* How much of the overhead rig is falling on this person. */
    vec3 at=instanceMatrix[3].xyz; vLit=0.;
    for(int i=0;i<P;i++){ vec2 d=at.xz-uPools[i].xy; vLit+=uPools[i].z*exp(-dot(d,d)*.55); }
    gl_Position=projectionMatrix*mv;
  }`,
  frag: /* glsl */ `
  uniform vec3 uA, uB; uniform float uPulse, uBeat;
  varying vec3 vN, vV, vColour, vRest; varying float vY, vLit, vShine, vSkin, vCloth, vOpen;
  ${hash}${noise3}
  void main(){
    vec3 n=normalize(vN), v=normalize(vV);
    /* Folds in the fabric and strands in the hair, added as small bumps in the surface. */
    float bump=vCloth>.5
      ? noise(vRest*vec3(13.,7.,13.)+vec3(0.,vRest.x*9.,0.))*.011+noise(vRest*vec3(34.,15.,34.))*.004
      : vCloth<-.5 ? noise(vRest*vec3(120.,11.,120.))*.007 : 0.;
    vec3 px=dFdx(vV), py=dFdy(vV);
    vec3 r1=cross(py,n), r2=cross(n,px); float det=dot(px,r1);
    n=normalize(abs(det)*n+sign(det)*(dFdx(bump)*r1+dFdy(bump)*r2));
    /* Loose strands: hair breaks up at its edges instead of ending in a hard line. */
    if(vCloth<-.5){
      float strand=noise(vRest*vec3(150.,26.,150.));
      if(dot(n,v)<.42*strand*strand+.04) discard;
    }
    vec3 c=vColour*vColour*.45+vColour*.55;
    /* Less light reaches creases: under arms, between legs, where clothes meet skin. */
    float ao=mix(.38,1.08,smoothstep(.15,.95,vOpen));
    float lit=min(vLit,1.5);
    vec3 key=mix(uA,vec3(1.,.95,.9),.5), fill=mix(uB,vec3(.7,.74,1.),.4);
    float above=max(dot(n,normalize(vec3(.1,.9,.1))),0.);
    float front=max(dot(n,normalize(vec3(-.35,.35,.9))),0.);
    float stage=max(dot(n,normalize(vec3(0.,.3,-1.))),0.);
    float ndv=max(dot(n,v),0.);
    /* Dark until a spotlight finds you. */
    vec3 col=c*fill*(.075+.09*front);
    col+=c*key*lit*(above*.85+.3*front+.05);
    /* Warmth where light passes through the edge of skin. */
    col+=vSkin*c*vec3(.5,.14,.08)*lit*pow(1.-ndv,1.5)*.5;
    vec3 h=normalize(v+normalize(vec3(-.2,.9,.5)));
    float spec=pow(max(dot(n,h),0.),vCloth<-.5?9.:22.);
    col+=key*spec*(vSkin*.22+.04+(vCloth<-.5?.07:0.)+vShine*.3)*(.12+lit);
    /* Sequins catch the light a few at a time. */
    vec3 cell=floor(vRest*vec3(110.,110.,55.));
    float glint=fract(hash(cell.xy+cell.z*7.)+uBeat*.11);
    col+=(c+.4)*key*smoothstep(.95,1.,glint)*vShine*(.12+.8*lit);
    /* The glow from the stage outlines everyone against the dark. */
    vec3 edge=mix(uB,uA,clamp(.45+n.y*.6,0.,1.));
    col+=edge*(pow(1.-ndv,2.8)*(.3+.22*lit+.07*uPulse)+stage*.1)*(.3+.7*smoothstep(-.6,.5,n.y-n.z*.5));
    col*=ao*(.3+.7*smoothstep(0.,1.1,vY));
    gl_FragColor=vec4(col,1.);
  }`,
};

/** The sign: letters are lines and arcs, drawn as a distance field so they stay crisp. */
export const sign = {
  vert: basicVert,
  frag: /* glsl */ `
  uniform vec3 uA; uniform float uLit, uPulse, uStack, uTime, uShow; varying vec3 vPos;
  float seg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.)); }
  float I(vec2 p){ return seg(p,vec2(0,-1),vec2(0,1)); }
  float L(vec2 p){ return min(I(p),seg(p,vec2(0,-1),vec2(1.2,-1))); }
  /* The logo: a ring with a drip running from it. */
  float Q(vec2 p){
    float drip=seg(p,vec2(.55,-.84),vec2(.55,-1.42)), bead=length(p-vec2(.55,-1.5))-.1;
    return min(abs(length(p)-1.),min(drip,bead));
  }
  float U(vec2 p){ p.y+=.15; p.x=abs(p.x); return p.y<0.?abs(length(p)-.85):seg(p,vec2(.85,0),vec2(.85,1.15)); }
  float D(vec2 p){
    vec2 q=p-vec2(.5,0);
    float bow=q.x>0.?abs(length(q)-1.):min(seg(p,vec2(0,1),vec2(.5,1)),seg(p,vec2(0,-1),vec2(.5,-1)));
    return min(I(p),bow);
  }
  float S(vec2 p){
    vec2 a=p-vec2(.5,.5), b=p-vec2(.8,-.5);
    float top=a.x<0.?abs(length(a)-.5):min(seg(p,vec2(.5,1),vec2(1.2,1)),seg(p,vec2(.5,0),vec2(.8,0)));
    float low=b.x>0.?abs(length(b)-.5):min(seg(p,vec2(.1,-1),vec2(.8,-1)),seg(p,vec2(.5,0),vec2(.8,0)));
    return min(top,low);
  }
  float T(vec2 p){ return min(seg(p,vec2(-.75,1),vec2(.75,1)),I(p)); }
  float A(vec2 p){ p.x=abs(p.x); return min(seg(p,vec2(0,1),vec2(.85,-1)),seg(p,vec2(0,-.4),vec2(.6,-.4))); }
  float E(vec2 p){ return min(I(p),min(min(seg(p,vec2(0,1),vec2(1.15,1)),seg(p,vec2(0,0),vec2(1.,0))),seg(p,vec2(0,-1),vec2(1.15,-1)))); }
  float liquid(vec2 p){
    float d=min(L(p),I(p-vec2(1.75,0)));
    d=min(d,Q(p-vec2(3.4,0))); d=min(d,U(p-vec2(5.95,0)));
    d=min(d,I(p-vec2(7.45,0))); return min(d,D(p-vec2(8.1,0)));
  }
  float state(vec2 p){
    float d=min(S(p),T(p-vec2(2.5,0)));
    d=min(d,A(p-vec2(4.4,0))); d=min(d,T(p-vec2(6.3,0)));
    return min(d,E(p-vec2(7.5,0)));
  }
  void main(){
    vec2 p=vPos.xy;
    vec2 e=smoothstep(vec2(0.),vec2(1.4),(uStack>.5?vec2(6.6,4.6):vec2(12.3,3.2))-abs(p));
    e.x*=uShow;
    if(e.x*e.y<=0.) discard;
    /* The letters sway like a surface that has just settled. */
    p.x+=.028*sin(p.y*1.5+p.x*.5+uTime*1.3);
    p.y+=.04*sin(p.x*.9-uTime*1.1);
    float d, y;
    if(uStack>.5){
      float top=liquid(p+vec2(4.8,-1.65)), low=state(p+vec2(4.32,1.65));
      d=min(top,low); y=p.y>0.?p.y-1.65:p.y+1.65;
    } else { d=min(liquid(p+vec2(9.95,0)),state(p-vec2(1.3,0))); y=p.y; }
    /* They fill from the bottom. */
    float level=mix(-1.35,1.5,uLit)+.12*sin(p.x*2.2+uTime*3.)*(1.-uLit)+8.*smoothstep(.93,1.,uLit);
    float full=smoothstep(.06,-.06,y-level);
    float core=smoothstep(.19,.155,d);
    float glow=.32*exp(-max(d-.14,0.)*4.2)+.1*exp(-d*1.4);
    vec3 glass=vec3(.09,.085,.2)*smoothstep(.19,.16,d)*(.35+.65*smoothstep(.09,.155,d));
    vec3 col=glass*(1.-full)+full*(mix(uA,vec3(1.),.72)*core+uA*glow*(.75+.35*uPulse));
    gl_FragColor=vec4(col*e.x*e.y,1.);
  }`,
};

export const glowRing = {
  vert: basicVert,
  frag: /* glsl */ `
  uniform vec3 uA; uniform float uPulse; varying vec3 vPos;
  void main(){
    float d=abs(length(vPos.xy)-6.);
    float g=smoothstep(.07,.04,d)+.3*exp(-d*4.);
    gl_FragColor=vec4(mix(uA,vec3(1.),smoothstep(.07,.0,d)*.6)*g*(.55+.3*uPulse),1.);
  }`,
};

/** The countdown: eight digits from the atlas in digits.ts, each filling from the bottom. */
export const countdown = {
  vert: basicVert,
  frag: /* glsl */ `
  uniform vec3 uA; uniform float uPulse, uTime, uShow; uniform sampler2D uAtlas;
  uniform vec2 uSize, uAtDigit[8]; uniform float uDigit[8], uFill[8];
  varying vec3 vPos;
  void main(){
    vec2 p=vPos.xy; vec3 col=vec3(0.);
    p.x+=.022*sin(p.y*1.7+p.x*.5+uTime*1.3);
    p.y+=.03*sin(p.x*.9-uTime*1.1);
    for(int i=0;i<8;i++){
      vec2 q=p-uAtDigit[i];
      vec2 c=clamp(q,vec2(-.55,-1.55),vec2(1.65,1.55));
      vec2 st=vec2((uDigit[i]+(c.x+.6)/2.3)/10.,(c.y+1.6)/3.2);
      float d=texture2D(uAtlas,st).r+length(q-c);
      float level=mix(-1.35,1.3,uFill[i])+.1*sin(q.x*4.+uTime*5.)*(1.-uFill[i])+8.*smoothstep(.93,1.,uFill[i]);
      float full=smoothstep(.06,-.06,q.y-level);
      float core=smoothstep(.19,.155,d);
      float glow=.32*exp(-max(d-.14,0.)*4.2)+.1*exp(-d*1.8);
      vec3 glass=vec3(.16,.13,.26)*smoothstep(.19,.16,d)*(.35+.65*smoothstep(.09,.155,d));
      vec3 lit=glass*(1.-full)+full*(mix(uA,vec3(1.),.72)*core+uA*glow*(.75+.35*uPulse));
      col=1.-(1.-min(col,vec3(1.)))*(1.-min(lit,vec3(1.)));
    }
    vec2 e=smoothstep(vec2(0.),vec2(1.2),uSize*.5-abs(vPos.xy));
    gl_FragColor=vec4(col*uShow*e.x*e.y,1.);
  }`,
};

export const label = {
  vert: /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  frag: /* glsl */ `
  uniform vec3 uA; uniform float uShow; uniform sampler2D uText; varying vec2 vUv;
  void main(){ gl_FragColor=vec4(texture2D(uText,vUv).r*mix(uA,vec3(1.),.6)*uShow,1.); }`,
};
