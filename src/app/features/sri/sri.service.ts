import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';

export interface EstadoSri {
  instalado: boolean;
  simuladorHabilitado: boolean;
}

export interface EstadoFirmaXml {
  instalado: boolean;
  disponible: boolean;
  habilitado: boolean;
  emisionSimuladaDisponible?: boolean;
  emisionRealDisponible?: boolean;
  cargaCertificadoDisponible?: boolean;
  firmaSinEnvioDisponible?: boolean;
  firmaEmpresaSinEnvioConfigurable?: boolean;
  firmaEmpresaSinEnvioHabilitada?: boolean;
  firmaEmpresaSinEnvioDisponible?: boolean;
  certificado?: { titular: string; validoDesde: string; validoHasta: string; vigente: boolean } | null;
}

export interface EstadoConectorSri extends EstadoFirmaXml {
  modo: 'simulador' | 'certificacion' | null;
}

export const ESCENARIOS = [
  { valor: 'AUTORIZADO', etiqueta: 'Validación satisfactoria' },
  { valor: 'PENDIENTE', etiqueta: 'Procesamiento pendiente' },
  { valor: 'RECHAZADO', etiqueta: 'Totales inconsistentes' },
] as const;
export type EscenarioSri = typeof ESCENARIOS[number]['valor'];

export interface ComprobantePrueba {
  id: string;
  tipo: 'FACTURA' | 'NOTA_CREDITO';
  documento: string;
  facturaOriginal: string | null;
  total: string;
  asiento: string;
  fecha: string;
  estado: EscenarioSri | 'SIN_PROCESAR';
  puedeProcesar: boolean;
}

interface ResultadoSri {
  ambiente: 'SIMULACION';
  resultado: EscenarioSri;
  mensaje: string;
}

@Injectable({ providedIn: 'root' })
export class SriService {
  private readonly http = inject(HttpClient);
  private readonly url = API_URL + '/sri';

  estado() {
    return this.http.get<EstadoSri>(this.url + '/estado');
  }

  configurar(simuladorHabilitado: boolean) {
    return this.http.patch<EstadoSri>(this.url + '/configuracion', { simuladorHabilitado });
  }

  estadoFirmaXml() {
    return this.http.get<EstadoFirmaXml>(this.url + '/firma-xml');
  }

  configurarFirmaXml(habilitado: boolean) {
    return this.http.patch<EstadoFirmaXml>(this.url + '/firma-xml', { habilitado });
  }

  configurarFirmaSinEnvio(habilitado: boolean) {
    return this.http.patch<EstadoFirmaXml>(this.url + '/firma-xml/sin-envio/configuracion', { habilitado });
  }

  guardarCertificado(archivo: string, contrasena: string) {
    return this.http.put<EstadoFirmaXml>(this.url + '/firma-xml/certificado', { archivo, contrasena });
  }

  retirarCertificado() {
    return this.http.delete<EstadoFirmaXml>(this.url + '/firma-xml/certificado');
  }

  estadoConector() {
    return this.http.get<EstadoConectorSri>(this.url + '/conector/configuracion');
  }

  configurarConector(habilitado: boolean, modo: EstadoConectorSri['modo']) {
    return this.http.patch<EstadoConectorSri>(this.url + '/conector/configuracion', { habilitado, modo });
  }

  comprobantesPrueba() {
    return this.http.get<ComprobantePrueba[]>(this.url + '/comprobantes-prueba');
  }

  procesarComprobantePrueba(tipo: ComprobantePrueba['tipo'], documentoId: string, escenario: EscenarioSri) {
    return this.http.post(this.url + '/comprobantes-prueba', { tipo, documentoId, escenario });
  }

  simular(escenario: EscenarioSri) {
    return this.http.post<ResultadoSri>(this.url + '/simulaciones', { escenario });
  }
}
