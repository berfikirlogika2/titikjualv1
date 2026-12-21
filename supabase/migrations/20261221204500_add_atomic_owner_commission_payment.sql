CREATE OR REPLACE FUNCTION public.record_owner_commission_payment(
  p_owner_id text,
  p_staff_id uuid,
  p_staff_name text,
  p_staff_role text,
  p_amount numeric,
  p_invoice_code text,
  p_notes text,
  p_paid_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Nominal pembayaran komisi harus lebih dari nol.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles AS owner_profile
    WHERE owner_profile.id = auth.uid()
      AND LOWER(owner_profile.role) = 'owner'
      AND COALESCE(NULLIF(BTRIM(owner_profile.owner_id::text), ''), owner_profile.id::text) = p_owner_id
  ) THEN
    RAISE EXCEPTION 'Akun owner tidak berwenang mencatat pembayaran ini.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_owner_id), hashtext(p_invoice_code));

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles AS staff_profile
    WHERE staff_profile.id = p_staff_id
      AND COALESCE(NULLIF(BTRIM(staff_profile.owner_id::text), ''), staff_profile.id::text) = p_owner_id
  ) THEN
    RAISE EXCEPTION 'Staf tidak ditemukan pada toko ini.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.transactions AS existing_transaction
    WHERE existing_transaction.owner_id::text = p_owner_id
      AND existing_transaction.invoice_no = p_invoice_code
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.commission_payouts (
    owner_id,
    staff_id,
    staff_name,
    staff_role,
    amount,
    notes,
    paid_at
  )
  VALUES (
    p_owner_id,
    p_staff_id,
    p_staff_name,
    p_staff_role,
    p_amount,
    p_invoice_code || ' • ' || p_notes,
    p_paid_at
  );

  INSERT INTO public.transactions (
    owner_id,
    invoice_no,
    cashier_name,
    type,
    subtotal,
    tax,
    discount,
    total_pay,
    amount_paid,
    change_amount,
    payment_method,
    notes,
    created_at
  )
  VALUES (
    p_owner_id,
    p_invoice_code,
    p_staff_name,
    'Keluar',
    p_amount,
    0,
    0,
    p_amount,
    p_amount,
    0,
    'Transfer',
    '[Komisi] ' || p_staff_role || ' - ' || p_staff_name || ': ' || p_notes,
    p_paid_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_owner_commission_payment(text, uuid, text, text, numeric, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_owner_commission_payment(text, uuid, text, text, numeric, text, text, timestamptz) TO authenticated;

NOTIFY pgrst, 'reload schema';
