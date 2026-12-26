// WebGL2 sky: nebula, stars, folder clouds, light-beam links, lit 3D planets, a black hole, the sun and bloom.
// main.ts decides positions and colours; this file only draws. Labels stay on the 2D canvas above.
// All colours are premultiplied: alpha 0 = pure light (dark themes), alpha > 0 covers what is behind.
import { Arbor, SEG_STRIDE, BEAD_STRIDE } from "./arbor";
export type RGB = number[];
export const ROCK = 0, PLANET = 1, STAR = 2, HOLE = 3, SUN = 4, NEURON = 5;

export interface GlBody { x: number; y: number; r: number; depth: number; kind: number; seed: number; col: RGB; alpha: number; halo: number; ring: boolean; /** neurons: 0 at rest, 1 when firing */ act?: number; /** planets: which surface, 0 to 7 */ style?: number; light: [number, number, number] }
export interface GlLink { p: [number, number, number, number, number, number]; c1: RGB; c2: RGB; width: number; alpha: number; phase: number; pulse: number }
export interface GlCloud { x: number; y: number; r: number; col: RGB; alpha: number; seed: number }
export interface GlSpark { x: number; y: number; r: number; col: RGB; alpha: number }
export interface GlOrbit { x: number; y: number; rx: number; ry: number; col: RGB; alpha: number }
/** One cell or one axon: its colours, brightness, and the signal running through it. */
export interface GlNerve { c1: RGB; c2: RGB; alpha: number; axon: boolean; /** where the signal is, 0 to 1 */ at: number; power: number; back: boolean }
/** The brain's camera; `grow` runs from 0 to 1 while the branches push out of the cells. */
export interface GlBrain { yaw: number; pitch: number; scale: number; cx: number; cy: number; grow: number; sway: number; nerves: GlNerve[] }
export interface GlFrame {
  brain?: GlBrain;
  w: number; h: number; dpr: number; time: number; zoom: number; panX: number; panY: number; theme: string; bg: RGB; star: RGB; stars: boolean; light: boolean; sun: [RGB, RGB]; motion: boolean;
  bodies: GlBody[]; links: GlLink[]; clouds: GlCloud[]; sparks: GlSpark[]; orbits: GlOrbit[];
}
export interface GlSky { render(f: GlFrame): void; /** New branches (only when the vault changes). */ setArbor(a: Arbor): void; readonly lost: boolean; quality: number }

/** Three nebula colours and a strength per theme. */
const NEBULA: Record<string, [RGB, RGB, RGB, number]> = {
  space: [[86, 52, 200], [24, 74, 190], [196, 56, 150], 0.62], aurora: [[20, 170, 120], [20, 90, 170], [110, 220, 120], 0.5],
  solar: [[210, 96, 24], [130, 34, 26], [240, 170, 60], 0.46], ink: [[40, 70, 220], [14, 24, 110], [120, 150, 255], 0.4], paper: [[232, 178, 112], [150, 180, 200], [222, 140, 120], 0.5],
};

const NOISE = `
float hash(vec3 p){ p=fract(p*.3183099+vec3(.71,.113,.419)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+7.1; a*=.5; } return s/.9375; }`;
const HEAD = `#version 300 es
precision highp float; precision highp int;
`;
const FULL_VS = HEAD + `out vec2 uv; void main(){ uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(uv*2.-1.,0,1); }`;
/** Emission: light on dark themes, tinted ink on light ones. */
const GLOW = `uniform float uLight; vec4 glow(vec3 c,float i){ return uLight>.5 ? vec4(c*i*.6,i*.6) : vec4(c*i,0.); }`;

const NEBULA_FS = HEAD + NOISE + `
in vec2 uv; out vec4 o; uniform vec3 a,b,c; uniform float seed;
void main(){
  vec3 p=vec3(uv*vec2(3.4,2.6),seed);
  float q=fbm(p*1.1), r=fbm(p*1.3+vec3(q*2.4,3.,q)); float d=fbm(p+vec3(r*2.6,q*2.2,r));
  float band=exp(-pow((uv.y-.5+(uv.x-.5)*.55+(q-.5)*.5)*2.6,2.));
  float dens=smoothstep(.34,.86,d)*(.35+.95*band); float dust=smoothstep(.42,.72,fbm(p*2.3+9.));
  vec3 col=mix(b,a,smoothstep(.3,.7,r)); col=mix(col,c,smoothstep(.56,.82,q)*.75);
  float fine=fbm(p*6.+r*3.); o=vec4(col*dens*(1.-.62*dust*band)*(.72+.56*fine),dens);
}`;
const SKY_FS = HEAD + `
in vec2 uv; out vec4 o; uniform sampler2D neb; uniform vec2 res,pan; uniform vec3 bg,star; uniform float time,zoom,amount,uLight,uStars,scale;
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 layer(vec2 p,float cell,float size,float dens){
  vec2 id=floor(p/cell),f=fract(p/cell); float k=h2(id); if(k>dens) return vec3(0);
  vec2 c=.2+.6*vec2(h2(id+7.3),h2(id+19.1)); float d=length(f-c)*cell; float m=pow(h2(id+3.7),5.);
  float tw=.7+.3*sin(time*(1.+3.*h2(id+1.1))+k*90.); vec3 tint=mix(vec3(1.,.78,.6),vec3(.72,.84,1.),h2(id+5.5));
  return mix(star,tint,.55)*(exp(-d*d/(size*size))*(.35+1.1*m)+m*.16*exp(-d/(size*3.2)))*tw;
}
void main(){
  vec2 px=vec2(uv.x,1.-uv.y)*res; vec2 c=(px-res*.5-pan*.22)/(max(res.x,res.y*1.3)*(1.02+zoom*.13))+.5;
  vec4 n=texture(neb,c); vec3 col;
  if(uLight>.5){ col=mix(bg,n.rgb/max(n.a,.05),clamp(n.a*amount*.42,0.,1.)); col*=.985+.03*h2(floor(px*1.5)); }
  else { col=bg+n.rgb*amount;
    if(uStars>.5){
      col+=layer(px-pan*.05,34.,.62,.5)*.5+layer(px-pan*.12+91.,82.,.85,.42)*.8+layer(px-pan*.24+417.,210.,1.25,.34)*1.15;
      float slot=floor(time/11.),ft=fract(time/11.)*9.; if(ft<1.&&slot>0.){ // a rare shooting star
        vec2 s=vec2(h2(vec2(slot,2.)),h2(vec2(slot,5.))*.5)*res, dir=normalize(vec2(h2(vec2(slot,8.))-.5,.35)); vec2 q=px-(s+dir*ft*560.);
        float al=dot(q,dir),pe=abs(dot(q,vec2(-dir.y,dir.x))); if(al<0.) col+=star*exp(al/70.)*exp(-pe*pe*1.1)*sin(ft*3.1416)*1.1; }
    } }
  o=vec4(col,1);
}`;

