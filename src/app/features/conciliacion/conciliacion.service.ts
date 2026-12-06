import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../../core/api.config';
import { ConciliacionGuardada, ConciliacionGuardadaDetalle, MapeoCsv, ResultadoConciliacion } from './conciliacion.util';

export interface SolicitudConciliacion {
  cuentaId: string;
  csv: string;
  fechaDesde?: string;
  fechaHasta?: string;
  saldoInicialBanco?: string;
  saldoFinalBanco?: string;
  /** Entero 0–365. Si se omite, el servidor usa 5. */
  toleranciaDias?: number;
  /** true = guarda la conciliación en el historial. */
  guardar?: boolean;
  /** Opciones de importación para extractos no canónicos. */
  mapeo?: MapeoCsv;
}

@Injectable({ providedIn: 'root' })
export class ConciliacionService {
  private readonly http = inject(HttpClient);

  /**
   * POST /conciliacion-bancaria: compara el CSV con los asientos CONFIRMADOS de la cuenta y, con
   * guardar=true, deja el resultado en el historial. La empresa sale del token, nunca del cuerpo.
   */
  conciliar(solicitud: SolicitudConciliacion): Observable<ResultadoConciliacion> {
    return this.http.post<ResultadoConciliacion>(`${API_URL}/conciliacion-bancaria`, solicitud);
  }

  listarHistorial(cuentaId?: string): Observable<ConciliacionGuardada[]> {
    const params = cuentaId ? new HttpParams().set('cuentaId', cuentaId) : undefined;
    return this.http.get<ConciliacionGuardada[]>(`${API_URL}/conciliacion-bancaria/historial`, { params });
  }

  /** Devuelve el resultado guardado tal cual se obtuvo; el servidor nunca lo recalcula. */
  obtenerHistorial(id: string): Observable<ConciliacionGuardadaDetalle> {
    return this.http.get<ConciliacionGuardadaDetalle>(`${API_URL}/conciliacion-bancaria/historial/${id}`);
  }

  /** Eliminación lógica y auditada; no toca asientos. */
  eliminarHistorial(id: string): Observable<{ id: string; eliminadoEn: string }> {
    return this.http.delete<{ id: string; eliminadoEn: string }>(`${API_URL}/conciliacion-bancaria/historial/${id}`);
  }

  descargarCsv(contenido: string, nombre: string): void {
    // BOM para que Excel en Windows abra bien las tildes.
    const blob = new Blob(['\uFEFF', contenido], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}
