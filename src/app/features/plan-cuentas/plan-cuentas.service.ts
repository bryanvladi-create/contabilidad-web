import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';

export type TipoCuenta = 'ACTIVO' | 'PASIVO' | 'PATRIMONIO' | 'INGRESO' | 'GASTO' | 'ORDEN';
export type NaturalezaCuenta = 'DEUDORA' | 'ACREEDORA';
/** F6 Etapa 2 — marca para reportes CxC/CxP. */
export type TipoCuentaReporte = 'CXC' | 'CXP';
export type TarifaIva = '0' | '5' | '15' | 'NO_APLICA' | 'EXPORTACION';
export type TipoCuentaIva = 'IVA_VENTAS' | 'IVA_COMPRAS';

export interface PlanCuenta {
  id: string;
  empresaId: string;
  codigo: string;
  nombre: string;
  tipo: TipoCuenta;
  naturaleza: NaturalezaCuenta;
  nivel: number;
  cuentaPadreId: string | null;
  aceptaMovimiento: boolean;
  activo: boolean;
  tipoCuentaReporte: TipoCuentaReporte | null;
  tarifaIva?: TarifaIva | null;
  esActivoFijo?: boolean;
  tipoCuentaIva?: TipoCuentaIva | null;
  tieneAsientos: boolean;
}

export interface CrearPlanCuenta {
  codigo: string;
  nombre: string;
  tipo: TipoCuenta;
  naturaleza: NaturalezaCuenta;
  nivel: number;
  cuentaPadreId?: string;
  aceptaMovimiento?: boolean;
  tipoCuentaReporte?: TipoCuentaReporte | null;
  tarifaIva?: TarifaIva | null;
  esActivoFijo?: boolean;
  tipoCuentaIva?: TipoCuentaIva | null;
}

export interface ActualizarPlanCuenta {
  nombre?: string;
  tipo?: TipoCuenta;
  naturaleza?: NaturalezaCuenta;
  aceptaMovimiento?: boolean;
  activo?: boolean;
  tipoCuentaReporte?: TipoCuentaReporte | null;
  tarifaIva?: TarifaIva | null;
  esActivoFijo?: boolean;
  tipoCuentaIva?: TipoCuentaIva | null;
}

@Injectable({ providedIn: 'root' })
export class PlanCuentasService {
  private readonly http = inject(HttpClient);

  listar() {
    return this.http.get<PlanCuenta[]>(`${API_URL}/plan-cuentas`);
  }

  crear(dto: CrearPlanCuenta) {
    return this.http.post<PlanCuenta>(`${API_URL}/plan-cuentas`, dto);
  }

  actualizar(id: string, dto: ActualizarPlanCuenta) {
    return this.http.patch<PlanCuenta>(`${API_URL}/plan-cuentas/${id}`, dto);
  }
}
