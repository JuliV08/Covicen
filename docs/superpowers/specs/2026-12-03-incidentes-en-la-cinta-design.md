# Los incidentes de la ruta en la cinta de avisos

Pedido de Juli del 3/12/2026: un incidente se carga una sola vez en el panel y a los pocos minutos sale en «El tramo»
**y en la cinta de la portada**. Tienen que estar en la web antes de los 30 minutos.

## Enfoques
- **A (elegido):** la cinta consulta en el navegador la misma API del estado de la traza que «El tramo» y suma los
  incidentes en curso. Sale en minutos, no pide cambios en el sistema ni rearmar la web.
- B: el sistema avisa a la web y se rearma con cada incidente. Más lento, y un armado frenado deja la cinta vieja.

## Qué hace
- Se prende con los mismos interruptores que el estado de la traza (`urlEstadoEnVivo()`). Apagado, la web sale igual
  que hoy, byte a byte.
- Muestra todo lo que la API manda en `incidentes` (lo que está en curso). Los `programados` no.
- Van **antes** de los avisos fijos, primero los cortes, después precaución, después información.
- Texto: `{título}: {ruta}, km {km} · {descripción}`, sin las partes que falten, cortado en una palabra a 160
  caracteres con «…». Corte y precaución llevan el punto amarillo (`tono: 'vial'`).
- Cada uno enlaza al estado de la traza en «El tramo».
- Consulta al entrar, cada 2 minutos con la pestaña a la vista y al volver a ella (lo mismo que «El tramo»). En
  «El tramo» no se pide dos veces si se puede compartir sin enredar el código.
- Si la API falla, tarda o dice `disponible: false`, la cinta queda con los avisos fijos. Ante un fallo, se sigue la
  misma política que «El tramo» sobre lo último que se mostró.
- Los textos vienen de personas: se escriben con `textContent`, nunca como HTML.
- Se mantiene lo que la cinta ya hace: el empalme sin salto (la copia fuera del lector de pantalla y del tabulador), la
  velocidad según la cantidad de avisos, el freno, «menos movimiento», y la navegación del ClientRouter.
- Si no hay avisos fijos y la traza está prendida, la cinta existe escondida y aparece cuando llega un incidente.
- El refresco no reinicia el desfile si nada cambió.

## Fuera
Prender los interruptores (se hace cuando el servidor esté andando), la portada de «Próximamente» y el sistema.
