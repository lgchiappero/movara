-- AlterTable
ALTER TABLE "configuraciones_pedido" ADD COLUMN     "ficha" JSONB;

-- AlterTable
ALTER TABLE "unidades" ADD COLUMN     "codigoConfiguracion" TEXT,
ADD COLUMN     "estadoComercial" TEXT NOT NULL DEFAULT 'disponible',
ADD COLUMN     "ficha" JSONB,
ADD COLUMN     "materiales" JSONB,
ADD COLUMN     "textoBusqueda" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "upgrades" TEXT[] DEFAULT ARRAY[]::TEXT[];
