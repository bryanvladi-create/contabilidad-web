import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';

export type Rol =
  | 'ADMIN'
  | 'CONTADOR'
  | 'AUDITOR'
  | 'AUDITOR_INTERNO'
  | 'AUDITOR_EXTERNO'
  | 'LECTURA';

export interface UsuarioDeEmpresa {
  usuarioId: string;
  empresaId: string;
  rol: Rol;
  activo: boolean;
  creadoEn: string;
  usuario: {
    id: string;
    email: string;
    nombreCompleto: string;
    activo: boolean;
    creadoEn: string;
    esSuperadmin: boolean;
  };
  permisosExtra: {
    permiteEdicionExtra: boolean;
    puedeFirmarXml?: boolean;
    vigente: boolean;
    expiraEn: string | null;
    otorgadoPor: string | null;
    otorgadoEn: string | null;
  };
}

export interface UsuarioCandidato {
  id: string;
  email: string;
  nombreCompleto: string;
}

export interface CrearUsuarioDto {
  email: string;
  nombreCompleto: string;
  passwordTemporal: string;
  rol: Rol;
}

export interface VincularUsuarioDto {
  email: string;
  rol: Rol;
}

export interface ActualizarUsuarioDto {
  rol?: Rol;
  activo?: boolean;
}

export interface ActualizarPermisosDto {
  permiteEdicionExtra: boolean;
  duracionMinutos?: 15 | 30 | 60;
}

export interface ActualizarNombreUsuarioDto {
  nombreCompleto: string;
}

@Injectable({ providedIn: 'root' })
export class UsuariosService {
  private readonly http = inject(HttpClient);

  listar(empresaId: string) {
    return this.http.get<UsuarioDeEmpresa[]>(`${API_URL}/empresas/${empresaId}/usuarios`);
  }

  crear(empresaId: string, dto: CrearUsuarioDto) {
    return this.http.post<{ mensaje: string; usuario: unknown; membresia: unknown }>(
      `${API_URL}/empresas/${empresaId}/usuarios/crear`,
      dto,
    );
  }

  vincular(empresaId: string, dto: VincularUsuarioDto) {
    return this.http.post<{ mensaje: string; usuario: unknown; membresia: unknown }>(
      `${API_URL}/empresas/${empresaId}/usuarios/vincular`,
      dto,
    );
  }

  actualizar(empresaId: string, usuarioId: string, dto: ActualizarUsuarioDto) {
    return this.http.patch<{ mensaje: string; membresia: unknown }>(
      `${API_URL}/empresas/${empresaId}/usuarios/${usuarioId}`,
      dto,
    );
  }

  actualizarPermisos(empresaId: string, usuarioId: string, dto: ActualizarPermisosDto) {
    return this.http.patch<{ mensaje: string; permisosExtra: unknown }>(
      `${API_URL}/empresas/${empresaId}/usuarios/${usuarioId}/permisos`,
      dto,
    );
  }

  actualizarPermisoFirmaXml(empresaId: string, usuarioId: string, puedeFirmarXml: boolean) {
    return this.http.patch<{ mensaje: string }>(
      `${API_URL}/empresas/${empresaId}/usuarios/${usuarioId}/permiso-firma-xml`, { puedeFirmarXml },
    );
  }

  actualizarNombre(empresaId: string, usuarioId: string, dto: ActualizarNombreUsuarioDto) {
    return this.http.patch<{ mensaje: string; usuario: unknown }>(
      `${API_URL}/empresas/${empresaId}/usuarios/${usuarioId}/nombre`,
      dto,
    );
  }

  buscar(empresaId: string, query: string) {
    const q = encodeURIComponent(query);
    return this.http.get<UsuarioCandidato[]>(
      `${API_URL}/empresas/${empresaId}/usuarios/buscar?q=${q}`,
    );
  }

  resetPassword(empresaId: string, usuarioId: string, passwordTemporal: string) {
    return this.http.post<{ mensaje: string }>(
      `${API_URL}/empresas/${empresaId}/usuarios/${usuarioId}/reset-password`,
      { passwordTemporal },
    );
  }
}