import { HttpErrorResponse } from '@angular/common/http';

/** Encabezado exacto que exige la API (sin distinguir mayúsculas). */
export const ENCABEZADO_CSV = 'fecha,descripcion,monto,tipo';
/** Mismo tope que la API: 1 MiB de texto UTF-8. */
export const MAX_BYTES_CSV = 1024 * 1024;

export type TipoMovimiento = 'DEBITO' | 'CREDITO';

export interface TransaccionBancaria {
  fecha: string; // ISO, p. ej. 2026-10-13T00:00:00.000Z
  descripcion: string;
  monto: number;
  tipo: TipoMovimiento;
}

export interface MovimientoContable {
  asientoDetalleId: string;
  asientoId: string;
  numeroAsiento: number;
  fecha: string;
  glosa: string;
  monto: number;
  tipo: TipoMovimiento;
}

export interface ParConciliado {
  banco: TransaccionBancaria;
  libro: MovimientoContable;
}

/** Respuesta real de POST /conciliacion-bancaria. */
export interface ResultadoConciliacion {
  /** Presente solo cuando la conciliación se guardó en el historial. */
  conciliacionId?: string;
  verificacionSaldos?: {
    fechaDesde: string;
    fechaHasta: string;
    extractoConsistente: boolean;
    diferenciaInicialCentavos: string;
    diferenciaFinalCentavos: string;
    coinciden: boolean;
  } | null;
  importacion?: {
    columnas: { campo: 'fecha' | 'descripcion' | 'monto' | 'tipo' | 'debito' | 'credito'; encabezado: string; numero: number }[];
    muestra: TransaccionBancaria[];
  };
  creadoEn?: string;
  cuentaId: string;
  totalTransaccionesBanco: number;
  totalConciliadas: number;
  conciliados: ParConciliado[];
  pendientesEnBanco: TransaccionBancaria[];
  pendientesEnLibros: MovimientoContable[];
}

export type FormatoFecha = 'YMD' | 'DMY' | 'MDY';

/** Opciones de importación para extractos que no usan el formato canónico (contrato real de la API: `mapeo`). */
export interface MapeoCsv {
  fecha?: string | number;
  descripcion?: string | number;
  monto?: string | number;
  tipo?: string | number;
  debito?: string | number;
  credito?: string | number;
  montoConSigno?: boolean;
  formatoFecha?: FormatoFecha;
}

/** Fila del historial (GET /conciliacion-bancaria/historial). */
export interface ConciliacionGuardada {
  id: string;
  cuentaId: string;
  cuenta?: { codigo: string; nombre: string };
  creadoEn: string;
  creadoPor: { id: string; nombreCompleto?: string };
  toleranciaDias: number;
  fechaDesde: string;
  fechaHasta: string;
  totalMovimientos: number;
  totalConciliados: number;
  totalPendientesBanco: number;
  totalPendientesLibros: number;
  estado: 'COMPLETA' | 'CON_PENDIENTES';
}

/** Detalle (GET /conciliacion-bancaria/historial/:id): cabecera + el resultado tal como se obtuvo. */
export interface ConciliacionGuardadaDetalle extends ConciliacionGuardada {
  resultado: ResultadoConciliacion;
}

export const ETIQUETA_ESTADO: Record<ConciliacionGuardada['estado'], string> = {
  COMPLETA: 'Sin pendientes de movimientos',
  CON_PENDIENTES: 'Con pendientes',
};

/** Arma el `mapeo` solo con lo que el usuario llenó; los números de columna se envían como número. */
export function construirMapeo(o: {
  formatoFecha: FormatoFecha | '';
  montoConSigno: boolean;
  columnas: Partial<Record<'fecha' | 'descripcion' | 'monto' | 'tipo' | 'debito' | 'credito', string>>;
}): MapeoCsv | undefined {
  const m: MapeoCsv = {};
  for (const [k, v] of Object.entries(o.columnas)) {
    const t = (v ?? '').trim();
    if (!t) continue;
    (m as Record<string, string | number>)[k] = /^\d+$/.test(t) ? Number(t) : t;
  }
  if (o.montoConSigno) m.montoConSigno = true;
  if (o.formatoFecha) m.formatoFecha = o.formatoFecha;
  return Object.keys(m).length ? m : undefined;
}

export interface TotalesPorTipo {
  creditos: number;
  debitos: number;
  cantidad: number;
}

/** Quita BOM y espacios iniciales para inspeccionar la primera línea. */
export function primeraLinea(texto: string): string {
  const limpio = texto.replace(/^\uFEFF/, '');
  const fin = limpio.search(/\r|\n/);
  return (fin === -1 ? limpio : limpio.slice(0, fin)).trim();
}

export function bytesUtf8(texto: string): number {
  return new TextEncoder().encode(texto).length;
}

