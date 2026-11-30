"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Filter,
  GraduationCap,
  Headphones,
  Info,
  Languages,
  Layers,
  Library,
  Loader2,
  Menu,
  MessageSquare,
  Mic,
  Pause,
  PenLine,
  Play,
  Plus,
  Search,
  Settings,
  Sparkles,
  Star,
  Target,
  Trash2,
  Upload,
  User,
  Volume2,
  X,
  XCircle,
} from "lucide-react";
import {
  AnswerIndicator,
  AudioButton,
  Badge,
  Button,
  Callout,
  Card,
  Checkbox,
  ConfirmDialog,
  Divider,
  EmptyState,
  ExampleSentence,
  IconButton,
  Input,
  IpaDisplay,
  LearningProgress,
  Modal,
  NavGroup,
  PageContainer,
  PageHeader,
  ProgressBar,
  ProgressRing,
  Radio,
  ScrollArea,
  SearchInput,
  Section,
  Select,
  SidebarNavItem,
  Slider,
  Spinner,
  Switch,
  Tabs,
  Tooltip,
  TranslationDisplay,
  WordDisplay,
} from "@/ui";
import { cn } from "@/lib/cn";

/* ------------------------------------------------------------------ helpers */

const COLOR_GROUPS: Array<{ title: string; tokens: Array<[string, string]> }> = [
  {
    title: "Backgrounds",
    tokens: [
      ["Background Primary", "canvas"],
      ["Background Secondary", "surface"],
      ["Background Card", "panel"],
      ["Background Hover", "surface-hover"],
      ["Border (separators)", "line"],
      ["Border (controls)", "line-strong"],
    ],
  },
  {
    title: "Accents",
    tokens: [
      ["Accent Primary", "accent"],
      ["Accent Primary Hover", "accent-strong"],
      ["Accent Secondary", "accent-secondary"],
    ],
  },
  {
    title: "Text",
    tokens: [
      ["Text Primary", "ink"],
      ["Text Secondary", "ink-soft"],
      ["Text Muted", "ink-muted"],
      ["Text Disabled", "ink-disabled"],
    ],
  },
  {
    title: "Semantic",
    tokens: [
      ["Success", "success"],
      ["Warning", "warning"],
      ["Error", "error"],
      ["Info", "info"],
    ],
  },
];

