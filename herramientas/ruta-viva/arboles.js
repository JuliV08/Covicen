// Arboles propios: esqueleto de ramas + racimos de hojas chicas. Se generan una vez con semilla fija; dia y noche dan los mismos.
import * as THREE from 'three';
const azar = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const mezcla = (a, b, t) => a + (b - a) * t;

// ---- hojas: cuatro ramitas distintas por especie, dibujadas hoja por hoja ----
const DIBUJO = {
  eucalipto: { n: 95, l: [70, 120], a: [8, 14], cae: .8, tonos: [[104, 122, 78], [84, 104, 64], [124, 136, 92], [72, 92, 58], [136, 128, 84]] },
  paraiso: { n: 210, l: [30, 48], a: [13, 20], cae: .2, tonos: [[84, 112, 48], [68, 96, 40], [104, 128, 58], [56, 82, 36], [120, 132, 62]] },
  alamo: { n: 200, l: [28, 42], a: [22, 32], cae: .1, tonos: [[92, 122, 56], [76, 106, 46], [114, 138, 70], [62, 90, 40], [134, 142, 76]] },
};
function lamina(d, semilla) {
  const L = 1024, S = 512, R = azar(semilla), c = document.createElement('canvas'); c.width = c.height = L; const x = c.getContext('2d', { willReadFrequently: true });
  for (let q = 0; q < 4; q++) {
    x.save(); x.beginPath(); x.rect((q % 2) * S, (q >> 1) * S, S, S); x.clip(); x.translate((q % 2) * S + S / 2, (q >> 1) * S + S / 2);
    const ram = Array.from({ length: 9 }, () => { const a = R() * 6.283, r = 120 + R() * 85; return [Math.cos(a) * r, Math.sin(a) * r]; });
    x.strokeStyle = 'rgb(74,62,44)'; for (const [a, b] of ram) { x.lineWidth = 2 + R() * 3; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(a * .5 + (R() - .5) * 60, b * .5 + (R() - .5) * 60, a, b); x.stroke(); }
    for (let i = 0; i < d.n; i++) {
      const [a, b] = ram[(R() * 9) | 0], t = .25 + R() * .85, px = a * t + (R() - .5) * 74, py = b * t + (R() - .5) * 74; if (Math.hypot(px, py) > 226) continue;
      const l = mezcla(...d.l, R()), an = mezcla(...d.a, R()) * (.35 + .65 * R()); let g = Math.atan2(b, a) + (R() - .5) * 2.4; if (R() < d.cae) g = Math.PI / 2 + (R() - .5) * 1.1;
      const to = d.tonos[(R() * d.tonos.length) | 0], k = .62 + R() * .6; x.save(); x.translate(px, py); x.rotate(g);
      for (const [lado, kk] of [[1, 1], [-1, .84]]) { x.fillStyle = `rgb(${to.map((v) => Math.min(255, v * k * kk) | 0)})`; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * .4, an * lado, l, 0); x.closePath(); x.fill(); }
      x.restore();
    }
    x.restore();
  }
  // El color se extiende debajo de lo transparente y cada nivel chico conserva la misma superficie de hoja: sin eso el arbol se afina de lejos.
  let w = L, px = x.getImageData(0, 0, L, L).data; let m = [0, 0, 0], n = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 128) { m[0] += px[i]; m[1] += px[i + 1]; m[2] += px[i + 2]; n++; } m = m.map((v) => v / n);
  const cob = n / (L * L); let f = new Float32Array(px.length); for (let i = 0; i < px.length; i += 4) { const a = px[i + 3] / 255; for (let j = 0; j < 3; j++) f[i + j] = px[i + j] * a + m[j] * (1 - a); f[i + 3] = px[i + 3]; }
  const niveles = []; for (;;) {
    let k = 1; { const h = new Uint32Array(256); for (let i = 3; i < f.length; i += 4) h[f[i] | 0]++; let ac = 0, u = 255; const meta = cob * w * w; while (u > 1 && ac + h[u] < meta) ac += h[u--]; k = 128 / Math.max(u, 8); }
    const o = new Uint8Array(f.length); for (let i = 0; i < f.length; i++) o[i] = Math.min(255, i % 4 === 3 ? f[i] * k : f[i]); niveles.push({ data: o, width: w, height: w }); if (w === 1) break;
    const v = w >> 1, g = new Float32Array(v * v * 4); for (let y = 0; y < v; y++) for (let z = 0; z < v; z++) for (let j = 0; j < 4; j++) { const p = (y * 2 * w + z * 2) * 4 + j; g[(y * v + z) * 4 + j] = (f[p] + f[p + 4] + f[p + w * 4] + f[p + w * 4 + 4]) / 4; } f = g; w = v;
  }
  const t = new THREE.DataTexture(niveles[0].data, L, L, THREE.RGBAFormat); t.mipmaps = niveles; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ---- forma de cada especie, en metros ----
