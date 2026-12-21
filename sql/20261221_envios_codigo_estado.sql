-- Envíos: código, estado, proveedor, tipo de contenedor y puerto de origen;
-- unidades: Nº de fábrica y color. 2026-12-21.
--
-- Qué hace: agrega columnas a dos tablas que ya existen, todas opcionales o
-- con valor por defecto, y un índice único sobre envios.codigo:
--   envios:   codigo ("ENV-001"…, único), estado (en_preparacion | embarcado |
--             en_transito | en_aduana | recibido; por defecto en_preparacion),
--             proveedor, tipoContenedor ("40HQ"), puertoOrigen ("Tianjin").
--   unidades: numeroFabrica ("2056") y color.
-- Qué NO hace: no borra ni modifica columnas ni datos existentes. Los datos
-- (envío 2 y asociación de unidades) van aparte, en
-- 20261221_envios_datos_aplicar.sql, después de este.
-- Es la misma migración que prisma/migrations/20261221120000_envios_codigo_estado.
--
-- RLS: no se crean tablas. envios y unidades ya tienen RLS habilitado y sin
-- políticas; el chequeo del final lo confirma (si no, se frena y no aplica nada).
--
-- Cómo correrlo: Supabase → SQL Editor → pegar todo → Run. Va en una
-- transacción: si algo falla, no queda nada a medias.

BEGIN;

-- AlterTable
ALTER TABLE "envios" ADD COLUMN     "codigo" TEXT,
ADD COLUMN     "estado" TEXT NOT NULL DEFAULT 'en_preparacion',
ADD COLUMN     "proveedor" TEXT,
ADD COLUMN     "puertoOrigen" TEXT,
ADD COLUMN     "tipoContenedor" TEXT;

-- AlterTable
ALTER TABLE "unidades" ADD COLUMN     "color" TEXT,
ADD COLUMN     "numeroFabrica" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "envios_codigo_key" ON "envios"("codigo");

-- RLS: habilitado y sin políticas en las dos tablas.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['envios', 'unidades'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || t)::regclass) THEN
      RAISE EXCEPTION 'RLS no está habilitado en %', t;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t) THEN
      RAISE EXCEPTION 'La tabla % tiene políticas de RLS (no debería tener ninguna)', t;
    END IF;
  END LOOP;
END $$;

COMMIT;
