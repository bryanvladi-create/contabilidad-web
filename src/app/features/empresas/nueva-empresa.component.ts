import { cambiosDeContacto, ConfirmarContactoComponent } from '../../shared/confirmar-contacto.component';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CampoBuscableComponent } from '../../shared/campo-buscable.component';
import { EsqueletoComponent } from '../../shared/esqueleto.component';
import { AuthService } from '../../core/auth.service';
import {
  AdminEmpresasService,
  EmpresaPayload,
} from '../admin-empresas/admin-empresas.service';
import {
  Nacionalidad,
  RegimenTributario,
  TipoCompania,
  TipoDocumento,
} from '../dashboard/empresa.service';

// ---------------------------------------------------------------------------
// Datos estáticos: provincias y ciudades del Ecuador
// ---------------------------------------------------------------------------

const PROVINCIAS_ECUADOR: { nombre: string; ciudades: string[] }[] = [
  { nombre: 'Azuay', ciudades: ['Cuenca', 'Gualaceo', 'Paute', 'Girón'] },
  { nombre: 'Bolívar', ciudades: ['Guaranda', 'Chillanes', 'Chimbo', 'San Miguel'] },
  { nombre: 'Cañar', ciudades: ['Azogues', 'Cañar', 'Biblián', 'La Troncal'] },
  { nombre: 'Carchi', ciudades: ['Tulcán', 'Bolívar', 'Espejo', 'Mira'] },
  { nombre: 'Chimborazo', ciudades: ['Riobamba', 'Alausí', 'Guano', 'Chambo'] },
  { nombre: 'Cotopaxi', ciudades: ['Latacunga', 'La Maná', 'Pujilí', 'Salcedo'] },
  { nombre: 'El Oro', ciudades: ['Machala', 'Pasaje', 'Santa Rosa', 'Huaquillas'] },
  { nombre: 'Esmeraldas', ciudades: ['Esmeraldas', 'Quinindé', 'Atacames', 'Muisne'] },
  { nombre: 'Galápagos', ciudades: ['Puerto Baquerizo Moreno', 'Puerto Ayora', 'Puerto Villamil'] },
  { nombre: 'Guayas', ciudades: ['Guayaquil', 'Durán', 'Milagro', 'Samborondón', 'Daule'] },
  { nombre: 'Imbabura', ciudades: ['Ibarra', 'Otavalo', 'Cotacachi', 'Antonio Ante'] },
  { nombre: 'Loja', ciudades: ['Loja', 'Catamayo', 'Macará', 'Saraguro'] },
  { nombre: 'Los Ríos', ciudades: ['Babahoyo', 'Quevedo', 'Ventanas', 'Vinces'] },
  { nombre: 'Manabí', ciudades: ['Portoviejo', 'Manta', 'Chone', 'Bahía de Caráquez'] },
  { nombre: 'Morona Santiago', ciudades: ['Macas', 'Sucúa', 'Gualaquiza'] },
  { nombre: 'Napo', ciudades: ['Tena', 'Archidona', 'Quijos'] },
  { nombre: 'Orellana', ciudades: ['Francisco de Orellana', 'Loreto', 'La Joya de los Sachas'] },
  { nombre: 'Pastaza', ciudades: ['Puyo', 'Mera', 'Santa Clara'] },
  { nombre: 'Pichincha', ciudades: ['Quito', 'Cayambe', 'Rumiñahui', 'Mejía', 'Pedro Moncayo'] },
  { nombre: 'Santa Elena', ciudades: ['Santa Elena', 'La Libertad', 'Salinas'] },
  { nombre: 'Santo Domingo de los Tsáchilas', ciudades: ['Santo Domingo', 'La Concordia'] },
  { nombre: 'Sucumbíos', ciudades: ['Nueva Loja', 'Shushufindi', 'Cuyabeno'] },
  { nombre: 'Tungurahua', ciudades: ['Ambato', 'Baños', 'Pelileo', 'Píllaro'] },
  { nombre: 'Zamora Chinchipe', ciudades: ['Zamora', 'Yantzaza', 'Zumba'] },
];

// ---------------------------------------------------------------------------
// Validadores de documentos ecuatorianos
// ---------------------------------------------------------------------------

function esCedulaEcuatorianaValida(cedula: string): boolean {
  if (!/^\d{10}$/.test(cedula)) return false;
  const provincia = parseInt(cedula.substring(0, 2), 10);
  if (provincia < 1 || provincia > 24) return false;
  const digitoVerificador = parseInt(cedula[9], 10);
  const coeficientes = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  let suma = 0;
  for (let i = 0; i < 9; i++) {
    let valor = parseInt(cedula[i], 10) * coeficientes[i];
    if (valor >= 10) valor -= 9;
    suma += valor;
  }
  const residuo = suma % 10;
  const calculado = residuo === 0 ? 0 : 10 - residuo;
  return calculado === digitoVerificador;
}

