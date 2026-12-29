// Ruta de Covicen, día y noche: misma escena, mismo tránsito, dos luces.
// Cada cuadro acumula N submuestras (borde, obturador, sol con tamaño, reflejo rugoso, niebla).
import { crearArboles } from './arboles.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import * as LUZ from './luces.glsl.js';
import { CONFIG, ENCUADRE } from './config.js';

const q = new URLSearchParams(location.search);
const MODO = q.get('modo'), NOCHE = MODO === 'noche', W = +q.get('W'), H = +q.get('H'), N = +q.get('N');
const C = CONFIG[MODO], E = ENCUADRE[q.get('enc')];
const [c0, c1] = q.get('cuadros').split('-').map(Number);
export const T = 16, FPS = 30, V = 15, P = 240, XM = LUZ.XM, XP = LUZ.XP;

// ---------- semilla ----------
let sem = 7; const rnd = () => { sem = (sem * 1664525 + 1013904223) >>> 0; return sem / 4294967296; };
const mod = (a, n) => ((a % n) + n) % n;

const r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
r.setSize(W, H); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.info.autoReset = false;
document.body.append(r.domElement);
const gl = r.getContext();
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(new THREE.Color(...C.niebla), C.densidad);

// ---------- luces compartidas ----------
const U = {
  uNoche: { value: NOCHE ? 1 : 0 }, uAvance: { value: 0 }, uCab: { value: new THREE.Vector4(2.2, 11, C.cabezal, 0) },
  uColCab: { value: new THREE.Color(1, .83, .62) }, uNV: { value: 0 }, uFaro: { value: C.faro }, uCola: { value: C.cola },
  uVA: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) }, uVB: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) },
  uCam: { value: new THREE.Vector4() }, uSem: { value: new THREE.Vector4() }, uTiempo: { value: 0 },
  tRef: { value: null }, tRefD: { value: null }, uRefVP: { value: new THREE.Matrix4() }, uRefCam: { value: new THREE.Vector4() },
  uMojado: { value: C.mojado }, uRes: { value: new THREE.Vector2(W, H) }, uLejos: { value: 6000 },
};
THREE.ShaderChunk.lights_pars_begin = LUZ.pars + '\n' + THREE.ShaderChunk.lights_pars_begin;
THREE.ShaderChunk.lights_fragment_begin += LUZ.cuerpo;
const parchados = new Set();
function parchar(m, extra, clave = '') {
  if (parchados.has(m)) return m; parchados.add(m);
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); extra?.(s); };
  m.customProgramCacheKey = () => 'covi' + clave; return m;
}

// ---------- cargas ----------
const ktx = new KTX2Loader().setTranscoderPath('/node_modules/three/examples/jsm/libs/basis/').detectSupport(r);
const gltf = new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
const cargar = async (n) => { const g = (await gltf.loadAsync(`/assets/mod/${n}.glb`)).scene; g.updateMatrixWorld(true); return g; };
const tl = new THREE.TextureLoader();
const tex = async (n, srgb) => { const t = await tl.loadAsync(`/assets/tex/${n}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const juego = async (n) => { const [d, nn, ro] = await Promise.all([tex(n + '_diff', true), tex(n + '_nor_gl'), tex(n + '_rough')]); return { d, n: nn, r: ro }; };

const nombres = ['family-sedan.2', 'pickup-truck.1', 'suv.1', 'hatchback.1', 'estate-car.1', 'family-sedan.1', 'pickup-truck', 'semi-truck', 'suv', 'hatchback', 'estate-car', 'highway-street-light', 'guardrail-section', 'grain-silos.1', 'power-pylon.1', 'meadow-grass-patch', 'meadow-grass-patch.1', 'meadow-grass-patch.2', 'grass-clump', 'wheat-patch.2'];
const M = {};
const [asf, pasto, ripio, horm] = (await Promise.all([juego('asphalt_02'), juego('sparse_grass'), juego('gravel_floor'), juego('concrete_wall_006'), ...nombres.map(async (n) => { M[n] = await cargar(n); })]));

// ---------- cielo ----------
const hdr = await new RGBELoader().setDataType(THREE.HalfFloatType).loadAsync(`/assets/hdr/${C.cielo}.hdr`);
hdr.mapping = THREE.EquirectangularReflectionMapping; hdr.minFilter = THREE.LinearFilter; hdr.generateMipmaps = false;
{ // el sol/luna sale del cielo: lo pone una luz con tamaño, si no la escena queda iluminada dos veces
  const tope = THREE.DataUtils.toHalfFloat(C.tope), d = hdr.image.data; for (let i = 0; i < d.length; i++) if (d[i] > tope) d[i] = tope;
}
const pm = new THREE.PMREMGenerator(r); const env = pm.fromEquirectangular(hdr).texture;
scene.environment = env; scene.environmentIntensity = C.ambiente; scene.environmentRotation.y = C.giro;
const domo = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 32), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { t: { value: hdr }, g: { value: C.giro }, k: { value: C.cieloK }, nb: { value: new THREE.Color(...C.niebla) }, banda: { value: C.banda }, tinte: { value: new THREE.Color(...C.tinteCielo) }, sat: { value: C.satCielo }, sube: { value: C.sube } },
  vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}',
  fragmentShader: `varying vec3 d;uniform sampler2D t;uniform float g,k,banda,sat,sube;uniform vec3 nb,tinte;
  void main(){vec3 n=normalize(d);float c=cos(g),s=sin(g);n=vec3(c*n.x-s*n.z,n.y,s*n.x+c*n.z);
   float el=asin(clamp(n.y,-1.,1.)); vec2 uv=vec2(atan(n.z,n.x)*.15915494+.5,max(el,.0)*.31830989*sube+.5+.004);
   vec3 col=texture2D(t,uv).rgb*k; float l=dot(col,vec3(.2126,.7152,.0722)); col=max(mix(vec3(l),col,sat),0.)*tinte;
   col=mix(col,nb,exp(-max(el,0.)/banda)); gl_FragColor=vec4(col,1.);}`,
}));
domo.frustumCulled = false; domo.renderOrder = -10; scene.add(domo);

// ---------- sol o luna ----------
const sol = new THREE.DirectionalLight(new THREE.Color(...C.solColor), C.sol); sol.castShadow = true;
sol.shadow.mapSize.set(4096, 4096); Object.assign(sol.shadow.camera, { left: -60, right: 60, top: 130, bottom: -40, near: 1, far: 500 });
sol.shadow.bias = -.0004; sol.shadow.normalBias = .04; scene.add(sol, sol.target);
const dirSol = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - C.solAlt, C.solAz);

// ---------- piso: ruta ----------
const ruido = /* glsl */`
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 az(vec2 p,float s){vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)+s*.61803);a+=dot(a,a.yzx+33.33);return fract((a.xx+a.yz)*a.zy);}
float vn(vec2 p,float per){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 #define HH(o) h21(vec2(i.x+o.x,mod(i.y+o.y,per)))
 return mix(mix(HH(vec2(0,0)),HH(vec2(1,0)),f.x),mix(HH(vec2(0,1)),HH(vec2(1,1)),f.x),f.y);}
