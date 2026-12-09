import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_URL } from '../../core/api.config';

export interface LineaRetencion {
  impuesto: '1' | '2';
  codigo: string;
  base: string;
  porcentaje: string;
  valor: string;
  tipoSustento?: string;
  numeroSustento?: string;
  claveSustento?: string;
  autorizacionSustento?: string;
  fechaSustento?: string;
  diferencia?: string;
}

export interface SolicitudRetencion {
  claveAcceso: string;
  periodoFiscal: string;
  fechaEmision: string;
  rucEmisor: string;
  nombreEmisor: string;
  identificacionRetenido: string;
  nombreRetenido: string;
  origen: 'MANUAL' | 'XML';
  lineas: LineaRetencion[];
}

export interface Retencion extends SolicitudRetencion {
  id: string;
  direccion: 'EMITIDA' | 'RECIBIDA';
  ambiente: number;
  numero: string;
  asiento: { id: string; fecha: string; numero: string; glosa: string; estado: string } | null;
}

export interface CuentasAsientoRetencion {
  cuentaContrapartidaId: string;
  cuentaRentaId?: string;
  cuentaIvaId?: string;
}

@Injectable({ providedIn: 'root' })
export class RetencionesService {
  private readonly http = inject(HttpClient);
  private readonly recurso = API_URL + '/retenciones';

  listar(periodo: string, ambiente: string, pagina: number) {
    return this.http.get<{ filas: Retencion[]; siguiente: boolean }>(this.recurso, {
      params: { periodo, ambiente, pagina },
    });
  }

  crear(datos: SolicitudRetencion) {
    return this.http.post<Retencion>(this.recurso, datos);
  }

  generarAsiento(id: string, cuentas: CuentasAsientoRetencion) {
    return this.http.post<Retencion>(this.recurso + '/' + id + '/asiento', cuentas);
  }

  vincular(id: string, numeroAsiento: string | null) {
    return this.http.patch<Retencion>(this.recurso + '/' + id + '/asiento', { numeroAsiento });
  }
}
