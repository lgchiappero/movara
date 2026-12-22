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
--      Ficha completa (solo si la ficha está vacía): modelo de fábrica HS-09,
--      colores de paneles y marcos, piso SPC 4 mm con su código (8915 / 8912),
--      cocina en L con colores a confirmar, baño, aberturas, aislación y
--      equipamiento. Lo que no tenemos (códigos de color de paneles y marcos,
--      cielorraso y paredes, color de carpintería, fotos) va en "a completar".
--   2b. Unidades 002 y 003 (ENV-001, showroom), solo si la ficha está vacía:
--      piso SPC 4 mm (las dos), el color que ya tengan cargado, y galería y
--      panel labrado si su texto actual lo dice (notas, color o configuración
--      vieja). Lo demás, "a completar". Las dos suman el extra "piso-spc".
--      El código de configuración y el buscador se recalculan solos al abrir
--      /admin/unidades.
--   3. Líneas de costo del envío:
--      PI Heshi 26103001 (real; se paga con el plan 30/70, sin pago propio):
--        (PI del 25/11/2026)
--        FOB 2056 USD 7.000 y FOB 2357 USD 7.000 (cada uno a su casa),
--        traslado a puerto USD 800 (mitad y mitad), piso SPC USD 200 por casa.
--      Cotización Gemmia CMI-0042 Rev. 1 del 21/12/2026 (cotizado, sin pago
--      todavía): flete marítimo MSC Tianjin–Zárate USD 7.700 (exento de IVA),
--      agencia marítima 900, terminal Zárate 1.400, depósito fiscal Cruma
--      1.200, honorarios despachante 580, seguro 0,45 % del CIF (15.200 +
--      7.700) = 103,05 (mínimo 60), flete interno Cruma–Sunchales ARS
--      2.800.000 (sin grúa), a USD con el BNA venta oficial 1.645 (cierre
--      del 17/12/2026) = USD 1.702,13. Cada servicio con su IVA 21 % en una línea
--      aparte, recuperable. Todo en partes iguales entre las dos casas.
--      Los tributos de importación (derecho 12,6 %, tasa estadística, IVA,
--      percepciones) NO se cargan: la app los estima con los parámetros,
--      según el FOB.
--   4. Pago del envío a Heshi: plan USD 15.200 con dos cuotas, las dos
--      pagadas: depósito 30 % USD 4.560 (Alibaba Trade Assurance), FECHA A
--      CONFIRMAR (la cuota queda sin fecha y el pago con la de la PI,
--      25/11/2026, marcado "a confirmar": editalo desde el envío y desmarcá
--      "Fecha a confirmar"), y saldo 70 % USD 10.640 el 22/12/2026.
--   5. Documentos de origen: si ya subiste la PI (tipo "PI") o la cotización
--      de Gemmia (tipo "Cotización") en el envío, las vincula a sus líneas.
--      Si no, las líneas quedan sin documento: subilos desde el envío y
--      volvé a correr este archivo (no duplica nada; solo vincula).
-- Volver a correrlo no duplica nada: cada línea, el plan y sus pagos se
-- buscan por su descripción y se crean solo si no existen.
-- Qué NO hace: no borra ni pisa nada cargado a mano.
-- Si cualquier chequeo falla, se frena (RAISE EXCEPTION) y no aplica nada.
--
-- Cómo correrlo: Supabase → SQL Editor → pegar todo → Run.

BEGIN;

