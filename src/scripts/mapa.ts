// El mapa vivo. Al tocar una estación se muestra su ficha y el auto de Covicen viaja hasta ella; «Recorrer» lo lleva de
// punta a punta de una ruta; al tocar un incidente va hasta ahí y se abre el detalle. Alrededor va y viene el tránsito, y
// las barreras de los peajes se levantan cuando pasa alguien. Sin JS, cada estación enlaza a su página y todas las
// tarjetas quedan visibles: esto es solo mejora.
//
// Un solo reloj (latido) mueve todo, y se detiene si el mapa no se ve, si la pestaña está oculta o con «Pausar
// animación». Con «reducir movimiento» arranca en pausa: el auto y la cámara aparecen en su lugar, sin viajar.
import { iconosDe } from '@/lib/estado-dom';
import { vigilarEstado } from '@/lib/estado-en-vivo';
import type { EstadoRuta } from '@/lib/datos/esquemas';
import type { GeometriaKm } from '@/lib/geometria-km';
import { pintarFicha, pintarIncidentes, resumen } from '@/lib/incidentes-dom';
import { agruparIncidentes, RADIO_GRUPO } from '@/lib/incidentes-mapa';
import { caminoEntre, conParada, continuarDesde, duracionViaje, enLaRed, ESTACIONADO, posicionEn, puntosDe, recorrido, suave, type Muestra, type Punto, type Red } from '@/lib/red';
import { avanzar, barrerasAbiertas, carrilesDe, flotaDe, lugarDe, type Carril, type Vehiculo } from '@/lib/transito';

const SVG = 'http://www.w3.org/2000/svg';
const reducirMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const leer = <T>(texto: string | undefined, si: T): T => {
  try {
    return texto ? (JSON.parse(texto) as T) : si;
  } catch {
    return si;
  }
};
const numeros = (texto: string | null | undefined) => (texto ?? '').split(' ').map(Number);
// La posición que dejó el componente en el atributo: translate(x y) rotate(a).
const leerPosicion = (auto: SVGGElement): Muestra | null => {
  const m = /translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)/.exec(auto.getAttribute('transform') ?? '');
  return m ? { x: Number(m[1]), y: Number(m[2]), angulo: Number(m[3]), d: 0 } : null;
};

type Viaje = { camino: string[]; muestras: Muestra[]; recorrido: number; fin: number; duracion: number; lleva: number; destino: string; paseo: boolean };
type Vista = { x: number; y: number; ancho: number };
/** Un marco más angosto que esto es un celular: la cámara se acerca y sigue al auto. */
const MARCO_ANGOSTO = 600;
/** Cuánto camino se ve de cerca, en unidades del dibujo. */
const ANCHO_CERCA = 330;

let soltar: Array<() => void> = [];