function hexToRgb(hex: string) {
  const v = hex.replace("#", "");
  const full = v.length === 3 ? v.split("").map((c) => c + c).join("") : v;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

function Block({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-heading text-ink">{title}</h2>
        {description ? (
          <p className="mt-0.5 text-meta text-ink-muted">{description}</p>
        ) : null}
      </div>
      <div className="flex flex-col gap-3 rounded-lg border border-line bg-panel/40 p-4">
        {children}
      </div>
    </section>
  );
}

function Row({
  label,
  children,
  align = "center",
}: {
  label: string;
  children: React.ReactNode;
  align?: "center" | "start";
}) {
  return (
    <div className={cn("flex flex-wrap gap-3", align === "center" ? "items-center" : "items-start")}>
      <span className="w-28 shrink-0 text-label text-ink-muted uppercase">{label}</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

/* -------------------------------------------------------------------- page */

const ICONS: Array<[string, React.ComponentType<{ className?: string; strokeWidth?: number }>]> = [
  ["BookOpen", BookOpen],
  ["GraduationCap", GraduationCap],
  ["Mic", Mic],
  ["PenLine", PenLine],
  ["Headphones", Headphones],
  ["Library", Library],
  ["Languages", Languages],
  ["Search", Search],
  ["Play", Play],
  ["Pause", Pause],
  ["Volume2", Volume2],
  ["Check", Check],
  ["X", X],
  ["AlertTriangle", AlertTriangle],
  ["Info", Info],
  ["CheckCircle2", CheckCircle2],
  ["XCircle", XCircle],
  ["ChevronRight", ChevronRight],
  ["ChevronDown", ChevronDown],
  ["Settings", Settings],
  ["User", User],
  ["Bookmark", Bookmark],
  ["Star", Star],
  ["Clock", Clock],
  ["Calendar", Calendar],
  ["BarChart3", BarChart3],
  ["Sparkles", Sparkles],
  ["Target", Target],
  ["Layers", Layers],
  ["MessageSquare", MessageSquare],
  ["Loader2", Loader2],
  ["Menu", Menu],
  ["Plus", Plus],
  ["Trash2", Trash2],
  ["ArrowRight", ArrowRight],
  ["ArrowLeft", ArrowLeft],
  ["Filter", Filter],
  ["Download", Download],
  ["Upload", Upload],
  ["FileText", FileText],
];

const TYPE_SAMPLES: Array<[string, string, string]> = [
  ["Page title", "text-display text-ink", "Lesson overview"],
  ["Section heading", "text-title text-ink", "Vocabulary review"],
  ["Subheading", "text-heading text-ink", "Common irregular verbs"],
  ["Body", "text-body text-ink", "The quick brown fox jumps over the lazy dog."],
  ["Secondary text", "text-body text-ink-soft", "Supporting copy for explanations and hints."],
  ["Metadata", "text-meta text-ink-muted", "Updated 4 minutes ago · 24 items"],
  ["Small label", "text-label text-ink-muted uppercase", "Level A1 · Noun"],
  ["Button", "text-button font-medium text-ink", "Start review"],
  ["Input", "text-body text-ink", "Type a word…"],
];

export default function DesignSystemPreviewPage() {
  const [hexes, setHexes] = useState<Record<string, string>>({});
  const [tab, setTab] = useState("overview");
  const [slider, setSlider] = useState(40);
  const [switchOn, setSwitchOn] = useState(true);
  const [checked, setChecked] = useState(true);
  const [radio, setRadio] = useState("a");
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [dismissable, setDismissable] = useState(true);

  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    const out: Record<string, string> = {};
    for (const group of COLOR_GROUPS) {
      for (const [, token] of group.tokens) {
        out[token] = style.getPropertyValue(`--color-${token}`).trim();
      }
    }
    setHexes(out);
  }, []);

  return (
    <div className="ds-root min-h-screen bg-canvas">
      <PageContainer width="wide">
        <PageHeader
          title="Design system"
          description="Internal reference for the visual foundation of the German learning application. This page documents tokens and reusable components only — it is not a module, not a dashboard, and is not linked from application navigation."
          meta={
            <>
              <Badge tone="accent">Development preview</Badge>
              <Badge tone="neutral">Dark theme</Badge>
              <Badge tone="neutral">Task 02</Badge>
            </>
          }
        />

        <div className="mt-8 flex flex-col gap-10">
          {/* ------------------------------------------------------ colors */}
          <Block
            title="Color tokens"
            description="Resolved at runtime from src/ui/theme.css — components never hardcode a color."
          >
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
              {COLOR_GROUPS.map((group) => (
                <div key={group.title} className="flex flex-col gap-2">
                  <p className="text-label text-ink-soft uppercase">{group.title}</p>
                  <div className="flex flex-col gap-1.5">
                    {group.tokens.map(([label, token]) => {
                      const hex = hexes[token];
                      const onCanvas = hex ? contrast(hex, hexes.canvas || "#171c24") : null;
                      return (
                        <div
                          key={token}
                          className="flex items-center gap-2.5 rounded-md border border-line bg-surface px-2.5 py-2"
                        >
                          <span
                            className="size-7 shrink-0 rounded-md border border-white/10"
                            style={{ backgroundColor: `var(--color-${token})` }}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-meta text-ink">{label}</span>
                            <span className="block truncate text-[0.6875rem] text-ink-muted">
                              --color-{token}
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block font-mono text-[0.6875rem] text-ink-soft">
                              {hex || "…"}
                            </span>
                            {onCanvas && token !== "canvas" ? (
                              <span
                                className={cn(
                                  "block text-[0.6875rem] tabular-nums",
                                  onCanvas >= 4.5 ? "text-success" : "text-warning",
                                )}
                              >
                                {onCanvas.toFixed(2)}:1
                              </span>
                            ) : null}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Block>

          {/* -------------------------------------------------- typography */}
          <Block
            title="Typography"
            description="System font stack with full German (ä ö ü Ä Ö Ü ß) and IPA coverage: Grüße, Straße, ø, ð, ʃ, ç, ə."
          >
            <div className="flex flex-col gap-4">
              {TYPE_SAMPLES.map(([label, cls, sample]) => (
                <div key={label} className="flex flex-col gap-1 border-b border-line/60 pb-3 last:border-0">
                  <span className="text-label text-ink-muted uppercase">{label}</span>
                  <p className={cn("break-words", cls)}>{sample}</p>
                </div>
              ))}

              <div className="flex flex-col gap-1">
                <span className="text-label text-ink-muted uppercase">German vocabulary</span>
                <div className="flex flex-wrap items-baseline gap-5">
                  <WordDisplay word="Frühstück" article="das" size="sm" />
                  <WordDisplay word="Wörterbuch" article="das" size="md" />
                  <WordDisplay word="Zusammenfassung" size="lg" />
                  <span className="text-body text-ink-soft">
                    Überraschung · Straße · groß · Mädchen
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-label text-ink-muted uppercase">IPA phonetics</span>
                <div className="flex flex-wrap items-center gap-4">
                  <IpaDisplay ipa="ˈfʁyːʃtʏk" />
                  <IpaDisplay ipa="ˈvœʁtɐbuːx" />
                  <IpaDisplay ipa="ʔʊndɐˈʃɛːtʃən" tone="soft" />
                  <IpaDisplay ipa="bɐˈɡyːndən" tone="accent" />
                </div>
              </div>
            </div>
          </Block>

          {/* ------------------------------------------- spacing & layout */}
          <Block
            title="Spacing, sizing & shape"
            description="Layout metrics live as CSS variables in src/ui/theme.css and are consumed through Tailwind utilities."
          >
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              <div className="flex flex-col gap-2">
                <p className="text-label text-ink-soft uppercase">Spacing rhythm</p>
                {[
                  ["space-stack", "var(--space-stack)"],
                  ["space-card", "var(--space-card)"],
                  ["space-page-x", "var(--space-page-x)"],
                  ["space-page-y", "var(--space-page-y)"],
                  ["space-section", "var(--space-section)"],
                ].map(([name, value]) => (
                  <div key={name} className="flex items-center gap-3">
                    <span className="w-28 shrink-0 font-mono text-[0.6875rem] text-ink-muted">
                      {name}
                    </span>
                    <span className="h-2.5 rounded-sm bg-accent/70" style={{ width: value }} />
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-2">
                <p className="text-label text-ink-soft uppercase">Control heights</p>
                {[
                  ["--control-h-sm", "sm"],
                  ["--control-h-md", "md"],
                  ["--control-h-lg", "lg"],
                ].map(([name, label]) => (
                  <div key={name} className="flex items-center gap-3">
                    <span className="w-28 shrink-0 font-mono text-[0.6875rem] text-ink-muted">
                      {name}
                    </span>
                    <span
                      className="rounded-md border border-line bg-surface"
                      style={{ height: `var(${name})`, width: 120 }}
                    />
                    <span className="text-meta text-ink-muted">{label}</span>
                  </div>
                ))}
                <p className="mt-2 text-label text-ink-soft uppercase">Icon sizes</p>
                <div className="flex items-end gap-4 pt-1">
                  {["--icon-xs", "--icon-sm", "--icon-md", "--icon-lg", "--icon-xl"].map((n) => (
                    <span key={n} className="flex flex-col items-center gap-1">
                      <Settings
                        className="text-ink-soft"
                        style={{ width: `var(${n})`, height: `var(${n})` }}
                        strokeWidth={1.8}
                      />
                      <span className="font-mono text-[0.625rem] text-ink-muted">
                        {n.replace("--icon-", "")}
                      </span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <p className="text-label text-ink-soft uppercase">Radius & border</p>
                <div className="flex items-end gap-3">
                  {["sm", "md", "lg", "xl"].map((r) => (
                    <span key={r} className="flex flex-col items-center gap-1.5">
                      <span
                        className="size-12 border border-line bg-surface"
                        style={{ borderRadius: `var(--radius-${r})` }}
                      />
                      <span className="font-mono text-[0.625rem] text-ink-muted">{r}</span>
                    </span>
                  ))}
                </div>
                <div className="mt-2 flex flex-col gap-1.5">
                  <p className="text-label text-ink-soft uppercase">Borders & elevation</p>
                  <div className="flex items-center gap-3">
                    <span className="h-8 w-24 border border-line bg-surface" />
                    <span className="h-8 w-24 rounded-lg border border-line bg-panel shadow-[var(--shadow-card)]" />
                    <span className="h-8 w-24 rounded-lg border border-line bg-surface shadow-[var(--shadow-pop)]" />
                  </div>
                  <p className="text-meta text-ink-muted">
                    1px borders · restrained shadows (card, pop, overlay)
                  </p>
                </div>
              </div>
            </div>
          </Block>

          {/* ------------------------------------------------------ buttons */}
          <Block title="Buttons" description="Variants, sizes and interaction states.">
            <Row label="Variants">
              <Button variant="primary">Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="text">Text</Button>
              <Button variant="danger">Danger</Button>
            </Row>
            <Row label="Sizes">
              <Button size="sm">Small</Button>
              <Button size="md">Medium</Button>
              <Button size="lg">Large</Button>
              <Button size="sm" variant="secondary">
                Small
              </Button>
              <Button size="md" variant="secondary">
                Medium
              </Button>
              <Button size="lg" variant="secondary">
                Large
              </Button>
            </Row>
            <Row label="With icons">
              <Button iconLeft={<Search className="size-4" strokeWidth={2} />}>Search</Button>
              <Button
                variant="secondary"
                iconRight={<ChevronRight className="size-4" strokeWidth={2} />}
              >
                Continue
              </Button>
              <Button variant="secondary" iconLeft={<Plus className="size-4" strokeWidth={2} />}>
                Add word
              </Button>
            </Row>
            <Row label="States">
              <Button>Default</Button>
              <Button autoFocus>Focus</Button>
              <Button disabled>Disabled</Button>
              <Button loading>Loading</Button>
              <Button variant="secondary" disabled>
                Disabled
              </Button>
              <Button variant="secondary" loading>
                Loading
              </Button>
            </Row>
            <Row label="Icon buttons">
              <IconButton icon={<Play className="size-4" strokeWidth={2} />} label="Play" />
              <IconButton
                icon={<Bookmark className="size-4" strokeWidth={2} />}
                label="Bookmark"
                variant="outline"
              />
              <IconButton
                icon={<Trash2 className="size-4" strokeWidth={2} />}
                label="Delete"
                variant="ghost"
              />
              <IconButton
                icon={<Settings className="size-4" strokeWidth={2} />}
                label="Settings"
                variant="accent"
              />
              <Tooltip content="Tooltips label icon-only controls">
                <Button variant="secondary" size="sm">
                  Hover me
                </Button>
              </Tooltip>
            </Row>
          </Block>

          {/* ------------------------------------------------------ inputs */}
          <Block title="Inputs & selection controls">
            <Row label="Text input" align="start">
              <div className="grid min-w-56 flex-1 gap-4 sm:grid-cols-2">
                <Input label="Headword" placeholder="e.g. Haus" hint="As printed in the source" />
                <Input
                  label="Translation"
                  placeholder="Required"
                  error="Enter a translation"
                  defaultValue=""
                />
                <Input label="Disabled" placeholder="Unavailable" disabled defaultValue="" />
                <Input
                  label="With icon"
                  placeholder="Search vocabulary"
                  iconLeft={<Search className="size-4" strokeWidth={2} />}
                  defaultValue=""
                />
                <Input label="Small" fieldSize="sm" placeholder="sm" defaultValue="" />
                <Input label="Large" fieldSize="lg" placeholder="lg" defaultValue="" />
              </div>
            </Row>
            <Row label="Search" align="start">
              <SearchInput
                className="min-w-56 flex-1"
                label="Search"
                placeholder="Search dictionary…"
                defaultValue=""
              />
            </Row>
            <Row label="Select" align="start">
              <div className="grid min-w-56 flex-1 gap-4 sm:grid-cols-2">
                <Select
                  label="Level"
                  options={[
                    { value: "a1", label: "A1 — Beginner" },
                    { value: "a2", label: "A2 — Elementary" },
                    { value: "b1", label: "B1 — Intermediate" },
                  ]}
                  defaultValue="a2"
                />
                <Select
                  label="Direction"
                  error="Choose a direction"
                  placeholder="Select…"
                  options={[{ value: "de-en", label: "German → English" }]}
                  defaultValue=""
                />
              </div>
            </Row>
            <Row label="Checkbox / radio">
              <Checkbox
                label="Show translations"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
              />
              <Checkbox label="Disabled" disabled />
              <Checkbox label="With error" error="Required" />
              <span className="h-6 w-px bg-line" />
              <Radio
                name="ds-preview-radio"
                label="German"
                checked={radio === "a"}
                onChange={() => setRadio("a")}
              />
              <Radio
                name="ds-preview-radio"
                label="English"
                checked={radio === "b"}
                onChange={() => setRadio("b")}
              />
              <Radio name="ds-preview-radio" label="Disabled" disabled />
            </Row>
            <Row label="Switch / slider">
              <Switch checked={switchOn} onCheckedChange={setSwitchOn} label="Dark theme" />
              <Switch checked={false} onCheckedChange={() => {}} label="Offline mode" disabled />
              <div className="min-w-56 flex-1">
                <Slider
                  value={slider}
                  onChange={setSlider}
                  label="Playback speed"
                  valueText={`${(0.5 + slider / 100).toFixed(2)}×`}
                />
              </div>
            </Row>
          </Block>

          {/* --------------------------------------------------- tabs/cards */}
          <Block title="Tabs, cards & containers">
            <Row label="Tabs">
              <Tabs
                aria-label="Preview tabs"
                items={[
                  { value: "overview", label: "Overview" },
                  { value: "review", label: "Review", badge: <Badge tone="accent">12</Badge> },
                  { value: "notes", label: "Notes" },
                  { value: "locked", label: "Locked", disabled: true },
                ]}
                value={tab}
                onValueChange={setTab}
              />
              <span className="text-meta text-ink-muted">Selected: {tab}</span>
            </Row>

            <Row label="Cards" align="start">
              <Card className="min-w-56 flex-1">
                <p className="text-button text-ink">Default card</p>
                <p className="mt-1 text-meta text-ink-muted">
                  Background card + 1px border + card shadow.
                </p>
              </Card>
              <Card tone="raised" className="min-w-56 flex-1">
                <p className="text-button text-ink">Raised card</p>
                <p className="mt-1 text-meta text-ink-muted">Secondary surface for nested panels.</p>
              </Card>
              <Card interactive className="min-w-56 flex-1" tabIndex={0}>
                <p className="text-button text-ink">Interactive card</p>
                <p className="mt-1 text-meta text-ink-muted">Hover and focus affordance.</p>
              </Card>
            </Row>

            <Row label="Divider">
              <div className="flex min-w-64 flex-1 flex-col gap-3">
                <span className="text-meta text-ink-muted">Section content</span>
                <Divider />
                <Divider label="or" />
                <div className="flex h-10 items-stretch gap-3">
                  <span className="w-16 rounded bg-surface" />
                  <Divider orientation="vertical" />
                  <span className="w-16 rounded bg-surface" />
                </div>
              </div>
            </Row>

            <Row label="Scroll area" align="start">
              <ScrollArea
                maxHeight={120}
                className="w-full max-w-md rounded-md border border-line bg-surface p-3"
              >
                {Array.from({ length: 24 }, (_, i) => (
                  <p key={i} className="py-1 text-meta text-ink-soft">
                    Scrollable row {i + 1} — thin, tokenised scrollbar.
                  </p>
                ))}
              </ScrollArea>
            </Row>
          </Block>

          {/* ---------------------------------------------------- progress */}
          <Block title="Loading & progress">
            <Row label="Spinner">
              <Spinner size="sm" />
              <Spinner size="md" />
              <Spinner size="lg" />
            </Row>
            <Row label="Progress bar">
              <ProgressBar value={68} label="Lesson progress" showValue className="min-w-56 flex-1" />
              <ProgressBar value={90} tone="success" label="Correct" showValue className="min-w-44 flex-1" />
              <ProgressBar value={35} tone="warning" label="Remaining" className="min-w-44 flex-1" />
              <ProgressBar indeterminate label="Importing…" className="min-w-44 flex-1" />
            </Row>
            <Row label="Ring">
              <ProgressRing value={72} centerLabel="72%" label="Module progress" />
              <ProgressRing value={45} size={56} tone="success" centerLabel="45%" />
              <ProgressRing value={20} size={56} tone="warning" centerLabel="20%" />
              <LearningProgress value={14} total={20} label="Words reviewed" showCount className="min-w-56" />
              <LearningProgress
                value={3}
                total={4}
                label="Units done"
                showCount
                display="ring"
                size={56}
              />
            </Row>
          </Block>

          {/* ---------------------------------------------------- feedback */}
          <Block title="Feedback messages & badges">
            {dismissable ? (
              <Callout
                tone="info"
                title="Info message"
                onDismiss={() => setDismissable(false)}
              >
                Informational context for the learner.
              </Callout>
            ) : (
              <Button variant="text" size="sm" onClick={() => setDismissable(true)}>
                Restore dismissible message
              </Button>
            )}
            <Callout tone="success" title="Correct">
              Well done — that answer matches.
            </Callout>
            <Callout tone="warning" title="Check your spelling">
              Watch the capitalisation of German nouns.
            </Callout>
            <Callout tone="error" title="Could not save">
              The attempt could not be stored. Try again.
            </Callout>

            <Row label="Badges">
              <Badge>Neutral</Badge>
              <Badge tone="accent">Accent</Badge>
              <Badge tone="info">Info</Badge>
              <Badge tone="success">Success</Badge>
              <Badge tone="warning">Warning</Badge>
              <Badge tone="error">Error</Badge>
              <Badge size="md" tone="accent">
                A1
              </Badge>
            </Row>

            <Row label="Answer state">
              <AnswerIndicator state="correct" />
              <AnswerIndicator state="incorrect" />
              <AnswerIndicator state="unanswered" />
              <AnswerIndicator state="correct" compact />
              <AnswerIndicator state="incorrect" compact />
            </Row>

            <Row label="Empty state" align="start">
              <EmptyState
                className="min-w-64 flex-1"
                icon={<BookOpen className="size-5" strokeWidth={1.8} />}
                title="No textbooks yet"
                description="Imported books will appear here."
                action={<Button size="sm">Import</Button>}
              />
            </Row>
          </Block>

          {/* ----------------------------------------------------- dialogs */}
          <Block title="Dialogs">
            <Row label="Confirmation">
              <Button variant="secondary" onClick={() => setConfirmOpen(true)}>
                Open confirm dialog
              </Button>
              <Button variant="danger" onClick={() => setConfirmOpen(true)}>
                Destructive confirm
              </Button>
            </Row>
            <Row label="Modal">
              <Button variant="secondary" onClick={() => setModalOpen(true)}>
                Open modal
              </Button>
            </Row>
          </Block>

          {/* ------------------------------------------------------- icons */}
          <Block
            title="Icons"
            description="Single library — lucide-react. Consistent 24px grid, 2px stroke, never used as the sole label of a control."
          >
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8 xl:grid-cols-11">
              {ICONS.map(([name, Icon]) => (
                <span
                  key={name}
                  className="flex flex-col items-center gap-1.5 rounded-md border border-line bg-surface px-1 py-2.5"
                >
                  <Icon className="size-5 text-ink-soft" strokeWidth={1.8} />
                  <span className="w-full truncate text-center text-[0.625rem] text-ink-muted">
                    {name}
                  </span>
                </span>
              ))}
            </div>
          </Block>

          {/* -------------------------------------------- learning elements */}
          <Block
            title="Learning components"
            description="Presentation-only building blocks for the future modules. No dictionary, audio, or assessment logic lives here."
          >
            <Row label="Word" align="start">
              <div className="flex flex-1 flex-wrap items-baseline gap-6">
                <WordDisplay word="Haus" article="das" />
                <WordDisplay word="laufen" lang="de" />
                <WordDisplay word="Wissen" article="das" muted />
                <span className="flex items-baseline gap-3">
                  <WordDisplay word="schön" size="sm" />
                  <IpaDisplay ipa="ʃøːn" tone="soft" />
                </span>
              </div>
            </Row>

            <Row label="Audio" align="start">
              <div className="flex flex-1 flex-wrap items-center gap-3">
                <AudioButton onClick={() => {}} />
                <AudioButton size="sm" onClick={() => {}} />
                <AudioButton size="lg" state="playing" onClick={() => {}} />
                <AudioButton state="loading" />
                <AudioButton disabled />
                <span className="text-meta text-ink-muted">
                  Idle · small · playing · loading · disabled
                </span>
              </div>
            </Row>

            <Row label="Translation" align="start">
              <div className="flex min-w-64 flex-1 flex-col gap-3">
                <TranslationDisplay text="house" lang="en" />
                <TranslationDisplay text="to run" lang="en" tone="primary" />
                <TranslationDisplay text="knowledge" lang="en" showArrow={false} />
              </div>
            </Row>

            <Row label="Example" align="start">
              <ExampleSentence
                className="min-w-64 flex-1"
                source="Ich esse das Frühstück im Haus."
                translation="I eat breakfast in the house."
                highlight="Frühstück"
                action={<AudioButton size="sm" onClick={() => {}} />}
              />
            </Row>

            <Row label="Progress" align="start">
              <div className="flex min-w-64 flex-1 flex-col gap-4">
                <LearningProgress value={12} total={20} label="Vocabulary review" showCount />
                <LearningProgress value={2} total={3} label="Units completed" showCount tone="success" />
                <div className="flex items-center gap-4">
                  <AnswerIndicator state="correct" label="Richtig" />
                  <AnswerIndicator state="incorrect" label="Falsch" />
                  <AnswerIndicator state="unanswered" />
                </div>
              </div>
            </Row>
          </Block>

          {/* ---------------------------------------------------- layout */}
          <Block
            title="Layout components"
            description="AppShell wraps the whole application (fixed sidebar + responsive drawer) and is therefore not nested here. Its children are shown instead."
          >
            <div className="rounded-lg border border-line bg-canvas p-4">
              <PageHeader
                title="Section title"
                description="Page header with breadcrumbs, meta badges and actions."
                breadcrumbs={[{ label: "Library" }, { label: "Imported" }]}
                meta={
                  <>
                    <Badge tone="accent">A1</Badge>
                    <Badge tone="neutral">12 items</Badge>
                  </>
                }
                actions={<Button size="sm">Action</Button>}
              />
              <Divider className="my-5" />
              <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
                <nav className="rounded-lg border border-line bg-surface p-2">
                  <NavGroup label="Learning">
                    <SidebarNavItem
                      label="Dictionary"
                      icon={<Languages className="size-4" strokeWidth={1.8} />}
                      badge={<Badge tone="accent">12</Badge>}
                    />
                    <SidebarNavItem
                      label="Pronunciation"
                      icon={<Mic className="size-4" strokeWidth={1.8} />}
                      active
                    />
                    <SidebarNavItem
                      label="Textbooks"
                      icon={<Library className="size-4" strokeWidth={1.8} />}
                    />
                  </NavGroup>
                  <NavGroup label="Account">
                    <SidebarNavItem label="Settings" icon={<Settings className="size-4" strokeWidth={1.8} />} />
                  </NavGroup>
                </nav>
                <Section
                  title="Section container"
                  description="Sections own their header, actions and spacing rhythm."
                  actions={<Button size="sm" variant="secondary">Secondary</Button>}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Card>
                      <p className="text-button text-ink">Card inside a section</p>
                      <p className="mt-1 text-meta text-ink-muted">
                        Page container → section → card is the standard vertical rhythm.
                      </p>
                    </Card>
                    <Card>
                      <p className="text-button text-ink">Second card</p>
                      <p className="mt-1 text-meta text-ink-muted">
                        Spacing comes from tokens, never from ad-hoc margins.
                      </p>
                    </Card>
                  </div>
                </Section>
              </div>
            </div>
          </Block>
        </div>

        <footer className="mt-12 border-t border-line pt-6 pb-4">
          <p className="text-meta text-ink-muted">
            Tokens: <span className="font-mono">src/ui/theme.css</span> · Components:{" "}
            <span className="font-mono">src/ui/*</span> · Icons:{" "}
            <span className="font-mono">lucide-react</span>
          </p>
        </footer>
      </PageContainer>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Modal dialog"
        description="Used for focused, non-destructive tasks."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => setModalOpen(false)}>Confirm</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-body text-ink-soft">
            Dialogs trap focus, close on Escape, and lock page scroll while open.
          </p>
          <Input label="Example field inside a modal" placeholder="Focus starts here" defaultValue="" />
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          setConfirmLoading(false);
        }}
        onConfirm={() => {
          setConfirmLoading(true);
          window.setTimeout(() => {
            setConfirmOpen(false);
            setConfirmLoading(false);
          }, 700);
        }}
        title="Delete this attempt?"
        message="The recorded attempt and its feedback will be removed permanently."
        confirmLabel="Delete"
        tone="danger"
        loading={confirmLoading}
      />
    </div>
  );
}