function esRucValido(ruc: string): boolean {
  if (!/^\d{13}$/.test(ruc)) return false;
  if (!ruc.endsWith('001')) return false;
  return esCedulaEcuatorianaValida(ruc.substring(0, 10));
}

function esPasaporteValido(pasaporte: string): boolean {
  return /^[A-Za-z0-9]{6,20}$/.test(pasaporte);
}

function validarDocumento(tipoControlName: string): ValidatorFn {
  return (control: AbstractControl) => {
    const valor = control.value;
    if (!valor) return null;
    const parent = control.parent;
    if (!parent) return null;
    const tipo = parent.get(tipoControlName)?.value;
    const texto = String(valor).trim();
    if (tipo === 'CEDULA') {
      return esCedulaEcuatorianaValida(texto) ? null : { cedulaInvalida: true };
    }
    if (tipo === 'RUC') {
      return esRucValido(texto) ? null : { rucInvalido: true };
    }
    if (tipo === 'PASAPORTE') {
      return esPasaporteValido(texto) ? null : { pasaporteInvalido: true };
    }
    return null;
  };
}

function validarCedulaEcuatoriana(): ValidatorFn {
  return (control: AbstractControl) => {
    const valor = control.value;
    if (!valor) return null;
    const texto = String(valor).trim();
    return esCedulaEcuatorianaValida(texto) ? null : { cedulaInvalida: true };
  };
}

function requeridoSi(otro: string): ValidatorFn {
  return (control: AbstractControl) => {
    const parent = control.parent;
    if (!parent) return null;
    const valorOtro = parent.get(otro)?.value;
    if (valorOtro && !control.value) {
      return { requeridoSi: true };
    }
    return null;
  };
}

