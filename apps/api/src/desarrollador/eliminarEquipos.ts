/**
 * Herramienta de desarrollador: borra por completo equipos de prueba, como si
 * nunca se hubieran ingresado. Se lleva su historial, sus instalaciones, sus
 * renglones en las guías y todo lo que quede huérfano por ellos (guías vacías,
 * facturas sin equipos, usuarios finales sin instalaciones, operaciones
 * registradas y rechazos pendientes). Si los últimos seriales o guías
 * asignados eran de prueba, los consecutivos vuelven atrás.
 *
 * No es una operación del negocio: no deja evento ni rastro. Por eso solo se
 * llama desde el programa de escritorio (en el mismo computador) o desde la
 * línea de comandos del servidor.
 */
import { and, eq, inArray, notExists, or, sql } from 'drizzle-orm';
import { errorValidacion, normalizarSerial } from '@egt/domain';
import type { BaseDatos, Ejecutor } from '../db/cliente.ts';
import {
  bodegas,
  comandos,
  compras,
  contadoresSerial,
  equipos,
  eventosEquipo,
  instalaciones,
  movimientoItems,
  movimientos,
  proyectos,
  usuariosFinales,
} from '../db/esquema.ts';
import { LLAVE_ESCRITURA } from '../comandos/ejecutor.ts';

export const MAXIMO_SERIALES = 500;

/** Separa lo que se pegó (una columna de Excel, comas, espacios…) en seriales sin repetir. */
export function leerSeriales(texto: string): string[] {
  const vistos = new Set<string>();
  const lista: string[] = [];
  for (const crudo of texto.split(/[\n\r\t,;]+/)) {
    const s = crudo.trim();
    if (!s) continue;
    const clave = normalizarSerial(s);
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    lista.push(s);
  }
  return lista;
}

function validar(seriales: string[]) {
  if (seriales.length === 0 || seriales.length > MAXIMO_SERIALES) {
    throw errorValidacion('DEV-02', [{ campo: 'seriales', problema: `Entre 1 y ${MAXIMO_SERIALES} seriales` }]);
  }
}

async function buscar(db: Ejecutor, seriales: string[]) {
  const claves = seriales.map(normalizarSerial);
  const filas = await db
    .select({
      id: equipos.id,
      serial: equipos.serial,
      serialNormalizado: equipos.serialNormalizado,
      serialFabricante: equipos.serialFabricante,
      tipo: equipos.tipo,
      marca: equipos.marca,
      modelo: equipos.modelo,
      estado: equipos.estado,
      ubicacion: equipos.ubicacion,
      fechaIngreso: equipos.fechaIngreso,
      bodega: bodegas.nombre,
      proyecto: proyectos.nombre,
    })
    .from(equipos)
    .leftJoin(bodegas, eq(bodegas.id, equipos.bodegaId))
    .leftJoin(proyectos, eq(proyectos.id, equipos.proyectoId))
    .where(or(inArray(equipos.serialNormalizado, claves), inArray(sql`upper(${equipos.serialFabricante})`, claves)));
  const porSerial = new Map(filas.map((f) => [f.serialNormalizado, f]));
  const encontrados: typeof filas = [];
  const noEncontrados: string[] = [];
  for (const s of seriales) {
    const clave = normalizarSerial(s);
    const f = porSerial.get(clave) ?? filas.find((x) => x.serialFabricante?.toUpperCase() === clave);
    if (!f) noEncontrados.push(s);
    else if (!encontrados.some((e) => e.id === f.id)) encontrados.push(f);
  }
  return { encontrados, noEncontrados };
}

