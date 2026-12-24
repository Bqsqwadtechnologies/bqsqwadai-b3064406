-- BQ Sqwad AI document store.
-- Holds the app's server-side records (accounts, credits, chats, teams, plans,
-- settings) in Lovable Cloud so normal use no longer spends Firestore reads
-- and writes. Sign-in itself is unchanged. Only trusted server code (service
-- role) can reach these tables and functions; browsers and the Android app
-- keep going through the website's own endpoints.
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.fs_documents (
  path text PRIMARY KEY,
  collection text NOT NULL,
  doc_id text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  version bigint NOT NULL DEFAULT 1,
  -- Set while a row is a copy of a Firestore document; NULL once the row has
  -- been written natively.
  source_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS fs_documents_collection_doc_idx
  ON public.fs_documents (collection, doc_id COLLATE "C");
CREATE INDEX IF NOT EXISTS fs_documents_data_idx
  ON public.fs_documents USING gin (data jsonb_path_ops);

-- Remembers deletions so a slower copy pass can never bring a record back.
CREATE TABLE IF NOT EXISTS public.fs_tombstones (
  path text PRIMARY KEY,
  deleted_at timestamptz NOT NULL DEFAULT now()
);

-- One row: which store is live, and how far the copy has got.
CREATE TABLE IF NOT EXISTS public.fs_store_state (
  id integer PRIMARY KEY DEFAULT 1,
  mode text NOT NULL DEFAULT 'firestore',
  copy jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fs_store_state_single CHECK (id = 1),
  CONSTRAINT fs_store_state_mode CHECK (mode IN ('firestore', 'mirror', 'postgres'))
);

REVOKE ALL ON public.fs_documents, public.fs_tombstones, public.fs_store_state FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.fs_documents, public.fs_tombstones, public.fs_store_state TO service_role;

ALTER TABLE public.fs_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fs_tombstones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fs_store_state ENABLE ROW LEVEL SECURITY;

INSERT INTO public.fs_store_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Builds {"a":{"b":value}} from a field path.
CREATE OR REPLACE FUNCTION public.fs_nest(p_path text[], p_value jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  v jsonb := p_value;
  i integer;
BEGIN
  FOR i IN REVERSE coalesce(array_length(p_path, 1), 0)..1 LOOP
    v := jsonb_build_object(p_path[i], v);
  END LOOP;
  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION public.fs_get(p_paths text[])
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('path', path, 'data', data, 'version', version)), '[]'::jsonb)
  FROM public.fs_documents WHERE path = ANY (p_paths);
$$;

-- All-or-nothing writes. Each item: {path, op: set|delete|check, data, merge,
-- pre: {exists: bool} | {version: n}}. Returns {ok:false, conflict:path} and
-- writes nothing when any precondition fails.
CREATE OR REPLACE FUNCTION public.fs_commit(p_writes jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  w jsonb;
  p text;
  v bigint;
  is_there boolean;
BEGIN
  FOR p IN SELECT DISTINCT x->>'path' FROM jsonb_array_elements(p_writes) x ORDER BY 1 LOOP
    IF p IS NULL OR p = '' OR p !~ '^[^/]+(/[^/]+/[^/]+)*/[^/]+$' THEN
      RAISE EXCEPTION 'Invalid document path';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(p, 0));
  END LOOP;

  FOR w IN SELECT x FROM jsonb_array_elements(p_writes) x LOOP
    IF jsonb_typeof(w->'pre') = 'object' THEN
      p := w->>'path';
      SELECT d.version INTO v FROM public.fs_documents d WHERE d.path = p;
      is_there := FOUND;
      IF (w->'pre') ? 'exists' AND (w->'pre'->>'exists')::boolean IS DISTINCT FROM is_there THEN
        RETURN jsonb_build_object('ok', false, 'conflict', p);
      END IF;
      IF (w->'pre') ? 'version' AND (NOT is_there OR v <> (w->'pre'->>'version')::bigint) THEN
        RETURN jsonb_build_object('ok', false, 'conflict', p);
      END IF;
    END IF;
  END LOOP;

  FOR w IN SELECT x FROM jsonb_array_elements(p_writes) x LOOP
    p := w->>'path';
    IF w->>'op' = 'delete' THEN
      DELETE FROM public.fs_documents d WHERE d.path = p;
      INSERT INTO public.fs_tombstones (path, deleted_at) VALUES (p, now())
      ON CONFLICT (path) DO UPDATE SET deleted_at = excluded.deleted_at;
    ELSIF w->>'op' = 'set' THEN
      IF jsonb_typeof(w->'data') IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Document data must be an object';
      END IF;
      INSERT INTO public.fs_documents (path, collection, doc_id, data)
      VALUES (p, regexp_replace(p, '/[^/]+$', ''), substring(p FROM '[^/]+$'), w->'data')
      ON CONFLICT (path) DO UPDATE SET
        data = CASE WHEN coalesce((w->>'merge')::boolean, false)
                    THEN public.fs_documents.data || excluded.data ELSE excluded.data END,
        version = public.fs_documents.version + 1,
        source_updated_at = NULL,
        updated_at = now();
    END IF;
  END LOOP;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Copies Firestore documents in. Each item: {path, data, time}. The newest
