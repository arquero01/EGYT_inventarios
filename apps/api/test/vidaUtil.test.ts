import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { calcularVidaUtil, fechaColombia, sumarAnios } from '@egt/domain';
import { comando, crearEntorno, datosBodega, datosIngreso, datosProyecto, fijarBodegaPorDefecto, uuid, type Entorno } from './entorno.ts';

/**
 * Fecha de fabricación, vida útil y valor actual. Las fechas se calculan desde
 * hoy para que las pruebas den lo mismo cualquier día que se corran.
 */

let e: Entorno;
let proyectoId = '';
let bodegaId = '';
const hoy = fechaColombia();
const haceAnios = (n: number) => sumarAnios(hoy, -n);
const enviar = (tipo: string, payload: Record<string, unknown>) => e.app.inject({ method: 'POST', url: '/comandos', payload: comando(tipo, payload) });
const obtener = async (url: string) => (await e.app.inject({ method: 'GET', url })).json();
const ingresar = async (cambios: Record<string, unknown>) => {
  const datos = datosIngreso(proyectoId, cambios);
  const r = await enviar('REGISTRAR_INGRESO', datos);
  expect(r.statusCode, r.body).toBe(201);
  return datos.equipoId as string;
};
const compraHoy = { proveedor: 'Solartex SAS', nit: '800197268-4', numeroFactura: 'FE-2001', fechaCompra: hoy };

let panel = '';
let gelVencida = '';
let gelProxima = '';

beforeAll(async () => {
  e = await crearEntorno();
  const p = datosProyecto();
  proyectoId = p.proyectoId;
  expect((await enviar('CREAR_PROYECTO', p)).statusCode).toBe(201);
  const b = datosBodega({ nombre: 'PAC Puerto Asís' });
  bodegaId = b.bodegaId;
  expect((await enviar('CREAR_BODEGA', b)).statusCode).toBe(201);
  fijarBodegaPorDefecto(bodegaId);

  // Panel de 5 años (vida útil de su tipo: 25 años) → vigente.
  panel = await ingresar({ fechaFabricacion: haceAnios(5), compra: compraHoy, valorPagado: 1_000_000 });
  // Batería de gel de 6 años (5 de vida útil) → cumplida, vale 0.
  gelVencida = await ingresar({ tipo: 'BATERIA_GEL', marca: 'Ritar', modelo: 'DG12-150', potencia: 150, unidad: 'Ah', fechaFabricacion: haceAnios(6), compra: compraHoy, valorPagado: 800_000 });
  // Batería de gel de 4,5 años → le quedan unos 6 meses: próxima a cumplirse.
  gelProxima = await ingresar({ tipo: 'BATERIA_GEL', marca: 'Ritar', modelo: 'DG12-150', potencia: 150, unidad: 'Ah', fechaFabricacion: haceAnios(4.5), compra: compraHoy, valorPagado: 600_000 });
});
afterAll(() => e.cerrar());

