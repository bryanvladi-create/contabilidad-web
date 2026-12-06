import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { API_URL } from '../../core/api.config';
import { AuthService } from '../../core/auth.service';
import { PlanCuentasComponent } from './plan-cuentas.component';
import { PlanCuenta } from './plan-cuentas.service';

describe('Clasificación del 104 en Plan de cuentas', () => {
  let fixture: ComponentFixture<PlanCuentasComponent>;
  let http: HttpTestingController;
  const usuario = signal({ esSuperadmin: true, rol: 'ADMIN' });
  const cuenta = (extra: Partial<PlanCuenta> = {}): PlanCuenta => ({
    id: '11111111-1111-4111-8111-111111111111',
    empresaId: '22222222-2222-4222-8222-222222222222',
    codigo: '5.97.901', nombre: 'Gasto de prueba', tipo: 'GASTO', naturaleza: 'DEUDORA',
    nivel: 3, cuentaPadreId: null, aceptaMovimiento: true, activo: true,
    tipoCuentaReporte: null, tieneAsientos: false,
    tarifaIva: null, esActivoFijo: false, tipoCuentaIva: null, ...extra,
  });

  beforeEach(async () => {
    usuario.set({ esSuperadmin: true, rol: 'ADMIN' });
    await TestBed.configureTestingModule({
      imports: [PlanCuentasComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: AuthService, useValue: { usuario } }],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PlanCuentasComponent);
    http.expectOne(`${API_URL}/plan-cuentas`).flush([]);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  function seleccionar(id: string, valor: string) {
    const el = fixture.nativeElement.querySelector(`#${id}`) as HTMLSelectElement;
    expect(el).not.toBeNull();
    el.value = valor;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  }

  function abrir(fila: PlanCuenta) {
    fixture.componentInstance.cuentas.set([fila]);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('button[type=button]') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  function enviarEdicion() {
    (fixture.nativeElement.querySelector('[role=dialog] form') as HTMLFormElement)
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    return http.expectOne({ method: 'PATCH', url: `${API_URL}/plan-cuentas/11111111-1111-4111-8111-111111111111` });
  }

  it('crear desde los controles guarda tarifa y activo fijo, y limpia el siguiente formulario', () => {
    fixture.componentInstance.form.patchValue({ codigo: '1.97.904', nombre: 'Equipo', tipo: 'ACTIVO' });
    seleccionar('crear-tarifa-iva', '15');
    (fixture.nativeElement.querySelector('#crear-activo-fijo') as HTMLInputElement).click();
    (fixture.nativeElement.querySelector('form') as HTMLFormElement)
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const req = http.expectOne({ method: 'POST', url: `${API_URL}/plan-cuentas` });
    expect(req.request.body).toMatchObject({ tarifaIva: '15', esActivoFijo: true, tipoCuentaIva: null, nivel: 3 });
    req.flush(cuenta({ codigo: '1.97.904', nombre: 'Equipo', tipo: 'ACTIVO', tarifaIva: '15', esActivoFijo: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Tarifa: 15 % · Activo fijo');
    expect(fixture.componentInstance.form.getRawValue()).toMatchObject({ tarifaIva: '', esActivoFijo: false, tipoCuentaIva: '' });
  });

  it('la cuenta del impuesto envía IVA_COMPRAS y mantiene la base sin tarifa', () => {
    fixture.componentInstance.form.patchValue({ codigo: '1.97.902', nombre: 'IVA compras' });
    seleccionar('crear-tipo-cuenta-iva', 'IVA_COMPRAS');
    fixture.componentInstance.guardar();
    const req = http.expectOne({ method: 'POST', url: `${API_URL}/plan-cuentas` });
    expect(req.request.body).toMatchObject({ tarifaIva: null, tipoCuentaIva: 'IVA_COMPRAS', esActivoFijo: false });
    req.flush(cuenta({ codigo: '1.97.902', tipo: 'ACTIVO', tipoCuentaIva: 'IVA_COMPRAS' }));
  });

  it('abrir una cuenta y cambiar solo el nombre conserva su clasificación guardada', () => {
    const fila = cuenta({ tarifaIva: '15', esActivoFijo: true });
    abrir(fila);
    expect((fixture.nativeElement.querySelector('#editar-tarifa-iva') as HTMLSelectElement).value).toBe('15');
    expect((fixture.nativeElement.querySelector('#editar-activo-fijo') as HTMLInputElement).checked).toBe(true);
    fixture.componentInstance.formEdicion.controls.nombre.setValue('Nombre corregido');
    const req = enviarEdicion();
    expect(req.request.body).toMatchObject({ nombre: 'Nombre corregido', tarifaIva: '15', esActivoFijo: true, tipoCuentaIva: null });
    req.flush({ ...fila, nombre: 'Nombre corregido' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=dialog]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Tarifa: 15 % · Activo fijo');
  });

  it('editar permite cambiar la cuenta del impuesto y conserva CxC/CxP', () => {
    abrir(cuenta({ tipoCuentaReporte: 'CXP', tipoCuentaIva: 'IVA_VENTAS' }));
    seleccionar('editar-tipo-cuenta-iva', 'IVA_COMPRAS');
    const req = enviarEdicion();
    expect(req.request.body).toMatchObject({ tipoCuentaReporte: 'CXP', tipoCuentaIva: 'IVA_COMPRAS' });
    req.flush(cuenta({ tipoCuentaReporte: 'CXP', tipoCuentaIva: 'IVA_COMPRAS' }));
  });

  it('quitar una clasificación envía null y desmarcar activo fijo envía false', () => {
    abrir(cuenta({ tarifaIva: '15', esActivoFijo: true, tipoCuentaIva: 'IVA_COMPRAS' }));
    seleccionar('editar-tarifa-iva', '');
    seleccionar('editar-tipo-cuenta-iva', '');
    (fixture.nativeElement.querySelector('#editar-activo-fijo') as HTMLInputElement).click();
    const req = enviarEdicion();
    expect(req.request.body).toMatchObject({ tarifaIva: null, esActivoFijo: false, tipoCuentaIva: null });
    req.flush(cuenta());
  });

  it('una cuenta usada conserva tipo y naturaleza bloqueados sin enviarlos al PATCH', () => {
    abrir(cuenta({ tieneAsientos: true }));
    expect(fixture.componentInstance.formEdicion.controls.tipo.disabled).toBe(true);
    expect(fixture.componentInstance.formEdicion.controls.naturaleza.disabled).toBe(true);
    seleccionar('editar-tarifa-iva', '15');
    const req = enviarEdicion();
    expect(req.request.body).not.toHaveProperty('tipo');
    expect(req.request.body).not.toHaveProperty('naturaleza');
    expect(req.request.body.tarifaIva).toBe('15');
    req.flush(cuenta({ tieneAsientos: true, tarifaIva: '15' }));
  });

  it('un error mantiene los campos elegidos y muestra la explicación en el modal', () => {
    abrir(cuenta());
    seleccionar('editar-tarifa-iva', '5');
    const req = enviarEdicion();
    req.flush({ message: 'La cuenta fue modificada por otro usuario' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=dialog] [role=alert]').textContent).toContain('otro usuario');
    expect((fixture.nativeElement.querySelector('#editar-tarifa-iva') as HTMLSelectElement).value).toBe('5');
    expect(fixture.componentInstance.guardandoEdicion()).toBe(false);
  });

  it('el rol de lectura conserva el listado y no ve crear ni editar', () => {
    usuario.set({ esSuperadmin: false, rol: 'LECTURA' });
    fixture.componentInstance.cuentas.set([cuenta({ tarifaIva: '15' })]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Tarifa: 15 %');
  });
});