@Component({
  selector: 'app-nueva-empresa',
  imports: [ReactiveFormsModule, RouterLink, CampoBuscableComponent, EsqueletoComponent, ConfirmarContactoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-4xl space-y-6">
      <!-- Header -->
      <div>
        <h1 class="text-xl font-semibold text-slate-900 sm:text-2xl">
          {{ esEdicion ? 'Editar empresa' : 'Nueva empresa' }}
        </h1>
        <p class="mt-1 text-sm text-slate-500">
          {{ esEdicion
            ? 'Modificá los datos de la empresa cliente. El RUC no se puede cambiar.'
            : 'Registrá una empresa cliente. Los campos con' }}
          @if (!esEdicion) {
            <span class="text-red-500">*</span>
            <span> son obligatorios.</span>
          }
        </p>
      </div>

      @if (cargandoEmpresa()) {
        <app-esqueleto texto="Cargando datos de la empresa…" />
        <app-esqueleto class="block" />
      } @else {
        <form [formGroup]="form" (ngSubmit)="guardar()" class="space-y-6">
          <!-- ============ SECCIÓN 1 ============ -->
          <section class="rounded-xl border border-slate-200 bg-white shadow-sm">
            <header class="border-b border-slate-100 px-4 py-3 sm:px-5">
              <h3 class="text-sm font-semibold text-slate-800">1. Identificación fiscal</h3>
            </header>
            <div class="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <div>
                <label for="ruc-empresa" class="mb-1 block text-xs font-medium text-slate-600">
                  RUC <span class="text-red-500">*</span>
                </label>
                <input
                  formControlName="ruc"
                  id="ruc-empresa"
                  inputmode="numeric"
                  aria-describedby="regla-ruc"
                  [attr.aria-invalid]="!esEdicion && invalido('ruc') || null"
                  maxlength="13"
                  placeholder="13 dígitos (termina en 001)"
                  [class.bg-slate-100]="esEdicion"
                  [readonly]="esEdicion"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <p id="regla-ruc" class="mt-1 text-xs text-slate-600">
                  {{ esEdicion ? 'El RUC queda fijo después de crear la empresa.' : '13 dígitos, terminados en 001.' }}
                </p>
                @if (!esEdicion && mensajeDocumento('ruc', 'RUC'); as mensaje) {
                  <p class="mt-1 text-xs text-red-700" aria-live="polite">{{ mensaje }}</p>
                }
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600">
                  Tipo de compañía <span class="text-red-500">*</span>
                </label>
                <select
                  formControlName="tipoCompania"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">— Selecciona —</option>
                  @for (t of tiposCompania; track t.valor) {
                    <option [value]="t.valor">{{ t.etiqueta }}</option>
                  }
                </select>
                @if (invalido('tipoCompania')) {
                  <p class="mt-1 text-xs text-red-600">Selecciona el tipo de compañía.</p>
                }
              </div>

              <div class="sm:col-span-2">
                <label class="mb-1 block text-xs font-medium text-slate-600">
                  Razón social <span class="text-red-500">*</span>
                </label>
                <input
                  formControlName="razonSocial"
                  placeholder="Nombre legal exacto"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                @if (invalido('razonSocial')) {
                  <p class="mt-1 text-xs text-red-600">La razón social es obligatoria.</p>
                }
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600">Nombre comercial</label>
                <input
                  formControlName="nombreComercial"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600">
                  Nº expediente SCVS <span class="text-red-500">*</span>
                </label>
                <input
                  formControlName="numeroExpediente"
                  placeholder="Ej. 319049"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                @if (invalido('numeroExpediente')) {
                  <p class="mt-1 text-xs text-red-600">El número de expediente es obligatorio.</p>
                }
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600">Propietario</label>
                <input
                  formControlName="propietario"
                  placeholder="Dueño o cliente"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600">Régimen tributario</label>
                <select
                  formControlName="regimenTributario"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">— No especificado —</option>
                  @for (r of regimenes; track r.valor) {
                    <option [value]="r.valor">{{ r.etiqueta }}</option>
                  }
                </select>
              </div>

              <div class="sm:col-span-2">
                <label class="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" formControlName="obligadoContabilidad" class="h-4 w-4" />
                  Obligado a llevar contabilidad
                </label>
              </div>
            </div>
          </section>

          <!-- ============ SECCIÓN 2 ============ -->
          <section class="rounded-xl border border-slate-200 bg-white shadow-sm">
            <header class="border-b border-slate-100 px-4 py-3 sm:px-5">
              <h3 class="text-sm font-semibold text-slate-800">2. Ubicación y contacto</h3>
            </header>
            <div class="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <div>
                <label for="provincia-empresa" class="mb-1 block text-xs font-medium text-slate-600">
                  Provincia <span class="text-red-500">*</span>
                </label>
                <app-campo-buscable campo="provincia-empresa" etiqueta="Provincia" [opciones]="provincias"
                  [valor]="form.controls.provincia.value" [invalido]="invalido('provincia')"
                  (seleccionado)="seleccionarProvincia($event)"
                  (tocado)="form.controls.provincia.markAsTouched()" />
                @if (invalido('provincia')) {
                  <p class="mt-1 text-xs text-red-700">Selecciona la provincia.</p>
                }
              </div>

              <div>
                <label for="ciudad-empresa" class="mb-1 block text-xs font-medium text-slate-600">
                  Ciudad / Cantón <span class="text-red-500">*</span>
                </label>
                <app-campo-buscable campo="ciudad-empresa" etiqueta="Ciudad o cantón" [opciones]="ciudadesDisponibles()"
                  [valor]="form.controls.ciudad.value" [deshabilitado]="!form.controls.provincia.value"
                  [invalido]="invalido('ciudad')" [libre]="true"
                  (seleccionado)="form.controls.ciudad.setValue($event)"
                  (tocado)="form.controls.ciudad.markAsTouched()" />
                @if (form.controls.provincia.value) {
                  <p class="mt-1 text-xs text-slate-600">Si falta tu ciudad o cantón, escribe el nombre y selecciona «Usar».</p>
                }
                @if (invalido('ciudad')) {
                  <p class="mt-1 text-xs text-red-700">Selecciona o ingresa la ciudad.</p>
                }
              </div>

              <div class="sm:col-span-2">
                <label class="mb-1 block text-xs font-medium text-slate-600">
                  Dirección matriz <span class="text-red-500">*</span>
                </label>
                <input
                  formControlName="direccionMatriz"
                  placeholder="Calle principal, número, intersección"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                @if (invalido('direccionMatriz')) {
                  <p class="mt-1 text-xs text-red-600">La dirección es obligatoria.</p>
                }
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600">Teléfono</label>
                <input
                  formControlName="telefono"
                  type="tel"
                  inputmode="tel"
                  autocomplete="tel"
                  maxlength="20"
                  placeholder="Ej. 0999999999"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600">Email de contacto</label>
                <input
                  formControlName="emailContacto"
                  type="email"
                  placeholder="contacto@empresa.com"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                @if (invalido('emailContacto')) {
                  <p class="mt-1 text-xs text-red-600">El email no tiene un formato válido.</p>
                }
              </div>
            </div>
          </section>

          <!-- ============ SECCIÓN 3 ============ -->
          <section class="rounded-xl border border-slate-200 bg-white shadow-sm">
            <header class="border-b border-slate-100 px-4 py-3 sm:px-5">
              <h3 class="text-sm font-semibold text-slate-800">3. Representación legal y contador</h3>
            </header>
            <div class="space-y-5 p-4 sm:p-5">
              <div>
                <p class="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Representante legal
                </p>
                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div class="sm:col-span-2">
                    <label class="mb-1 block text-xs font-medium text-slate-600">
                      Nombre completo <span class="text-red-500">*</span>
                    </label>
                    <input
                      formControlName="representanteLegalNombre"
                      class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    @if (invalido('representanteLegalNombre')) {
                      <p class="mt-1 text-xs text-red-600">El nombre es obligatorio.</p>
                    }
                  </div>

                  <div>
                    <label class="mb-1 block text-xs font-medium text-slate-600">Tipo de documento</label>
                    <select
                      formControlName="representanteLegalTipoDoc"
                      class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="CEDULA">Cédula</option>
                      <option value="PASAPORTE">Pasaporte</option>
                      <option value="RUC">RUC</option>
                    </select>
                  </div>

                  <div>
                    <label for="documento-representante" class="mb-1 block text-xs font-medium text-slate-600">
                      Nº de documento <span class="text-red-500">*</span>
                    </label>
                    <input id="documento-representante" formControlName="representanteLegalNumero"
                      [attr.inputmode]="form.controls.representanteLegalTipoDoc.value === 'PASAPORTE' ? 'text' : 'numeric'"
                      [attr.aria-invalid]="invalido('representanteLegalNumero') || null"
                      aria-describedby="regla-representante" maxlength="20"
                      class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    <p id="regla-representante" class="mt-1 text-xs text-slate-600">
                      @switch (form.controls.representanteLegalTipoDoc.value) {
                        @case ('PASAPORTE') { Entre 6 y 20 letras o números. }
                        @case ('RUC') { 13 dígitos, terminados en 001. }
                        @default { 10 dígitos, incluido el dígito verificador. }
                      }
                    </p>
                    @if (mensajeDocumento('representanteLegalNumero', form.controls.representanteLegalTipoDoc.value); as mensaje) {
                      <p class="mt-1 text-xs text-red-700" aria-live="polite">{{ mensaje }}</p>
                    }
                  </div>

                  <div>
                    <label class="mb-1 block text-xs font-medium text-slate-600">Nacionalidad</label>
                    <select
                      formControlName="representanteLegalNacionalidad"
                      class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="ECUATORIANA">Ecuatoriana</option>
                      <option value="EXTRANJERA">Extranjera</option>
                    </select>
                  </div>
                </div>
              </div>

              <div class="border-t border-slate-100 pt-5">
                <p class="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Contador general
                </p>
                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div class="sm:col-span-2">
                    <label class="mb-1 block text-xs font-medium text-slate-600">
                      Nombre completo <span class="text-red-500">*</span>
                    </label>
                    <input
                      formControlName="contadorNombre"
                      class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    @if (invalido('contadorNombre')) {
                      <p class="mt-1 text-xs text-red-600">El nombre es obligatorio.</p>
                    }
                  </div>

                  <div>
                    <label for="cedula-contador" class="mb-1 block text-xs font-medium text-slate-600">
                      Identificación <span class="text-red-500">*</span>
                    </label>
                    <input id="cedula-contador" formControlName="contadorIdentificacion" inputmode="numeric"
                      aria-describedby="regla-contador" [attr.aria-invalid]="invalido('contadorIdentificacion') || null"
                      maxlength="10" class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    <p id="regla-contador" class="mt-1 text-xs text-slate-600">10 dígitos, incluido el dígito verificador.</p>
                    @if (mensajeDocumento('contadorIdentificacion', 'CEDULA'); as mensaje) {
                      <p class="mt-1 text-xs text-red-700" aria-live="polite">{{ mensaje }}</p>
                    }
                  </div>

                  <div>
                    <label class="mb-1 block text-xs font-medium text-slate-600">
                      Registro profesional <span class="text-red-500">*</span>
                    </label>
                    <input
                      formControlName="contadorRegistroProfesional"
                      placeholder="Nº de registro en el Colegio de Contadores"
                      class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    @if (invalido('contadorRegistroProfesional')) {
                      <p class="mt-1 text-xs text-red-600">El registro profesional es obligatorio.</p>
                    }
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- ============ SECCIÓN 4 ============ -->
          <section class="rounded-xl border border-slate-200 bg-white shadow-sm">
            <header class="border-b border-slate-100 px-4 py-3 sm:px-5">
              <h3 class="text-sm font-semibold text-slate-800">4. Perfil financiero y configuración tributaria</h3>
            </header>
            <div class="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600">Sector económico</label>
                <input
                  formControlName="sectorEconomico"
                  placeholder="Ej. Comercio, Construcción"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600">Grupo económico</label>
                <input
                  formControlName="grupoEconomico"
                  placeholder="Holding o grupo al que pertenece"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600">
                  Tipo de declaración IVA
                </label>
                <select
                  formControlName="tipoDeclaracionIva"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="MENSUAL">Mensual</option>
                  <option value="SEMESTRAL">Semestral (RIMPE Negocio Popular)</option>
                </select>
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600">
                  Fecha de inicio de actividades
                </label>
                <input
                  formControlName="fechaInicioActividades"
                  type="date"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                @if (invalido('fechaInicioActividades')) {
                  <p class="mt-1 text-xs text-red-600">La fecha no puede ser futura.</p>
                }
              </div>

              <div class="sm:col-span-2">
                <label class="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" formControlName="contribuyenteEspecial" class="h-4 w-4" />
                  Contribuyente especial
                </label>
                @if (form.controls.contribuyenteEspecial.value) {
                  <input
                    formControlName="numeroResolucionContribuyenteEspecial"
                    placeholder="Nº de resolución"
                    class="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  @if (invalido('numeroResolucionContribuyenteEspecial')) {
                    <p class="mt-1 text-xs text-red-600">
                      Si es contribuyente especial, el Nº de resolución es obligatorio.
                    </p>
                  }
                }
              </div>

              <div class="sm:col-span-2">
                <label class="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" formControlName="agenteRetencion" class="h-4 w-4" />
                  Agente de retención
                </label>
                @if (form.controls.agenteRetencion.value) {
                  <input
                    formControlName="numeroResolucionAgenteRetencion"
                    placeholder="Nº de resolución"
                    class="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  @if (invalido('numeroResolucionAgenteRetencion')) {
                    <p class="mt-1 text-xs text-red-600">
                      Si es agente de retención, el Nº de resolución es obligatorio.
                    </p>
                  }
                }
              </div>

              <div class="sm:col-span-2">
                <label class="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" formControlName="granContribuyente" class="h-4 w-4" />
                  Gran contribuyente
                </label>
                @if (form.controls.granContribuyente.value) {
                  <input
                    formControlName="numeroResolucionGranContribuyente"
                    placeholder="Nº de resolución"
                    class="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  @if (invalido('numeroResolucionGranContribuyente')) {
                    <p class="mt-1 text-xs text-red-600">
                      Si es gran contribuyente, el Nº de resolución es obligatorio.
                    </p>
                  }
                }
              </div>
            </div>
          </section>

          <!-- ============ BOTONES ============ -->
          <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <button
              type="submit"
              [disabled]="guardando()"
              class="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 sm:w-auto"
            >
              @if (guardando()) {
                {{ esEdicion ? 'Guardando…' : 'Creando…' }}
              } @else {
                {{ esEdicion ? 'Guardar cambios' : 'Crear empresa cliente' }}
              }
            </button>
            <a
              routerLink="/admin/empresas"
              class="w-full rounded-lg border border-slate-300 px-4 py-2 text-center text-sm text-slate-700 hover:bg-slate-50 sm:w-auto"
            >
              Cancelar
            </a>
            @if (errorForm()) {
              <span role="alert" class="text-sm text-red-700">{{ errorForm() }}</span>
            }
          </div>
        </form>
      }
      <app-confirmar-contacto (aceptado)="guardar(true)" />
    </div>
  `,
})
export class NuevaEmpresaComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly adminApi = inject(AdminEmpresasService);

  /** Si viene de /admin/empresas/:id/editar, este campo trae el id. */
  readonly empresaId: string | null = this.route.snapshot.paramMap.get('id');
  readonly esEdicion: boolean = this.empresaId !== null;

  readonly cargandoEmpresa = signal(false);
  readonly guardando = signal(false);
  readonly errorForm = signal<string | null>(null);

  private readonly confirmarContacto = viewChild.required(ConfirmarContactoComponent);
  private contactoOriginal = { telefono: '', email: '' };

  readonly provincias = PROVINCIAS_ECUADOR.map((p) => p.nombre);

  readonly tiposCompania: { valor: TipoCompania; etiqueta: string }[] = [
    { valor: 'SA', etiqueta: 'S.A. — Compañía Anónima' },
    { valor: 'LTDA', etiqueta: 'Ltda. — Responsabilidad Limitada' },
    { valor: 'SAS', etiqueta: 'S.A.S. — Sociedad por Acciones Simplificada' },
    { valor: 'EP', etiqueta: 'E.P. — Empresa Pública' },
    { valor: 'COOPERATIVA', etiqueta: 'Cooperativa' },
    { valor: 'FUNDACION', etiqueta: 'Fundación' },
    { valor: 'OTRA', etiqueta: 'Otra' },
  ];

  readonly regimenes: { valor: RegimenTributario; etiqueta: string }[] = [
    { valor: 'RIMPE_NEGOCIO_POPULAR', etiqueta: 'RIMPE — Negocio Popular' },
    { valor: 'RIMPE_EMPRENDEDOR', etiqueta: 'RIMPE — Emprendedor' },
    { valor: 'GENERAL', etiqueta: 'Régimen General' },
  ];

  readonly form = this.fb.group({
    // Sección 1
    ruc: ['', [Validators.required, Validators.pattern(/^\d{13}$/), Validators.pattern(/\d{10}001$/)]],
    tipoCompania: ['', Validators.required],
    razonSocial: ['', [Validators.required, Validators.maxLength(300)]],
    nombreComercial: ['', Validators.maxLength(300)],
    numeroExpediente: ['', [Validators.required, Validators.maxLength(30)]],
    propietario: ['', Validators.maxLength(200)],
    regimenTributario: [''],
    obligadoContabilidad: [false],

    // Sección 2
    provincia: ['', [Validators.required, Validators.maxLength(50)]],
    ciudad: ['', [Validators.required, Validators.maxLength(100)]],
    direccionMatriz: ['', [Validators.required, Validators.maxLength(300)]],
    telefono: ['', Validators.maxLength(20)],
    emailContacto: ['', [Validators.email, Validators.maxLength(150)]],

    // Sección 3
    representanteLegalNombre: ['', [Validators.required, Validators.maxLength(200)]],
    representanteLegalTipoDoc: ['CEDULA'],
    representanteLegalNumero: [
      '',
      [Validators.required, Validators.maxLength(20), validarDocumento('representanteLegalTipoDoc')],
    ],
    representanteLegalNacionalidad: ['ECUATORIANA'],
    contadorNombre: ['', [Validators.required, Validators.maxLength(200)]],
    contadorIdentificacion: [
      '',
      [Validators.required, Validators.maxLength(10), validarCedulaEcuatoriana()],
    ],
    contadorRegistroProfesional: ['', [Validators.required, Validators.maxLength(30)]],

    // Sección 4
    sectorEconomico: ['', Validators.maxLength(100)],
    grupoEconomico: ['', Validators.maxLength(200)],
    contribuyenteEspecial: [false],
    numeroResolucionContribuyenteEspecial: [
      '',
      [Validators.maxLength(30), requeridoSi('contribuyenteEspecial')],
    ],
    agenteRetencion: [false],
    numeroResolucionAgenteRetencion: [
      '',
      [Validators.maxLength(30), requeridoSi('agenteRetencion')],
    ],

    // Sección 4 — Etapa A
    tipoDeclaracionIva: ['MENSUAL'],
    fechaInicioActividades: [''],
    granContribuyente: [false],
    numeroResolucionGranContribuyente: [
      '',
      [Validators.maxLength(30), requeridoSi('granContribuyente')],
    ],
  });

  constructor() {
    this.form.controls.representanteLegalTipoDoc.valueChanges.subscribe(() => {
      this.form.controls.representanteLegalNumero.updateValueAndValidity();
    });

    this.form.controls.contribuyenteEspecial.valueChanges.subscribe(() => {
      this.form.controls.numeroResolucionContribuyenteEspecial.updateValueAndValidity();
    });
    this.form.controls.agenteRetencion.valueChanges.subscribe(() => {
      this.form.controls.numeroResolucionAgenteRetencion.updateValueAndValidity();
    });
    this.form.controls.granContribuyente.valueChanges.subscribe(() => {
      this.form.controls.numeroResolucionGranContribuyente.updateValueAndValidity();
    });

    if (this.esEdicion && this.empresaId) {
      this.cargarEmpresa(this.empresaId);
    }
  }

  seleccionarProvincia(provincia: string): void {
    if (provincia === this.form.controls.provincia.value) return;
    this.form.controls.provincia.setValue(provincia);
    this.form.controls.ciudad.reset();
  }

  ciudadesDisponibles(): string[] {
    const prov = this.form.controls.provincia.value;
    return prov ? this.ciudadesDeProvincia(prov) : [];
  }

  private ciudadesDeProvincia(provincia: string): string[] {
    return PROVINCIAS_ECUADOR.find((p) => p.nombre === provincia)?.ciudades ?? [];
  }

  invalido(campo: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[campo];
    return (c.touched || c.dirty) && c.invalid;
  }

  mensajeDocumento(campo: 'ruc' | 'representanteLegalNumero' | 'contadorIdentificacion', tipo: string): string {
    if (!this.invalido(campo)) return '';
    const valor = this.form.controls[campo].value.trim();
    if (!valor) return 'Ingresa el número de documento.';
    if (tipo === 'PASAPORTE') {
      if (!/^[a-z0-9]+$/i.test(valor)) return 'Usa solo letras y números.';
      return valor.length < 6 ? `Faltan ${6 - valor.length} caracteres para el mínimo de 6.` : 'Usa hasta 20 caracteres.';
    }
    if (!/^\d+$/.test(valor)) return 'Usa solo dígitos.';
    const longitud = tipo === 'RUC' ? 13 : 10;
    const faltan = longitud - valor.length;
    if (faltan === 1) return `Falta 1 dígito. Llevas ${valor.length} de ${longitud}.`;
    if (faltan > 1) return `Faltan ${faltan} dígitos. Llevas ${valor.length} de ${longitud}.`;
    if (faltan < 0) return `Usa exactamente ${longitud} dígitos.`;
    if (tipo === 'RUC' && !valor.endsWith('001')) return 'Los últimos tres dígitos deben ser 001.';
    return tipo === 'RUC' ? 'Revisa el número de RUC.' : 'Revisa el número de cédula y su dígito verificador.';
  }

  // ---------------------------------------------------------------------------
  // Modo edición: carga inicial
  // ---------------------------------------------------------------------------

  private cargarEmpresa(id: string): void {
    this.cargandoEmpresa.set(true);
    this.errorForm.set(null);

    this.adminApi.obtenerPorId(id).subscribe({
      next: (e) => {
        this.contactoOriginal = { telefono: e.telefono?.trim() ?? '', email: e.emailContacto?.trim() ?? '' };
        this.form.patchValue({
          ruc: e.ruc,
          tipoCompania: (e.tipoCompania ?? '') as TipoCompania | '',
          razonSocial: e.razonSocial,
          nombreComercial: e.nombreComercial ?? '',
          numeroExpediente: e.numeroExpediente ?? '',
          propietario: e.propietario ?? '',
          regimenTributario: (e.regimenTributario ?? '') as RegimenTributario | '',
          obligadoContabilidad: e.obligadoContabilidad,
          provincia: e.provincia ?? '',
          ciudad: e.ciudad ?? '',
          direccionMatriz: e.direccionMatriz ?? '',
          telefono: e.telefono ?? '',
          emailContacto: e.emailContacto ?? '',
          representanteLegalNombre: e.representanteLegalNombre ?? '',
          representanteLegalTipoDoc: (e.representanteLegalTipoDoc ?? 'CEDULA') as TipoDocumento,
          representanteLegalNumero: e.representanteLegalNumero ?? '',
          representanteLegalNacionalidad: (e.representanteLegalNacionalidad ?? 'ECUATORIANA') as Nacionalidad,
          contadorNombre: e.contadorNombre ?? '',
          contadorIdentificacion: e.contadorIdentificacion ?? '',
          contadorRegistroProfesional: e.contadorRegistroProfesional ?? '',
          sectorEconomico: e.sectorEconomico ?? '',
          grupoEconomico: e.grupoEconomico ?? '',
          contribuyenteEspecial: e.contribuyenteEspecial,
          numeroResolucionContribuyenteEspecial: e.numeroResolucionContribuyenteEspecial ?? '',
          agenteRetencion: e.agenteRetencion,
          numeroResolucionAgenteRetencion: e.numeroResolucionAgenteRetencion ?? '',
          tipoDeclaracionIva: e.tipoDeclaracionIva,
          fechaInicioActividades: e.fechaInicioActividades
            ? e.fechaInicioActividades.slice(0, 10)
            : '',
          granContribuyente: e.granContribuyente,
          numeroResolucionGranContribuyente: e.numeroResolucionGranContribuyente ?? '',
        });

        // En edición el RUC queda bloqueado.
        this.form.controls.ruc.disable();

        this.cargandoEmpresa.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.cargandoEmpresa.set(false);
        this.errorForm.set(this.mensajeDeError(err));
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Guardar (crear o actualizar según modo)
  // ---------------------------------------------------------------------------

  guardar(contactoConfirmado = false): void {
    if (this.guardando()) return;
    this.errorForm.set(null);

    if (!this.auth.esSuperadmin()) {
      this.errorForm.set('Solo el superadmin puede gestionar empresas cliente.');
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const faltantes = Object.values(this.form.controls).filter((control) => control.invalid).length;
      this.errorForm.set(faltantes === 1 ? 'Revisa el campo indicado para continuar.' : `Revisa los ${faltantes} campos indicados para continuar.`);
      return;
    }

    const v = this.form.getRawValue();
    if (this.esEdicion && !contactoConfirmado) {
      const cambios = cambiosDeContacto(this.contactoOriginal, { telefono: v.telefono, email: v.emailContacto });
      if (cambios.length) {
        this.confirmarContacto().mostrar(cambios);
        return;
      }
    }
    this.guardando.set(true);

    const textoOpcional = (valor: string) => valor.trim() || (this.esEdicion ? '' : undefined);
    const payload: EmpresaPayload = {
      // ruc solo viaja en creación; en edición el backend lo ignora.
      ...(this.esEdicion ? {} : { ruc: v.ruc.trim() }),
      razonSocial: v.razonSocial.trim(),
      tipoCompania: v.tipoCompania as TipoCompania,
      numeroExpediente: v.numeroExpediente.trim(),
      direccionMatriz: v.direccionMatriz.trim(),
      provincia: v.provincia.trim(),
      ciudad: v.ciudad.trim(),
      representanteLegalNombre: v.representanteLegalNombre.trim(),
      representanteLegalNumero: v.representanteLegalNumero.trim(),
      contadorNombre: v.contadorNombre.trim(),
      contadorIdentificacion: v.contadorIdentificacion.trim(),
      contadorRegistroProfesional: v.contadorRegistroProfesional.trim(),
      nombreComercial: textoOpcional(v.nombreComercial),
      propietario: textoOpcional(v.propietario),
      telefono: textoOpcional(v.telefono),
      emailContacto: textoOpcional(v.emailContacto),
      regimenTributario: (v.regimenTributario || undefined) as RegimenTributario | undefined,
      obligadoContabilidad: v.obligadoContabilidad,
      sectorEconomico: textoOpcional(v.sectorEconomico),
      grupoEconomico: textoOpcional(v.grupoEconomico),
      contribuyenteEspecial: v.contribuyenteEspecial,
      numeroResolucionContribuyenteEspecial:
        textoOpcional(v.numeroResolucionContribuyenteEspecial),
      agenteRetencion: v.agenteRetencion,
      numeroResolucionAgenteRetencion: textoOpcional(v.numeroResolucionAgenteRetencion),
      representanteLegalTipoDoc: (v.representanteLegalTipoDoc || undefined) as
        | TipoDocumento
        | undefined,
      representanteLegalNacionalidad: (v.representanteLegalNacionalidad || undefined) as
        | Nacionalidad
        | undefined,
      tipoDeclaracionIva: v.tipoDeclaracionIva as 'MENSUAL' | 'SEMESTRAL',
      fechaInicioActividades: v.fechaInicioActividades || (this.esEdicion ? null : undefined),
      granContribuyente: v.granContribuyente,
      numeroResolucionGranContribuyente:
        textoOpcional(v.numeroResolucionGranContribuyente),
    };

    const peticion$ = this.esEdicion && this.empresaId
      ? this.adminApi.actualizar(this.empresaId, payload)
      : this.adminApi.crearEmpresaCliente(payload);

    peticion$.subscribe({
      next: (empresa) => {
        if (this.esEdicion) {
          // Edición: volvemos al listado con mensaje de éxito.
          this.guardando.set(false);
          void this.router.navigate(['/admin/empresas'], {
            state: { exito: 'Empresa actualizada correctamente' },
          });
          return;
        }
        // Alta: cambiamos a la nueva empresa para poder agregar usuarios enseguida.
        const id = 'id' in empresa ? empresa.id : '';
        if (!id) {
          this.guardando.set(false);
          void this.router.navigateByUrl('/admin/empresas');
          return;
        }
        this.auth.cambiarEmpresa(id).subscribe({
          next: () => {
            void this.router.navigateByUrl('/usuarios');
          },
          error: () => {
            this.guardando.set(false);
            void this.router.navigateByUrl('/admin/empresas');
          },
        });
      },
      error: (err: HttpErrorResponse) => {
        this.guardando.set(false);
        this.errorForm.set(this.mensajeDeError(err));
      },
    });
  }

  private mensajeDeError(err: HttpErrorResponse): string {
    if (err.status === 0) return 'Sin conexión con el servidor';
    if (err.status === 403) return 'Solo el superadmin puede gestionar empresas cliente';
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? 'No se pudo guardar la empresa');
  }
}