/**
 * Comprobación previa en el navegador, solo para ahorrar un viaje al servidor.
 * El servidor sigue siendo quien valida filas, fechas, montos y tipos.
 * Devuelve un mensaje o null si no hay nada que objetar.
 */
export function validarCsvPrevio(csv: string): string | null {
  if (!csv || !csv.trim()) return 'Carga un archivo CSV o pega su contenido.';
  if (bytesUtf8(csv) > MAX_BYTES_CSV) return 'El CSV supera el máximo de 1 MiB.';
  if (csv.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).filter((l) => l.trim() !== '').length < 2) {
    return 'El CSV debe tener un encabezado y al menos un movimiento.';
  }
  // El formato de columnas, fechas e importes lo valida el servidor (acepta el formato canónico y variantes sin ambigüedad).
  return null;
}

/** Valida los días de tolerancia igual que la API: entero entre 0 y 365. */
export function validarTolerancia(valor: unknown): string | null {
  if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < 0 || valor > 365) {
    return 'La tolerancia debe ser un número entero de días entre 0 y 365.';
  }
  return null;
}

/**
 * Decodifica el archivo como UTF-8; si no es UTF-8 válido (típico de exportes
 * bancarios con tildes en Windows-1252) lo reintenta en Windows-1252.
 */
export function decodificarCsv(buffer: ArrayBuffer): { texto: string; codificacion: 'utf-8' | 'windows-1252' } {
  try {
    return { texto: new TextDecoder('utf-8', { fatal: true }).decode(buffer), codificacion: 'utf-8' };
  } catch {
    return { texto: new TextDecoder('windows-1252').decode(buffer), codificacion: 'windows-1252' };
  }
}

/** Suma en centavos enteros para no arrastrar errores de punto flotante. */
export function totalesPorTipo(items: readonly { monto: number; tipo: TipoMovimiento }[]): TotalesPorTipo {
  let creditos = 0;
  let debitos = 0;
  for (const i of items) {
    const c = Math.round(i.monto * 100);
    if (i.tipo === 'CREDITO') creditos += c;
    else debitos += c;
  }
  return { creditos: creditos / 100, debitos: debitos / 100, cantidad: items.length };
}

export function fechaCorta(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('T')[0].split('-');
  return `${d}/${m}/${y}`;
}

export function diaISO(iso: string): string {
  return iso.split('T')[0];
}

/** Rango de fechas (YYYY-MM-DD) cubierto por el extracto, o null si no hay movimientos. */
export function rangoExtracto(r: ResultadoConciliacion): { desde: string; hasta: string } | null {
  const dias = [...r.conciliados.map((c) => c.banco.fecha), ...r.pendientesEnBanco.map((p) => p.fecha)].map(diaISO);
  if (!dias.length) return null;
  dias.sort();
  return { desde: dias[0], hasta: dias[dias.length - 1] };
}

/** Suma o resta días a una fecha YYYY-MM-DD (en UTC, sin husos horarios). */
export function desplazarDias(dia: string, dias: number): string {
  const f = new Date(`${dia}T00:00:00.000Z`);
  f.setUTCDate(f.getUTCDate() + dias);
  return f.toISOString().slice(0, 10);
}

/**
 * Filtro SOLO DE VISTA: la API devuelve todos los movimientos históricos de la
 * cuenta sin acotar por fechas; aquí se puede limitar a los que caen dentro del
 * rango del extracto ± la tolerancia. No cambia el resultado del servidor.
 */
export function libroDentroDelRango(
  lista: readonly MovimientoContable[],
  rango: { desde: string; hasta: string } | null,
  toleranciaDias: number,
): MovimientoContable[] {
  if (!rango) return [...lista];
  const desde = desplazarDias(rango.desde, -toleranciaDias);
  const hasta = desplazarDias(rango.hasta, toleranciaDias);
  return lista.filter((m) => {
    const d = diaISO(m.fecha);
    return d >= desde && d <= hasta;
  });
}

export function etiquetaTipo(tipo: TipoMovimiento): string {
  return tipo === 'CREDITO' ? 'Crédito (entrada)' : 'Débito (salida)';
}

/** Neutraliza celdas que una hoja de cálculo interpretaría como fórmula. */
export function celdaCsvSegura(valor: string | number): string {
  let s = String(valor);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function construirCsv(encabezados: string[], filas: (string | number)[][]): string {
  return [encabezados, ...filas].map((f) => f.map(celdaCsvSegura).join(',')).join('\r\n') + '\r\n';
}

export function mensajeError(err: HttpErrorResponse, porDefecto = 'No se pudo completar la conciliación'): string {
  if (err.status === 0) return 'Sin conexión con el servidor.';
  if (err.status === 413) return 'El CSV es demasiado grande para el servidor.';
  const m = err.error?.message;
  const texto = Array.isArray(m) ? m.join(', ') : typeof m === 'string' ? m : '';
  if (err.status === 403) return texto || 'Tu rol no tiene permiso para conciliar.';
  return texto || porDefecto;
}