float fbm(vec2 p,float per){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p,per);p*=2.;per*=2.;a*=.5;}return s;}`;
const comun = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMun;').replace('#include <project_vertex>', '#include <project_vertex>\nvMun=(modelMatrix*vec4(transformed,1.)).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMun;\n' + ruido);
};
const matRuta = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); matRuta.defines = { ES_RUTA: 1, STANDARD: '' };
parchar(matRuta, (s) => {
  Object.assign(s.uniforms, { aD: { value: asf.d }, aN: { value: asf.n }, aR: { value: asf.r } }); comun(s);
  s.fragmentShader = s.fragmentShader
    .replace('#include <opaque_fragment>', `outgoingLight=min(outgoingLight,vec3(${NOCHE ? '3.2' : '8.'}));
#include <opaque_fragment>`)
    .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>
uniform sampler2D aD,aN,aR,tRef,tRefD; uniform mat4 uRefVP; uniform vec4 uRefCam,uSem; uniform float uMojado,uLejos; ${LUZ.contacto}
float raya(float x,float c,float a){return smoothstep(a*.5+.012,a*.5-.012,abs(x-c));}`)
    .replace('#include <map_fragment>', `
vec2 q2=vec2(vMun.x,vMun.z-uAvance); float lado=q2.x<${XM.toFixed(1)}?-1.:1.; float xl=lado>0.?q2.x:2.*(${XM.toFixed(1)})-q2.x; // espejo sobre el cantero
vec2 ua=vec2(xl,q2.y)/4.+vec2(lado*.13,0.);
vec3 a1=texture2D(aD,ua).rgb, a2=texture2D(aD,ua.yx*vec2(1.,1.)*vec2(.4,.4)+.37).rgb;
float mac=fbm(vec2(xl*.35+lado*7.,q2.y*.1),24.), mac2=fbm(vec2(xl*1.3+lado*3.,q2.y*.05),12.);
vec3 base=mix(a1,a2,.35); float gris=dot(base,vec3(.33)); base=mix(vec3(gris),base,.35);
base*=mix(.78,1.18,mac)*mix(.9,1.1,mac2);
// huellas de rodado (pulidas) y la franja de aceite al medio del carril
float cl=abs(abs(xl)-1.825); float hue=exp(-pow((cl-.82)/.28,2.)); float ace=exp(-pow(cl/.33,2.))*step(abs(xl),3.65);
base*=1.-.16*hue*(.6+.8*mac2)-.13*ace*(.5+mac);
// juntas y bacheos: rectangulos apenas mas oscuros
float jt=raya(xl,.0+.18,.03)*.35; base*=1.-jt*.6;
vec2 pc=vec2(floor((xl+3.65)/3.65),floor(q2.y/30.)); float pp=h21(vec2(pc.x+lado*3.,mod(pc.y,8.))); if(pp>.8&&abs(xl)<3.5){float ly=mod(q2.y,30.); float dentro=step(6.,ly)*step(ly,6.+10.*pp); base*=1.-.2*dentro;}
// banquina: asfalto mas claro y viejo
float ban=smoothstep(3.75,3.85,xl); base=mix(base,base*1.18+.012,ban);
// pintura
float des=smoothstep(.28,.62,fbm(vec2(xl*9.,q2.y*2.),480.)+.22*a1.g+.12); float ds=mod(q2.y,12.);
float bl=raya(xl,3.62,.15)+raya(xl,0.,.13)*smoothstep(0.,.03,ds)*smoothstep(4.53,4.5,ds); float am=raya(xl,-3.62,.15);
float pin=clamp(bl+am,0.,1.)*mix(.55,1.,des); vec3 cp=mix(vec3(.72,.72,.70),vec3(.80,.50,.05),step(.5,am))*mix(.75,1.05,a1.g*2.);
vec3 seco=mix(base*${C.asfalto.toFixed(3)},cp,pin*.92);
// agua: charcos bajos en las huellas y el borde
float agua=uMojado*smoothstep(.30,.72,mac*.75+hue*.22+mac2*.2+smoothstep(3.,5.,xl)*.1); float hum=uMojado;
seco*=mix(1.,.52,hum*(1.-pin*.6));
diffuseColor.rgb=seco;`)
    .replace('#include <roughnessmap_fragment>', `float rt=texture2D(aR,ua).g; float roughnessFactor=mix(clamp(rt*.35+.52-.12*hue,.4,1.),mix(.34,.10,agua),hum); roughnessFactor=mix(roughnessFactor,max(roughnessFactor-.08,.09),pin);`)
    .replace('#include <normal_fragment_maps>', `vec3 nt=texture2D(aN,ua).xyz*2.-1.; float df=1./(1.+dot(vViewPosition,vViewPosition)*.0016); float fz=mix(.8,.05,hum)*(1.-agua*.9)*(1.-pin*.4)*mix(.25,1.,df);
vec3 nw=normalize(vec3(nt.x*fz+(mac2-.5)*.006*hum,1.,-nt.y*fz)); normal=normalize((viewMatrix*vec4(nw,0.)).xyz);`)
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
float ocl=tapado(vMun);
#if defined(RE_IndirectSpecular)
{ // reflejo: lo que ve la camara espejada, corrido por la rugosidad de cada microfaceta
  vec2 xi=az(gl_FragCoord.xy,uSem.x); float al=material.roughness*material.roughness; float rr=al*sqrt(min(xi.x/(1.0001-xi.x),9.)); float ph=6.2831853*xi.y;
  vec3 hn=normalize(nw+vec3(cos(ph)*rr,0.,sin(ph)*rr)); vec3 vd=normalize(vMun-uCam.xyz); vec3 rd=reflect(vd,hn); rd.y=abs(rd.y)+.0005; rd=normalize(rd);
  vec4 p0=uRefVP*vec4(vMun,1.); vec2 u0=p0.xy/p0.w*.5+.5; float z0=texture2D(tRefD,u0).r; z0=z0*2.-1.; float zl=2.*uRefCam.w*uLejos/(uLejos+uRefCam.w-z0*(uLejos-uRefCam.w));
  float dt=max((zl/max(p0.w,.01)-1.)*length(vMun-uRefCam.xyz),.15); dt=min(dt,900.);
  vec4 p1=uRefVP*vec4(vMun+rd*dt,1.); vec2 u1=clamp(p1.xy/p1.w*.5+.5,.001,.999);
  radiance=min(texture2D(tRef,u1).rgb,vec3(${C.topeReflejo.toFixed(1)}))*mix(1.,ocl,.35);
}
irradiance*=ocl; iblIrradiance*=ocl;
#endif`);
}, 'ruta');
const LARGO = 3200;
const ruta = new THREE.Mesh(new THREE.PlaneGeometry(24.8, LARGO, 1, 40).rotateX(-Math.PI / 2).translate(XM, 0, -LARGO / 2 + 60), matRuta);
ruta.receiveShadow = true; ruta.frustumCulled = false; scene.add(ruta);

