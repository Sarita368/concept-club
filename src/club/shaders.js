export const fullV = `out vec2 uv;void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0,1);}`;

// Every vertex is pushed out to the real distance of the thing it shows, then seen from where you are now.
// Flat surfaces are straight lines in 1/distance, so a kink there means the edge of something: a place to look behind.
export const sceneV = `layout(location=0) in vec2 at;out vec2 uv;out float far,edge,ahead,near1;out vec2 cell;uniform float doorY,loose;
uniform sampler2D dep;uniform vec2 dsize,ctan,tan_;uniform vec3 from,pos,right,up,fwd;
float dist(ivec2 p){vec3 c=texelFetch(dep,clamp(p,ivec2(0),ivec2(dsize)-1),0).rgb*255.;return .4*exp((c.r*256.+c.g)/65535.*6.);}
void main(){uv=at;cell=at*dsize;ivec2 i=ivec2(min(at*dsize,dsize-1.));float z=dist(i),w=1./z;near1=w;
  float a=1./dist(i+ivec2(1,0)),b=1./dist(i-ivec2(1,0)),c=1./dist(i+ivec2(0,1)),e=1./dist(i-ivec2(0,1));
  edge=step(.035,max(abs(a+b-2.*w),abs(c+e-2.*w))/w);
  // a stretched skin wears the colour of what is behind, so a gap reads as more background
  if(loose>.5&&edge>.5){float m=w*.95;vec2 t=vec2(0);if(a<m){m=a;t=vec2(1,0);}if(b<m){m=b;t=vec2(-1,0);}if(c<m){m=c;t=vec2(0,1);}if(e<m){t=vec2(0,-1);}uv+=t*3./dsize;}
  vec2 n=vec2(at.x*2.-1.,1.-at.y*2.)*ctan;vec3 p=from+(fwd+right*n.x+up*n.y)*z-pos;
  ahead=step((p+pos).y,doorY);float d=dot(p,fwd);far=d;gl_Position=vec4(dot(p,right)/tan_.x,dot(p,up)/tan_.y,d*(1.+.2/300.)-.2,d);}`;
// loose 1: only the stretched skin at edges, kept as a last resort. loose 0: everything that is really there.
export const sceneF = `in vec2 uv,cell;in float far,edge,ahead,near1;uniform sampler2D pic,shut;uniform float loose,lit;out vec4 o;void main(){
  // how steeply 1/distance changes across this triangle, per cell of the net: steep and next to a kink means it bridges a gap
  vec2 a=dFdx(cell),b=dFdy(cell);float wx=dFdx(near1),wy=dFdy(near1),det=a.x*b.y-a.y*b.x;vec2 g=abs(vec2(wx*b.y-wy*a.y,wy*a.x-wx*b.x)/(abs(det)<1e-12?1e-12:det));
  bool gap=edge>.01&&max(g.x,g.y)>.04*near1;if(gap!=(loose>.5))discard;vec3 c=pow(texture(pic,uv,-.7).rgb,vec3(2.2));
  if(lit>0.)c=mix(c,pow(texture(shut,uv).rgb,vec3(2.2)),lit*step(.5,ahead));o=vec4(c,loose>.5?-far:far);}`;

// The doors: two flat leaves that wear the picture of the closed entrance as they slide.
export const leafV = `out vec2 uv;out float far;uniform vec3 pos,right,up,fwd,from;uniform vec4 door;uniform vec2 ctan,tan_;uniform float open;
void main(){int s=gl_VertexID/6,k=gl_VertexID%6;vec2 c=vec2(k==1||k==2||k==4?1:0,k==2||k==4||k==5?1:0);float d=s==0?-1.:1.;
  vec3 w=vec3(door.x+d*c.x*door.z,door.y,c.y*door.w-.02);vec3 q=w-from;uv=vec2(dot(q,right),-dot(q,up))/(dot(q,fwd)*ctan)*.5+.5;
  w.x+=d*open*(door.z+.05);vec3 p=w-pos;float z=dot(p,fwd);far=z;gl_Position=vec4(dot(p,right)/tan_.x,dot(p,up)/tan_.y,z*(1.+.2/300.)-.2,z);uv*=z;}`;
export const leafF = `in vec2 uv;in float far;uniform sampler2D pic;out vec4 o;void main(){o=vec4(pow(texture(pic,uv/far).rgb,vec3(2.2)),far);}`;

