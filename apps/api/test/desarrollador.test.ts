import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { leerSeriales } from '../src/desarrollador/eliminarEquipos.ts';
import { comando, crearEntorno, datosBodega, datosIngreso, datosInstalacion, datosProyecto, fijarBodegaPorDefecto, uuid, type Entorno } from './entorno.ts';

/** Herramienta de desarrollador: equipos de prueba que se borran como si nunca hubieran existido. */

let e: Entorno;
let proyectoId = '';
let bodegaId = '';
const ok = async (tipo: string, payload: Record<string, unknown>) => {
  const r = await e.app.inject({ method: 'POST', url: '/comandos', payload: comando(tipo, payload) });
  expect(r.statusCode, r.body).toBe(201);
  return r.json().respuesta ?? r.json();
};
const obtener = (url: string) => e.app.inject({ method: 'GET', url });
const ingresar = async (cambios: Record<string, unknown> = {}) => {
  const d = datosIngreso(proyectoId, { bodegaId, ...cambios });
  await ok('REGISTRAR_INGRESO', d);
  return (await obtener(`/equipos/${d.equipoId}`)).json().equipo as { id: string; serial: string };
};
const revisar = (seriales: string, extra: Record<string, unknown> = {}) =>
  e.app.inject({ method: 'POST', url: '/desarrollador/eliminar-equipos/revisar', payload: { seriales }, ...extra });
const eliminar = (seriales: string, confirmacion = 'ELIMINAR') =>
  e.app.inject({ method: 'POST', url: '/desarrollador/eliminar-equipos', payload: { seriales, confirmacion } });

beforeAll(async () => {
  e = await crearEntorno({ herramientasDesarrollador: true });
  const bodega = datosBodega();
  bodegaId = bodega.bodegaId;
  await ok('CREAR_BODEGA', bodega);
  fijarBodegaPorDefecto(bodegaId);
  const proyecto = datosProyecto();
  proyectoId = proyecto.proyectoId;
  await ok('CREAR_PROYECTO', proyecto);
});
afterAll(() => e.cerrar());

