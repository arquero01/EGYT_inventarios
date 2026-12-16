import { sql, type SQL } from 'drizzle-orm';
import { ESTADOS_EQUIPO, NOMBRE_ESTADO, NOMBRE_TIPO_EQUIPO, TIPOS_EQUIPO, errorNoEncontrado, type EstadoEquipo, type TipoEquipo } from '@egt/domain';
import type { Ejecutor } from '../db/cliente.ts';

/**
 * Inventario visto por valor: valor pagado (de compra) y valor actual
 * estimado según la vida útil (vista equipos_vida). Sirve para Inicio, para
 * el tablero de un proyecto y para la ficha de una bodega.
 */

async function filas<T>(db: Ejecutor, consulta: SQL): Promise<T[]> {
  const r = (await db.execute(consulta)) as unknown as { rows?: T[] } | T[];
  return Array.isArray(r) ? r : (r.rows ?? []);
}

export interface FiltroValor {
  proyectoId?: string | undefined;
  bodegaId?: string | undefined;
}

interface Suma {
  equipos: number;
  /** Equipos con valor pagado registrado (los demás no suman). */
  conValor: number;
  valorCompra: number;
  valorActual: number;
}

const SUMAS = sql.raw(`count(*)::int AS equipos,
  count(e.valor_pagado)::int AS "conValor",
  coalesce(sum(e.valor_pagado), 0)::float8 AS "valorCompra",
  coalesce(sum(ev.valor_actual), 0)::float8 AS "valorActual"`);
const DESDE = sql.raw(`FROM equipos e JOIN equipos_vida ev ON ev.equipo_id = e.id`);

export async function valorInventario(db: Ejecutor, f: FiltroValor = {}) {
  const condiciones: SQL[] = [];
  if (f.proyectoId) {
    const [p] = await filas<{ id: string }>(db, sql`SELECT id FROM proyectos WHERE id = ${f.proyectoId}`);
    if (!p) throw errorNoEncontrado('RF-02', [{ campo: 'proyectoId', problema: 'El proyecto no existe' }]);
    condiciones.push(sql`e.proyecto_id = ${f.proyectoId}`);
  }
  if (f.bodegaId) condiciones.push(sql`e.bodega_id = ${f.bodegaId}`);
  const donde = condiciones.length ? sql`WHERE ${sql.join(condiciones, sql` AND `)}` : sql``;
  // Los dados de baja no cuentan en el valor del inventario (se muestran aparte por estado).
  const activos = condiciones.length ? sql`${donde} AND e.estado <> 'DADO_DE_BAJA'` : sql`WHERE e.estado <> 'DADO_DE_BAJA'`;

  const porEstadoTipo = await filas<Suma & { estado: EstadoEquipo; tipo: TipoEquipo }>(
    db,
    sql`SELECT e.estado, e.tipo, ${SUMAS} ${DESDE} ${donde} GROUP BY e.estado, e.tipo`,
  );
  const [vida] = await filas<{ proximas: number; cumplidas: number }>(
    db,
    sql`SELECT count(*) FILTER (WHERE ev.estado_vida = 'PROXIMA')::int AS proximas,
               count(*) FILTER (WHERE ev.estado_vida = 'CUMPLIDA')::int AS cumplidas
        ${DESDE} ${activos}`,
  );
  const porBodega = await filas<Suma & { id: string; nombre: string; municipio: string }>(
    db,
    sql`SELECT b.id, b.nombre, b.municipio, ${SUMAS}
        ${DESDE} JOIN bodegas b ON b.id = e.bodega_id
        ${activos}
        GROUP BY b.id, b.nombre, b.municipio
        ORDER BY "valorActual" DESC, b.nombre`,
  );
  const porZona = await filas<Suma & { zona: string }>(
    db,
    sql`SELECT coalesce(nullif(btrim(e.zona), ''), 'Sin zona') AS zona, ${SUMAS}
        ${DESDE} ${activos}
        GROUP BY 1
        ORDER BY "valorActual" DESC, zona`,
  );

  const vacia = (): Suma => ({ equipos: 0, conValor: 0, valorCompra: 0, valorActual: 0 });
  const sumar = (a: Suma, b: Suma) => {
    a.equipos += b.equipos;
    a.conValor += b.conValor;
    // Centavos redondeados: sumar decimales en coma flotante deja residuos (…,0000002).
    a.valorCompra = Math.round((a.valorCompra + b.valorCompra) * 100) / 100;
    a.valorActual = Math.round((a.valorActual + b.valorActual) * 100) / 100;
  };
  const total = vacia();
  const porEstado = new Map(ESTADOS_EQUIPO.map((e) => [e, vacia()]));
  const porTipo = new Map(TIPOS_EQUIPO.map((t) => [t, { porEstado: new Map(ESTADOS_EQUIPO.map((e) => [e, vacia()])), activos: vacia() }]));
  for (const fila of porEstadoTipo) {
    sumar(porEstado.get(fila.estado)!, fila);
    const t = porTipo.get(fila.tipo)!;
    sumar(t.porEstado.get(fila.estado)!, fila);
    if (fila.estado !== 'DADO_DE_BAJA') {
      sumar(total, fila);
      sumar(t.activos, fila);
    }
  }

  return {
    /** Valor del inventario: todo menos lo dado de baja. */
    total,
    vidaUtil: vida ?? { proximas: 0, cumplidas: 0 },
    porEstado: ESTADOS_EQUIPO.map((estado) => ({ estado, estadoNombre: NOMBRE_ESTADO[estado], ...porEstado.get(estado)! })),
    porTipo: TIPOS_EQUIPO.map((tipo) => {
      const t = porTipo.get(tipo)!;
      return {
        tipo,
        tipoNombre: NOMBRE_TIPO_EQUIPO[tipo],
        porEstado: Object.fromEntries(ESTADOS_EQUIPO.map((e) => [e, t.porEstado.get(e)!])) as Record<EstadoEquipo, Suma>,
        activos: t.activos,
      };
    }),
    porBodega,
    porZona,
  };
}

