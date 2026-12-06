import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../../core/api.config';

/** Nombres completos que figuran bajo sus cargos en los informes. null = «No registrado». */
export interface ResponsablesEmpresa {
  contadorNombre: string | null;
  representanteLegalNombre: string | null;
}

@Injectable({ providedIn: 'root' })
export class ResponsablesEmpresaService {
  private readonly http = inject(HttpClient);

  obtener(empresaId: string): Observable<ResponsablesEmpresa> {
    return this.http.get<ResponsablesEmpresa>(`${API_URL}/empresas/${empresaId}/responsables`);
  }

  actualizar(empresaId: string, datos: Partial<ResponsablesEmpresa>): Observable<ResponsablesEmpresa> {
    return this.http.patch<ResponsablesEmpresa>(`${API_URL}/empresas/${empresaId}/responsables`, datos);
  }
}
