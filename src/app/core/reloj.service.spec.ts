import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { INTERVALO_RELOJ_MS, RelojService } from './reloj.service';

describe('RelojService', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] }));
  afterEach(() => vi.useRealTimers());

  it('arranca con la hora actual y la refresca cada 15 segundos', () => {
    vi.setSystemTime(new Date('2026-11-01T12:00:00Z'));
    const reloj = TestBed.inject(RelojService);
    const inicio = reloj.ahora();
    expect(inicio).toBe(Date.parse('2026-11-01T12:00:00Z'));

    vi.advanceTimersByTime(INTERVALO_RELOJ_MS - 1);
    expect(reloj.ahora()).toBe(inicio); // aún no hubo refresco

    vi.advanceTimersByTime(1);
    expect(reloj.ahora()).toBe(inicio + INTERVALO_RELOJ_MS);

    vi.advanceTimersByTime(INTERVALO_RELOJ_MS * 2);
    expect(reloj.ahora()).toBe(inicio + INTERVALO_RELOJ_MS * 3);
  });
});
