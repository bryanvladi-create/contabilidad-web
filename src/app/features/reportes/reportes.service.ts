import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_URL } from '../../core/api.config';

export interface LineaReporte {
  cuentaId: string;
  codigo: string;
  nombre: string;
  naturaleza: string;
  saldo: number;
}

export interface CategoriaReporte {
  codigo: string;
  etiqueta: string;
  lineas: LineaReporte[];
  subtotal: number;
}

export interface BloqueBalance {
  activo: { categorias: CategoriaReporte[]; total: number };
  pasivo: { categorias: CategoriaReporte[]; total: number };
  patrimonio: { lineas: LineaReporte[]; total: number };
  totalPasivoPatrimonio: number;
  cuadra: boolean;
}

export interface BalanceGeneral extends BloqueBalance {
  corteAl: string;
  expresadoEn: string;
  apertura?: { numero: string };
  arrastre?: { fechaCierre: string };
  resultadoCierre?: { numero: string; fecha: string; movimientos: { codigo: string; nombre: string; importe: number }[] } | null;
  comparativo: (BloqueBalance & { fechaCorte: string }) | null;
}

export interface BloqueResultados {
  ingresos: { categorias: CategoriaReporte[]; total: number };
  costoVenta: { categorias: CategoriaReporte[]; total: number } | null;
  utilidadBruta: number | null;
  gastos: { categorias: CategoriaReporte[]; total: number };
  utilidadOperacional: number;
  utilidadNeta: number;
  partidasResultado?: { clave: string; etiqueta: string; lineas: LineaReporte[]; total: number }[];
  /** Total del informe, incluye costo de ventas cuando existe. */
  totalGastos?: number;
}

export interface EstadoResultados extends BloqueResultados {
  desde: string;
  hasta: string;
  expresadoEn: string;
  comparativo: (BloqueResultados & { desde: string; hasta: string }) | null;
}

// ===========================================================================
// F6 Etapa 2 — Saldo por tercero (CxC / CxP)
// ===========================================================================

export type TipoReporteTercero = 'CXC' | 'CXP';

export interface SaldoTercero {
  terceroId: string;
  tipoIdentificacion: string;
  identificacion: string;
  razonSocial: string;
  totalDebe: number;
  totalHaber: number;
  saldo: number;
}

export interface SaldoTerceros {
  tipo: TipoReporteTercero;
  hasta: string;
  cuentas: { codigo: string; nombre: string }[];
  terceros: SaldoTercero[];
  /** Suma de los saldos individuales (solo líneas con cliente/proveedor asignado). */
  total: number;
  /** Líneas de las cuentas sin cliente/proveedor asignado; no se atribuyen a ningún tercero. */
  sinTercero: { totalDebe: number; totalHaber: number; saldo: number };
  /** Saldo contable de las cuentas del tipo = total + sinTercero.saldo. */
  saldoContable: number;
}

export interface MovimientoAuxiliar {
  fecha: string;
  numero: number;
  glosa: string;
  origen: string;
  cuentaCodigo: string;
  cuentaNombre: string;
  debe: number;
  haber: number;
  saldoAcumulado: number;
}

export interface LibroAuxiliar {
  tipo: TipoReporteTercero;
  desde: string;
  hasta: string;
  cuentas: { codigo: string; nombre: string }[];
  tercero: {
    id: string;
    tipoIdentificacion: string;
    identificacion: string;
    razonSocial: string;
  };
  saldoInicial: number;
  movimientos: MovimientoAuxiliar[];
  totalDebe: number;
  totalHaber: number;
  saldoFinal: number;
}

@Injectable({ providedIn: 'root' })
export class ReportesService {
  private readonly http = inject(HttpClient);

  // ===========================================================================
  // JSON (pantalla)
  // ===========================================================================

  balanceGeneral(hasta: string, comparar = false) {
    let params = new HttpParams().set('hasta', hasta);
    if (comparar) params = params.set('comparar', 'true');
    return this.http.get<BalanceGeneral>(`${API_URL}/reportes/balance-general`, { params });
  }

  estadoInicial(anio: number | null) {
    const params = anio === null ? new HttpParams() : new HttpParams().set('anio', anio);
    return this.http.get<BalanceGeneral>(API_URL + '/reportes/estado-inicial', { params });
  }

  saldosParaAjuste(fecha: string, cuentas: string[]) {
    const params = new HttpParams().set('fecha', fecha).set('cuentas', cuentas.join(','));
    return this.http.get<{ id: string; codigo: string; nombre: string; saldo: number }[]>(
      `${API_URL}/reportes/saldos-para-ajuste`, { params },
    );
  }

  descargarEstadoInicial(formato: 'pdf' | 'xlsx', anio: number): Observable<void> {
    return this.descargarArchivo(API_URL + '/reportes/estado-inicial.' + formato,
      new HttpParams().set('anio', anio), 'estado-situacion-financiera-inicial.' + formato);
  }

  estadoResultados(desde: string, hasta: string, comparar = false) {
    let params = new HttpParams().set('desde', desde).set('hasta', hasta);
    if (comparar) params = params.set('comparar', 'true');
    return this.http.get<EstadoResultados>(`${API_URL}/reportes/estado-resultados`, { params });
  }

  // ===========================================================================
  // F6 Etapa 2 — Saldo por tercero
  // ===========================================================================

  saldoTerceros(tipo: TipoReporteTercero, hasta: string): Observable<SaldoTerceros> {
    const params = new HttpParams().set('tipo', tipo).set('hasta', hasta);
    return this.http.get<SaldoTerceros>(`${API_URL}/reportes/saldo-terceros`, { params });
  }

