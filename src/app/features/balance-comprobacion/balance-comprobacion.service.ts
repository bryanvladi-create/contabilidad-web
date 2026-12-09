import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../../core/api.config';

export interface CuentaBalanceComprobacion {
  cuentaId: string;
  codigo: string;
  nombre: string;
  tipo: string;
  naturaleza: string;
  totalDebe: number;
  totalHaber: number;
  saldoDeudor: number;
  saldoAcreedor: number;
  ajustes?: { debe: number; haber: number; deudorPrevio: number; acreedorPrevio: number };
}

export interface BalanceComprobacion {
  desde: string;
  hasta: string;
  centroCosto: string | null;
  cuentas: CuentaBalanceComprobacion[];
  totalDebe: number;
  totalHaber: number;
  totalSaldoDeudor: number;
  totalSaldoAcreedor: number;
  cuadra: boolean;
  /** true = posterior al cierre anual (incluye el asiento CIERRE); false = anterior al cierre. */
  incluyeCierre: boolean;
}

export interface FiltrosBalanceComprobacion {
  desde: string;
  hasta: string;
  centroCosto?: string | null;
  /** Por defecto true (posterior al cierre). false excluye el asiento de cierre anual. */
  incluirCierre?: boolean;
}

function construirParams(f: FiltrosBalanceComprobacion): HttpParams {
  let p = new HttpParams().set('desde', f.desde).set('hasta', f.hasta);
  if (f.centroCosto) p = p.set('centroCosto', f.centroCosto);
  if (f.incluirCierre === false) p = p.set('incluirCierre', 'false');
  return p;
}

@Injectable({ providedIn: 'root' })
export class BalanceComprobacionService {
  private readonly http = inject(HttpClient);

  consultar(f: FiltrosBalanceComprobacion): Observable<BalanceComprobacion> {
    return this.http.get<BalanceComprobacion>(`${API_URL}/reportes/balance-comprobacion`, {
      params: construirParams(f).set('desglosarAjustes', 'true'),
    });
  }

  exportarPdf(f: FiltrosBalanceComprobacion): Observable<Blob> {
    return this.http.get(`${API_URL}/reportes/balance-comprobacion.pdf`, {
      params: construirParams(f),
      responseType: 'blob',
    });
  }

  exportarExcel(f: FiltrosBalanceComprobacion): Observable<Blob> {
    return this.http.get(`${API_URL}/reportes/balance-comprobacion.xlsx`, {
      params: construirParams(f),
      responseType: 'blob',
    });
  }

  descargar(blob: Blob, nombre: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nombre;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}