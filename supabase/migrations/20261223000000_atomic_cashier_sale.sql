DO $migration$
DECLARE
  shift_id_type text;
BEGIN
  SELECT pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
  INTO shift_id_type
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = 'public.cashier_shifts'::regclass
    AND attribute.attname = 'id'
    AND attribute.attnum > 0
    AND NOT attribute.attisdropped;

  IF shift_id_type IS NULL THEN
    RAISE EXCEPTION 'Kolom id pada cashier_shifts tidak ditemukan.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.transactions'::regclass
      AND attribute.attname = 'shift_id'
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
  ) THEN
    EXECUTE format(
      'ALTER TABLE public.transactions ADD COLUMN shift_id %s',
      shift_id_type
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.transactions'::regclass
      AND attribute.attname = 'checkout_request_id'
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
  ) THEN
    ALTER TABLE public.transactions ADD COLUMN checkout_request_id text;
  END IF;
END;
$migration$;

CREATE INDEX IF NOT EXISTS transactions_owner_shift_id_idx
  ON public.transactions (owner_id, shift_id);
CREATE UNIQUE INDEX IF NOT EXISTS transactions_owner_checkout_request_idx
  ON public.transactions (owner_id, checkout_request_id)
  WHERE checkout_request_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.record_cashier_sale(
  p_transaction jsonb,
  p_items jsonb,
  p_idempotency_key text,
  p_manual_deductions jsonb DEFAULT '[]'::jsonb,
  p_ingredient_deductions jsonb DEFAULT '[]'::jsonb,
  p_require_shift boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  actor_owner text := public.current_owner_id();
  actor_role text := public.current_user_role();
  invoice_code text;
  transaction_id text;
  shift_id text;
  transaction_payload jsonb;
  item_payload jsonb;
  sale_item jsonb;
  deduction jsonb;
  transaction_item_fk_column text;
  insert_columns text;
  select_columns text;
  affected_rows integer;
  deduction_quantity numeric;
  required_column record;
BEGIN
  IF actor_owner IS NULL OR actor_role IS NULL OR actor_role NOT IN ('owner', 'admin', 'kasir') THEN
    RAISE EXCEPTION 'Sesi pengguna tidak memiliki akses untuk mencatat transaksi.';
  END IF;

  IF jsonb_typeof(p_transaction) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Data transaksi tidak valid.';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Detail item transaksi tidak valid.';
  END IF;
  IF jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Detail item transaksi tidak boleh kosong.';
  END IF;
  IF p_transaction ? 'owner_id'
     AND NULLIF(p_transaction->>'owner_id', '') IS NOT NULL
     AND p_transaction->>'owner_id' <> actor_owner THEN
    RAISE EXCEPTION 'Transaksi tidak sesuai dengan toko aktif.';
  END IF;

  invoice_code := NULLIF(BTRIM(p_transaction->>'invoice_no'), '');
  IF invoice_code IS NULL THEN
    RAISE EXCEPTION 'Nomor invoice transaksi tidak tersedia.';
  END IF;
  IF NULLIF(BTRIM(p_idempotency_key), '') IS NULL THEN
    RAISE EXCEPTION 'Kunci idempotensi transaksi tidak tersedia.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(actor_owner || ':' || p_idempotency_key, 0));

  SELECT existing_transaction.id::text
  INTO transaction_id
  FROM public.transactions AS existing_transaction
  WHERE to_jsonb(existing_transaction)->>'owner_id' = actor_owner
    AND to_jsonb(existing_transaction)->>'checkout_request_id' = p_idempotency_key
  LIMIT 1
  FOR UPDATE;

  IF transaction_id IS NOT NULL THEN
    RETURN jsonb_build_object('id', transaction_id, 'already_recorded', true);
  END IF;

  SELECT shift.id::text
  INTO shift_id
  FROM public.cashier_shifts AS shift
  WHERE shift.owner_id::text = actor_owner
    AND shift.cashier_name = p_transaction->>'cashier_name'
    AND shift.status = 'OPEN'
  ORDER BY shift.opened_at DESC
  LIMIT 1
  FOR UPDATE;

  IF p_require_shift AND shift_id IS NULL THEN
    RAISE EXCEPTION 'Shift kasir belum dibuka.';
  END IF;

  transaction_payload := p_transaction || jsonb_build_object(
    'owner_id', actor_owner,
    'checkout_request_id', p_idempotency_key
  );
  IF shift_id IS NOT NULL THEN
    transaction_payload := transaction_payload || jsonb_build_object('shift_id', shift_id);
  END IF;

  SELECT
    string_agg(format('%I', attribute.attname), ', ' ORDER BY attribute.attnum),
    string_agg(format('row_data.%I', attribute.attname), ', ' ORDER BY attribute.attnum)
  INTO insert_columns, select_columns
  FROM pg_attribute AS attribute
  WHERE attribute.attrelid = 'public.transactions'::regclass
    AND attribute.attnum > 0
    AND NOT attribute.attisdropped
    AND transaction_payload ? attribute.attname::text;

  IF insert_columns IS NULL OR NOT (transaction_payload ? 'owner_id') THEN
    RAISE EXCEPTION 'Skema transaksi tidak memiliki kolom toko yang diperlukan.';
  END IF;

  EXECUTE format(
    'INSERT INTO public.transactions (%s)
     SELECT %s
     FROM jsonb_populate_record(NULL::public.transactions, $1) AS row_data
     RETURNING id::text',
    insert_columns,
    select_columns
  )
  INTO transaction_id
  USING transaction_payload;

  SELECT item_attribute.attname
  INTO transaction_item_fk_column
  FROM pg_constraint AS item_fk
  JOIN pg_attribute AS item_attribute
    ON item_attribute.attrelid = item_fk.conrelid
   AND item_attribute.attnum = item_fk.conkey[1]
  JOIN pg_attribute AS transaction_attribute
    ON transaction_attribute.attrelid = item_fk.confrelid
   AND transaction_attribute.attnum = item_fk.confkey[1]
  WHERE item_fk.contype = 'f'
    AND item_fk.conrelid = 'public.transaction_items'::regclass
    AND item_fk.confrelid = 'public.transactions'::regclass
    AND array_length(item_fk.conkey, 1) = 1
    AND array_length(item_fk.confkey, 1) = 1
    AND transaction_attribute.attname = 'id'
  ORDER BY item_fk.oid
  LIMIT 1;

  IF transaction_item_fk_column IS NULL THEN
    SELECT attribute.attname
    INTO transaction_item_fk_column
    FROM pg_attribute AS attribute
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

  IF transaction_item_fk_column IS NULL THEN
    RAISE EXCEPTION 'Kolom relasi transaksi pada transaction_items tidak ditemukan.';
  END IF;

  FOR sale_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(sale_item) <> 'object'
       OR NULLIF(sale_item->>'product_id', '') IS NULL
       OR COALESCE(NULLIF(sale_item->>'quantity', '')::numeric, 0) <= 0 THEN
      RAISE EXCEPTION 'Detail item transaksi tidak valid.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.products AS product
      WHERE product.id::text = sale_item->>'product_id'
        AND product.owner_id::text = actor_owner
    ) THEN
      RAISE EXCEPTION 'Produk transaksi tidak ditemukan untuk toko aktif.';
    END IF;

    item_payload := jsonb_strip_nulls(sale_item) || jsonb_build_object(
      transaction_item_fk_column, transaction_id,
      'owner_id', actor_owner,
      'invoice_no', invoice_code
    );

    FOR required_column IN
      SELECT attribute.attname
      FROM pg_attribute AS attribute
      WHERE attribute.attrelid = 'public.transaction_items'::regclass
        AND attribute.attnum > 0
        AND NOT attribute.attisdropped
        AND attribute.attnotnull
        AND NOT attribute.atthasdef
        AND attribute.attgenerated = ''
    LOOP
      IF NULLIF(item_payload->>required_column.attname::text, '') IS NULL THEN
        IF transaction_payload ? required_column.attname::text
           AND jsonb_typeof(transaction_payload->required_column.attname::text)
             IS DISTINCT FROM 'null'
           AND NULLIF(transaction_payload->>required_column.attname::text, '') IS NOT NULL THEN
          item_payload := item_payload || jsonb_build_object(
            required_column.attname,
            transaction_payload->required_column.attname::text
          );
        ELSE
          RAISE EXCEPTION 'Kolom wajib transaction_items.% belum terisi.',
            required_column.attname;
        END IF;
      END IF;
    END LOOP;

    SELECT
      string_agg(format('%I', attribute.attname), ', ' ORDER BY attribute.attnum),
      string_agg(format('row_data.%I', attribute.attname), ', ' ORDER BY attribute.attnum)
    INTO insert_columns, select_columns
    FROM pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.transaction_items'::regclass
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
      AND attribute.attgenerated = ''
      AND item_payload ? attribute.attname::text;

    IF insert_columns IS NULL OR NOT (item_payload ? transaction_item_fk_column) THEN
      RAISE EXCEPTION 'Skema detail transaksi tidak memiliki kolom relasi yang diperlukan.';
    END IF;

    EXECUTE format(
      'INSERT INTO public.transaction_items (%s)
       SELECT %s
       FROM jsonb_populate_record(NULL::public.transaction_items, $1) AS row_data',
      insert_columns,
      select_columns
    )
    USING item_payload;
  END LOOP;

  IF jsonb_typeof(COALESCE(p_manual_deductions, '[]'::jsonb)) IS DISTINCT FROM 'array'
     OR jsonb_typeof(COALESCE(p_ingredient_deductions, '[]'::jsonb)) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Data pemotongan stok tidak valid.';
  END IF;

  FOR deduction IN SELECT value FROM jsonb_array_elements(COALESCE(p_manual_deductions, '[]'::jsonb))
  LOOP
    deduction_quantity := COALESCE(NULLIF(deduction->>'quantity', '')::numeric, 0);
    IF NULLIF(deduction->>'product_id', '') IS NULL OR deduction_quantity <= 0 THEN
      RAISE EXCEPTION 'Pemotongan stok produk tidak valid.';
    END IF;

    UPDATE public.products AS product
    SET stok_manual = GREATEST(
      COALESCE(
        product.stok_manual::numeric,
        NULLIF(to_jsonb(product)->>'stok', '')::numeric,
        0
      ) - deduction_quantity,
      0
    )
    WHERE product.id::text = deduction->>'product_id'
      AND product.owner_id::text = actor_owner;

    GET DIAGNOSTICS affected_rows = ROW_COUNT;
    IF affected_rows <> 1 THEN
      RAISE EXCEPTION 'Stok produk tidak dapat diperbarui untuk toko aktif.';
    END IF;
  END LOOP;

  FOR deduction IN SELECT value FROM jsonb_array_elements(COALESCE(p_ingredient_deductions, '[]'::jsonb))
  LOOP
    deduction_quantity := COALESCE(NULLIF(deduction->>'quantity', '')::numeric, 0);
    IF NULLIF(deduction->>'ingredient_id', '') IS NULL OR deduction_quantity <= 0 THEN
      RAISE EXCEPTION 'Pemotongan stok bahan baku tidak valid.';
    END IF;

    UPDATE public.ingredients AS ingredient
    SET stok = GREATEST(COALESCE(ingredient.stok::numeric, 0) - deduction_quantity, 0)
    WHERE ingredient.id::text = deduction->>'ingredient_id'
      AND ingredient.owner_id::text = actor_owner;

    GET DIAGNOSTICS affected_rows = ROW_COUNT;
    IF affected_rows <> 1 THEN
      RAISE EXCEPTION 'Stok bahan baku tidak dapat diperbarui untuk toko aktif.';
    END IF;
  END LOOP;

  RETURN jsonb_build_object('id', transaction_id, 'already_recorded', false);
END;
$function$;

REVOKE ALL ON FUNCTION public.record_cashier_sale(jsonb, jsonb, text, jsonb, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_cashier_sale(jsonb, jsonb, text, jsonb, jsonb, boolean) TO authenticated, service_role;
