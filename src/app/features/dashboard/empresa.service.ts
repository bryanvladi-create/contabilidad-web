import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';

export type TipoCompania = 'SA' | 'LTDA' | 'SAS' | 'EP' | 'COOPERATIVA' | 'FUNDACION' | 'OTRA';
export type RegimenTributario = 'RIMPE_NEGOCIO_POPULAR' | 'RIMPE_EMPRENDEDOR' | 'GENERAL';
export type TipoDocumento = 'CEDULA' | 'PASAPORTE' | 'RUC';
export type Nacionalidad = 'ECUATORIANA' | 'EXTRANJERA';

export interface Empresa {
  id: string;
  ruc: string;
  razonSocial: string;
  nombreComercial: string | null;
  propietario: string | null;
  numeroExpediente: string | null;
  tipoCompania: TipoCompania | null;
  regimenTributario: RegimenTributario | null;
  obligadoContabilidad: boolean;
  provincia: string | null;
  ciudad: string | null;
  direccionMatriz: string | null;
  telefono: string | null;
  emailContacto: string | null;
  representanteLegalNombre: string | null;
  representanteLegalTipoDoc: TipoDocumento | null;
  representanteLegalNumero: string | null;
  representanteLegalNacionalidad: Nacionalidad | null;
  contadorNombre: string | null;
  contadorIdentificacion: string | null;
  contadorRegistroProfesional: string | null;
  sectorEconomico: string | null;
  grupoEconomico: string | null;
  contribuyenteEspecial: boolean;
  numeroResolucionContribuyenteEspecial: string | null;
  agenteRetencion: boolean;
  numeroResolucionAgenteRetencion: string | null;
  ambienteSri: number;
  activo: boolean;
  creadoEn: string;
}

export interface RegistrarEmpresa {
  // Obligatorios
  ruc: string;
  razonSocial: string;
  tipoCompania: TipoCompania;
  numeroExpediente: string;
  direccionMatriz: string;
  provincia: string;
  ciudad: string;
  representanteLegalNombre: string;
  representanteLegalNumero: string;
  contadorNombre: string;
  contadorIdentificacion: string;

  // Opcionales
  nombreComercial?: string;
  propietario?: string;
  telefono?: string;
  emailContacto?: string;
  regimenTributario?: RegimenTributario;
  obligadoContabilidad?: boolean;
  sectorEconomico?: string;
  grupoEconomico?: string;
  contribuyenteEspecial?: boolean;
  numeroResolucionContribuyenteEspecial?: string;
  agenteRetencion?: boolean;
  numeroResolucionAgenteRetencion?: string;
  representanteLegalTipoDoc?: TipoDocumento;
  representanteLegalNacionalidad?: Nacionalidad;
  contadorRegistroProfesional?: string;
}

@Injectable({ providedIn: 'root' })
export class EmpresaService {
  private readonly http = inject(HttpClient);

  obtenerMia() {
    return this.http.get<Empresa>(`${API_URL}/empresas/mia`);
  }
}