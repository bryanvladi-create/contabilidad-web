import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';
import { RegistrarEmpresa } from '../dashboard/empresa.service';

export interface EmpresaAdmin {
  id: string;
  ruc: string;
  razonSocial: string;
  nombreComercial: string | null;
  tipoCompania: string | null;
  ciudad: string | null;
  provincia: string | null;
  activo: boolean;
  creadoEn: string;
  totalUsuarios: number;
}

/**
 * Payload de alta/edición de empresa.
 * Extiende RegistrarEmpresa con los 4 campos tributarios de Etapa A.
 */
export type EmpresaPayload = Partial<RegistrarEmpresa> & {
  tipoDeclaracionIva?: 'MENSUAL' | 'SEMESTRAL';
  fechaInicioActividades?: string | null;
  granContribuyente?: boolean;
  numeroResolucionGranContribuyente?: string;
};

/** Fila completa de la tabla `empresas` (respuesta de GET /empresas/:id). */
export interface EmpresaCompleta {
  id: string;
  ruc: string;
  razonSocial: string;
  nombreComercial: string | null;
  tipoCompania: string | null;
  numeroExpediente: string | null;
  propietario: string | null;
  regimenTributario: string | null;
  obligadoContabilidad: boolean;
  direccionMatriz: string | null;
  provincia: string | null;
  ciudad: string | null;
  telefono: string | null;
  emailContacto: string | null;
  representanteLegalNombre: string | null;
  representanteLegalTipoDoc: string | null;
  representanteLegalNumero: string | null;
  representanteLegalNacionalidad: string | null;
  contadorNombre: string | null;
  contadorIdentificacion: string | null;
  contadorRegistroProfesional: string | null;
  sectorEconomico: string | null;
  grupoEconomico: string | null;
  contribuyenteEspecial: boolean;
  numeroResolucionContribuyenteEspecial: string | null;
  agenteRetencion: boolean;
  numeroResolucionAgenteRetencion: string | null;
  tipoDeclaracionIva: 'MENSUAL' | 'SEMESTRAL';
  fechaInicioActividades: string | null;
  granContribuyente: boolean;
  numeroResolucionGranContribuyente: string | null;
  activo: boolean;
  creadoEn: string;
}

@Injectable({ providedIn: 'root' })
export class AdminEmpresasService {
  private readonly http = inject(HttpClient);

  listarTodas() {
    return this.http.get<EmpresaAdmin[]>(`${API_URL}/empresas/todas`);
  }

  /** Crea una empresa cliente VACÍA (sin usuarios). Solo superadmin. */
  crearEmpresaCliente(dto: EmpresaPayload) {
    return this.http.post<{ id: string; razonSocial: string }>(
      `${API_URL}/empresas/cliente`,
      dto,
    );
  }

  /** Carga la empresa completa para editar. Solo superadmin. */
  obtenerPorId(id: string) {
    return this.http.get<EmpresaCompleta>(`${API_URL}/empresas/${id}`);
  }

  /** Actualiza una empresa. Solo superadmin. */
  actualizar(id: string, dto: EmpresaPayload) {
    return this.http.patch<EmpresaCompleta>(`${API_URL}/empresas/${id}`, dto);
  }
}