// ---------- piso: campo ----------
const matCampo = new THREE.MeshStandardMaterial({ roughness: 1 }); parchar(matCampo, (s) => {
  Object.assign(s.uniforms, { gD: { value: pasto.d }, gN: { value: pasto.n }, rD: { value: ripio.d } }); comun(s);
  s.fragmentShader = s.fragmentShader.replace('#include <lights_pars_begin>', '#include <lights_pars_begin>\nuniform sampler2D gD,gN,rD;' + LUZ.contacto)
    .replace('#include <map_fragment>', `vec2 q2=vec2(vMun.x,vMun.z-uAvance); vec2 ug=q2/6.; float m1=fbm(q2*.05,12.),m2=fbm(vec2(q2.x*.25,q2.y*.3)+9.,72.);
vec3 g=mix(texture2D(gD,ug).rgb,texture2D(gD,ug*.25+.31).rgb,.45); float lg=dot(g,vec3(.3,.6,.1)); g=(.10+lg*1.1)*mix(vec3(.78,.86,.34),vec3(.98,.88,.46),smoothstep(.35,.75,m2));
g*=mix(vec3(.72,.86,.62),vec3(1.28,1.14,.86),smoothstep(.25,.75,m1))*mix(.8,1.2,m2);
float xa=abs(q2.x-(${XM.toFixed(1)})); // potreros: franjas de cultivo a lo lejos
float pot=smoothstep(44.,46.,xa); float fr=floor((xa-45.)/90.); float hq=h21(vec2(fr,q2.x>0.?1.:2.)); vec3 cul=mix(vec3(.20,.27,.07),vec3(.46,.38,.16),smoothstep(.4,.6,hq)); g=mix(g,cul*(.7+lg*1.2),pot*.7);
vec3 rp=texture2D(rD,q2/3.).rgb*.8; float bo=smoothstep(13.6+m2*1.6,12.2,xa); g=mix(g,rp,bo);
diffuseColor.rgb=g*${C.campo.toFixed(3)};`)
    .replace('#include <normal_fragment_maps>', `vec3 nt=texture2D(gN,ug).xyz*2.-1.; normal=normalize((viewMatrix*vec4(normalize(vec3(nt.x,1.2,-nt.y)),0.)).xyz);`);
}, 'campo');
const campo = new THREE.Mesh(new THREE.PlaneGeometry(6000, LARGO + 3000, 1, 1).rotateX(-Math.PI / 2).translate(0, -.06, -(LARGO + 3000) / 2 + 60), matCampo);
campo.receiveShadow = true; campo.frustumCulled = false; scene.add(campo);

// ---------- cosas repetidas a lo largo del tramo ----------
const mundo = new THREE.Group(); scene.add(mundo);
const viento = (amp) => (s) => {
  const bl = amp > .02 ? '.88' : '.5'; s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n#ifdef USE_ALPHATEST\nnormal=normalize(mix(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz,${bl}));\n#endif`);
  s.uniforms.uTiempo = U.uTiempo;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTiempo;').replace('#include <begin_vertex>', `#include <begin_vertex>
 #ifdef USE_INSTANCING
 { vec3 wi=(instanceMatrix*vec4(transformed,1.)).xyz; float f=dot(instanceMatrix[3].xyz,vec3(.7,0.,.31415927)); float a=6.2831853*uTiempo/${T}.; float s1=sin(a*7.+f)+.5*sin(a*13.+f*1.5+wi.y); transformed.x+=s1*${amp}*max(wi.y,0.); }
 #endif`);
};
function repetir(g, lista, { sombra = false, tiles = [-1, 5], amp = 0, tinte, espejo_no = false } = {}) {
  g.traverse((o) => {
    if (!o.isMesh) return; const mt = o.material;
    if (tinte && !parchados.has(mt) && (mt.alphaTest > 0 || mt.transparent)) mt.color.multiply(new THREE.Color(...tinte));
    if (mt.alphaTest > 0) { mt.side = THREE.DoubleSide; mt.alphaToCoverage = false; }
    parchar(mt, amp ? viento(amp) : undefined, amp ? 'v' + amp : '');
    const n = lista.length * (tiles[1] - tiles[0] + 1); const im = new THREE.InstancedMesh(o.geometry, mt, n); let i = 0; const m = new THREE.Matrix4();
    for (let k = tiles[0]; k <= tiles[1]; k++) for (const L of lista) im.setMatrixAt(i++, m.makeTranslation(0, 0, -k * P).multiply(L).multiply(o.matrixWorld));
    im.frustumCulled = false; im.castShadow = sombra; im.receiveShadow = true; if (espejo_no) im.layers.set(1); mundo.add(im);
  });
}
const pose = (x, y, z, ry = 0, s = 1, sy = s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, sy, s));
const mezclar = (a, b, t) => a + (b - a) * t;
const caja = (g) => new THREE.Box3().setFromObject(g);
const medidas = {}; for (const k in M) { const b = caja(M[k]); medidas[k] = [...b.min.toArray(), ...b.max.toArray()].map((v) => +v.toFixed(2)); }
if (q.get('medidas')) avisar(JSON.stringify(medidas));