describe('Vida útil y valor actual', () => {
  it('la hoja de vida trae la vida útil del tipo y el valor actual, igual que el cálculo del dominio', async () => {
    const h = await obtener(`/equipos/${panel}`);
    expect(h.equipo.fechaFabricacion).toBe(haceAnios(5));
    expect(h.equipo.vidaUtil).toMatchObject({ anios: 25, delTipo: true, inicio: haceAnios(5), inicioDesde: 'FABRICACION', estado: 'VIGENTE' });
    const esperado = calcularVidaUtil({ fechaFabricacion: haceAnios(5), fechaCompra: hoy, fechaIngreso: hoy, vidaUtilAnios: 25, valorPagado: 1_000_000 });
    expect(h.equipo.vidaUtil.fin).toBe(esperado.fin);
    expect(h.equipo.vidaUtil.valorActual).toBe(esperado.valorActual);
    // 5 de 25 años: queda cerca del 80 % del valor.
    expect(h.equipo.vidaUtil.valorActual).toBeGreaterThan(790_000);
    expect(h.equipo.vidaUtil.valorActual).toBeLessThan(810_000);

    const vencida = await obtener(`/equipos/${gelVencida}`);
    expect(vencida.equipo.vidaUtil).toMatchObject({ anios: 5, estado: 'CUMPLIDA', valorActual: 0 });
    expect((await obtener(`/equipos/${gelProxima}`)).equipo.vidaUtil.estado).toBe('PROXIMA');
  });

  it('sin fecha de fabricación, la vida útil cuenta desde la compra', async () => {
    const id = await ingresar({ compra: { ...compraHoy, numeroFactura: 'FE-2002', fechaCompra: haceAnios(1) }, valorPagado: 500_000 });
    const h = await obtener(`/equipos/${id}`);
    expect(h.equipo.vidaUtil).toMatchObject({ inicio: haceAnios(1), inicioDesde: 'COMPRA', fin: sumarAnios(haceAnios(1), 25) });
  });

  it('la fecha de fabricación no puede ser posterior a la compra', async () => {
    const r = await enviar('REGISTRAR_INGRESO', datosIngreso(proyectoId, { fechaFabricacion: hoy, compra: { ...compraHoy, fechaCompra: haceAnios(1) } }));
    expect(r.statusCode).toBe(422);
    expect(r.body).toContain('fechaFabricacion');
  });

  it('se corrige con Editar datos: vida útil propia y vuelta a la del tipo', async () => {
    let r = await enviar('EDITAR_EQUIPO', { equipoId: panel, vidaUtilAnios: 8, motivo: 'Dato del fabricante' });
    expect(r.statusCode, r.body).toBe(201);
    let h = await obtener(`/equipos/${panel}`);
    expect(h.equipo.vidaUtil).toMatchObject({ anios: 8, delTipo: false, fin: sumarAnios(haceAnios(5), 8) });
    expect(h.historial.at(-1).descripcion).toContain('vida útil (años): — → 8');

    r = await enviar('EDITAR_EQUIPO', { equipoId: panel, vidaUtilAnios: null });
    expect(r.statusCode, r.body).toBe(201);
    h = await obtener(`/equipos/${panel}`);
    expect(h.equipo.vidaUtil).toMatchObject({ anios: 25, delTipo: true });
  });

  it('el administrador cambia la vida útil de un tipo y se aplica a sus equipos', async () => {
    const antes = await obtener('/configuracion/vida-util');
    expect(antes.datos.find((t: { tipo: string }) => t.tipo === 'PANEL_SOLAR')).toMatchObject({ anios: 25 });
    const r = await e.app.inject({ method: 'PUT', url: '/configuracion/vida-util', payload: { tipo: 'PANEL_SOLAR', anios: 30 } });
    expect(r.statusCode, r.body).toBe(200);
    expect((await obtener(`/equipos/${panel}`)).equipo.vidaUtil.anios).toBe(30);
    const malo = await e.app.inject({ method: 'PUT', url: '/configuracion/vida-util', payload: { tipo: 'PANEL_SOLAR', anios: 70 } });
    expect(malo.statusCode).toBe(422);
  });

  it('el inventario por valor suma valor de compra y valor actual, sin los dados de baja', async () => {
    const v = await obtener('/inventario/valor');
    expect(v.total.equipos).toBe(4);
    expect(v.total.valorCompra).toBe(1_000_000 + 800_000 + 600_000 + 500_000);
    expect(v.total.valorActual).toBeLessThan(v.total.valorCompra);
    expect(v.vidaUtil).toEqual({ proximas: 1, cumplidas: 1 });
    expect(v.porBodega).toHaveLength(1);
    expect(v.porBodega[0]).toMatchObject({ nombre: 'PAC Puerto Asís', equipos: 4 });
    const gel = v.porTipo.find((t: { tipo: string }) => t.tipo === 'BATERIA_GEL');
    expect(gel.porEstado.EN_STOCK).toMatchObject({ equipos: 2, valorCompra: 1_400_000 });

    // Al dar de baja, sale del valor del inventario y aparece en su estado.
    expect((await enviar('DAR_DE_BAJA', { equipoId: gelVencida, motivo: 'Batería sin carga, fin de vida útil' })).statusCode).toBe(201);
    const despues = await obtener('/inventario/valor');
    expect(despues.total.equipos).toBe(3);
    expect(despues.porEstado.find((x: { estado: string }) => x.estado === 'DADO_DE_BAJA')).toMatchObject({ equipos: 1, valorCompra: 800_000 });

    const lista = await obtener('/bodegas');
    expect(lista.datos[0].valorActual).toBe(despues.porBodega[0].valorActual);
    expect((await obtener(`/inventario/valor?bodegaId=${uuid()}`)).total.equipos).toBe(0);
  });

  it('la lista de equipos se filtra por vida útil próxima o cumplida', async () => {
    const proximas = await obtener('/equipos?vidaUtil=PROXIMA');
    expect(proximas.datos.map((x: { id: string }) => x.id)).toEqual([gelProxima]);
    expect(proximas.datos[0]).toMatchObject({ valorPagado: 600_000, estadoVida: 'PROXIMA' });
    expect((await obtener('/equipos?vidaUtil=CUMPLIDA')).datos.map((x: { id: string }) => x.id)).toEqual([gelVencida]);
  });

  it('el histórico guarda fecha de fabricación y vida útil', async () => {
    const equipoId = uuid();
    const r = await enviar('IMPORTAR_HISTORICO', {
      equipoId,
      codigoInterno: 'EG&T-INV-0099',
      tipo: 'INVERSOR',
      estado: 'EN_STOCK',
      bodegaId,
      fechaFabricacion: haceAnios(2),
      vidaUtilAnios: 12,
    });
    expect(r.statusCode, r.body).toBe(201);
    const h = await obtener(`/equipos/${equipoId}`);
    expect(h.equipo.vidaUtil).toMatchObject({ anios: 12, delTipo: false, inicioDesde: 'FABRICACION', valorActual: null });
  });
});
