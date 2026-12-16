-- Room on the pass (user, 2026-12-16): once a participant is checked in, their pass page shows who they
-- share a room with (name + ward/stake) and where the room is, once organisers have typed it in.
-- NOT applied to live until the user approves.

-- Where each room is (free text typed by organisers, e.g. "Room 214, Block B"). Keyed by the pair number
-- in room_members: a swap keeps the place with the room, "Start again" (save_room_pairs) clears all places.
CREATE TABLE public.room_places (
  room_no int PRIMARY KEY,
  place text NOT NULL CHECK (char_length(place) BETWEEN 1 AND 80),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL
);
ALTER TABLE public.room_places ENABLE ROW LEVEL SECURITY;
CREATE POLICY room_places_organiser_read ON public.room_places FOR SELECT TO authenticated
  USING ((SELECT private.is_organiser()));
REVOKE ALL ON public.room_places FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.room_places FROM authenticated;

-- A room that has nobody left in it loses its place, so a new room that reuses its number starts empty.
-- Runs after every delete/update on room_members (save_room_pairs, move_to_room, someone unverified).
CREATE FUNCTION private.drop_empty_room_places() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.room_places p
   WHERE NOT EXISTS (SELECT 1 FROM public.room_members m WHERE m.room_no = p.room_no);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION private.drop_empty_room_places() FROM public, anon, authenticated;
CREATE TRIGGER room_members_drop_empty_places AFTER DELETE OR UPDATE ON public.room_members
  FOR EACH STATEMENT EXECUTE FUNCTION private.drop_empty_room_places();

-- Organisers set or clear (empty text) where a room is.
CREATE FUNCTION public.set_room_place(room int, place text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE p text := nullif(btrim(regexp_replace(coalesce(place, ''), '\s+', ' ', 'g')), '');
BEGIN
  IF NOT private.is_organiser() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p IS NULL THEN
    DELETE FROM public.room_places WHERE room_no = room;
    RETURN;
  END IF;
  IF char_length(p) > 80 THEN
    RAISE EXCEPTION 'keep the room location under 80 characters' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.room_members WHERE room_no = room) THEN
    RAISE EXCEPTION 'that room does not exist' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.room_places (room_no, place, updated_by) VALUES (room, p, auth.uid())
    ON CONFLICT (room_no) DO UPDATE
      SET place = excluded.place, updated_at = now(), updated_by = excluded.updated_by;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_room_place(int, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_room_place(int, text) TO authenticated;

-- The pass now also returns the room, but only once the pass holder is checked in (user's choice).
-- has_room: they are in a room pair. roommate_*: the other person in the pair (null when alone).
-- room_place: null until organisers type it. Return type changes, so drop and recreate.
DROP FUNCTION public.get_pass(text);
CREATE FUNCTION public.get_pass(token text)
RETURNS TABLE (full_name text, preferred_name text, registration_number text,
               branch_ward text, stake text, checked_in boolean,
               has_room boolean, room_place text,
               roommate_name text, roommate_ward text, roommate_stake text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT r.full_name, r.preferred_name, r.registration_number, r.branch_ward, r.stake,
         coalesce(r.checked_in, false),
         CASE WHEN coalesce(r.checked_in, false) THEN m.room_no IS NOT NULL END,
         CASE WHEN coalesce(r.checked_in, false) THEN pl.place END,
         CASE WHEN coalesce(r.checked_in, false) THEN o.full_name END,
         CASE WHEN coalesce(r.checked_in, false) THEN o.branch_ward END,
         CASE WHEN coalesce(r.checked_in, false) THEN o.stake END
    FROM public.registrations r
    LEFT JOIN public.room_members m ON m.registration_id = r.id
    LEFT JOIN public.room_places pl ON pl.room_no = m.room_no
    LEFT JOIN LATERAL (
      SELECT x.full_name, x.branch_ward, x.stake
        FROM public.room_members om JOIN public.registrations x ON x.id = om.registration_id
       WHERE om.room_no = m.room_no AND om.registration_id <> r.id
       LIMIT 1) o ON true
   WHERE token ~ '^[0-9a-f]{32}$' AND r.pass_token = token
$$;
REVOKE EXECUTE ON FUNCTION public.get_pass(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_pass(text) TO anon, authenticated;
