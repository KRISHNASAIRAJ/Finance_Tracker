-- Migration 0060: put the Notes v2 tables on the realtime publication.
--
-- Migrations 0056/0057 created `note`/`folder` (and friends) with RLS but
-- never added them to `supabase_realtime`, so the web mirror could not see
-- mobile NotesV2 edits live (and vice-versa). Idempotent: only tables that
-- exist and are not already published get added.

DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['note', 'folder', 'tag', 'note_tag', 'note_link', 'attachment']
    LOOP
        IF EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = t
        ) AND NOT EXISTS (
            SELECT 1
            FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = t
        ) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
        END IF;
    END LOOP;
END $$;
