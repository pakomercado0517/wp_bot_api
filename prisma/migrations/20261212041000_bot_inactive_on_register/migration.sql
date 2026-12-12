-- El alta deja el bot apagado. Los negocios ya existentes conservan su valor.
ALTER TABLE "businesses" ALTER COLUMN "is_bot_active" SET DEFAULT false;
