import { TestBed } from '@angular/core/testing';
import { GraficoFinancieroComponent } from './grafico-financiero.component';

it('muestra barras horizontales por importe, conserva los comparativos y deja el cero sin relleno', () => {
  const fixture = TestBed.createComponent(GraficoFinancieroComponent);
  fixture.componentRef.setInput('titulo', 'Situación financiera');
  fixture.componentRef.setInput('series', ['Actual', 'Anterior']);
  fixture.componentRef.setInput('filas', [
    { etiqueta: 'Activos', valores: [1600, 900] },
    { etiqueta: 'Pasivos', valores: [0, 100] },
    { etiqueta: 'Patrimonio', valores: [1600, null] },
  ]);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const barras = [...el.querySelectorAll<HTMLElement>('[data-testid=barra-financiera]')];
  expect(el.querySelector('svg')).toBeNull();
  expect(barras).toHaveLength(4);
  expect(barras[0].style.backgroundColor).toBe(barras[3].style.backgroundColor);
  expect(new Set(barras.slice(0, 3).map((barra) => barra.style.backgroundColor)).size).toBe(3);
  expect(barras[0].style.width).toBe('100%');
  expect(barras[2].style.width).toBe('6.25%');
  expect(el.textContent).toContain('Anterior');
  expect(el.textContent).toContain('0.00 USD');
  expect(el.textContent).toContain('Sin datos');
});

it('usa el inicio y fin oficiales para un escalón de la cascada horizontal', () => {
  const fixture = TestBed.createComponent(GraficoFinancieroComponent);
  fixture.componentRef.setInput('titulo', 'Cascada');
  fixture.componentRef.setInput('tipo', 'cascada');
  fixture.componentRef.setInput('filas', [
    { etiqueta: 'Ingresos', valores: [100] },
    { etiqueta: 'Gastos', valores: [-25], tramo: [100, 75] },
  ]);
  fixture.detectChanges();
  const barras = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid=barra-financiera]');
  expect(barras[1].style.left).toBe('75%');
  expect(barras[1].style.width).toBe('25%');
});
