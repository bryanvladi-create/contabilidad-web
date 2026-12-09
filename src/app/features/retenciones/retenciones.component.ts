import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { puedeAccederPorRol } from '../../core/rol.guard';
import { RelojService } from '../../core/reloj.service';
import { leerRetencionXml, MAX_XML_RETENCION } from './retencion-xml';
import { PlanCuenta, PlanCuentasService } from '../plan-cuentas/plan-cuentas.service';
import { CuentasAsientoRetencion, LineaRetencion, Retencion, RetencionesService, SolicitudRetencion } from './retenciones.service';

function monto(centavos: bigint): string {
  return (centavos / 100n).toString() + '.' + (centavos % 100n).toString().padStart(2, '0');
}

function mesActual(): string {
  const hoy = new Date();
  return hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0');
}

function lineaVacia(): LineaRetencion {
  return { impuesto: '1', codigo: '', base: '', porcentaje: '', valor: '' };
}

function borradorVacio(): SolicitudRetencion {
  return {
    claveAcceso: '', periodoFiscal: mesActual(), fechaEmision: '', rucEmisor: '', nombreEmisor: '',
    identificacionRetenido: '', nombreRetenido: '', origen: 'MANUAL', lineas: [lineaVacia()],
  };
}

function mensaje(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const dato = error.error?.message;
    if (typeof dato === 'string') return dato;
    if (Array.isArray(dato) && dato.every(x => typeof x === 'string')) return dato.join(' · ');
    return 'No se pudo completar la operación. Intenta nuevamente.';
  }
  return error instanceof Error ? error.message : 'No se pudo leer el archivo.';
}

