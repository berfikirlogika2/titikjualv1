DO $migration$
DECLARE
  function_definition text;
  patched_definition text;
BEGIN
  SELECT pg_get_functiondef('public.handle_new_user()'::regprocedure)
  INTO function_definition;

  patched_definition := regexp_replace(
    function_definition,
    'UPDATE[[:space:]]+public[.]profiles[[:space:]]+SET[[:space:]]+id[[:space:]]*=[[:space:]]*NEW[.]id[[:space:]]*;',
    '',
    'gi'
  );

  IF patched_definition IS DISTINCT FROM function_definition THEN
    EXECUTE patched_definition;
  END IF;
END
$migration$;
