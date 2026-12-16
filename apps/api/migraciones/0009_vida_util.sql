-- Fecha de fabricación, vida útil y valor actual de los equipos.
--
-- La vida útil de cada equipo es la suya propia o, si no tiene, la de su tipo
-- (tabla vida_util_tipos, editable por el administrador). Cuenta desde la
-- fecha de fabricación; si no se conoce, desde la compra y, si tampoco, desde
-- el ingreso al sistema. El valor actual es una estimación por depreciación
-- en línea recta sobre el valor pagado.

ALTER TABLE equipos ADD COLUMN fecha_fabricacion date;
ALTER TABLE equipos ADD COLUMN vida_util_anios numeric(4,1)
  CHECK (vida_util_anios IS NULL OR (vida_util_anios >= 0.5 AND vida_util_anios <= 60));

CREATE TABLE vida_util_tipos (
  tipo           text PRIMARY KEY,
  anios          numeric(4,1) NOT NULL CHECK (anios >= 0.5 AND anios <= 60),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

-- Valores sugeridos; el administrador los ajusta en Configuración.
INSERT INTO vida_util_tipos (tipo, anios) VALUES
  ('PANEL_SOLAR', 25),
  ('BATERIA_GEL', 5),
  ('BATERIA_LITIO', 10),
  ('INVERSOR', 10),
  ('MEDIDOR', 15),
  ('CONTROLADOR', 10);

-- Vida útil y valor actual de cada equipo, calculados al consultar (con la
-- fecha de hoy en Colombia, UTC−5). El panel y los totales leen de aquí.
CREATE VIEW equipos_vida AS
SELECT
  e.id AS equipo_id,
  b.vida AS vida_util_anios,
  (e.vida_util_anios IS NULL) AS vida_util_del_tipo,
  b.inicio,
  CASE WHEN e.fecha_fabricacion IS NOT NULL THEN 'FABRICACION'
       WHEN c.fecha_compra IS NOT NULL THEN 'COMPRA'
       ELSE 'INGRESO' END AS inicio_desde,
  f.fin,
  CASE WHEN f.fin IS NULL THEN NULL
       WHEN f.fin <= h.hoy THEN 'CUMPLIDA'
       WHEN f.fin - h.hoy <= 365 THEN 'PROXIMA'
       ELSE 'VIGENTE' END AS estado_vida,
  CASE WHEN f.fin IS NULL THEN NULL ELSE f.fin - h.hoy END AS dias_restantes,
  CASE WHEN e.valor_pagado IS NULL OR f.fin IS NULL THEN NULL
       ELSE round(e.valor_pagado * (1 - least(1, greatest(0, (h.hoy - b.inicio)::numeric / greatest(1, f.fin - b.inicio)))))
  END AS valor_actual
FROM equipos e
LEFT JOIN compras c ON c.id = e.compra_id
LEFT JOIN vida_util_tipos v ON v.tipo = e.tipo
CROSS JOIN LATERAL (
  SELECT coalesce(e.vida_util_anios, v.anios) AS vida,
         coalesce(e.fecha_fabricacion, c.fecha_compra, e.fecha_ingreso) AS inicio
) b
CROSS JOIN LATERAL (
  SELECT CASE WHEN b.vida IS NULL THEN NULL
              ELSE (b.inicio + make_interval(months => round(b.vida * 12)::int))::date END AS fin
) f
CROSS JOIN (SELECT ((now() AT TIME ZONE 'UTC') - interval '5 hours')::date AS hoy) h;
