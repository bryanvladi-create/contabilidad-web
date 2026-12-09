import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { API_URL } from '../../core/api.config';

export type OrigenAsiento =
  | 'MANUAL'
  | 'APERTURA'
  | 'CONCILIACION_BANCARIA'
  | 'AJUSTE'
  | 'CIERRE'
  | 'REVERSION';

export type EstadoAsiento = 'BORRADOR' | 'CONFIRMADO' | 'ANULADO';
export type TipoOperacion = 'COMPRA' | 'VENTA' | 'OTRO';

export interface FiltrosFecha {
  fechaDesde?: string | null;
  fechaHasta?: string | null;
}

/** Tercero anidado tal como lo devuelve el backend en cada asientoDetalle. */
export interface TerceroResumen {
  id: string;
  tipoIdentificacion: string;
  identificacion: string;
  razonSocial: string;
}

export interface DetalleAsiento {
  id?: string;
  cuentaId: string;
  debe: number | string;
  haber: number | string;
  detalle?: string | null;
  centroCosto?: string | null;
  clienteId?: string | null;
  proveedorId?: string | null;
  cuenta?: {
    id: string;
    codigo: string;
    nombre: string;
  };
  cliente?: TerceroResumen | null;
  proveedor?: TerceroResumen | null;
}

export interface Asiento {
  id: string;
  empresaId: string;
  numero: number;
  fecha: string;
  glosa: string;
  origen: OrigenAsiento;
  estado: EstadoAsiento;
  tipoOperacion?: TipoOperacion | null;
  totalDebe: number | string;
  totalHaber: number | string;
  motivoAnulacion?: string | null;
  asientoReversionId?: string | null;
  creadoPor: string;
  creadoEn: string;
  asientoDetalles?: DetalleAsiento[];
  // Fase 5b
  revisado: boolean;
  revisadoEn: string | null;
  revisadoPor: { id: string; nombreCompleto: string } | null;
  totalNotas: number;
}

export interface AuditorNota {
  id: string;
  contenido: string;
  creadoEn: string;
  usuario: { id: string; nombreCompleto: string };
}

export interface LineaNueva {
  cuentaId: string;
  debe?: number;
  haber?: number;
  detalle?: string;
  centroCosto?: string;
  clienteId?: string;
  proveedorId?: string;
}

/**
 * Datos con los que la conciliación bancaria inicia un asiento en el libro diario (vía estado de navegación).
 * Solo precarga el formulario: el usuario elige la contrapartida, revisa y confirma. Nada se crea automáticamente.
 */
export interface PrefillAsientoBanco {
  cuentaId: string; // cuenta de banco conciliada
  fecha: string; // YYYY-MM-DD
  descripcion: string;
  monto: number; // positivo
  tipo: 'DEBITO' | 'CREDITO'; // visto desde el banco: CREDITO = entra dinero
  conciliacionId?: string;
}

/** Valida lo recibido por el estado de navegación: si falta algo imprescindible, no precarga nada. */
export function validarPrefillBanco(x: unknown): PrefillAsientoBanco | null {
  if (!x || typeof x !== 'object') return null;
  const p = x as Record<string, unknown>;
  const fechaOk = typeof p['fecha'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p['fecha']) && !Number.isNaN(Date.parse(p['fecha']));
  const montoOk = typeof p['monto'] === 'number' && Number.isFinite(p['monto']) && p['monto'] > 0 && Math.round(p['monto'] * 100) / 100 === p['monto'];
  if (typeof p['cuentaId'] !== 'string' || !p['cuentaId'] || !fechaOk || !montoOk) return null;
  if (typeof p['descripcion'] !== 'string' || !p['descripcion'].trim()) return null;
  if (p['tipo'] !== 'DEBITO' && p['tipo'] !== 'CREDITO') return null;
  return {
    cuentaId: p['cuentaId'], fecha: p['fecha'] as string, descripcion: p['descripcion'].trim().slice(0, 250),
    monto: p['monto'] as number, tipo: p['tipo'],
    ...(typeof p['conciliacionId'] === 'string' ? { conciliacionId: p['conciliacionId'] } : {}),
  };
}

export interface NuevoAsiento {
  fecha: string;
  glosa: string;
  origen?: OrigenAsiento;
  estado?: EstadoAsiento;
  tipoOperacion?: TipoOperacion | null;
  detalles: LineaNueva[];
}

export interface NuevoAsientoReemplazo {
  fecha?: string;
  glosa?: string;
  origen?: OrigenAsiento;
  estado?: EstadoAsiento;
  detalles?: LineaNueva[];
}

