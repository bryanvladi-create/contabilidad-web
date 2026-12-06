import { describe, expect, it } from 'vitest';
import { identidadAuditoria, identificadorCorto, TEXTO_SIN_NOMBRE, TEXTO_USUARIO_NO_DISPONIBLE } from './auditoria.identidad';

/** M9-5 (opción 2): «Nombre completo · #últimos-seis-del-UUID», sin correo, sin inventar datos. */
const U = 'fbf0d639-75b7-40bf-9075-cc6f3283a83f';
const U2 = '11111111-2222-4333-8444-555555a83f21';

describe('identificadorCorto', () => {
  it('son los últimos seis caracteres del UUID, en mayúsculas', () => {
    expect(identificadorCorto(U2)).toBe('A83F21');
    expect(identificadorCorto(U)).toBe('83A83F'); // …cc6f3283a83f → «83A83F»
  });
  it('valores concretos: toma exactamente cola de 6', () => {
    expect(identificadorCorto('00000000-0000-4000-8000-000000abcdef')).toBe('ABCDEF');
    expect(identificadorCorto('00000000-0000-4000-8000-0000000A1b2C')).toBe('0A1B2C');
  });
  it('es estable: la misma entrada da siempre la misma salida y no depende de otras personas', () => {
    expect(identificadorCorto(U2)).toBe(identificadorCorto(U2));
    expect(identificadorCorto(U2.toUpperCase())).toBe(identificadorCorto(U2.toLowerCase()));
  });
  it.each([null, undefined, '', 'abc', 'A83F21', 'zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz', U2 + 'x'])('sin UUID válido no se improvisa nada: %j → null', (v) => {
    expect(identificadorCorto(v as string | null | undefined)).toBeNull();
  });
});

describe('identidadAuditoria', () => {
  it('nombre completo + # + últimos seis caracteres', () => {
    expect(identidadAuditoria({ nombreCompleto: 'María Fernanda López', activo: true }, U2).etiqueta).toBe('María Fernanda López · #A83F21');
  });
  it('nunca muestra correo aunque el objeto lo trajera por error', () => {
    const conCorreo = { nombreCompleto: 'María Fernanda López', activo: true, email: 'maria@correo.test' } as unknown as { nombreCompleto: string; activo: boolean };
    expect(identidadAuditoria(conCorreo, U2).etiqueta).not.toContain('@');
  });
  it('usuario inactivo: nombre + (inactivo)', () => {
    expect(identidadAuditoria({ nombreCompleto: 'Pedro Gómez', activo: false }, U2).etiqueta).toBe('Pedro Gómez (inactivo) · #A83F21');
  });
  it('relación ausente/eliminado: «Usuario no disponible» y solo el identificador corto si existe el UUID', () => {
    expect(identidadAuditoria(null, U2).etiqueta).toBe(`${TEXTO_USUARIO_NO_DISPONIBLE} · #A83F21`);
    expect(identidadAuditoria(undefined, undefined).etiqueta).toBe(TEXTO_USUARIO_NO_DISPONIBLE);
    expect(identidadAuditoria(null, 'no-uuid').etiqueta).toBe(TEXTO_USUARIO_NO_DISPONIBLE);
  });
  it('sin nombre: no se inventa ni se infiere (texto neutro) y se conserva el identificador', () => {
    for (const n of ['', '   ', null as unknown as string]) {
      expect(identidadAuditoria({ nombreCompleto: n, activo: true }, U2).etiqueta).toBe(`${TEXTO_SIN_NOMBRE} · #A83F21`);
    }
  });
  it('un usuario con nombre pero inactivo y sin nombre: solo marca lo que se sabe', () => {
    expect(identidadAuditoria({ nombreCompleto: '', activo: false }, U2).etiqueta).toBe(`${TEXTO_SIN_NOMBRE} (inactivo) · #A83F21`);
  });
});
