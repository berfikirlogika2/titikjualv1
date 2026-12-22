CREATE OR REPLACE FUNCTION public.prevent_non_owner_product_pricing_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
  row_json jsonb := to_jsonb(NEW);
  previous_row_json jsonb;
  actor_role text;
BEGIN
  IF current_user = 'service_role' THEN
    RETURN NEW;
  END IF;

  actor_role := public.current_user_role();
  IF actor_role = 'owner' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    previous_row_json := to_jsonb(OLD);
    IF (row_json -> 'hpp') IS DISTINCT FROM (previous_row_json -> 'hpp')
      OR (row_json -> 'harga_jual') IS DISTINCT FROM (previous_row_json -> 'harga_jual') THEN
      RAISE EXCEPTION 'Only the store owner can change product HPP or selling price.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF COALESCE(NULLIF(row_json ->> 'hpp', '')::numeric, 0) <> 0
    OR COALESCE(NULLIF(row_json ->> 'harga_jual', '')::numeric, 0) <> 0 THEN
    RAISE EXCEPTION 'Only the store owner can set product HPP or selling price.'
      USING ERRCODE = '42501';
  ELSE
    NEW := jsonb_populate_record(
      NEW,
      jsonb_build_object('hpp', 0, 'harga_jual', 0)
    );
  END IF;

  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS products_protect_owner_pricing ON public.products;
CREATE TRIGGER products_protect_owner_pricing
BEFORE INSERT OR UPDATE ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.prevent_non_owner_product_pricing_change();