/** Lo que se borraría, sin tocar nada. */
export async function revisarEliminacion(db: BaseDatos, seriales: string[]) {
  validar(seriales);
  const { encontrados, noEncontrados } = await buscar(db, seriales);
  const ids = encontrados.map((e) => e.id);
  const [eventos, guias, inst] = ids.length
    ? await Promise.all([
        db.select({ equipoId: eventosEquipo.equipoId, n: sql<number>`count(*)::int` }).from(eventosEquipo).where(inArray(eventosEquipo.equipoId, ids)).groupBy(eventosEquipo.equipoId),
        db
          .selectDistinct({ equipoId: movimientoItems.equipoId, numero: movimientos.numero })
          .from(movimientoItems)
          .innerJoin(movimientos, eq(movimientos.id, movimientoItems.movimientoId))
          .where(inArray(movimientoItems.equipoId, ids)),
        db
          .select({ equipoId: instalaciones.equipoId, usuario: usuariosFinales.nombre, vigente: instalaciones.vigente })
          .from(instalaciones)
          .innerJoin(usuariosFinales, eq(usuariosFinales.id, instalaciones.usuarioFinalId))
          .where(inArray(instalaciones.equipoId, ids)),
      ])
    : [[], [], []];
  return {
    noEncontrados,
    equipos: encontrados.map((e) => ({
      id: e.id,
      serial: e.serial,
      tipo: e.tipo,
      marca: e.marca,
      modelo: e.modelo,
      estado: e.estado,
      ubicacion: e.ubicacion,
      lugar: e.bodega ?? e.proyecto ?? null,
      fechaIngreso: e.fechaIngreso,
      eventos: eventos.find((x) => x.equipoId === e.id)?.n ?? 0,
      guias: guias.filter((g) => g.equipoId === e.id).map((g) => g.numero),
      usuarios: inst.filter((i) => i.equipoId === e.id).map((i) => i.usuario),
    })),
  };
}

/** Disparadores que impiden borrar el historial y las guías (migraciones 0001 y 0002). */
const CANDADOS = [
  ['eventos_equipo', 'eventos_equipo_inmutable'],
  ['movimientos', 'movimientos_inmutable'],
  ['movimiento_items', 'movimiento_items_inmutable'],
] as const;

const unicos = <T>(l: (T | null | undefined)[]) => [...new Set(l.filter((x): x is T => x != null))];

