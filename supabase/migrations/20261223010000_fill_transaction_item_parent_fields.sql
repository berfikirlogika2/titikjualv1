CREATE OR REPLACE FUNCTION public.fill_transaction_item_parent_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
  transaction_data jsonb;
  item_data jsonb;
  required_column record;
BEGIN
  SELECT to_jsonb(parent_transaction)
  INTO transaction_data
  FROM public.transactions AS parent_transaction
  WHERE parent_transaction.id::text = NEW.transaction_id::text;

  IF transaction_data IS NULL
     OR transaction_data->>'owner_id' IS DISTINCT FROM public.current_owner_id() THEN
    RAISE EXCEPTION 'Transaksi induk tidak ditemukan pada toko aktif.';
  END IF;

  item_data := to_jsonb(NEW) || jsonb_build_object(
    'owner_id', transaction_data->>'owner_id',
    'invoice_no', transaction_data->>'invoice_no'
  );

  FOR required_column IN
    SELECT attribute.attname
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.transaction_items'::regclass
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
      AND attribute.attnotnull
      AND NOT attribute.atthasdef
      AND attribute.attgenerated = ''
      AND attribute.attidentity = ''
  LOOP
    IF NULLIF(item_data->>required_column.attname::text, '') IS NULL THEN
      IF transaction_data ? required_column.attname::text
         AND jsonb_typeof(transaction_data->required_column.attname::text)
           IS DISTINCT FROM 'null'
         AND NULLIF(transaction_data->>required_column.attname::text, '') IS NOT NULL THEN
        item_data := item_data || jsonb_build_object(
          required_column.attname,
          transaction_data->required_column.attname::text
        );
      ELSE
        RAISE EXCEPTION 'Kolom wajib transaction_items.% belum terisi.',
          required_column.attname;
      END IF;
    END IF;
  END LOOP;

  NEW := jsonb_populate_record(NEW, item_data);
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS transaction_items_fill_parent_fields ON public.transaction_items;
CREATE TRIGGER transaction_items_fill_parent_fields
BEFORE INSERT ON public.transaction_items
FOR EACH ROW
EXECUTE FUNCTION public.fill_transaction_item_parent_fields();