DO $$
DECLARE
  fecha_saldo    timestamp := '2026-12-22';
  fecha_pi       timestamp := '2026-11-25';
  tc_bna double precision := 1645;  -- BNA venta oficial, cierre del 17/12/2026
  fecha_gemmia   timestamp := '2026-12-21';
  quien text := 'carga inicial ENV-002 (SQL)';
  env text;
  u2056 text;
  u2357 text;
  u002 text;
  u003 text;
  r record;
  texto text;
  ficha_nueva jsonb;
  a_completar jsonb;
  con_galeria int;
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

  -- 2a. Ficha de 2056 y 2357 (solo si está vacía: no pisa lo cargado a mano).
  FOR r IN
    SELECT * FROM (VALUES
      (u2056, 'Gris claro', 'Madera tono medio', '8915', 'Gris clara', 'Oscura', 'Vidriada con marco negro'),
      (u2357, 'Blanco', 'Madera clara', '8912', 'Beige', 'Clara', 'Con marco negro')
    ) AS f(id, paneles, piso_color, piso_codigo, muebles, mesada, puerta_bano)
  LOOP
    UPDATE unidades SET
      ficha = jsonb_build_object(
        'modeloFabrica', jsonb_build_object('valor', 'HS-09'),
        'exterior', jsonb_build_object('colorPaneles', jsonb_build_object('valor', r.paneles), 'colorMarcos', jsonb_build_object('valor', 'Negro')),
        'piso', jsonb_build_object('tipo', jsonb_build_object('valor', 'SPC 4 mm'), 'color', jsonb_build_object('valor', r.piso_color, 'codigo', r.piso_codigo)),
        'cocina', jsonb_build_object('forma', 'L',
          'colorMuebles', jsonb_build_object('valor', r.muebles, 'aConfirmar', true),
          'colorMesada', jsonb_build_object('valor', r.mesada, 'aConfirmar', true),
          'bacha', jsonb_build_object('valor', 'Acero inoxidable, agua fría y caliente')),
        'bano', jsonb_build_object('puerta', jsonb_build_object('valor', r.puerta_bano)),
        'aberturas', jsonb_build_object(
          'ventanas', jsonb_build_array(
            jsonb_build_object('cantidad', 8, 'anchoMm', 930, 'altoMm', 930),
            jsonb_build_object('cantidad', 1, 'anchoMm', 700, 'altoMm', 500, 'ubicacion', 'Baño')),
          'detalleVentanas', 'DVH con RPT y mosquitero',
          'puertaEntrada', jsonb_build_object('valor', 'Doble 1800x2300')),
        'aislacion', jsonb_build_object(
          'techo', jsonb_build_object('material', 'PU', 'espesorMm', 75),
          'paredes', jsonb_build_object('material', 'Lana de roca', 'espesorMm', 75),
          'tabiques', jsonb_build_object('material', 'PU', 'espesorMm', 50),
          'piso', jsonb_build_object('material', 'Fibrocemento 18 mm + SPC 4 mm')),
        'equipamiento', jsonb_build_object(
          'calefon', jsonb_build_object('valor', 'Eléctrico instantáneo'),
          'palancasHidraulicas', 4,
          'electrico', jsonb_build_object('valor', '220V 50Hz, enchufes Tipo I')),
        'aCompletar', jsonb_build_array('Códigos de color de paneles y marcos', 'Cielorraso y paredes interiores', 'Color de carpintería', 'Opción de amoblamiento del baño', 'Fotos de la unidad terminada'),
        'notas', 'PI 26103001 · terminada en fábrica 20/12/2026. Baño set estándar, con separación seca/húmeda.'
      ),
      "textoBusqueda" = '',
      "updatedAt" = now()
    WHERE id = r.id AND (ficha IS NULL OR ficha = '{}'::jsonb);
  END LOOP;

  -- 2b. Ficha de 002 y 003 (ENV-001, showroom), solo si está vacía.
  SELECT id INTO u002 FROM unidades WHERE "numeroUnidad" = 'MOV-UNIDAD-2026-002';
  SELECT id INTO u003 FROM unidades WHERE "numeroUnidad" = 'MOV-UNIDAD-2026-003';
  IF u002 IS NULL OR u003 IS NULL THEN RAISE EXCEPTION 'No encuentro las unidades MOV-UNIDAD-2026-002 y 003'; END IF;
  -- Galería y panel labrado: solo si el texto que ya tiene la unidad lo dice, y en una sola de las dos.
  SELECT count(*) INTO con_galeria FROM unidades
  WHERE id IN (u002, u003)
    AND lower(concat_ws(' ', notas, color, configuracion::text)) ~ '(galer|labrad)';
  FOR r IN SELECT id, color, lower(concat_ws(' ', notas, color, configuracion::text)) AS txt FROM unidades WHERE id IN (u002, u003) LOOP
    a_completar := jsonb_build_array('Modelo de fábrica', 'Colores de paneles y marcos (con código)', 'Código de color del piso SPC',
      'Cocina (forma y colores)', 'Baño', 'Aberturas', 'Aislación', 'Equipamiento', 'Fotos de la unidad terminada');
    ficha_nueva := jsonb_build_object('piso', jsonb_build_object('tipo', jsonb_build_object('valor', 'SPC 4 mm')));
    IF nullif(btrim(r.color), '') IS NOT NULL THEN
      ficha_nueva := ficha_nueva || jsonb_build_object('exterior', jsonb_build_object('colorPaneles', jsonb_build_object('valor', btrim(r.color))));
    END IF;
    IF con_galeria = 1 AND r.txt ~ '(galer|labrad)' THEN
      ficha_nueva := jsonb_set(ficha_nueva, '{exterior}', coalesce(ficha_nueva->'exterior', '{}'::jsonb) || '{"revestimiento": "panel_labrado"}'::jsonb);
      ficha_nueva := ficha_nueva || '{"extras": {"galeria": true}}'::jsonb;
    ELSE
      a_completar := a_completar || jsonb_build_array('Galería y panel labrado: confirmar si son de la 002 o de la 003');
    END IF;
    ficha_nueva := ficha_nueva || jsonb_build_object('aCompletar', a_completar, 'notas', 'Showroom (ENV-001). Ficha armada con lo cargado; completar el resto.');
    UPDATE unidades SET
      ficha = ficha_nueva,
      upgrades = CASE WHEN 'piso-spc' = ANY(coalesce(upgrades, ARRAY[]::text[])) THEN upgrades ELSE array_append(coalesce(upgrades, ARRAY[]::text[]), 'piso-spc') END,
      "textoBusqueda" = '',
      "updatedAt" = now()
    WHERE id = r.id AND (ficha IS NULL OR ficha = '{}'::jsonb);
  END LOOP;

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
        l.moneda, l.importe, CASE WHEN l.moneda = 'ARS' THEN tc_bna END,
        CASE WHEN l.moneda = 'USD' THEN l.importe ELSE round((l.importe / tc_bna)::numeric, 2)::double precision END,
        CASE l.doc WHEN 'pi' THEN doc_pi ELSE doc_cot END,
        l.fecha, 'no_aplica',
        CASE WHEN l.doc = 'pi' THEN 'Se paga con el plan "PI Heshi 26103001" (30/70).' ELSE 'Cotizado: todavía sin pago.' END
          || CASE WHEN l.moneda = 'ARS' THEN ' En USD con el BNA venta oficial 1.645 (cierre del 17/12/2026).' ELSE '' END,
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
      (q_dep, now(), plan, 'Depósito 30%', 4560, NULL, 'pagado'),
      (q_saldo, now(), plan, 'Saldo 70%', 10640, fecha_saldo, 'pagado');
    INSERT INTO movimientos (id, "createdAt", "acuerdoId", "cuotaId", fecha, importe, modalidad, notas, "registradoPor", "fechaAConfirmar") VALUES
      ('mov' || replace(gen_random_uuid()::text, '-', ''), now(), plan, q_dep, fecha_pi, 4560, 'otro',
        'Depósito 30 % por Alibaba Trade Assurance. Fecha a confirmar (provisoria: la de la PI, 25/11/2026).', quien, true),
      ('mov' || replace(gen_random_uuid()::text, '-', ''), now(), plan, q_saldo, fecha_saldo, 10640, 'otro', 'Saldo 70 %', quien, false);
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

  IF EXISTS (SELECT 1 FROM unidades WHERE id IN (u2056, u2357, u002, u003) AND (ficha IS NULL OR ficha = '{}'::jsonb)) THEN
    RAISE EXCEPTION 'Alguna de las fichas (2056, 2357, 002, 003) quedó vacía';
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

SELECT coalesce(btrim("numeroFabrica"), "numeroUnidad") AS casa, ficha->'modeloFabrica'->>'valor' AS modelo_fabrica,
  ficha->'exterior'->'colorPaneles'->>'valor' AS paneles, ficha->'piso'->'color'->>'codigo' AS piso_codigo,
  ficha->'cocina'->>'forma' AS cocina, ficha->'extras'->>'galeria' AS galeria, ficha->'exterior'->>'revestimiento' AS revestimiento,
  jsonb_array_length(coalesce(ficha->'aCompletar', '[]'::jsonb)) AS datos_a_completar, array_to_string(upgrades, ',') AS extras
FROM unidades WHERE btrim("numeroFabrica") IN ('2056', '2357') OR "numeroUnidad" IN ('MOV-UNIDAD-2026-002', 'MOV-UNIDAD-2026-003')
ORDER BY 1;
