import { useEffect, useState } from "react";
import { Check, RotateCcw, Save, UserRound, WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { Avatar3DViewer } from "./Avatar3DViewer";
import {
  DEFAULT_AVATAR,
  HAIR_OPTIONS,
  OUTFIT_OPTIONS,
  type AvatarConfig,
  type AvatarGender,
} from "./avatar-types";
import "./avatar-studio.css";

const SKIN_TONES = ["#f1c7a5", "#dca77f", "#bd805c", "#87563f"];
const HAIR_COLORS = ["#30221f", "#171717", "#5a392a", "#7b5b3c"];

export function AvatarStudio() {
  const [config, setConfig] = useState<AvatarConfig>(DEFAULT_AVATAR);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [modelUrl, setModelUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadAvatar() {
      setLoading(true);
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !authData.user) {
        setUserId(null);
        setLoading(false);
        return;
      }
      setUserId(authData.user.id);
      const { data, error } = await supabase
        .from("avatar_profiles")
        .select("avatar_config, model_path")
        .eq("user_id", authData.user.id)
        .maybeSingle();
      if (!active) return;
      if (!error && data) {
        const row = data as { avatar_config?: Partial<AvatarConfig>; model_path?: string | null };
        setConfig({ ...DEFAULT_AVATAR, ...(row.avatar_config ?? {}) });
        if (row.model_path) {
          const { data: signed } = await supabase.storage
            .from("avatar-assets")
            .createSignedUrl(row.model_path, 60 * 30);
          if (active && signed?.signedUrl) setModelUrl(signed.signedUrl);
        }
      }
      setLoading(false);
    }
    void loadAvatar();
    return () => {
      active = false;
    };
  }, []);

  const update = <K extends keyof AvatarConfig>(key: K, value: AvatarConfig[K]) => {
    setConfig((current) => ({ ...current, [key]: value }));
    setMessage(null);
  };

  async function saveAvatar() {
    if (!userId) {
      setMessage("يرجى تسجيل الدخول أولاً لحفظ شخصيتك.");
      return;
    }
    setSaving(true);
    setMessage(null);
    const { error } = await supabase.from("avatar_profiles").upsert(
      {
        user_id: userId,
        avatar_config: {
          gender: config.gender,
          hairstyle: config.hairstyle,
          outfit: config.outfit,
          hairColor: config.hairColor,
          skinTone: config.skinTone,
          outfitColor: config.outfitColor,
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    setSaving(false);
    setMessage(error ? `تعذر الحفظ: ${error.message}` : "تم حفظ شخصيتك بنجاح.");
  }

  function resetAvatar() {
    setConfig(DEFAULT_AVATAR);
    setMessage("تمت إعادة الإعدادات الافتراضية. احفظ التغييرات لتثبيتها.");
  }

  return (
    <main className="dcl-avatar-studio" dir="rtl">
      <header className="dcl-avatar-header">
        <div>
          <span className="dcl-avatar-eyebrow">DCL DIGITAL IDENTITY</span>
          <h1>استوديو شخصيتي</h1>
          <p>أنشئ شخصيتك الافتراضية واحفظها لترافقك في المنصة.</p>
        </div>
        <span className="dcl-avatar-mark">
          <WandSparkles size={18} /> DCL Avatar
        </span>
      </header>

      <div className="dcl-avatar-layout">
        <section className="dcl-avatar-preview-card">
          <div className="dcl-avatar-preview-top">
            <span>معاينة مباشرة</span>
            <span>360°</span>
          </div>
          {loading ? (
            <div className="dcl-avatar-loading">جارٍ تحميل الشخصية...</div>
          ) : (
            <Avatar3DViewer config={config} modelUrl={modelUrl} />
          )}
          <p className="dcl-avatar-preview-hint">اسحب لتدوير الشخصية واستخدم عجلة التكبير.</p>
        </section>

        <section className="dcl-avatar-controls">
          <div className="dcl-avatar-control-section">
            <h2>
              <UserRound size={17} /> نوع الشخصية
            </h2>
            <div className="dcl-avatar-choice-grid">
              {(["male", "female"] as AvatarGender[]).map((gender) => (
                <button
                  key={gender}
                  type="button"
                  className={
                    config.gender === gender ? "dcl-avatar-choice is-selected" : "dcl-avatar-choice"
                  }
                  onClick={() => update("gender", gender)}
                >
                  <span className="dcl-avatar-choice-icon">{gender === "male" ? "♂" : "♀"}</span>
                  <span>{gender === "male" ? "ذكر" : "أنثى"}</span>
                  {config.gender === gender && <Check size={15} />}
                </button>
              ))}
            </div>
          </div>

          <div className="dcl-avatar-control-section">
            <h2>تسريحة الشعر</h2>
            <div className="dcl-avatar-chip-row">
              {HAIR_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={
                    config.hairstyle === option.value
                      ? "dcl-avatar-chip is-selected"
                      : "dcl-avatar-chip"
                  }
                  onClick={() => update("hairstyle", option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <div className="dcl-avatar-swatches">
              <span>لون الشعر</span>
              {HAIR_COLORS.map((color) => (
                <button
                  key={color}
                  aria-label={`لون الشعر ${color}`}
                  type="button"
                  className={
                    config.hairColor === color
                      ? "dcl-avatar-swatch is-selected"
                      : "dcl-avatar-swatch"
                  }
                  style={{ backgroundColor: color }}
                  onClick={() => update("hairColor", color)}
                />
              ))}
            </div>
          </div>

          <div className="dcl-avatar-control-section">
            <h2>لون البشرة</h2>
            <div className="dcl-avatar-swatches">
              {SKIN_TONES.map((color) => (
                <button
                  key={color}
                  aria-label={`لون البشرة ${color}`}
                  type="button"
                  className={
                    config.skinTone === color
                      ? "dcl-avatar-swatch is-selected"
                      : "dcl-avatar-swatch"
                  }
                  style={{ backgroundColor: color }}
                  onClick={() => update("skinTone", color)}
                />
              ))}
            </div>
          </div>

          <div className="dcl-avatar-control-section">
            <h2>الملابس</h2>
            <div className="dcl-avatar-outfit-list">
              {OUTFIT_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={
                    config.outfit === option.value
                      ? "dcl-avatar-outfit is-selected"
                      : "dcl-avatar-outfit"
                  }
                  onClick={() => {
                    update("outfit", option.value);
                    update("outfitColor", option.color);
                  }}
                >
                  <span
                    className="dcl-avatar-outfit-dot"
                    style={{ backgroundColor: option.color }}
                  />
                  <span>{option.label}</span>
                  {config.outfit === option.value && <Check size={16} />}
                </button>
              ))}
            </div>
          </div>

          <div className="dcl-avatar-actions">
            <Button onClick={saveAvatar} disabled={saving || loading}>
              <Save size={16} /> {saving ? "جارٍ الحفظ..." : "حفظ الشخصية"}
            </Button>
            <Button variant="outline" onClick={resetAvatar}>
              <RotateCcw size={16} /> إعادة ضبط
            </Button>
          </div>
          {message && (
            <p role="status" className="dcl-avatar-message">
              {message}
            </p>
          )}
          {!userId && !loading && (
            <p className="dcl-avatar-message">
              يمكنك تجربة التخصيص، لكن يلزم تسجيل الدخول لحفظ الشخصية.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
