import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import { API_URL } from '../../core/api.config';
import { AuthService } from '../../core/auth.service';
import { RelojService } from '../../core/reloj.service';
import { puedeAccederPorRol } from '../../core/rol.guard';
import { PlanCuenta, PlanCuentasService } from '../plan-cuentas/plan-cuentas.service';

interface AsientoActivo {
  numero: string;
  fecha: string;
}

interface Activo {
  id: string;
  codigo: string;
  nombre: string;
  inicio: string;
  vidaMeses: number;
  costo: string;
  residual: string;
  depreciado: string;
  valorLibros: string;
  alta: AsientoActivo;
  baja: { motivo: string; valorLibros: string; asiento: AsientoActivo } | null;
  siguiente: { mes: number; fecha: string; importe: string } | null;
  depreciaciones: { mes: number; importe: string; asiento: AsientoActivo }[];
}

interface Partida {
  id: string;
  costo: string;
  fecha: string;
  cuenta: { codigo: string; nombre: string };
}

@Component({
  selector: 'app-activos-fijos',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink],
  templateUrl: './activos-fijos.component.html',
})
export class ActivosFijosComponent {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly destroy = inject(DestroyRef);
  private readonly plan = inject(PlanCuentasService);
  private readonly url = API_URL + '/activos-fijos';

  readonly puedeRegistrar = computed(() => puedeAccederPorRol(this.auth.usuario(), ['CONTADOR'], false, true, this.reloj.ahora()));
  readonly activos = signal<Activo[]>([]);
  readonly partidas = signal<Partida[]>([]);
  readonly cuentas = signal<PlanCuenta[]>([]);
  readonly gastos = computed(() => this.cuentas().filter(c => c.tipo === 'GASTO' && c.naturaleza === 'DEUDORA'));
  readonly acumuladas = computed(() => this.cuentas().filter(c => c.tipo === 'ACTIVO' && c.naturaleza === 'ACREEDORA'));
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly altaAbierta = signal(false);
  readonly bajaAbierta = signal<string | null>(null);
  baja = { fecha: '', motivo: '', perdidaId: '' };
  numero = '';
  datos = this.datosIniciales();

  constructor() { this.cargar(); }

  private cargar() {
    forkJoin({ activos: this.http.get<Activo[]>(this.url), cuentas: this.plan.listar() })
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: ({ activos, cuentas }) => {
        this.activos.set(activos);
        this.cuentas.set(cuentas.filter(c => c.activo && c.aceptaMovimiento));
      },
      error: error => this.mostrarError(error),
    });
  }

  private datosIniciales() {
    return { codigo: '', nombre: '', detalleAltaId: '', inicio: '', residual: 0, vidaMeses: 60, gastoId: '', acumuladaId: '' };
  }

  limpiarPartidas() {
    this.partidas.set([]);
    this.datos.detalleAltaId = '';
  }

  buscarPartidas() {
    this.limpiarPartidas();
    this.error.set('');
    this.ocupado.set(true);
    this.http.get<Partida[]>(this.url + '/partidas-alta', { params: { numero: this.numero.trim() } }).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.ocupado.set(false)),
    ).subscribe({
      next: partidas => {
        this.partidas.set(partidas);
        if (!partidas.length) this.error.set('No hay partidas de activo fijo disponibles en ese asiento confirmado.');
        if (partidas.length === 1) this.elegirPartida(partidas[0].id);
      },
      error: error => this.mostrarError(error),
    });
  }

  elegirPartida(id: string) {
    this.datos.detalleAltaId = id;
    this.datos.inicio = this.partidas().find(p => p.id === id)?.fecha ?? '';
  }

  guardar() {
    this.escribir(this.url, { ...this.datos, codigo: this.datos.codigo.trim().toUpperCase() }, activo => {
      this.activos.update(lista => [...lista, activo].sort((a, b) => a.codigo.localeCompare(b.codigo)));
      this.altaAbierta.set(false);
      this.numero = '';
      this.datos = this.datosIniciales();
      this.limpiarPartidas();
      this.aviso.set('Activo registrado.');
    });
  }

  depreciar(activo: Activo, mes: number) {
    this.escribir(this.url + '/' + activo.id + '/depreciaciones', { mes },
      actualizado => this.actualizarActivo(actualizado, 'Depreciación contabilizada.'));
  }

  prepararBaja(activo: Activo) {
    this.baja = { fecha: '', motivo: '', perdidaId: '' };
    this.bajaAbierta.set(activo.id);
  }

  darBaja(activo: Activo) {
    const { fecha, motivo, perdidaId } = this.baja;
    this.escribir(this.url + '/' + activo.id + '/baja', { fecha, motivo: motivo.trim(), ...(perdidaId && { perdidaId }) },
      actualizado => {
        this.actualizarActivo(actualizado, 'Baja contabilizada.');
        this.bajaAbierta.set(null);
      });
  }

  private actualizarActivo(activo: Activo, mensaje: string) {
    this.activos.update(lista => lista.map(fila => fila.id === activo.id ? activo : fila));
    this.aviso.set(mensaje);
  }

  enlace(asiento: AsientoActivo) {
    return { numero: asiento.numero, fechaAsiento: asiento.fecha, origen: 'activos-fijos' };
  }

  private escribir(url: string, datos: object, alGuardar: (activo: Activo) => void) {
    this.error.set('');
    this.aviso.set('');
    this.ocupado.set(true);
    this.http.post<Activo>(url, datos).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.ocupado.set(false))).subscribe({
      next: alGuardar,
      error: error => this.mostrarError(error),
    });
  }

  private mostrarError(error: HttpErrorResponse) {
    const mensaje = error.error?.message;
    this.error.set(Array.isArray(mensaje) ? mensaje.join('. ') : mensaje || 'No se pudo completar la operación.');
  }
}