// instanced quad: iPos = centre, half size (px)
const QUAD_VS = (attrs: string, pass: string, outs: string) => HEAD + `uniform vec2 res; layout(location=0) in vec4 iPos; ${attrs} ${outs} out vec2 v;
void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; v=q; ${pass} vec2 p=iPos.xy+q*iPos.zw; gl_Position=vec4(p.x/res.x*2.-1.,1.-p.y/res.y*2.,0,1); }`;
const SPOT_VS = QUAD_VS(`layout(location=1) in vec4 iCol; layout(location=2) in vec4 iP;`, `col=iCol; pr=iP;`, `flat out vec4 col; flat out vec4 pr;`);
const SPOT_FS = HEAD + NOISE + GLOW + `
in vec2 v; flat in vec4 col; flat in vec4 pr; out vec4 o; uniform float time;
void main(){ float r=length(v); if(r>1.) discard;
  if(pr.y>1.5){ float f=length(v*pr.zw/(pr.zw-3.)); float d=abs(f-1.)/fwidth(f); o=glow(col.rgb,col.a*exp(-d*d*1.4)*(.45+.55*smoothstep(-1.,1.,v.y))); return; } // orbit
  float g=(1.-r*r); g*=g;
  if(pr.y>.5) g*=smoothstep(.22,.8,fbm(vec3(v*1.7+fbm(vec3(v*2.2,pr.x+time*.012))*1.1,pr.x*40.))); // folder cloud
  o=glow(col.rgb,g*col.a); }`;

const SEG = 26;
const LINK_VS = HEAD + `uniform vec2 res; layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c1; layout(location=3) in vec4 c2; layout(location=4) in vec2 ph;
out float t; out float side; out vec4 col; flat out vec2 pu; flat out float len;
void main(){ t=float(gl_VertexID>>1)/${SEG}.; side=float(gl_VertexID&1)*2.-1.; vec2 p0=a.xy,c=a.zw,p1=b.xy; float u=1.-t;
  vec2 p=u*u*p0+2.*u*t*c+t*t*p1; vec2 d=2.*u*(c-p0)+2.*t*(p1-c); d=normalize(d+vec2(1e-4)); p+=vec2(-d.y,d.x)*side*b.z*4.; len=length(p1-p0)+1.;
  col=vec4(mix(c1.rgb,c2.rgb,t),b.w); pu=ph; gl_Position=vec4(p.x/res.x*2.-1.,1.-p.y/res.y*2.,0,1); }`;
const LINK_FS = HEAD + GLOW + `
in float t; in float side; in vec4 col; flat in vec2 pu; flat in float len; out vec4 o;
void main(){ float s=side*4.; float line=exp(-s*s*1.6)+.2*exp(-s*s*.22); float d=(pu.x*1.16-t)*len; // pixels behind the pulse
  float pulse=d>0. ? exp(-d/34.) : exp(-d*d/8.); pulse*=pu.y*exp(-s*s*.5)*smoothstep(0.,.06,t)*smoothstep(1.,.94,t);
  vec4 g=glow(col.rgb,line*col.a); vec4 p=glow(mix(col.rgb,vec3(1),uLight>.5?0.:.55),pulse); o=g+p; }`;

