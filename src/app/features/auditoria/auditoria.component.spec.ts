import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuditoriaComponent } from './auditoria.component';
import { AuditLog, AuditoriaService } from './auditoria.service';
import { AuthService } from '../../core/auth.service';

/**
 * M9-5 (opción 2): la pantalla existente muestra «Nombre · #ABC123» sin correo y el JSON crudo es EXACTAMENTE lo que respondió el servidor
 * (ya sanitizado). Pruebas de componente en jsdom: NO sustituyen la revisión visual en un navegador real.
 * Los eventos de prueba reproducen la forma de la respuesta del backend sanitizada (ver test/auditoria-privacidad-m9-5.spec.ts del API).
 */
const U_ANA = '11111111-2222-4333-8444-555555a83f21';
const U_INACTIVO = '22222222-3333-4444-8555-66666600beef';
const U_SIN_NOMBRE = '33333333-4444-4555-8666-777777c0ffee';
const U_ELIMINADO = '44444444-5555-4666-8777-888888d00d00';
const CORREO = 'identidad.no.debe.salir@correo-personal.test';

const evento = (id: string, usuarioId: string, usuario: AuditLog['usuario'], extra: Partial<AuditLog> = {}): AuditLog => ({
  id, empresaId: 'e', usuarioId, tablaAfectada: 'usuarios', registroId: U_ANA, accion: 'UPDATE', estadoPrevio: null, estadoNuevo: null,
  ipOrigen: null, creadoEn: '2026-11-30T10:00:00.000Z', usuario, ...extra,
});
const SANITIZADO = { email: '[correo oculto]', nombreCompleto: 'Ana', passwordHash: '[REDACTADO]', twoFactorSecret: '[REDACTADO]', anidado: { token: '[REDACTADO]', items: [{ password: '[REDACTADO]' }] } };
const LOGS: AuditLog[] = [
  evento('4', U_ANA, { nombreCompleto: 'María Fernanda López', activo: true }, { estadoNuevo: SANITIZADO }),
  evento('3', U_INACTIVO, { nombreCompleto: 'Pedro Inactivo', activo: false }, { tablaAfectada: 'asientos_contables' }),
  evento('2', U_SIN_NOMBRE, { nombreCompleto: '   ', activo: true }, { tablaAfectada: 'asientos_contables' }),
  evento('1', U_ELIMINADO, null, { tablaAfectada: 'asientos_contables' }),
];

async function montar(logs: AuditLog[] = LOGS): Promise<ComponentFixture<AuditoriaComponent>> {
  await TestBed.configureTestingModule({
    imports: [AuditoriaComponent],
    providers: [
      { provide: AuditoriaService, useValue: { listar: () => of(logs) } },
      { provide: AuthService, useValue: { empresaCambiando$: new Subject<void>() } },
    ],
  }).compileComponents();
  const f = TestBed.createComponent(AuditoriaComponent);
  f.detectChanges(); await f.whenStable(); f.detectChanges();
  return f;
}
const dom = (f: ComponentFixture<AuditoriaComponent>) => f.nativeElement as HTMLElement;
const etiquetas = (f: ComponentFixture<AuditoriaComponent>) =>
  Array.from(dom(f).querySelectorAll('[data-testid="identidad-usuario"]')).map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim());

describe('AuditoriaComponent · identidad (M9-5)', () => {
  it('muestra «Nombre completo · #últimos6» (tabla y tarjetas móviles) y nunca un correo', async () => {
    const f = await montar();
    const e = etiquetas(f);
    expect(e.filter((t) => t === 'María Fernanda López · #A83F21').length).toBe(2); // desktop + móvil
    expect(dom(f).textContent).not.toContain('@correo');
    expect(e.every((t) => !t.includes('@'))).toBe(true);
  });
  it('usuario inactivo → nombre y (inactivo); relación ausente → «Usuario no disponible» + solo el identificador; sin nombre → texto neutro', async () => {
    const e = etiquetas(await montar());
    expect(e).toContain('Pedro Inactivo (inactivo) · #00BEEF');
    expect(e).toContain('Usuario no disponible · #D00D00');
    expect(e).toContain('Nombre no registrado · #C0FFEE');
  });
  it('si el servidor enviara un correo por error en el resumen del usuario, la pantalla no lo pinta', async () => {
    const f = await montar([evento('9', U_ANA, { nombreCompleto: 'Ana Prueba', activo: true, ...({ email: CORREO } as object) })]);
    expect(dom(f).textContent).not.toContain(CORREO);
    expect(etiquetas(f)[0]).toBe('Ana Prueba · #A83F21');
  });
  it('el JSON crudo que se ve es exactamente la respuesta ya sanitizada del servidor (sin secretos ni correo)', async () => {
    const f = await montar();
    const c = f.componentInstance;
    c.toggleDetalle('4'); c.toggleCrudo('4', 'nuevo'); f.detectChanges();
    const pre = Array.from(dom(f).querySelectorAll('pre')).map((p) => p.textContent);
    expect(pre.length).toBeGreaterThan(0);
    for (const t of pre) expect(t).toBe(JSON.stringify(SANITIZADO, null, 2));
    const todo = pre.join('\n');
    expect(todo).toContain('[REDACTADO]'); expect(todo).toContain('[correo oculto]');
    expect(todo).not.toMatch(/\$2[abxy]\$|JBSWY3DP|eyJ/);
  });
  it('la búsqueda por «#código» encuentra a la persona y la búsqueda por correo ya no sirve para identificarla', async () => {
    const f = await montar();
    f.componentInstance.filtroTexto.set('#a83f21'); f.detectChanges();
    expect(f.componentInstance.logsFiltrados().map((l) => l.id)).toEqual(['4']);
    f.componentInstance.filtroTexto.set('correo-personal'); f.detectChanges();
    expect(f.componentInstance.logsFiltrados().length).toBe(0);
  });
  it('no añade cursor, «Ver anteriores» ni filtros nuevos (UI cursor/filtros fuera de alcance)', async () => {
    const f = await montar();
    expect(dom(f).textContent ?? '').not.toContain('Ver anteriores');
    expect(dom(f).querySelectorAll('select').length).toBe(2); // Tabla y Acción, como antes
    expect(dom(f).querySelectorAll('input[type="date"]').length).toBe(0);
  });
});

