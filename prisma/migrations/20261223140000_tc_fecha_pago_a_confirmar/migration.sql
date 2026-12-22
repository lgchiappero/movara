-- Tipo de cambio de referencia con fecha y fuente (BNA venta oficial 1.645,
-- cierre del 17/12/2026) y pagos con fecha "a confirmar".

-- AlterTable
ALTER TABLE "movimientos" ADD COLUMN     "fechaAConfirmar" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "parametros_costos" ADD COLUMN     "tipoCambioFecha" TIMESTAMP(3),
ADD COLUMN     "tipoCambioFuente" TEXT,
ALTER COLUMN "tipoCambioReferencia" SET DEFAULT 1645;

-- La fila de parámetros: si todavía tiene el TC del Excel (1.742,63), pasa al
-- BNA venta oficial. Si alguien ya lo cambió, no se toca.
UPDATE "parametros_costos"
SET "tipoCambioReferencia" = 1645, "tipoCambioFecha" = '2026-12-17', "tipoCambioFuente" = 'BNA venta oficial (cierre)', "updatedAt" = now()
WHERE "id" = 'unico' AND "tipoCambioReferencia" = 1742.63;