const montar = (raiz: HTMLElement) => {
  const balizas = [...raiz.querySelectorAll<SVGAElement>('[data-estacion]')];
  const tarjetas = [...raiz.querySelectorAll<HTMLElement>('[data-tarjeta-estacion]')];
  const maqueta = raiz.querySelector<HTMLElement>('[data-maqueta]');
  const svg = raiz.querySelector<SVGSVGElement>('svg[data-red]');
  if (!balizas.length || !tarjetas.length || !maqueta || !svg) return;
  const auto = raiz.querySelector<SVGGElement>('[data-auto]');
  const cuerpo = raiz.querySelector<SVGGElement>('[data-auto-cuerpo]');
  const paisaje = raiz.querySelector<SVGSVGElement>('[data-paisaje]');
  const botonesIr = [...raiz.querySelectorAll<HTMLButtonElement>('[data-ir]')];
  const botonPausa = raiz.querySelector<HTMLButtonElement>('[data-pausa]');
  const botonTodo = raiz.querySelector<HTMLButtonElement>('[data-ver-todo]');
  const ficha = raiz.querySelector<HTMLElement>('[data-ficha-incidente]');
  raiz.querySelector('[data-controles]')?.removeAttribute('hidden');
  let red = leer<Red>(svg.dataset.red, { ciudades: [], trazados: [] });
  let estacion = auto?.dataset.estacionAuto ?? '';
  let posicion = auto ? leerPosicion(auto) : null;
  let animado = !reducirMovimiento();
  let seVe = false;
  let cuadro = 0;
  let antes = 0;
  let viaje: Viaje | null = null;

  const elegir = (slug: string) => {
    tarjetas.forEach((t) => { t.hidden = t.dataset.tarjetaEstacion !== slug; });
    for (const b of [...balizas, ...botonesIr]) {
      if ((b.dataset.estacion ?? b.dataset.ir) === slug) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
  };

  // --- La cámara -------------------------------------------------------------------------------------------------
  const [ex = 0, ey = 0, ew = 1, eh = 1] = numeros(svg.getAttribute('viewBox'));
  const region = numeros(paisaje?.dataset.region);
  let lejos = false;
  let libre: Punto | null = null;            // adonde la persona llevó el mapa con el dedo (solo a pantalla completa)
  let foco: Punto = posicion ?? { x: ex + ew / 2, y: ey + eh / 2 };
  let vista: Vista = { x: ex + ew / 2, y: ey + eh / 2, ancho: ew };
  // El tamaño del marco se guarda: preguntarlo en cada cuadro, después de mover algo, obliga al navegador a recalcular todo.
  let marco = { w: 1, h: 1 };
  const medir = () => { marco = { w: maqueta.clientWidth || 1, h: maqueta.clientHeight || 1 }; };
  medir();
  const angosto = () => marco.w < MARCO_ANGOSTO;
  const objetivo = (): Vista => {
    const razon = marco.h / marco.w;
    if (!angosto() || lejos) return { x: ex + ew / 2, y: ey + eh / 2, ancho: angosto() ? ew + 10 : Math.max(ew, eh / razon) };
    const alto = ANCHO_CERCA * razon;
    const centro = libre ?? (viaje && posicion ? posicion : foco);
    // Con la ficha abierta, que en el celular ocupa la parte de abajo, lo elegido sube a la parte libre.
    const y = centro.y + (ficha && !ficha.hidden ? alto * 0.22 : 0);
    return { x: Math.min(Math.max(centro.x, ex + ANCHO_CERCA / 2 - 30), ex + ew - ANCHO_CERCA / 2 + 60), y, ancho: ANCHO_CERCA };
  };
  if (paisaje && region.length === 4) {
    // El paisaje se dibuja una sola vez, entero, y la cámara lo corre con un transform: moverse no obliga a redibujarlo.
    paisaje.setAttribute('viewBox', region.join(' '));
    Object.assign(paisaje.style, { inset: '0 auto auto 0', width: `${region[2]}px`, height: `${region[3]}px`, maxWidth: 'none', transformOrigin: '0 0' });
  }
  const mirar = (v: Vista) => {
    vista = v;
    const { w, h } = marco;
    const u = v.ancho / w, x = v.x - v.ancho / 2, y = v.y - (h * u) / 2;
    svg.setAttribute('viewBox', `${x.toFixed(2)} ${y.toFixed(2)} ${v.ancho.toFixed(2)} ${(h * u).toFixed(2)}`);
    maqueta.style.setProperty('--u', u.toFixed(4));
    maqueta.toggleAttribute('data-lejos', u > 1.7);
    if (paisaje) paisaje.style.transform = `scale(${(1 / u).toFixed(5)}) translate(${(region[0]! - x).toFixed(2)}px, ${(region[1]! - y).toFixed(2)}px)`;
  };
  const seguir = (dt: number) => {
    const o = objetivo(), k = 1 - Math.exp(-dt * 5);
    if (Math.abs(o.x - vista.x) + Math.abs(o.y - vista.y) + Math.abs(o.ancho - vista.ancho) < 0.05) return;
    mirar({ x: vista.x + (o.x - vista.x) * k, y: vista.y + (o.y - vista.y) * k, ancho: vista.ancho + (o.ancho - vista.ancho) * k });
  };

  // --- El auto de Covicen ----------------------------------------------------------------------------------------
  let lado = 4.4;
  const ubicar = (m: Muestra, dt = 1) => {
    posicion = m;
    auto?.setAttribute('transform', `translate(${m.x.toFixed(2)} ${m.y.toFixed(2)}) rotate(${m.angulo.toFixed(1)})`);
    // Va por su mano. En la autopista, con cantero, la mano queda más lejos del eje: pasa de una a otra de a poco.
    const en = enLaRed(red, m);
    lado += ((en ? red.trazados[en.trazado]!.lado ?? 3 : 3) - lado) * Math.min(1, dt * 4);
    const escala = Math.min(2, Math.max(0.86, (vista.ancho / marco.w) * 0.86));
    cuerpo?.setAttribute('transform', `translate(0 ${lado.toFixed(2)}) scale(${escala.toFixed(3)})`);
  };
  const latir = (slug: string) => {
    const b = balizas.find((x) => x.dataset.estacion === slug);
    if (!b || !animado) return;
    b.classList.remove('llegada');
    void b.getBoundingClientRect(); // reinicia la animación si ya estaba puesta
    b.classList.add('llegada');
    b.addEventListener('animationend', () => b.classList.remove('llegada'), { once: true });
  };
  /** Sale por `camino`. Un viaje común frena antes del peaje para no taparlo; un paseo llega hasta la punta de la ruta. */
  const salir = (camino: string[], destino: string, paseo = false) => {
    viaje = null;
    if (!auto || !posicion || !camino.length) return;
    const muestras = recorrido([{ x: posicion.x, y: posicion.y }, ...puntosDe(red, camino)], { rumbo: posicion.angulo });
    const fin = Math.max(0, muestras[muestras.length - 1]!.d - (paseo ? 0 : ESTACIONADO));
    if (!animado) {
      ubicar(posicionEn(muestras, fin));
      estacion = destino;
      mirar(objetivo());
      return;
    }
    viaje = { camino, muestras, recorrido: 0, fin, duracion: paseo ? 900 + fin * 11 : duracionViaje(fin) * 1.25, lleva: 0, destino, paseo };
    despertar();
  };
  /** El camino hasta `destino`. En pleno viaje, el auto termina el tramo en curso y sigue desde ahí. */
  const caminoA = (destino: string) =>
    viaje ? continuarDesde(red, viaje.camino, viaje.muestras, viaje.recorrido, destino).camino : caminoEntre(red, estacion, destino);
  const viajar = (destino: string) => {
    if (viaje || destino !== estacion) salir(caminoA(destino), destino);
    else if (!animado) mirar(objetivo());
  };
  const moverAuto = (dt: number) => {
    if (!viaje) return;
    const v = viaje;
    v.lleva = Math.min(1, v.lleva + (dt * 1000) / v.duracion);
    v.recorrido = (v.paseo ? (1 - Math.cos(Math.PI * v.lleva)) / 2 : suave(v.lleva)) * v.fin;
    ubicar(posicionEn(v.muestras, v.recorrido), dt);
    if (v.paseo) {
      const cerca = balizas.find((b) => { const p = puntoDe(b.dataset.estacion!); return p && Math.hypot(p.x - posicion!.x, p.y - posicion!.y) < 24; });
      if (cerca && !cerca.hasAttribute('aria-current')) { elegir(cerca.dataset.estacion!); latir(cerca.dataset.estacion!); }
    }
    if (v.lleva < 1) return;
    viaje = null;
    estacion = v.destino;
    foco = puntoDe(v.destino) ?? foco;
    raiz.querySelectorAll('[data-recorrer]').forEach((b) => b.removeAttribute('aria-current'));
    latir(v.destino);
  };
  const puntoDe = (slug: string) => red.ciudades.find((c) => c.slug === slug)?.mapa;

  // --- El tránsito, las barcazas y las barreras ------------------------------------------------------------------
  const capaTransito = raiz.querySelector<SVGGElement>('[data-transito]');
  const capaRio = raiz.querySelector<SVGGElement>('[data-barcazas]');
  const barreras = new Map(balizas.flatMap((b) => [...b.querySelectorAll<SVGElement>('.barrera')].map((el, mano) => [`${b.dataset.estacion}:${mano}`, el] as const)));
  const operativas = balizas.filter((b) => b.dataset.estadoOperativo === 'operativa').flatMap((b) => { const p = puntoDe(b.dataset.estacion!); return p ? [{ slug: b.dataset.estacion!, ...p }] : []; });
  const flota = flotaDe(carrilesDe(red, operativas));
  const muestrasRio = recorrido(leer<Punto[]>(svg.dataset.rio, []), { radio: 40 });
  const rio: Carril | null = muestrasRio.length ? { muestras: muestrasRio, largo: muestrasRio[muestrasRio.length - 1]!.d, lado: 3.5, peajes: [], mano: 0 } : null;
  const barcazas: Vehiculo[] = rio ? [0.34, 0.62].map((d) => ({ carril: rio, d: d * rio.largo, clase: 0 })) : [];
  const prefijo = svg.getAttribute('aria-labelledby') ?? '';
  const dibujar = (capa: SVGGElement | null, vehiculos: Vehiculo[], cual: (v: Vehiculo) => string) =>
    vehiculos.map((v) => {
      const u = document.createElementNS(SVG, 'use');
      u.setAttribute('href', `#${prefijo}-${cual(v)}`);
      u.setAttribute('color', `var(--mapa-auto-${(v.clase % 3) + 1})`);
      capa?.append(u);
      return u;
    });
  const autos = dibujar(capaTransito, flota, (v) => (v.clase === 1 || v.clase === 4 ? 'transito-camion' : 'transito-auto'));
  const barcos = dibujar(capaRio, barcazas, () => 'barcaza');
  const poner = (el: SVGElement, v: Vehiculo) => {
    const l = lugarDe(v);
    // Donde está el auto de Covicen, el que va por la misma mano se hace a un lado: nunca se ven encimados.
    const giro = posicion ? Math.abs((((l.angulo - posicion.angulo) % 360) + 540) % 360 - 180) : 180;
    const tapado = posicion && giro < 90 && Math.hypot(l.x - posicion.x, l.y - posicion.y) < 24;
    el.setAttribute('transform', `translate(${l.x.toFixed(2)} ${l.y.toFixed(2)}) rotate(${l.angulo.toFixed(1)})`);
    el.setAttribute('opacity', (tapado ? 0 : l.opacidad).toFixed(2));
  };
  const moverTransito = (dt: number) => {
    flota.forEach((v, i) => { avanzar(v, dt); poner(autos[i]!, v); });
    barcazas.forEach((v, i) => { avanzar(v, dt / 5); poner(barcos[i]!, v); });
    const abiertas = barrerasAbiertas(flota);
    for (const o of operativas) {
      if (posicion && viaje && Math.hypot(o.x - posicion.x, o.y - posicion.y) < 44) { abiertas.add(`${o.slug}:0`); abiertas.add(`${o.slug}:1`); }
    }
    barreras.forEach((el, clave) => el.toggleAttribute('data-abierta', abiertas.has(clave)));
  };

  // --- El reloj ---------------------------------------------------------------------------------------------------
  const andando = () => animado && seVe && document.visibilityState === 'visible';
  const latido = (ahora: number) => {
    cuadro = 0;
    if (!andando() || !raiz.isConnected) return;
    const dt = Math.min(0.05, (ahora - antes) / 1000);
    antes = ahora;
    moverAuto(dt);
    moverTransito(dt);
    seguir(dt);
    cuadro = requestAnimationFrame(latido);
  };
  function despertar() {
    if (cuadro || !andando()) return;
    antes = performance.now();
    cuadro = requestAnimationFrame(latido);
  }
  const animar = (si: boolean) => {
    animado = si;
    maqueta.toggleAttribute('data-quieto', !si);
    const texto = botonPausa?.querySelector('[data-pausa-texto]');
    if (texto) texto.textContent = si ? 'Pausar animación' : 'Activar animación';
    botonPausa?.toggleAttribute('data-en-pausa', !si);
    if (si) despertar();
  };

  // --- Los incidentes ---------------------------------------------------------------------------------------------
  const capa = raiz.querySelector<SVGGElement>('[data-marcadores-estado]');
  const letrero = raiz.querySelector<HTMLElement>('[data-incidentes-resumen]');
  const geo = leer<GeometriaKm>(svg.dataset.geometriaKm, {});
  const iconos = iconosDe(raiz);
  let estado: EstadoRuta | null = null;
  let firma = '';
  let pinAbierto: SVGElement | null = null;
  const cerrar = (devolver = false) => {
    if (!ficha || ficha.hidden) return;
    ficha.hidden = true;
    pinAbierto?.setAttribute('aria-expanded', 'false');
    if (devolver) (pinAbierto?.isConnected ? pinAbierto : balizas[0]!).focus({ preventScroll: true });
    pinAbierto = null;
    if (!animado) mirar(objetivo());
  };
  const pintar = () => {
    if (!capa) return;
    const avisos = estado?.disponible ? estado.incidentes ?? [] : [];
    // Un ícono mide lo mismo en pantalla con cualquier acercamiento: de lejos, juntan más.
    const grupos = agruparIncidentes(avisos, geo, Math.max(RADIO_GRUPO, (objetivo().ancho / marco.w) * 46));
    // Si no cambió nada no se toca: repintar cerraría la ficha y le sacaría el foco a quien la está leyendo.
    const nueva = JSON.stringify(grupos);
    if (nueva === firma) return;
    firma = nueva;
    cerrar(ficha?.contains(document.activeElement));
    pintarIncidentes(capa, grupos, iconos, (g, pin) => {
      if (!ficha) return;
      cerrar();
      pintarFicha(ficha, g, iconos);
      ficha.dataset.lado = g.punto.x < vista.x ? 'derecha' : 'izquierda';
      ficha.hidden = false;
      ficha.scrollTop = 0;
      ficha.focus({ preventScroll: true });
      pin.setAttribute('aria-expanded', 'true');
      pinAbierto = pin;
      const slug = `@${g.punto.x},${g.punto.y}`;
      foco = g.punto;
      red = conParada(red, slug, g.punto);
      viajar(slug);
    });
  };
  const alLlegar = (nuevo: EstadoRuta | null) => {
    estado = nuevo;
    pintar();
    const texto = resumen(nuevo?.disponible ? (nuevo.incidentes ?? []).length : null);
    if (letrero && letrero.textContent !== texto) letrero.textContent = texto;
    letrero?.toggleAttribute('data-con-avisos', Boolean(nuevo?.disponible && nuevo.incidentes?.length));
  };

  // --- Lo que toca la gente -----------------------------------------------------------------------------------------
  const ir = (slug: string) => {
    cerrar();
    libre = null;
    foco = puntoDe(slug) ?? foco;
    elegir(slug);
    viajar(slug);
  };
  balizas.forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); ir(b.dataset.estacion!); }));
  botonesIr.forEach((b) => b.addEventListener('click', () => ir(b.dataset.ir!)));
  raiz.querySelectorAll<HTMLButtonElement>('[data-recorrer]').forEach((b) => b.addEventListener('click', () => {
    const nodos = red.trazados[Number(b.dataset.recorrer)]?.ciudades;
    if (!nodos || !auto || !posicion) return;
    cerrar();
    libre = null;
    const largo = (camino: string[]) => { const m = recorrido(puntosDe(red, camino)); return m[m.length - 1]?.d ?? 0; };
    // Arranca por la punta que le queda más cerca.
    const [ida, vuelta] = [caminoA(nodos[0]!), caminoA(nodos[nodos.length - 1]!)];
    const camino = largo(ida) <= largo(vuelta) ? [...ida, ...nodos.slice(1)] : [...vuelta, ...[...nodos].reverse().slice(1)];
    animar(true);
    raiz.querySelectorAll('[data-recorrer]').forEach((x) => x.removeAttribute('aria-current'));
    b.setAttribute('aria-current', 'true');
    salir(camino, camino[camino.length - 1]!, true);
  }));
  botonPausa?.addEventListener('click', () => animar(!animado));
  botonTodo?.addEventListener('click', () => {
    lejos = !lejos;
    libre = null;
    botonTodo.querySelector('[data-ver-todo-texto]')!.textContent = lejos ? 'Acercar' : 'Ver todo';
    if (!animado) mirar(objetivo());
    pintar();
  });
  ficha?.querySelector('[data-ficha-cerrar]')?.addEventListener('click', () => cerrar(true));
  raiz.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(true); });
  maqueta.addEventListener('click', (e) => { if (!(e.target as Element).closest('.pin, [data-ficha-incidente], [data-estacion]')) cerrar(); });

  // --- A pantalla completa, en el celular ---------------------------------------------------------------------------
  // El mismo mapa se muda al diálogo y vuelve: conserva el auto, el viaje y los incidentes. El hueco guarda el alto para
  // que la página no salte. <dialog> y no la pantalla completa del navegador, que el iPhone solo permite en videos.
  const dialogo = raiz.querySelector<HTMLDialogElement>('[data-mapa-dialogo]');
  const abrir = raiz.querySelector<HTMLButtonElement>('[data-abrir-mapa]');
  const figura = maqueta.closest<HTMLElement>('figure');
  if (dialogo && abrir && figura) {
    const hueco = figura.parentElement!;
    abrir.hidden = false;
    abrir.addEventListener('click', () => {
      hueco.style.height = `${hueco.offsetHeight}px`;
      raiz.toggleAttribute('data-ampliado');
      dialogo.append(figura);
      dialogo.showModal();
    });
    dialogo.querySelector('[data-cerrar-mapa]')?.addEventListener('click', () => dialogo.close());
    // Escape (o «atrás» en Android) cierra primero la ficha del incidente, si está abierta.
    dialogo.addEventListener('cancel', (e) => { if (ficha && !ficha.hidden) { e.preventDefault(); cerrar(true); } });
    dialogo.addEventListener('close', () => {
      cerrar();
      libre = null;
      hueco.append(figura);
      hueco.style.height = '';
      raiz.toggleAttribute('data-ampliado');
      abrir.focus({ preventScroll: true });
    });
    ficha?.querySelector('a')?.addEventListener('click', () => dialogo.close());
    // Mover el mapa con el dedo. Un toque quieto sigue siendo un toque: recién desde 8 px es un arrastre.
    // Sin dedo ni botón apretado no hay arrastre: por eso no hace falta escuchar el final.
    let toque: { x: number; y: number; c: Vista; movio: boolean } | null = null;
    maqueta.addEventListener('pointerdown', (e) => {
      toque = dialogo.open && !lejos && !(e.target as Element).closest('[data-ficha-incidente]') ? { x: e.clientX, y: e.clientY, c: vista, movio: false } : null;
    });
    maqueta.addEventListener('pointermove', (e) => {
      if (!toque || !e.buttons) return;
      const dx = e.clientX - toque.x, dy = e.clientY - toque.y, u = vista.ancho / marco.w;
      if (!toque.movio && Math.hypot(dx, dy) < 8) return;
      toque.movio = true;
      libre = { x: toque.c.x - dx * u, y: Math.min(Math.max(toque.c.y - dy * u, ey), ey + eh) };
      mirar(objetivo());
      pintar();
    });
  }

  // --- Arranque -----------------------------------------------------------------------------------------------------
  const inicial = balizas.find((b) => b.dataset.estacion === estacion) ?? balizas.find((b) => b.dataset.estadoOperativo === 'operativa') ?? balizas[0]!;
  elegir(inicial.dataset.estacion!);
  foco = puntoDe(inicial.dataset.estacion!) ?? foco;
  mirar(objetivo());
  if (posicion) ubicar(posicion);
  moverTransito(0);
  if (!animado) animar(false);
  // La entrada: el CSS esconde la traza mientras data-dibujo sea «espera» y la dibuja una vez, cuando el mapa se ve.
  if (animado) maqueta.dataset.dibujo = 'espera';
  const observador = new IntersectionObserver((entradas) => {
    seVe = entradas.some((e) => e.isIntersecting);
    if (entradas.some((e) => e.intersectionRatio >= 0.2) && maqueta.dataset.dibujo === 'espera') maqueta.dataset.dibujo = 'listo';
    despertar();
  }, { threshold: [0, 0.2] });
  observador.observe(maqueta);
  const medidor = new ResizeObserver(() => { medir(); mirar(objetivo()); pintar(); });
  medidor.observe(maqueta);
  document.addEventListener('visibilitychange', despertar);
  soltar.push(() => { observador.disconnect(); medidor.disconnect(); cancelAnimationFrame(cuadro); document.removeEventListener('visibilitychange', despertar); });
  if (svg.dataset.estadoUrl) soltar.push(vigilarEstado(svg.dataset.estadoUrl, alLlegar));
};

const iniciar = () => {
  // Lo que quedó de la página anterior (navegación del ClientRouter) se suelta.
  soltar.forEach((f) => f());
  soltar = [];
  document.querySelectorAll<HTMLElement>('[data-mapa-interactivo]:not([data-montado])').forEach((r) => { r.dataset.montado = ''; montar(r); });
};
document.addEventListener('astro:page-load', iniciar);

export {};
