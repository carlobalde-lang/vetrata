// Costanti della stanza (devono coincidere con main.js)
export const ROOM = { winZ: -8.3, winY0: 1.3, winH: 7.0, winW: 3.4, half: 8.0, height: 10.5 };

export const LIGHT = `
#define MAXW 48
uniform float uWinZ; uniform vec3 uRoomMin; uniform vec3 uRoomMax;
uniform int uNW; uniform vec4 uWin[48]; uniform vec2 uSR[20]; // (centro x, larghezza, altezza, base y)
uniform sampler2D uAtlas;
// atlante a griglia 4x5 (celle 768; ogni slot occupa in alto a sinistra una parte uSR della cella) (20 slot: 0-15 finestre a parete, 16-19 tetto); slot 0 = in alto a sinistra
vec2 atlasUV(float slot, vec2 uv){ vec2 sr=uSR[int(slot+0.5)]; return vec2((mod(slot,4.0)+uv.x*sr.x)/4.0,(4.0-floor(slot/4.0)+(1.0-sr.y)+uv.y*sr.y)/5.0); }
uniform int uRoofOn; uniform float uRoofY; uniform vec4 uRoofA; uniform vec4 uRoofB; // A: x0,z0,passoX,passoZ  B: largX,profZ,colonne,righe
uniform vec3 uL;      // direzione di propagazione della luce (verso la stanza)
uniform vec3 uSun;    // colore*intensita
uniform float uBlur;
uniform float uTime;
uniform int uN; uniform vec4 uObjA[24];
uniform int uNB; uniform vec4 uBeamA[24]; uniform vec4 uBeamB[24]; uniform vec4 uBeamC[24]; uniform vec4 uBeamD[24];
float blockedAt(vec3 X){
  float b=0.0;
  for(int i=0;i<24;i++){
    if(i>=uN) break;
    vec4 A=uObjA[i]; vec3 d=X-A.xyz; float s=dot(d,uL); if(s<0.0) continue;
    float rho=length(d-uL*s)/A.w; b=max(b,1.0-smoothstep(0.7,0.95,rho));
  }
  return b;
}
vec3 lightAt(vec3 P, float extraLod){
  vec3 acc=vec3(0.0);
  float t=(P.z-uWinZ)/uL.z;
  if(t>=0.0){
    vec3 Q=P-uL*t;
    float lod=log2(1.0+t*uBlur)+extraLod;
    for(int i=0;i<MAXW;i++){
      if(i>=uNW) break;
      vec4 W=uWin[i]; float v=(Q.y-W.w)/W.z; if(v<0.0||v>1.0) continue;
      float u=(Q.x-(W.x-W.y*0.5))/W.y;
      if(u>=0.0&&u<=1.0){ acc+=textureLod(uAtlas, atlasUV(mod(float(i),16.0),vec2(u,v)), lod).rgb; }
    }
  }
  if(uRoofOn>0 && uL.y<-0.02){ // tetto di vetrate: il sole passa dai pannelli orizzontali
    float tr=(P.y-uRoofY)/uL.y;
    if(tr>0.0){
      vec3 Qr=P-uL*tr; vec2 g=vec2((Qr.x-uRoofA.x)/uRoofA.z,(Qr.z-uRoofA.y)/uRoofA.w); vec2 ci=floor(g);
      if(ci.x>=0.0&&ci.y>=0.0&&ci.x<uRoofB.z&&ci.y<uRoofB.w){
        vec2 uv=vec2((Qr.x-(uRoofA.x+ci.x*uRoofA.z))/uRoofB.x,(Qr.z-(uRoofA.y+ci.y*uRoofA.w))/uRoofB.y);
        if(uv.x>=0.0&&uv.x<=1.0&&uv.y>=0.0&&uv.y<=1.0){ acc+=0.38*textureLod(uAtlas, atlasUV(16.0+mod(ci.y*uRoofB.z+ci.x,4.0),uv), log2(1.0+tr*uBlur)+extraLod).rgb; }
      }
    }
  }
  return acc*uSun*(1.0-0.97*blockedAt(P));
}
float caus(vec2 p,float t){
  float c=0.0;
  for(int i=0;i<3;i++){
    float a=float(i)*2.094+0.7; vec2 d=vec2(cos(a),sin(a));
    p+=0.35*vec2(sin(dot(p,d.yx)*1.9+t*(0.7+float(i)*0.2)), cos(dot(p,d)*1.7-t*0.6));
    c+=1.0-abs(sin(dot(p,d)*3.0+t*0.5));
  }
  c/=3.0; return c*c*c;
}
// raggi secondari emessi dagli oggetti (prisma, lente, sfera, gemma, lastra, acqua)
vec3 beamAt(vec3 X){
  vec3 acc=vec3(0.0);
  for(int i=0;i<24;i++){
    if(i>=uNB) break;
    vec4 A=uBeamA[i]; vec4 B=uBeamB[i]; vec4 C=uBeamC[i];
    vec3 d=X-A.xyz; float s=dot(d,B.xyz); if(s<0.0||s>uBeamD[i].x) continue;
    float rho=length(d-B.xyz*s);
    float r=(B.w>0.0? A.w*abs(1.0-s/B.w) : A.w)+0.05+C.w*s;
    float k=min(8.0,(A.w*A.w)/(r*r));
    float w=1.0-smoothstep(0.55,1.0,rho/r);
    if(B.w<-0.5) w*=0.45+1.1*caus(X.xz*1.3+vec2(float(i)*3.1,0.0),uTime);
    acc+=C.rgb*k*w;
  }
  return acc;
}
`;

