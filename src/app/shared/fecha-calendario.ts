/** Conserva el día de una fecha de calendario serializada en ISO. */
export function formatearFechaCalendario(iso: string): string {
  if (!iso) return '';
  const [anio, mes, dia] = iso.split('T', 1)[0].split('-');
  if (!anio || !mes || !dia) return iso;
  return dia + '/' + mes + '/' + anio;
}
