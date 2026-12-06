import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';

export type TipoIdentificacion = 'RUC' | 'CEDULA' | 'PASAPORTE' | 'CONSUMIDOR_FINAL';

export interface Proveedor {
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

export interface CrearProveedor {
  tipoIdentificacion?: TipoIdentificacion;
  identificacion: string;
  razonSocial: string;
  direccion?: string;
  telefono?: string;
  email?: string;
}

export interface ActualizarProveedor {
  tipoIdentificacion?: TipoIdentificacion;
  identificacion?: string;
  razonSocial?: string;
  direccion?: string;
  telefono?: string;
  email?: string;
  activo?: boolean;
}

@Injectable({ providedIn: 'root' })
export class ProveedoresService {
  private readonly http = inject(HttpClient);

  listar() {
    return this.http.get<Proveedor[]>(`${API_URL}/proveedores`);
  }

  crear(dto: CrearProveedor) {
    return this.http.post<Proveedor>(`${API_URL}/proveedores`, dto);
  }

  actualizar(id: string, dto: ActualizarProveedor) {
    return this.http.patch<Proveedor>(`${API_URL}/proveedores/${id}`, dto);
  }

  eliminar(id: string) {
    return this.http.delete<{ mensaje: string; proveedorId: string }>(
      `${API_URL}/proveedores/${id}`,
    );
  }
}