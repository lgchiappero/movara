-- Costos, pagos por envío, documentos por tipo y parámetros (etapa 2). 2026-12-23.
--
-- Qué hace:
--   envios:            puertoDestino, naviera, depositoFiscal, diasTransito, diasLibres.
--   documentos_envio y documentos_unidad: tipoDocumento (pi | bl | despacho |
--                      factura | cotizacion | fotos | inspeccion | otro).
--   acuerdos_pago:     un plan de pago puede ser de un envío (envioId) en vez
--                      de una unidad; unidadId pasa a opcional y un CHECK exige
--                      exactamente uno de los dos. Los planes que ya existen
--                      tienen unidad, así que cumplen el CHECK.
--   costos_logistica:  tipo, recuperable, certeza (estimado | cotizado | real),
--                      tipoCambio, importeUSD y documentoId (documento de origen).
--   parametros_costos: tabla nueva de una fila con las tasas, los estimados y
--                      el precio de lista base, con los valores por defecto.
-- Qué NO hace: no borra ni cambia datos existentes.
-- Es la misma migración que prisma/migrations/20261223120000_costos_pagos_documentos.
--
-- RLS: se habilita en la tabla nueva (parametros_costos), sin políticas, y el
-- chequeo del final lo confirma en todas las tablas que toca.
--
-- Cómo correrlo: Supabase → SQL Editor → pegar todo → Run. Va en una
-- transacción: si algo falla, no queda nada a medias.

BEGIN;

-- AlterTable
ALTER TABLE "envios" ADD COLUMN     "depositoFiscal" TEXT,
ADD COLUMN     "diasLibres" INTEGER,
ADD COLUMN     "diasTransito" INTEGER,
ADD COLUMN     "naviera" TEXT,
ADD COLUMN     "puertoDestino" TEXT;
-- AlterTable
ALTER TABLE "documentos_envio" ADD COLUMN     "tipoDocumento" TEXT;
-- AlterTable
ALTER TABLE "documentos_unidad" ADD COLUMN     "tipoDocumento" TEXT;
-- AlterTable
ALTER TABLE "acuerdos_pago" ADD COLUMN     "envioId" TEXT,
ALTER COLUMN "unidadId" DROP NOT NULL;
-- AlterTable
ALTER TABLE "costos_logistica" ADD COLUMN     "certeza" TEXT NOT NULL DEFAULT 'real',
ADD COLUMN     "documentoId" TEXT,
ADD COLUMN     "importeUSD" DOUBLE PRECISION,
ADD COLUMN     "recuperable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tipo" TEXT,
ADD COLUMN     "tipoCambio" DOUBLE PRECISION;
-- CreateTable
CREATE TABLE "parametros_costos" (
    "id" TEXT NOT NULL DEFAULT 'unico',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "actualizadoPor" TEXT,
    "ivaVenta" DOUBLE PRECISION NOT NULL DEFAULT 0.105,
    "iibbVenta" DOUBLE PRECISION NOT NULL DEFAULT 0.045,
    "margenObjetivo" DOUBLE PRECISION NOT NULL DEFAULT 0.35,
    "derechoImportacion" DOUBLE PRECISION NOT NULL DEFAULT 0.126,
    "tasaEstadistica" DOUBLE PRECISION NOT NULL DEFAULT 0.03,
    "ivaImportacion" DOUBLE PRECISION NOT NULL DEFAULT 0.105,
    "ivaAdicional" DOUBLE PRECISION NOT NULL DEFAULT 0.10,
    "percepcionGanancias" DOUBLE PRECISION NOT NULL DEFAULT 0.06,
    "percepcionIibb" DOUBLE PRECISION NOT NULL DEFAULT 0.0275,
    "tipoCambioReferencia" DOUBLE PRECISION NOT NULL DEFAULT 1742.63,
    "estimadosEnvio" JSONB NOT NULL,
    "estimadosUnidad" JSONB NOT NULL,
    "precioBaseModelos" JSONB NOT NULL,
    "aConfirmar" TEXT[] DEFAULT ARRAY[]::TEXT[],
    CONSTRAINT "parametros_costos_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "acuerdos_pago_envioId_idx" ON "acuerdos_pago"("envioId");
-- AddForeignKey
ALTER TABLE "acuerdos_pago" ADD CONSTRAINT "acuerdos_pago_envioId_fkey" FOREIGN KEY ("envioId") REFERENCES "envios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "costos_logistica" ADD CONSTRAINT "costos_logistica_documentoId_fkey" FOREIGN KEY ("documentoId") REFERENCES "documentos_envio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Un plan de pago es de una unidad o de un envío (exactamente uno).
ALTER TABLE "acuerdos_pago" ADD CONSTRAINT "acuerdos_pago_unidad_o_envio"
  CHECK (("unidadId" IS NOT NULL) <> ("envioId" IS NOT NULL));

-- Parámetros por defecto (fila única). Si ya existe, no se toca.
INSERT INTO "parametros_costos" ("id", "updatedAt", "estimadosEnvio", "estimadosUnidad", "precioBaseModelos", "aConfirmar")
VALUES (
  'unico', now(),
  '{"flete_maritimo": 8750, "seguro": 60, "deposito_fiscal": 1736, "despacho_honorarios": 3210, "flete_interno": 2223}',
  '{"otros": 5}',
  '{"Flex 38": 26000}',
  ARRAY['iibbVenta', 'tasaEstadistica']
)
ON CONFLICT ("id") DO NOTHING;

ALTER TABLE "parametros_costos" ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['envios', 'documentos_envio', 'documentos_unidad', 'acuerdos_pago', 'costos_logistica', 'parametros_costos'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || t)::regclass) THEN
      RAISE EXCEPTION 'RLS no está habilitado en %', t;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t) THEN
      RAISE EXCEPTION 'La tabla % tiene políticas de RLS (no debería tener ninguna)', t;
    END IF;
  END LOOP;
END $$;

COMMIT;
