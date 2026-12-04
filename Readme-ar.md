# DCL Avatar Studio – المرحلة الأولى

هذه حزمة إضافة مستقلة لمشروع Digital Civic Link. تتضمن استوديو تخصيص أولي، عارضاً ثلاثي الأبعاد مبنياً على Three.js، حفظاً في Supabase، بطاقة ملف شخصي، وترحيلاً منفصلاً لقاعدة البيانات.

> ملاحظة صريحة: العارض الحالي ينشئ شخصية ثلاثية الأبعاد أولية من أشكال هندسية داخل Three.js حتى تعمل المعاينة مباشرة دون انتظار ملفات خارجية. هذا ليس بديلاً عن نماذج VRM/GLB احترافية نهائية. يدعم العارض تحميل GLB عند توفير `modelUrl`، ويجب توفير نموذج ذكر ونموذج أنثى مرخصين للإنتاج للحصول على جودة قريبة من المرجع البصري.

## أين تضع الملفات؟

انسخ محتويات المجلدات إلى جذر مشروعك مع الحفاظ على المسارات:

- `src/components/avatar/*` إلى `src/components/avatar/`
- `src/routes/avatar-studio.tsx` إلى `src/routes/avatar-studio.tsx`
- `supabase/migrations/20261205010000_avatar_studio.sql` إلى مجلد migrations الحالي.

لا تستبدل ملفات موجودة. هذه مسارات جديدة.

## تثبيت Three.js

من جذر المشروع:

```bash
bun add three
```

## إضافة صفحة استوديو الشخصية

TanStack Router في مشروعك يستخدم file-based routes. بعد وضع `src/routes/avatar-studio.tsx` شغّل بيئة التطوير أو build ليعيد مولّد المسارات إنشاء `src/routeTree.gen.ts` تلقائياً. لا تعدّل `routeTree.gen.ts` يدوياً.

الرابط الجديد:

`/avatar-studio`

## ربط بطاقة الشخصية بالملف الشخصي

في `src/routes/account.tsx` أضف الاستيراد التالي بجانب بقية الاستيرادات:

```tsx
import { AvatarProfileCard } from "@/components/avatar/AvatarProfileCard";
```

ثم أضف `<AvatarProfileCard />` داخل `<div className="space-y-6">` بعد قسم معلومات الحساب مباشرة وقبل قسم الشهادات:

```tsx
<AvatarProfileCard />
```

لا تستبدل الملف كله؛ أضف الاستيراد والمكوّن فقط.

## تطبيق قاعدة البيانات

1. افتح Supabase Dashboard للمشروع الصحيح.
2. افتح SQL Editor.
3. راجع ملف `supabase/migrations/20261205010000_avatar_studio.sql` ثم نفّذه مرة واحدة.
4. تأكد من ظهور `public.avatar_profiles` ومن وجود bucket باسم `avatar-assets` وهو private.

الترحيل إضافي ولا يعدل جداول الحسابات أو العضوية أو الأكاديمية. سيخزن إعدادات الشخصية فقط. لا توجد حاجة إلى مفاتيح سرية جديدة.

## C# و C++ و C

هذه الأدوات اختيارية وليست مطلوبة لتشغيل Avatar Studio في المتصفح:

- C#: خدمة تحقق مستقلة في `optional-tools/csharp/AvatarValidation.Api`. لا تنشرها ولا توصلها بالواجهة قبل إضافة مصادقة موثوقة وتحديد صلاحياتها.
- C++: مدقق أولي لرأس GLB في `optional-tools/cpp/glb_check.cpp`.
- C: مدقق أولي مماثل في `optional-tools/c/glb_check.c`.

أوامر تشغيل الأدوات:

```bash
# C# (يتطلب .NET 8 SDK)
cd optional-tools/csharp/AvatarValidation.Api
dotnet run

# C++ (من جذر الحزمة)
g++ -std=c++17 optional-tools/cpp/glb_check.cpp -o glb-check
./glb-check path/to/avatar.glb

# C (من جذر الحزمة)
gcc -std=c11 optional-tools/c/glb_check.c -o glb-check-c
./glb-check-c path/to/avatar.glb
```

مدققا C وC++ يتحققان من ترويسة GLB وطول الملف فقط؛ لا يثبتان سلامة جميع أجزاء GLB أو امتدادات VRM.

## المرجع

تمت دراسة `M3-org/CharacterStudio` كمرجع لفكرة الاستوديو القابل لتخصيص الشخصية، وفصل برنامج التخصيص عن حزم الأصول، ودعم glTF/VRM. لم يتم نسخ ملفات المشروع أو أصوله إلى هذه الحزمة.

- https://github.com/M3-org/CharacterStudio
- الترخيص المعلن للمشروع المرجعي: MIT. راجع الترخيص الأصلي قبل إعادة استخدام أي كود أو أصل منه.

## فحوصات قبل النشر

- جرّب `/avatar-studio` بحساب مسجل الدخول.
- بدّل الجنس والتسريحة والملابس والألوان.
- احفظ ثم حدّث الصفحة وتأكد من عودة الاختيارات.
- افتح `/account` وتأكد من ظهور بطاقة الشخصية.
- جرّب بحسابين مختلفين للتأكد من عزل بياناتهما عبر RLS.
- شغّل `bun run lint` و`bun run build`.

لا تنشر الترحيل قبل التأكد من أنك داخل مشروع Supabase الصحيح. لم تُنفذ هذه الحزمة على قاعدة بياناتك أو على Vercel.
