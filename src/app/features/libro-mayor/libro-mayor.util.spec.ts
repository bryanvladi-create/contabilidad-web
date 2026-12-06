import { describe, expect, it } from 'vitest';
import { etiquetaSaldoAnterior } from './libro-mayor.util';

/** Fase 6, bloque 5 (M10-1): misma regla que etiquetas-reporte.ts del backend (PDF y Excel). */
describe('etiquetaSaldoAnterior', () => {
  it.each([
    ['2026-01-01', 'Saldo anterior al 01/01/2026'],
    ['2026-03-15', 'Saldo anterior al 15/03/2026'],
    ['2028-02-29', 'Saldo anterior al 29/02/2028'],
    ['2026-12-31T10:00:00.000Z', 'Saldo anterior al 31/12/2026'],
  ])('%s → %s', (desde, esperado) => expect(etiquetaSaldoAnterior(desde)).toBe(esperado));

  it.each([[undefined], [null], [''], ['hoy'], ['2026-13-01'], ['2026-02-30'], ['2027-02-29'], ['01/01/2026']])(
    'fecha no válida %j → «Saldo anterior»',
    (desde) => expect(etiquetaSaldoAnterior(desde as string | null | undefined)).toBe('Saldo anterior'),
  );
});
