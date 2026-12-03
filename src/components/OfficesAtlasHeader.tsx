
import { Link } from "@tanstack/react-router";
import {
  Sprout,
  Bell,
  Globe,
  ChevronDown,
  MapPin,
  List,
  Users,
  Landmark,
  Search,
} from "lucide-react";

import heroImage from "@/assets/hero-new.jpg";

type Props = {
  search: string;
  onSearchChange: (value: string) => void;
  view: "map" | "list";
  onViewChange: (value: "map" | "list") => void;
};

export function OfficesAtlasHeader({
  search,
  onSearchChange,
  view,
  onViewChange,
}: Props) {
  return (
    <header className="offices-atlas-header" dir="rtl">
      <div className="offices-hero">
   <div
  className="offices-hero-image"
  style={{ backgroundImage: `url(${heroImage})` }}
/>
        <div className="offices-brand">
          <div className="offices-brand-symbol">
            <Sprout size={48} strokeWidth={1.5} />
          </div>

          <div>
            <h1>تجمع الفاو زاخو</h1>
            <p>Digital Civic Link</p>
            <span>ثورة فكر – ثورة تصحيح</span>
          </div>
        </div>

        <div className="offices-header-actions">
          <button aria-label="الإشعارات" type="button">
            <Bell size={19} />
          </button>

          <button aria-label="اللغة" type="button">
            <Globe size={19} />
          </button>

          <Link to="/account" aria-label="الحساب">
            <span className="offices-avatar">DCL</span>
          </Link>
        </div>
      </div>

      <div className="offices-nav">
        <div className="offices-nav-links">
          <a className="is-active" href="#atlas-map">
            <MapPin size={17} />
            الخرائط
          </a>

          <button
            type="button"
            className={view === "list" ? "is-active" : ""}
            onClick={() => onViewChange("list")}
          >
            <List size={17} />
            القائمة
          </button>

          <button
            type="button"
            onClick={() => onViewChange("list")}
          >
            <Users size={17} />
            المرشحون
          </button>

          <button
            type="button"
            onClick={() =>
              document
                .getElementById("atlas-filters")
                ?.scrollIntoView({ behavior: "smooth" })
            }
          >
            <Landmark size={17} />
            المحافظات
            <ChevronDown size={14} />
          </button>
        </div>

        <label className="offices-header-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) =>
              onSearchChange(event.target.value)
            }
            placeholder="ابحث عن محافظة، مكتب أو مرشح..."
          />
        </label>
      </div>
    </header>
  );
}