/** Borra los equipos y todo lo que dependía solo de ellos. Devuelve cuánto se borró. */
export async function eliminarEquipos(db: BaseDatos, seriales: string[]) {
  validar(seriales);
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${LLAVE_ESCRITURA})`);
    const { encontrados, noEncontrados } = await buscar(tx, seriales);
    const ids = encontrados.map((e) => e.id);
    const vacio = { equipos: [] as string[], noEncontrados, eventos: 0, instalaciones: 0, guias: [] as string[], renglonesGuia: 0, facturas: 0, usuariosFinales: 0, operaciones: 0 };
    if (ids.length === 0) return vacio;

    // El historial y las guías son inmutables para todo lo demás: solo aquí se
    // abren, y vuelven a cerrarse al final de esta misma transacción (si algo
    // falla, la transacción se deshace con todo y el cambio de los candados).
    for (const [tabla, candado] of CANDADOS) await tx.execute(sql.raw(`ALTER TABLE ${tabla} DISABLE TRIGGER ${candado}`));

    const datos = await tx.select({ compraId: equipos.compraId }).from(equipos).where(inArray(equipos.id, ids));
    const comandosEquipo = await tx.selectDistinct({ id: eventosEquipo.comandoId }).from(eventosEquipo).where(inArray(eventosEquipo.equipoId, ids));

    // Instalaciones de estos equipos; las de otros equipos que los reemplazaron quedan sin esa referencia.
    const inst = await tx.delete(instalaciones).where(inArray(instalaciones.equipoId, ids)).returning({ usuarioFinalId: instalaciones.usuarioFinalId });
    await tx.update(instalaciones).set({ reemplazaEquipoId: null }).where(inArray(instalaciones.reemplazaEquipoId, ids));

    const renglones = await tx.delete(movimientoItems).where(inArray(movimientoItems.equipoId, ids)).returning({ movimientoId: movimientoItems.movimientoId });

    const eventos = await tx.delete(eventosEquipo).where(inArray(eventosEquipo.equipoId, ids)).returning({ id: eventosEquipo.id });

    await tx.delete(equipos).where(inArray(equipos.id, ids));

    // Guías que se quedaron sin renglones.
    const movIds = unicos(renglones.map((r) => r.movimientoId));
    const guias = movIds.length
      ? await tx
          .delete(movimientos)
          .where(and(inArray(movimientos.id, movIds), notExists(tx.select({ x: sql`1` }).from(movimientoItems).where(eq(movimientoItems.movimientoId, movimientos.id)))))
          .returning({ id: movimientos.id, numero: movimientos.numero, tipo: movimientos.tipo })
      : [];

    // Facturas que ya no tienen equipos ni guías.
    const compraIds = unicos(datos.map((d) => d.compraId));
    const facturas = compraIds.length
      ? await tx
          .delete(compras)
          .where(
            and(
              inArray(compras.id, compraIds),
              notExists(tx.select({ x: sql`1` }).from(equipos).where(eq(equipos.compraId, compras.id))),
              notExists(tx.select({ x: sql`1` }).from(movimientos).where(eq(movimientos.compraId, compras.id))),
            ),
          )
          .returning({ id: compras.id })
      : [];

    // Usuarios finales que solo tenían instalaciones de estos equipos.
    const ufIds = unicos(inst.map((i) => i.usuarioFinalId));
    const usuarios = ufIds.length
      ? await tx
          .delete(usuariosFinales)
          .where(and(inArray(usuariosFinales.id, ufIds), notExists(tx.select({ x: sql`1` }).from(instalaciones).where(eq(instalaciones.usuarioFinalId, usuariosFinales.id)))))
          .returning({ id: usuariosFinales.id })
      : [];

    // Operaciones registradas que ya no tienen efecto sobre nada, y rechazos que hablaban de estos equipos.
    const candidatos = unicos([...comandosEquipo.map((c) => c.id), ...guias.map((g) => g.id)]);
    const huerfanos = candidatos.length
      ? await tx
          .delete(comandos)
          .where(
            and(
              inArray(comandos.id, candidatos),
              notExists(tx.select({ x: sql`1` }).from(eventosEquipo).where(eq(eventosEquipo.comandoId, comandos.id))),
              notExists(tx.select({ x: sql`1` }).from(movimientos).where(eq(movimientos.id, comandos.id))),
            ),
          )
          .returning({ id: comandos.id })
      : [];
    const menciones = [...ids, ...encontrados.map((e) => e.serial)].map((t) => sql`${comandos.payload}::text LIKE ${`%"${t}"%`}`);
    const rechazos = await tx
      .delete(comandos)
      .where(and(eq(comandos.resultado, 'RECHAZADO'), or(...menciones), notExists(tx.select({ x: sql`1` }).from(movimientos).where(eq(movimientos.id, comandos.id)))))
      .returning({ id: comandos.id });

    // Consecutivos: si los últimos números eran de prueba, el siguiente vuelve a ser el que seguía.
    const prefijosSerial = unicos(encontrados.map((e) => /^EGT-([A-Z0-9]+)-\d+$/.exec(e.serialNormalizado)?.[1]));
    for (const p of prefijosSerial) {
      await tx
        .update(contadoresSerial)
        .set({
          ultimo: sql`least(${contadoresSerial.ultimo}, coalesce((SELECT max(substring(serial_normalizado FROM ${`^EGT-${p}-([0-9]+)$`})::bigint) FROM equipos WHERE serial_normalizado ~ ${`^EGT-${p}-[0-9]+$`}), 0))`,
        })
        .where(eq(contadoresSerial.prefijo, p));
    }
    const prefijosGuia = unicos(guias.map((g) => /^([A-Z0-9]+)-\d+$/.exec(g.numero)?.[1]));
    for (const p of prefijosGuia) {
      await tx
        .update(contadoresSerial)
        .set({
          ultimo: sql`least(${contadoresSerial.ultimo}, coalesce((SELECT max(substring(numero FROM ${`^${p}-([0-9]+)$`})::bigint) FROM movimientos WHERE numero ~ ${`^${p}-[0-9]+$`}), 0))`,
        })
        .where(eq(contadoresSerial.prefijo, `MOV-${p}`));
    }

    for (const [tabla, candado] of CANDADOS) await tx.execute(sql.raw(`ALTER TABLE ${tabla} ENABLE TRIGGER ${candado}`));

    return {
      equipos: encontrados.map((e) => e.serial),
      noEncontrados,
      eventos: eventos.length,
      instalaciones: inst.length,
      guias: guias.map((g) => g.numero),
      renglonesGuia: renglones.length,
      facturas: facturas.length,
      usuariosFinales: usuarios.length,
      operaciones: huerfanos.length + rechazos.length,
    };
  });
}
