# ربط زر الدفع بصفحة تفاصيل الدورة الحالية

لا تستبدل `src/lib/academy.ts` بالكامل. أضف هذا الاستيراد إلى أعلى `src/routes/academy.$courseId.tsx`:

```tsx
import { AcademyCheckoutCard } from "@/components/academy/AcademyCheckoutCard";
```

داخل قسم تفاصيل الدورة، بعد وصف الدورة، استخدم هذا المكوّن بدلاً من كتلة زر `Join this course` القديمة عندما لا يكون الطالب مسجلاً:

```tsx
{progress.data?.enrolled ? (
  <div className="mt-4 space-y-2">
    <Progress value={progress.data.percent} />
    <p className="text-xs text-muted-foreground">
      {progress.data.percent}% complete — {progress.data.lessons_done} of {progress.data.lessons_total} lessons
    </p>
    <Button
      className="w-full"
      onClick={() => navigate({ to: "/academy/learn/$courseId", params: { courseId } })}
    >
      {progress.data.percent > 0 ? "Continue learning" : "Start learning"}
    </Button>
  </div>
) : (
  <AcademyCheckoutCard courseId={courseId} />
)}
```

المكوّن يتولى التسجيل المجاني عبر RPC الحالي، وطلب الدفع للدورات التي لها سعر إيجابي في `academy_course_prices`. لا تضف زر التسجيل القديم بجانبه، حتى لا تظهر دعوتان للانضمام.

بعد نجاح webhook أو الاستعلام من بوابة الدفع، ينشئ الخادم التسجيل في `course_enrollments`. لا تضف أي منطق في المتصفح يكتب `status = paid` أو ينشئ التسجيل المدفوع مباشرة.

## إضافة صفحة الفوترة

انسخ `merge/src/routes/academy.billing.tsx` إلى `src/routes/academy.billing.tsx`، وانسخ `merge/src/lib/academy-payment-providers.ts` إلى `src/lib/academy-payment-providers.ts`، ثم شغّل فحص TypeScript/بناء المشروع. إن كان Route Tree مولداً تلقائياً، اتركه يعيد توليد نفسه. لا تعدّل `routeTree.gen.ts` يدوياً قبل تجربة أداة البناء المعتمدة في المشروع.


## إدراج أدوات الإدارة

انسخ `merge/src/components/admin/AcademyBillingAdminPanel.tsx` إلى `src/components/admin/AcademyBillingAdminPanel.tsx`. داخل واجهة إدارة الأكاديمية الحالية، أضف الاستيراد:

```tsx
import { AcademyBillingAdminPanel } from "@/components/admin/AcademyBillingAdminPanel";
```

ثم اعرض المكوّن في تبويب فوترة محمي بدور `academy_manager` أو `super_admin`. لا تضع هذا المكوّن في صفحات الطلاب. تفرض Edge Function وفحوص RLS التحقق من الدور على الخادم أيضاً.
