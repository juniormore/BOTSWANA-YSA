-- Instant check-in on the participant's pass (user, 2026-12-16): when someone is checked in (or the check-in
-- is undone), the database sends a Realtime Broadcast to the topic "pass:<pass token>". The open pass page
-- listens on that topic and reloads its data at once (it still polls as a fallback).
-- The payload holds nothing personal ({"checked_in": true|false}); the topic is only known to whoever has the
-- pass link. A broadcast that fails never blocks or undoes the check-in.
-- Docs: https://supabase.com/docs/guides/realtime/broadcast (realtime.send, public topic).
-- NOT applied to live until the user approves.
CREATE FUNCTION private.broadcast_check_in() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.pass_token IS NOT NULL THEN
    BEGIN
      PERFORM realtime.send(jsonb_build_object('checked_in', coalesce(NEW.checked_in, false)),
                            'check-in', 'pass:' || NEW.pass_token, false);
    EXCEPTION WHEN OTHERS THEN
      NULL; -- never let the live update break check-in
    END;
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION private.broadcast_check_in() FROM public, anon, authenticated;
CREATE TRIGGER registrations_broadcast_check_in AFTER UPDATE OF checked_in ON public.registrations
  FOR EACH ROW WHEN (OLD.checked_in IS DISTINCT FROM NEW.checked_in)
  EXECUTE FUNCTION private.broadcast_check_in();
