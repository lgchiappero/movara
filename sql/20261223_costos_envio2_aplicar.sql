-- ENV-002: costos, pagos y documentos — APLICAR. 2026-12-23.
-- Correr DESPUÉS de 20261223_costos_pagos_documentos.sql (estructura) y de
-- revisar 20261223_costos_envio2_en_seco.sql (todos los chequeos en "OK").
--
-- Qué hace (todo sobre el envío con PI 26103001 y sus casas 2056 y 2357):
--   1. Datos del envío: naviera MSC, destino Zárate, depósito fiscal Cruma,
--      70 días de tránsito, 16 días libres de contenedor, ETA estimada
--      19/03/2027 (salida 08/01 + 70 días) si no tiene, y en notas la salida
--      prevista "05/01 u 08/01/2027". Solo completa lo que está vacío.
--   2. Casas 2056 y 2357: piso SPC del configurador (spc-8915 y spc-8912) y
--      el extra "piso-spc", si todavía no tienen materiales cargados. Con eso
--      el precio de lista es Flex 38 (26.000) + Piso SPC 4 mm (390) = 26.390.
--   3. Líneas de costo del envío:
--      PI Heshi 26103001 (real; se paga con el plan 30/70, sin pago propio):
--        FOB 2056 USD 7.000 y FOB 2357 USD 7.000 (cada uno a su casa),
--        traslado a puerto USD 800 (mitad y mitad), piso SPC USD 200 por casa.
--      Cotización Gemmia CMI-0042 Rev. 1 del 21/12/2026 (cotizado, sin pago
--      todavía): flete marítimo MSC Tianjin–Zárate USD 7.700 (exento de IVA),
--      agencia marítima 900, terminal Zárate 1.400, depósito fiscal Cruma
--      1.200, honorarios despachante 580, seguro 0,45 % del CIF (15.200 +
--      7.700) = 103,05 (mínimo 60), flete interno Cruma–Sunchales ARS
--      2.800.000 (sin grúa). Cada servicio con su IVA 21 % en una línea
--      aparte, recuperable. Todo en partes iguales entre las dos casas.
--      Los tributos de importación (derecho 12,6 %, tasa estadística, IVA,
--      percepciones) NO se cargan: la app los estima con los parámetros,
--      según el FOB.
--   4. Pago del envío a Heshi: plan USD 15.200 con dos cuotas, las dos
--      pagadas: depósito 30 % USD 4.560 (Alibaba Trade Assurance) y saldo
--      70 % USD 10.640 el 22/12/2026.
--   5. Documentos de origen: si ya subiste la PI (tipo "PI") o la cotización
--      de Gemmia (tipo "Cotización") en el envío, las vincula a sus líneas.
--      Si no, las líneas quedan sin documento: subilos desde el envío y
--      volvé a correr este archivo (no duplica nada; solo vincula).
-- Volver a correrlo no duplica nada: cada línea, el plan y sus pagos se
-- buscan por su descripción y se crean solo si no existen.
-- Qué NO hace: no borra ni pisa nada cargado a mano.
-- Si cualquier chequeo falla, se frena (RAISE EXCEPTION) y no aplica nada.
--
-- Fecha del depósito 30 %: no la tenemos; queda la de la PI (30/10/2026).
-- Cambiala acá abajo (fecha_deposito) o después desde el pago, en la app.
--
-- Cómo correrlo: Supabase → SQL Editor → pegar todo → Run.

BEGIN;

DO $$
DECLARE
  fecha_deposito timestamp := '2026-10-30';  -- ← fecha del depósito 30 % (editable)
  fecha_saldo    timestamp := '2026-12-22';
  fecha_pi       timestamp := '2026-10-30';
  fecha_gemmia   timestamp := '2026-12-21';
  quien text := 'carga inicial ENV-002 (SQL)';
  env text;
  u2056 text;
  u2357 text;
  tc double precision;
  doc_pi text;
  doc_cot text;
  n int;
  l record;
  costo text;
  mitad double precision;
  plan text;
  q_dep text;
  q_saldo text;
  seguro double precision := greatest(60, round((0.0045 * (15200 + 7700))::numeric, 2)::double precision);