-- write wins, and a record deleted later is never brought back.
CREATE OR REPLACE FUNCTION public.fs_mirror(p_docs jsonb)
RETURNS integer LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  WITH incoming AS (
    SELECT DISTINCT ON (x->>'path')
      x->>'path' AS path, x->'data' AS data, (x->>'time')::timestamptz AS t
    FROM jsonb_array_elements(p_docs) x
    WHERE x->>'path' ~ '^[^/]+(/[^/]+/[^/]+)*/[^/]+$' AND jsonb_typeof(x->'data') = 'object'
    ORDER BY x->>'path', (x->>'time')::timestamptz DESC
  ), up AS (
    INSERT INTO public.fs_documents (path, collection, doc_id, data, source_updated_at)
    SELECT i.path, regexp_replace(i.path, '/[^/]+$', ''), substring(i.path FROM '[^/]+$'), i.data, i.t
    FROM incoming i
    WHERE NOT EXISTS (SELECT 1 FROM public.fs_tombstones s WHERE s.path = i.path AND s.deleted_at >= i.t)
    ON CONFLICT (path) DO UPDATE SET
      data = excluded.data,
      version = public.fs_documents.version + 1,
      source_updated_at = excluded.source_updated_at,
      updated_at = now()
    WHERE coalesce(public.fs_documents.source_updated_at, public.fs_documents.updated_at) <= excluded.source_updated_at
    RETURNING 1
  )
  SELECT count(*) INTO n FROM up;
  RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.fs_mirror_delete(p_paths text[], p_time timestamptz)
RETURNS integer LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  INSERT INTO public.fs_tombstones (path, deleted_at)
  SELECT DISTINCT u, p_time FROM unnest(p_paths) u
  ON CONFLICT (path) DO UPDATE SET deleted_at = greatest(public.fs_tombstones.deleted_at, excluded.deleted_at);
  DELETE FROM public.fs_documents d
  WHERE d.path = ANY (p_paths) AND coalesce(d.source_updated_at, d.updated_at) <= p_time;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

-- One page of a collection in document-name order.
CREATE OR REPLACE FUNCTION public.fs_list(p_collection text, p_limit integer, p_after text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.doc_id, 'data', q.data) ORDER BY q.doc_id COLLATE "C"), '[]'::jsonb)
  FROM (
    SELECT d.doc_id, d.data FROM public.fs_documents d
    WHERE d.collection = p_collection AND (p_after IS NULL OR d.doc_id COLLATE "C" > p_after)
    ORDER BY d.doc_id COLLATE "C"
    LIMIT greatest(1, least(coalesce(p_limit, 300), 5000))
  ) q;
$$;

