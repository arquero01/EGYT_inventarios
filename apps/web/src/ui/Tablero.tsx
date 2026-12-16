import { Link, useSearchParams } from 'react-router';
import { cantidad, fechaHora, pesos, pesosCortos } from '../formato.ts';
import type { ListaMovimientos, ResumenInventario, StockPorTipo, SumaValor, ValorInventario } from '../tipos.ts';
import { Vacio } from './componentes.tsx';

/**
 * Piezas del tablero de equipos (Inicio y ficha de cada proyecto): reparto por
 * estado, equipos por tipo, por zona y últimas guías. `filtro` se agrega a
 * los enlaces de Equipos (por ejemplo "proyectoId=…") para que al tocar un
 * número salgan solo esos equipos.
 */

const TRAMOS = [
  { clave: 'enStock', estado: 'EN_STOCK', rotulo: 'En stock', color: 'var(--logo-1)' },
  { clave: 'instalados', estado: 'INSTALADO', rotulo: 'Instalados', color: '#1fa874' },
  { clave: 'enMantenimiento', estado: 'EN_MANTENIMIENTO', rotulo: 'En mantenimiento', color: 'var(--atencion)' },
  { clave: 'dadosDeBaja', estado: 'DADO_DE_BAJA', rotulo: 'Dados de baja', color: '#9fb0c0' },
] as const;

const enlace = (filtro: string, extra: string) => `/inventario?${[filtro, extra].filter(Boolean).join('&')}`;

export function RepartoEquipos({ r, filtro = '', texto = 'equipos con serial' }: { r: ResumenInventario; filtro?: string; texto?: string }) {
  return (
    <div className="superficie reparto">
      <div className="reparto-total">
        <strong className="num">{cantidad(r.total)}</strong>
        <span className="suave">{texto}</span>
      </div>
      <div className="reparto-barra" role="img" aria-label={TRAMOS.map((t) => `${t.rotulo}: ${r[t.clave]}`).join(', ')}>
        {TRAMOS.filter((t) => r[t.clave] > 0).map((t) => (
          <span key={t.clave} style={{ flexGrow: r[t.clave], background: t.color }} />
        ))}
      </div>
      <div className="reparto-leyenda">
        {TRAMOS.map((t) => (
          <Link key={t.clave} to={enlace(filtro, `estado=${t.estado}`)} style={{ borderColor: t.color }}>
            <span className="valor">{cantidad(r[t.clave])}</span>
            <span className="rotulo">{t.rotulo}</span>
          </Link>
        ))}
      </div>
      <div className="lugares">
        <span>
          <b>{cantidad(r.enBodega)}</b> en bodegas
        </span>
        <span>
          <b>{cantidad(r.enCampo)}</b> en campo
        </span>
      </div>
    </div>
  );
}

const celda = (n: number, a: string) => (n > 0 ? <Link to={a}>{cantidad(n)}</Link> : <span className="suave">0</span>);