// Two viewpoints, one at each end of the walk, become one picture. A stretched skin (negative distance) gives way to the real thing.
export const joinF = `in vec2 uv;out vec4 o;uniform sampler2D one,two;uniform float way;uniform vec3 pos,right,up,fwd,from2;uniform vec2 tan_,tan2;
void main(){vec4 a=texelFetch(one,ivec2(gl_FragCoord.xy),0),b=texelFetch(two,ivec2(gl_FragCoord.xy),0);float w=way;
  vec2 n=(uv*2.-1.)*tan_;vec3 p=pos+(fwd+right*n.x+up*n.y)*abs(a.a)-from2;float z=dot(p,fwd);vec2 e=1.-abs(vec2(dot(p,right),dot(p,up))/(z*tan2));if(way<1.&&a.a>0.)w*=z>0.?smoothstep(0.,.18,min(e.x,e.y)):0.;
  if(b.a<-190.&&a.a>-190.)w=0.;else if(a.a<-190.&&b.a>-190.)w=1.; // one of them never saw this spot
  else if(a.a<0.&&b.a>0.)w=1.;else if(b.a<0.&&a.a>0.)w=0.;
  else if(a.a<0.&&b.a<0.)w=-a.a>-b.a?0.:1.;
  else if(way>0.&&way<1.){float za=abs(a.a),zb=abs(b.a);if(abs(za-zb)>.06*min(za,zb))w=za<zb?0.:1.;}
  o=vec4(mix(a.rgb,b.rgb,w),mix(abs(a.a),abs(b.a),step(.5,w)));}`;

// Ripples: r is height, g is speed.
export const simF = `in vec2 uv;out vec4 o;uniform sampler2D was;uniform float px,keep;uniform vec2 shift,slosh;uniform vec3 poke;
void main(){vec2 p=uv+shift;vec2 c=texture(was,p).rg*keep;
  float n=(texture(was,p+vec2(px,0)).r+texture(was,p-vec2(px,0)).r+texture(was,p+vec2(0,px)).r+texture(was,p-vec2(0,px)).r)*keep*.25;
  c.g+=(n-c.r)*.62;c.g*=.986;c.r=(c.r+c.g)*.997;
  float d=length(uv-poke.xy)/px;c.r-=poke.z*.034*exp(-d*d/16.);c.r+=poke.z*.012*exp(-pow(d-7.,2.)/8.);
  vec2 e=min(p,1.-p);c*=smoothstep(0.,.05,min(e.x,e.y));o=vec4(clamp(c,-1.,1.),0,1);}`;

