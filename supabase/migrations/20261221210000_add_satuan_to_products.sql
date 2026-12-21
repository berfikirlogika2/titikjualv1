ALTER TABLE public.products
ADD COLUMN IF NOT EXISTS satuan text NOT NULL DEFAULT 'Pcs';

NOTIFY pgrst, 'reload schema';
