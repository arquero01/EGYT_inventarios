import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ESTADOS_EQUIPO, NOMBRE_ESTADO, NOMBRE_TIPO_EQUIPO, TIPOS_EQUIPO } from '@egt/domain';
import { useEsAdmin, useLectura } from '../ganchos.ts';
import type { BodegaEnLista, ListaEquipos, ProyectoEnLista } from '../tipos.ts';
import { Aviso, BotonEnlace, FilaVinculada, InsigniaEstado, Lectura, Lista, Pagina, Paginacion, Vacio } from '../ui/componentes.tsx';
import { Icono } from '../ui/iconos.tsx';

const FILTROS = ['q', 'tipo', 'estado', 'ubicacion', 'bodegaId', 'proyectoId', 'zona', 'pendientes', 'verificar', 'sinProyecto', 'garantia', 'entrega', 'vidaUtil', 'pagina'] as const;

/** Filtros de revisión: cada opción es un parámetro distinto de la consulta. */
const REVISION = [
  { valor: 'pendientes', etiqueta: 'Con datos por completar', param: 'pendientes', dato: 'si' },
  { valor: 'verificar', etiqueta: 'Celdas de color por verificar', param: 'verificar', dato: 'si' },
  { valor: 'sinProyecto', etiqueta: 'Sin proyecto asignado', param: 'sinProyecto', dato: 'si' },
  { valor: 'POR_VENCER', etiqueta: 'Garantía por vencer (30 días)', param: 'garantia', dato: 'POR_VENCER' },
  { valor: 'VENCIDA', etiqueta: 'Garantía vencida', param: 'garantia', dato: 'VENCIDA' },
  { valor: 'REPOSICION', etiqueta: 'Entregados como reposición', param: 'entrega', dato: 'REPOSICION' },
  { valor: 'VIDA_PROXIMA', etiqueta: 'Vida útil por cumplirse (menos de un año)', param: 'vidaUtil', dato: 'PROXIMA' },
  { valor: 'VIDA_CUMPLIDA', etiqueta: 'Vida útil cumplida', param: 'vidaUtil', dato: 'CUMPLIDA' },
] as const;

