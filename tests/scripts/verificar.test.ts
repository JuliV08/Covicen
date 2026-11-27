import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

// `node scripts/verificar.ts <carpeta>` (lo usa pnpm verificar:api con dist-api). Revisión de W3: con la carpeta mal
// escrita moría con un ENOENT de readdirSync, que no dice qué hacer.
describe('scripts/verificar.ts', () => {
  it('una carpeta que no existe lo dice en criollo y sale con 1', () => {
    const r = spawnSync(process.execPath, ['scripts/verificar.ts', 'dist-que-no-existe'], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('no existe la carpeta dist-que-no-existe/');
    expect(r.stderr).not.toContain('ENOENT');
  });
});