/** Vida útil por tipo de equipo (la que usan los equipos que no tienen una propia). */
export async function vidaUtilPorTipo(db: Ejecutor) {
  const guardadas = await filas<{ tipo: TipoEquipo; anios: string | number; actualizadoEn: string }>(
    db,
    sql`SELECT tipo, anios, actualizado_en::text AS "actualizadoEn" FROM vida_util_tipos`,
  );
  const usados = await filas<{ tipo: TipoEquipo; equipos: number; propios: number }>(
    db,
    sql`SELECT tipo, count(*)::int AS equipos, count(vida_util_anios)::int AS propios FROM equipos GROUP BY tipo`,
  );
  const porTipo = new Map(guardadas.map((g) => [g.tipo, g]));
  const uso = new Map(usados.map((u) => [u.tipo, u]));
  return {
    datos: TIPOS_EQUIPO.map((tipo) => ({
      tipo,
      tipoNombre: NOMBRE_TIPO_EQUIPO[tipo],
      anios: porTipo.has(tipo) ? Number(porTipo.get(tipo)!.anios) : null,
      /** Equipos de este tipo y cuántos tienen una vida útil propia (no usan esta). */
      equipos: uso.get(tipo)?.equipos ?? 0,
      conVidaPropia: uso.get(tipo)?.propios ?? 0,
    })),
  };
}

export async function fijarVidaUtilTipo(db: Ejecutor, tipo: TipoEquipo, anios: number) {
  await db.execute(
    sql`INSERT INTO vida_util_tipos (tipo, anios) VALUES (${tipo}, ${anios})
        ON CONFLICT (tipo) DO UPDATE SET anios = EXCLUDED.anios, actualizado_en = now()`,
  );
  return { tipo, anios };
}