export function TablaPorTipo({ datos, filtro = '' }: { datos: StockPorTipo['datos']; filtro?: string }) {
  return (
    <div className="tabla-envoltura">
      <table className="tabla tabla-por-tipo">
        <thead>
          <tr>
            <th>Tipo de equipo</th>
            <th className="derecha">En stock</th>
            <th className="derecha">Instalados</th>
            <th className="derecha">Mantenim.</th>
            <th className="derecha">De baja</th>
            <th className="derecha">Total</th>
          </tr>
        </thead>
        <tbody>
          {datos.map((t) => (
            <tr key={t.tipo}>
              <td>
                <Link to={enlace(filtro, `tipo=${t.tipo}`)}>{t.tipoNombre}</Link>
              </td>
              <td className="derecha num">
                {t.cantidad > 0 ? (
                  <Link to={enlace(filtro, `tipo=${t.tipo}&estado=EN_STOCK`)}>{cantidad(t.cantidad)}</Link>
                ) : (
                  // RF-10: el aviso de "sin stock" se ve al pasar el mouse y en la etiqueta.
                  <span className="sin-stock" title={t.aviso?.mensaje ?? 'No hay equipos de este tipo en stock.'}>
                    Sin stock
                  </span>
                )}
              </td>
              <td className="derecha num">{celda(t.instalados, enlace(filtro, `tipo=${t.tipo}&estado=INSTALADO`))}</td>
              <td className="derecha num">{celda(t.enMantenimiento, enlace(filtro, `tipo=${t.tipo}&estado=EN_MANTENIMIENTO`))}</td>
              <td className="derecha num">{celda(t.dadosDeBaja, enlace(filtro, `tipo=${t.tipo}&estado=DADO_DE_BAJA`))}</td>
              <td className="derecha num">
                <b>{cantidad(t.total)}</b>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>Total</th>
            {(['cantidad', 'instalados', 'enMantenimiento', 'dadosDeBaja', 'total'] as const).map((k) => (
              <th key={k} className="derecha num">
                {cantidad(datos.reduce((a, t) => a + t[k], 0))}
              </th>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function ListaZonas({ datos, filtro = '' }: { datos: { zona: string; equipos: number }[]; filtro?: string }) {
  return (
    <ul className="lista superficie lista-zonas">
      {datos
        .slice()
        .sort((a, b) => b.equipos - a.equipos)
        .map((z) => (
          <li key={z.zona}>
            <Link to={enlace(filtro, `zona=${encodeURIComponent(z.zona)}`)}>{z.zona}</Link>
            <span className="num">{cantidad(z.equipos)}</span>
          </li>
        ))}
    </ul>
  );
}

export function ListaGuias({ guias }: { guias: ListaMovimientos }) {
  if (guias.datos.length === 0) {
    return <Vacio titulo="Sin movimientos todavía.">Cada ingreso, despacho, traslado o devolución genera una guía numerada.</Vacio>;
  }
  return (
    <ul className="lista superficie">
      {guias.datos.map((m) => (
        <li key={m.id}>
          <Link className="serial" to={`/guias/${m.numero}`}>
            {m.numero}
          </Link>
          <span>{m.tipoNombre}</span>
          <span className="detalle">
            {[m.origen ?? 'Proveedor', m.destino ?? m.proyecto].filter(Boolean).join(' a ')}
            {m.equipos ? `, ${m.equipos} equipo${m.equipos === 1 ? '' : 's'}` : ''}
            {m.articulos ? `, ${m.articulos} artículo${m.articulos === 1 ? '' : 's'}` : ''}. {fechaHora(m.ocurridoEn)}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ── Vista por valor ────────────────────────────────────────────────────────

export type Vista = 'cantidad' | 'valor';

/** Cantidad o valor, guardado en la dirección (?ver=valor) para que sobreviva al volver atrás. */
export function useVista(): [Vista, (v: Vista) => void] {
  const [params, setParams] = useSearchParams();
  const ver: Vista = params.get('ver') === 'valor' ? 'valor' : 'cantidad';
  const cambiar = (v: Vista) => {
    const n = new URLSearchParams(params);
    if (v === 'valor') n.set('ver', 'valor');
    else n.delete('ver');
    setParams(n, { replace: true });
  };
  return [ver, cambiar];
}

export function SelectorVista({ ver, alCambiar }: { ver: Vista; alCambiar: (v: Vista) => void }) {
  return (
    <div className="selector-vista" role="radiogroup" aria-label="Ver los equipos por">
      <span className="suave">Ver por</span>
      {(['cantidad', 'valor'] as const).map((v) => (
        <button key={v} type="button" role="radio" aria-checked={ver === v} className={ver === v ? 'activo' : undefined} onClick={() => alCambiar(v)}>
          {v === 'cantidad' ? 'Cantidad' : 'Valor'}
        </button>
      ))}
    </div>
  );
}

const TRAMOS_VALOR = TRAMOS.filter((t) => t.estado !== 'DADO_DE_BAJA');

/** Valor actual del inventario por estado (sin los dados de baja), con el valor de compra al lado. */
export function RepartoValor({ v, filtro = '' }: { v: ValorInventario; filtro?: string }) {
  const de = (estado: string) => v.porEstado.find((x) => x.estado === estado)!;
  const baja = de('DADO_DE_BAJA');
  const sinValor = v.total.equipos - v.total.conValor;
  return (
    <div className="superficie reparto">
      <div className="reparto-total">
        <strong className="num">{pesosCortos(v.total.valorActual)}</strong>
        <span className="suave">valor actual estimado de {cantidad(v.total.equipos)} equipos</span>
      </div>
      <div
        className="reparto-barra"
        role="img"
        aria-label={TRAMOS_VALOR.map((t) => `${t.rotulo}: ${pesos(de(t.estado).valorActual)}`).join(', ')}
      >
        {TRAMOS_VALOR.filter((t) => de(t.estado).valorActual > 0).map((t) => (
          <span key={t.clave} style={{ flexGrow: de(t.estado).valorActual, background: t.color }} />
        ))}
      </div>
      <div className="reparto-leyenda">
        {TRAMOS_VALOR.map((t) => (
          <Link key={t.clave} to={enlace(filtro, `estado=${t.estado}`)} style={{ borderColor: t.color }}>
            <span className="valor">{pesosCortos(de(t.estado).valorActual)}</span>
            <span className="rotulo">
              {t.rotulo} · {cantidad(de(t.estado).equipos)}
            </span>
          </Link>
        ))}
      </div>
      <div className="lugares">
        <span>
          Valor de compra: <b>{pesos(v.total.valorCompra)}</b>
        </span>
        {baja.equipos > 0 ? (
          <span>
            Dados de baja (no suman): <b>{cantidad(baja.equipos)}</b> por {pesos(baja.valorCompra)}
          </span>
        ) : null}
        {sinValor > 0 ? (
          <span>
            <b>{cantidad(sinValor)}</b> sin valor registrado
          </span>
        ) : null}
        {v.vidaUtil.proximas > 0 ? (
          <Link to={enlace(filtro, 'vidaUtil=PROXIMA')}>
            <b>{cantidad(v.vidaUtil.proximas)}</b> con vida útil por cumplirse
          </Link>
        ) : null}
        {v.vidaUtil.cumplidas > 0 ? (
          <Link to={enlace(filtro, 'vidaUtil=CUMPLIDA')}>
            <b>{cantidad(v.vidaUtil.cumplidas)}</b> con vida útil cumplida
          </Link>
        ) : null}
      </div>
    </div>
  );
}

const celdaValor = (s: SumaValor, a: string) =>
  s.equipos === 0 ? (
    <span className="suave">—</span>
  ) : (
    <Link to={a} title={`${cantidad(s.equipos)} equipos · valor de compra ${pesos(s.valorCompra)}`}>
      {pesos(s.valorActual)}
    </Link>
  );

/** Valor actual por tipo y estado; la última columna es el valor de compra de lo que no está de baja. */
export function TablaValorPorTipo({ datos, filtro = '' }: { datos: ValorInventario['porTipo']; filtro?: string }) {
  const total = (f: (t: ValorInventario['porTipo'][number]) => number) => pesos(datos.reduce((a, t) => a + f(t), 0));
  return (
    <div className="tabla-envoltura">
      <table className="tabla tabla-por-tipo">
        <thead>
          <tr>
            <th>Tipo de equipo</th>
            <th className="derecha">En stock</th>
            <th className="derecha">Instalados</th>
            <th className="derecha">Mantenim.</th>
            <th className="derecha">Valor actual</th>
            <th className="derecha">Valor de compra</th>
          </tr>
        </thead>
        <tbody>
          {datos.map((t) => (
            <tr key={t.tipo}>
              <td>
                <Link to={enlace(filtro, `tipo=${t.tipo}`)}>{t.tipoNombre}</Link>
              </td>
              <td className="derecha num">{celdaValor(t.porEstado.EN_STOCK, enlace(filtro, `tipo=${t.tipo}&estado=EN_STOCK`))}</td>
              <td className="derecha num">{celdaValor(t.porEstado.INSTALADO, enlace(filtro, `tipo=${t.tipo}&estado=INSTALADO`))}</td>
              <td className="derecha num">{celdaValor(t.porEstado.EN_MANTENIMIENTO, enlace(filtro, `tipo=${t.tipo}&estado=EN_MANTENIMIENTO`))}</td>
              <td className="derecha num">
                <b>{t.activos.equipos ? pesos(t.activos.valorActual) : '—'}</b>
              </td>
              <td className="derecha num suave">{t.activos.equipos ? pesos(t.activos.valorCompra) : '—'}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>Total</th>
            <th className="derecha num">{total((t) => t.porEstado.EN_STOCK.valorActual)}</th>
            <th className="derecha num">{total((t) => t.porEstado.INSTALADO.valorActual)}</th>
            <th className="derecha num">{total((t) => t.porEstado.EN_MANTENIMIENTO.valorActual)}</th>
            <th className="derecha num">{total((t) => t.activos.valorActual)}</th>
            <th className="derecha num">{total((t) => t.activos.valorCompra)}</th>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Valor actual por zona o por PAC (bodega), de mayor a menor. */
export function ListaValor({ datos, enlaceDe }: { datos: (SumaValor & { clave: string; nombre: string; detalle?: string })[]; enlaceDe: (clave: string) => string }) {
  return (
    <ul className="lista superficie lista-zonas lista-valor">
      {datos.map((d) => (
        <li key={d.clave}>
          <Link to={enlaceDe(d.clave)}>
            {d.nombre}
            {d.detalle ? <span className="secundaria">{d.detalle}</span> : null}
          </Link>
          <span className="num derecha">
            {pesos(d.valorActual)}
            <span className="secundaria">{cantidad(d.equipos)} equipos</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function NotaValor() {
  return (
    <p className="suave nota-stock">
      El <b>valor actual</b> es una estimación: el valor pagado baja en partes iguales hasta llegar a cero al cumplir la vida útil del equipo. Los
      equipos sin valor registrado no suman.
    </p>
  );
}
