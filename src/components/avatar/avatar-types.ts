export type AvatarGender = "male" | "female";
export type AvatarHair = "curly" | "straight" | "short" | "long";
export type AvatarOutfit = "formal" | "casual" | "academic";

export interface AvatarConfig {
  gender: AvatarGender;
  hairstyle: AvatarHair;
  outfit: AvatarOutfit;
  hairColor: string;
  skinTone: string;
  outfitColor: string;
}

export const DEFAULT_AVATAR: AvatarConfig = {
  gender: "male",
  hairstyle: "curly",
  outfit: "formal",
  hairColor: "#30221f",
  skinTone: "#dca77f",
  outfitColor: "#171b20",
};

export const HAIR_OPTIONS: { value: AvatarHair; label: string }[] = [
  { value: "curly", label: "مجعد" },
  { value: "straight", label: "ناعم" },
  { value: "short", label: "قصير" },
  { value: "long", label: "طويل" },
];

export const OUTFIT_OPTIONS: { value: AvatarOutfit; label: string; color: string }[] = [
  { value: "formal", label: "رسمي", color: "#171b20" },
  { value: "casual", label: "يومي", color: "#315c4b" },
  { value: "academic", label: "أكاديمي", color: "#203b63" },
];
