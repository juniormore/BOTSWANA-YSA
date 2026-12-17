-- Volunteers (user, 2026-12-17): see room pairs read-only, update contact details and confirm gender at the desk.
-- User's choices: contact = phone + emergency contact (not email: an email change re-sends the pass, D-034);
-- gender = confirm the recorded gender only (a change would break the room pair, D-028); rooms = pairs +
-- locations, no print. The room tables and registrations stay organiser-read-only: volunteers get these
-- two functions instead.
-- NOT applied to live until the user approves.

-- The check-in card carries gender, so the desk can confirm it.
ALTER TYPE public.checkin_card ADD ATTRIBUTE gender text;
ALTER TYPE public.checkin_card ADD ATTRIBUTE gender_confirmed boolean;

CREATE OR REPLACE FUNCTION private.card_of(r public.registrations) RETURNS public.checkin_card
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT ROW(r.id, r.registration_number, r.full_name, r.preferred_name, r.branch_ward, r.stake,
             r.phone, r.profile_photo_path, r.emergency_name, r.emergency_phone, r.relationship,
             r.allergy, r.diet, coalesce(r.checked_in, false), r.checked_in_at, r.verified,
             (NOT r.gender_confirmed OR r.gender IS NULL
              OR (r.source = 'organiser' AND (r.phone IS NULL OR r.emergency_phone IS NULL))),
             m.room_no IS NOT NULL,
             (SELECT pl.place FROM public.room_places pl WHERE pl.room_no = m.room_no),
             (SELECT x.full_name FROM public.room_members om JOIN public.registrations x ON x.id = om.registration_id
               WHERE om.room_no = m.room_no AND om.registration_id <> r.id LIMIT 1),
             r.gender, r.gender_confirmed)::public.checkin_card
    FROM (SELECT (SELECT rm.room_no FROM public.room_members rm WHERE rm.registration_id = r.id) AS room_no) m
$$;
REVOKE EXECUTE ON FUNCTION private.card_of(public.registrations) FROM public, anon, authenticated;

-- Staff (volunteers + organisers): phone, emergency contact, and confirming the gender on record.
-- Anything else is refused. Returns the updated card for the desk.
CREATE FUNCTION public.update_contact(registration_id uuid, changes jsonb) RETURNS public.checkin_card
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE k text; g text; r public.registrations;
BEGIN
  IF NOT private.is_staff() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(changes) <> 'object' THEN
    RAISE EXCEPTION 'changes must be an object' USING ERRCODE = '22023';
  END IF;
  FOR k IN SELECT jsonb_object_keys(changes) LOOP
    IF NOT k = ANY (ARRAY['phone', 'emergency_name', 'emergency_phone', 'relationship', 'gender_confirmed']) THEN
      RAISE EXCEPTION 'field % can only be changed by an organiser', k USING ERRCODE = '42501';
    END IF;
  END LOOP;
  IF changes ? 'gender_confirmed' THEN
    IF changes -> 'gender_confirmed' <> 'true'::jsonb THEN
      RAISE EXCEPTION 'only an organiser can mark a gender as not confirmed' USING ERRCODE = '42501';
    END IF;
    SELECT x.gender INTO g FROM public.registrations x WHERE x.id = update_contact.registration_id;
    IF g IS NULL THEN
      RAISE EXCEPTION 'no gender recorded: an organiser must set it' USING ERRCODE = '22023';
    END IF;
  END IF;
  PERFORM private.apply_person_changes(update_contact.registration_id, changes);
  SELECT * INTO r FROM public.registrations x WHERE x.id = update_contact.registration_id;
  RETURN private.card_of(r);
END $$;

-- Staff: every verified attendee with their room (null = no room yet) and the room's location. No dates of
-- birth, phones or emails. Read-only.
CREATE FUNCTION public.room_list()
RETURNS TABLE (registration_id uuid, registration_number text, full_name text, preferred_name text,
               gender text, gender_confirmed boolean, branch_ward text, stake text, room_no int, place text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_staff() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT r.id, r.registration_number, r.full_name, r.preferred_name, r.gender, r.gender_confirmed,
           r.branch_ward, r.stake, m.room_no, pl.place
      FROM public.registrations r
      LEFT JOIN public.room_members m ON m.registration_id = r.id
      LEFT JOIN public.room_places pl ON pl.room_no = m.room_no
     WHERE r.verified
     ORDER BY r.full_name;
END $$;

REVOKE EXECUTE ON FUNCTION public.update_contact(uuid, jsonb), public.room_list() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_contact(uuid, jsonb), public.room_list() TO authenticated;
