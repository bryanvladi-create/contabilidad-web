import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';

export interface SuperadminItem {
  id: string;
  email: string;
  nombreCompleto: string;
  activo: boolean;
  creadoEn: string;
}

export interface CandidatoSuperadmin {
  id: string;
  email: string;
  nombreCompleto: string;
  esSuperadmin: boolean;
}

@Injectable({ providedIn: 'root' })
export class AdminSuperadminsService {
  private readonly http = inject(HttpClient);

  listar() {
    return this.http.get<SuperadminItem[]>(`${API_URL}/admin/superadmins`);
  }

  buscarUsuarios(q: string) {
    const params = new HttpParams().set('q', q);
    return this.http.get<CandidatoSuperadmin[]>(`${API_URL}/admin/usuarios/buscar`, { params });
  }

  promover(usuarioId: string) {
    return this.http.post<{ mensaje: string }>(
      `${API_URL}/admin/superadmins/${usuarioId}/promover`,
      {},
    );
  }

  degradar(usuarioId: string) {
    return this.http.post<{ mensaje: string }>(
      `${API_URL}/admin/superadmins/${usuarioId}/degradar`,
      {},
    );
  }
}