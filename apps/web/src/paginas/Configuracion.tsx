import { useState, type FormEvent } from 'react';
import { VIDA_UTIL_MAXIMA, VIDA_UTIL_MINIMA, VIDA_UTIL_SUGERIDA } from '@egt/domain';
import { pedir } from '../api.ts';
import { aNumero, cantidad } from '../formato.ts';
import { useFormulario, useLectura } from '../ganchos.ts';
import type { VidaUtilTipo } from '../tipos.ts';
import { Aviso, Boton, Lectura, Pagina, Seccion } from '../ui/componentes.tsx';

/**
 * Configuración del sistema (solo administradores). Por ahora: la vida útil
 * que usan por defecto los equipos de cada tipo para calcular su fin de vida
 * útil y su valor actual.
 */
export function Configuracion() {
  const vidas = useLectura<{ datos: VidaUtilTipo[] }>('/configuracion/vida-util');
  return (
    <Pagina titulo="Configuración" descripcion="Valores que usa el sistema para todos los equipos.">
      <Seccion titulo="Vida útil por tipo de equipo">
        <p className="suave" style={{ marginTop: 0 }}>
          Es la vida útil de los equipos que no tienen una propia. Con ella se calcula la fecha de fin de vida útil (contada desde la fabricación o, si no se
          conoce, desde la compra) y el valor actual estimado. Al cambiarla, se actualizan de inmediato todos los equipos de ese tipo.
        </p>
        <Lectura estado={vidas}>
          {(v) => (
            <div className="tabla-envoltura">
              <table className="tabla tabla-vida-util">
                <thead>
                  <tr>
                    <th>Tipo de equipo</th>
                    <th className="derecha">Equipos</th>
                    <th>Vida útil (años)</th>
                  </tr>
                </thead>
                <tbody>
                  {v.datos.map((t) => (
                    <FilaVidaUtil key={t.tipo} t={t} alGuardar={vidas.recargar} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Lectura>
      </Seccion>
    </Pagina>
  );
}

function FilaVidaUtil({ t, alGuardar }: { t: VidaUtilTipo; alGuardar: () => void }) {
  const [valor, setValor] = useState(t.anios == null ? '' : String(t.anios).replace('.', ','));
  const [hecho, setHecho] = useState(false);
  const f = useFormulario();
  const sugerida = VIDA_UTIL_SUGERIDA[t.tipo];
  const n = aNumero(valor);
  const cambio = !Number.isNaN(n) && n !== t.anios;

  const guardar = async (ev: FormEvent) => {
    ev.preventDefault();
    setHecho(false);
    if (Number.isNaN(n) || n < VIDA_UTIL_MINIMA || n > VIDA_UTIL_MAXIMA) {
      f.limpiar();
      f.fijarError('anios', `Escriba un número de ${cantidad(VIDA_UTIL_MINIMA)} a ${VIDA_UTIL_MAXIMA} años`);
      return;
    }
    const r = await f.ejecutar(() => pedir('PUT', '/configuracion/vida-util', { tipo: t.tipo, anios: n }));
    if (r) {
      setHecho(true);
      alGuardar();
    }
  };

  return (
    <tr>
      <td>
        {t.tipoNombre}
        <span className="secundaria">Sugerida: {cantidad(sugerida)} años</span>
      </td>
      <td className="derecha num">
        {cantidad(t.equipos)}
        {t.conVidaPropia > 0 ? <span className="secundaria">{cantidad(t.conVidaPropia)} con vida útil propia</span> : null}
      </td>
      <td>
        <form className="vida-util-form" onSubmit={guardar} noValidate>
          <input
            aria-label={`Vida útil en años de ${t.tipoNombre}`}
            inputMode="decimal"
            value={valor}
            onChange={(e) => {
              setValor(e.target.value);
              setHecho(false);
            }}
            aria-invalid={Boolean(f.errorDe('anios'))}
          />
          <Boton tipo="submit" variante="secundario" pequeno cargando={f.enviando} disabled={!cambio}>
            Guardar
          </Boton>
          {hecho ? <span className="texto-exito">Guardado</span> : null}
        </form>
        {f.errorDe('anios') || f.mensaje ? <Aviso tipo="error">{f.errorDe('anios') ?? f.mensaje}</Aviso> : null}
      </td>
    </tr>
  );
}