export const mainF = `in vec2 uv;out vec4 o;
uniform sampler2D viewA,viewB,rip;uniform vec3 posA,rightA,upA,fwdA,posB,rightB,upB,fwdB;uniform vec2 tanA,tanB,res;uniform vec4 poolA,poolB;uniform float ripB,t,wave,pace,calm,beat;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
vec2 fold(vec2 u){return 1.-abs(1.-mod(u,2.));}

// Long slow swells under the ripples. Scrolling stirs them up.
float swell(vec2 p){float a=.016+.03*pace;return a*(sin(p.x*.9+t*.7+sin(p.y*.6+t*.4)*1.3)+.6*sin(p.y*1.5-t*.9+sin(p.x*1.1)*.9)+.3*sin((p.x+p.y)*2.7+t*1.3))*(1.-calm);}

// Live beams over the stage: wide washes from the truss and fans of thin light from each side, in time with the music.
uniform float showA,showB;
float shaft(vec3 ro,vec3 rd,float far,vec3 b,vec3 d,float L,float r0,float r1){
  vec3 w=ro-b;float a=dot(rd,d),p=dot(rd,w),e=dot(d,w),s=clamp((e-a*p)/max(1.-a*a,1e-3),0.,L);float k=clamp(dot(b+d*s-ro,rd),0.,far);s=clamp(dot(ro+rd*k-b,d),0.,L);
  float q=length(ro+rd*k-b-d*s),r=mix(r0,r1,s/L);return exp(-q*q/(r*r))*pow(1.-s/L,1.4)*min(1.,.5/sqrt(max(1.-a*a,.02)))*smoothstep(0.,1.5,k);}
vec3 beams(vec3 ro,vec3 rd,float far){
  float u=t*.33*(1.-calm);vec3 c=vec3(0);
  for(int i=-3;i<=3;i++){float f=float(i);vec3 d=normalize(vec3(f*.34+.42*sin(u+f*.5),-1.15-.1*cos(u*1.3+f),-1.35-.35*sin(u*.8+f*.9)));
    c+=mix(vec3(.22,.55,1.),vec3(.45,.38,1.),float(i&1))*shaft(ro,rd,far,vec3(3.+f*2.5,66.8,18.4),d,34.,.16,2.1)*(.34+.5*beat);}
  for(int j=0;j<8;j++){float sd=j<4?-1.:1.,f=float(j&3);float w=.16*sin(u*2.1+f*.7);vec3 d=normalize(vec3(sd*(.42+f*.27+w),-.95,.95-f*.2+.12*sin(u*1.7+f)));
    c+=vec3(.08,.75,.95)*shaft(ro,rd,far,vec3(3.+sd*8.5,66.3,3.2),d,46.,.045,.2)*(.7+.8*beat);}
  return c;}

// Outlines: smooth only along a step between near and far, and keep everything else crisp.
vec3 soft(sampler2D view,vec2 q,vec4 c){vec2 e=1./vec2(textureSize(view,0));
  vec4 l=textureLod(view,q-vec2(e.x,0),0.),r=textureLod(view,q+vec2(e.x,0),0.),d=textureLod(view,q-vec2(0,e.y),0.),u=textureLod(view,q+vec2(0,e.y),0.);
  vec2 g=vec2(r.a-l.a,u.a-d.a)/c.a;
  if(max(abs(g.x),abs(g.y))>.05){vec2 along=normalize(vec2(-g.y,g.x))*e;return (c.rgb*2.+textureLod(view,q+along*1.2,0.).rgb+textureLod(view,q-along*1.2,0.).rgb+.5*textureLod(view,q+along*2.6,0.).rgb+.5*textureLod(view,q-along*2.6,0.).rgb)/5.;}
  vec3 lo=min(min(l.rgb,r.rgb),min(d.rgb,u.rgb)),hi=max(max(l.rgb,r.rgb),max(d.rgb,u.rgb)),k=c.rgb+(c.rgb-(l.rgb+r.rgb+d.rgb+u.rgb)*.25)*.7;
  return clamp(k,min(lo,c.rgb)*.85,max(hi,c.rgb)*1.12);}

// What a camera adds: haze in the air that the lights catch, and a soft glow round anything bright.
vec3 air(sampler2D view,vec2 q,vec3 c,float far){
  vec3 g=max(textureLod(view,q,3.).rgb-.62,0.)*.10+max(textureLod(view,q,4.5).rgb-.42,0.)*.13+max(textureLod(view,q,6.).rgb-.22,0.)*.16;
  g/=1.+5.*dot(textureLod(view,vec2(.5),9.).rgb,vec3(.3,.6,.1)); // a bright room needs far less glow
  vec3 mist=textureLod(view,vec2(q.x,mix(q.y,.55,.4)),7.).rgb*.55+vec3(.006,.011,.02);float k=1.-exp(-max(far-2.5,0.)*.0105);
  return mix(c,mist*vec3(.72,.95,1.3),k*.34)+g;}

vec3 room(sampler2D view,vec3 pos,vec3 right,vec3 up,vec3 fwd,vec2 tn,vec4 pool,float live,float show,vec2 q){
  vec4 here=textureLod(view,q,0.);here.rgb=air(view,q,soft(view,q,here),here.a);vec2 n=(q*2.-1.)*tn;vec3 ray=fwd+right*n.x+up*n.y;
  if(show>.5){float rl=length(ray);here.rgb+=beams(pos,ray/rl,here.a*rl);}
  float k=(pool.x-pos.z)/ray.z; if(ray.z>-.0005||k<=0.||k>160.)return here.rgb;
  vec3 p=pos+ray*k;vec2 s=(p.xy-pool.yz)/pool.w+.5;float in_=live*smoothstep(0.,.03,min(min(s.x,s.y),min(1.-s.x,1.-s.y)));
  float e=1./320.;float h=texture(rip,s).r*in_;
  float lift=(h*.55+swell(p.xy));k=(pool.x+lift-pos.z)/ray.z;
  float gap=here.a-k;if(gap<0.)return here.rgb;              // something stands in front of the liquid
  vec2 g=vec2(texture(rip,s+vec2(e,0)).r-texture(rip,s-vec2(e,0)).r,texture(rip,s+vec2(0,e)).r-texture(rip,s-vec2(0,e)).r)*in_*.55/(2.*e*pool.w);
  float a=.05;g+=vec2(swell(p.xy+vec2(a,0))-swell(p.xy-vec2(a,0)),swell(p.xy+vec2(0,a))-swell(p.xy-vec2(0,a)))/(2.*a);
  g*=mix(1.,.16,smoothstep(3.,42.,k));                       // far ripples are finer than a pixel
  float edge=exp(-gap*9.);                                   // the liquid clings and curls up where it meets things
  vec3 N=normalize(vec3(-g,1.));vec3 V=normalize(ray);vec3 R=reflect(V,N);R.z=abs(R.z)+.002;
  p=pos+ray*k;
  // follow the reflection through the room
  vec3 L=vec3(dot(R,right),dot(R,up),dot(R,fwd)),P=vec3(dot(p-pos,right),dot(p-pos,up),dot(p-pos,fwd));
  float l=.12+k*.01,b=0.;vec2 u=q;bool hit=false;
  for(int i=0;i<26;i++){vec3 c=P+L*l;if(c.z<.15)break;u=c.xy/(c.z*tn)*.5+.5;if(u.x<0.||u.x>1.||u.y>1.||u.y<0.)break;
    float z=textureLod(view,u,0.).a;if(c.z>z+.02&&c.z-z<.3+l*.24){hit=true;break;}b=l;l=l*1.2+.1;}
  vec3 col;
  if(hit){for(int i=0;i<5;i++){float m=(b+l)*.5;vec3 c=P+L*m;u=c.xy/(c.z*tn)*.5+.5;if(c.z>textureLod(view,u,0.).a)l=m;else b=m;}}
  else{vec3 c=P+L*(L.z>0.?24.:3.);vec2 w=c.xy/(max(c.z,.6)*tn)*.5+.5;w.y=.5+max(w.y-.5,0.);u=fold(w);}
  vec2 fx=dFdx(u)*res,fy=dFdy(u)*res;float lod=clamp(.5*log2(max(dot(fx,fx),dot(fy,fy))+1e-6)-.3,0.,4.);col=textureLod(view,u,lod).rgb*(hit?1.:.8);
  if(show>.5)col+=beams(p,R,hit?l:60.)*.8;
  // chrome: nearly all reflection, pushed in contrast, with a cold sheen on the steep faces
  col=col*(.72+1.35*col)*vec3(.95,1.,1.06);
  float glint=pow(max(dot(R,normalize(vec3(-.35,.5,.8))),0.),60.);col+=vec3(.55,.8,1.)*glint*.5*smoothstep(.02,.3,length(g));
  col+=vec3(.25,.5,.75)*edge*.14;
  return mix(here.rgb,col,smoothstep(0.,.02,gap)*.97);
}

// The sheet of chrome that sweeps over you between rooms.
float skin(vec2 p){vec2 w=vec2(vn(p*1.1+vec2(0,t*.1)),vn(p*1.1+vec2(7.3,-t*.08)));p+=w*1.5;return vn(p*.9+t*.05)+.42*vn(p*2.1-w*1.4);}
vec3 sheet(vec2 q,vec2 p,float rim,vec2 rimN){
  float e=.01;float a=skin(p);vec2 g=vec2(skin(p+vec2(e,0))-a,skin(p+vec2(0,e))-a)/e;
  vec3 N=normalize(vec3(-g*.62+rimN*rim*2.6,1.));vec3 R=reflect(vec3((q-.5)*.5,-1.),N);
  vec2 u=fold(q+N.xy*.62+R.xy*.1);vec3 c=mix(textureLod(viewA,u,0.).rgb,textureLod(viewB,u,0.).rgb,smoothstep(.45,.8,wave));
  float s=R.y*.5+.5;float band=smoothstep(.5,.56,s)*smoothstep(.78,.62,s)+.7*smoothstep(.9,.97,s)+.35*smoothstep(.22,.26,s)*smoothstep(.36,.3,s);
  c=c*c*1.6+c*.5+vec3(.32,.52,.82)*band*.75+vec3(.01,.02,.045);
  c+=vec3(.7,.88,1.)*pow(max(0.,N.x*-.4+N.y*.62+N.z*.45),16.)*.55;return c;
}
vec3 tone(vec3 c){c=max(c,0.);return pow(c/(1.+max(c-.75,0.)*.55),vec3(1./2.2));}
void main(){
  float asp=res.x/res.y;vec2 q=uv;vec3 c;
  if(wave<=0.){c=room(viewA,posA,rightA,upA,fwdA,tanA,poolA,1.,showA,q);}
  else if(calm>.5){c=mix(room(viewA,posA,rightA,upA,fwdA,tanA,poolA,1.-ripB,showA,q),room(viewB,posB,rightB,upB,fwdB,tanB,poolB,ripB,showB,q),smoothstep(.2,.8,wave));}
  else{
    vec2 p=vec2(q.x*asp,q.y)*(asp<1.?2.1:1.5);
    float sea=.5-.5*fwdA.z/(upA.z*tanA.y);                     // where the full pool meets the far wall
    float fill=clamp(wave/.56,0.,1.),climb=mix(fill,fill*fill,.35);
    float chop=smoothstep(0.,.12,fill);                        // the surface gets livelier as it climbs
    float roll=(.022*sin(p.x*2.1+t*1.1)+.014*sin(p.x*5.3-t*1.7)+.05*(vn(vec2(p.x*1.5-t*.25,t*.35))-.5))*chop;
    float front=mix(sea,1.12,climb)+roll,back=mix(-.75,1.3,smoothstep(.56,1.,wave));
    float x=p.x*1.35,drip=pow(vn(vec2(x*1.7,3.)),3.)*.34+pow(vn(vec2(x*4.1,9.)),5.)*.3;
    float top=front-q.y,bot=q.y-(back+roll*.8-drip*smoothstep(.5,.66,wave)),d=min(top,bot);
    if(bot<0.){c=room(viewB,posB,rightB,upB,fwdB,tanB,poolB,ripB,showB,q);c*=.62+.38*smoothstep(0.,.14,-bot);}
    else{
      // the mirror of the pool thickens into solid chrome from the waterline down
      float body=smoothstep(0.,1.,(fill*1.9-(front-q.y)*.9-.1)/.55);
      if(top<0.||body<1.)c=room(viewA,posA,rightA,upA,fwdA,tanA,poolA,1.-ripB,showA,q);
      if(top<0.)c*=mix(1.,.7+.3*smoothstep(0.,.09,-top),chop);
      else{vec2 gr=vec2(dFdx(d),dFdy(d))*res.y;float rim=pow(1.-smoothstep(0.,mix(.02,.085,chop),d),1.6);
        vec3 m=sheet(q,p+vec2(0,-wave*1.5),rim,-normalize(gr+1e-5));
        c=mix(body<1.?c:m,m,max(body,rim*chop));c=mix(vec3(.02,.04,.08),c,mix(1.,smoothstep(0.,1.5/res.y,d),chop));}
    }
  }
  c*=1.+beat*.55*smoothstep(.25,1.,dot(c,vec3(.3,.5,.3)));vec2 v=q-.5;c*=1.-dot(v,v)*.45;c=tone(c);float lum=dot(c,vec3(.3,.6,.1));float gr=h1(floor(q*res/max(1.,res.y/1000.))+floor(fract(t*.37)*24.)*17.)-.5;c+=gr*(.03*(1.-abs(lum*2.-.8))+.006)*(1.-calm*.5);c=mix(c,vec3(lum),.05);o=vec4(c,1);
}`;

export const padV = `out vec2 uv;uniform vec3 pos,right,up,fwd,at;uniform vec2 tan_;uniform vec4 box;
void main(){int k=gl_VertexID%6;vec2 c=vec2(k==1||k==2||k==4?1:0,k==2||k==4||k==5?1:0);uv=c;vec2 o=mix(box.xy,box.zw,c);vec3 p=at+right*o.x+up*o.y-pos;float z=dot(p,fwd);gl_Position=vec4(dot(p,right)/tan_.x,dot(p,up)/tan_.y,0,z);}`;
export const padF = `in vec2 uv;uniform sampler2D pic;uniform float fade;out vec4 o;void main(){o=texture(pic,uv)*fade;}`;
