import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';

export interface PeriodoItem {
  id: string;
  anio: number;
  mes: number | null;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
  cerradoEn: string | null;
  cerradoPor: string | null;
  asientoCierreId: string | null;
}

@Injectable({ providedIn: 'root' })
export class PeriodosService {
  private readonly http = inject(HttpClient);

  listar() {
    return this.http.get<PeriodoItem[]>(`${API_URL}/periodos`);
  }

  // =========================================================================
  // Cierre ANUAL
  // =========================================================================

  cerrar(anio: number) {
    return this.http.post<{ mensaje: string; asientoCierreId: string | null; utilidad: number; sinAsiento: boolean }>(
      `${API_URL}/periodos/cerrar`,
      { anio },
    );
  }

  reabrir(anio: number, motivo: string) {
    return this.http.post<{ mensaje: string; asientoReversionId: string | null; sinAsientoCierre: boolean }>(
      `${API_URL}/periodos/reabrir`,
      { anio, motivo },
    );
  }

  // =========================================================================
  // F6 Etapa 2 — Cierre MENSUAL
  // =========================================================================

  cerrarMes(anio: number, mes: number) {
    return this.http.post<{ mensaje: string }>(`${API_URL}/periodos/cerrar-mes`, {
      anio,
      mes,
    });
  }

  reabrirMes(anio: number, mes: number, motivo: string) {
    return this.http.post<{ mensaje: string }>(`${API_URL}/periodos/reabrir-mes`, {
      anio,
      mes,
      motivo,
    });
  }
}