export interface ReemplazarAsiento {
  motivo: string;
  nuevoAsiento?: NuevoAsientoReemplazo;
}

export interface ReemplazarResult {
  mensaje: string;
  asientoAnuladoId: string;
  reversionId: string;
  nuevoAsientoId: string | null;
}

export interface EliminarAsientoResult {
  mensaje: string;
  asientoId: string;
  numero: number;
}

export interface EditarAsiento {
  fecha?: string;
  glosa?: string;
  tipoOperacion?: TipoOperacion | null;
  detalles?: LineaNueva[];
}

function construirParams(filtros?: FiltrosFecha): HttpParams {
  let params = new HttpParams();
  if (filtros?.fechaDesde) params = params.set('fechaDesde', filtros.fechaDesde);
  if (filtros?.fechaHasta) params = params.set('fechaHasta', filtros.fechaHasta);
  return params;
}

@Injectable({ providedIn: 'root' })
export class AsientosService {
  private readonly http = inject(HttpClient);

  listar(filtros?: FiltrosFecha): Observable<Asiento[]> {
    return this.http.get<Asiento[]>(`${API_URL}/asientos`, {
      params: construirParams(filtros),
    });
  }

  crear(dto: NuevoAsiento) {
    return this.http.post<Asiento>(`${API_URL}/asientos`, dto);
  }

  /** BORRADOR → CONFIRMADO. A partir de aquí el asiento impacta reportes. */
  confirmar(asientoId: string) {
    return this.http.patch<Asiento>(
      `${API_URL}/asientos/${asientoId}/confirmar`,
      {},
    );
  }

  /** Edita un asiento BORRADOR en sitio (mismo ID, mismo número). */
  editar(asientoId: string, dto: EditarAsiento) {
    return this.http.patch<Asiento>(
      `${API_URL}/asientos/${asientoId}/editar`,
      dto,
    );
  }

  /** Elimina físicamente un asiento BORRADOR. Solo aplica si nunca impactó libros. */
  eliminar(asientoId: string): Observable<EliminarAsientoResult> {
    return this.http.delete<EliminarAsientoResult>(
      `${API_URL}/asientos/${asientoId}`,
    );
  }

  reemplazar(asientoId: string, dto: ReemplazarAsiento) {
    return this.http.post<ReemplazarResult>(
      `${API_URL}/asientos/${asientoId}/reemplazar`,
      dto,
    );
  }

  /**
   * Descarga el libro diario (Excel o PDF) respetando el rango de fechas. `incluirHistorico` replica el interruptor
   * de la pantalla: false excluye anulados y reversiones; si se omite, el servidor incluye todos los estados.
   */
  descargarLibroDiario(
    formato: 'xlsx' | 'pdf',
    filtros?: FiltrosFecha & { incluirHistorico?: boolean },
  ): Observable<Blob> {
    let params = construirParams(filtros);
    if (filtros?.incluirHistorico !== undefined) {
      params = params.set('incluirHistorico', String(filtros.incluirHistorico));
    }
    return this.http
      .get(`${API_URL}/reportes/libro-diario.${formato}`, {
        params,
        responseType: 'blob',
      })
      .pipe(
        tap((blob) => {
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = `libro-diario-${new Date().toISOString().slice(0, 10)}.${formato}`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(link.href);
        }),
      );
  }

  descargarLibroDiarioExcel(filtros?: FiltrosFecha): Observable<Blob> {
    return this.descargarLibroDiario('xlsx', filtros);
  }

  // =========================================================================
  // FASE 5b — Notas del auditor
  // =========================================================================

  listarNotas(asientoId: string): Observable<AuditorNota[]> {
    return this.http.get<AuditorNota[]>(`${API_URL}/asientos/${asientoId}/notas`);
  }

  crearNota(asientoId: string, contenido: string): Observable<AuditorNota> {
    return this.http.post<AuditorNota>(
      `${API_URL}/asientos/${asientoId}/notas`,
      { contenido },
    );
  }

  // =========================================================================
  // FASE 5b — Marcar / desmarcar como revisado
  // =========================================================================

  marcarRevisado(asientoId: string): Observable<Asiento> {
    return this.http.post<Asiento>(
      `${API_URL}/asientos/${asientoId}/revisar`,
      {},
    );
  }

  desmarcarRevisado(asientoId: string): Observable<Asiento> {
    return this.http.delete<Asiento>(
      `${API_URL}/asientos/${asientoId}/revisar`,
    );
  }
}
