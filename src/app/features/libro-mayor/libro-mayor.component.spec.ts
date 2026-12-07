import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { LibroMayorComponent } from './libro-mayor.component';
import { LibroMayor, LibroMayorService } from './libro-mayor.service';
import { PlanCuentasService } from '../plan-cuentas/plan-cuentas.service';
import { ReportesService } from '../reportes/reportes.service';

/**
 * Fase 6, bloque 5 (M10-1): la línea de apertura del libro mayor dice «Saldo anterior al DD/MM/AAAA» (con el «desde» consultado) en la
 * tabla y en las tarjetas móviles, y los importes no cambian. Pruebas de componente en jsdom: NO sustituyen la revisión en un navegador real.
 */
const CUENTA = '11111111-1111-4111-8111-111111111111';
const reporte = (desde: string): LibroMayor => ({
  cuenta: { id: CUENTA, codigo: '1.1.01', nombre: 'Caja', naturaleza: 'DEUDORA' }, desde, hasta: '2026-12-31', centroCosto: null,
  saldoInicial: 1000, movimientos: [{ fecha: '2026-03-01', numero: 1, glosa: 'Cobro', debe: 400, haber: 0, saldoAcumulado: 1400 }],
  totalDebe: 400, totalHaber: 0, saldoFinal: 1400,
});

async function montar(desde: string): Promise<ComponentFixture<LibroMayorComponent>> {
  await TestBed.configureTestingModule({
    imports: [LibroMayorComponent],
    providers: [
      provideRouter([]),
      { provide: LibroMayorService, useValue: { consultar: () => of(reporte(desde)) } },
      { provide: PlanCuentasService, useValue: { listar: () => of([]) } },
      { provide: ReportesService, useValue: { centrosCosto: () => of([]) } },
    ],
  }).compileComponents();
  const f = TestBed.createComponent(LibroMayorComponent);
  f.detectChanges();
  const c = f.componentInstance;
  c.cuentaId = CUENTA; c.desde = desde; c.hasta = '2026-12-31';
  c.consultar();
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  return f;
}
const texto = (f: ComponentFixture<LibroMayorComponent>) => (f.nativeElement as HTMLElement).textContent ?? '';

describe('LibroMayorComponent · etiqueta de la línea de apertura (M10-1)', () => {
  it('aparece DOS veces (tabla y tarjetas móviles) con la fecha «desde» consultada', async () => {
    const f = await montar('2026-03-01');
    expect(texto(f).split('Saldo anterior al 01/03/2026').length - 1).toBe(2);
  });
  it('ya no aparece «Saldo inicial del ejercicio»', async () => {
    expect(texto(await montar('2026-03-01'))).not.toContain('Saldo inicial del ejercicio');
  });
  it('el importe de la línea de apertura no cambia (1.000,00 / saldo inicial 1000)', async () => {
    const f = await montar('2026-03-01');
    expect(f.componentInstance.reporte()?.saldoInicial).toBe(1000);
    expect(f.componentInstance.reporte()?.saldoFinal).toBe(1400);
  });
  it('la etiqueta sigue al «desde» del reporte', async () => {
    expect(texto(await montar('2026-07-15'))).toContain('Saldo anterior al 15/07/2026');
  });
  it('con una fecha no válida usa «Saldo anterior»', async () => {
    const f = await montar('no-es-fecha');
    expect(texto(f)).toContain('Saldo anterior');
    expect(texto(f)).not.toContain('Saldo anterior al');
  });
});
