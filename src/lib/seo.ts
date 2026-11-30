import type { Contacto, Empresa, Novedad, Pregunta, Tramo } from '@/lib/datos/esquemas';
import { enumerar } from '@/lib/texto';

type JsonLd = Record<string, unknown>;

/** Las rutas y las provincias salen del tramo (W7): hasta entonces las leía de la empresa, y un cambio de rutas en el
 *  panel no le llegaba al JSON-LD. */
export const jsonLdOrganizacion = (e: Empresa, c: Contacto, t: Tramo, sitio: string, logoUrl: string): JsonLd => {
  const o: JsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: e.marca,
    url: sitio,
    logo: logoUrl,
    description: `Concesionaria del Tramo Centro de la Red Federal de Concesiones: ${t.rutas.map((r) => r.nombre).join(', ')} en ${enumerar(t.provincias)}.`,
    areaServed: t.provincias.map((p) => ({ '@type': 'AdministrativeArea', name: p })),
    // Sin foundingDate: no hay fecha de constitución cargada, y la adjudicación no es una fecha de fundación.
  };
  if (e.razonSocial) o.legalName = e.razonSocial;
  if (e.cuit) o.taxID = e.cuit;
  // El 140 es obligatorio por pliego (PETG 59), así que siempre hay un punto de contacto de emergencia.
  o.contactPoint = [
    { '@type': 'ContactPoint', telephone: c.emergencias.telefono, contactType: 'emergency', areaServed: 'AR', availableLanguage: 'es' },
    ...(c.lineaGratuita ? [{ '@type': 'ContactPoint', telephone: c.lineaGratuita, contactType: 'customer service', contactOption: 'TollFree', areaServed: 'AR', availableLanguage: 'es' }] : []),
  ];
  const sameAs = Object.values(c.redes).filter(Boolean);
  if (sameAs.length) o.sameAs = sameAs;
  return o;
};

export const jsonLdSitioWeb = (sitio: string): JsonLd => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Covicen',
  url: sitio,
  inLanguage: 'es-AR',
});

export const jsonLdFaq = (preguntas: Pregunta[]): JsonLd => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: preguntas.map((p) => ({
    '@type': 'Question',
    name: p.pregunta,
    acceptedAnswer: { '@type': 'Answer', text: p.respuesta },
  })),
});

export const jsonLdMigas = (migas: Array<{ nombre: string; url: string }>): JsonLd => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: migas.map((m, i) => ({ '@type': 'ListItem', position: i + 1, name: m.nombre, item: m.url })),
});

/** `imagen`: la URL absoluta de la foto de portada tal como se comparte (la del og:image). Sin foto, el Article no la
 *  lleva. */
export const jsonLdArticulo = (n: Novedad, url: string, sitio: string, imagen?: string): JsonLd => ({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: n.titulo,
  description: n.resumen,
  ...(imagen ? { image: imagen } : {}),
  datePublished: n.fecha,
  dateModified: n.fecha,
  inLanguage: 'es-AR',
  mainEntityOfPage: url,
  author: { '@type': 'Organization', name: 'Covicen', url: sitio },
  publisher: { '@type': 'Organization', name: 'Covicen', url: sitio },
});
