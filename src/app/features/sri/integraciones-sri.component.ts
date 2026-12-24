import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, Injector, input, OnInit, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize, from, switchMap } from 'rxjs';
import { EstadoConectorSri, EstadoFirmaXml, EstadoSri, SriService } from './sri.service';

@Component({
  selector: 'app-integraciones-sri',
  host: { class: 'block' },
  imports: [DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './integraciones-sri.component.html',
})
export class IntegracionesSriComponent implements OnInit {
  readonly soloFirma = input(false);
  private readonly api = inject(SriService);
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly botonEditor = viewChild<ElementRef<HTMLButtonElement>>('botonEditor');
  private readonly entradaArchivo = viewChild<ElementRef<HTMLInputElement>>('archivo');
  readonly estado = signal<EstadoSri | null>(null);
  readonly guardando = signal(false);
  readonly error = signal('');
  readonly firma = signal<EstadoFirmaXml | null>(null);
  readonly guardandoFirma = signal(false);
  readonly errorFirma = signal('');
  readonly avisoCertificado = signal('');
  readonly editandoCertificado = signal(false);
  readonly confirmarRetiro = signal(false);
  readonly conector = signal<EstadoConectorSri | null>(null);
  readonly guardandoConector = signal(false);
  readonly errorConector = signal('');

  ngOnInit(): void {
    this.api.estadoFirmaXml().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: estado => this.firma.set(estado),
      error: () => this.errorFirma.set('No se pudo consultar la firma XML.'),
    });
    if (this.soloFirma()) return;
    this.cargarConector();
    this.api.estado().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: estado => this.estado.set(estado),
      error: () => this.error.set('No se pudo consultar la configuración de integraciones.'),
    });
  }

  private cargarConector(): void {
    if (this.soloFirma()) return;
    this.errorConector.set('');
    this.api.estadoConector().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: estado => this.conector.set(estado),
      error: () => this.errorConector.set('No se pudo consultar el conector SRI.'),
    });
  }

  cambiarConector(habilitado: boolean): void {
    const estado = this.conector();
    if (this.guardandoConector() || this.guardandoFirma() || !estado?.instalado || (habilitado && !estado.disponible)) return;
    this.errorConector.set('');
    this.guardandoConector.set(true);
    this.api.configurarConector(habilitado, estado.modo).pipe(takeUntilDestroyed(this.destroy),
      finalize(() => this.guardandoConector.set(false))).subscribe({
      next: actualizado => this.conector.set(actualizado),
      error: () => this.errorConector.set('No se pudo guardar la configuración del conector SRI.'),
    });
  }

  cambiarFirma(habilitado: boolean): void {
    const estado = this.firma();
    if (this.guardandoFirma() || !estado?.instalado || (habilitado && !estado.disponible)) return;
    this.errorFirma.set('');
    this.guardandoFirma.set(true);
    this.api.configurarFirmaXml(habilitado).pipe(takeUntilDestroyed(this.destroy),
      finalize(() => this.guardandoFirma.set(false))).subscribe({
      next: actualizado => {
        this.firma.set(actualizado);
        this.cargarConector();
      },
      error: () => this.errorFirma.set('No se pudo guardar la configuración de firma XML.'),
    });
  }

  cambiarFirmaSinEnvio(habilitado: boolean): void {
    if (this.soloFirma() || this.guardandoFirma() || !this.firma()?.firmaEmpresaSinEnvioConfigurable) return;
    this.errorFirma.set('');
    this.guardandoFirma.set(true);
    this.api.configurarFirmaSinEnvio(habilitado).pipe(takeUntilDestroyed(this.destroy),
      finalize(() => this.guardandoFirma.set(false))).subscribe({
      next: estado => this.firma.set(estado),
      error: () => this.errorFirma.set('No se pudo guardar la habilitación de la firma sin envío.'),
    });
  }

  titularCertificado(titular: string): string {
    return titular.replace(/^CN=(.+)$/i, '$1');
  }

  alternarEditorCertificado(): void {
    if (this.guardandoFirma() || this.guardandoConector()) return;
    this.errorFirma.set('');
    this.avisoCertificado.set('');
    this.confirmarRetiro.set(false);
    this.editarCertificado(!this.editandoCertificado());
  }

  private editarCertificado(abierto: boolean): void {
    this.editandoCertificado.set(abierto);
    afterNextRender(() => {
      const destino = abierto ? this.entradaArchivo() : this.botonEditor();
      destino?.nativeElement.focus();
    }, { injector: this.injector });
  }

  cargarCertificado(archivo: HTMLInputElement, clave: HTMLInputElement): void {
    if (!this.firma()?.cargaCertificadoDisponible || this.guardandoFirma() || this.guardandoConector()) return;
    const seleccionado = archivo.files?.[0];
    const contrasena = clave.value;
    clave.value = '';
    this.avisoCertificado.set('');
    this.confirmarRetiro.set(false);
    if (!seleccionado || !/\.(p12|pfx)$/i.test(seleccionado.name) || seleccionado.size === 0 || seleccionado.size > 512 * 1024) {
      this.errorFirma.set('Selecciona un archivo .p12 o .pfx de hasta 512 KiB.');
      return;
    }
    this.errorFirma.set('');
    this.guardandoFirma.set(true);
    const lectura = new Promise<string>((aceptar, rechazar) => {
      const lector = new FileReader();
      lector.onerror = () => rechazar(lector.error);
      lector.onload = () => aceptar(String(lector.result).split(',', 2)[1]);
      lector.readAsDataURL(seleccionado);
    });
    from(lectura).pipe(switchMap(contenido => this.api.guardarCertificado(contenido, contrasena)),
      takeUntilDestroyed(this.destroy), finalize(() => this.guardandoFirma.set(false))).subscribe({
      next: actualizado => {
        this.firma.set(actualizado);
        this.editarCertificado(false);
        this.avisoCertificado.set('Certificado guardado para la empresa activa.');
        this.cargarConector();
      },
      error: (error: unknown) => this.errorFirma.set(error instanceof HttpErrorResponse && error.status === 400
        && typeof error.error?.message === 'string' ? error.error.message : 'No se pudo guardar el certificado.'),
    });
  }

  retirarCertificado(): void {
    if (!this.confirmarRetiro() || this.guardandoFirma() || this.guardandoConector()) return;
    this.errorFirma.set('');
    this.avisoCertificado.set('');
    this.guardandoFirma.set(true);
    this.api.retirarCertificado().pipe(takeUntilDestroyed(this.destroy),
      finalize(() => this.guardandoFirma.set(false))).subscribe({
      next: actualizado => {
        this.confirmarRetiro.set(false);
        this.firma.set(actualizado);
        this.avisoCertificado.set('Certificado retirado.');
        this.cargarConector();
      },
      error: () => this.errorFirma.set('No se pudo retirar el certificado.'),
    });
  }

  cambiar(habilitado: boolean): void {
    if (this.guardando() || !this.estado()?.instalado) return;
    this.error.set('');
    this.guardando.set(true);
    this.api.configurar(habilitado).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: estado => {
        this.estado.set(estado);
        this.guardando.set(false);
      },
      error: () => {
        this.error.set('No se pudo guardar el cambio. Intenta nuevamente.');
        this.guardando.set(false);
      },
    });
  }
}
