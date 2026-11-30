import type { ComponentType } from "react";
import {
  BookOpen,
  Clock,
  Flame,
  Languages,
  Library,
  Mic,
  PenLine,
  Target,
} from "lucide-react";
import type { LearningKind } from "@/core/dashboard/types";

export type IconComponent = ComponentType<{ className?: string; strokeWidth?: number }>;

/** Icons for the four overview statistics. */
export const STAT_ICONS = {
  vocabulary: Languages,
  streak: Flame,
  exercises: Target,
  studyTime: Clock,
} satisfies Record<string, IconComponent>;

/** Icons shared by "Continue learning" and "Recent activity" rows. */
export const KIND_ICONS: Record<LearningKind, IconComponent> = {
  vocabulary: Languages,
  grammar: BookOpen,
  exercise: PenLine,
  textbook: Library,
  pronunciation: Mic,
};