  // ===========================================================================
  // F6 Etapa 2 — Libro Auxiliar
  // ===========================================================================

  libroAuxiliar(
    tipo: TipoReporteTercero,
    terceroId: string,
    desde: string,
    hasta: string,
  ): Observable<LibroAuxiliar> {
    const params = new HttpParams()
      .set('tipo', tipo)
      .set('terceroId', terceroId)
      .set('desde', desde)
      .set('hasta', hasta);
    return this.http.get<LibroAuxiliar>(`${API_URL}/reportes/libro-auxiliar`, { params });
  }

  // ===========================================================================
  // Exportación — reportes existentes
  // ===========================================================================

  descargarBalanceGeneralPdf(hasta: string, comparar = false): Observable<void> {
    let params = new HttpParams().set('hasta', hasta);
    if (comparar) params = params.set('comparar', 'true');
    return this.descargarArchivo(
      `${API_URL}/reportes/balance-general.pdf`,
      params,
      `balance-general-${hasta}.pdf`,
    );
  }

  descargarBalanceGeneralExcel(hasta: string, comparar = false): Observable<void> {
    let params = new HttpParams().set('hasta', hasta);
    if (comparar) params = params.set('comparar', 'true');
    return this.descargarArchivo(
      `${API_URL}/reportes/balance-general.xlsx`,
      params,
      `balance-general-${hasta}.xlsx`,
    );
  }

  descargarEstadoResultadosPdf(desde: string, hasta: string, comparar = false): Observable<void> {
    let params = new HttpParams().set('desde', desde).set('hasta', hasta);
    if (comparar) params = params.set('comparar', 'true');
    return this.descargarArchivo(
      `${API_URL}/reportes/estado-resultados.pdf`,
      params,
      `estado-resultados-${desde}_${hasta}.pdf`,
    );
  }

  descargarEstadoResultadosExcel(desde: string, hasta: string, comparar = false): Observable<void> {
    let params = new HttpParams().set('desde', desde).set('hasta', hasta);
    if (comparar) params = params.set('comparar', 'true');
    return this.descargarArchivo(
      `${API_URL}/reportes/estado-resultados.xlsx`,
      params,
      `estado-resultados-${desde}_${hasta}.xlsx`,
    );
  }

  // ===========================================================================
  // Exportación — F6 Etapa 2
  // ===========================================================================

  descargarSaldoTercerosPdf(tipo: TipoReporteTercero, hasta: string): Observable<void> {
    const params = new HttpParams().set('tipo', tipo).set('hasta', hasta);
    return this.descargarArchivo(
      `${API_URL}/reportes/saldo-terceros.pdf`,
      params,
      `saldo-${tipo.toLowerCase()}-${hasta}.pdf`,
    );
  }

  descargarSaldoTercerosExcel(tipo: TipoReporteTercero, hasta: string): Observable<void> {
    const params = new HttpParams().set('tipo', tipo).set('hasta', hasta);
    return this.descargarArchivo(
      `${API_URL}/reportes/saldo-terceros.xlsx`,
      params,
      `saldo-${tipo.toLowerCase()}-${hasta}.xlsx`,
    );
  }

  descargarLibroAuxiliarPdf(
    tipo: TipoReporteTercero,
    terceroId: string,
    desde: string,
    hasta: string,
  ): Observable<void> {
    const params = new HttpParams()
      .set('tipo', tipo)
      .set('terceroId', terceroId)
      .set('desde', desde)
      .set('hasta', hasta);
    return this.descargarArchivo(
      `${API_URL}/reportes/libro-auxiliar.pdf`,
      params,
      `libro-auxiliar-${tipo.toLowerCase()}-${desde}_${hasta}.pdf`,
    );
  }

  descargarLibroAuxiliarExcel(
    tipo: TipoReporteTercero,
    terceroId: string,
    desde: string,
    hasta: string,
  ): Observable<void> {
    const params = new HttpParams()
      .set('tipo', tipo)
      .set('terceroId', terceroId)
      .set('desde', desde)
      .set('hasta', hasta);
    return this.descargarArchivo(
      `${API_URL}/reportes/libro-auxiliar.xlsx`,
      params,
      `libro-auxiliar-${tipo.toLowerCase()}-${desde}_${hasta}.xlsx`,
    );
  }

  // ===========================================================================
  // Helper
  // ===========================================================================

  private descargarArchivo(
    url: string,
    params: HttpParams,
    nombreFallback: string,
  ): Observable<void> {
    return this.http
      .get(url, { params, responseType: 'blob', observe: 'response' })
      .pipe(
        map((respuesta: HttpResponse<Blob>) => {
          const blob = respuesta.body;
          if (!blob) throw new Error('Respuesta vacía del servidor');
          const nombre = this.extraerNombreArchivo(respuesta, nombreFallback);
          const urlBlob = window.URL.createObjectURL(blob);
          const enlace = document.createElement('a');
          enlace.href = urlBlob;
          enlace.download = nombre;
          document.body.appendChild(enlace);
          enlace.click();
          document.body.removeChild(enlace);
          window.URL.revokeObjectURL(urlBlob);
        }),
      );
  }

  private extraerNombreArchivo(respuesta: HttpResponse<Blob>, fallback: string): string {
    const disposition = respuesta.headers.get('Content-Disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return match?.[1] ?? fallback;
  }

  centrosCosto(): Observable<string[]> {
    return this.http.get<string[]>(`${API_URL}/reportes/centros-costo`);
  }
}
