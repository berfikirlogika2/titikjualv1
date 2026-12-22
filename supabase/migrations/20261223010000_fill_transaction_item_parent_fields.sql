CREATE OR REPLACE FUNCTION public.fill_transaction_item_parent_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
  transaction_data jsonb;
  item_data jsonb;
  transaction_fk_column text;
  transaction_fk_value text;
  invoice_number text;
  required_column record;
BEGIN
  item_data := to_jsonb(NEW);

  SELECT item_attribute.attname
  INTO transaction_fk_column
  FROM pg_catalog.pg_constraint AS item_fk
  JOIN pg_catalog.pg_attribute AS item_attribute
    ON item_attribute.attrelid = item_fk.conrelid
   AND item_attribute.attnum = item_fk.conkey[1]
  JOIN pg_catalog.pg_attribute AS transaction_attribute
    ON transaction_attribute.attrelid = item_fk.confrelid
   AND transaction_attribute.attnum = item_fk.confkey[1]
  WHERE item_fk.contype = 'f'
    AND item_fk.conrelid = 'public.transaction_items'::regclass
    AND item_fk.confrelid = 'public.transactions'::regclass
    AND pg_catalog.array_length(item_fk.conkey, 1) = 1
    AND pg_catalog.array_length(item_fk.confkey, 1) = 1
    AND transaction_attribute.attname = 'id'
  ORDER BY item_fk.oid
  LIMIT 1;

  IF transaction_fk_column IS NULL THEN
    SELECT attribute.attname
    INTO transaction_fk_column
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.transaction_items'::regclass
      AND attribute.attname IN ('transaction_id', 'transaksi_id', 'id_transaksi', 'id_transaction')
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
    ORDER BY CASE attribute.attname
      WHEN 'transaction_id' THEN 1
      WHEN 'transaksi_id' THEN 2
      WHEN 'id_transaksi' THEN 3
      ELSE 4
    END
    LIMIT 1;
  END IF;

  IF transaction_fk_column IS NULL THEN
    RAISE EXCEPTION 'Kolom relasi transaksi pada transaction_items tidak ditemukan.';
  END IF;

  transaction_fk_value := NULLIF(item_data->>transaction_fk_column, '');
  IF transaction_fk_value IS NOT NULL THEN
    SELECT to_jsonb(parent_transaction)
    INTO transaction_data
    FROM public.transactions AS parent_transaction
    WHERE parent_transaction.id::text = transaction_fk_value
      AND parent_transaction.owner_id::text = public.current_owner_id()
    LIMIT 1;
  END IF;

  invoice_number := NULLIF(item_data->>'invoice_no', '');
  IF transaction_data IS NULL AND invoice_number IS NOT NULL THEN
    SELECT to_jsonb(parent_transaction)
    INTO transaction_data
    FROM public.transactions AS parent_transaction
    WHERE to_jsonb(parent_transaction)->>'invoice_no' = invoice_number
      AND parent_transaction.owner_id::text = public.current_owner_id()
    LIMIT 1;
  END IF;

  IF transaction_data IS NULL
     OR transaction_data->>'owner_id' IS DISTINCT FROM public.current_owner_id() THEN
    RAISE EXCEPTION 'Transaksi induk tidak ditemukan pada toko aktif.';
  END IF;

  IF invoice_number IS NOT NULL
     AND invoice_number IS DISTINCT FROM transaction_data->>'invoice_no' THEN
    RAISE EXCEPTION 'Nomor invoice item tidak sesuai dengan transaksi induk.';
  END IF;

  item_data := item_data || jsonb_build_object(
    transaction_fk_column, transaction_data->>'id',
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