// barrera New Jersey del cantero, por tramos de 6 m con su junta
{
  const pf = [[-.30, 0], [-.30, .08], [-.17, .33], [-.10, .92], [-.08, .95], [.08, .95], [.10, .92], [.17, .33], [.30, .08], [.30, 0]]; const L = 5.985, pos = [], uv = [], idx = []; let arc = 0;
  for (let i = 0; i < pf.length - 1; i++) { const [ax, ay] = pf[i], [bx, by] = pf[i + 1], l = Math.hypot(bx - ax, by - ay), b = pos.length / 3;
    pos.push(ax, ay, 0, bx, by, 0, bx, by, -L, ax, ay, -L); uv.push(0, arc / 3, 0, (arc + l) / 3, L / 3, (arc + l) / 3, L / 3, arc / 3); idx.push(b, b + 2, b + 1, b, b + 3, b + 2); arc += l; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const mt = new THREE.MeshStandardMaterial({ map: horm.d, normalMap: horm.n, roughnessMap: horm.r, side: THREE.DoubleSide, color: C.hormigon });
  parchar(mt, (s) => { comun(s); s.vertexShader = s.vertexShader.replace('vMun=(modelMatrix*vec4(transformed,1.)).xyz;', 'vMun=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
 diffuseColor.rgb=vec3(.40,.385,.355)*(.55+.9*smoothstep(.05,.5,dot(diffuseColor.rgb,vec3(.333))*2.)); float hy=vMun.y; float zz=vMun.z-uAvance; float mu=fbm(vec2(hy*1.5,zz*.5),120.); float ch=fbm(vec2(hy*.5,zz*4.),960.);
 diffuseColor.rgb*=mix(.42,1.,smoothstep(.0,.42,hy+mu*.22-.08))*mix(.74,1.06,ch)*mix(.85,1.1,h21(vec2(mod(floor(zz/6.),40.),2.)));`); }, 'nj');
  const m = new THREE.Mesh(g, mt); m.updateMatrixWorld(); const gr = new THREE.Group(); gr.add(m); repetir(gr, Array.from({ length: 40 }, (_, i) => pose(XM, 0, -i * 6)), { sombra: true });
}
// columnas dobles en el cantero
const col = M['highway-street-light'], bc = caja(col), hc = bc.max.y;
{
  const ejeX = (bc.max.x - bc.min.x) > (bc.max.z - bc.min.z), esc = 11.5 / hc; let brazo = 0, alt = 0, n = 0;
  col.traverse((o) => { if (o.isMesh && /led/i.test(o.material.name)) { const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()); brazo += Math.abs(ejeX ? c.x : c.z); alt += b.min.y; n++; o.material.emissive = new THREE.Color(1, .85, .66); o.material.emissiveMap = null; o.material.emissiveIntensity = NOCHE ? 60 : 0; } });
  U.uCab.value.x = brazo / n * esc; U.uCab.value.y = alt / n * esc; avisar(`cabezal ${U.uCab.value.x.toFixed(2)} alto ${U.uCab.value.y.toFixed(2)} x${esc.toFixed(2)}`);
  col.traverse((o) => { if (!o.isMesh) return; const g = o.geometry = o.geometry.clone(), ix = g.index, ps = g.attributes.position, sal = [], v = new THREE.Vector3(); // un solo brazo, hacia la calzada
    for (let i = 0; i < ix.count; i += 3) { let mx = 0; for (let j = 0; j < 3; j++) mx = Math.max(mx, v.fromBufferAttribute(ps, ix.getX(i + j)).applyMatrix4(o.matrixWorld).x); if (mx < .24) sal.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)); } g.setIndex(sal); });
  repetir(col, Array.from({ length: 6 }, (_, i) => pose(XP, .0, -i * 40, 0, esc)), { sombra: true });
}
// guardarrail en los dos bordes
{
  const g = M['guardrail-section'], b = caja(g), ejeZ = (b.max.z - b.min.z) > (b.max.x - b.min.x), largo = ejeZ ? b.max.z - b.min.z : b.max.x - b.min.x; const paso = P / Math.round(P / (Math.round(largo * 4) / 4 || 4)), l = [];
  for (let z = 0; z < P - .01; z += paso) { l.push(pose(7.35, 0, -z, (ejeZ ? 0 : Math.PI / 2) + E.giroGR)); l.push(pose(2 * XM - 7.35, 0, -z, (ejeZ ? Math.PI : -Math.PI / 2) + E.giroGR)); }
  avisar(`guardarrail largo ${largo.toFixed(2)} paso ${paso.toFixed(3)}`); repetir(g, l, { sombra: true });
}
// ojos de gato en el guardarrail y en la barrera
{
  const gr = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(.05, .07, .02), new THREE.MeshStandardMaterial({ color: 0xc98a3a, emissive: new THREE.Color(1, .72, .28), emissiveIntensity: NOCHE ? 2.2 : 0, roughness: .3 })); m.updateMatrixWorld(); gr.add(m);
  const l = []; for (let z = 0; z < P; z += 12) l.push(pose(7.25, .82, -z), pose(XM, 1.02, -z)); repetir(gr, l);
}
// pasto: mata cerca, manojos lejos
{
  const zona = (n, f) => Array.from({ length: n }, f); const h = () => .55 + rnd() * .75;
  const der = (a, b) => () => pose(a + (b - a) * Math.pow(rnd(), 1.3), -.06, -rnd() * P, rnd() * 6.28, 1.5 + rnd() * .8, h());
  const izq = (a, b) => () => pose(2 * XM - (a + (b - a) * Math.pow(rnd(), 1.3)), -.06, -rnd() * P, rnd() * 6.28, 1.5 + rnd() * .8, h());
  const tp = C.pasto; repetir(M['meadow-grass-patch.1'], zona(620, der(8.1, 20)), { amp: .05, tinte: tp, tiles: [0, 2], espejo_no: true }); repetir(M['meadow-grass-patch.2'], [...zona(420, der(8.1, 22)), ...zona(700, der(15, 46)), ...zona(560, izq(8.2, 40))], { amp: .05, tinte: tp, tiles: [0, 4], espejo_no: true });
  repetir(M['grass-clump'], zona(130, der(7.9, 14)), { amp: .06, tinte: tp, tiles: [0, 3], espejo_no: true });
}
// alambrado: postes y cinco hilos
{
  const mp = new THREE.MeshStandardMaterial({ color: 0x6b5a48, roughness: .9 }), mh = new THREE.MeshStandardMaterial({ color: 0x9a9a98, roughness: .45, metalness: .8 }); const g = new THREE.Group();
  const p = new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, 1.35, 7).translate(0, .67, 0), mp), hs = new THREE.Mesh(BGU.mergeGeometries([.25, .5, .75, 1, 1.22].map((y) => new THREE.BoxGeometry(.012, .012, 6).translate(0, y, -3))), mh); g.add(p, hs); g.updateMatrixWorld(true);
  const l = []; for (let z = 0; z < P; z += 6) l.push(pose(27, -.05, -z), pose(2 * XM - 27, -.05, -z)); repetir(g, l, { tiles: [0, 4], espejo_no: true });
}
// arboles: montes de eucaliptos con su borde de maleza, paraisos sueltos y una cortina de alamos. Entre monte y monte queda campo.
const detalle = {};
const MONTES = { // centro x, z, medio ancho x, medio largo z, plantas, especies, maleza
  cerca: [[-86, -62, 17, 40, 78, 'eucalipto', 90], [-74, -178, 11, 17, 22, 'paraiso', 34], [-190, -165, 38, 46, 92, 'eucalipto', 34], [-250, -50, 50, 26, 60, 'paraiso', 14],
    [66, -118, 13, 40, 56, 'eucalipto', 76], [50, -212, 7, 12, 9, 'paraiso', 12], [150, -40, 34, 32, 52, 'paraiso', 16], [215, -170, 50, 44, 80, 'eucalipto', 14]],
};
{
  const { poner, azar, elegir } = crearArboles({ tinte: C.copa, parchar, viento, reflejo: C.mojado > 0 }); detalle.elegir = elegir; const R = azar(4242), sitios = [], suelo = [];
  for (const [cx, cz, rx, rz, n, esp, mal] of MONTES.cerca) { const puestos = [], f1 = R() * 6, f2 = R() * 6; const borde = (a) => .80 + .16 * Math.sin(a * 3 + f1) + .12 * Math.sin(a * 5 + f2); let intentos = 0;
    while (puestos.length < n && intentos++ < n * 60) { const a = R() * 6.283, q = Math.sqrt(R()) * borde(a), x = cx + Math.cos(a) * q * rx, z = cz + Math.sin(a) * q * rz, sep = 2.6 + R() * 2.4; if (puestos.some((p) => Math.hypot(p[0] - x, p[1] - z) < sep)) continue; puestos.push([x, z]);
      const orilla = q / borde(a), otra = R() < (esp === 'eucalipto' ? .10 + .38 * orilla ** 4 : .12); sitios.push([otra ? (esp === 'eucalipto' ? 'paraiso' : 'eucalipto') : esp, x, z, (esp === 'eucalipto' && !otra ? mezclar(1.08, .62, orilla * R()) : mezclar(.72, 1.12, R())), mezclar(.80, 1, orilla)]); suelo.push([x, z, 4.6]); }
    for (let i = 0; i < mal; i++) { const a = R() * 6.283, q = borde(a) * mezclar(.55, 1.1, R()); sitios.push(['mata', cx + Math.cos(a) * q * rx, cz + Math.sin(a) * q * rz, mezclar(.5, 1.25, R() * R() + .1), .92]); } }
  for (let i = 0; i < 34; i++) { sitios.push(['alamo', 116 + i * 2.9 + R() * .9, -216 + R() * 1.6, mezclar(.78, 1.08, R())]); if (i < 26) sitios.push(['alamo', -122 - i * 3 - R() * .9, -112 + R() * 1.6, mezclar(.78, 1.08, R())]); }
  for (const [x, z, s] of [[-47, -128, .95], [-52, -136, .7], [41, -52, .8], [-128, -8, 1.05], [104, -196, .9]]) { sitios.push(['paraiso', x, z, s]); suelo.push([x, z, 5]); }
  for (let i = 0; i < 26; i++) sitios.push(['mata', (R() < .5 ? 27.5 + R() * 3 : 2 * XM - 27.5 - R() * 3), -R() * P, mezclar(.28, .62, R())]);
  const tri = poner(mundo, sitios, { tiles: [0, 6], P, nivel: (k) => (k < 2 ? 'cerca' : k < 4 ? 'medio' : k < 6 ? 'lejos' : null) });
  { // sombra y hojarasca al pie: sin esto los arboles parecen apoyados sobre el pasto
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,.62)'); g.addColorStop(.5, 'rgba(255,255,255,.34)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ alphaMap: null, map: new THREE.CanvasTexture(c), color: 0x14160a, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 })); m.updateMatrixWorld(); const gr = new THREE.Group(); gr.add(m); repetir(gr, suelo.map(([a, b, r], i) => pose(a - 1, -.02 + i * .0002, b, 0, r)), { tiles: [0, 5], espejo_no: true }); }
  // horizonte: a mas de un kilometro no se corre. Franjas de monte de distinto largo, con campo en el medio.
  const lejos = new THREE.Group(); scene.add(lejos); const h = []; for (let i = 0; i < 5200 && h.length < 2600; i++) { const a = -1.0 + 2 * R(), d = 1500 + R() * 650, x = Math.sin(a) * d; if (Math.abs(x) < 45) continue; const franja = Math.floor((d - 1500) / 217); if (Math.sin(a * 13 + franja * 2.1) + Math.sin(a * 29 + franja) < -.15) continue; h.push([R() < .6 ? 'eucalipto' : 'paraiso', x, -Math.cos(a) * d, mezclar(.8, 1.25, R())]); }
  const tri2 = poner(lejos, h, { semilla: 9 }); avisar(`arboles ${sitios.length} por tramo, ${((tri + tri2) / 1e6).toFixed(1)} M triangulos`);
  const reg = (g, ms) => { const antes = mundo.children.length; repetir(g, ms, { tiles: [0, 0] }); for (const c of mundo.children.splice(antes)) { c.parent = null; lejos.add(c); } };
  reg(M['grain-silos.1'], [pose(470, 0, -1300, .5, 1.6), pose(-900, 0, -1500, 2.2, 1.6)]);
  reg(M['power-pylon.1'], Array.from({ length: 7 }, (_, i) => pose(-260 - i * 105, 0, -640 - i * 190, .5, 1.25)));
}
// cartel RN 9 en la banquina
{
  const c = document.createElement('canvas'); c.width = 512; c.height = 640; const x = c.getContext('2d'); x.fillStyle = '#0d5a34'; x.fillRect(0, 0, 512, 640); x.strokeStyle = '#fff'; x.lineWidth = 12; x.strokeRect(18, 18, 476, 604);
  x.fillStyle = '#fff'; x.beginPath(); x.moveTo(96, 120); x.quadraticCurveTo(256, 60, 416, 120); x.lineTo(416, 330); x.quadraticCurveTo(400, 470, 256, 540); x.quadraticCurveTo(112, 470, 96, 330); x.closePath(); x.fill();
  x.fillStyle = '#111'; x.textAlign = 'center'; x.font = 'bold 64px Arial'; x.fillText('RUTA', 256, 180); x.font = 'bold 230px Arial'; x.fillText('9', 256, 420);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; const g = new THREE.Group();
  const cara = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.5).translate(0, 2.7, .03), new THREE.MeshStandardMaterial({ map: t, roughness: .45, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: NOCHE ? .22 : 0 })); const dors = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.5, .03).translate(0, 2.7, 0), new THREE.MeshStandardMaterial({ color: 0x8c9092, metalness: .7, roughness: .5 }));
  const pie = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 3.4, 10).translate(0, 1.7, -.05), dors.material); g.add(cara, dors, pie); g.updateMatrixWorld(true); repetir(g, [pose(9.3, 0, -96, -.06)], { sombra: true });
}

// ---------- vehiculos ----------
const flota = [];
function preparar(nombre, color) {
  const g = M[nombre].clone(true); const v = { g: new THREE.Group(), ruedas: [], h: null }; let fz = 0, rz = 0; const caps = {};
  g.traverse((o) => {
    if (!o.isMesh) return; const n = o.material.name; let m = (caps[n] ??= parchar(o.material.clone(), undefined, 'auto'));
    const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3());
    if (/^glass|windshield/.test(n)) { m.transmission = 0; m.transparent = true; m.opacity = .82; m.color.set(0x0b1013); m.roughness = .04; m.metalness = 0; m.envMapIntensity = 1.3; }
    if (/paint/.test(n) && !/rim|roof/.test(n) && color != null) { m.map = null; m.color.set(color); }
    if (/light_front|projector|^lamp$|light_rear|^red$/.test(n)) { const del = /front|projector|^lamp$/.test(n); m.emissive = new THREE.Color(...(del ? [1, .94, .84] : [1, .03, .01])); m.emissiveMap = null; m.emissiveIntensity = NOCHE ? (del ? 14 : 3.2) : (del ? 1.6 : .12); (del ? v.f ??= [] : v.r ??= []).push(b); if (del) fz = c.z; else rz = c.z; }
    if (/beacon|amber|screen/.test(n)) m.emissiveIntensity = 0;
    o.material = m; o.castShadow = o.receiveShadow = true;
  });
  g.updateMatrixWorld(true); const bb = caja(g); const sent = Math.sign(fz - rz) || 1; // hacia donde mira la trompa en z
  g.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); const giro = new THREE.Group(); giro.add(g); giro.rotation.y = sent > 0 ? 0 : Math.PI; v.g.add(giro); // trompa a +z
  g.traverse((o) => { if (/^(trailer_)?wheel_/.test(o.name) && !/mesh/.test(o.name) && !/^(trailer_)?wheel_/.test(o.parent?.name || '')) v.ruedas.push(o); });
  { const quieto = {}; const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(); g.updateMatrixWorld(true); const sacar = [];
    g.traverse((o) => { if (!o.isMesh) return; for (let p2 = o; p2 && p2 !== g; p2 = p2.parent) if (v.ruedas.includes(p2)) return; const ge = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); const lim = new THREE.BufferGeometry(), nv2 = ge.attributes.position.count;
      for (const [a, k] of [['position', 3], ['normal', 3], ['uv', 2]]) { const src = ge.attributes[a], arr = new Float32Array(nv2 * k); if (src) for (let i = 0; i < nv2; i++) { arr[i * k] = src.getX(i); arr[i * k + 1] = src.getY(i); if (k > 2) arr[i * k + 2] = src.getZ(i); } lim.setAttribute(a, new THREE.BufferAttribute(arr, k)); }
      lim.applyMatrix4(o.matrixWorld); (quieto[o.material.uuid] ??= { m: o.material, l: [] }).l.push(lim); sacar.push(o); });
    for (const o of sacar) o.removeFromParent(); for (const { m, l } of Object.values(quieto)) { const x = new THREE.Mesh(BGU.mergeGeometries(l), m); x.applyMatrix4(inv); x.castShadow = x.receiveShadow = true; g.add(x); } }
  const u = (l) => l.reduce((a, b) => a.union(b), new THREE.Box3()); const F = u(v.f || [bb]), R = u(v.r || [bb]);
  v.dim = { L: bb.max.z - bb.min.z, A: bb.max.x - bb.min.x, hf: (F.min.y + F.max.y) / 2 - bb.min.y, hr: R.min.y + .07 - bb.min.y, wf: (F.max.x - F.min.x) / 2 * .82, wr: (R.max.x - R.min.x) / 2 * .86 };
  v.sent = sent; v.nr = new Set(v.ruedas.map((o) => o.name)); return v;
}
// d(t): metros por delante de la camara. dir -1 = nuestra mano (se ve la cola); +1 = contramano (se ve la trompa)
function cadena(nombre, color, x, dir, fase, rel, { sep = Math.abs(rel) * T, max = 1500, vaiven = 0 } = {}) {
  const n = rel === 0 ? 1 : Math.ceil(max / sep) + 1; const hechos = {}; const copia = (nm) => { const b = (hechos[nm] ??= preparar(nm, color)); const g2 = b.g.clone(true); const ru = []; g2.traverse((o) => { if (b.nr.has(o.name) && /wheel_/.test(o.name) && !/mesh/.test(o.name)) ru.push(o); }); return { ...b, g: g2, ruedas: ru }; };
  for (let k = rel === 0 ? 0 : -1; k < n; k++) { const lj = nombre.replace(/\.1$/, '') + (nombre.endsWith('.1') ? '.2' : '.1'); const v = copia(k > 0 && M[lj] ? lj : nombre); v.g.rotation.y = dir > 0 ? 0 : Math.PI; scene.add(v.g);
    flota.push({ ...v, x, dir, d: (t) => (rel === 0 ? fase + vaiven * Math.sin(2 * Math.PI * t / T) : rel > 0 ? -60 + mod(fase, sep) + k * sep + rel * t - (0) : -60 + mod(fase, sep) + (k + 1) * sep + rel * t), lat: fase * 1.7 }); }
}
for (const c of C.transito || CONFIG.transito) cadena(...c);


// destellos: el brillo que un faro deja en el ojo aunque ocupe menos de un pixel
const nd = 24 * 4 + 40; const gd = new THREE.BufferGeometry(); for (const [n, k] of [['position', 3], ['col', 3], ['tam', 1]]) gd.setAttribute(n, new THREE.BufferAttribute(new Float32Array(nd * k), k).setUsage(THREE.DynamicDrawUsage));
const dest = new THREE.Points(gd, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ph: { value: H }, f: { value: 1 }, dens: { value: C.densidad } },
  vertexShader: 'attribute vec3 col;attribute float tam;varying vec3 c;uniform float ph,f,dens;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_Position.z-=.0006*gl_Position.w*min(1.,30./-p.z);float px=tam*f*ph*.5/-p.z;float mi=ph*.0026;float s=max(px,mi);gl_PointSize=s*4.;c=col*pow(min(1.,px/mi),.55)*exp(-dens*dens*p.z*p.z*.5);}',
  fragmentShader: 'varying vec3 c;void main(){vec2 u=gl_PointCoord*2.-1.;float r=dot(u,u);float g=exp(-r*16.)+.07*exp(-r*3.2);gl_FragColor=vec4(c*g*smoothstep(1.,.6,r),1.);}' }));
dest.frustumCulled = false; scene.add(dest);

// ---------- camaras ----------
const cam = new THREE.PerspectiveCamera(), espejo = new THREE.PerspectiveCamera(); cam.layers.enable(1); espejo.layers.enable(2); const ZN = .4, ZF = 6000;
const tanV = Math.tan(E.fov * Math.PI / 360);
function lente(c, jx, jy, inv) { // corrimiento de lente: el punto de fuga va donde pide el diseño y las verticales quedan derechas
  const h = ZN * tanV, w = h * W / H, sx = (1 - 2 * E.fuga[0]) * w + jx * 2 * w / W, sy = ((2 * E.fuga[1] - 1) * h) * (inv ? -1 : 1) + jy * 2 * h / H;
  c.projectionMatrix.makePerspective(-w + sx, w + sx, h + sy, -h + sy, ZN, ZF, r.coordinateSystem); c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
}
cam.matrixAutoUpdate = espejo.matrixAutoUpdate = true; cam.updateProjectionMatrix = espejo.updateProjectionMatrix = () => { };
dest.material.uniforms.f.value = 1 / tanV;

// ---------- pasadas ----------
const rt = (w, h, t, prof) => { const x = new THREE.WebGLRenderTarget(w, h, { type: t, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: !!prof }); if (prof) { x.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType); } return x; };
const RP = rt(W, H, THREE.HalfFloatType, 1), RE = rt(W >> 1, H >> 1, THREE.HalfFloatType, 1), AC = rt(W, H, THREE.FloatType), RV = rt(W, H, THREE.HalfFloatType);
RE.texture.generateMipmaps = false; U.tRef.value = RE.texture; U.tRefD.value = RE.depthTexture;
const mat = (fs, u, extra = {}) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 vUv;precision highp float;\n' + fs, uniforms: u, ...extra });
const componer = mat(/* glsl */`
uniform sampler2D tC,tD; uniform mat4 iP; uniform vec4 uCam,uSem,uCab; uniform vec3 uColCab,uBruma; uniform float uAvance,uNoche,uPeso,uTope,uVol,uFaro; uniform int uNV; uniform vec4 uVA[24]; uniform vec4 uVB[24];
vec3 az3(vec2 p,float s){vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)+s*.7548777);a+=dot(a,a.yxz+33.33);return fract((a.xxy+a.yzz)*a.zyx);}
// un punto por luz, elegido por angulo: la luz volumetrica sale limpia con pocas muestras
float equi(vec3 ro,vec3 rd,vec3 L,float tm,float xi,out vec3 p){float b=dot(L-ro,rd);float h=max(length(ro+rd*b-L),.08);float a0=atan(-b,h),a1=atan(tm-b,h);float t=b+h*tan(mix(a0,a1,xi));p=ro+rd*t;return (a1-a0)/h*exp(-t*.0045);}
void main(){ vec4 c=texture2D(tC,vUv); vec3 col=min(c.rgb,vec3(uTope));
 if(uNoche>.5){ float z=texture2D(tD,vUv).r; vec4 v=iP*vec4(vUv*2.-1.,z*2.-1.,1.); vec3 pv=v.xyz/v.w; float tm=min(length(pv),500.); vec3 rd=normalize(pv),ro=uCam.xyz; vec3 xi=az3(gl_FragCoord.xy,uSem.x);
  vec3 s=vec3(0.),p; float k0=floor((ro.z-uAvance)/40.);
  for(int k=-10;k<=1;k++){ const int l=0; vec3 L=vec3(${XP}-uCab.x,uCab.y,(k0+float(k))*40.+uAvance); float e=equi(ro,rd,L,tm,fract(xi.x+float(k)*.618+float(l)*.37),p); vec3 D=normalize(L-p); s+=uColCab*uCab.z*e*(smoothstep(.12,.7,D.y)*.9+.02); }
  for(int i=0;i<uNV;i++){ vec4 A=uVA[i],B=uVB[i]; vec3 L=vec3(A.x,B.z,A.z+A.w*B.y*.5); float e=equi(ro,rd,L,tm,fract(xi.y+float(i)*.618),p); vec3 D=normalize(L-p); float f=max(-D.z*A.w,0.); s+=vec3(1.,.93,.84)*uFaro*2.*e*(pow(f,40.)*smoothstep(-.10,.02,D.y)+.0015);
    }
  col+=s*uVol; }
 gl_FragColor=vec4(col*uPeso,1.); }`, { tC: { value: RP.texture }, tD: { value: RP.depthTexture }, iP: { value: new THREE.Matrix4() }, uCam: U.uCam, uSem: U.uSem, uCab: U.uCab, uColCab: U.uColCab, uBruma: { value: new THREE.Color() }, uAvance: U.uAvance, uNoche: U.uNoche, uPeso: { value: 1 / N }, uTope: { value: C.topeMuestra }, uVol: { value: C.volumen }, uFaro: U.uFaro, uNV: U.uNV, uVA: U.uVA, uVB: U.uVB }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
const niveles = 7, BA = [], BB = []; for (let i = 0; i < niveles; i++) { const w = Math.max(2, W >> (i + 1)), h = Math.max(2, H >> (i + 1)); BA.push(rt(w, h, THREE.HalfFloatType)); BB.push(rt(w, h, THREE.HalfFloatType)); }
const bajar = mat(`uniform sampler2D t;uniform vec2 px;void main(){vec3 s=vec3(0.);float w=0.;for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){float k=exp(-float(x*x+y*y)*.45);s+=texture2D(t,vUv+vec2(x,y)*px).rgb*k;w+=k;}gl_FragColor=vec4(s/w,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() } });
const subir = mat(`uniform sampler2D t,b;uniform vec2 px;uniform float m;void main(){vec3 s=vec3(0.);float w=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){float k=(x==0?2.:1.)*(y==0?2.:1.);s+=texture2D(b,vUv+vec2(x,y)*px).rgb*k;w+=k;}gl_FragColor=vec4(texture2D(t,vUv).rgb+s/w*m,1.);}`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, m: { value: 1 } });
const revelar = mat(/* glsl */`uniform sampler2D t,b;uniform float ex,bl,con,sat,semi,vin;uniform vec3 som,med,alt;uniform vec2 fuga;
vec3 aces(vec3 v){v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v;vec3 a=v*(v+.0245786)-.000090537;vec3 c=v*(.983729*v+.432951)+.238081;return mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/c);}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec3 c=texture2D(t,vUv).rgb;c=mix(c,texture2D(b,vUv).rgb,bl);c*=ex;
 float vg=length((vUv-vec2(fuga.x,1.-fuga.y))*vec2(.8,1.));c*=mix(1.,1.-vin,smoothstep(.25,1.05,vg));
 c=clamp(aces(c),0.,1.);c=pow(c,vec3(1./2.2));
 float l=dot(c,vec3(.2126,.7152,.0722)); vec3 g=mix(vec3(l),c,sat); g=mix(g,g*g*(3.-2.*g),con);
 g+=som*pow(1.-l,3.)+med*(4.*l*(1.-l))+alt*l*l*l; g+=(h(gl_FragCoord.xy)+h(gl_FragCoord.xy+7.7)-1.)*1.1/255.;gl_FragColor=vec4(clamp(g,0.,1.),1.);}`,
  { t: { value: AC.texture }, b: { value: BB[0].texture }, ex: { value: C.exposicion }, bl: { value: C.bloom }, con: { value: C.contraste }, sat: { value: C.saturacion }, semi: { value: 0 }, vin: { value: C.vineta }, som: { value: new THREE.Vector3(...C.sombras) }, med: { value: new THREE.Vector3(...C.medios) }, alt: { value: new THREE.Vector3(...C.altas) }, fuga: { value: new THREE.Vector2(...E.fuga) } });
