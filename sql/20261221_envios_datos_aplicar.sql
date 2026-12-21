-- Envíos 1 y 2 — APLICAR. 2026-12-21.
-- Correr DESPUÉS de 20261221_envios_codigo_estado.sql y de revisar
-- 20261221_envios_datos_en_seco.sql (todos los chequeos en "OK").
--
-- Qué hace:
--   1. Envío 1 (PI 26081301 / BL SZFC26100517, ya existe): le pone el
--      código ENV-001 (si no tiene) y el estado según sus fechas (recibido si
--      tiene fecha de arribo, en_transito si tiene fecha de embarque).
--      Asocia las unidades MOV-UNIDAD-2026-002 y 003.
--   2. Envío 2: lo crea (o lo reutiliza si ya hay uno con PI 26103001) con
--      código ENV-002 · PI 26103001 · proveedor Heshi · 40HQ · origen Tianjin
--      · en_preparacion. BL, contenedor, fechas y costos quedan vacíos.
--      Asocia las unidades con Nº de fábrica 2056 y 2357.
--   3. Verifica al final: ENV-001 tiene solo 002 y 003, y ENV-002 solo
--      2056 y 2357.
-- Qué NO hace: no borra nada ni toca costos, documentos ni pagos.
-- Si cualquier chequeo falla, se frena (RAISE EXCEPTION) y no aplica nada.
--
-- Cómo correrlo: Supabase → SQL Editor → pegar todo → Run.

BEGIN;

DO $$
DECLARE
  env1 text;
  env2 text;
  n int;
  sobran text;
BEGIN
  -- Envío 1
  SELECT count(*) INTO n FROM envios WHERE "numeroPI" ILIKE '%26081301%' OR "numeroBL" ILIKE '%SZFC26100517%';
  IF n <> 1 THEN RAISE EXCEPTION 'Envío 1: se esperaba 1 envío con PI 26081301 / BL SZFC26100517 y hay %', n; END IF;
  SELECT id INTO env1 FROM envios WHERE "numeroPI" ILIKE '%26081301%' OR "numeroBL" ILIKE '%SZFC26100517%';

  SELECT count(*) INTO n FROM unidades WHERE "numeroUnidad" IN ('MOV-UNIDAD-2026-002', 'MOV-UNIDAD-2026-003');
  IF n <> 2 THEN RAISE EXCEPTION 'Unidades 002 y 003: se esperaban 2 y hay %', n; END IF;

  SELECT count(*) INTO n FROM unidades WHERE btrim("numeroFabrica") IN ('2056', '2357');
  IF n <> 2 OR (SELECT count(DISTINCT btrim("numeroFabrica")) FROM unidades WHERE btrim("numeroFabrica") IN ('2056', '2357')) <> 2 THEN
    RAISE EXCEPTION 'Unidades 2056 y 2357: se esperaba una de cada una (por Nº de fábrica) y hay %. ¿Ya están dadas de alta con su Nº de fábrica?', n;
  END IF;
  IF EXISTS (SELECT 1 FROM unidades WHERE "numeroUnidad" IN ('MOV-UNIDAD-2026-002', 'MOV-UNIDAD-2026-003') AND btrim("numeroFabrica") IN ('2056', '2357')) THEN
    RAISE EXCEPTION '002/003 y 2056/2357 tienen que ser unidades distintas';
  END IF;

  -- Envío 2: se reutiliza si ya existe uno con esa PI.
  SELECT count(*) INTO n FROM envios WHERE btrim("numeroPI") = '26103001';
  IF n > 1 THEN RAISE EXCEPTION 'Hay % envíos con PI 26103001 (esperado 0 o 1)', n; END IF;
  SELECT id INTO env2 FROM envios WHERE btrim("numeroPI") = '26103001';

  IF EXISTS (SELECT 1 FROM envios WHERE codigo IN ('ENV-001', 'ENV-002') AND id <> env1 AND id IS DISTINCT FROM env2) THEN
    RAISE EXCEPTION 'Los códigos ENV-001 o ENV-002 ya los usa otro envío';
  END IF;

  -- 1. Envío 1
  UPDATE envios SET
    codigo = coalesce(codigo, 'ENV-001'),
    estado = CASE WHEN "fechaArribo" IS NOT NULL THEN 'recibido' WHEN "fechaEmbarque" IS NOT NULL THEN 'en_transito' ELSE estado END,
    "updatedAt" = now()
  WHERE id = env1;
  UPDATE unidades SET "envioId" = env1, "updatedAt" = now()
  WHERE "numeroUnidad" IN ('MOV-UNIDAD-2026-002', 'MOV-UNIDAD-2026-003');

  -- 2. Envío 2
  IF env2 IS NULL THEN
    env2 := 'env' || replace(gen_random_uuid()::text, '-', '');
    INSERT INTO envios (id, "createdAt", "updatedAt", codigo, estado, proveedor, "numeroPI", "tipoContenedor", "puertoOrigen")
    VALUES (env2, now(), now(), 'ENV-002', 'en_preparacion', 'Heshi', '26103001', '40HQ', 'Tianjin');
  ELSE
    UPDATE envios SET
      codigo = coalesce(codigo, 'ENV-002'), proveedor = coalesce(proveedor, 'Heshi'),
      "tipoContenedor" = coalesce("tipoContenedor", '40HQ'), "puertoOrigen" = coalesce("puertoOrigen", 'Tianjin'),
      "updatedAt" = now()
    WHERE id = env2;
  END IF;
  UPDATE unidades SET "envioId" = env2, "updatedAt" = now() WHERE btrim("numeroFabrica") IN ('2056', '2357');

  -- 3. Verificación final
  SELECT string_agg(coalesce("numeroUnidad", id), ', ') INTO sobran FROM unidades
  WHERE "envioId" = env1 AND "numeroUnidad" NOT IN ('MOV-UNIDAD-2026-002', 'MOV-UNIDAD-2026-003');
  IF sobran IS NOT NULL THEN RAISE EXCEPTION 'ENV-001 tendría otras unidades además de 002 y 003: %', sobran; END IF;

  SELECT string_agg(coalesce("numeroUnidad", id), ', ') INTO sobran FROM unidades
  WHERE "envioId" = env2 AND coalesce(btrim("numeroFabrica"), '') NOT IN ('2056', '2357');
  IF sobran IS NOT NULL THEN RAISE EXCEPTION 'ENV-002 tendría otras unidades además de 2056 y 2357: %', sobran; END IF;

  RAISE NOTICE 'Listo: ENV-001 con 002 y 003; ENV-002 con 2056 y 2357.';
END $$;

COMMIT;

-- Resultado (para mirar después de aplicar):
SELECT e.codigo, e.estado, e."numeroPI", e."numeroBL", e."tipoContenedor", e."puertoOrigen",
  string_agg(coalesce(u."numeroUnidad", u.id) || coalesce(' (fábrica ' || u."numeroFabrica" || ')', ''), ', ' ORDER BY u."numeroUnidad") AS unidades
FROM envios e LEFT JOIN unidades u ON u."envioId" = e.id
WHERE e.codigo IN ('ENV-001', 'ENV-002')
GROUP BY e.id ORDER BY e.codigo;
