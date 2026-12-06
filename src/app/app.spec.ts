import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';

@Component({
  standalone: true,
  template: '<p data-testid="pagina-prueba">Página de prueba</p>',
})
class PaginaPrueba { }

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([{ path: 'prueba', component: PaginaPrueba }]),
      ],
    }).compileComponents();
  });

  it('crea la aplicación', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('muestra la página de la ruta activa en el router-outlet', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const router = TestBed.inject(Router);
    const navegacion = await router.navigateByUrl('/prueba');
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(navegacion).toBe(true);
    expect(compiled.querySelector('[data-testid="pagina-prueba"]')?.textContent)
      .toBe('Página de prueba');
  });
});