const BRAIN_GLSL = `uniform vec2 res; uniform vec4 cam; uniform vec4 uC; uniform float time,sway; uniform sampler2D st; // cam: cos, sin of yaw and pitch; uC: centre, scale, grow
float Z(float d,float a){ return a<.6?.75-d*.125:-d*.5; } // dimmed cells go behind the ones in focus
vec4 S(float o,int k){ int i=int(o+.5)*4+k; return texelFetch(st,ivec2(i%1024,i/1024),0); }
vec4 turn(vec3 p,float u,float ax){ p+=sway*(ax>.5?u*(1.-u)*4.:u)*.007*vec3(sin(time*.9+p.y*9.),sin(time*.7+p.z*8.+2.),sin(time*.8+p.x*9.+4.));
  float x=p.x*cam.x+p.z*cam.y,z=-p.x*cam.y+p.z*cam.x,y=p.y*cam.z-z*cam.w,d=p.y*cam.w+z*cam.z,k=3.4/(3.4-d); return vec4(uC.xy+vec2(x,y)*k*uC.z,d,k*uC.z); }
float fire(float u,vec4 sg){ float q=sg.z>.5?1.-u:u; if(sg.y>.5){ float b=sg.x*1.12-q; return sg.w*(b>0.?exp(-b*9.):exp(-b*b*900.)); } float b=sg.x-q; return sg.w*(.22+exp(-b*b*(b>0.?14.:120.))); }`;
const NERVE_VS = HEAD + `layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; ${BRAIN_GLSL}
out float side; out vec4 col; out float sig; out float far; out float along; flat out float own; flat out float wide;
void main(){ float t=float(gl_VertexID>>1); side=float(gl_VertexID&1)*2.-1.; vec4 s0=S(c.x,0),s1=S(c.x,1),sg=S(c.x,2); vec4 p0=turn(a.xyz,c.y,sg.y),p1=turn(b.xyz,c.z,sg.y); float u=mix(c.y,c.z,t);
  vec2 d=p1.xy-p0.xy; float L=length(d); d=L>1e-3?d/L:vec2(1,0); vec4 p=t<.5?p0:p1; float r=mix(a.w,b.w,t)*p.w; float g=sg.y>.5?min(u,1.-u)*2.:u; r*=smoothstep(uC.w*1.25,uC.w*1.25-.25,g); wide=max(a.w,b.w)*p.w;
  along=dot(mix(a.xyz,b.xyz,t),vec3(61.,47.,53.)); own=c.x; float w=max(r,.62); sig=fire(u,sg); w*=1.+.35*min(sig,1.); vec2 q=p.xy+d*(t*2.-1.)*min(w*.45,2.)+vec2(-d.y,d.x)*side*(w+.8); side*=(w+.8)/w;
  float fog=mix(.2,1.,smoothstep(-1.,.75,p.z)); col=vec4(mix(s0.rgb,s1.rgb,sg.y>.5?u:0.),s0.a*clamp(r/.62,0.,1.)*mix(fog,1.,smoothstep(.5,1.4,r))); far=mix(1.,fog,smoothstep(.5,1.4,r)); gl_Position=vec4(q.x/res.x*2.-1.,1.-q.y/res.y*2.,Z(p.z,s0.a),1); }`;
const NERVE_FS = HEAD + NOISE + GLOW + `
in float side; in vec4 col; in float sig; in float far; in float along; flat in float own; flat in float wide; out vec4 o;
void main(){ float s=abs(side),px=fwidth(side); float cover=1.-smoothstep(1.-px,1.+px*.35,s); if(cover<.3||col.a<.012) discard; float z=sqrt(max(0.,1.-min(s,1.)*min(s,1.))); vec3 c=col.rgb;
  float up=side*.5+.5,big=smoothstep(2.,9.,wide); float skin=big>.01?mix(.5,.65*noise(vec3(along*.9,side*2.2,own))+.35*noise(vec3(along*2.8,side*6.,own+5.)),big):.5; // a wet membrane: lit edge, mottled skin, a soft shine
  vec3 b=c*(.12+.52*z+.2*up)*(.5+skin)+mix(c,vec3(1),.4)*(pow(1.-z,1.7)*.5+pow(max(0.,1.-abs(side-.35)*2.6),3.)*.2*big*(.4+skin)); if(uLight>.5) b=c*(.62+.42*z); b=mix(uLight>.5?vec3(.9,.87,.81):c*.05+vec3(.008,.009,.02),b,far);
  vec4 g=glow(mix(c,vec3(1.,.96,.86),.5+.3*min(sig,1.)),min(sig,1.5)*(.55+.9*z)*cover*min(col.a*1.6,1.)); o=vec4(b*cover,cover)*col.a+g; }`;
const BEAD_VS = HEAD + `layout(location=0) in vec4 a; layout(location=1) in vec4 c; ${BRAIN_GLSL}
out vec2 v; flat out vec4 col; flat out float sig; flat out float lev;
void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vec4 s0=S(c.x,0),s1=S(c.x,1),sg=S(c.x,2); vec4 p=turn(a.xyz,c.y,sg.y); float g=sg.y>.5?min(c.y,1.-c.y)*2.:c.y; float r=a.w*p.w*smoothstep(uC.w*1.25-.1,uC.w*1.25-.3,g); sig=fire(c.y,sg); lev=c.z;
  float w=max(r*(1.+.45*min(sig,1.)),.75); v=q*2.6; float fog=mix(.22,1.,smoothstep(-1.,.75,p.z)); col=vec4(mix(s0.rgb,s1.rgb,sg.y>.5?c.y:0.),s0.a*fog*clamp(r/.75,0.,1.)); vec2 at=p.xy+q*w*2.6; gl_Position=vec4(at.x/res.x*2.-1.,1.-at.y/res.y*2.,Z(p.z,s0.a)-.002,1); }`;
const BEAD_FS = HEAD + GLOW + `
in vec2 v; flat in vec4 col; flat in float sig; flat in float lev; out vec4 o;
void main(){ float r=length(v); if(r>2.6) discard; float px=fwidth(r),m=1.-smoothstep(1.-px,1.+px*.4,r); float z=sqrt(max(0.,1.-min(r,1.)*min(r,1.))); vec3 c=col.rgb,hot=mix(c,vec3(1.,.96,.88),.55);
  vec3 b=c*(.3+.55*z)+hot*(exp(-dot(v+vec2(.3,.34),v+vec2(.3,.34))*4.)*.6+pow(1.-z,3.)*.3); if(uLight>.5) b=c*(.6+.5*z); float h=max(0.,1.-r/2.6); h=h*h*h;
  o=(vec4(b*m,m)+glow(hot,h*(lev<1.5?.3:.2)*(1.-m)+min(sig,1.5)*(m*.7+h*.9)))*col.a; }`;