describe('AuditoriaComponent · fecha contable', () => {
  it('muestra el día contable en ambos estados y conserva la hora de creación', async () => {
    const creadoEn = '2026-12-09T04:38:51.000Z';
    const f = await montar([evento('121', U_ANA, null, {
      tablaAfectada: 'asientos_contables',
      creadoEn,
      estadoPrevio: { fecha: '2026-12-08' },
      estadoNuevo: { fecha: '2026-12-09T00:00:00.000Z', creadoEn },
    })]);
    const c = f.componentInstance;
    c.toggleDetalle('121');
    f.detectChanges();

    const filas = Array.from(dom(f).querySelectorAll('tr'))
      .map(fila => Array.from(fila.cells, celda => celda.textContent?.trim()).join(' '));
    expect(filas).toContain('Fecha 08/12/2026');
    expect(filas).toContain('Fecha 09/12/2026');
    expect(filas).toContain('Creado en ' + c.fechaHora(creadoEn).slice(0, -3));
    expect(dom(f).textContent).toContain(c.fechaHora(creadoEn));
  });

  it.each([
    ['12', 'COMPRA', '2026-12-16', '16/12/2026'],
    ['13', 'VENTA', '2026-12-14', '14/12/2026'],
  ])('asiento #%s de devolución %s conserva el día contable', async (numeroAsiento, tipo, dia, esperado) => {
    const creadoEn = '2026-12-14T21:45:45.000Z';
    const f = await montar([evento('1', U_ANA, null, {
      tablaAfectada: 'devoluciones', accion: 'INSERT', creadoEn,
      estadoNuevo: { numeroAsiento, tipo, fecha: dia + 'T00:00:00.000Z', creadoEn },
    })]);
    f.componentInstance.toggleDetalle('1');
    f.detectChanges();

    const filas = Array.from(dom(f).querySelectorAll('tr'))
      .map(fila => Array.from(fila.cells, celda => celda.textContent?.trim()).join(' '));
    expect(filas).toContain('Fecha ' + esperado);
    expect(filas).toContain('Creado en ' + f.componentInstance.fechaHora(creadoEn).slice(0, -3));
  });
});

it('muestra el asiento anulado, el motivo completo y el número de reversión', async () => {
  const motivo = 'Corrección contable de prueba. '.repeat(10).trim();
  const f = await montar([evento('126', U_ANA, null, {
    tablaAfectada: 'asientos_contables', accion: 'INSERT',
    estadoNuevo: { numero: '126', origen: 'REVERSION', numeroAsientoAnulado: '125', motivoAnulacion: motivo, numeroReversion: '126' },
  })]);
  f.componentInstance.toggleDetalle('126');
  f.detectChanges();
  const filas = Array.from(dom(f).querySelectorAll('tr'))
    .map(fila => Array.from(fila.cells, celda => celda.textContent?.trim()).join(' '));
  expect(filas).toContain('Asiento anulado #125');
  expect(filas).toContain('Asiento de reversión #126');
  expect(filas).toContain('Motivo de la anulación ' + motivo);
  expect(filas).not.toContain('Número 126');
});

describe('AuditoriaService · contrato HTTP (M9-5)', () => {
  it('GET /audit-logs sin parámetros: el identificador corto jamás viaja al servidor', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const s = TestBed.inject(AuditoriaService);
    const alerta = vi.fn(); s.listar().subscribe(alerta);
    const req = http.expectOne((r) => r.url.endsWith('/audit-logs'));
    expect(req.request.method).toBe('GET'); expect(req.request.params.keys()).toEqual([]); expect(req.request.urlWithParams).not.toContain('?');
    req.flush(LOGS); expect(alerta).toHaveBeenCalledWith(LOGS);
    http.verify();
  });
});