-- Filtered, sorted search of one collection. Spec:
-- {collection, where:[{path:[..], op, value}], order:[{path:[..]|name:true, desc}],
--  limit, offset, after:{id, inclusive}}
CREATE OR REPLACE FUNCTION public.fs_query(p_spec jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  f jsonb;
  o jsonb;
  path_arr text[];
  val jsonb;
  op text;
  sym text;
  expr text;
  dir text := 'ASC';
  cond text := format('d.collection = %L', p_spec->>'collection');
  ord text := '';
  n integer := 0;
  lim bigint := nullif(p_spec->>'limit', '')::bigint;
  off bigint := coalesce(nullif(p_spec->>'offset', '')::bigint, 0);
  result jsonb;
BEGIN
  IF coalesce(p_spec->>'collection', '') = '' THEN RAISE EXCEPTION 'Collection is required'; END IF;

  FOR f IN SELECT x FROM jsonb_array_elements(coalesce(p_spec->'where', '[]'::jsonb)) x LOOP
    path_arr := ARRAY(SELECT jsonb_array_elements_text(f->'path'));
    val := f->'value';
    op := f->>'op';
    expr := format('(d.data #> %L::text[])', path_arr);
    IF coalesce(array_length(path_arr, 1), 0) = 0 THEN RAISE EXCEPTION 'Filter field is required'; END IF;
    IF op = 'eq' THEN
      cond := cond || format(' AND d.data @> %L::jsonb', public.fs_nest(path_arr, val));
    ELSIF op = 'ne' THEN
      cond := cond || format(' AND %s IS NOT NULL AND NOT (d.data @> %L::jsonb)', expr, public.fs_nest(path_arr, val));
    ELSIF op = 'array_contains' THEN
      cond := cond || format(' AND jsonb_typeof(%s) = ''array'' AND d.data @> %L::jsonb', expr, public.fs_nest(path_arr, jsonb_build_array(val)));
    ELSIF op = 'in' THEN
      cond := cond || format(' AND %s IN (SELECT e FROM jsonb_array_elements(%L::jsonb) e)', expr, val);
    ELSIF op IN ('gt', 'gte', 'lt', 'lte') THEN
      sym := CASE op WHEN 'gt' THEN '>' WHEN 'gte' THEN '>=' WHEN 'lt' THEN '<' ELSE '<=' END;
      IF jsonb_typeof(val) = 'number' THEN
        cond := cond || format(' AND jsonb_typeof(%s) = ''number'' AND (%s #>> ''{}'')::numeric %s %L::numeric', expr, expr, sym, val #>> '{}');
      ELSIF jsonb_typeof(val) = 'string' THEN
        cond := cond || format(' AND jsonb_typeof(%s) = ''string'' AND (%s #>> ''{}'') COLLATE "C" %s %L', expr, expr, sym, val #>> '{}');
      ELSE
        RAISE EXCEPTION 'Unsupported comparison value';
      END IF;
    ELSE
      RAISE EXCEPTION 'Unsupported filter operator %', op;
    END IF;
  END LOOP;

  FOR o IN SELECT x FROM jsonb_array_elements(coalesce(p_spec->'order', '[]'::jsonb)) x LOOP
    n := n + 1;
    dir := CASE WHEN coalesce((o->>'desc')::boolean, false) THEN 'DESC' ELSE 'ASC' END;
    IF coalesce((o->>'name')::boolean, false) THEN
      ord := ord || format('d.doc_id COLLATE "C" %s, ', dir);
    ELSE
      path_arr := ARRAY(SELECT jsonb_array_elements_text(o->'path'));
      expr := format('(d.data #> %L::text[])', path_arr);
      cond := cond || format(' AND %s IS NOT NULL', expr);
      ord := ord || format(
        '(CASE jsonb_typeof(%1$s) WHEN ''null'' THEN 0 WHEN ''boolean'' THEN 1 WHEN ''number'' THEN 2 WHEN ''string'' THEN 3 ELSE 4 END) %2$s, '
        || '(CASE WHEN jsonb_typeof(%1$s) = ''number'' THEN (%1$s #>> ''{}'')::numeric END) %2$s, '
        || '(%1$s #>> ''{}'') COLLATE "C" %2$s, ', expr, dir);
    END IF;
  END LOOP;
  ord := ord || format('d.doc_id COLLATE "C" %s', dir);

  IF jsonb_typeof(p_spec->'after') = 'object' THEN
    cond := cond || format(' AND d.doc_id COLLATE "C" %s %L',
      CASE WHEN dir = 'DESC'
        THEN CASE WHEN coalesce((p_spec->'after'->>'inclusive')::boolean, false) THEN '<=' ELSE '<' END
        ELSE CASE WHEN coalesce((p_spec->'after'->>'inclusive')::boolean, false) THEN '>=' ELSE '>' END END,
      p_spec->'after'->>'id');
  END IF;

  EXECUTE format(
    'SELECT coalesce(jsonb_agg(jsonb_build_object(''id'', q.doc_id, ''data'', q.data) ORDER BY q.rn), ''[]''::jsonb) FROM ('
    || 'SELECT d.doc_id, d.data, row_number() OVER (ORDER BY %1$s) AS rn FROM public.fs_documents d WHERE %2$s ORDER BY %1$s %3$s OFFSET %4$s) q',
    ord, cond, CASE WHEN lim IS NULL THEN '' ELSE format('LIMIT %s', greatest(lim, 0)) END, greatest(off, 0))
  INTO result;
  RETURN result;
END;
$$;

-- How many records each top-level collection holds (used to check the copy).
CREATE OR REPLACE FUNCTION public.fs_stats()
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM public.fs_documents),
    'collections', coalesce((
      SELECT jsonb_object_agg(c, n) FROM (
        SELECT split_part(collection, '/', 1) AS c, count(*) AS n FROM public.fs_documents GROUP BY 1
      ) s), '{}'::jsonb));
$$;

-- Which store is live and how far the copy has got (read by the website).
CREATE OR REPLACE FUNCTION public.fs_state()
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce((
    SELECT jsonb_build_object('mode', mode, 'copy', copy, 'updated_at', updated_at)
    FROM public.fs_store_state WHERE id = 1), jsonb_build_object('mode', 'firestore', 'copy', '{}'::jsonb));
$$;

-- Progress written by scripts/migrate-firestore-to-cloud.ts (merged into copy).
CREATE OR REPLACE FUNCTION public.fs_record_copy(p_copy jsonb)
RETURNS jsonb LANGUAGE sql SET search_path = public AS $$
  UPDATE public.fs_store_state
     SET copy = copy || coalesce(p_copy, '{}'::jsonb), updated_at = now()
   WHERE id = 1
  RETURNING jsonb_build_object('mode', mode, 'copy', copy, 'updated_at', updated_at);
$$;

-- Switches the live store. 'postgres' is refused until a copy has completed.
CREATE OR REPLACE FUNCTION public.fs_set_mode(p_mode text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  st public.fs_store_state;
BEGIN
  SELECT * INTO st FROM public.fs_store_state WHERE id = 1 FOR UPDATE;
  IF p_mode = 'postgres' AND coalesce(st.copy->>'status', '') <> 'complete' THEN
    RAISE EXCEPTION 'The Firestore copy has not completed; cutover refused.';
  END IF;
  UPDATE public.fs_store_state SET mode = p_mode, updated_at = now() WHERE id = 1 RETURNING * INTO st;
  RETURN jsonb_build_object('mode', st.mode, 'copy', st.copy, 'updated_at', st.updated_at);
END;
$$;

REVOKE ALL ON FUNCTION public.fs_state(), public.fs_record_copy(jsonb), public.fs_set_mode(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fs_state(), public.fs_record_copy(jsonb), public.fs_set_mode(text)
  TO service_role;

REVOKE ALL ON FUNCTION public.fs_nest(text[], jsonb), public.fs_get(text[]), public.fs_commit(jsonb),
  public.fs_mirror(jsonb), public.fs_mirror_delete(text[], timestamptz), public.fs_list(text, integer, text),
  public.fs_query(jsonb), public.fs_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fs_nest(text[], jsonb), public.fs_get(text[]), public.fs_commit(jsonb),
  public.fs_mirror(jsonb), public.fs_mirror_delete(text[], timestamptz), public.fs_list(text, integer, text),
  public.fs_query(jsonb), public.fs_stats() TO service_role;