const RS = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, depthBuffer: false });
const fsq = new FullScreenQuad(); const pasada = (m, d) => { fsq.material = m; r.setRenderTarget(d); fsq.render(r); };

// ---------- el instante t ----------
const corte = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -.004)]; const oculto = [ruta, campo];
function ubicar(t, s) {
  const a = 2 * Math.PI * t / T; U.uTiempo.value = t; U.uAvance.value = V * t; // el mundo viene hacia la camara (+z)
  mundo.position.z = V * t; detalle.elegir(t / T, s);
  const cx = E.x + E.deriva[0] * Math.sin(a), cy = E.alto + E.deriva[1] * Math.sin(a + 1.1);
  cam.position.set(cx, cy, 0); espejo.position.set(cx, -cy, 0); U.uCam.value.set(cx, cy, 0, 0); U.uRefCam.value.set(cx, -cy, 0, ZN); domo.position.set(cx, 0, 0);
  const luz = []; for (const f of flota) { const d = f.d(t), z = -d; f.g.position.set(f.x + .10 * Math.sin(a + f.lat), 0, z); f.g.visible = d < 1500 && d > -40; for (const w of f.ruedas) w.rotation.x = (f.dir * f.sent) * (2 * Math.PI * Math.round(27 * T / .33 / (2 * Math.PI)) * t / T); if (d > -45 && d < 1100) luz.push([d, f, z]); }
  luz.sort((p, q2) => Math.abs(p[0]) - Math.abs(q2[0])); const nv = Math.min(24, luz.length); U.uNV.value = nv; const po = gd.attributes.position.array, co = gd.attributes.col.array, ta = gd.attributes.tam.array; let j = 0;
  const pon = (x, y, z, c, k, s2) => { po.set([x, y, z], j * 3); co.set(c.map((v) => v * k), j * 3); ta[j++] = s2; };
  for (let i = 0; i < nv; i++) { const [dd, f, z] = luz[i], cer = Math.min(1, Math.max(0, (dd - 9) / 26)), D = f.dim, x = f.g.position.x; U.uVA.value[i].set(x, 0, z, f.dir); U.uVB.value[i].set(f.dir > 0 ? D.wf : D.wr, D.L, D.hf, D.hr);
    if (f.dir > 0) for (const l of [-1, 1]) pon(x + l * D.wf, D.hf, z + D.L / 2 + .05, [1, .94, .85], C.destFaro * (.35 + .65 * cer), .2); else for (const l of [-1, 1]) pon(x + l * D.wr, D.hr, z + D.L / 2 + .05, [1, .05, .015], C.destCola * cer, .12); }
  if (NOCHE) for (let k = 0; k < 18; k++) { const z = Math.floor(-V * t / 40) * 40 + V * t - k * 40 + 40; if (z < -1) pon(XP - U.uCab.value.x, U.uCab.value.y - .03, z, [1, .84, .64], C.destCab, .24); }
  gd.setDrawRange(0, j); for (const n of ['position', 'col', 'tam']) gd.attributes[n].needsUpdate = true;
}
const VPR = new THREE.Matrix4();
const R2 = (s, k) => (.5 + s * [.7548776662, .5698402910, .8191725134, .6710436067][k]) % 1;
function cuadro(f) {
  r.setRenderTarget(AC); r.setClearColor(0, 0); r.clear();
  for (let s = 0; s < N; s++) {
    const t = (f + C.obturador * (s + .5) / N) / FPS; ubicar(t, s); U.uSem.value.set(s + .37 * 1, 0, 0, 0);
    const jx = R2(s, 0) + R2(s * 3 + 1, 1) - 1, jy = R2(s, 1) + R2(s * 5 + 2, 0) - 1; lente(cam, jx * .85, jy * .85, false); lente(espejo, jx * .5, jy * .5, true);
    const an = 6.2831853 * R2(s, 2), ra = Math.sqrt(R2(s, 3)) * C.solTam; const d = dirSol.clone().add(new THREE.Vector3(Math.cos(an) * ra, Math.sin(an) * ra * .7, Math.sin(an) * ra)).normalize();
    sol.position.copy(d).multiplyScalar(220).add(new THREE.Vector3(XM + 6, 0, -45)); sol.target.position.set(XM + 6, 0, -45); sol.target.updateMatrixWorld();
    espejo.updateMatrixWorld(true); U.uRefVP.value.multiplyMatrices(espejo.projectionMatrix, espejo.matrixWorldInverse); const real = U.uCam.value.clone();
    if (s % 2 === 0) { r.shadowMap.autoUpdate = true; for (const o of oculto) o.visible = false; dest.visible = false; r.clippingPlanes = corte; U.uCam.value.copy(U.uRefCam.value); r.setRenderTarget(RE); r.setClearColor(0, 1); r.clear(); r.render(scene, espejo); VPR.copy(U.uRefVP.value); }
    U.uRefVP.value.copy(VPR); r.shadowMap.autoUpdate = false; for (const o of oculto) o.visible = true; dest.visible = true; r.clippingPlanes = []; U.uCam.value.copy(real); r.setRenderTarget(RP); r.clear(); r.render(scene, cam);
    componer.uniforms.iP.value.copy(cam.projectionMatrixInverse); r.autoClear = false; pasada(componer, AC); r.autoClear = true; if (s % 6 === 5) gl.flush();
  }
  let src = AC; for (let i = 0; i < niveles; i++) { bajar.uniforms.t.value = src.texture; bajar.uniforms.px.value.set(1 / src.width, 1 / src.height); pasada(bajar, BA[i]); src = BA[i]; }
  let b = BA[niveles - 1]; let peso = 1; for (let i = niveles - 2; i >= 0; i--) { subir.uniforms.t.value = BA[i].texture; subir.uniforms.b.value = b.texture; subir.uniforms.px.value.set(1 / b.width, 1 / b.height); subir.uniforms.m.value = C.caida; pasada(subir, BB[i]); b = BB[i]; peso = 1 + peso * C.caida; }
  revelar.uniforms.ex.value = C.exposicion; revelar.uniforms.b.value = b.texture; if (!cuadro.n) { revelar.fragmentShader = revelar.fragmentShader.replace('texture2D(b,vUv).rgb', `texture2D(b,vUv).rgb/${peso.toFixed(5)}`); revelar.needsUpdate = true; cuadro.n = 1; }
  pasada(revelar, RS); const px = new Uint8Array(W * H * 4); r.readRenderTargetPixels(RS, 0, 0, W, H, px); return px;
}
r.autoClear = true;
const desde = c0, hasta = c1 ?? c0; const paso = +(q.get('paso') || 1); const t0 = performance.now(); let nn = 0;
for (let f = desde; f <= hasta; f += paso) { const px = cuadro(f); nn++; await fetch('/cuadro', { method: 'POST', body: px }); if (nn === 2) avisar(`cuadro ${(performance.now() - cuadro.t | 0)} ms`); cuadro.t = performance.now(); if (nn === 1) avisar(`primer cuadro ${(performance.now() - t0 | 0)} ms, ${r.info.render.calls} dibujos, ${(r.info.render.triangles / 1e6).toFixed(0)} M triangulos`); }
await avisar(`listo: ${nn} cuadros`); await fetch('/fin', { method: 'POST' });
