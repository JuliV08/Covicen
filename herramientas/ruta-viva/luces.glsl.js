// Luces que comparten TODOS los materiales: columnas cada 40 m y faros/colas de los vehículos.
// La cámara nunca rota (el encuadre es por corrimiento de lente): espacio de vista = mundo - cámara.
export const PASO=40, XM=-5.6, XP=8.35;
export const pars=/* glsl */`
#ifndef COVI_LUCES
#define COVI_LUCES
uniform float uNoche; uniform float uAvance; uniform vec4 uCab; /* brazo, altura, intensidad, - */
uniform vec3 uColCab; uniform int uNV; uniform vec4 uVA[24]; uniform vec4 uVB[24];
uniform vec4 uCam; /* posicion real de camara */
uniform float uFaro; uniform float uCola;
#endif`;
export const cuerpo=/* glsl */`
#if defined(RE_Direct)
if(uNoche>.5){
  vec3 Pm = geometryPosition + uCam.xyz;
  // --- columnas (dos cabezales por columna)
  float k0=floor((Pm.z-uAvance)/${PASO}.);
  #ifdef ES_RUTA
  const int KA=-11; const int KB=2;
  #else
  const int KA=-1; const int KB=2;
  #endif
  for(int k=KA;k<=KB;k++){
    vec3 L=vec3(${XP}-uCab.x, uCab.y, (k0+float(k))*${PASO}.+uAvance)-Pm;
    float d2=dot(L,L); vec3 D=L*inversesqrt(d2);
    float c=clamp(D.y,0.,1.); float pat=smoothstep(.12,.62,c)*(1.-.35*c);
    directLight.direction=D; directLight.color=uColCab*uCab.z*pat/d2;
    RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
  }
  // --- vehiculos: faros y colas
  for(int i=0;i<uNV;i++){
    vec4 A=uVA[i],B=uVB[i];
    if(abs(Pm.z-A.z)>260.&&abs(Pm.z-A.z)>0.){
      #ifndef ES_RUTA
      continue;
      #endif
    }
    #ifdef ES_RUTA
    for(int l=0;l<2;l++){ float lx=(l==0?-1.:1.)*B.x;
    #else
    { float lx=0.;
    #endif
      vec3 L=vec3(A.x+lx,B.z,A.z+A.w*B.y*.5)-Pm; float d2=dot(L,L)+.02; vec3 D=L*inversesqrt(d2);
      float f=-D.z*A.w; // cuanto mira el punto desde adelante del auto
      if(f>0.){ float ang=D.y; // corte de luz baja
        float haz=pow(f,26.)*smoothstep(-.035,.03,ang)+pow(f,5.)*.035;
        directLight.direction=D; directLight.color=vec3(1.,.93,.82)*uFaro*haz/d2;
        #ifndef ES_RUTA
        directLight.color*=2.;
        #endif
        RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight); }
      L=vec3(A.x+lx,B.w,A.z-A.w*B.y*.5)-Pm; d2=dot(L,L)+.05; D=L*inversesqrt(d2); f=D.z*A.w;
      if(f>0.){ directLight.direction=D; directLight.color=vec3(1.,.035,.012)*uCola*f/d2;
        RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight); }
    }
  }
}
#endif`;
// sombra de contacto analitica: lo que cada vehiculo le tapa de cielo al piso
export const contacto=/* glsl */`
float tapado(vec3 P){ float o=1.; for(int i=0;i<uNV;i++){ vec4 A=uVA[i],B=uVB[i];
  vec2 d=abs(P.xz-A.xz)-vec2(B.x+.12,B.y*.5-.1); float e=length(max(d,0.))+min(max(d.x,d.y),0.);
  o*=mix(.10,1.,smoothstep(-.55,.75,e)); } return o; }`;
