// La cartelera de novedades de la portada (22/12/2026). Los carteles cuelgan de un carrito que corre por un riel, como la
// carga de una grúa: cada uno es un péndulo con su pivote en el carrito, así que las eslingas nunca se despegan.
// Con más de tres novedades el riel es un circuito y gira: siempre hay tres carteles de frente, planos y legibles, y los
// demás dan la vuelta por atrás. Arranca con las tres últimas. Sin este script (o en celular) quedan esas tres, quietas.
const VUELTA = 0.42; // radio de la curva del riel, en anchos de cartel: el mismo número que NovedadesRecientes.astro
const DURA = 1500, ESPERA = 7000;
const suave = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

const montar = (raiz: HTMLElement) => {
  const lista = raiz.querySelector<HTMLElement>('.cartelera')!;
  const carteles = [...lista.children].map((li) => ({ li: li as HTMLElement, brazo: li.querySelector<HTMLElement>('.colgante')!, x: 0, vel: 0, ang: 0, giro: 0 }));
  const n = carteles.length;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');
  const ancha = matchMedia('(min-width: 48rem)');
  const boton = (que: string) => raiz.querySelector<HTMLButtonElement>(`[data-mover="${que}"]`);
  let paso = 0, desde = 0, hasta = 0, inicio = -DURA, previo = 0, cuadro = 0;
  let gira = false, visible = false, encima = false, anda = !quieto.matches;

  const lugar = (p: number, ancho: number): [number, number] => {
    const a = Math.abs(p), lado = Math.sign(p), r = ancho * VUELTA;
    if (a <= 1) return [p * ancho, 0];
    const s = ((a - 1) / (n / 2 - 1)) * (Math.PI * r + ancho);
    if (s < Math.PI * r) return [lado * (ancho + r * Math.sin(s / r)), r * (Math.cos(s / r) - 1)];
    return [lado * (ancho - (s - Math.PI * r)), -2 * r];
  };
  /** Pone cada cartel en su lugar del riel; con `dt`, además lo hamaca según cuánto aceleró su carrito. */
  const pintar = (dt = 0) => {
    const ancho = (lista.clientWidth + 16) / 3;
    carteles.forEach((c, i) => {
      if (gira) {
        const p = ((((i - 1 - paso + n / 2) % n) + n) % n) - n / 2;
        const [x, z] = lugar(p, ancho);
        c.li.style.transform = `translate3d(${x.toFixed(1)}px, 0, ${z.toFixed(1)}px)`;
        c.li.style.setProperty('--lejos', (z / (-2 * ancho * VUELTA)).toFixed(3));
        c.li.inert = Math.abs(p) > 1.02;
        if (dt) { const vel = (x - c.x) / dt; c.giro += 0.036 * (vel - c.vel); c.vel = vel; }
        c.x = x;
      }
      c.giro += (-26 * c.ang - 1.9 * c.giro) * dt;
      c.ang = Math.max(-6, Math.min(6, c.ang + c.giro * dt));
      c.brazo.style.transform = Math.abs(c.ang) < 0.02 ? '' : `rotate(${c.ang.toFixed(3)}deg)`;
    });
  };
  const correr = (t: number) => {
    const dt = Math.min(0.032, Math.max(0.001, (t - previo) / 1000)), avance = Math.min(1, (t - inicio) / DURA);
    previo = t;
    paso = desde + (hasta - desde) * suave(avance);
    pintar(dt);
    if (avance < 1 || carteles.some((c) => Math.abs(c.ang) > 0.03 || Math.abs(c.giro) > 0.1)) { cuadro = requestAnimationFrame(correr); return; }
    cuadro = 0; carteles.forEach((c) => { c.ang = c.giro = c.vel = 0; }); pintar();
  };
  const arrancar = () => { if (!cuadro) { previo = performance.now(); cuadro = requestAnimationFrame(correr); } };
  const mover = (cuanto: number) => {
    desde = paso; hasta += cuanto; inicio = performance.now();
    if (quieto.matches) { paso = desde = hasta; inicio = -DURA; pintar(); } else arrancar();
  };
  const empujar = (c: (typeof carteles)[number], fuerza: number) => { if (!quieto.matches) { c.giro += fuerza; arrancar(); } };

  const pausa = boton('pausa');
  const rotular = () => { pausa?.setAttribute('aria-label', anda ? 'Detener el giro' : 'Girar solo'); pausa?.toggleAttribute('data-detenida', !anda); };
  boton('antes')?.addEventListener('click', () => { anda = false; rotular(); mover(-1); });
  boton('despues')?.addEventListener('click', () => { anda = false; rotular(); mover(1); });
  pausa?.addEventListener('click', () => { anda = !anda; rotular(); if (anda) mover(1); });
  rotular();

  const acomodar = () => {
    gira = n > 3 && ancha.matches;
    raiz.toggleAttribute('data-gira', gira);
    if (!gira) carteles.forEach((c) => { c.li.style.transform = ''; c.li.inert = false; });
    pintar();
  };
  ancha.addEventListener('change', acomodar);
  new ResizeObserver(() => { if (!cuadro) pintar(); }).observe(lista);
  acomodar();

  carteles.forEach((c, i) => c.li.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') empujar(c, i % 2 ? -9 : 9); }));
  ['pointerenter', 'focusin'].forEach((e) => lista.addEventListener(e, () => { encima = true; }));
  ['pointerleave', 'focusout'].forEach((e) => lista.addEventListener(e, () => { encima = false; }));
  // Al llegar a la sección, los carteles se mecen una vez, como recién colgados.
  new IntersectionObserver(([e]) => {
    if (e!.isIntersecting && !visible && !raiz.hasAttribute('data-vista')) { raiz.setAttribute('data-vista', ''); carteles.forEach((c, i) => empujar(c, 13 - i * 3)); }
    visible = e!.isIntersecting;
  }, { threshold: 0.35 }).observe(lista);
  const reloj = setInterval(() => {
    if (!raiz.isConnected) clearInterval(reloj);
    else if (gira && anda && visible && !encima && !document.hidden && !quieto.matches) mover(1);
  }, ESPERA);
};

document.addEventListener('astro:page-load', () => document.querySelectorAll<HTMLElement>('[data-cartelera]:not([data-montado])').forEach((r) => { r.setAttribute('data-montado', ''); montar(r); }));
