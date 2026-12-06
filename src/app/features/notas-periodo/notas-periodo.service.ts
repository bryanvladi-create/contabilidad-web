import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../../core/api.config';
import { SeleccionPeriodo } from './notas-periodo.util';

/** Contratos reales de GET/POST /reportes/notas-periodo. */
export interface NotaPeriodo {
  id: string;
  contenido: string;
  creadoEn: string; // ISO 8601
  autor: { id: string; nombreCompleto: string };
}

export interface ListaNotasPeriodo {
  periodo: { anio: number; mes: number | null; semestre: number | null };
  notas: NotaPeriodo[];
}

@Injectable({ providedIn: 'root' })
export class NotasPeriodoService {
  private readonly http = inject(HttpClient);

  /** La empresa sale del token; el servidor exige año y exactamente mes o semestre. */
  listar(p: SeleccionPeriodo): Observable<ListaNotasPeriodo> {
    let params = new HttpParams().set('anio', String(p.anio));
    params = p.tipo === 'mes' ? params.set('mes', String(p.mes)) : params.set('semestre', String(p.semestre));
    return this.http.get<ListaNotasPeriodo>(`${API_URL}/reportes/notas-periodo`, { params });
  }

  crear(p: SeleccionPeriodo, contenido: string): Observable<NotaPeriodo> {
    return this.http.post<NotaPeriodo>(`${API_URL}/reportes/notas-periodo`, {
      anio: p.anio,
      ...(p.tipo === 'mes' ? { mes: p.mes } : { semestre: p.semestre }),
      contenido: contenido.trim(),
    });
  }
}