const FORMA = {
  eucalipto: { alto: [17, 25], tronco: .021, desde: .24, ramas: [15, 20], largo: (h) => .25 * Math.sin(Math.PI * Math.min(1, .30 + h * .66)) + .03, sube: [.75, 1.25], hijas: 5, racimo: [1.05, 1.85], hojas: 44, tarj: [.75, 1.25], baja: .5, curva: .05, corteza: [[.62, .56, .47], [.40, .33, .26]] },
  paraiso: { alto: [8, 12], tronco: .030, desde: .20, ramas: [11, 14], largo: (h) => .46 * Math.sin(Math.PI * Math.min(1, .30 + h * .66)) + .05, sube: [.35, .95], hijas: 4, racimo: [.95, 1.5], hojas: 52, tarj: [.55, .95], baja: .1, curva: .07, corteza: [[.30, .25, .20], [.19, .155, .125]] },
  alamo: { alto: [15, 21], tronco: .017, desde: .06, ramas: [34, 40], largo: (h) => .085 * Math.sin(Math.PI * Math.min(1, .22 + h * .76)) + .015, sube: [1.9, 2.7], hijas: 2, racimo: [.6, 1.05], hojas: 40, tarj: [.5, .85], baja: 0, curva: .02, corteza: [[.44, .42, .37], [.28, .26, .22]] },
  mata: { alto: [2.2, 4.2], tronco: .02, desde: .0, ramas: [12, 16], largo: (h) => .62 * Math.sin(Math.PI * Math.min(1, .45 + h * .5)) + .06, sube: [.15, .9], hijas: 2, racimo: [.42, .8], hojas: 34, tarj: [.4, .7], baja: .1, curva: .1, corteza: [[.26, .21, .16], [.18, .15, .12]] },
};
function planta(F, semilla) {
  const R = azar(semilla), H = mezcla(...F.alto, R()), v3 = (x, y, z) => new THREE.Vector3(x, y, z); const T = { p: [], n: [], c: [], i: [] }, racimos = [];
  const tubo = (ptos, r0, r1, lados) => { const b0 = T.p.length / 3, up = v3(.13, 0, 1).normalize(); ptos.forEach((p, k) => { const t = k / (ptos.length - 1), d = ptos[Math.min(k + 1, ptos.length - 1)].clone().sub(ptos[Math.max(k - 1, 0)]).normalize(), a = d.clone().cross(up).normalize(), b = d.clone().cross(a), r = mezcla(r0, r1, t) * (k === 0 && r0 > .12 ? 1.35 : 1);
    for (let j = 0; j < lados; j++) { const g = j / lados * 6.283, n = a.clone().multiplyScalar(Math.cos(g)).addScaledVector(b, Math.sin(g)), q = p.clone().addScaledVector(n, r); T.p.push(q.x, q.y, q.z); T.n.push(n.x, n.y, n.z);
      const m = Math.min(1, Math.max(0, .5 + .5 * Math.sin(j * 2.1 + p.y * .9 + semilla) + (R() - .5) * .9)), som = mezcla(.95, .5, Math.min(1, p.y / H * 1.7)) * mezcla(.6, 1, Math.min(1, p.y / 1.2)); for (let e = 0; e < 3; e++) T.c.push(mezcla(F.corteza[1][e], F.corteza[0][e], m) * som); }
    if (k) for (let j = 0; j < lados; j++) { const u = b0 + (k - 1) * lados, w = b0 + k * lados, s = (j + 1) % lados; T.i.push(u + j, u + s, w + j, w + j, u + s, w + s); } }); };
  const eje = [], NT = 9; let dx = 0, dz = 0; const fx = R() * 6, fz = R() * 6, cur = F.curva * H; for (let k = 0; k <= NT; k++) { const t = k / NT; dx = Math.sin(t * 3.4 + fx) - Math.sin(fx); dz = Math.sin(t * 2.9 + fz) - Math.sin(fz); eje.push(v3(dx * cur * .5, t * H * .95 - .2, dz * cur * .5)); }
  const en = (t) => { const u = Math.min(.999, t) * NT, k = u | 0; return eje[k].clone().lerp(eje[k + 1], u - k); }; const rb = F.tronco * H * .55; tubo(eje, rb, rb * .12, 9);
  const nr = Math.round(mezcla(...F.ramas, R())); let gi = R() * 6.283;
  for (let k = 0; k < nr; k++) {
    const h = Math.min(1, (k + R() * .8) / nr), t = mezcla(F.desde, .97, h), o = en(t); gi += 2.4 + (R() - .5) * .9; const l = F.largo(h) * H * mezcla(.68, 1.16, R()), sub = mezcla(...F.sube, R()) * mezcla(.8, 1.35, h);
    const d = v3(Math.cos(gi), sub, Math.sin(gi)).normalize(), pts = []; for (let s = 0; s <= 4; s++) { const u = s / 4; pts.push(o.clone().addScaledVector(d, l * u).add(v3((R() - .5) * .16 * l * u, .12 * l * u * u - F.baja * .22 * l * u * u, (R() - .5) * .16 * l * u))); }
    const rr = rb * mezcla(.42, .12, h) * (l / (F.largo(.5) * H)) + .012; tubo(pts, rr, rr * .3, 5); racimos.push([pts[4], mezcla(...F.racimo, R())]);
    for (let s = 0; s < F.hijas; s++) { const u = mezcla(.38, .95, (s + R()) / F.hijas), b = pts[Math.min(4, Math.round(u * 4))], g = gi + (s % 2 ? 1 : -1) * mezcla(.5, 1.3, R()), l2 = l * mezcla(.28, .5, R()), d2 = v3(Math.cos(g), sub * mezcla(.4, 1.2, R()), Math.sin(g)).normalize(), f = b.clone().addScaledVector(d2, l2); tubo([b, b.clone().lerp(f, .55).add(v3(0, .06 * l2, 0)), f], rr * .5, rr * .15, 4); racimos.push([f, mezcla(...F.racimo, R()) * .9]); }
  }
  racimos.push([en(.99), F.racimo[0]]);
  const caj = new THREE.Box3().setFromPoints(racimos.map((r) => r[0])).expandByScalar(F.racimo[0] * .8), cen = caj.getCenter(v3()), med = caj.getSize(v3()).multiplyScalar(.5);
  const follaje = (cant, agranda) => { const A = { p: [], n: [], u: [], c: [], i: [] }, Q = azar(semilla + 99);
    for (const [c, r] of racimos) { const tono = mezcla(.84, 1.16, Q()), N = Math.max(3, Math.round(F.hojas * cant * r / F.racimo[1]));
      for (let k = 0; k < N; k++) { const a = Q() * 6.283, z = Q() * 2 - 1, q = Math.cbrt(mezcla(.12, 1, Q())), s = Math.sqrt(1 - z * z), dir = v3(Math.cos(a) * s, z, Math.sin(a) * s), p = c.clone().add(v3(dir.x * r * q, dir.y * r * q * .72 - F.baja * r * .35 * Q(), dir.z * r * q));
        const g = Q() * 6.283, tam = mezcla(...F.tarj, Q()) * agranda * .5, der = v3(Math.cos(g), (Q() - .5) * .7, Math.sin(g)).normalize(), nor = der.clone().cross(v3((Q() - .5) * 1.5, 1, (Q() - .5) * 1.5)).normalize(), arr = nor.clone().cross(der).normalize();
        const afu = p.clone().sub(cen).divide(med), prof = Math.min(1, afu.length()), nn = dir.clone().multiplyScalar(.62).add(afu.multiplyScalar(.62)).add(v3((Q() - .5) * .5, .22 + (Q() - .5) * .5, (Q() - .5) * .5)).normalize();
        // Sombra propia: adentro de la copa, abajo de cada racimo y abajo del arbol llega menos cielo.
        const luz = mezcla(.26, 1.08, Math.pow(prof, 1.5)) * mezcla(.46, 1.06, Math.min(1, Math.max(0, (dir.y * q + 1) / 2))) * mezcla(.62, 1.05, Math.min(1, Math.max(0, (p.y - caj.min.y) / (med.y * 2)))) * tono;
        const v = (Q() * 4) | 0, u0 = (v % 2) * .5 + .012, v0 = (v >> 1) * .5 + .012, e = .476, b = A.p.length / 3, cal = (Q() - .5) * .10;
        for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const w = p.clone().addScaledVector(der, (i * 2 - 1) * tam).addScaledVector(arr, (j * 2 - 1) * tam); A.p.push(w.x, w.y, w.z); A.n.push(nn.x, nn.y, nn.z); A.u.push(u0 + i * e, v0 + (1 - j) * e); A.c.push(luz * (1 + cal), luz, luz * (1 - cal)); }
        A.i.push(b, b + 1, b + 2, b, b + 2, b + 3); } }
    return geo(A); };
  const geo = (A) => { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', A.p, 3], ['normal', A.n, 3], ['color', A.c, 3], ['uv', A.u, 2]]) if (a) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(A.i); return g; };
  return { alto: H, ancho: Math.max(med.x, med.z), madera: geo(T), cerca: follaje(1, 1), medio: follaje(.42, 1.45), lejos: follaje(.13, 2.3) };
}