BEGIN
  -- Chequeos
  SELECT count(*) INTO n FROM envios WHERE btrim("numeroPI") = '26103001';
  IF n <> 1 THEN RAISE EXCEPTION 'Se esperaba 1 envío con PI 26103001 y hay %', n; END IF;
  SELECT id INTO env FROM envios WHERE btrim("numeroPI") = '26103001';

  SELECT count(*) INTO n FROM unidades WHERE "envioId" = env;
  IF n <> 2 THEN RAISE EXCEPTION 'El envío PI 26103001 tiene % unidades (esperado 2: 2056 y 2357)', n; END IF;
  SELECT count(*) INTO n FROM unidades WHERE "envioId" = env AND btrim("numeroFabrica") IN ('2056', '2357');
  IF n <> 2 THEN RAISE EXCEPTION 'Las unidades del envío no son 2056 y 2357'; END IF;
  SELECT id INTO u2056 FROM unidades WHERE "envioId" = env AND btrim("numeroFabrica") = '2056';
  SELECT id INTO u2357 FROM unidades WHERE "envioId" = env AND btrim("numeroFabrica") = '2357';

  SELECT "tipoCambioReferencia" INTO tc FROM parametros_costos WHERE id = 'unico';
  IF tc IS NULL OR tc <= 0 THEN RAISE EXCEPTION 'Falta la fila de parametros_costos (corré antes 20261223_costos_pagos_documentos.sql)'; END IF;

  SELECT count(*) INTO n FROM acuerdos_pago WHERE "envioId" = env AND descripcion <> 'PI Heshi 26103001';
  IF n > 0 THEN RAISE EXCEPTION 'El envío ya tiene % plan(es) de pago cargados a mano: revisalos antes (este archivo no los toca)', n; END IF;

  -- Documentos de origen (si ya están subidos)
  SELECT id INTO doc_pi FROM documentos_envio
  WHERE "envioId" = env AND ("tipoDocumento" = 'pi' OR nombre ILIKE '%26103001%') ORDER BY ("tipoDocumento" = 'pi') DESC, "createdAt" LIMIT 1;
  SELECT id INTO doc_cot FROM documentos_envio
  WHERE "envioId" = env AND ("tipoDocumento" = 'cotizacion' OR nombre ILIKE '%CMI-0042%' OR nombre ILIKE '%gemmia%') ORDER BY ("tipoDocumento" = 'cotizacion') DESC, "createdAt" LIMIT 1;

  -- 1. Datos del envío (solo lo vacío)
  UPDATE envios SET
    naviera = coalesce(naviera, 'MSC'),
    "puertoDestino" = coalesce("puertoDestino", 'Zárate'),
    "depositoFiscal" = coalesce("depositoFiscal", 'Cruma'),
    "diasTransito" = coalesce("diasTransito", 70),
    "diasLibres" = coalesce("diasLibres", 16),
    "fechaArriboEstimado" = coalesce("fechaArriboEstimado", '2027-03-19'::timestamp),
    notas = CASE
      WHEN coalesce(notas, '') ILIKE '%Salida prevista%' THEN notas
      ELSE concat_ws(E'\n', nullif(notas, ''), 'Salida prevista 05/01 u 08/01/2027 (MSC, Tianjin–Zárate, ~70 días). ETA estimada con la salida del 08/01.')
    END,
    "updatedAt" = now()
  WHERE id = env;

  -- 2. Piso SPC de cada casa (si no tiene materiales)
  UPDATE unidades SET
    materiales = jsonb_build_object('piso', CASE WHEN id = u2056 THEN 'spc-8915' ELSE 'spc-8912' END),
    upgrades = CASE WHEN 'piso-spc' = ANY(coalesce(upgrades, ARRAY[]::text[])) THEN upgrades ELSE array_append(coalesce(upgrades, ARRAY[]::text[]), 'piso-spc') END,
    "updatedAt" = now()
  WHERE id IN (u2056, u2357) AND (materiales IS NULL OR materiales = '{}'::jsonb);

  -- 3. Líneas de costo. reparto: '2056' / '2357' = todo a esa casa; 'iguales' = mitad y mitad.
  FOR l IN
    SELECT * FROM (VALUES
      -- descripción (única), tipo, concepto, recuperable, certeza, moneda, importe, fecha, documento, reparto
      ('PI 26103001 · FOB casa 2056', 'fob_mercaderia', 'otro', false, 'real', 'USD', 7000::double precision, fecha_pi, 'pi', '2056'),
      ('PI 26103001 · FOB casa 2357', 'fob_mercaderia', 'otro', false, 'real', 'USD', 7000, fecha_pi, 'pi', '2357'),
      ('PI 26103001 · Traslado a puerto', 'flete_fabrica_puerto', 'otro', false, 'real', 'USD', 800, fecha_pi, 'pi', 'iguales'),
      ('PI 26103001 · Piso SPC casa 2056', 'extras_fabrica', 'otro', false, 'real', 'USD', 200, fecha_pi, 'pi', '2056'),
      ('PI 26103001 · Piso SPC casa 2357', 'extras_fabrica', 'otro', false, 'real', 'USD', 200, fecha_pi, 'pi', '2357'),
      ('Gemmia CMI-0042 · Flete marítimo MSC Tianjin–Zárate (exento de IVA)', 'flete_maritimo', 'flete', false, 'cotizado', 'USD', 7700, fecha_gemmia, 'cot', 'iguales'),
      ('Gemmia CMI-0042 · Seguro 0,45 % del CIF (mín. USD 60)', 'seguro', 'seguro', false, 'cotizado', 'USD', seguro, fecha_gemmia, 'cot', 'iguales'),
      ('Gemmia CMI-0042 · IVA 21 % del seguro', 'iva_servicios', 'otro', true, 'cotizado', 'USD', round((seguro * 0.21)::numeric, 2)::double precision, fecha_gemmia, 'cot', 'iguales'),
      ('Gemmia CMI-0042 · Agencia marítima', 'agencia_maritima', 'otro', false, 'cotizado', 'USD', 900, fecha_gemmia, 'cot', 'iguales'),
      ('Gemmia CMI-0042 · IVA 21 % agencia marítima', 'iva_servicios', 'otro', true, 'cotizado', 'USD', 189, fecha_gemmia, 'cot', 'iguales'),
      ('Gemmia CMI-0042 · Terminal Zárate', 'terminal_puerto', 'portuarios', false, 'cotizado', 'USD', 1400, fecha_gemmia, 'cot', 'iguales'),
      ('Gemmia CMI-0042 · IVA 21 % terminal', 'iva_servicios', 'otro', true, 'cotizado', 'USD', 294, fecha_gemmia, 'cot', 'iguales'),
      ('Gemmia CMI-0042 · Depósito fiscal Cruma', 'deposito_fiscal', 'otro', false, 'cotizado', 'USD', 1200, fecha_gemmia, 'cot', 'iguales'),
      ('Gemmia CMI-0042 · IVA 21 % depósito fiscal', 'iva_servicios', 'otro', true, 'cotizado', 'USD', 252, fecha_gemmia, 'cot', 'iguales'),
      ('Gemmia CMI-0042 · Honorarios despachante', 'despacho_honorarios', 'despachante', false, 'cotizado', 'USD', 580, fecha_gemmia, 'cot', 'iguales'),
      ('Gemmia CMI-0042 · IVA 21 % honorarios', 'iva_servicios', 'otro', true, 'cotizado', 'USD', 121.8, fecha_gemmia, 'cot', 'iguales'),
      ('Gemmia CMI-0042 · Flete interno Cruma–Sunchales (sin grúa)', 'flete_interno', 'otro', false, 'cotizado', 'ARS', 2800000, fecha_gemmia, 'cot', 'iguales'),
      ('Gemmia CMI-0042 · IVA 21 % flete interno', 'iva_servicios', 'otro', true, 'cotizado', 'ARS', 588000, fecha_gemmia, 'cot', 'iguales')
    ) AS t(descripcion, tipo, concepto, recuperable, certeza, moneda, importe, fecha, doc, reparto)
  LOOP
    SELECT id INTO costo FROM costos_logistica WHERE "envioId" = env AND descripcion = l.descripcion;
    IF costo IS NULL THEN
      costo := 'cos' || replace(gen_random_uuid()::text, '-', '');
      INSERT INTO costos_logistica (id, "createdAt", "updatedAt", "envioId", concepto, tipo, recuperable, certeza, descripcion,
        moneda, importe, "tipoCambio", "importeUSD", "documentoId", fecha, estado, notas, prorrateado, "registradoPor")
      VALUES (costo, now(), now(), env, l.concepto, l.tipo, l.recuperable, l.certeza, l.descripcion,
        l.moneda, l.importe, NULL,
        CASE WHEN l.moneda = 'USD' THEN l.importe ELSE round((l.importe / tc)::numeric, 2)::double precision END,
        CASE l.doc WHEN 'pi' THEN doc_pi ELSE doc_cot END,
        l.fecha, 'no_aplica',
        CASE WHEN l.doc = 'pi' THEN 'Se paga con el plan "PI Heshi 26103001" (30/70).' ELSE 'Cotizado: todavía sin pago.' END
          || CASE WHEN l.moneda = 'ARS' THEN ' En USD con el TC de referencia de los parámetros (' || tc || ').' ELSE '' END,
        true, quien);
      IF l.reparto = 'iguales' THEN
        mitad := round((l.importe / 2)::numeric, 2)::double precision;
        INSERT INTO prorrateos_logistica (id, "createdAt", "costoId", "unidadId", importe) VALUES
          ('pro' || replace(gen_random_uuid()::text, '-', ''), now(), costo, u2056, mitad),
          ('pro' || replace(gen_random_uuid()::text, '-', ''), now(), costo, u2357, l.importe - mitad);
      ELSE
        INSERT INTO prorrateos_logistica (id, "createdAt", "costoId", "unidadId", importe) VALUES
          ('pro' || replace(gen_random_uuid()::text, '-', ''), now(), costo, CASE l.reparto WHEN '2056' THEN u2056 ELSE u2357 END, l.importe);
      END IF;
    ELSE
      -- Ya existía: solo le vincula el documento si le falta.
      UPDATE costos_logistica SET "documentoId" = CASE l.doc WHEN 'pi' THEN doc_pi ELSE doc_cot END, "updatedAt" = now()
      WHERE id = costo AND "documentoId" IS NULL AND (CASE l.doc WHEN 'pi' THEN doc_pi ELSE doc_cot END) IS NOT NULL;
    END IF;
    costo := NULL;
  END LOOP;

  -- 4. Plan de pago del envío a Heshi (30/70, las dos cuotas pagadas)
  SELECT id INTO plan FROM acuerdos_pago WHERE "envioId" = env AND descripcion = 'PI Heshi 26103001';
  IF plan IS NULL THEN
    plan := 'acu' || replace(gen_random_uuid()::text, '-', '');
    INSERT INTO acuerdos_pago (id, "createdAt", "updatedAt", "unidadId", "envioId", tipo, concepto, descripcion, contraparte, moneda, "totalAcordado", notas, "registradoPor")
    VALUES (plan, now(), now(), NULL, env, 'pago', 'fabrica', 'PI Heshi 26103001', 'Heshi', 'USD', 15200,
      'FOB 2056 y 2357 (7.000 c/u) + traslado a puerto 800 + piso SPC 400.', quien);
    q_dep := 'cuo' || replace(gen_random_uuid()::text, '-', '');
    q_saldo := 'cuo' || replace(gen_random_uuid()::text, '-', '');
    INSERT INTO cuotas (id, "createdAt", "acuerdoId", descripcion, importe, vencimiento, estado) VALUES
      (q_dep, now(), plan, 'Depósito 30%', 4560, fecha_deposito, 'pagado'),
      (q_saldo, now(), plan, 'Saldo 70%', 10640, fecha_saldo, 'pagado');
    INSERT INTO movimientos (id, "createdAt", "acuerdoId", "cuotaId", fecha, importe, modalidad, notas, "registradoPor") VALUES
      ('mov' || replace(gen_random_uuid()::text, '-', ''), now(), plan, q_dep, fecha_deposito, 4560, 'otro', 'Depósito 30 % por Alibaba Trade Assurance', quien),
      ('mov' || replace(gen_random_uuid()::text, '-', ''), now(), plan, q_saldo, fecha_saldo, 10640, 'otro', 'Saldo 70 %', quien);
  END IF;

  -- 5. Verificación final
  SELECT count(*) INTO n FROM costos_logistica WHERE "envioId" = env AND "registradoPor" = quien;
  IF n <> 18 THEN RAISE EXCEPTION 'Se esperaban 18 líneas de la carga inicial y hay %', n; END IF;
  IF (SELECT sum(m.importe) FROM movimientos m WHERE m."acuerdoId" = plan) <> 15200 THEN
    RAISE EXCEPTION 'Los pagos del plan no suman 15.200';
  END IF;
  IF EXISTS (SELECT 1 FROM costos_logistica c WHERE c."envioId" = env AND c.prorrateado
             AND abs(c.importe - (SELECT sum(p.importe) FROM prorrateos_logistica p WHERE p."costoId" = c.id)) > 0.001) THEN
    RAISE EXCEPTION 'Algún reparto entre las casas no suma el importe de su línea';
  END IF;

  RAISE NOTICE 'Listo. Documento PI: %. Cotización Gemmia: %.',
    CASE WHEN doc_pi IS NULL THEN 'no subido (subilo y volvé a correr)' ELSE 'vinculado' END,
    CASE WHEN doc_cot IS NULL THEN 'no subida (subila y volvé a correr)' ELSE 'vinculada' END;
END $$;

COMMIT;

-- Resultado (para mirar después de aplicar):
SELECT c.descripcion, c.tipo, c.certeza, c.recuperable, c.moneda, c.importe, round(c."importeUSD"::numeric, 2) AS usd, c.estado,
  coalesce(d.nombre, '— sin documento —') AS documento
FROM costos_logistica c JOIN envios e ON e.id = c."envioId" LEFT JOIN documentos_envio d ON d.id = c."documentoId"
WHERE btrim(e."numeroPI") = '26103001' ORDER BY c.descripcion;

SELECT a.descripcion, a."totalAcordado", (SELECT sum(m.importe) FROM movimientos m WHERE m."acuerdoId" = a.id) AS pagado,
  string_agg(q.descripcion || ' ' || q.importe || ' (' || q.estado || ', ' || to_char(q.vencimiento, 'DD/MM/YYYY') || ')', ' · ' ORDER BY q.vencimiento) AS cuotas
FROM acuerdos_pago a JOIN envios e ON e.id = a."envioId" LEFT JOIN cuotas q ON q."acuerdoId" = a.id
WHERE btrim(e."numeroPI") = '26103001' GROUP BY a.id;
