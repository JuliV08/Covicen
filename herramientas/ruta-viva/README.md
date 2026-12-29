# La ruta de la portada

El fondo de la home es una autopista de día o de noche, según el tema. Está escrita en código (Three.js) y se renderiza a
video, cuadro por cuadro, en un Chrome sin ventana con la placa de video. No la filmó nadie ni la hizo una IA de video.

Nada de esta carpeta llega al sitio. El sitio usa solo lo que queda en `src/assets/ruta-viva/`.

| Archivo | Qué hace |
|---|---|
| `config.js` | Los ajustes: luz, color, niebla, tránsito y encuadre. Es lo primero que se toca. |
| `escena.js` | La escena, los reflejos, la luz volumétrica, el desenfoque de movimiento y la corrección de color. |
| `luces.glsl.js` | Las luces de las columnas y de los vehículos, compartidas por todos los materiales. |
| `render.mjs` | Abre Chrome, recibe los cuadros y se los pasa a ffmpeg. |
| `codificar.py` | Arma los videos de la web, los posters y el «peor cuadro» de las pruebas de contraste. |

## Rehacerla

Hace falta Node, ffmpeg, Chrome, Python con numpy y Pillow, y una placa de video de verdad.

1. Copiar esta carpeta fuera del repo y correr ahí `npm install three@0.180.0`.
2. Bajar los modelos y las texturas a `assets/` (abajo).
3. Probar un cuadro: `node render.mjs salida=x.png modo=noche cuadros=210 N=8 W=1600 H=900 enc=escritorio`.
4. Los cuatro videos: `modo=dia|noche`, `enc=escritorio` (2560×1440, `N=24`) y `enc=movil` (1080×1920, `N=20`), con
   `cuadros=0-479`, a `final/dia-esc.mp4`, `noche-esc.mp4`, `dia-mov.mp4` y `noche-mov.mp4`. Unos 15 minutos cada uno.
5. En el repo: `python herramientas/ruta-viva/codificar.py <carpeta>/final`, y después `pnpm test`.

Dos reglas para que no se rompa: el video dura 16 s y tiene que terminar donde empieza (todo lo que se mueve recorre un número
entero de vueltas), y el día y la noche comparten cámara y tránsito, porque el cambio de tema pasa de uno al otro en el mismo cuadro.

## De dónde salen los materiales

Todo CC0 (dominio público, sin atribución obligatoria):

- `assets/mod/`: modelos de tevy.dev (`<nombre>.glb` y sus versiones livianas `.1` y `.2`): family-sedan, pickup-truck, semi-truck, suv,
  hatchback, estate-car, highway-street-light, guardrail-section, grain-silos, power-pylon,
  meadow-grass-patch, grass-clump, wheat-patch.
- `assets/hdr/`: cielos 8K de Poly Haven: `kloofendal_48d_partly_cloudy_puresky` (día) y `qwantani_moonrise_puresky` (noche).
- `assets/tex/`: texturas 4K de Poly Haven (`_diff`, `_nor_gl`, `_rough`); la lista está al principio de `escena.js`.

## Los árboles

Los genera `arboles.js` con semilla fija: esqueleto de ramas, racimos de hojas dibujadas una por una y sombra propia adentro
de la copa. Hay eucaliptos, paraísos, álamos y maleza; los montes se ubican en la lista `MONTES` de `escena.js`. Cada tramo
cambia de detalle de a poco a lo largo del video, para que al cerrar el bucle quede igual al tramo que reemplaza: si se agrega
algo que se repite por tramos, comparar el cuadro 0 con el 480 (`cuadros=0-480 paso=240`), que tienen que dar iguales.
