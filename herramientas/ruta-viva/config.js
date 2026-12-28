// Todo lo que se ajusta mirando.
const base={densidad:.00075,topeMuestra:60,topeReflejo:30,obturador:.5,caida:.85};
export const CONFIG={
 transito:[ // modelo, color, x, sentido, fase (m), velocidad relativa (m/s)
  ['family-sedan.1',0xb9bec4,-1.825,-1,95,15],['suv',0x1b2a44,-1.825,-1,205,15],
  ['semi-truck',null,1.85,-1,118,0,{vaiven:3}],['hatchback',0xe9e9e6,1.8,-1,215,0,{vaiven:-4}],
  ['pickup-truck',0xe4e4e0,-9.4,1,120,-45],['estate-car',0x6d1f1f,-9.4,1,400,-45],['family-sedan.1',0x15181c,-9.4,1,600,-45],
  ['suv',0xd8dadb,-13.0,1,60,-40],['hatchback',0x2d4f7c,-13.0,1,230,-40],['estate-car',0x9ba1a6,-13.0,1,430,-40],['pickup-truck',0x2a2d30,-13.0,1,560,-40]],
 dia:{...base,cielo:'kloofendal_48d_partly_cloudy_puresky',giro:2.2,cieloK:1,tope:60,ambiente:1,banda:.045,niebla:[.62,.74,.90],tinteCielo:[1,1,1],satCielo:1.25,sube:1,
  sol:7.8,solColor:[1,.90,.74],solAlt:.47,solAz:.75,solTam:.012,cabezal:0,faro:0,cola:0,mojado:0,asfalto:1.15,campo:.92,hormigon:0xd8d4cc,pasto:[1.22,1.02,.84],arbol:[1.12,.96,.86],
  volumen:0,destFaro:2.2,destCola:.05,destCab:0,exposicion:.92,bloom:.05,contraste:.40,saturacion:.95,vineta:.18,sombras:[.0,.004,.014],medios:[.006,.002,-.006],altas:[.024,.010,-.016]},
 noche:{...base,densidad:.0011,cielo:'qwantani_moonrise_puresky',giro:4.6,cieloK:.12,tope:12,topeReflejo:1.2,topeMuestra:22,ambiente:.22,banda:.05,niebla:[.030,.058,.120],tinteCielo:[.8,.95,1.25],satCielo:1.1,sube:1,
  sol:.3,solColor:[.6,.75,1],solAlt:.5,solAz:2.6,solTam:.02,cabezal:800,faro:240,cola:5,mojado:.9,asfalto:.8,campo:.32,hormigon:0xcfcbc4,pasto:[.44,.50,.42],arbol:[1.6,1.7,1.1],
  volumen:.00016,destFaro:40,destCola:5,destCab:30,exposicion:1.15,bloom:.11,contraste:.2,saturacion:1.06,vineta:.25,sombras:[.0,.006,.022],medios:[-.004,0,.008],altas:[.01,.004,-.008]},
};
export const ENCUADRE={
 escritorio:{fov:38,fuga:[.72,.57],x:.9,alto:3.5,deriva:[.22,.1],giroGR:0},
 movil:{fov:56,fuga:[.60,.60],x:.9,alto:3.6,deriva:[.18,.1],giroGR:0},
};
