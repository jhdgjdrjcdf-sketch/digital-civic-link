DROP POLICY IF EXISTS "office images readable" ON storage.objects;
DROP POLICY IF EXISTS "academy cover files are readable" ON storage.objects;
CREATE POLICY "office images staff read" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'office-images' AND public.can_manage(auth.uid(), 'content_admin'::public.app_role));