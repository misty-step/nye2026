import {
  BookOpen, Clapperboard, Cpu, Crown, Flame, Gamepad2, Globe, Hash, Landmark, Laugh, Medal, Music, Newspaper, Popcorn,
  Quote, Rocket, Shuffle, Sparkles, Star, TrendingUp, Trophy, Tv, UserMinus, Utensils, Zap, type LucideIcon,
} from "lucide-react";

const draw = (name: string, Glyph: LucideIcon) => ({ size = 18 }: { size?: number }) =>
  <Glyph size={size} strokeWidth={2} data-lucide={name} aria-hidden="true" />;
export const CrownIcon = draw("crown", Crown);
export const FlameIcon = draw("flame", Flame);
export const ShuffleIcon = draw("shuffle", Shuffle);
export const TvIcon = draw("tv", Tv);
export const RemoveIcon = draw("user-minus", UserMinus);

/** Packs may name an icon or bring an emoji. Either way something good shows up. */
const NAMED: [RegExp, LucideIcon][] = [
  [/film|movie|clapper/, Clapperboard], [/popcorn|tv|stream|screen/, Popcorn], [/music|mic|headphone|disc/, Music],
  [/trophy|sport|ball/, Trophy], [/medal|award/, Medal], [/rocket|space|science|atom|flask|telescope/, Rocket],
  [/cpu|tech|bot|chip|brain|code/, Cpu], [/game|joystick/, Gamepad2], [/globe|world|earth|map/, Globe],
  [/landmark|politic|vote|gavel/, Landmark], [/laugh|meme|smile|internet/, Laugh], [/food|utensil|chef|pizza/, Utensils],
  [/book|art|palette|theat/, BookOpen], [/trend|money|business|market|chart/, TrendingUp], [/hash|number|record/, Hash], [/quote|viral|speech/, Quote],
  [/news/, Newspaper], [/zap|bolt/, Zap], [/star/, Star],
];
export function CategoryIcon({ icon, size = 20 }: { icon: string; size?: number }) {
  if (icon && !/^[\w-]+$/.test(icon)) return <span className="emoji" style={{ fontSize: size }} aria-hidden="true">{icon}</span>;
  const Glyph = NAMED.find(([pattern]) => pattern.test(icon.toLowerCase()))?.[1] ?? Sparkles;
  return <Glyph size={size} strokeWidth={2} data-lucide={icon || "sparkles"} aria-hidden="true" />;
}