export const SURF_VS = `
varying vec3 vW; varying vec3 vN;
void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;

export const SURF_FS = LIGHT + `
varying vec3 vW; varying vec3 vN;
uniform vec3 uAmb; uniform vec3 uCam; uniform vec3 uGlow; uniform vec3 uFl[16];
// luce rimbalzata: il pavimento illuminato (griglia 4x4 calcolata su CPU) tinge pareti e soffitto
vec3 bounce(vec3 P, vec3 N){
  vec3 acc=vec3(0.0); vec2 cs=(uRoomMax.xz-uRoomMin.xz)/4.0;
  for(int i=0;i<16;i++){
    vec2 ij=vec2(mod(float(i),4.0),floor(float(i)/4.0));
    vec3 c=vec3(uRoomMin.x+(ij.x+0.5)*cs.x,0.05,uRoomMin.z+(ij.y+0.5)*cs.y);
    vec3 d=c-P; float l2=dot(d,d); vec3 dn=d*inversesqrt(l2+1e-4);
    acc+=uFl[i]*max(dot(N,dn),0.0)*max(-dn.y,0.0)/(l2+3.0);
  }
  return acc*cs.x*cs.y*0.30/3.14159;
}
float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
void main(){
  vec3 P=vW; vec3 N=normalize(vN);
  vec3 alb;
#ifdef FLOOR
  vec2 g=P.xz*0.5; vec2 id=floor(g); vec2 f=fract(g);
  float tile=h21(id); 
  float seam=smoothstep(0.0,0.03,min(min(f.x,1.0-f.x),min(f.y,1.0-f.y)));
  alb=mix(vec3(0.20,0.19,0.18),vec3(0.36,0.34,0.31),tile*0.8)*mix(0.35,1.0,seam);
  N=vec3(0.0,1.0,0.0);
#else
  vec2 g=vec2(P.x+P.z, P.y)*vec2(0.6,1.2); vec2 id=floor(g+vec2(floor(P.y*1.2)*0.5,0.0)); vec2 f=fract(g);
  float tile=h21(id+vec2(floor(P.y*1.2),0.0));
  float seam=smoothstep(0.0,0.05,min(min(f.x,1.0-f.x),min(f.y,1.0-f.y)));
  alb=mix(vec3(0.30,0.26,0.22),vec3(0.46,0.40,0.34),tile)*mix(0.55,1.0,seam);
#endif
  float ndl=max(dot(N,-uL),0.0); ndl=ndl>0.0?0.28+0.72*ndl:0.0;
  vec3 L=lightAt(P,0.0);
  float ao=1.0;
#ifdef FLOOR
  for(int i=0;i<24;i++){
    if(i>=uN) break;
    vec4 A=uObjA[i];
    float d0=length(P.xz-A.xz)/A.w;
    float rest=1.0-smoothstep(A.w*1.2,A.w*2.6,A.y);
    ao*=1.0-0.5*rest*(1.0-smoothstep(0.2,1.5,d0));
  }
#endif
  vec3 Lb=beamAt(P);
#ifdef FLOOR
  vec3 Bn=vec3(0.0);
#else
  vec3 Bn=bounce(P,N)*1.8;
#endif
  vec3 col=alb*(L*ndl+Lb*1.3+uAmb*ao+Bn);
#ifdef FLOOR
  vec3 V=normalize(P-uCam);
  vec3 R=reflect(V,N);
  float fr=0.05+0.95*pow(1.0-max(dot(N,-V),0.0),4.0);
  if(R.z<-0.001){
    float t=(uWinZ-P.z)/R.z; vec3 Q=P+R*t;
    for(int i=0;i<MAXW;i++){
      if(i>=uNW) break;
      vec4 W=uWin[i]; float v=(Q.y-W.w)/W.z; if(v<=0.0||v>=1.0) continue;
      float u=(Q.x-(W.x-W.y*0.5))/W.y;
      if(u>=0.0&&u<=1.0){ vec3 s=textureLod(uAtlas,atlasUV(mod(float(i),16.0),vec2(u,v)),3.2+t*0.25).rgb; col+=s*uGlow*fr*0.22*smoothstep(0.0,0.5,min(v,1.0-v)); }
    }
  }
  col+=uAmb*fr*0.5;
#endif
  gl_FragColor=vec4(col,1.0);
}`;

export const WIN_VS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `;
export const WIN_FS = `
varying vec2 vUv; uniform sampler2D uAtlas; uniform float uSlot; uniform vec2 uSR[20]; uniform vec3 uGlow; uniform vec3 uAmb; uniform float uSel;
void main(){
  vec2 sr=uSR[int(uSlot+0.5)]; vec4 s=texture2D(uAtlas, vec2((mod(uSlot,4.0)+vUv.x*sr.x)/4.0,(4.0-floor(uSlot/4.0)+(1.0-sr.y)+vUv.y*sr.y)/5.0));
  vec3 glass=s.rgb*uGlow;
  vec3 stone=vec3(0.30,0.27,0.24)*(uAmb*2.0+0.05);
  vec3 c=mix(stone,glass,s.a);
  float e=min(min(vUv.x,1.0-vUv.x)*3.4,min(vUv.y,1.0-vUv.y)*7.0);
  float ol=1.0-smoothstep(0.035,0.085,e); c=mix(c,vec3(1.0,0.82,0.35)*1.4,ol*uSel); // contorno della finestra selezionata nell'atelier
  gl_FragColor=vec4(c,1.0);
}`;

