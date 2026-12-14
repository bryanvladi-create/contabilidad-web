import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';

export interface EstadoSri {
  instalado: boolean;
  simuladorHabilitado: boolean;
}

export const ESCENARIOS = [
  { valor: 'AUTORIZADO', etiqueta: 'Validación satisfactoria' },
  { valor: 'PENDIENTE', etiqueta: 'Procesamiento pendiente' },
  { valor: 'RECHAZADO', etiqueta: 'Totales inconsistentes' },
] as const;
export type EscenarioSri = typeof ESCENARIOS[number]['valor'];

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

  simular(escenario: EscenarioSri) {
    return this.http.post<ResultadoSri>(this.url + '/simulaciones', { escenario });
  }
}
