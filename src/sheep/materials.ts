import * as THREE from 'three';
import { image } from '../core/assets';
import { meadowMaterial } from '../meadow/meadow';

/** The wool noise ships as one flat picture of 64 slices and is stacked back up here. */
export async function loadWoolVolume() {
  const n = 64, img = await image('wool.webp'), cv = document.createElement('canvas'); cv.width = cv.height = n * 8;
  const cx = cv.getContext('2d', { willReadFrequently: true })!; cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, n * 8, n * 8).data, d = new Uint8Array(n * n * n * 4);
  for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) { const s = (((z >> 3) * n + y) * n * 8 + (z & 7) * n + x) * 4; d[o] = px[s]; d[o + 1] = px[s + 1]; d[o + 2] = px[s + 2]; d[o + 3] = 255; }
  const t = new THREE.Data3DTexture(d, n, n, n); t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Curly wool, tiling. R height, GB slope, A shade between the locks times fibre tone. Slopes are worked out here from the painted height. */
export async function loadCurls() {
  const img = await image('curls.webp'), n = img.width, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const cx = cv.getContext('2d', { willReadFrequently: true })!; cx.drawImage(img, 0, 0); const s = cx.getImageData(0, 0, n, n).data, d = new Uint8Array(n * n * 4), h = (x: number, y: number) => s[((y & (n - 1)) * n + (x & (n - 1))) * 4];
  for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) { d[o] = s[o]; d[o + 1] = 128 + (h(x + 1, y) - h(x - 1, y)) * 0.9; d[o + 2] = 128 + (h(x, y + 1) - h(x, y - 1)) * 0.9; d[o + 3] = s[o + 1] * (0.72 + (s[o + 2] / 255) * 0.28); }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true;
  return t;
}

export interface FleeceUniforms { uShells: { value: number }; uClip: { value: THREE.DataTexture }; uTone: { value: THREE.Color }; uPale: { value: number }; uWool: { value: THREE.Data3DTexture }; uCurl: { value: THREE.DataTexture }; uRoot: { value: THREE.Vector3 }; uGlow: { value: number } }

