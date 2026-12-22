-- Ficha de cada casa (etapa 1). 2026-12-22.
--
-- Qué hace: agrega columnas a dos tablas que ya existen, todas opcionales o
-- con valor por defecto:
--   unidades: materiales y upgrades (las mismas claves del configurador que
--             usa un pedido), ficha (el detalle que el catálogo no cubre),
--             estadoComercial (disponible | reservada | vendida; por defecto
--             disponible), codigoConfiguracion y textoBusqueda (los recalcula
--             la app al guardar o al abrir el listado de unidades).
--   configuraciones_pedido: ficha (mismo formato que en la unidad).
-- Qué NO hace: no borra ni modifica columnas ni datos. unidades.configuracion
-- (la configuración libre de antes) queda como está.
-- Es la misma migración que prisma/migrations/20261222120000_casa_ficha.
--
-- RLS: no se crean tablas. Las dos ya tienen RLS habilitado y sin políticas;
-- el chequeo del final lo confirma (si no, se frena y no aplica nada).
--
-- Cómo correrlo: Supabase → SQL Editor → pegar todo → Run. Va en una
-- transacción: si algo falla, no queda nada a medias.

BEGIN;

-- AlterTable
ALTER TABLE "configuraciones_pedido" ADD COLUMN     "ficha" JSONB;

-- AlterTable
ALTER TABLE "unidades" ADD COLUMN     "codigoConfiguracion" TEXT,
ADD COLUMN     "estadoComercial" TEXT NOT NULL DEFAULT 'disponible',
ADD COLUMN     "ficha" JSONB,
ADD COLUMN     "materiales" JSONB,
ADD COLUMN     "textoBusqueda" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "upgrades" TEXT[] DEFAULT ARRAY[]::TEXT[];

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['unidades', 'configuraciones_pedido'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || t)::regclass) THEN
      RAISE EXCEPTION 'RLS no está habilitado en %', t;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t) THEN
      RAISE EXCEPTION 'La tabla % tiene políticas de RLS (no debería tener ninguna)', t;
    END IF;
  END LOOP;
END $$;

COMMIT;