const BODY_VS = QUAD_VS(`layout(location=1) in vec4 iCol; layout(location=2) in vec4 iP; layout(location=3) in vec4 iL;`,
  `v=q*iL.w; col=iCol; pr=iP; L=normalize(iL.xyz); ext=iL.w; rad=iPos.z/iL.w;`, `flat out vec4 col; flat out vec4 pr; flat out vec3 L; flat out float ext; flat out float rad;`).replace("iPos.zw; gl_Position", "iPos.zz; gl_Position").replace(",0,1); }", ",iPos.w,1); }");
const BODY_FS = HEAD + NOISE + GLOW + `
in vec2 v; flat in vec4 col; flat in vec4 pr; flat in vec3 L; flat in float ext; flat in float rad; out vec4 o;
uniform float time; uniform vec3 sunA,sunB; uniform sampler2D sky; uniform vec2 fb;
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
vec4 over(vec4 a,vec4 b){ return a+b*(1.-a.a); }
void main(){
  float kind=pr.x,seed=pr.y,halo=pr.z; float r=length(v); float edge=max(0.,1.-r/ext); vec3 c=col.rgb; float px=1./rad; float mask=1.-smoothstep(1.-px,1.+px*.5,r);
  vec3 n=vec3(v,sqrt(max(0.,1.-r*r))); vec4 res=vec4(0);
  if(kind>4.5){ // ---- a neuron: soft cell body, nucleus, branching dendrites
    float act=pr.w; float wob=1.+.2*(noise(vec3(v*1.3,seed*25.))-.5)+.1*(noise(vec3(v*3.1,seed*11.+time*.05))-.5); float q=r/wob; float cell=1.-smoothstep(1.-px*1.2,1.+px*1.2,q); vec3 m=vec3(v/wob,sqrt(max(0.,1.-q*q)));
    float d=dot(m,L),li=smoothstep(-.5,1.,d),fr=pow(1.-max(m.z,0.),2.4),skin=fbm(m*3.4+seed*30.),fine=fbm(m*9.+seed*17.+time*.05); // a wet, uneven membrane with a glowing nucleus inside
    vec2 nc=vec2(.14*sin(seed*40.),.12*cos(seed*31.)); float nd=length(v-nc),nuc=smoothstep(.5,.3,nd),ringN=exp(-pow((nd-.42)/.05,2.)),core=exp(-dot(v-nc-.07,v-nc-.07)*70.);
    vec3 warm=mix(c,vec3(1.,.95,.85),.35+.45*act); vec3 s3=c*(.13+.55*li)*(.55+.75*skin)*(.8+.4*fine)+mix(c,vec3(1),.4)*fr*(.4+.55*li); s3=mix(s3,warm*(.4+.3*fine),nuc*.6)+warm*(ringN*.22+core*.8)+warm*act*(.25+.75*nuc);
    s3+=vec3(1.,.97,.92)*pow(max(0.,dot(reflect(-L,m),vec3(0,0,1))),22.)*.4; if(uLight>.5) s3=mix(c*1.15,vec3(1),.3*li)*(.75+.35*skin)*(1.-.4*nuc);
    res=over(vec4(s3*cell,cell),glow(mix(c,warm,act*.8+.1),(pow(edge,3.6)*(.2+.26*halo+1.1*act))*(1.-cell)));
    o=res*col.a; return;
  }
  if(kind>3.5){ // ---- the sun
    vec3 q=n; q.xz=rot(time*.05)*q.xz; float g=fbm(q*4.+time*.06),f=fbm(q*9.-time*.09); float cell=smoothstep(.25,.8,g*.6+f*.5);
    vec3 s=mix(sunB*vec3(.92,.62,.42),mix(sunB,sunA,.62),cell)*(.5+.5*n.z)+sunB*pow(1.-n.z,2.5)*.55;
    vec2 d=v/max(r,.001); float ray=fbm(vec3(d*2.3,time*.07-r*.35)),fine=fbm(vec3(d*6.,r*.8-time*.12));
    float cor=pow(edge,3.2)*(.3+.95*ray)+.6*exp(-max(r-1.,0.)*3.6)*(.55+.9*fine);
    res=over(vec4(s*mask,mask),glow(mix(sunB,sunA,exp(-max(r-1.,0.)*2.2)*.7),cor*(1.-mask)*(uLight>.5?.8:.85)));
    o=res*col.a; return;
  }
  if(kind>2.5){ // ---- black hole: bends the sky behind it
    float H=.92; vec2 dir=v/max(r,.001); float bend=.95/max(r,.4)*smoothstep(ext*.62,.9,r); vec2 at=(gl_FragCoord.xy+vec2(-dir.x,dir.y)*bend*rad*1.5)/fb;
    float cover=smoothstep(2.5,1.3,r); vec3 back=texture(sky,at).rgb*mix(.75,1.,smoothstep(1.,1.6,r)); res=vec4(back*cover,cover);
    res=over(vec4(vec3(0),1.-smoothstep(H-px,H+px,r)),res);
    vec2 w=rot(-.32)*v; vec3 N=normalize(vec3(0.,.955,.3)); float z=-(N.y*w.y)/N.z; vec3 P=vec3(w,z); float rho=length(P); float ang=atan(z,w.x); // accretion disk
    float sp=time*1.9/pow(max(rho,1.),1.4); float sw=.4+.9*fbm(vec3(cos(ang+sp)*2.4,sin(ang+sp)*2.4,rho*3.2+seed*9.)); float beam=1.+.65*w.x/max(rho,.01);
    float disk=smoothstep(1.32,1.5,rho)*pow(max(0.,1.-(rho-1.35)/2.25),1.6)*sw*beam*1.9; if(z<0.&&r<H) disk=0.;
    float a2=atan(w.y,w.x); float s2=.55+.75*fbm(vec3(cos(a2-time*.5)*2.5,sin(a2-time*.5)*2.5,r*5.)); float arc=exp(-pow((r-1.2)/.12,2.))*s2*(1.+.55*w.x/max(r,.01))*.95; if(r<H) arc=0.;
    float photon=exp(-pow((r-1.)/.035,2.))*1.1*step(H,r); float hot=exp(-(rho-1.3)*1.5);
    vec3 warm=mix(mix(vec3(1.,.42,.12),c,.45),vec3(1.,.93,.82),clamp(hot,0.,1.)); vec4 d1=glow(warm,disk); if(uLight<.5) d1.a=clamp(disk*.55,0.,.85); d1.a=min(d1.a,1.);
    res=over(d1,over(glow(mix(warm,vec3(1.,.9,.75),.5),arc)+glow(vec3(1.,.95,.9),photon),res));
    res+=glow(mix(c,vec3(1.,.6,.3),.3),pow(edge,3.)*.34*halo*step(H,r)*(1.-cover)); o=res*col.a; return;
  }
  // ---- planets, moons, core stars
  float lit=0.; vec4 body=vec4(0);
  if(r<1.+px){
    vec3 q=n; q.xy=rot((seed-.5)*1.1)*q.xy; q.xz=rot(time*(.05+.09*fract(seed*7.3))*(seed>.5?1.:-1.)+seed*40.)*q.xz; vec3 pale=mix(c,vec3(1),.42),deep=c*.26,alb,emi=vec3(0); float spec=0.,style=floor(pr.w*.5+.01);
    if(kind>1.5){ float g=fbm(q*3.4+time*.05+seed*30.); float b=sin(q.y*11.+g*5.)*.5+.5; alb=mix(c*.72,mix(c,vec3(1),.75),b*.45+g*.6); }
    else if(kind<.5){ float h=fbm(q*2.7+seed*31.); float cr=smoothstep(.5,.72,noise(q*5.2+seed*17.))*(1.-smoothstep(.72,.8,noise(q*5.2+seed*17.))); alb=mix(deep,mix(c,vec3(.95),.35),smoothstep(.28,.72,h))*(1.-.42*cr); n=normalize(n+vec3(-dFdx(h),-dFdy(h),0.)*rad*.22); }
    else if(style<.5||(style>4.5&&style<5.5)){ float jungle=step(4.5,style),h=fbm(q*2.1+seed*60.)+.22*fbm(q*7.+seed*20.); float land=smoothstep(.585-.07*jungle,.625-.07*jungle,h); // 0 ocean world, 5 green world
      vec3 sea=mix(mix(c*.2,c*.78,smoothstep(.3,.6,h)),mix(vec3(.01,.09,.16),vec3(.04,.3,.36),smoothstep(.3,.55,h)),jungle); vec3 soil=mix(mix(vec3(.78,.7,.5),c,.25),mix(c*.45,c*1.05,fbm(q*9.+seed*5.)),jungle);
      alb=mix(sea,mix(soil,pale,smoothstep(.7,.9,h)),land); alb=mix(alb,vec3(.94,.97,1.),smoothstep(.8,.9,abs(q.y)+(h-.6)*.35)); spec=1.-land;
      float cl=smoothstep(.56,.8,fbm(q*3.2+vec3(time*.02,0.,seed*9.)+fbm(q*4.)*.9)); alb=mix(alb,vec3(1.),cl*.55); spec*=1.-cl; }
    else if(style<1.5){ float warp=fbm(q*vec3(2.4,5.,2.4)+seed*50.); float f=8.+seed*8.; float b=sin((q.y+(warp-.5)*.3)*f)*.5+.5,det=fbm(vec3(q.x*3.,q.y*16.,q.z*3.)+seed*12.); // 1 banded gas giant
      alb=mix(mix(deep,c,.5),pale,clamp(b*.62+(det-.35)*.8,0.,1.)); vec3 sd=normalize(vec3(.7,.35*(seed-.6)*4.,.6)); float st=length((q-sd)*vec3(1.,1.9,1.)); alb=mix(alb,mix(vec3(1.),c,.4),smoothstep(.34,.2,st)*.7); alb*=1.-.35*smoothstep(.05,0.,abs(st-.34)); }
    else if(style<2.5){ float h=fbm(q*2.6+seed*22.),k=abs(fbm(q*3.3+seed*41.+h*.7)-.5),cr=smoothstep(.055,.0,k),lake=smoothstep(.62,.72,h); // 2 lava world: black crust, burning cracks
      alb=mix(vec3(.07,.05,.055),c*.34,smoothstep(.35,.7,h)); emi=mix(c,vec3(1.,.6,.2),.08+.4*cr*cr)*(cr*1.15+lake*.75)*(.8+.2*sin(time*.8+h*20.)); }
    else if(style<3.5){ float h=fbm(q*2.3+seed*33.),k=min(abs(noise(q*4.2+seed*9.)-.5),abs(noise(q*7.5+seed*19.)-.5)*1.4); alb=mix(mix(c,vec3(1),.72),c*.72,smoothstep(.38,.68,h)); alb=mix(alb,c*.3,smoothstep(.035,.0,k)*.8); spec=.75; } // 3 ice world: pale, cracked, shiny
    else if(style<4.5){ float h=fbm(q*2.1+seed*13.),dune=sin(q.y*26.+fbm(q*3.+seed*5.)*14.)*.5+.5; float cn=noise(q*4.6+seed*17.),cr=smoothstep(.62,.7,cn)*(1.-smoothstep(.74,.8,cn)); alb=mix(c*.5,mix(c,vec3(1.,.92,.72),.45),h*.75+dune*.3)*(1.-.5*cr); } // 4 desert
    else if(style<6.5){ vec2 g=vec2(atan(q.x,q.z)*6.,q.y*11.); vec2 id=floor(g),w=abs(fract(g)-.5); float k=hash(vec3(id,floor(seed*90.))),line=smoothstep(.45,.495,max(w.x,w.y)); float h=fbm(q*3.+seed*8.); // 6 machine world: plates, seams, city lights
      alb=mix(c*.5,mix(c,vec3(.9),.4),k*.6+h*.4); alb*=1.-.6*line; float town=step(.5,noise(q*2.4+seed*4.))*step(.45,hash(vec3(floor(g*3.),3.))); emi=vec3(.75,.93,1.)*(line*step(.6,k)*.5+town*.5*(1.-line)); spec=.5; }
    else { float a=fbm(q*1.7+seed*44.),b=fbm(q*2.1+a*2.6+vec3(time*.012,0.,seed*7.)),e=fbm(q*1.5+b*2.2+3.); alb=mix(mix(c*.45,c,smoothstep(.25,.6,b)),mix(c,vec3(1),.7),smoothstep(.52,.78,e)); alb=mix(alb,c.brg*.8+.1,smoothstep(.55,.8,a)*.35); } // 7 marble swirls
    float d=dot(n,L); lit=smoothstep(-.16,.95,d); float night=uLight>.5?.42:kind>.5?.17:.09; float em=kind>1.5?.3:0.;
    vec3 s=alb*(night+(kind>1.5?.62:1.32)*lit)+alb*em; float fr=pow(1.-max(n.z,0.),2.6); s+=mix(c,vec3(1),.35)*fr*(.12+1.1*lit)*.8; s+=vec3(1.,.95,.85)*spec*pow(max(0.,dot(reflect(-L,n),vec3(0,0,1))),26.)*.8;
    s+=emi*(style>5.5&&style<6.5?1.15-lit:1.)*(uLight>.5?.7:1.); s*=mix(1.,.82,pow(1.-max(n.z,0.),6.)); body=vec4(s*mask,mask);
  }
  float rim=dot(v/max(r,.001),L.xy)*.5+.5; float out1=(1.-mask); float at=exp(-max(r-1.,0.)*(kind<.5?11.:7.))*(.15+.95*rim*rim)*(kind<.5?.35:.75);
  res=over(body,glow(mix(c,vec3(1),.1),(at+pow(edge,3.4)*.5*halo*(kind>1.5?1.7:1.))*out1));
  if(mod(pr.w+.01,2.)>.5){ // rings: a real tilted disc, half behind the planet, with the planet's shadow on it
    vec2 w=rot(.42+seed*.5)*v; vec3 Lr=vec3(rot(.42+seed*.5)*L.xy,L.z); vec3 N=normalize(vec3(0.,.9,.42)); float z=-(N.y*w.y)/N.z; vec3 P=vec3(w,z); float rho=length(P);
    float m=smoothstep(1.36,1.42,rho)*(1.-smoothstep(2.28,2.38,rho)); if(m>0.){ float den=(.32+.75*noise(vec3(rho*15.,seed*20.,1.)))*(1.-.85*smoothstep(.045,.02,abs(rho-1.96)));
      float along=dot(P,Lr); float sh=along<0.?smoothstep(.86,1.04,length(P-Lr*along)):1.; vec3 rc=mix(c,vec3(1.,.95,.88),.45+.3*noise(vec3(rho*7.,3.,seed)))*(.2+.95*sh)*(uLight>.5?.8:1.); float a=m*den*.86; vec4 ring=vec4(rc*a,a);
      res=(r<1.&&z<n.z)?over(res,ring):over(ring,res); } }
  o=res*col.a;
}`;
const DOWN_FS = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D src; uniform vec2 px; uniform float cut;
void main(){ vec3 c=(texture(src,uv+px*vec2(-1,-1)).rgb+texture(src,uv+px*vec2(1,-1)).rgb+texture(src,uv+px*vec2(-1,1)).rgb+texture(src,uv+px).rgb)*.25; c=min(c,vec3(4)); if(cut>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(cut,cut+.55,l); } o=vec4(c,1); }`;
const BLUR_FS = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D src; uniform vec2 px;
void main(){ vec3 c=texture(src,uv).rgb*.227; c+=(texture(src,uv+px*1.385).rgb+texture(src,uv-px*1.385).rgb)*.316; c+=(texture(src,uv+px*3.231).rgb+texture(src,uv-px*3.231).rgb)*.0703; o=vec4(c,1); }`;
const POST_FS = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D src,b1,b2; uniform float uLight,time;
void main(){ vec3 c=texture(src,uv).rgb; vec2 q=uv-.5;
  if(uLight<.5){ c+=texture(b1,uv).rgb*.5+texture(b2,uv).rgb*.6; c/=pow(1.+c*c*c*c,vec3(.25)); c*=1.-.62*pow(length(q*vec2(1.,.9)),2.2); } else c*=1.-.16*dot(q,q);
  c+=(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5)/255.; o=vec4(c,1); }`;

interface Prog { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null }
interface Target { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }
interface Batch { vao: WebGLVertexArrayObject; buf: WebGLBuffer; stride: number; data: Float32Array; n: number }

/** Returns null when WebGL2 is missing or a shader fails: main.ts then keeps the 2D drawing. */
export function createSky(cv: HTMLCanvasElement): GlSky | null {
  const gl = cv.getContext("webgl2", { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const half = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = (vs: string, fs: string): Prog => {
    const p = gl.createProgram()!, a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error([gl.getProgramInfoLog(p), gl.getShaderInfoLog(a), gl.getShaderInfoLog(b)].join("\n"));
    const m = new Map<string, WebGLUniformLocation | null>(); return { p, u: n => { if (!m.has(n)) m.set(n, gl.getUniformLocation(p, n)); return m.get(n)!; } };
  };
  const batch = (sizes: number[]): Batch => { // interleaved per-instance floats
    const vao = gl.createVertexArray()!, buf = gl.createBuffer()!, stride = sizes.reduce((a, b) => a + b, 0); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); let off = 0;
    sizes.forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(i, 1); off += s; });
    gl.bindVertexArray(null); return { vao, buf, stride, data: new Float32Array(stride * 256), n: 0 };
  };
  const push = (b: Batch, ...v: number[]) => { if ((b.n + 1) * b.stride > b.data.length) { const d = new Float32Array(b.data.length * 2); d.set(b.data); b.data = d; } b.data.set(v, b.n++ * b.stride); };
  const flush = (b: Batch, verts: number) => { if (b.n) { gl.bindVertexArray(b.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); gl.bufferData(gl.ARRAY_BUFFER, b.data.subarray(0, b.n * b.stride), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, verts, b.n); } b.n = 0; };
  const target = (w: number, h: number, wrap: number): Target => {
    const tex = gl.createTexture()!, fb = gl.createFramebuffer()!; gl.bindTexture(gl.TEXTURE_2D, tex);
    if (half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { fb, tex, w, h };
  };
  const depthFor = (t: Target) => { const d = gl.createRenderbuffer()!; gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, t.w, t.h); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); return d; };
  const drop = (t?: Target) => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } };

  let P: Record<"neb" | "sky" | "spot" | "link" | "body" | "down" | "blur" | "post" | "nerve" | "bead", Prog>;
  try {
    P = { neb: prog(FULL_VS, NEBULA_FS), sky: prog(FULL_VS, SKY_FS), spot: prog(SPOT_VS, SPOT_FS), link: prog(LINK_VS, LINK_FS), body: prog(BODY_VS, BODY_FS), down: prog(FULL_VS, DOWN_FS), blur: prog(FULL_VS, BLUR_FS), post: prog(FULL_VS, POST_FS), nerve: prog(NERVE_VS, NERVE_FS), bead: prog(BEAD_VS, BEAD_FS) };
  } catch (e) { console.error("3D sky disabled:", e); return null; }
  const spots = batch([4, 4, 4]), links = batch([4, 4, 4, 4, 2]), bodies = batch([4, 4, 4, 4]), empty = gl.createVertexArray()!;
  let neb: Target | undefined, nebKey = "", sky: Target, scene: Target, m1: Target, m2: Target, t1: Target, t2: Target, size = "", lost = false, zbuf: WebGLRenderbuffer | null = null;
  // the neurons' branches: uploaded once, then turned by the graphics card. Their colours and signals live in a small texture
  const still = (sizes: number[]) => { const b = batch(sizes); return { ...b, count: 0 }; }, nerveB = still([4, 4, 4]), beadB = still([4, 4]), stTex = gl.createTexture()!; let stData = new Float32Array(1024 * 4), stRows = 0;
  const upload = (b: typeof nerveB, d: Float32Array, n: number) => { gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); b.count = n; };
  gl.bindTexture(gl.TEXTURE_2D, stTex); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  cv.addEventListener("webglcontextlost", () => { lost = true; });

  const c3 = (c: RGB): [number, number, number] => [c[0] / 255, c[1] / 255, c[2] / 255];
  const use = (p: Prog, to: Target | null) => { gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fb ?? null); gl.viewport(0, 0, to?.w ?? cv.width, to?.h ?? cv.height); };
  const tex = (p: Prog, name: string, unit: number, t: Target) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.uniform1i(p.u(name), unit); };
  const full = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const blur = (a: Target, b: Target) => { for (const [s, d, x, y] of [[a, b, 1 / a.w, 0], [b, a, 0, 1 / a.h]] as const) { use(P.blur, d); tex(P.blur, "src", 0, s); gl.uniform2f(P.blur.u("px"), x, y); full(); } };

  const api = {
    quality: 1, get lost() { return lost; },
    setArbor(a: Arbor) { if (lost) return; upload(nerveB, a.seg, a.seg.length / SEG_STRIDE); upload(beadB, a.bead, a.bead.length / BEAD_STRIDE); },
    render(f: GlFrame) {
      if (lost) return;
      const k = f.dpr * api.quality, w = Math.max(2, Math.round(f.w * k)), h = Math.max(2, Math.round(f.h * k)), light = f.light ? 1 : 0;
      if (size !== w + "x" + h) {
        size = w + "x" + h; cv.width = w; cv.height = h; [sky, scene, m1, m2, t1, t2].forEach(drop); const E = gl.CLAMP_TO_EDGE;
        sky = target(w, h, E); scene = target(w, h, E); if (zbuf) gl.deleteRenderbuffer(zbuf); zbuf = depthFor(scene); const q = (d: number) => [Math.max(1, w / d | 0), Math.max(1, h / d | 0)] as const;
        m1 = target(...q(3), E); m2 = target(...q(3), E); t1 = target(...q(9), E); t2 = target(...q(9), E);
      }
      gl.disable(gl.BLEND); const N = NEBULA[f.theme] ?? NEBULA.space;
      if (nebKey !== f.theme) { // painted once per theme
        nebKey = f.theme; neb ??= target(1280, 960, gl.MIRRORED_REPEAT); use(P.neb, neb); gl.uniform3f(P.neb.u("a"), ...c3(N[0])); gl.uniform3f(P.neb.u("b"), ...c3(N[1])); gl.uniform3f(P.neb.u("c"), ...c3(N[2])); gl.uniform1f(P.neb.u("seed"), f.theme.length * 3.7); full();
      }
      const s = P.sky; use(s, sky); tex(s, "neb", 0, neb!); gl.uniform2f(s.u("res"), f.w, f.h); gl.uniform2f(s.u("pan"), f.panX, f.panY); gl.uniform3f(s.u("bg"), ...c3(f.bg)); gl.uniform3f(s.u("star"), ...c3(f.star));
      gl.uniform1f(s.u("time"), f.time); gl.uniform1f(s.u("zoom"), f.zoom); gl.uniform1f(s.u("amount"), N[3]); gl.uniform1f(s.u("uLight"), light); gl.uniform1f(s.u("uStars"), f.stars ? 1 : 0); full();
      // copy the sky into the scene, then draw everything over it
      use(P.down, scene); tex(P.down, "src", 0, sky); gl.uniform2f(P.down.u("px"), 0, 0); gl.uniform1f(P.down.u("cut"), 0); full();
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const common = (p: Prog) => { use(p, scene); gl.uniform2f(p.u("res"), f.w, f.h); gl.uniform1f(p.u("uLight"), light); gl.uniform1f(p.u("time"), f.time); };
      common(P.spot);
      for (const c of f.clouds) push(spots, c.x, c.y, c.r, c.r * 0.86, ...c3(c.col), c.alpha, c.seed, 1, 0, 0);
      for (const e of f.orbits) push(spots, e.x, e.y, e.rx + 3, e.ry + 3, ...c3(e.col), e.alpha, 0, 2, e.rx + 3, e.ry + 3);
      flush(spots, 4);
      common(P.link); for (const l of f.links) push(links, l.p[0], l.p[1], l.p[2], l.p[3], l.p[4], l.p[5], l.width, l.alpha, ...c3(l.c1), 0, ...c3(l.c2), 0, l.phase, l.pulse); flush(links, (SEG + 1) * 2);
      common(P.spot); for (const q of f.sparks) push(spots, q.x, q.y, q.r, q.r, ...c3(q.col), q.alpha, 0, 0, 0, 0); flush(spots, 4);
      const B = f.brain; if (B && nerveB.count) {
        const rows = Math.ceil(B.nerves.length * 4 / 1024); if (rows * 4096 > stData.length) stData = new Float32Array(rows * 4096);
        B.nerves.forEach((q, i) => stData.set([...c3(q.c1), q.alpha, ...c3(q.c2), 0, q.at, q.axon ? 1 : 0, q.back ? 1 : 0, q.power], i * 16));
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, stTex); if (rows !== stRows) { stRows = rows; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1024, rows, 0, gl.RGBA, gl.FLOAT, stData.subarray(0, rows * 4096)); } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, rows, gl.RGBA, gl.FLOAT, stData.subarray(0, rows * 4096));
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
        for (const [p, b] of [[P.nerve, nerveB], [P.bead, beadB]] as const) {
          common(p); if (p === P.nerve) { gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); } else gl.depthMask(false);
          gl.uniform1i(p.u("st"), 2); gl.uniform4f(p.u("cam"), Math.cos(B.yaw), Math.sin(B.yaw), Math.cos(B.pitch), Math.sin(B.pitch)); gl.uniform4f(p.u("uC"), B.cx, B.cy, B.scale, B.grow); gl.uniform1f(p.u("sway"), B.sway);
          gl.bindVertexArray(b.vao); if (p === P.nerve) { gl.colorMask(false, false, false, false); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.count); gl.colorMask(true, true, true, true); }
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.count);
        }
      }
      common(P.body); tex(P.body, "sky", 1, sky); gl.uniform2f(P.body.u("fb"), w, h); gl.uniform3f(P.body.u("sunA"), ...c3(f.sun[0])); gl.uniform3f(P.body.u("sunB"), ...c3(f.sun[1]));
      for (const b of f.bodies) { const ext = b.kind === NEURON ? 3.4 : b.kind === SUN ? 7 : b.kind === HOLE ? 5 : b.kind === STAR ? 4.6 : b.ring ? 3.8 : 3.4; push(bodies, b.x, b.y, b.r * ext, b.kind === NEURON ? -b.depth * 0.5 : 0, ...c3(b.col), b.alpha, b.kind, b.seed, b.halo, b.kind === NEURON ? b.act ?? 0 : (b.ring ? 1 : 0) + 2 * (b.style ?? 0), ...b.light, ext); }
      flush(bodies, 4); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true);
      if (!light) { // bloom: a tight glow and a wide one
        use(P.down, m1); tex(P.down, "src", 0, scene); gl.uniform2f(P.down.u("px"), 1 / w, 1 / h); gl.uniform1f(P.down.u("cut"), 0.74); full(); blur(m1, m2);
        use(P.down, t1); tex(P.down, "src", 0, m1); gl.uniform2f(P.down.u("px"), 1 / m1.w, 1 / m1.h); gl.uniform1f(P.down.u("cut"), 0); full(); blur(t1, t2); blur(t1, t2);
      }
      const o = P.post; use(o, null); tex(o, "src", 0, scene); tex(o, "b1", 1, m1); tex(o, "b2", 2, t1); gl.uniform1f(o.u("uLight"), light); full();
    },
  };
  return api;
}
