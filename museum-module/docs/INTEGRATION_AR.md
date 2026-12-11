# دمج الحزمة داخل Digital Civic Link

1. انسخ `frontend/VirtualMuseum.tsx` و`frontend/exhibits.ts` و`frontend/museum.css` إلى `src/features/virtual-museum/`.
2. اجعل ملف `src/routes/museum.tsx` مطابقاً لـ `frontend/museum.route.tsx`.
3. إذا كان `routeTree.gen.ts` مولداً تلقائياً، شغّل خادم التطوير أو أمر التوليد المعتمد في مشروعك. لا تعدله يدوياً.
4. أضف متغيراً اختيارياً:
   `VITE_MUSEUM_API_URL=http://localhost:5080`
   وإذا لم تضفه، ستستخدم الواجهة بيانات fallback محلية.
5. في API، اضبط `FRONTEND_ORIGINS` على عناوين الواجهة المنشورة، مفصولة بفواصل.
6. انشر API على خدمة تدعم ASP.NET Core 8. نشر واجهة Vercel لا ينشر API تلقائياً.
7. لا تربط C++ أو Rust أو Kotlin بطلبات الصفحة المباشرة. شغّلها في pipeline تجهيز المحتوى أو CI.
8. استبدل النصوص والسنوات والوثائق التجريبية بمصادر موثقة ومصرح بنشرها.
