/**
 * Design system public surface.
 * Modules import from `@/ui` only — never from a component file directly,
 * so the system stays swappable and duplication stays impossible.
 */
export { cn } from "@/lib/cn";

/* Primitives — controls */
export { Button } from "./primitives/Button";
export type { ButtonProps, ButtonVariant, ButtonSize } from "./primitives/Button";
export { IconButton } from "./primitives/IconButton";
export type { IconButtonProps, IconButtonVariant, IconButtonSize } from "./primitives/IconButton";
export { Input } from "./primitives/Input";
export type { InputProps, FieldSize } from "./primitives/Input";
export { SearchInput } from "./primitives/SearchInput";
export type { SearchInputProps } from "./primitives/SearchInput";
export { Select } from "./primitives/Select";
export type { SelectProps, SelectOption } from "./primitives/Select";
export { Checkbox } from "./primitives/Checkbox";
export type { CheckboxProps } from "./primitives/Checkbox";
export { Radio } from "./primitives/Radio";
export type { RadioProps } from "./primitives/Radio";
export { Switch } from "./primitives/Switch";
export type { SwitchProps } from "./primitives/Switch";
export { Slider } from "./primitives/Slider";
export type { SliderProps } from "./primitives/Slider";
export { Tabs } from "./primitives/Tabs";
export type { TabsProps, TabItem } from "./primitives/Tabs";

/* Primitives — surfaces & content */
export { Card } from "./primitives/Card";
export type { CardProps } from "./primitives/Card";
export { Divider } from "./primitives/Divider";
export type { DividerProps } from "./primitives/Divider";
export { ScrollArea } from "./primitives/ScrollArea";
export type { ScrollAreaProps } from "./primitives/ScrollArea";
export { Badge } from "./primitives/Badge";
export type { BadgeProps } from "./primitives/Badge";
export { Tooltip } from "./primitives/Tooltip";
export type { TooltipProps, TooltipSide } from "./primitives/Tooltip";

/* Primitives — feedback */
export { Spinner } from "./primitives/Spinner";
export type { SpinnerProps } from "./primitives/Spinner";
export { ProgressBar } from "./primitives/ProgressBar";
export type { ProgressBarProps } from "./primitives/ProgressBar";
export { ProgressRing } from "./primitives/ProgressRing";
export type { ProgressRingProps } from "./primitives/ProgressRing";
export { Callout } from "./primitives/Callout";
export type { CalloutProps, CalloutTone } from "./primitives/Callout";
export { EmptyState } from "./primitives/EmptyState";
export type { EmptyStateProps } from "./primitives/EmptyState";
export { Modal } from "./primitives/Modal";
export type { ModalProps } from "./primitives/Modal";
export { ConfirmDialog } from "./primitives/ConfirmDialog";
export type { ConfirmDialogProps } from "./primitives/ConfirmDialog";

/* Layout */
export { AppShell } from "./layout/AppShell";
export type { AppShellProps } from "./layout/AppShell";
export { AppIdentity } from "./layout/AppIdentity";
export type { AppIdentityProps } from "./layout/AppIdentity";
export { PageContainer } from "./layout/PageContainer";
export type { PageContainerProps } from "./layout/PageContainer";
export { Section } from "./layout/Section";
export type { SectionProps } from "./layout/Section";
export { PageHeader } from "./layout/PageHeader";
export type { PageHeaderProps } from "./layout/PageHeader";
export { Breadcrumbs } from "./layout/Breadcrumbs";
export type { BreadcrumbsProps, BreadcrumbItem } from "./layout/Breadcrumbs";
export { NavGroup } from "./layout/NavGroup";
export type { NavGroupProps } from "./layout/NavGroup";
export { SidebarNavItem } from "./layout/SidebarNavItem";
export type { SidebarNavItemProps } from "./layout/SidebarNavItem";
export { ModulePlaceholder } from "./layout/ModulePlaceholder";
export type { ModulePlaceholderProps } from "./layout/ModulePlaceholder";

/* Learning-specific presentation */
export { WordDisplay } from "./learning/WordDisplay";
export type { WordDisplayProps } from "./learning/WordDisplay";
export { IpaDisplay } from "./learning/IpaDisplay";
export type { IpaDisplayProps } from "./learning/IpaDisplay";
export { AudioButton } from "./learning/AudioButton";
export type { AudioButtonProps } from "./learning/AudioButton";
export { TranslationDisplay } from "./learning/TranslationDisplay";
export type { TranslationDisplayProps } from "./learning/TranslationDisplay";
export { ExampleSentence } from "./learning/ExampleSentence";
export type { ExampleSentenceProps } from "./learning/ExampleSentence";
export { AnswerIndicator } from "./learning/AnswerIndicator";
export type { AnswerIndicatorProps } from "./learning/AnswerIndicator";
export { LearningProgress } from "./learning/LearningProgress";
export type { LearningProgressProps } from "./learning/LearningProgress";
