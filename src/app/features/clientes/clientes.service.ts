import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';

export type TipoIdentificacion = 'RUC' | 'CEDULA' | 'PASAPORTE' | 'CONSUMIDOR_FINAL';

export interface Cliente {
  id: string;
  empresaId: string;
  tipoIdentificacion: TipoIdentificacion;
  identificacion: string;
  razonSocial: string;
  direccion: string | null;
  telefono: string | null;
  email: string | null;
  activo: boolean;
  creadoEn: string;
  tieneAsientos: boolean;
}

export interface CrearCliente {
  tipoIdentificacion?: TipoIdentificacion;
  identificacion: string;
  razonSocial: string;
  direccion?: string;
  telefono?: string;
  email?: string;
}

export interface ActualizarCliente {
  tipoIdentificacion?: TipoIdentificacion;
  identificacion?: string;
  razonSocial?: string;
  direccion?: string;
  telefono?: string;
  email?: string;
  activo?: boolean;
}

@Injectable({ providedIn: 'root' })
export class ClientesService {
  private readonly http = inject(HttpClient);

  listar() {
    return this.http.get<Cliente[]>(`${API_URL}/clientes`);
  }

  crear(dto: CrearCliente) {
    return this.http.post<Cliente>(`${API_URL}/clientes`, dto);
  }

  actualizar(id: string, dto: ActualizarCliente) {
    return this.http.patch<Cliente>(`${API_URL}/clientes/${id}`, dto);
  }

  eliminar(id: string) {
    return this.http.delete<{ mensaje: string; clienteId: string }>(
      `${API_URL}/clientes/${id}`,
    );
  }
}