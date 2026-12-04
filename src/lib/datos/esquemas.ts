// EL CONTRATO. Valida hoy el JSON del repo y mañana la respuesta de la API.
// Formas de dominio, no de pantalla: fechas ISO (YYYY-MM-DD), montos number en ARS sin IVA, ids = slugs.
import { z } from 'astro/zod';

export const fechaIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'fecha en formato YYYY-MM-DD');
export const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug en minúsculas con guiones');
/** `z.url()` a secas acepta `javascript:` y `data:` (son URLs válidas): acá se cierra a http(s) de una vez, para
 * todas las URLs del contrato. El JSON Schema emitido no cambia (un refine no se representa), así que el backend
 * sigue validando contra el mismo archivo de docs/contrato. */
export const url = z.url().refine((v) => /^https?:\/\//i.test(v), 'solo se aceptan URLs http(s)');

export const RUTAS = ['RN 9', 'RN 19', 'RN 34'] as const;
export const esquemaNombreRuta = z.enum(RUTAS);
export type NombreRuta = z.infer<typeof esquemaNombreRuta>;

export const esquemaEmpresa = z.object({
  marca: z.literal('Covicen'),
  razonSocial: z.string().min(1).nullable(),
  cuit: z.string().regex(/^\d{2}-\d{8}-\d$/).nullable(),
  domicilioLegal: z.string().min(1).nullable(),
  /** El pliego (PETG 61.6) pide legal Y comercial. */
  domicilioComercial: z.string().min(1).nullable(),
  /** Adónde lleva el QR de Data Fiscal (constancia de inscripción). */
  constanciaUrl: url.nullable(),
  /** Póliza de responsabilidad civil (PETG 61.6). null hasta que Covicen la mande. `url`: una dirección http(s) o un
   *  documento del propio sitio en /documentos/ (desde el 05/10/2026 la póliza se publica como PDF acá mismo). */
  polizaRc: z.object({
    aseguradora: z.string().min(1),
    numero: z.string().min(1),
    vigenciaDesde: fechaIso.optional(),
    vigenciaHasta: fechaIso,
    url: z.union([url, z.string().regex(/^\/documentos\/[a-z0-9-]+\.pdf$/)]).nullable(),
  }).nullable(),
  enFormacion: z.boolean(),
  /** `url`: la web de cada empresa; la tarjeta de Quiénes somos lleva ahí (pedido del 01/10/2026). */
  consorcio: z.array(z.object({ nombre: z.string().min(1), descripcion: z.string().min(1), url: url.nullable().optional() })).min(1),
  /** Los km, las rutas y las provincias del tramo NO van acá: viven en el tramo (`esquemaTramo`), que es lo que carga el
   *  sistema. Antes estaban en los dos lados y se podían desparejar (los km, bug #1; las rutas y las provincias, W7). */
  concesion: z.object({
    tramo: z.literal('Centro'),
    plazoAnios: z.number().int().positive(),
    prorrogaAnios: z.number().int().nonnegative(),
    inicioOperacion: fechaIso,
    adjudicacion: z.object({ fecha: fechaIso, resolucion: z.string().min(1), url }),
    /** Tarifa ofertada en la adjudicación. Es un dato histórico para explicar cómo se fija la tarifa; NO es el precio vigente. */
    tarifaOfertadaSinIva: z.number().positive(),
    tarifaTopeSinIva: z.number().positive(),
    tramosEtapa: z.number().int().positive(),
  }),
});
export type Empresa = z.infer<typeof esquemaEmpresa>;

/** Un canal de atención con los plazos del pliego (PETG 58). `valor` null = existe por pliego, todavía no habilitado. */
export const esquemaCanal = z.object({
  id: slug,
  nombre: z.string().min(1),
  tipo: z.enum(['telefono', 'web', 'correo', 'whatsapp', 'presencial']),
  valor: z.string().min(1).nullable(),
  disponibilidad: z.string().min(1),
  acuse: z.string().min(1),
  respuesta: z.string().min(1),
  fuente: z.string().min(1),
});
export type Canal = z.infer<typeof esquemaCanal>;

export const esquemaContacto = z.object({
  /** Número corto de emergencia (PETG 59): obligatorio. */
  emergencias: z.object({ telefono: z.string().regex(/^[0-9+\- ]{3,20}$/), etiqueta: z.string().min(1) }),
  /** Línea gratuita 0800 (PETG 61.1). */
  lineaGratuita: z.string().regex(/^[0-9+\- ]{6,20}$/).nullable(),
  /** atencionalusuario@covicen.com.ar (PETG 61.5). Publicado desde el 29/10/2026. Además de mostrarse, es adonde mandan
   *  los formularios propios de TelePASE y de trámites (hoy escondidos); el de asistencia no va por correo. */
  atencionUsuario: z.email().nullable(),
  /** Horario de atención al usuario (0800 y correo), tal como se lee: «Lunes a viernes, de 6 a 18 h, excepto feriados» (13/11/2026). */
  horarioAtencion: z.string().min(1).nullable(),
  /** E.164 sin '+', ej. 5493510000000 → wa.me/5493510000000 */
  whatsapp: z.object({ numero: z.string().regex(/^\d{10,15}$/).nullable() }),
  email: z.object({
    general: z.email().nullable(),
    rrhh: z.email().nullable(),
    proveedores: z.email().nullable(),
    etica: z.email().nullable(),
  }),
  redes: z.object({ instagram: url.optional(), x: url.optional(), linkedin: url.optional(), facebook: url.optional(), youtube: url.optional() }),
  /** oficinaVirtual: Telepeaje Plus, cuando exista. atencionDnv: canales de atención al usuario de la DNV (PETG 61.6), cuando indiquen la URL. */
  /** `adhesionTelepase` (08/10/2026): la adhesión de Telepeaje Plus. Desde el 04/12/2026 la usa solo `/telepase/`, la
   *  página del QR del folleto; el botón de TelePASE de la barra y del menú va a `telepase`, como los demás enlaces.
   *  Opcional: sin él, `/telepase/` también va a `telepase`. */
  enlaces: z.object({ telepase: url, adhesionTelepase: url.optional(), oficinaVirtual: url.nullable(), atencionDnv: url.nullable() }),
  canales: z.array(esquemaCanal),
  /** Cuenta bancaria para regularizar peajes impagos (PETG 51.1.4 c). */
  cuentaRegularizacion: z.string().min(1).nullable(),
  /** Formulario de reclamos, consultas y sugerencias (PETG 61.5 a) servido por el CRM de atención al usuario: Bitrix24,
   *  lo administra el proveedor (PREVI). Los dos valores salen tal cual del código que entrega Bitrix: `codigo` es el
   *  `data-b24-form` y `script`, la dirección del cargador. null = vuelve el formulario propio (WhatsApp o correo, o
   *  apagado con aviso). Las dos expresiones son una lista blanca a propósito: `script` termina siendo código que corre
   *  en la página, así que solo se acepta un cargador de formularios del CDN de Bitrix24, y el de la región del portal
   *  de Covicen (`covicen.bitrix24.es`). Si el portal se muda de región, se suma la terminación acá. */
  formularioCrm: z.object({
    codigo: z.string().regex(/^inline\/\d+\/[a-z0-9]+$/),
    script: z.string().regex(/^https:\/\/cdn\.bitrix24\.es\/b\d+\/crm\/form\/loader_\d+\.js$/),
  }).nullable(),
});
export type Contacto = z.infer<typeof esquemaContacto>;

export const esquemaRuta = z.object({
  nombre: esquemaNombreRuta,
  descripcion: z.string().min(1),
  desde: z.string().min(1),
  hasta: z.string().min(1),
  km: z.number().positive().nullable(),
  /** Progresivas del PETP art. 1. Sirven para ubicar incidentes por km sobre el trazo del mapa. */
  pkInicial: z.number().nonnegative().optional(),
  pkFinal: z.number().positive().optional(),
  nota: z.string().optional(),
});
export type Ruta = z.infer<typeof esquemaRuta>;

/** Coordenadas dentro del SVG propio del mapa (viewBox 0 0 820 520), no geográficas. */
const puntoMapa = z.object({ x: z.number(), y: z.number() });

export const esquemaCiudad = z.object({
  slug,
  nombre: z.string().min(1),
  provincia: z.string().min(1),
  mapa: puntoMapa,
  principal: z.boolean().default(false),
  /** 'empalme' = nodo del trazado que no es una ciudad (ej. el empalme RN 34 / RN 19 donde termina la concesión). */
  tipo: z.enum(['ciudad', 'empalme']).default('ciudad'),
});
export type Ciudad = z.infer<typeof esquemaCiudad>;

export const esquemaCabina = z.object({
  slug,
  nombre: z.string().min(1),
  ruta: esquemaNombreRuta,
  km: z.number().nonnegative().nullable(),
  localidad: z.string().min(1),
  provincia: z.string().min(1),
  situacion: z.enum(['existente', 'nueva']),
  estado: z.enum(['confirmada', 'a-confirmar']),
  /** Peaje sin barrera. Lo informa el sistema; opcional para el JSON del repo. */
  freeFlow: z.boolean().optional(),
  /** Cobra hoy (verde en el mapa). Si falta, se deriva de `situacion` (ver cabinaOperativa). */
  operativa: z.boolean().optional(),
  vias: z.number().int().positive().optional(),
  sentido: z.enum(['ambos', 'ascendente', 'descendente']).optional(),
  telefono: z.string().min(3).optional(),
  horarioAtencion: z.string().min(1).optional(),
  servicios: z
    .object({
      areaDescanso: z.boolean().optional(),
      detencionSegura: z.boolean().optional(),
      gruaGratuita: z.boolean().optional(),
      sanitarios: z.boolean().optional(),
      colocacionTelepase: z.boolean().optional(),
    })
    .optional(),
  mapa: puntoMapa,
  fuente: z.object({ nombre: z.string().min(1), url }).optional(),
});
export type Cabina = z.infer<typeof esquemaCabina>;
export const cabinaOperativa = (c: Cabina): boolean => c.operativa ?? c.situacion === 'existente';

export const esquemaTramo = z.object({
  km: z.number().positive(),
  rutas: z.array(esquemaRuta).min(1),
  provincias: z.array(z.string().min(1)).min(1),
  ciudades: z.array(esquemaCiudad).min(1),
  cabinas: z.array(esquemaCabina),
  /** Trazado de cada ruta como lista de slugs de ciudad, en orden, para dibujar el mapa. */
  trazados: z.array(z.object({ ruta: esquemaNombreRuta, ciudades: z.array(slug).min(2) })),
  avisos: z.array(z.string()),
});
export type Tramo = z.infer<typeof esquemaTramo>;

/** Familia propia de íconos de vehículo (IconoVehiculo). Opcional: si falta, se deriva de la categoría. */
export const ICONOS_VEHICULO = ['moto', 'auto', 'camioneta', 'camion-2', 'camion-3-4', 'camion-5-6', 'camion-7'] as const;
export type IconoVehiculo = (typeof ICONOS_VEHICULO)[number];

export const esquemaTarifa = z.object({
  categoria: slug,
  nombre: z.string().min(1),
  descripcion: z.string().min(1),
  icono: z.enum(ICONOS_VEHICULO).optional(),
  /** Con TelePASE (la columna principal). */
  montoSinIva: z.number().positive().nullable(),
  /** Lo calcula el sistema (IVA + redondeo). La UI sigue formateando con lib/formato.ts. */
  montoConIva: z.number().positive().nullable().optional(),
  /** Pago en la vía, solo electrónico con terminal POS (el nombre `Manual` quedó del contrato). Hoy igual al de TelePASE (Res. 248/2026); rige distinto cuando haya vías 100% automáticas. */
  montoManualSinIva: z.number().positive().nullable().optional(),
  /** El precio con IVA del pago en la vía, calculado por el sistema con el redondeo del cuadro (spec del bug #1, §4.4).
   *  Los archivos del modo local no lo traen: la web lo calcula (al peso) solo cuando falta. */
  montoManualConIva: z.number().positive().nullable().optional(),
  /** Múltiplo de la tarifa básica (PETG 53.2). Informativo. */
  multiplicador: z.number().positive().optional(),
  nota: z.string().optional(),
});
export type Tarifa = z.infer<typeof esquemaTarifa>;

export const esquemaTarifario = z.object({
  publicadoEl: fechaIso,
  vigencia: z.object({ desde: fechaIso.nullable(), descripcion: z.string().min(1) }),
  moneda: z.literal('ARS'),
  alicuotaIva: z.number().min(0).max(1),
  /** 'heredado' = cuadro de la concesionaria saliente que rige desde la toma de posesión (PETP art. 3). */
  origen: z.enum(['oferta', 'homologada', 'heredado']),
  resolucion: z.string().min(1).optional(),
  /** Slugs de las cabinas donde rige. Ausente = todas las operativas. */
  cabinas: z.array(slug).optional(),
  /** Tarifa que muestra el home. Ausente = la primera. */
  categoriaDestacada: slug.optional(),
  tarifas: z.array(esquemaTarifa).min(1),
  /** Una fila con cabina reemplaza la general para esa cabina y categoría (mismo modelo que el backend). Los con IVA
   *  los calcula el sistema, como los de la tarifa; sin ellos, la web hace su cuenta. */
  excepciones: z
    .array(
      z.object({
        cabina: slug,
        categoria: slug,
        montoSinIva: z.number().positive().nullable(),
        montoConIva: z.number().positive().nullable().optional(),
        montoManualSinIva: z.number().positive().nullable().optional(),
        montoManualConIva: z.number().positive().nullable().optional(),
      }),
    )
    .optional(),
  fuente: z.object({ nombre: z.string().min(1), url }),
  avisos: z.array(z.string()),
});
export type Tarifario = z.infer<typeof esquemaTarifario>;

export const esquemaObra = z.object({
  slug,
  titulo: z.string().min(1),
  ruta: z.union([esquemaNombreRuta, z.literal('Todo el tramo')]),
  tramo: z.string().optional(),
  tipo: z.string().min(1),
  estado: z.enum(['planificada', 'en-ejecucion', 'terminada']),
  avance: z.number().min(0).max(100).nullable(),
  inicio: fechaIso.optional(),
  finEstimado: fechaIso.optional(),
  descripcion: z.string().min(1),
  /** Artículo del pliego que obliga la obra (PETP 5, 6, 7…). */
  fuente: z.string().min(1).optional(),
  orden: z.number().int(),
});
export type Obra = z.infer<typeof esquemaObra>;

export const esquemaNovedadFrontmatter = z.object({
  titulo: z.string().min(1),
  fecha: fechaIso,
  resumen: z.string().min(1),
  etiquetas: z.array(z.string().min(1)).default([]),
  destacada: z.boolean().default(false),
});
export type NovedadFrontmatter = z.infer<typeof esquemaNovedadFrontmatter>;

/** La foto de portada de una novedad. `url` absoluta en el dominio de la API (el armado la baja y la optimiza: ninguna
 *  página publicada apunta a la API). `alt` obligatorio si hay foto; `ancho` y `alto` en píxeles, del original. */
export const esquemaPortada = z.object({
  url,
  alt: z.string().min(1).max(200),
  ancho: z.number().int().positive(),
  alto: z.number().int().positive(),
});
export type Portada = z.infer<typeof esquemaPortada>;

/** La novedad tal como la manda la API pública (`GET /api/v1/novedades/`). `slug` es la dirección, fija desde la
 *  primera publicación; `cuerpo`, el Markdown del repertorio del editor; `portada`, null sin foto; `version` cambia
 *  con cada «Publicar cambios» y es lo que el sello informa al sistema para confirmar que llegó a la web. */
export const esquemaNovedadApi = esquemaNovedadFrontmatter.extend({
  slug,
  cuerpo: z.string().min(1),
  portada: esquemaPortada.nullable(),
  version: z.string().min(1),
});
export type NovedadApi = z.infer<typeof esquemaNovedadApi>;

/** Una página de la API pública (paginación por `limit`/`offset`, máx. 100 por página). */
export const esquemaPaginaNovedades = z.object({
  count: z.number().int().nonnegative(),
  next: z.string().nullable(),
  previous: z.string().nullable(),
  results: z.array(esquemaNovedadApi),
});

/** El `schema` de la colección de novedades en los dos modos: los `.md` del repo no traen portada ni versión (la
 *  portada queda en null; en el sello, la versión local es el `digest` de la entrada, lo pone `selloDelArmado`); la
 *  API trae las dos. */
export const esquemaNovedadColeccion = esquemaNovedadFrontmatter.extend({
  portada: esquemaPortada.nullable().default(null),
  version: z.string().min(1).optional(),
});
/** `portada` siempre presente: null sin foto. */
export type Novedad = z.infer<typeof esquemaNovedadColeccion> & { slug: string };

/** El sello `/publicado.json` que deja cada armado en la raíz del sitio: qué versión de cada entrada quedó en la web.
 *  `colecciones` = colección → slug → versión. El sistema lo lee para decir «En la web desde las HH:MM». */
export const esquemaSello = z.object({
  armadoEn: z.iso.datetime(),
  fuente: z.enum(['local', 'api']),
  colecciones: z.record(z.string(), z.record(z.string(), z.string().min(1))),
});
export type Sello = z.infer<typeof esquemaSello>;

/** Las reglas `/reglas-de-publicacion.json` que deja cada armado: las frases que no pueden salir publicadas y las
 *  rutas que existen en el sitio (para validar los enlaces internos del cuerpo). `patron` y `banderas` son el
 *  `.source` y los `.flags` (sin `g`) de la RegExp de JS; `rutas` va sin `base` y con barra final en las páginas. */
export const esquemaReglas = z.object({
  armadoEn: z.iso.datetime(),
  frases: z.array(z.object({ patron: z.string().min(1), banderas: z.string().regex(/^[imsuy]*$/), motivo: z.string().min(1) })),
  rutas: z.array(z.string().regex(/^\//)),
});
export type Reglas = z.infer<typeof esquemaReglas>;

export const esquemaPregunta = z.object({
  slug,
  pregunta: z.string().min(1),
  respuesta: z.string().min(1),
  tema: z.enum(['general', 'tarifas', 'peajes', 'pago', 'servicios', 'empresa']),
  orden: z.number().int(),
  enHome: z.boolean().default(false),
});
export type Pregunta = z.infer<typeof esquemaPregunta>;

/** Un aviso de la traza. `km` es el km de inicio (o el punto); `kmHasta`, el de fin si es un tramo. Lo carga el sistema
 *  del estado de la traza: Obras (programados) y Operaciones (imprevistos). `desde`/`hasta` son los de la jornada de hoy;
 *  un imprevisto abierto no trae `hasta`. `titulo` es el tipo en palabras («Corte de pasto»), para no traducir códigos. */
export const esquemaIncidente = z.object({
  ruta: esquemaNombreRuta,
  km: z.number().nullable(),
  kmHasta: z.number().nullable().optional(),
  descripcion: z.string(),
  severidad: z.enum(['info', 'precaucion', 'corte']),
  tipo: z.enum(['transito', 'obra', 'incidente', 'clima', 'mantenimiento']).default('incidente'),
  titulo: z.string().min(1).max(80).optional(),
  sentido: z.enum(['ambos', 'ascendente', 'descendente']).optional(),
  desde: z.iso.datetime({ offset: true }).optional(),
  hasta: z.iso.datetime({ offset: true }).optional(),
  desvio: z.string().min(1).max(200).optional(),
});
export type Incidente = z.infer<typeof esquemaIncidente>;

/** Una jornada de los próximos 7 días: va aparte, bajo «Programado», nunca mezclada con lo que está en curso. */
export const esquemaProgramado = esquemaIncidente.extend({
  fecha: fechaIso,
  desde: z.iso.datetime({ offset: true }),
  hasta: z.iso.datetime({ offset: true }),
});
export type Programado = z.infer<typeof esquemaProgramado>;

export const esquemaEstadoRuta = z.object({
  disponible: z.boolean(),
  /** true = datos de muestra para ver el módulo funcionando; el componente lo dice con un cartel. */
  ejemplo: z.boolean().default(false),
  /** ISO 8601 con zona (hora argentina, -03:00). Es el instante en que el servidor calculó el estado. */
  actualizado: z.iso.datetime({ offset: true }).optional(),
  incidentes: z.array(esquemaIncidente).optional(),
  programados: z.array(esquemaProgramado).optional(),
});
export type EstadoRuta = z.infer<typeof esquemaEstadoRuta>;

/** Aviso de la barra superior. `url` interna ('/tarifas') o externa (https). Sin fechas = siempre vigente. */
export const esquemaAviso = z.object({
  id: slug,
  texto: z.string().min(1).max(160),
  url: z.string().regex(/^(\/|https?:\/\/)/).optional(),
  desde: fechaIso.optional(),
  hasta: fechaIso.optional(),
  tono: z.enum(['info', 'vial']).default('info'),
});
export type Aviso = z.infer<typeof esquemaAviso>;

/** Servicio al usuario (PETG 54 y 55). Los gratuitos publican alcance y tiempos comprometidos. */
export const esquemaServicio = z.object({
  id: slug,
  nombre: z.string().min(1),
  gratuito: z.boolean(),
  descripcion: z.string().min(1),
  alcance: z.string().optional(),
  tiempos: z.array(z.string().min(1)).optional(),
  fuente: z.string().min(1),
});
export type Servicio = z.infer<typeof esquemaServicio>;

/** Normativa aplicable (PETG 61.6: "disponible para descargar"). descargable=false: se cita y se dice por qué no está. */
export const esquemaNorma = z.object({
  id: slug,
  titulo: z.string().min(1),
  descripcion: z.string().min(1),
  url: url.nullable(),
  descargable: z.boolean(),
});
export type Norma = z.infer<typeof esquemaNorma>;

/** Trámite del usuario (PETG 61.5 c). */
export const esquemaTramite = z.object({
  id: slug,
  nombre: z.string().min(1),
  /** Qué es y para qué sirve, en una frase. Pedido del gerente (20/09/2026): la guía tiene que decir qué podés
   *  hacer, cómo lo hacés y qué documentación necesitás, para iniciarlo completo y no volver dos veces.
   *  Opcional: el trámite se puede publicar sin esto, pero la ficha queda coja. */
  queEs: z.string().min(1).optional(),
  quien: z.string().min(1),
  requisitos: z.array(z.string().min(1)),
  pasos: z.array(z.string().min(1)),
  plazo: z.string().optional(),
  url: url.optional(),
  fuente: z.string().min(1),
});
export type Tramite = z.infer<typeof esquemaTramite>;

/** Consejo de seguridad vial o de qué hacer ante una emergencia. */
export const esquemaConsejo = z.object({
  id: slug,
  titulo: z.string().min(1),
  texto: z.string().min(1),
  categoria: z.enum(['conducir', 'emergencia']),
});
export type Consejo = z.infer<typeof esquemaConsejo>;