export const SKY_FS = `
varying vec3 vD; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uStars;
float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
void main(){
  vec3 d=normalize(vD); float y=clamp(d.y,-0.2,1.0);
  vec3 c=mix(uHor,uTop,pow(max(y,0.0),0.55));
  c*=mix(0.22,1.0,smoothstep(0.05,0.55,d.y));
  float s=max(dot(d,uSunDir),0.0);
  c+=uSunCol*(pow(s,600.0)*30.0+pow(s,18.0)*0.45);
  if(uStars>0.01){ vec3 q=floor(d*160.0); float r=h(q); c+=vec3(step(0.9965,r))*uStars*smoothstep(0.0,0.3,d.y); }
  gl_FragColor=vec4(c,1.0);
}`;
export const SKY_VS = `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z=gl_Position.w; }`;

export const RAY_VS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
export const RAY_FS = LIGHT + `
varying vec2 vUv; uniform sampler2D tDiffuse; uniform sampler2D tDepth;
uniform mat4 uInvVP; uniform vec3 uCam; uniform int uSteps; uniform float uSigma; uniform float uRays;
float phaseHG(float c){ const float g=0.55; return (1.0-g*g)/pow(1.0+g*g-2.0*g*c,1.5); } // diffusione in avanti (Henyey-Greenstein)
float hh(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
void main(){
  vec4 base=texture2D(tDiffuse,vUv);
  if(uRays<=0.0||uSteps<2){ gl_FragColor=base; return; }
  float dep=texture2D(tDepth,vUv).r;
  vec4 nd=vec4(vUv*2.0-1.0, dep*2.0-1.0, 1.0);
  vec4 w=uInvVP*nd; vec3 P=w.xyz/w.w;
  vec4 nf=uInvVP*vec4(vUv*2.0-1.0,1.0,1.0); vec3 F=nf.xyz/nf.w;
  vec3 dir=normalize((dep>=0.99999?F:P)-uCam);
  float maxD=(dep>=0.99999)?200.0:length(P-uCam);
  // intersezione con il volume della stanza
  vec3 bmin=uRoomMin, bmax=uRoomMax;
  vec3 inv=1.0/dir; vec3 t0=(bmin-uCam)*inv, t1=(bmax-uCam)*inv;
  vec3 tm=min(t0,t1), tM=max(t0,t1);
  float ta=max(max(tm.x,tm.y),max(tm.z,0.0)); float tb=min(min(tM.x,tM.y),min(tM.z,maxD));
  vec3 acc=vec3(0.0);
  if(tb>ta){
    float len=tb-ta; float stp=len/float(uSteps);
    float j=hh(gl_FragCoord.xy+fract(uTime)*17.0);
    float ph=0.75+0.4*phaseHG(dot(-dir,uL)); // piu' luminoso guardando verso la sorgente
    for(int i=0;i<40;i++){
      if(i>=uSteps) break;
      float t=ta+(float(i)+j)*stp; vec3 X=uCam+dir*t;
      float dens=0.55+0.45*sin(X.x*0.9+uTime*0.12)*sin(X.y*1.1-uTime*0.09+X.z*0.7)*sin(X.z*0.8+uTime*0.07);
      dens*=0.8+0.35*sin(X.x*3.3+uTime*0.21)*sin(X.y*2.9-uTime*0.17+X.z*3.7); // pulviscolo fine
      acc+=lightAt(X,1.1)*dens*stp*ph;
    }
  }
  vec3 vb=vec3(0.0);
  if(tb>ta){
    for(int i=0;i<24;i++){
      if(i>=uNB) break;
      vec4 A=uBeamA[i]; vec4 B=uBeamB[i]; vec4 C=uBeamC[i];
      vec3 w0=uCam-A.xyz; float b=dot(dir,B.xyz); float dd=dot(dir,w0); float e=dot(B.xyz,w0);
      float den=1.0-b*b; if(den<1e-3) continue;
      float t=clamp((b*e-dd)/den,ta,tb);
      vec3 Pq=uCam+dir*t; float s=clamp(dot(Pq-A.xyz,B.xyz),0.0,uBeamD[i].x);
      float dist=length(Pq-(A.xyz+B.xyz*s));
      float r=(B.w>0.0? A.w*abs(1.0-s/B.w) : A.w)+0.05+C.w*s;
      float k=min(8.0,(A.w*A.w)/(r*r));
      float q=dist/r;
      vb+=C.rgb*k*exp(-2.4*q*q)*min(4.0,r*1.6/sqrt(den));
    }
  }
  gl_FragColor=vec4(base.rgb+acc*uSigma*uRays+vb*0.22*uRays, base.a);
}`;
