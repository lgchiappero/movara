-- ENV-002: costos, pagos y documentos — EN SECO (solo lectura, no escribe nada).
-- Correr ANTES de 20261223_costos_envio2_aplicar.sql. Todas las filas tienen
-- que dar "OK" (las de documentos pueden dar "AVISO": se pueden subir
-- después y volver a correr el aplicar, que solo los vincula).
--
-- Columnas: chequeo | resultado | detalle

WITH env AS (SELECT * FROM envios WHERE btrim("numeroPI") = '26103001'),
uni AS (SELECT u.* FROM unidades u JOIN env ON u."envioId" = env.id)
SELECT * FROM (
  SELECT 1 AS orden, 'Un solo envío con PI 26103001' AS chequeo,
    CASE WHEN (SELECT count(*) FROM env) = 1 THEN 'OK' ELSE 'FALTA' END AS resultado,
    (SELECT count(*) FROM env)::text || ' envío(s) · código ' || coalesce((SELECT string_agg(coalesce(codigo, 'sin código'), ', ') FROM env), '—') AS detalle
  UNION ALL
  SELECT 2, 'Sus unidades son 2056 y 2357 (y solo esas)',
    CASE WHEN (SELECT count(*) FROM uni) = 2 AND (SELECT count(*) FROM uni WHERE btrim("numeroFabrica") IN ('2056', '2357')) = 2 THEN 'OK' ELSE 'FALTA' END,
    coalesce((SELECT string_agg(coalesce("numeroUnidad", id) || ' (fábrica ' || coalesce(btrim("numeroFabrica"), '—') || ', ' || coalesce(modelo, 'sin modelo') || ')', ', ') FROM uni), 'ninguna')
  UNION ALL
  SELECT 3, 'Las dos son Flex 38 (precio de lista base 26.000)',
    CASE WHEN (SELECT count(*) FROM uni WHERE modelo = 'Flex 38') = 2 THEN 'OK' ELSE 'FALTA' END,
    coalesce((SELECT string_agg(coalesce(modelo, 'sin modelo'), ', ') FROM uni), '—')
  UNION ALL
  SELECT 4, 'Parámetros de costos cargados (estructura 20261223 aplicada)',
    CASE WHEN EXISTS (SELECT 1 FROM parametros_costos WHERE id = 'unico' AND "tipoCambioReferencia" > 0) THEN 'OK' ELSE 'FALTA' END,
    coalesce((SELECT 'TC referencia ' || "tipoCambioReferencia" || ' · IVA venta ' || "ivaVenta" || ' · margen ' || "margenObjetivo" FROM parametros_costos WHERE id = 'unico'), 'sin fila')
  UNION ALL
  SELECT 5, 'Sin planes de pago del envío cargados a mano',
    CASE WHEN NOT EXISTS (SELECT 1 FROM acuerdos_pago a JOIN env ON a."envioId" = env.id WHERE a.descripcion <> 'PI Heshi 26103001') THEN 'OK' ELSE 'FALTA' END,
    (SELECT count(*) FROM acuerdos_pago a JOIN env ON a."envioId" = env.id)::text || ' plan(es) del envío (el de la carga inicial no cuenta)'
  UNION ALL
  SELECT 6, 'Líneas de costo que ya tiene el envío (se suman, no se pisan)',
    'OK',
    (SELECT count(*) FROM costos_logistica c JOIN env ON c."envioId" = env.id)::text || ' línea(s): '
      || coalesce((SELECT string_agg(coalesce(c.descripcion, c.concepto) || ' ' || c.moneda || ' ' || c.importe, ' · ') FROM costos_logistica c JOIN env ON c."envioId" = env.id), 'ninguna')
  UNION ALL
  SELECT 7, 'Planes de cobro/pago de las casas (no se tocan)',
    'OK',
    (SELECT count(*) FROM acuerdos_pago a JOIN uni ON a."unidadId" = uni.id)::text || ' plan(es) de las unidades 2056/2357'
  UNION ALL
  SELECT 8, 'Materiales de las casas (si están vacíos se carga el piso SPC)',
    'OK',
    coalesce((SELECT string_agg(btrim("numeroFabrica") || ': ' || coalesce(materiales::text, 'vacío') || ' / upgrades ' || coalesce(array_to_string(upgrades, ','), '—'), ' · ') FROM uni), '—')
  UNION ALL
  SELECT 9, 'Documento PI subido en el envío',
    CASE WHEN EXISTS (SELECT 1 FROM documentos_envio d JOIN env ON d."envioId" = env.id WHERE d."tipoDocumento" = 'pi' OR d.nombre ILIKE '%26103001%') THEN 'OK' ELSE 'AVISO' END,
    coalesce((SELECT string_agg(d.nombre, ', ') FROM documentos_envio d JOIN env ON d."envioId" = env.id WHERE d."tipoDocumento" = 'pi' OR d.nombre ILIKE '%26103001%'), 'no está: las líneas de la PI quedan sin documento hasta que lo subas')
  UNION ALL
  SELECT 10, 'Cotización Gemmia CMI-0042 subida en el envío',
    CASE WHEN EXISTS (SELECT 1 FROM documentos_envio d JOIN env ON d."envioId" = env.id WHERE d."tipoDocumento" = 'cotizacion' OR d.nombre ILIKE '%CMI-0042%' OR d.nombre ILIKE '%gemmia%') THEN 'OK' ELSE 'AVISO' END,
    coalesce((SELECT string_agg(d.nombre, ', ') FROM documentos_envio d JOIN env ON d."envioId" = env.id WHERE d."tipoDocumento" = 'cotizacion' OR d.nombre ILIKE '%CMI-0042%' OR d.nombre ILIKE '%gemmia%'), 'no está: las líneas de Gemmia quedan sin documento hasta que la subas')
  UNION ALL
  SELECT 11, 'Datos de envío que ya tiene (solo se completa lo vacío)',
    'OK',
    coalesce((SELECT 'naviera ' || coalesce(naviera, '—') || ' · destino ' || coalesce("puertoDestino", '—') || ' · depósito ' || coalesce("depositoFiscal", '—')
      || ' · ETA ' || coalesce(to_char("fechaArriboEstimado", 'DD/MM/YYYY'), '—') FROM env), '—')
  UNION ALL
  SELECT 12, 'Fichas de 2056 y 2357 (se cargan solo si están vacías)',
    'OK',
    coalesce((SELECT string_agg(btrim("numeroFabrica") || ': ' || CASE WHEN ficha IS NULL OR ficha = '{}'::jsonb THEN 'vacía → se carga' ELSE 'ya tiene datos → no se toca' END, ' · ') FROM uni), '—')
  UNION ALL
  SELECT 13, 'Unidades 002 y 003 existen',
    CASE WHEN (SELECT count(*) FROM unidades WHERE "numeroUnidad" IN ('MOV-UNIDAD-2026-002', 'MOV-UNIDAD-2026-003')) = 2 THEN 'OK' ELSE 'FALTA' END,
    coalesce((SELECT string_agg("numeroUnidad" || ': ficha ' || CASE WHEN ficha IS NULL OR ficha = '{}'::jsonb THEN 'vacía → se arma' ELSE 'ya tiene datos → no se toca' END
      || ' · color ' || coalesce(nullif(btrim(color), ''), '—'), ' · ' ORDER BY "numeroUnidad")
      FROM unidades WHERE "numeroUnidad" IN ('MOV-UNIDAD-2026-002', 'MOV-UNIDAD-2026-003')), 'ninguna')
  UNION ALL
  SELECT 14, '002/003: galería y panel labrado (se cargan solo si el texto de UNA de las dos lo dice)',
    CASE (SELECT count(*) FROM unidades WHERE "numeroUnidad" IN ('MOV-UNIDAD-2026-002', 'MOV-UNIDAD-2026-003')
          AND lower(concat_ws(' ', notas, color, configuracion::text)) ~ '(galer|labrad)')
      WHEN 1 THEN 'OK' ELSE 'AVISO' END,
    coalesce((SELECT string_agg("numeroUnidad" || ' menciona "' || substring(lower(concat_ws(' ', notas, color, configuracion::text)) FROM '.{0,40}(?:galer|labrad).{0,40}') || '"', ' · ')
      FROM unidades WHERE "numeroUnidad" IN ('MOV-UNIDAD-2026-002', 'MOV-UNIDAD-2026-003')
        AND lower(concat_ws(' ', notas, color, configuracion::text)) ~ '(galer|labrad)'),
      'ninguna lo menciona → queda "a completar" cuál es')
  UNION ALL
  SELECT 15, 'Tabla tipos_cambio: últimos valores cargados (solo para mirar)',
    'OK',
    coalesce((SELECT string_agg(to_char(fecha, 'DD/MM/YYYY') || ' ' || "usdArs" || ' (' || coalesce(fuente, 'sin fuente') || ', ' || "cargadoPor" || ')', ' · ')
      FROM (SELECT * FROM tipos_cambio ORDER BY fecha DESC LIMIT 5) x), 'vacía')
      || CASE WHEN EXISTS (SELECT 1 FROM tipos_cambio WHERE "usdArs" = 1742.63) THEN ' · HAY una fila con 1742,63' ELSE ' · ninguna fila con 1742,63' END
) t ORDER BY orden;
