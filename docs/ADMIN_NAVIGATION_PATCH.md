# إضافة مركز الإشعارات إلى قائمة الإدارة

ملف `AdminNavigation.tsx` موجود مسبقاً في المستودع، ولذلك لا تتضمن هذه الحزمة نسخة بديلة منه. افتح:

`src/components/admin/AdminNavigation.tsx`

أضف `BellRing` إلى استيراد `lucide-react` الحالي من دون حذف الأيقونات الأخرى:

```tsx
import { BellRing } from "lucide-react";
```

أضف رابطاً داخل مجموعة روابط الإدارة الحالية وبنفس تنسيق الروابط المجاورة:

```tsx
<Link
  to="/admin/notifications"
  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold hover:bg-secondary"
>
  <BellRing className="size-4" />
  <span>مركز الإشعارات</span>
</Link>
```

إذا كان الملف يستورد `Link` مسبقاً، فلا تكرر الاستيراد. لا تستبدل مكوّن التنقل أو مجموعاته. افحص أنواع المسار في TanStack بعد إضافة الرابط، ثم شغّل `bun run build`.
