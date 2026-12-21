CREATE TABLE IF NOT EXISTS public.product_categories (
  owner_id text NOT NULL,
  nama_kategori text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, nama_kategori)
);

ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.product_categories TO authenticated;

CREATE POLICY product_categories_owner_access
ON public.product_categories
FOR ALL
TO authenticated
USING (
  owner_id = COALESCE(
    (SELECT profile.owner_id::text FROM public.profiles AS profile WHERE profile.id = auth.uid()),
    auth.uid()::text
  )
)
WITH CHECK (
  owner_id = COALESCE(
    (SELECT profile.owner_id::text FROM public.profiles AS profile WHERE profile.id = auth.uid()),
    auth.uid()::text
  )
);

NOTIFY pgrst, 'reload schema';