/** RF-18 a RF-21: búsqueda por serial, usuario o cédula y filtros combinables. */
export function Inventario() {
  const [params, setParams] = useSearchParams();
  const [texto, setTexto] = useState(params.get('q') ?? '');
  const bodegas = useLectura<{ datos: BodegaEnLista[] }>('/bodegas');
  const proyectos = useLectura<{ datos: ProyectoEnLista[] }>('/proyectos');
  const zonas = useLectura<{ datos: { zona: string; equipos: number }[] }>('/zonas');
  const revision = REVISION.find((r) => params.get(r.param) === r.dato)?.valor ?? '';
  const cambiarRevision = (valor: string) => {
    const nuevos = new URLSearchParams(params);
    for (const r of REVISION) nuevos.delete(r.param);
    const elegida = REVISION.find((r) => r.valor === valor);
    if (elegida) nuevos.set(elegida.param, elegida.dato);
    nuevos.delete('pagina');
    setParams(nuevos, { replace: true });
  };

  const cambiar = (clave: (typeof FILTROS)[number], valor: string) => {
    const nuevos = new URLSearchParams(params);
    if (valor) nuevos.set(clave, valor);
    else nuevos.delete(clave);
    if (clave !== 'pagina') nuevos.delete('pagina');
    setParams(nuevos, { replace: true });
  };

  // La búsqueda espera a que se deje de escribir.
  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get('q') ?? '') !== texto.trim()) cambiar('q', texto.trim());
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);

  const consulta = new URLSearchParams();
  for (const f of FILTROS) {
    const v = params.get(f);
    if (v) consulta.set(f, v);
  }
  consulta.set('porPagina', '25');
  const equipos = useLectura<ListaEquipos>(`/equipos?${consulta.toString()}`);
  const hayFiltros = FILTROS.some((f) => f !== 'pagina' && params.get(f));

  const esAdmin = useEsAdmin();
  return (
    <Pagina
      titulo="Equipos"
      descripcion="Paneles, baterías, inversores, controladores y medidores. Busque por serial o código, usuario final, cédula, NIU o zona."
      acciones={
        <>
          <BotonEnlace a="/equipos/nuevo" icono="mas">
            Ingresar equipo
          </BotonEnlace>
          <BotonEnlace a="/equipos/importar" variante="secundario">
            Importar desde Excel
          </BotonEnlace>
          {esAdmin ? (
            <BotonEnlace a="/equipos/actualizar" variante="secundario">
              Actualizar datos desde Excel
            </BotonEnlace>
          ) : null}
        </>
      }
    >
      <div className="filtros">
        <div className="campo buscador">
          <label htmlFor="buscar" className="visualmente-oculto">
            Buscar
          </label>
          <Icono nombre="buscar" />
          <input id="buscar" type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Serial, código, nombre, cédula o NIU" autoComplete="off" />
        </div>
        <Lista etiqueta="Tipo" clase="visualmente-oculto-etiqueta" valor={params.get('tipo') ?? ''} alCambiar={(v) => cambiar('tipo', v)} vacia="Todos los tipos" opciones={TIPOS_EQUIPO.map((t) => ({ valor: t, etiqueta: NOMBRE_TIPO_EQUIPO[t] }))} />
        <Lista etiqueta="Estado" clase="visualmente-oculto-etiqueta" valor={params.get('estado') ?? ''} alCambiar={(v) => cambiar('estado', v)} vacia="Todos los estados" opciones={ESTADOS_EQUIPO.map((e) => ({ valor: e, etiqueta: NOMBRE_ESTADO[e] }))} />
        <Lista
          etiqueta="Bodega"
          clase="visualmente-oculto-etiqueta"
          valor={params.get('bodegaId') ?? ''}
          alCambiar={(v) => cambiar('bodegaId', v)}
          vacia="Todas las bodegas"
          opciones={(bodegas.datos?.datos ?? []).map((b) => ({ valor: b.id, etiqueta: b.nombre }))}
        />
        <Lista
          etiqueta="Proyecto"
          clase="visualmente-oculto-etiqueta"
          valor={params.get('proyectoId') ?? ''}
          alCambiar={(v) => cambiar('proyectoId', v)}
          vacia="Todos los proyectos"
          opciones={(proyectos.datos?.datos ?? []).map((p) => ({ valor: p.id, etiqueta: p.nombre }))}
        />
        {zonas.datos && zonas.datos.datos.length > 0 ? (
          <Lista
            etiqueta="Zona"
            clase="visualmente-oculto-etiqueta"
            valor={params.get('zona') ?? ''}
            alCambiar={(v) => cambiar('zona', v)}
            vacia="Todas las zonas"
            opciones={zonas.datos.datos.map((z) => ({ valor: z.zona, etiqueta: `${z.zona} (${z.equipos})` }))}
          />
        ) : null}
        <Lista
          etiqueta="Revisión"
          clase="visualmente-oculto-etiqueta"
          valor={revision}
          alCambiar={cambiarRevision}
          vacia="Sin filtro de revisión"
          opciones={REVISION.map((r) => ({ valor: r.valor, etiqueta: r.etiqueta }))}
        />
      </div>

      <Lectura estado={equipos}>
        {(r) => (
          <>
            {r.aviso ? <Aviso tipo="info">{r.aviso.mensaje}</Aviso> : null}
            {r.datos.length === 0 ? (
              <Vacio
                titulo={hayFiltros ? 'Ningún equipo coincide con la búsqueda.' : 'Todavía no hay equipos.'}
                accion={
                  hayFiltros ? (
                    <button
                      className="boton-texto"
                      type="button"
                      onClick={() => {
                        setTexto('');
                        setParams(new URLSearchParams(), { replace: true });
                      }}
                    >
                      Quitar los filtros
                    </button>
                  ) : (
                    <BotonEnlace a="/equipos/nuevo">Ingresar equipo</BotonEnlace>
                  )
                }
              />
            ) : (
              <>
                <div className="tabla-envoltura">
                  <table className="tabla">
                    <thead>
                      <tr>
                        <th>Serial</th>
                        <th>Equipo</th>
                        <th>Estado</th>
                        <th>Dónde está</th>
                        <th>Proyecto y zona</th>
                        <th>Usuario final</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.datos.map((e) => (
                        <FilaVinculada key={e.id} a={`/equipos/${e.id}`}>
                          <td>
                            <Link className="serial" to={`/equipos/${e.id}`}>
                              {e.serial}
                            </Link>
                          </td>
                          <td>
                            {e.tipoNombre}
                            <span className="secundaria">{[e.marca, e.modelo].filter(Boolean).join(' ') || e.descripcion || ''}</span>
                          </td>
                          <td>
                            <InsigniaEstado estado={e.estado} />
                          </td>
                          <td>{e.ubicacion === 'BODEGA' ? (e.bodega?.nombre ?? 'Bodega') : 'En campo'}</td>
                          <td>
                            {e.proyecto ? e.proyecto.nombre : <span className="pendiente-dato">Sin proyecto</span>}
                            {e.zona ? <span className="secundaria">{e.zona}</span> : null}
                            {e.pendientes.length > 0 ? (
                              <span className="secundaria" title={`Por completar: ${e.pendientes.join(', ')}`}>
                                {e.pendientes.length === 1 ? '1 dato por completar' : `${e.pendientes.length} datos por completar`}
                              </span>
                            ) : null}
                          </td>
                          <td>
                            {e.usuarioFinal ? (
                              <>
                                {e.usuarioFinal.nombre}
                                <span className="secundaria num">C.C. {e.usuarioFinal.cedula}</span>
                                {e.tipoEntrega === 'REPOSICION' ? <span className="etiqueta-entrega">Reposición</span> : null}
                                {e.tipoEntrega === 'PARTICULAR' ? <span className="etiqueta-entrega">Particular</span> : null}
                              </>
                            ) : (
                              <span className="suave">—</span>
                            )}
                          </td>
                        </FilaVinculada>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Paginacion datos={r.paginacion} alCambiar={(p) => cambiar('pagina', String(p))} />
              </>
            )}
          </>
        )}
      </Lectura>
    </Pagina>
  );
}
