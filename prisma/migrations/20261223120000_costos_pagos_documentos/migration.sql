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

-- RLS sin políticas (la app accede solo con Prisma).
ALTER TABLE "parametros_costos" ENABLE ROW LEVEL SECURITY;