@Component({
  selector: 'app-retenciones',
  imports: [FormsModule, NgTemplateOutlet],
  templateUrl: './retenciones.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RetencionesComponent {
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly api = inject(RetencionesService);
  private readonly planCuentas = inject(PlanCuentasService);
  private readonly destruccion = inject(DestroyRef);
  private consulta = 0;
  private lectura = 0;
  private empresa: string | null = null;
  readonly puedeEscribir = computed(() =>
    puedeAccederPorRol(this.auth.usuario(), ['CONTADOR'], false, true, this.reloj.ahora()));
  readonly periodo = signal(mesActual());
  readonly ambiente = signal('2');
  readonly pagina = signal(1);
  readonly reducirPagina = (n: number) => n - 1;
  readonly aumentarPagina = (n: number) => n + 1;
  readonly siguiente = signal(false);
  readonly filas = signal<Retencion[]>([]);
  readonly consultando = signal(false);
  readonly guardando = signal(false);
  readonly leyendo = signal(false);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);
  readonly abierto = signal<Retencion | null>(null);
  readonly borrador = signal<SolicitudRetencion | null>(null);
  readonly vinculando = signal(false);
  readonly cuentas = signal<PlanCuenta[] | null>(null);
  readonly cargandoCuentas = signal(false);
  readonly generando = signal(false);
  readonly prepararAsiento = signal(false);
  readonly importes = computed(() => {
    let renta = 0n;
    let iva = 0n;
    for (const linea of this.abierto()?.lineas ?? []) {
      const [entero, decimales = ''] = linea.valor.split('.');
      const centavos = BigInt(entero) * 100n + BigInt(decimales.padEnd(2, '0'));
      if (linea.impuesto === '1') renta += centavos;
      else iva += centavos;
    }
    return { renta: monto(renta), iva: monto(iva), total: monto(renta + iva) };
  });
  cuentaRenta = '';
  cuentaIva = '';
  cuentaContrapartida = '';
  numeroAsiento = '';

  constructor() {
    effect(() => {
      const empresa = this.auth.usuario()?.empresaId ?? null;
      if (empresa !== this.empresa) {
        this.empresa = empresa;
        ++this.consulta;
        ++this.lectura;
        this.filas.set([]);
        this.borrador.set(null);
        this.abierto.set(null);
        this.error.set(null);
        this.aviso.set(null);
        this.consultando.set(false);
        this.guardando.set(false);
        this.leyendo.set(false);
        this.vinculando.set(false);
        this.cuentas.set(null);
        this.cargandoCuentas.set(false);
        this.generando.set(false);
        this.prepararAsiento.set(false);
        this.pagina.set(1);
      }
      if (!empresa) return;
      const periodo = this.periodo();
      const ambiente = this.ambiente();
      const pagina = this.pagina();
      this.actualizar(periodo, ambiente, pagina);
    });
  }

  consultar(periodo: string, ambiente: string): void {
    if (periodo === this.periodo() && ambiente === this.ambiente() && this.pagina() === 1) {
      this.actualizar(periodo, ambiente, 1);
      return;
    }
    this.periodo.set(periodo);
    this.ambiente.set(ambiente);
    this.pagina.set(1);
  }

  private actualizar(periodo: string, ambiente: string, pagina: number): void {
    if (!this.auth.usuario()?.empresaId) return;
    const empresa = this.auth.usuario()?.empresaId;
    const solicitud = ++this.consulta;
    this.consultando.set(true);
    this.filas.set([]);
    this.siguiente.set(false);
    this.api.listar(periodo, ambiente, pagina).pipe(takeUntilDestroyed(this.destruccion)).subscribe({
      next: r => {
        if (solicitud !== this.consulta || this.auth.usuario()?.empresaId !== empresa) return;
        this.filas.set(r.filas);
        this.siguiente.set(r.siguiente);
        this.consultando.set(false);
      },
      error: err => {
        if (solicitud !== this.consulta || this.auth.usuario()?.empresaId !== empresa) return;
        this.error.set(mensaje(err));
        this.consultando.set(false);
      },
    });
  }

  nuevo(): void {
    this.error.set(null);
    this.aviso.set(null);
    this.borrador.set(borradorVacio());
  }

  agregarLinea(): void {
    this.borrador.update(b => b && ({ ...b, lineas: [...b.lineas, lineaVacia()] }));
  }

  quitarLinea(i: number): void {
    this.borrador.update(b => b && ({ ...b, lineas: b.lineas.filter((_, j) => j !== i) }));
  }

  async importar(entrada: HTMLInputElement): Promise<void> {
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (!archivo || !this.puedeEscribir()) return;
    const lectura = ++this.lectura;
    const empresa = this.empresa;
    this.error.set(null);
    this.aviso.set(null);
    this.leyendo.set(true);
    try {
      if (archivo.size > MAX_XML_RETENCION) throw new Error('El XML debe pesar como máximo 1 MiB.');
      const xml = new TextDecoder('utf-8', { fatal: true }).decode(await archivo.arrayBuffer());
      const resultado = leerRetencionXml(xml);
      if (lectura === this.lectura && this.auth.usuario()?.empresaId === empresa && !this.destruccion.destroyed) this.borrador.set(resultado);
    } catch (err) {
      if (lectura === this.lectura && this.auth.usuario()?.empresaId === empresa && !this.destruccion.destroyed) this.error.set(mensaje(err));
    } finally {
      if (lectura === this.lectura && this.auth.usuario()?.empresaId === empresa && !this.destruccion.destroyed) this.leyendo.set(false);
    }
  }

  guardar(): void {
    const b = this.borrador();
    if (!b || !this.puedeEscribir() || this.guardando()) return;
    this.error.set(null);
    this.aviso.set(null);
    this.guardando.set(true);
    const empresa = this.empresa;
    const lineas = b.lineas.map(l => {
      const { tipoSustento, numeroSustento, fechaSustento, ...resto } = l;
      return { ...resto, ...(tipoSustento?.trim() && { tipoSustento: tipoSustento.trim() }),
        ...(numeroSustento?.trim() && { numeroSustento: numeroSustento.trim() }),
        ...(fechaSustento && { fechaSustento }) };
    });
    this.api.crear({ ...b, lineas }).pipe(takeUntilDestroyed(this.destruccion)).subscribe({
      next: r => {
        if (this.auth.usuario()?.empresaId !== empresa) return;
        this.guardando.set(false);
        this.borrador.set(null);
        this.aviso.set('Comprobante registrado.');
        this.abrir(r);
        this.consultar(r.periodoFiscal, String(r.ambiente));
      },
      error: err => {
        if (this.auth.usuario()?.empresaId !== empresa) return;
        this.guardando.set(false);
        this.error.set(mensaje(err));
      },
    });
  }

  abrir(r: Retencion): void {
    this.prepararAsiento.set(false);
    this.cuentaRenta = '';
    this.cuentaIva = '';
    this.cuentaContrapartida = '';
    this.numeroAsiento = r.asiento?.numero ?? '';
    this.abierto.set(r);
  }

  mostrarAsiento(): void {
    if (!this.puedeEscribir() || this.abierto()?.asiento || this.vinculando() || this.generando()) return;
    this.error.set(null);
    this.aviso.set(null);
    this.prepararAsiento.set(true);
    if (this.cuentas() || this.cargandoCuentas()) return;
    const empresa = this.auth.usuario()?.empresaId;
    this.cargandoCuentas.set(true);
    this.planCuentas.listar().pipe(takeUntilDestroyed(this.destruccion)).subscribe({
      next: cuentas => {
        if (this.auth.usuario()?.empresaId !== empresa) return;
        this.cuentas.set(cuentas.filter(cuenta => cuenta.activo && cuenta.aceptaMovimiento));
        this.cargandoCuentas.set(false);
      },
      error: err => {
        if (this.auth.usuario()?.empresaId !== empresa) return;
        this.cargandoCuentas.set(false);
        this.prepararAsiento.set(false);
        this.error.set(mensaje(err));
      },
    });
  }

  generarAsiento(): void {
    const r = this.abierto();
    if (!r || r.asiento || !this.puedeEscribir() || this.generando() || this.vinculando()) return;
    const importes = this.importes();
    const cuentas: CuentasAsientoRetencion = { cuentaContrapartidaId: this.cuentaContrapartida };
    if (importes.renta !== '0.00') cuentas.cuentaRentaId = this.cuentaRenta;
    if (importes.iva !== '0.00') cuentas.cuentaIvaId = this.cuentaIva;
    if (Object.values(cuentas).some(id => !id)) {
      this.error.set('Selecciona una cuenta para cada línea del asiento.');
      return;
    }
    this.error.set(null);
    this.aviso.set(null);
    this.generando.set(true);
    const empresa = this.auth.usuario()?.empresaId;
    this.api.generarAsiento(r.id, cuentas).pipe(takeUntilDestroyed(this.destruccion)).subscribe({
      next: actualizado => {
        if (this.auth.usuario()?.empresaId !== empresa) return;
        this.generando.set(false);
        this.aviso.set('Asiento #' + actualizado.asiento?.numero + ' creado y vinculado.');
        this.filas.update(filas => filas.map(fila => fila.id === actualizado.id ? actualizado : fila));
        if (this.abierto()?.id === actualizado.id) this.abrir(actualizado);
      },
      error: err => {
        if (this.auth.usuario()?.empresaId !== empresa) return;
        this.generando.set(false);
        this.error.set(mensaje(err));
      },
    });
  }

  vincular(numero: string | null): void {
    const r = this.abierto();
    if (!r || this.vinculando() || this.generando() || !this.puedeEscribir()) return;
    if (numero !== null && !/^[1-9]\d{0,17}$/.test(numero)) {
      this.error.set('Escribe un número de asiento válido.');
      return;
    }
    this.error.set(null);
    this.vinculando.set(true);
    const empresa = this.empresa;
    this.api.vincular(r.id, numero).pipe(takeUntilDestroyed(this.destruccion)).subscribe({
      next: actualizado => {
        if (this.auth.usuario()?.empresaId !== empresa) return;
        this.vinculando.set(false);
        this.aviso.set(numero === null ? 'Vínculo retirado.' : 'Asiento vinculado.');
        this.filas.update(filas => filas.map(fila => fila.id === actualizado.id ? actualizado : fila));
        if (this.abierto()?.id === actualizado.id) this.abrir(actualizado);
      },
      error: err => {
        if (this.auth.usuario()?.empresaId !== empresa) return;
        this.vinculando.set(false);
        this.error.set(mensaje(err));
      },
    });
  }
}
