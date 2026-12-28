// El video de la portada: elige el archivo que le conviene a cada equipo, lo hace andar solo mientras se ve y, al cambiar de
// tema, pasa al otro video en el mismo cuadro. Lo que se ve sin este script es el poster (RutaViva.astro).
import type { Tema } from '@/lib/tema';

const CLAVE = 'covicen-ruta-quieta';
const AV1 = 'video/mp4; codecs="av01.0.12M.10"';
const temaActual = (): Tema => (document.documentElement.dataset.tema === 'claro' ? 'claro' : 'oscuro');

/** AV1 pesa la mitad, pero sin decodificador propio gasta batería y se traba: ahí conviene el H.264 de siempre. */
const andaBienAv1 = async (width: number, height: number) => {
  try {
    const r = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType: AV1, width, height, bitrate: 4_000_000, framerate: 30 } });
    return r.supported && r.smooth && r.powerEfficient;
  } catch { return false; }
};
const elegir = async (): Promise<string> => {
  if (matchMedia('(orientation: portrait)').matches) return (await andaBienAv1(1080, 1920)) ? 'alta-av1' : 'alta-h264';
  if (innerWidth * devicePixelRatio > 2000 && (await andaBienAv1(2560, 1440))) return '1440-av1';
  return (await andaBienAv1(1920, 1080)) ? '1080-av1' : '1080-h264';
};

const iniciar = () => {
  const raiz = document.querySelector<HTMLElement>('[data-ruta-viva]:not([data-listo])');
  if (!raiz) return;
  raiz.dataset.listo = '';
  const boton = document.querySelector<HTMLButtonElement>('[data-ruta-boton]');
  const video = (t: Tema) => raiz.querySelector<HTMLVideoElement>(`[data-tema-video="${t}"]`)!;
  const ahorro = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  let guardado: string | null = null;
  try { guardado = localStorage.getItem(CLAVE); } catch { /* sin storage: vale lo que diga el sistema */ }
  let quieta = guardado ? guardado === 'si' : ahorro || matchMedia('(prefers-reduced-motion: reduce)').matches;
  let aLaVista = true;
  let archivo: Promise<string> | undefined;

  const cargar = async (v: HTMLVideoElement) => {
    if (v.dataset.pedido !== undefined) return;
    v.dataset.pedido = '';
    const fuentes = JSON.parse(v.dataset.fuentes ?? '{}') as Record<string, string>;
    v.addEventListener('playing', () => { v.dataset.andando = ''; }, { once: true });
    v.muted = true;
    v.preload = 'auto';
    v.src = fuentes[await (archivo ??= elegir())] ?? '';
  };
  const acomodar = async () => {
    const actual = video(temaActual());
    if (quieta || !aLaVista) { raiz.querySelectorAll('video').forEach((v) => v.pause()); return; }
    await cargar(actual);
    // Si el navegador no lo deja arrancar solo (ahorro de batería), queda el poster y no pasa nada.
    actual.play().catch(() => undefined);
  };
  const pintarBoton = () => {
    if (!boton) return;
    boton.hidden = false;
    boton.dataset.quieta = String(quieta);
    boton.setAttribute('aria-label', quieta ? 'Reproducir el video de fondo' : 'Pausar el video de fondo');
  };
  boton?.addEventListener('click', () => {
    quieta = !quieta;
    try { localStorage.setItem(CLAVE, quieta ? 'si' : 'no'); } catch { /* dura la visita */ }
    pintarBoton();
    void acomodar();
  });

  document.addEventListener('tema:cambio', () => {
    const nuevo = video(temaActual());
    const viejo = video(temaActual() === 'claro' ? 'oscuro' : 'claro');
    const igualar = () => { if (viejo.readyState > 0) nuevo.currentTime = viejo.currentTime; };
    if (nuevo.readyState > 0) igualar();
    else nuevo.addEventListener('loadedmetadata', igualar, { once: true });
    // Pausada también tiene que mostrar el mismo cuadro: se carga aunque no ande, salvo que nunca haya andado.
    if (quieta && viejo.dataset.andando !== undefined) void cargar(nuevo).then(() => { nuevo.dataset.andando = ''; });
    void acomodar();
    window.setTimeout(() => { if (viejo !== video(temaActual())) viejo.pause(); }, 1000);
  });
  // El otro video se empieza a bajar cuando el puntero o el foco llegan al botón del tema: antes sería gastar datos de más.
  const anticipar = (e: Event) => {
    if (quieta || !(e.target as Element | null)?.closest?.('[data-tema-boton]')) return;
    void cargar(video(temaActual() === 'claro' ? 'oscuro' : 'claro'));
  };
  for (const evento of ['pointerover', 'focusin', 'touchstart']) document.addEventListener(evento, anticipar, { passive: true });

  new IntersectionObserver(([e]) => { aLaVista = e!.isIntersecting; if (raiz.dataset.arranco !== undefined) void acomodar(); }).observe(raiz);
  pintarBoton();
  const arrancar = () => { raiz.dataset.arranco = ''; void acomodar(); };
  // Después del `load`: el video no le compite a lo que la página necesita para mostrarse.
  if (document.readyState === 'complete') arrancar();
  else window.addEventListener('load', arrancar, { once: true });
};
document.addEventListener('astro:page-load', iniciar);

export {};
