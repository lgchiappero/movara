-- Envíos 1 y 2 — CORRIDA EN SECO (solo lectura). 2026-12-21.
-- Correr DESPUÉS de 20261221_envios_codigo_estado.sql y ANTES de
-- 20261221_envios_datos_aplicar.sql. Una sola sentencia SELECT: no escribe nada.
--
-- Columnas: orden | seccion | detalle
--   0_CHEQUEOS → todos tienen que decir "OK". Si alguno dice "REVISAR", el
--                SQL que aplica se frena solo en ese punto.
--   1_ENVIOS   → todos los envíos que hay hoy (para ver que no falte ni sobre ninguno).
--   2_UNIDADES → las unidades que se mueven y a qué envío quedan, y las
--                2056/2357: si ya existen se reutilizan; si no, dice que se crean.

WITH
env1 AS (SELECT * FROM envios WHERE "numeroPI" ILIKE '%26081301%' OR "numeroBL" ILIKE '%SZFC26100517%'),
env2 AS (SELECT * FROM envios WHERE btrim("numeroPI") = '26103001'),
u1 AS (SELECT * FROM unidades WHERE "numeroUnidad" IN ('MOV-UNIDAD-2026-002', 'MOV-UNIDAD-2026-003')),
u2 AS (SELECT * FROM unidades WHERE btrim("numeroFabrica") IN ('2056', '2357')),
cli AS (SELECT "clienteId" FROM unidades WHERE "numeroUnidad" = 'MOV-UNIDAD-2026-002'),
chequeos(orden, ok, detalle) AS (
  VALUES
    (1, (SELECT count(*) FROM env1) = 1, 'envío 1 (PI 26081301 / BL SZFC26100517) encontrado = ' || (SELECT count(*) FROM env1) || ' (esperado 1)'),
    (2, (SELECT count(*) FROM env2) <= 1, 'envíos con PI 26103001 = ' || (SELECT count(*) FROM env2) || ' (0: se crea · 1: se reutiliza)'),
    (3, (SELECT count(*) FROM u1) = 2, 'unidades 002 y 003 encontradas = ' || (SELECT count(*) FROM u1) || ' (esperado 2)'),
    (4, (SELECT count(*) FROM u2) = (SELECT count(DISTINCT btrim("numeroFabrica")) FROM u2),
        'unidades con Nº de fábrica 2056 y 2357 ya cargadas = ' || (SELECT count(*) FROM u2) || ' (0, 1 o 2, sin repetidas: las que falten se dan de alta)'),
    (5, NOT EXISTS (SELECT 1 FROM u1 JOIN u2 USING (id)), '002/003 y 2056/2357 son unidades distintas'),
    (8, (SELECT count(*) FROM cli) = 1, 'cliente para el alta (el de la unidad 002, stock propio) encontrado = ' || (SELECT count(*) FROM cli) || ' (esperado 1)'),
    (6, NOT EXISTS (SELECT 1 FROM envios WHERE codigo IN ('ENV-001', 'ENV-002') AND id NOT IN (SELECT id FROM env1 UNION SELECT id FROM env2)),
        'los códigos ENV-001 y ENV-002 están libres'),
    (7, NOT EXISTS (SELECT 1 FROM unidades WHERE "envioId" IN (SELECT id FROM env1) AND id NOT IN (SELECT id FROM u1)),
        'el envío 1 no tiene otras unidades además de 002 y 003 = ' ||
        coalesce((SELECT string_agg(coalesce("numeroUnidad", id), ', ') FROM unidades WHERE "envioId" IN (SELECT id FROM env1) AND id NOT IN (SELECT id FROM u1)), 'ninguna'))
)
SELECT '0_CHEQUEOS' AS seccion, orden, CASE WHEN ok THEN 'OK' ELSE 'REVISAR' END || ' · ' || detalle AS detalle FROM chequeos
UNION ALL
SELECT '1_ENVIOS', row_number() OVER (ORDER BY e."createdAt")::int,
  coalesce(e.codigo, '(sin código)') || ' · PI ' || coalesce(e."numeroPI", '—') || ' · BL ' || coalesce(e."numeroBL", '—')
  || ' · contenedor ' || coalesce(e."numeroContenedor", '—') || ' · estado ' || e.estado
  || ' · unidades: ' || coalesce((SELECT string_agg(coalesce(u."numeroUnidad", u.id), ', ' ORDER BY u."numeroUnidad") FROM unidades u WHERE u."envioId" = e.id), 'ninguna')
  || CASE WHEN e.id IN (SELECT id FROM env1) THEN '  ← pasa a ENV-001' WHEN e.id IN (SELECT id FROM env2) THEN '  ← pasa a ENV-002' ELSE '' END
FROM envios e
UNION ALL
SELECT '2_UNIDADES', row_number() OVER (ORDER BY u."numeroUnidad")::int,
  coalesce(u."numeroUnidad", u.id) || ' · Nº fábrica ' || coalesce(u."numeroFabrica", '—') || ' · color ' || coalesce(u.color, '—')
  || ' · hoy en ' || coalesce((SELECT coalesce(e.codigo, e."numeroPI", e.id) FROM envios e WHERE e.id = u."envioId"), 'ningún envío')
  || ' → queda en ' || CASE WHEN u.id IN (SELECT id FROM u1) THEN 'ENV-001' ELSE 'ENV-002' END
FROM unidades u WHERE u.id IN (SELECT id FROM u1 UNION SELECT id FROM u2)
UNION ALL
SELECT '2_UNIDADES', 100 + row_number() OVER (ORDER BY f.nro)::int,
  'Nº fábrica ' || f.nro || ' · no existe → se da de alta (Flex 38, terminada en fábrica, stock, disponible) en ENV-002'
FROM (VALUES ('2056'), ('2357')) AS f(nro)
WHERE NOT EXISTS (SELECT 1 FROM u2 WHERE btrim(u2."numeroFabrica") = f.nro)
ORDER BY 1, 2;
