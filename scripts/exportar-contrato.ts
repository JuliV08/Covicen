// Exporta los esquemas Zod del front como JSON Schema. Los esquemas SON el contrato; esto es su
// forma portable: el backend (repo privado) valida cada respuesta de su API contra estos archivos.
//   pnpm contrato   → docs/contrato/{tramo,tarifario,estado-ruta,novedades,publicado,reglas-de-publicacion}.schema.json
// `io: 'input'` describe lo que la API tiene que MANDAR (los `.default()` quedan opcionales).
// `publicado` y `reglas-de-publicacion` no son respuestas de la API: son los dos archivos que deja cada armado en la
// raíz del sitio; van al contrato para que el backend pruebe que sabe leerlos.
import { mkdirSync, writeFileSync } from 'node:fs';
import { z } from 'astro/zod';
import {
  esquemaEstadoRuta,
  esquemaPaginaNovedades,
  esquemaReglas,
  esquemaSello,
  esquemaTarifario,
  esquemaTramo,
} from '../src/lib/datos/esquemas.ts';

export function exportarContrato(): Record<string, unknown> {
  const opciones = { target: 'draft-2020-12', io: 'input', unrepresentable: 'any' } as const;
  return {
    tramo: z.toJSONSchema(esquemaTramo, opciones),
    tarifario: z.toJSONSchema(esquemaTarifario, opciones),
    'estado-ruta': z.toJSONSchema(esquemaEstadoRuta, opciones),
    novedades: z.toJSONSchema(esquemaPaginaNovedades, opciones),
    publicado: z.toJSONSchema(esquemaSello, opciones),
    'reglas-de-publicacion': z.toJSONSchema(esquemaReglas, opciones),
  };
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/exportar-contrato.ts')) {
  mkdirSync('docs/contrato', { recursive: true });
  for (const [nombre, schema] of Object.entries(exportarContrato())) {
    writeFileSync(`docs/contrato/${nombre}.schema.json`, JSON.stringify(schema, null, 2) + '\n');
  }
  console.log('Contrato exportado a docs/contrato/');
}
