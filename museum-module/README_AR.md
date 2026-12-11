# DCL Virtual Museum — merged module

هذه الحزمة تجمع وحدة المتحف الأصلية مع تحسينات الأداء والبنية الاحترافية.

## ما الذي تم دمجه؟
- تم اعتماد واجهة React/Three.js المحسّنة في `src/VirtualMuseum.tsx` مع وضع أداء منخفض، تقليل DPR على الأجهزة المحمولة، قائمة قاعات بديلة، وتحميل البيانات من API مع fallback محلي.
- تم اعتماد CSS المحسّن في `src/museum.css`.
- تم اعتماد نموذج البيانات الموسع في `src/exhibits.ts` وإضافة قاعتين توضيحيتين جديدتين.
- تم ترقية API في `backend-dotnet/` إلى repository + cache + health check + endpoint للمعروض حسب المعرّف.
- تم الإبقاء على أداة C الأصلية، وإضافة أداة C++ لتوليد صور WebP في `native/cpp/thumbnail_tool/`.
- تم الإبقاء على `native/cpp/metadata_index.cpp` الأصلي كما هو.
- تمت إضافة أدوات Rust وKotlin والوثائق من حزمة التحسين.

## الملفات الأصلية المحفوظة
نسخ الملفات الأصلية التي استُبدلت موجودة في `legacy-original/` للرجوع إليها. لا تحذفها قبل اختبار النسخة المدمجة.

## الدمج داخل Digital Civic Link
1. انسخ محتويات `src/` إلى `src/features/virtual-museum/` في مشروعك.
2. لا تنسخ `integration/museum.route.tsx` حرفياً إذا كان لديك route موجود؛ استخدمه مرجعاً فقط. أنشئ/حدّث `src/routes/museum.tsx` حسب نمط TanStack الحالي:
   ```tsx
   import { createFileRoute } from "@tanstack/react-router";
   import VirtualMuseum from "@/features/virtual-museum/VirtualMuseum";
   export const Route = createFileRoute("/museum")({ component: VirtualMuseum });
   ```
3. من جذر المشروع ثبّت اعتماديات العرض إذا لم تكن مثبتة:
   ```bash
   bun add three @react-three/fiber @react-three/drei
   ```
4. أضف متغير البيئة `VITE_MUSEUM_API_URL` عند نشر API منفصلاً. تستخدم الواجهة API للمعروضات عند ضبطه، وتعرض بيانات محلية تجريبية فقط عند غيابه. إذا فشل API المضبوط، تعرض الواجهة خطأً ولا تستبدل بياناته ببيانات تجريبية. اضبط `FRONTEND_ORIGINS` في API على عناوين الواجهة المنشورة، مفصولة بفواصل.
5. انقل `backend-dotnet/` إلى خدمة مستقلة أو استضفها على بيئة تدعم .NET 8. لا تضع API .NET داخل Vercel frontend على افتراض أنه سيعمل تلقائياً.
6. شغّل `bun run build` واختبر صفحة `/museum` على الهاتف والكمبيوتر قبل الدمج إلى main.

## تنبيه بشأن الوظائف
- الواجهة المحسّنة تعتمد التحكم بالسحب والتقريب عبر OrbitControls بدلاً من تحكم WASD/Pointer Lock الأصلي. النسخة الأصلية محفوظة في `legacy-original/src/VirtualMuseum.tsx` إذا أردت الاحتفاظ بجولة WASD لاحقاً.
- لم يتم تغيير إعدادات الراوتر العامة أو AppShell أو ملفات Supabase.
- بيانات `exhibits.json` و`exhibits.ts` أمثلة توضيحية وليست سجلاً موثقاً لإنجازات حقيقية.
- أدوات C وC++ وRust وKotlin أدوات معالجة/فحص خارج المتصفح، ولا ترفع أداء Canvas مباشرة ولا تعمل تلقائياً داخل Vercel.
- هذه حزمة دمج مصدرية؛ لم يتم تشغيل build للمشروع الكامل أو نشر API. اختبرها قبل اعتمادها.

## المتطلبات
- Frontend: Bun + React + Three.js + React Three Fiber + Drei.
- API: .NET 8 SDK.
- C++ thumbnail tool: CMake + OpenCV.
- Rust validator: Rust stable + Cargo.
- Kotlin worker: JDK 17 + Gradle.
