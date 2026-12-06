import { HttpErrorResponse } from '@angular/common/http';

export const CONTENIDO_MIN = 5;
export const CONTENIDO_MAX = 2000;
export const NOMBRES_MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

/** Roles que el servidor acepta en POST /reportes/notas-periodo (el GET admite además LECTURA). */
export const ROLES_QUE_ESCRIBEN = ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO'] as const;

export type TipoPeriodo = 'mes' | 'semestre';

export interface SeleccionPeriodo {
  anio: number | null;
  tipo: TipoPeriodo;
  mes: number | null;
  semestre: number | null;
}

export function validarPeriodo(p: SeleccionPeriodo): string | null {
  if (typeof p.anio !== 'number' || !Number.isInteger(p.anio) || p.anio < 2000 || p.anio > 2100) {
    return 'El año debe ser un entero entre 2000 y 2100.';
  }
  if (p.tipo === 'mes' && (typeof p.mes !== 'number' || !Number.isInteger(p.mes) || p.mes < 1 || p.mes > 12)) {
    return 'Elegí un mes entre 1 y 12.';
  }
  if (p.tipo === 'semestre' && (typeof p.semestre !== 'number' || ![1, 2].includes(p.semestre))) {
    return 'Elegí el semestre 1 o 2.';
  }
  return null;
}

/** Misma regla que el servidor: el contenido se recorta y debe tener entre 5 y 2000 caracteres. */
export function validarContenido(texto: string): string | null {
  const t = (texto ?? '').trim();
  if (t.length < CONTENIDO_MIN) return `La nota debe tener al menos ${CONTENIDO_MIN} caracteres (sin contar espacios).`;
  if (t.length > CONTENIDO_MAX) return `La nota no puede exceder ${CONTENIDO_MAX} caracteres.`;
  return null;
}

export function etiquetaPeriodo(p: { anio: number; mes: number | null; semestre: number | null }): string {
  if (p.mes !== null) return `${NOMBRES_MESES[p.mes - 1]} ${p.anio}`;
  return `${p.semestre}.º semestre ${p.anio}`;
}

export function mensajeError(err: HttpErrorResponse, porDefecto: string): string {
  if (err.status === 0) return 'Sin conexión con el servidor.';
  const m = err.error?.message;
  const texto = Array.isArray(m) ? m.join(', ') : typeof m === 'string' ? m : '';
  return texto || porDefecto;
}
