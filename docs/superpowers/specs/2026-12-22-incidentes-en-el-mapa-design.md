# Incidentes en el mapa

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
- **Agrupar:** se juntan los de la misma ruta que quedarían encimados. El grupo toma la gravedad más alta y el tipo del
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

## Fuera de alcance

Cambios en el sistema o en el panel, un mapa geográfico real, y el pase de tarifas, tramo y novedades al sistema (va
después, con `docs/runbooks/aviso-a-la-web.md` de covicen-sistemas).

## Pruebas

Lugar por km (extremos, estaciones, orden), agrupación (los 6 avisos de hoy dan 2 grupos: 3 y 3), gravedad y tipo del
grupo, detalle con teclado, sin respuesta, y un solo pedido en la portada. Medición de anchos sin desbordes.