describe('Eliminar equipos de prueba', () => {
  it('lee los seriales pegados de una columna de Excel, sin repetir', () => {
    expect(leerSeriales('ABC-1\r\nabc-1\n\n  XYZ 2 ,QWE;\tRTY')).toEqual(['ABC-1', 'XYZ 2', 'QWE', 'RTY']);
  });

  it('solo un administrador, en el mismo computador y con la opción activa', async () => {
    expect((await obtener('/desarrollador')).json()).toEqual({ disponible: true });
    // Un celular en la red (aunque diga venir de 127.0.0.1 en un encabezado).
    const red = await revisar('X', { remoteAddress: '192.168.1.40', headers: { 'x-forwarded-for': '127.0.0.1' } });
    expect(red.statusCode).toBe(403);
    expect(red.json().error.codigo).toBe('DEV-01');
    expect((await e.app.inject({ method: 'GET', url: '/desarrollador', remoteAddress: '192.168.1.40' })).json()).toEqual({ disponible: false });

    const sinOpcion = await crearEntorno();
    const r = await sinOpcion.app.inject({ method: 'POST', url: '/desarrollador/eliminar-equipos/revisar', payload: { seriales: 'X' } });
    expect(r.json().error.codigo).toBe('DEV-01');
    await sinOpcion.cerrar();
  });

  it('borra los de prueba con todo su rastro y deja intactos los reales', async () => {
    const real = await ingresar();
    await ok('INSTALAR_EQUIPO', datosInstalacion(real.id));

    // Prueba 1: factura propia, instalado a un usuario que solo existe por la prueba.
    const t1 = await ingresar({ compra: { proveedor: 'Prueba SAS', nit: '900123456', numeroFactura: 'PRUEBA-1', fechaCompra: '2026-01-10' } });
    await ok('INSTALAR_EQUIPO', datosInstalacion(t1.id, { usuario: { nombre: 'Usuario De Prueba', cedula: '99999999', telefono: '3001112233' } }));
    // Prueba 2: despachado solo en una guía; serial asignado por la empresa (el último).
    const t2 = await ingresar({ origenSerial: 'EMPRESA', serial: undefined, tipo: 'BATERIA_GEL', marca: 'Ritar', modelo: 'DG12', potencia: 200, unidad: 'Ah' });
    const guiaSola = await ok('REGISTRAR_DESPACHO', { bodegaOrigenId: bodegaId, proyectoId, responsable: 'Luis', equipos: [t2.id] });
    // Prueba 3: comparte guía con uno real; su edición también desaparece.
    const otroReal = await ingresar();
    const t3 = await ingresar();
    await ok('EDITAR_EQUIPO', { equipoId: t3.id, marca: 'Editada' });
    const guiaMixta = await ok('REGISTRAR_DESPACHO', { bodegaOrigenId: bodegaId, proyectoId, responsable: 'Luis', equipos: [otroReal.id, t3.id] });

    const pegado = [t1.serial, t2.serial.toLowerCase(), t3.serial, 'NO-EXISTE-1'].join('\n');
    const vista = (await revisar(pegado)).json();
    expect(vista.noEncontrados).toEqual(['NO-EXISTE-1']);
    expect(vista.equipos.map((x: { serial: string }) => x.serial)).toEqual([t1.serial, t2.serial, t3.serial]);
    expect(vista.equipos[0].usuarios).toEqual(['Usuario De Prueba']);
    expect(vista.equipos[1].guias).toEqual([guiaSola.numero]);
    // Revisar no cambia nada.
    expect((await obtener(`/equipos/${t1.id}`)).statusCode).toBe(200);

    expect((await eliminar(pegado, 'si')).json().error.codigo).toBe('DEV-03');
    const r = await eliminar(pegado);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ equipos: [t1.serial, t2.serial, t3.serial], noEncontrados: ['NO-EXISTE-1'], instalaciones: 1, guias: [guiaSola.numero], facturas: 1, usuariosFinales: 1 });

    for (const t of [t1, t2, t3]) {
      expect((await obtener(`/equipos/${t.id}`)).statusCode).toBe(404);
      expect((await obtener(`/equipos?q=${encodeURIComponent(t.serial)}`)).json().datos).toEqual([]);
    }
    expect((await obtener(`/movimientos/${guiaSola.numero}`)).statusCode).toBe(404);
    const mixta = (await obtener(`/movimientos/${guiaMixta.numero}`)).json();
    expect(mixta.equipos.map((x: { id: string }) => x.id)).toEqual([otroReal.id]);
    expect((await obtener('/usuarios-finales?q=99999999')).json().datos).toEqual([]);

    // Los reales siguen con todo su historial.
    const hReal = (await obtener(`/equipos/${real.id}`)).json();
    expect(hReal.instalacionActual.usuarioFinal.nombre).toBe('María López');
    expect((await obtener(`/equipos/${otroReal.id}`)).json().historial.map((h: { tipo: string }) => h.tipo)).toEqual(['INGRESO', 'DESPACHO']);

    // Los consecutivos vuelven atrás: el siguiente serial y la siguiente guía reusan los números de prueba.
    const nueva = await ingresar({ origenSerial: 'EMPRESA', serial: undefined, tipo: 'BATERIA_GEL', marca: 'Ritar', modelo: 'DG12', potencia: 200, unidad: 'Ah' });
    expect(nueva.serial).toBe(t2.serial);

    // Se puede volver a ingresar un serial de prueba, y el historial sigue sin poder borrarse por otra vía.
    const otraVez = await ingresar({ serial: t1.serial });
    expect(otraVez.serial).toBe(t1.serial);
    await expect(e.conexion.db.execute('DELETE FROM eventos_equipo' as never)).rejects.toThrow();
  });

  it('los seriales que no existen no borran nada', async () => {
    const r = (await eliminar('NADA-1\nNADA-2')).json();
    expect(r).toMatchObject({ equipos: [], noEncontrados: ['NADA-1', 'NADA-2'] });
    expect((await revisar('')).json().error.codigo).toBe('DEV-02');
  });
});

void uuid;
