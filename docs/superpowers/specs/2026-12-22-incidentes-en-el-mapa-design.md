# La traza viva: rediseño del mapa, con los incidentes

**Pedido del gerente (22/12/2026):** que en el mapa de la web aparezca un ícono donde se reporta un incidente, en el
lugar aproximado de la traza, con lo que carga Operaciones en el sistema. El mapa se puede agrandar.

## Cómo está hoy

- `/el-tramo/` ya pide los incidentes a `GET /api/v1/estado-ruta/` y pone una marca chica por aviso, ubicada por km. El
  detalle está solo en el `<title>`: en un celular no se ve.
- El mapa de la portada no muestra incidentes. La cinta de la portada sí los pide.
- El 22/12 hay 6 avisos en dos zonas de la RN 9 (km 410 a 413 y 502 a 504): con una marca por aviso, se enciman.
- La posición reparte los km parejo sobre el dibujo y se corre de 3 a 7 km respecto de las estaciones.

## Enfoques

1. **Agrupados, en los dos mapas (elegido por Juli el 22/12).** Un ícono por zona, con número si junta varios.
2. Agrupados, solo en «El tramo»: portada más limpia, pero los ve menos gente.
3. Un ícono por aviso, corriendo los que se pisan: el mapa se carga y la ubicación pierde precisión.

## Diseño

- **Ícono:** una ficha de unas 30 unidades con el dibujo del tipo (incidente, obra, tránsito, clima, mantenimiento). La
  forma y el color dicen la gravedad: triángulo rojo, corte; rombo amarillo, precaución; círculo azul, información.
  Los de corte y precaución laten suave; con «reducir movimiento», quedan quietos.
- **Lugar:** se interpola entre puntos de km conocido: los extremos de la ruta y las estaciones. Un tramo va en su punto
  medio. Si cae encima de una estación, el ícono se aparta hacia un costado de la ruta, con una línea fina a su punto.
- **Agrupar:** se juntan los que quedarían encimados, también donde se cruzan dos rutas. El grupo toma la gravedad más alta y el tipo del
  aviso más grave; el número dice cuántos son. Los avisos no se borran ni se dan por repetidos: eso lo decide
  Operaciones en el panel.
- **Detalle:** el ícono es un botón (toque, clic o teclado) que abre un cartel al lado del mapa: ruta, km, sentido, desde
  cuándo, texto y desvío. En la portada suma «Ver el estado de la traza». Se cierra con Escape, la cruz o tocando afuera.
- **Mapa más grande:** en escritorio, la columna de la ficha se angosta y el mapa ocupa el resto. En celular los íconos
  mantienen un tamaño que se puede tocar con el dedo.
- **Actualización:** la que ya existe, al entrar, cada 2 minutos y al volver a la pestaña. En la portada, el mapa y la
  cinta comparten el mismo pedido.
- **Si el sistema no responde:** no hay íconos y el mapa dice «No pudimos consultar los incidentes. Emergencias: 140».
  Nunca afirma que la ruta está libre. Un aviso sin km no va al mapa; sigue en la lista de «El tramo» y en la cinta.

## La traza viva (22/12/2026, segunda vuelta)

**Pedido de Juli:** «va a tener un rediseño importante, siguiendo el estilo original del auto que va y viene; más
detalles, animaciones espectaculares y llamativo, sin opacar ni interrumpir a la vista rápida, comprensible para alguien
de 18 y para un adulto de más de 60. Inventá vos todo, no te sientas limitado en creatividad». El diseño queda a criterio
de quien construye; Juli lo mira antes de publicar. Los incidentes siguen como arriba, salvo lo que esto cambia.

**Idea:** el auto se ve desde arriba, así que el mapa entero pasa a ser una maqueta vista desde arriba.

**Tres planos, y el de atrás nunca compite con el de adelante:**
1. *Paisaje* (contraste bajo, sin texto): campos en parcelas, río Paraná al este, sierras cerca de Córdoba, arboledas,
   silos, manzanas de las ciudades. Decorativo, `aria-hidden`.
2. *Ruta* (contraste medio): asfalto con banquina, línea central y bordes. Tránsito chico, autos y camiones, en los dos
   sentidos.
3. *Información* (contraste alto): escudos de ruta, ciudades, estaciones e incidentes. Letra de 14 px o más en pantalla.

**Día y noche con el tema:** claro, de día, con sombras de nubes; oscuro, de noche, con faros y ventanas encendidas.
Todos los colores salen de variables del tema.

**Estaciones:** un peaje visto desde arriba, con techo y barrera. La barrera se levanta cuando pasa el auto de Covicen. Se
mantiene el código de siempre: verde lleno, cobra hoy; amarillo hueco, próxima.

**El auto:** viaja como hasta ahora al tocar una estación. Se suma «Recorrer» por ruta: va de punta a punta. Al elegir un
incidente, va hasta ahí y frena antes.

**Incidentes:** además del ícono con número, conos y una baliza sobre el asfalto. El ícono está siempre por encima de
todo menos del cartel abierto.

**Celular (hoy: 293 px de ancho, nombres ilegibles, estaciones imposibles de tocar):** mapa más alto y una cámara que
sigue a lo elegido, con «Ver todo» para alejar. Los rótulos mantienen su tamaño en pantalla con cualquier acercamiento.
Debajo, las estaciones como botones: nadie depende de acertarle a un punto.

**Entrada, una sola vez:** se tiende el asfalto, aparecen las ciudades y las estaciones, y arranca el tránsito.

**Reglas que no se negocian:**
- Botón «Pausar animación» a la vista (WCAG 2.2.2); con «reducir movimiento», arranca quieto. Fuera de pantalla o con la
  pestaña oculta, todo se detiene.
- Solo se animan `transform` y `opacity`; la cámara es la única excepción.
- Sin JavaScript se ve la maqueta completa y cada estación enlaza a su página.
- Zona de toque de 44 px o más. Nada se comunica solo por color.
- Sin bibliotecas nuevas. El dibujo sale de `tramo.json`: si Covicen suma una estación, aparece sola.

**Orden de trabajo:** (1) posición por km y agrupación, con pruebas; (2) paisaje, ruta y estaciones; (3) tránsito, barrera,
cámara, recorrido y pausa; (4) incidentes y cartel en los dos mapas; (5) controles, medición en 320, 375, 768, 1024,
1280 y 1440 px en los dos temas, y revisión de Juli.

## Fuera de alcance

Cambios en el sistema o en el panel, un mapa geográfico real, y el pase de tarifas, tramo y novedades al sistema (va
después, con `docs/runbooks/aviso-a-la-web.md` de covicen-sistemas).

## Pruebas

Lugar por km (extremos, estaciones, orden), agrupación (los 6 avisos de hoy dan 2 grupos: 3 y 3), gravedad y tipo del
grupo, detalle con teclado, sin respuesta, y un solo pedido en la portada. Medición de anchos sin desbordes.
