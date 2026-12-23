// La grúa de las novedades (23/12/2026): el riel es una viga reticulada de sección rectangular que da la vuelta, dibujada
// en perspectiva real. Se calcula al armar el sitio con la misma cámara que usa el CSS de NovedadesRecientes.astro para las
// tarjetas, así que carritos y riel coinciden en cualquier ancho. Todo en milésimas de «paso» (la distancia entre dos
// tarjetas de frente); la altura h se mide hacia arriba desde el riel, donde cuelgan los carritos.
export const CAMARA = { lejos: 3240, alto: 900 }; // distancia y altura de la cámara
const RADIO = 420, RECTO = 1000, ALTO = 92, ANCHO = 36;
const VUELTA = 4 * RECTO + 2 * Math.PI * RADIO;

type P = [number, number];
const proyectar = (x: number, h: number, z: number): P => { const k = CAMARA.lejos / (CAMARA.lejos - z); return [Math.round(x * k), Math.round((CAMARA.alto - h) * k)]; };
/** Punto del riel a `s` del centro del frente (hacia la derecha), corrido `fuera` hacia afuera de la vuelta. */
const enRiel = (s: number, fuera: number, h: number): P => {
  const lado = s < 0 ? -1 : 1, a = Math.abs(s), curva = Math.PI * RADIO;
  if (a <= RECTO) return proyectar(lado * a, h, fuera);
  if (a <= RECTO + curva) { const g = (a - RECTO) / RADIO, r = RADIO + fuera; return proyectar(lado * (RECTO + r * Math.sin(g)), h, -RADIO + r * Math.cos(g)); }
  return proyectar(lado * (2 * RECTO + curva - a), h, -2 * RADIO - fuera);
};
const linea = (ps: P[]) => `M${ps.map((p) => p.join(' ')).join('L')}`;
const tramo = (desde: number, hasta: number, paso: number) => { const n = Math.round((hasta - desde) / paso); return Array.from({ length: n + 1 }, (_, i) => desde + ((hasta - desde) * i) / n); };

/** Las piezas de media vuelta: la de adelante muestra su cara de afuera y la de atrás, la de adentro. */
const media = (frente: boolean) => {
  const cuarto = VUELTA / 4;
  const punto = frente ? enRiel : (s: number, f: number, h: number) => enRiel(s > 0 ? s - 2 * cuarto : s + 2 * cuarto, f, h);
  const cerca = frente ? ANCHO : -ANCHO;
  const fino = tramo(-cuarto, cuarto, 40), nudos = tramo(-cuarto, cuarto, 118);
  const cordon = (f: number, h: number) => fino.map((s) => punto(s, f, h));
  const zigzag = (f: number) => linea(nudos.map((s, i) => punto(s, f, i % 2 ? ALTO : 0)));
  return {
    cara: `${linea([...cordon(cerca, 0), ...cordon(cerca, ALTO).reverse()])}Z`,
    piso: `${linea([...cordon(cerca, ALTO), ...cordon(-cerca, ALTO).reverse()])}Z`,
    travesanos: nudos.map((s) => linea([punto(s, cerca, ALTO), punto(s, -cerca, ALTO)])).join(''),
    reticuladoLejos: zigzag(-cerca), reticulado: zigzag(cerca),
    cordonLejos: linea(cordon(-cerca, ALTO)), cordonAlto: linea(cordon(cerca, ALTO)), cordonBajo: linea(cordon(cerca, 0)),
  };
};
export const rielFrente = media(true);
export const rielFondo = media(false);

/** La viga recta, para cuando hay hasta tres novedades: la misma sección, vista de frente. */
const PUNTA = 1450;
export const viga = (() => {
  const nudos = tramo(-PUNTA, PUNTA, 118);
  const p = (x: number, h: number, f = ANCHO) => proyectar(x, h, f - ANCHO);
  return {
    cara: `${linea([p(-PUNTA, 0), p(PUNTA, 0), p(PUNTA, ALTO), p(-PUNTA, ALTO)])}Z`,
    piso: `${linea([p(-PUNTA, ALTO), p(PUNTA, ALTO), p(PUNTA, ALTO, -ANCHO), p(-PUNTA, ALTO, -ANCHO)])}Z`,
    travesanos: nudos.map((x) => linea([p(x, ALTO), p(x, ALTO, -ANCHO)])).join(''),
    reticuladoLejos: linea(nudos.map((x, i) => p(x, i % 2 ? 0 : ALTO, -ANCHO))), reticulado: linea(nudos.map((x, i) => p(x, i % 2 ? ALTO : 0))),
    cordonLejos: linea([p(-PUNTA, ALTO, -ANCHO), p(PUNTA, ALTO, -ANCHO)]), cordonAlto: linea([p(-PUNTA, ALTO), p(PUNTA, ALTO)]), cordonBajo: linea([p(-PUNTA, 0), p(PUNTA, 0)]),
  };
})();

/** Tensores de la punta de la torre a la viga. */
const APICE = 410;
const tensor = (s: number, fondo = false) => linea([proyectar(0, APICE, -RADIO), enRiel(fondo ? VUELTA / 2 - s : s, 0, ALTO)]);
export const tensoresFrente = [-760, 760].map((s) => tensor(s)).join('');
export const tensoresFondo = [-760, 760].map((s) => tensor(Math.abs(s), true)).join('') + linea([proyectar(0, APICE, -RADIO), enRiel(-(VUELTA / 2 - 760), 0, ALTO)]);

/** Torre plana (de frente a la cámara): `y` hacia abajo, con el riel en 0. */
const celosia = (ancho: number, desde: number, hasta: number, alto: number) => {
  const n = Math.round((hasta - desde) / alto), y = (i: number) => Math.round(desde + ((hasta - desde) * i) / n);
  return Array.from({ length: n }, (_, i) => `M-${ancho} ${y(i)}H${ancho}L-${ancho} ${y(i + 1)}M-${ancho} ${y(i)}L${ancho} ${y(i + 1)}`).join('');
};
export const torre = {
  mastil: celosia(40, -88, 640, 82),
  cabezal: [0, 1, 2, 3].map((i) => { const a = 40 - i * 8, b = 40 - (i + 1) * 8, y = -96 - i * 74; return `M-${a} ${y}H${a}L-${b} ${y - 74}M-${a} ${y}L${b} ${y - 74}`; }).join(''),
  brazo: ((nudos) => linea(nudos.map((x, i): P => [Math.round(x), i % 2 ? -72 : -20])))(tramo(-1384, 1384, 86)),
  tensores: [-1384, -720, 720, 1384].map((x) => `M0 -${APICE}L${x} -74`).join(''),
};
