/**
 * Fase 6, bloque 5 (M10-1) — etiqueta de la línea de apertura del libro mayor: «Saldo anterior al DD/MM/AAAA» con el «desde»
 * consultado; con una fecha no válida, «Saldo anterior». Los importes no cambian. Misma regla que el PDF y el Excel del backend.
 */
export function etiquetaSaldoAnterior(desde: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof desde === 'string' ? desde.slice(0, 10) : '');
  if (!m) return 'Saldo anterior';
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(Date.UTC(anio, mes - 1, dia));
  if (f.getUTCFullYear() !== anio || f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== dia) return 'Saldo anterior';
  return `Saldo anterior al ${m[3]}/${m[2]}/${m[1]}`;
}
