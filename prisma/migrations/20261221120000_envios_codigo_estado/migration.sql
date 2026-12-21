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
