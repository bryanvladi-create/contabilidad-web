import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';

export interface DatosFormaPago {
  codigo: string;
  nombre: string;
  activo: boolean;
}
export interface FormaPago extends DatosFormaPago { id: string }

@Injectable({ providedIn: 'root' })
export class FormasPagoService {
  private readonly http = inject(HttpClient);
  private readonly url = API_URL + '/formas-pago';

  listar() { return this.http.get<FormaPago[]>(this.url); }

  guardar(datos: DatosFormaPago, id?: string) {
    return id ? this.http.patch<FormaPago>(this.url + '/' + id, datos) : this.http.post<FormaPago>(this.url, datos);
  }
}
