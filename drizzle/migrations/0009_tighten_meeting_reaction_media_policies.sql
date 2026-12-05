DROP POLICY IF EXISTS "Signed-in members can see participants" ON public.meeting_participants;
CREATE POLICY "Meeting members can see participants" ON public.meeting_participants FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.meeting_role(meeting_id, auth.uid()) IS NOT NULL OR public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "Signed-in members can see requests" ON public.meeting_speak_requests;
CREATE POLICY "Requester and managers can see requests" ON public.meeting_speak_requests FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.meeting_role(meeting_id, auth.uid()) IN ('creator','admin'));

DROP POLICY IF EXISTS "reactions readable" ON public.discussion_reactions;
CREATE POLICY "own reactions readable" ON public.discussion_reactions FOR SELECT TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "academy staff update media" ON storage.objects;
CREATE POLICY "academy staff update media" ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'academy-media' AND (public.can_manage(auth.uid(), 'academy_manager'::public.app_role) OR EXISTS (SELECT 1 FROM public.courses c WHERE c.id::text = (storage.foldername(objects.name))[2] AND c.instructor_id = auth.uid())))
WITH CHECK (bucket_id = 'academy-media' AND (public.can_manage(auth.uid(), 'academy_manager'::public.app_role) OR EXISTS (SELECT 1 FROM public.courses c WHERE c.id::text = (storage.foldername(objects.name))[2] AND c.instructor_id = auth.uid())));