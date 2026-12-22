# Dependencias y avisos de seguridad

Cómo se sacan los avisos de `pnpm audit` sin cambiar lo que se publica. Aprendido el **2026-11-29**, al limpiar 15
avisos altos que venían de antes (dependencias de astro, @tailwindcss/vite y @astrojs/sitemap). Ver
[[Como se publica la web]] para dónde corre cada control.

## Por qué quedan versiones viejas

- Los padres casi siempre ya aceptan la versión corregida (`^`): lo que la frena es **`pnpm-lock.yaml`**, que fija lo
  que se resolvió la última vez, y `--frozen-lockfile` (CI y Amplify) la mantiene para siempre.
- **Subir el padre no alcanza**: al resolver un paquete nuevo, pnpm reusa la versión que ya está en el lock si cumple
  el rango. Subiendo astro, `undici` quedó en 8.10.0 igual. Se arregla con `pnpm update <paquete>` (también sirve para
  dependencias indirectas), sin `overrides`.

## Cómo se prueba que no cambió nada

- Armar `dist` antes y después con la misma configuración y compararlos normalizando los nombres con hash y los sellos
  de hora del armado (dos armados seguidos solo difieren en eso). El script quedó en el informe del 29/11.
- **En Git Bash, `PUBLIC_BASE_PATH=/` se convierte en `C:/Program Files/Git/`** y el armado falla: correr con
  `MSYS_NO_PATHCONV=1`.
- Mirar también los tests de componentes: astro 7.3.0 a 7.3.5 mete `data-astro-source-file` y `data-astro-source-loc`
  en el HTML de los tests (Container API) y rompe 9 tests; desde 7.3.6 ya no (`mode !== "test"`).

## Lo que cambió de verdad al subir (y por qué se aceptó)

- **Zod 4.6 exige los segundos** en `z.iso.datetime()` con zona (la RFC 3339 los pide); hasta 4.4 eran opcionales. El
  aviso de Zod solo está corregido desde 4.6.6, así que no hay forma de quedarse con lo anterior: se regeneró el
  contrato (`pnpm contrato`) y el control a mano del estado de la traza (`src/lib/estado-en-vivo.ts`) pide segundos.
  Django siempre los manda.
- El minificador de Vite 8.4 reescribe los scripts en línea (un `return` temprano pasa a ternario): mismo
  comportamiento, unos bytes menos.
- Tailwind 4.3.5: `var(--x,)` pasa a `var(--x, )` y el `@supports` del respaldo de `@property` mira
  `margin-trim:block` (los Safari nuevos dejaron `margin-trim:inline`).

## Por qué astro quedó en 7.3.7 y no en 7.4

7.4.5 en adelante cambia el router de las transiciones (restauración del scroll al recargar y al volver), sube el JS
de 14,7 a 14,8 KB gz y pide Node 22.23.4 o más. 7.3.7 limpia todos los avisos altos y deja dos de astro mismo que acá
no aplican: uno bajo (etiquetas dinámicas con texto de afuera: las nuestras salen de literales) y uno moderado (el
endpoint de imágenes de `@astrojs/node`, que no usamos).

**Está trabado con `"astro": "~7.3.7"`** (29/11/2026), para que un `pnpm update` a secas no lo pase a 7.4 sin que nadie
lo decida. Antes de pasar a 7.4, mirar:
- **El scroll**: cambia cómo se recupera al recargar o al volver atrás. Probarlo en la web armada, no solo en los tests.
- **El Node**: pide 22.23.4 o más, y el CLI de astro corta el armado si no lo tiene. Revisar qué Node usa Amplify (el
  `nvm install 24` de `amplify.yml` termina en `|| echo` y, si falla, sigue con el de la imagen) y subir `engines`.
- **Lo que se gana**: con 7.4 se van los dos avisos que quedan, el bajo y el moderado.

## Cuando «Dependencias sin avisos altos» sale en rojo en un PR

- **No frena el merge, a propósito**: la regla de rama exige solo «Controles del sitio» (decidido el 29/11). Un aviso
  nuevo aparece un día cualquiera sin que el PR tenga la culpa, y si frenara trabaría también los arreglos urgentes.
- Si el PR no tocó `package.json` ni `pnpm-lock.yaml`, el aviso es ajeno: el PR se mergea con el sitio en verde y el
  aviso se arregla en **un PR propio, solo para subir la dependencia**, sin mezclarlo con otros cambios, con las
  compuertas completas y la comparación de `dist` de arriba. Pasos en `docs/deploy-produccion.md`, «La protección de
  rama en GitHub».

## 22/12/2026: `domutils`, dos avisos altos

Llega por `astro > svgo > css-select > domutils` y solo corre al armar el sitio, con nuestros propios SVG. El arreglo está
desde la 4.1.0 y `svgo` 4.1.0 todavía pide `css-select` 6 (que trae `domutils` 3). Va con dos reemplazos en `package.json`
(`pnpm.overrides`): `svgo>css-select` a `^7.0.0` y `domutils@^4.0.0` a `^4.1.0`. Comparado el `dist` de antes y después:
idéntico salvo la hora de armado. **Sacarlos** cuando `svgo` pida `css-select` 7 por su cuenta.
