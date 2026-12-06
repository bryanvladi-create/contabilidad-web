import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';

export type AccionAuditoria = 'INSERT' | 'UPDATE' | 'DELETE';

/**
 * M9-5: resumen mínimo de la persona usuaria. El servidor ya NO envía correo ni UUID aquí; el UUID completo viaja solo en `AuditLog.usuarioId`
 * (de donde la pantalla deriva el identificador corto de lectura). `nombreCompleto` puede venir vacío: no se inventa.
 */
export interface UsuarioAuditoria {
  nombreCompleto: string;
  activo: boolean;
}

export interface AuditLog {
  /** BIGINT exacto como texto decimal (un number se redondearía por encima de 2^53 − 1). Si se incorpora el cursor `antesDeId` a la UI, reenviar este texto sin convertirlo a Number. */
  id: string;
  empresaId: string;
  usuarioId: string;
  tablaAfectada: string;
  registroId: string;
  accion: AccionAuditoria;
  /** Ya sanitizados por el servidor (secretos redactados; correo de usuario oculto según el rol). La pantalla muestra exactamente esto. */
  estadoPrevio: Record<string, unknown> | null;
  estadoNuevo: Record<string, unknown> | null;
  ipOrigen: string | null;
  creadoEn: string;
  /** `null` si la relación no existe (usuario eliminado). */
  usuario: UsuarioAuditoria | null;
}

@Injectable({ providedIn: 'root' })
export class AuditoriaService {
  private readonly http = inject(HttpClient);

  listar() {
    return this.http.get<AuditLog[]>(`${API_URL}/audit-logs`);
  }
}