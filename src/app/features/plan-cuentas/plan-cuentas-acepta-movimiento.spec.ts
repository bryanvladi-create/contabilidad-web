import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { API_URL } from '../../core/api.config';
import { AuthService } from '../../core/auth.service';
import { PlanCuentasComponent } from './plan-cuentas.component';
import { PlanCuenta } from './plan-cuentas.service';

const ID = '11111111-1111-4111-8111-111111111111';

describe('Plan de cuentas: casilla «Acepta movimiento» en la edición', () => {
  let fixture: ComponentFixture<PlanCuentasComponent>;
  let http: HttpTestingController;
  const usuario = signal({ esSuperadmin: true, rol: 'ADMIN' });
  const cuenta = (extra: Partial<PlanCuenta> = {}): PlanCuenta => ({
    id: ID, empresaId: '22222222-2222-4222-8222-222222222222', codigo: '1.1.01', nombre: 'Caja', tipo: 'ACTIVO',
    naturaleza: 'DEUDORA', nivel: 3, cuentaPadreId: null, aceptaMovimiento: true, activo: true,
    tipoCuentaReporte: null, tieneAsientos: false, tarifaIva: null, esActivoFijo: false, tipoCuentaIva: null, ...extra,
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlanCuentasComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { usuario } }],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PlanCuentasComponent);
    http.expectOne(`${API_URL}/plan-cuentas`).flush([]);
    fixture.detectChanges();
    await fixture.whenStable();
  });
  afterEach(() => http.verify());

  function abrir(fila: PlanCuenta) {
    fixture.componentInstance.cuentas.set([fila]);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('button[type=button]') as HTMLButtonElement).click();
    fixture.detectChanges();
  }
  const casilla = () => fixture.nativeElement.querySelector('#editar-acepta-movimiento') as HTMLInputElement;
  const ayuda = () => fixture.nativeElement.querySelector('#editar-acepta-movimiento-ayuda') as HTMLElement | null;
  const enviar = () => {
    (fixture.nativeElement.querySelector('[role=dialog] form') as HTMLFormElement)
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    return http.expectOne({ method: 'PATCH', url: `${API_URL}/plan-cuentas/${ID}` });
  };

  it('cuenta con asientos que acepta movimiento: la casilla queda deshabilitada y explica el motivo', () => {
    abrir(cuenta({ tieneAsientos: true }));
    expect(casilla()).not.toBeNull();
    expect(casilla().disabled).toBe(true);
    expect(casilla().checked).toBe(true);
    expect(ayuda()?.textContent).toContain('ya tiene asientos');
    expect(casilla().getAttribute('aria-describedby')).toBe('editar-acepta-movimiento-ayuda');
  });

  it('cuenta con asientos: guardar conserva aceptaMovimiento=true en la petición y permite los demás cambios', () => {
    abrir(cuenta({ tieneAsientos: true }));
    fixture.componentInstance.formEdicion.controls.nombre.setValue('Caja general');
    const req = enviar();
    expect(req.request.body).toMatchObject({ nombre: 'Caja general', aceptaMovimiento: true });
    expect(req.request.body.tipo).toBeUndefined();
    req.flush(cuenta({ tieneAsientos: true, nombre: 'Caja general' }));
  });

  it('cuenta sin asientos: la casilla está habilitada y no hay mensaje', () => {
    abrir(cuenta({ tieneAsientos: false }));
    expect(casilla().disabled).toBe(false);
    expect(ayuda()).toBeNull();
    expect(casilla().hasAttribute('aria-describedby')).toBe(false);
  });

  it('cuenta sin asientos: se puede desmarcar y se envía aceptaMovimiento=false', () => {
    abrir(cuenta({ tieneAsientos: false }));
    casilla().click();
    fixture.detectChanges();
    const req = enviar();
    expect(req.request.body.aceptaMovimiento).toBe(false);
    req.flush(cuenta({ aceptaMovimiento: false }));
  });

  it('cuenta con asientos que ya era de agrupación: la casilla sigue habilitada (false→true es válido)', () => {
    abrir(cuenta({ tieneAsientos: true, aceptaMovimiento: false }));
    expect(casilla().disabled).toBe(false);
    expect(ayuda()).toBeNull();
  });

  it('el bloqueo no se arrastra a la siguiente cuenta que se edita ni al formulario tras cerrar', () => {
    abrir(cuenta({ tieneAsientos: true }));
    expect(casilla().disabled).toBe(true);
    fixture.componentInstance.cerrarModalEditar();
    fixture.detectChanges();
    expect(fixture.componentInstance.formEdicion.controls.aceptaMovimiento.enabled).toBe(true);
    abrir(cuenta({ tieneAsientos: false }));
    expect(casilla().disabled).toBe(false);
  });

  it('si aun así el servidor responde 409, la pantalla muestra su mensaje y la cuenta no cambia', () => {
    abrir(cuenta({ tieneAsientos: false })); // dato desactualizado en pantalla: el servidor es la autoridad
    casilla().click();
    fixture.detectChanges();
    const req = enviar();
    req.flush({ message: 'No se puede desactivar el movimiento de una cuenta que ya tiene asientos asociados.' },
      { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(fixture.componentInstance.errorEdicion()).toContain('ya tiene asientos');
    expect(fixture.componentInstance.cuentas()[0].aceptaMovimiento).toBe(true);
  });
});
