# Los datos de la web

Lo que vive acá es lo que la web publica cuando se arma en modo local (`FUENTE_DATOS=local`, o sin la variable). No
todo tiene el mismo dueño.

**`tramo.json` y `tarifario.json` son datos de prueba del modo local.** Sirven para armar y probar la web en una
máquina sin el sistema. Los datos de verdad —el largo del tramo, sus rutas, las estaciones, el cuadro tarifario y sus
precios— viven en el sistema y se editan desde el panel. Con `FUENTE_DATOS=api` (y `API_URL`), la web los pide a la
API del sistema cada vez que se arma, y estos dos archivos no se leen: cambiarlos no cambia nada.

Por eso ningún texto de la web repite esos datos escritos a mano (bug #1, 30/11/2026): los km, las rutas, las
estaciones donde rige el cuadro y los precios salen del dato, en las páginas, en las preguntas frecuentes (las marcas
entre llaves de `faq/`, que completa `src/lib/faq-datos.ts`), en la imagen para redes y en los controles del armado
(`scripts/verificar.ts`). Si hace falta un texto nuevo con uno de esos datos, sale del dato: no se escribe.

El resto de los archivos (la empresa, el contacto, las preguntas frecuentes, los servicios, la normativa, los trámites,
los consejos, las obras y las novedades en modo local) sí son el contenido de la web y se editan acá, hasta que tengan
su lugar en el sistema. Las novedades despublicadas tienen su propia explicación en `novedades-despublicadas/README.md`.
