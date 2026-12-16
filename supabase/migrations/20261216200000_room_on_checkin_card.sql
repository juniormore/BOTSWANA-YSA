-- Room on the check-in card (user, 2026-12-16, option 2 of D-038): the desk can tell each person their
-- room location and roommate (also covers people without a pass email, Q-020). Staff only (volunteers +
-- organisers), through the existing staff functions; room tables stay organiser-read-only.
-- NOT applied to live until the user approves.
ALTER TYPE public.checkin_card ADD ATTRIBUTE has_room boolean;
ALTER TYPE public.checkin_card ADD ATTRIBUTE room_place text;
ALTER TYPE public.checkin_card ADD ATTRIBUTE roommate_name text;

-- Was IMMUTABLE; now reads the room tables, so STABLE. Runs inside the SECURITY DEFINER staff functions.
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
               WHERE om.room_no = m.room_no AND om.registration_id <> r.id LIMIT 1))::public.checkin_card
    FROM (SELECT (SELECT rm.room_no FROM public.room_members rm WHERE rm.registration_id = r.id) AS room_no) m
$$;
REVOKE EXECUTE ON FUNCTION private.card_of(public.registrations) FROM public, anon, authenticated;
