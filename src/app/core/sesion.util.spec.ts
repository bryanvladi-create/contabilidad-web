import {
  MENSAJE_SESION_EXPIRADA,
  MENSAJE_SESION_INVALIDA,
  clasificarErrorSesion,
  extraerMensajeError,
  rutaRetornoSegura,
} from './sesion.util';

describe('extraerMensajeError', () => {
  it('lee el message de NestJS (texto o lista) y devuelve null si no hay', () => {
    expect(extraerMensajeError({ message: 'Tu sesión fue revocada', statusCode: 401 })).toBe('Tu sesión fue revocada');
    expect(extraerMensajeError({ message: ['a', 'b'] })).toBe('a, b');
    expect(extraerMensajeError({ message: '   ' })).toBeNull();
    expect(extraerMensajeError({})).toBeNull();
    expect(extraerMensajeError(null)).toBeNull();
    expect(extraerMensajeError('texto')).toBeNull();
  });
});

describe('clasificarErrorSesion — mensajes reales del backend (jwt.strategy.ts y auth.service.ts)', () => {
  const casos: Array<[string, string]> = [
    ['Tu sesión fue revocada. Inicia sesión nuevamente', 'sesion-revocada'],
    ['Tu sesión ya fue revocada', 'sesion-revocada'],
    ['Tu acceso a esta empresa fue revocado', 'acceso-empresa-revocado'],
    ['La empresa de esta sesión está inactiva o ya no existe. Inicia sesión nuevamente', 'empresa-inactiva'],
    ['La sesión no tiene una empresa autorizada', 'sin-empresa-autorizada'],
    ['Las credenciales cambiaron durante la operación. Inicia sesión nuevamente', 'credenciales-cambiadas'],
    ['Sesión inválida. Inicia sesión nuevamente', 'sesion-invalida'],
    ['Sesión inválida', 'sesion-invalida'],
  ];

  it.each(casos)('«%s» → %s, conservando el texto exacto del servidor', (mensaje, motivo) => {
    // El resultado no depende de si el token local venció o no.
    expect(clasificarErrorSesion(mensaje, false)).toEqual({ motivo, mensaje });
    expect(clasificarErrorSesion(mensaje, true)).toEqual({ motivo, mensaje });
  });

  it('reconoce los mensajes aunque cambien mayúsculas o tildes', () => {
    expect(clasificarErrorSesion('TU SESION FUE REVOCADA', false).motivo).toBe('sesion-revocada');
    expect(clasificarErrorSesion('tu acceso a esta empresa fue revocado', false).motivo).toBe('acceso-empresa-revocado');
  });

  it('el «Unauthorized» genérico del guard JWT es sesión expirada si el token local ya venció', () => {
    expect(clasificarErrorSesion('Unauthorized', true)).toEqual({ motivo: 'expirada', mensaje: MENSAJE_SESION_EXPIRADA });
  });

  it('el «Unauthorized» genérico con token local vigente (o sin mensaje) es sesión no válida, no expirada', () => {
    const esperado = { motivo: 'sesion-invalida', mensaje: MENSAJE_SESION_INVALIDA };
    expect(clasificarErrorSesion('Unauthorized', false)).toEqual(esperado);
    expect(clasificarErrorSesion(null, false)).toEqual(esperado);
    expect(clasificarErrorSesion('', false)).toEqual(esperado);
  });

  it('un mensaje desconocido se conserva tal cual con motivo «otro»', () => {
    expect(clasificarErrorSesion('Mensaje nuevo del servidor', true)).toEqual({ motivo: 'otro', mensaje: 'Mensaje nuevo del servidor' });
  });
});

describe('rutaRetornoSegura', () => {
  it('acepta rutas internas con consulta y fragmento', () => {
    expect(rutaRetornoSegura('/asientos')).toBe('/asientos');
    expect(rutaRetornoSegura('/libro-diario?desde=2026-10-01&hasta=2026-10-31')).toBe('/libro-diario?desde=2026-10-01&hasta=2026-10-31');
    expect(rutaRetornoSegura('/reportes#balance')).toBe('/reportes#balance');
    expect(rutaRetornoSegura('/admin/empresas/abc/editar')).toBe('/admin/empresas/abc/editar');
    expect(rutaRetornoSegura('/loginx')).toBe('/loginx'); // solo /login exacto (o /login/...) se rechaza
  });

  it('normaliza segmentos . y ..', () => {
    expect(rutaRetornoSegura('/a/./b')).toBe('/a/b');
    expect(rutaRetornoSegura('/a/../b')).toBe('/b');
  });

  it.each([
    ['https://evil.example/x'],
    ['http://evil.example'],
    ['//evil.example'],
    ['///evil.example'],
    ['/\\evil.example'],
    ['\\\\evil.example'],
    ['/\tevil.example'],
    ['/a\nb'],
    ['javascript:alert(1)'],
    ['/../..//evil.example'],
    [' /asientos'],
    ['asientos'],
    [''],
  ])('rechaza el valor externo o peligroso %j', (valor) => {
    expect(rutaRetornoSegura(valor)).toBeNull();
  });

  it('rechaza valores que no son texto', () => {
    expect(rutaRetornoSegura(null)).toBeNull();
    expect(rutaRetornoSegura(undefined)).toBeNull();
    expect(rutaRetornoSegura(42)).toBeNull();
    expect(rutaRetornoSegura({})).toBeNull();
  });

  it('rechaza volver a /, /login y valores demasiado largos', () => {
    expect(rutaRetornoSegura('/')).toBeNull();
    expect(rutaRetornoSegura('/?x=1')).toBeNull();
    expect(rutaRetornoSegura('/login')).toBeNull();
    expect(rutaRetornoSegura('/login?retorno=%2Fasientos')).toBeNull();
    expect(rutaRetornoSegura('/login/')).toBeNull();
    expect(rutaRetornoSegura('/' + 'a'.repeat(2000))).toBeNull();
  });
});