export function crearArboles({ tinte, parchar, viento, amp = .004, reflejo = false }) {
  const hoja = (d, s) => { const m = new THREE.MeshStandardMaterial({ map: lamina(DIBUJO[d], s), alphaTest: .5, side: THREE.DoubleSide, roughness: .72, metalness: 0, vertexColors: true, color: new THREE.Color(...tinte), envMapIntensity: .9 });
    const v = viento(amp); parchar(m, (s2) => { v(s2); s2.fragmentShader = s2.fragmentShader
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal; float faceDirection=1.;') // la normal es la de la copa, no la de la tarjeta
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS > 0\n { vec3 ls=directionalLights[0].direction; float tr=max(0.,.35-.65*dot(normal,ls)); reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.05,1.1,.55)*directionalLights[0].color*tr*.16; }\n#endif'); }, 'copa'); return m; };
  const madera = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 }); { const v = viento(amp); parchar(madera, (s) => v(s), 'madera'); }
  const mats = { eucalipto: hoja('eucalipto', 11), paraiso: hoja('paraiso', 23), alamo: hoja('alamo', 37) }; mats.mata = mats.paraiso;
  const cambian = [], elegir = (u, s) => { const nuevo = (s * .61803 + .31) % 1 < u; for (const o of cambian) o.im.visible = nuevo ? o.a : o.de; };
  const modelos = {}; for (const [e, cant] of [['eucalipto', 5], ['paraiso', 5], ['alamo', 3], ['mata', 4]]) modelos[e] = Array.from({ length: cant }, (_, i) => planta(FORMA[e], 101 + i * 977 + e.length * 31));
  // sitios: [especie, x, z, escala, tono]. `nivel(k)` elige el detalle segun la distancia de cada tramo.
  const poner = (destino, sitios, { tiles = [0, 0], P = 0, nivel = () => 'lejos', semilla = 5 } = {}) => {
    const R = azar(semilla), grupos = new Map(); for (const [e, x, z, s, tono = 1] of sitios) { const im = (R() * modelos[e].length) | 0, cl = e + im; if (!grupos.has(cl)) grupos.set(cl, { e, m: modelos[e][im], l: [] }); const col = tono * mezcla(.80, 1.18, R());
      grupos.get(cl).l.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, -.1, z), new THREE.Quaternion().setFromEuler(new THREE.Euler((R() - .5) * .07, R() * 6.283, (R() - .5) * .07)), new THREE.Vector3(s * mezcla(.88, 1.15, R()), s, s * mezcla(.88, 1.15, R()))), c: new THREE.Color(col * mezcla(.92, 1.12, R()), col, col * mezcla(.84, 1.06, R())) }); }
    // Al cerrar el bucle el tramo k ocupa el lugar del k-1, asi que cada tramo nace con su detalle y termina con el del anterior.
    let tri = 0; const M4 = new THREE.Matrix4(); const fijo = tiles[0] === tiles[1];
    for (const { e, m, l } of grupos.values()) for (let k = tiles[0]; k <= tiles[1]; k++) {
      const de = nivel(k), a = fijo ? de : nivel(k - 1), arma = (g, mt, capa) => { const im = new THREE.InstancedMesh(g, mt, l.length); l.forEach((o, i) => { im.setMatrixAt(i, M4.makeTranslation(0, 0, -k * P).multiply(o.m)); im.setColorAt(i, o.c); }); im.frustumCulled = false; im.receiveShadow = false; im.layers.set(capa); destino.add(im); return im; };
      for (const niv of new Set([de, a])) { if (!niv) continue; for (const [g, mt] of [[m[niv], mats[e]], ...(niv === 'lejos' ? [] : [[m.madera, madera]])]) { const im = arma(g, mt, 1); if (de !== a) cambian.push({ im, de: niv === de, a: niv === a }); tri += g.index.count / 3 * im.count; } }
      if (reflejo && k < 3 && !fijo) arma(m.lejos, mats[e], 2); }
    return tri; };
  return { modelos, poner, azar, elegir };
}
