
import { Link } from "@tanstack/react-router";
import {
  Home,
  GraduationCap,
  ClipboardList,
  MessagesSquare,
  CalendarDays,
  MoreHorizontal,
  ShieldCheck,
  Users,
  TrendingUp,
} from "lucide-react";

const navigation = [
  { to: "/", label: "الرئيسية", Icon: Home },
  { to: "/academy", label: "الأكاديمية", Icon: GraduationCap },
  { to: "/polls", label: "الاستطلاعات", Icon: ClipboardList },
  { to: "/forum", label: "المنتدى", Icon: MessagesSquare },
  { to: "/events", label: "الفعاليات", Icon: CalendarDays },
  { to: "/more", label: "المزيد", Icon: MoreHorizontal },
] as const;

export function OfficesAtlasFooter() {
  return (
    <footer className="offices-atlas-footer" dir="rtl">
      <div className="offices-values">
        <div>
          <ShieldCheck />
          <span>
            <strong>أمان وشفافية</strong>
            <small>في كل خطوة</small>
          </span>
        </div>

        <div>
          <Users />
          <span>
            <strong>مشاركة مجتمعية</strong>
            <small>من أجل مستقبل أفضل</small>
          </span>
        </div>

        <div>
          <TrendingUp />
          <span>
            <strong>من أجل عراق أفضل</strong>
            <small>معاً نحقق التغيير</small>
          </span>
        </div>
      </div>

      <nav className="offices-bottom-nav" aria-label="التنقل الرئيسي">
        {navigation.map(({ to, label, Icon }) => (
          <Link key={to} to={to}>
            <Icon size={23} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </footer>
  );
}