const FUR = '.034';                                            // length of the loose fibres over the solid fleece, metres
const VERT = (pars: string, move: string) => /* glsl */`
#include <skinning_pars_vertex>
uniform vec3 uRoot;out vec3 vN;out vec3 vW;out vec3 vLocal;out vec3 vNl;out float vAo;
${pars}
void main(){
  vec3 objectNormal=normal;vec3 transformed;vNl=normal;
  ${move}
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 w=modelMatrix*vec4(transformed,1.);vW=w.xyz;vN=normalize(mat3(modelMatrix)*objectNormal);
  vAo=texture(uTerrainLight,terrainUV(uRoot.xz)).g*groundAt(uRoot.xz).a;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
// Fleece and skin light from Woolgathering by Charlsy Yang (MIT, see src/meadow/LICENSE): soft wrap, warm scatter at the terminator, glowing rim.
const LIT = /* glsl */`
uniform highp sampler3D uWool;uniform sampler2D uCurl;uniform vec3 uTone;uniform float uPale;uniform float uGlow;in vec3 vN;in vec3 vW;in vec3 vLocal;in vec3 vNl;in float vAo;layout(location=0) out vec4 outColor;
vec3 woolLight(vec3 alb,vec3 N,vec3 V,float sun,float shellAo){
  float ndl=dot(N,uSunDir),nv=clamp(dot(N,V),0.,1.),ao=.45+.55*vAo;
  float wrap=clamp((ndl+.35)/1.35,0.,1.),scatter=clamp(wrap-max(ndl,0.),0.,1.),rim=pow(1.-nv,3.),behind=pow(clamp(dot(-V,uSunDir),0.,1.),2.);
  vec3 amb=mix(uGroundBounce*1.1,uSkyAmbient*1.1,N.y*.5+.5)*(.72+.28*smoothstep(.2,.65,vLocal.y));
  vec3 c=alb*(amb*ao*shellAo+uSunColor*sun*wrap*shellAo)+alb*uSunColor*sun*scatter*vec3(.32,.14,.05);
  return c+uSunColor*sun*rim*(.12+behind*.6)*vec3(1.,.84,.62)*shellAo;
}
vec3 hairLight(vec3 alb,vec3 N,vec3 V,float sun,float gloss){
  float ndl=dot(N,uSunDir),wrap=clamp((ndl+.2)/1.2,0.,1.),nv=clamp(dot(N,V),0.,1.),spec=pow(max(dot(N,normalize(uSunDir+V)),0.),mix(28.,160.,gloss))*mix(.10,1.1,gloss);
  vec3 amb=mix(uGroundBounce,uSkyAmbient,N.y*.5+.5);
  return alb*(amb*(.45+.55*vAo)+uSunColor*sun*wrap)+uSunColor*sun*(spec+pow(1.-nv,4.)*.06)+skyColor(reflect(-V,N))*(.012+.35*gloss*pow(1.-nv,3.)+.05*gloss);
}
/** Warm light a sheep gives off for a moment when it is picked: strongest round the outline. */
vec3 glow(vec3 c,vec3 N,vec3 V){float e=1.-clamp(abs(dot(N,V)),0.,1.);return c*mix(vec3(1.),vec3(.86,.62,.30),uGlow)+vec3(1.,.50,.09)*uGlow*(.07+2.4*e*e*e);}
vec3 bump(vec3 n,float hx,float hy){vec3 sx=dFdx(vW),sy=dFdy(vW),a=cross(sy,n),b=cross(n,sx);float det=dot(sx,a);return normalize(abs(det)*n-sign(det)*(hx*a+hy*b));}
/** Curls seen from the side, top and front, blended by the surface direction. Returns height and shade; slope comes back in animal space. */
vec2 curls(vec3 p,vec3 n,float k,out vec3 slope){
  vec3 w=pow(abs(n),vec3(5.));w/=w.x+w.y+w.z;
  vec4 a=texture(uCurl,p.zy*k),b=texture(uCurl,p.xz*k+.37),c=texture(uCurl,p.xy*k+.71);vec2 ga=a.yz-.502,gb=b.yz-.502,gc=c.yz-.502;
  slope=w.x*vec3(0.,ga.y,ga.x)+w.y*vec3(gb.x,0.,gb.y)+w.z*vec3(gc.x,gc.y,0.);
  return a.xw*w.x+b.xw*w.y+c.xw*w.z;
}`;

/**
 * A solid sculpted fleece with thin layers of loose fibre above it. The clip map takes wool away. Where it is gone, the ray carries on
 * down through the missing thickness until it meets standing wool, which gives a real cut wall, or the shorn skin of the body mesh.
 */
export function fleeceMaterial(u: FleeceUniforms) {
  return meadowMaterial(VERT(/* glsl */`in vec3 _root;in float _ao;uniform float uShells;out float vS;out vec2 vF;out float vShade;out vec3 vRoot;`, /* glsl */`
    vS=uShells>1.?1.-float(gl_InstanceID)/(uShells-1.):0.;vF=uv;vShade=_ao;vLocal=position;vRoot=_root;
    transformed=position+normal*vS*${FUR}*smoothstep(1.,.93,uv.y)-vec3(0.,.006*vS*vS,0.);`), LIT + /* glsl */`
    uniform sampler2D uClip;in float vS;in vec2 vF;in float vShade;in vec3 vRoot;
    float wool(vec2 f,float t){return texture(uClip,f).r+(texture(uCurl,f*vec2(5.,4.)).r-.5)*.62*(1.-.35*t)-step(1.,f.y);}
    #define GLOW vec3(.31,.26,.21)                                // light that has bounced about inside the wool
    // Fibres seen from the side: fine strands running outwards from the skin, gathered into staples with a little crimp.
    vec3 staple(float along,float d,float len){
      float w=along+.05*sin(d*len*230.+along*2.)+.10*sin(d*5.+along*.7),a=texture(uCurl,vec2(w*.55,d*.05+.2)).b,b=texture(uCurl,vec2(w*1.5,d*.09+.6)).b,lock=texture(uCurl,vec2(w*.055,d*.02+.4)).r;
      float v=clamp((a-.5)*1.5+(b-.5)*1.3+.62,0.,1.)*mix(.55,1.12,smoothstep(.25,.75,lock));
      return mix(vec3(.50,.42,.32),vec3(.94,.88,.78),v)*mix(1.,.80,d)*uTone;
    }
    float lumps(vec3 p){return texture(uWool,p*2.6+uTone).g*.65+texture(uWool,p*7.3+uTone.zxy).g*.35;}
    void main(){
      vec3 px=dFdx(vLocal),py=dFdy(vLocal),wx=dFdx(vW),wy=dFdy(vW);vec2 fx=dFdx(vF),fy=dFdy(vF);
      vec3 N=normalize(vN),V=normalize(cameraPosition-vW),W=vW;if(!gl_FrontFacing)N=-N;
      vec3 n=texture(uWool,vLocal*2.6+uTone).rgb,n2=texture(uWool,vLocal*7.3+uTone.zxy).rgb;
      float left=wool(vF,0.),deep=0.;vec3 Nw=N;
      if(vS>.01){if(!gl_FrontFacing||left<.5||n.g*.45+n.b*.25+n2.b*.30<.30+vS*.52)discard;}
      else if(left<.5){
        if(!gl_FrontFacing||dot(N,V)<.16)discard;                      // edge-on, the ray would only pick up wool from the far side
        float len=max(distance(vLocal,vRoot),.004),c=max(dot(N,V),.10);
        vec3 a=cross(wy,N),b=cross(N,wx);float det=dot(wx,a);det=abs(det)<1e-12?1e-12:det;
        vec3 gu=(fx.x*a+fy.x*b)/det,gv=(fx.y*a+fy.y*b)/det,d=(N-V/c)*len;             // sideways travel while sinking to the skin
        vec2 df=clamp(vec2(dot(gu,d),dot(gv,d)),-.3,.3);float t0=0.,t1=0.;bool found=false;
        for(int i=1;i<=12;i++){float t=float(i)/12.;if(wool(vF+df*t,t)>.5){t1=t;found=true;break;}t0=t;}
        if(!found)discard;
        for(int i=0;i<4;i++){float m=(t0+t1)*.5;if(wool(vF+df*m,m)>.5)t1=m;else t0=m;}
        deep=t1;if(length(df*deep)>.15)discard;vec2 f=vF+df*deep,e=vec2(.012,.012);
        vec3 toWool=gu*(texture(uClip,f+vec2(e.x,0.)).r-texture(uClip,f-vec2(e.x,0.)).r)+gv*(texture(uClip,f+vec2(0.,e.y)).r-texture(uClip,f-vec2(0.,e.y)).r);
        Nw=normalize(-toWool+N*.35*length(toWool)+N*1e-4);
        W=vW-V*len*deep/c;
        vec3 alb=staple(dot(f,vec2(46.,38.)),deep,len);
        float sun=texture(uTerrainLight,terrainUV(W.xz)).r*sunShadow(W+Nw*.05,.0010);
        outColor=vec4(applyHaze(glow(woolLight(alb,Nw,V,sun*.85,mix(1.,.6,deep))+alb*GLOW*mix(1.,.55,deep),N,V),W,cameraPosition),1.);return;
      }
      // Soft, cloud-like lumps with a loose fibre edge.
      float h0=lumps(vLocal),curl=smoothstep(.25,.75,n.g*.6+n.b*.4);
      vec3 grad=vec3(lumps(vLocal+vec3(.006,0.,0.)),lumps(vLocal+vec3(0.,.006,0.)),lumps(vLocal+vec3(0.,0.,.006)))-h0,Nb=bump(N,dot(grad,px)*2.7,dot(grad,py)*2.7);
      vec3 alb=vec3(.80,.74,.64)*(.88+.16*n.r)*mix(.78,1.,smoothstep(.30,.68,vLocal.y));alb.b*=.95+.05*smoothstep(.30,.68,vLocal.y);alb*=uTone;
      float shellAo=(vS>.01?mix(.62,1.05,vS):mix(.42,.70,curl))*mix(.62,1.12,smoothstep(.35,.85,h0))*mix(1.,vShade,.35);
      float sun=texture(uTerrainLight,terrainUV(vW.xz)).r*sunShadow(vW+N*.05+uSunDir*.05,.0008);
      if(!gl_FrontFacing){                                       // wool on the far side, seen past the animal through a gap
        vec3 a=mix(vec3(.70,.61,.49),vec3(1.,.95,.86),smoothstep(.3,.8,h0))*uTone;outColor=vec4(applyHaze(glow(woolLight(a,Nb,V,sun*.35,.80)+a*GLOW*.8,N,V),vW,cameraPosition),1.);return;
      }
      outColor=vec4(applyHaze(glow(woolLight(alb,Nb,V,sun,shellAo),N,V),vW,cameraPosition),1.);
    }`, u as unknown as Record<string, THREE.IUniform>, { side: THREE.DoubleSide });
}

/** The shorn animal: tight stubble combed into clipper tracks on the trunk, dark or pale hair elsewhere, wet eyes, horn hooves. */
export function bodyMaterial(u: FleeceUniforms) {
  return meadowMaterial(VERT('in vec3 _mask;out vec3 vM;out vec2 vE;out vec3 vC;', 'transformed=position;vLocal=position;vM=_mask;vE=uv;vC=color.rgb;'), LIT + /* glsl */`
    in vec3 vM;in vec2 vE;in vec3 vC;
    void main(){
      vec3 px=dFdx(vLocal),py=dFdy(vLocal);
      vec3 N=normalize(vN),V=normalize(cameraPosition-vW),n1=texture(uWool,vLocal*7.).rgb,n2=texture(uWool,vLocal.yzx*vec3(21.,21.,13.)).rgb,c;
      float sun=texture(uTerrainLight,terrainUV(vW.xz)).r*sunShadow(vW+N*.03+uSunDir*.04,.0008);
      if(vE.x>-5.){                                              // eye: dark amber with a wide pupil
        float r=length(vE),front=step(abs(vE.y),5.);vec3 iris=mix(vec3(.16,.075,.018),vec3(.035,.016,.006),smoothstep(.2,.62,r));
        float pupil=1.-smoothstep(0.,.10,max(abs(vE.x)-.40,abs(vE.y)-.24));c=mix(vec3(.02,.014,.012),mix(iris,vec3(.002),pupil),(1.-smoothstep(.62,.72,r))*front);
        vec3 H=normalize(V+vec3(.25,.75,0.));c=c*(uSkyAmbient+uSunColor*sun*.25)+vec3(.9,.95,1.)*smoothstep(.972,.985,dot(N,H))*.55;
      }else{
        float bare=clamp(vM.z,0.,1.)*(1.-vM.x),hoof=bare*step(vLocal.y,.3);vec3 slope;
        vec3 pale=vec3(.60,.52,.44)*(.45+.55*vM.y);pale=mix(pale,vec3(.55,.33,.30)*.8,bare);pale=mix(pale,vec3(.09,.075,.062),hoof);
        vec2 cu=curls(vLocal,normalize(vNl),7.,slope);                                 // the same curls, cropped short
        float ph=(vLocal.y+vLocal.z*.16+.016*sin(vLocal.z*9.))*42.,ridge=pow(.5+.5*sin(ph),3.),fine=.5+.5*sin(ph*7.);
        vec3 hair=mix(vC*1.5,pale,uPale)*(.75+.5*n2.g);
        vec3 wool=mix(vec3(.74,.62,.51),vec3(.97,.91,.81),smoothstep(.10,.90,cu.y*.38+n1.g*.30+ridge*.50))*mix(vec3(1.),vC*1.25,.5)*uTone;
        vec3 g=slope*.13*vM.x+vec3(0.,cos(ph)*ridge*.20+cos(ph*7.)*.045,0.)*vM.x/(1.+.4*distance(cameraPosition,vW));
        N=bump(N,dot(g,px),dot(g,py));
        c=mix(hairLight(hair,N,V,sun,bare*.3),woolLight(wool,N,V,sun,.80+.30*cu.y),vM.x);
      }
      if(vE.x<=-5.)c=mix(c,dot(c,vec3(.2126,.7152,.0722))*vec3(1.24,1.12,.98),.60*vM.x*(1.-sun*.7));   // less of the green the grass throws up into the shade
      outColor=vec4(applyHaze(glow(c,normalize(vN),V),vW,cameraPosition),1.);
    }`, u as unknown as Record<string, THREE.IUniform>, { vertexColors: true });
}

/** Shadow version of the fleece: clipped areas let the light through to the skin. */
export function fleeceShadow(u: FleeceUniforms) {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'fleeceshadow';
  m.onBeforeCompile = (s) => {
    s.uniforms.uClip = u.uClip;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vF;')
      .replace('#include <begin_vertex>', 'vF=uv;vec3 transformed=vec3(position);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uClip;varying vec2 vF;').replace('#include <map_fragment>', 'if(texture2D(uClip,vF).r<.5)discard;');
  };
  return m;
}
