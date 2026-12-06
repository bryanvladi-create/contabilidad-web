import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../../core/api.config';

export interface MovimientoLibroMayor {
  fecha: string;
  numero: number;
  glosa: string;
  debe: number;
  haber: number;
  saldoAcumulado: number;
}

export interface LibroMayor {
  cuenta: {
    id: string;
    codigo: string;
    nombre: string;
    naturaleza: string;
  };
  desde: string;
  hasta: string;
  centroCosto: string | null;
  saldoInicial: number;
  movimientos: MovimientoLibroMayor[];
  totalDebe: number;
  totalHaber: number;
  saldoFinal: number;
}

export interface FiltrosLibroMayor {
  cuentaId: string;
  desde: string;
  hasta: string;
  centroCosto?: string | null;
}

function construirParams(f: FiltrosLibroMayor): HttpParams {
  let p = new HttpParams().set('cuentaId', f.cuentaId).set('desde', f.desde).set('hasta', f.hasta);
  if (f.centroCosto) p = p.set('centroCosto', f.centroCosto);
  return p;
}

@Injectable({ providedIn: 'root' })
export class LibroMayorService {
  private readonly http = inject(HttpClient);

  consultar(f: FiltrosLibroMayor): Observable<LibroMayor> {
    return this.http.get<LibroMayor>(`${API_URL}/reportes/libro-mayor`, {
      params: construirParams(f),
    });
  }

  exportarPdf(f: FiltrosLibroMayor): Observable<Blob> {
    return this.http.get(`${API_URL}/reportes/libro-mayor.pdf`, {
      params: construirParams(f),
      responseType: 'blob',
    });
  }

  exportarExcel(f: FiltrosLibroMayor): Observable<Blob> {
    return this.http.get(`${API_URL}/reportes/libro-mayor.xlsx`, {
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