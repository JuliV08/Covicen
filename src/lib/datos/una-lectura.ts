// Una sola lectura por armado (W7, M5 de la revisión final). Con FUENTE_DATOS=api cada página pedía el tramo y el
// tarifario de nuevo: un armado hacía 17 pedidos del tramo y 8 del tarifario. Si Covicen guardaba un cambio en el medio
// del armado, unas páginas salían con el dato viejo y otras con el nuevo. Ahora se lee una vez y todas las páginas (y las
// preguntas frecuentes, que se completan con el mismo tramo y el mismo tarifario) usan esa lectura.
//
// - Cada pedido recibe su copia, como cuando cada uno traía un objeto nuevo: lo que una página cambie no le llega a otra.
// - Si la lectura falla, falla igual para todos y no se reintenta: el armado se frena con el mensaje de la API, como
//   antes («No se publica la web sin datos»), y no sale con unas páginas leídas y otras no.
// - La lectura vive lo que vive el módulo: un armado. Con `astro dev` y la API, el dato queda el de la primera lectura
//   hasta reiniciar el servidor.
export const unaSolaLectura = <T>(leer: () => Promise<T>): (() => Promise<T>) => {
  let lectura: Promise<T> | undefined;
  return () => (lectura ??= leer()).then((dato) => structuredClone(dato));
};
