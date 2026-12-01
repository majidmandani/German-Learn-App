"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff } from "lucide-react";
import { Badge, Button, Card, Section } from "@/ui";
import { cn } from "@/lib/cn";
import { CATEGORY_LABELS, type EvaluationCategory } from "@/services/ai/writingEvaluation";

export interface Correction {
  original: string;
  suggestion: string;
  category: string;
  explanation: string;
  germanExample: string;
  kind: "error" | "style";
}

export interface FeedbackData {
  overall: number;
  categories: Array<{ category: EvaluationCategory; score: number; comment: string }>;
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
  grammarLessons: string[];
  vocabulary: string[];
  corrections: Correction[];
  correctedText: string;
  summary: string;
}

interface Segment {
  text: string;
  correction: Correction | null;
}

/** Splits the submitted text at each correction so issues can be shown inline. */
export function segmentText(text: string, corrections: Correction[]): Segment[] {
  const ranges: Array<{ start: number; end: number; correction: Correction }> = [];
  let cursor = 0;

  for (const correction of corrections) {
    const needle = correction.original;
    if (!needle) continue;
    let index = text.indexOf(needle, cursor);
    if (index < 0) index = text.indexOf(needle);
    if (index < 0) continue;
    ranges.push({ start: index, end: index + needle.length, correction });
    cursor = index + needle.length;
  }

  ranges.sort((a, b) => a.start - b.start);

  const segments: Segment[] = [];
  let position = 0;
  for (const range of ranges) {
    if (range.start < position) continue;
    if (range.start > position) segments.push({ text: text.slice(position, range.start), correction: null });
    segments.push({ text: text.slice(range.start, range.end), correction: range.correction });
    position = range.end;
  }
  if (position < text.length) segments.push({ text: text.slice(position), correction: null });
  return segments;
}

/** Structured AI evaluation of a submitted text. */
export function StoryFeedback({
  feedback,
  onSubmitAnother,
}: {
  feedback: FeedbackData;
  onSubmitAnother?: () => void;
}) {
  const [showCorrected, setShowCorrected] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const segments = useMemo(
    () => segmentText(feedback.correctedText || "", feedback.corrections),
    [feedback.correctedText, feedback.corrections],
  );

  const active = feedback.corrections[activeIndex] ?? null;

  return (
    <div className="flex flex-col gap-6">
      {/* --------------------------------------------------------- score */}
      <Card padding="lg" className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-label text-ink-muted uppercase">Overall score</p>
          <p className="mt-1 text-display tabular-nums text-accent">{feedback.overall}/100</p>
          <p className="mt-2 max-w-2xl text-body text-ink-soft">{feedback.summary}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {feedback.strengths.slice(0, 3).map((item) => (
            <Badge key={item} tone="success">
              {item}
            </Badge>
          ))}
          {feedback.weaknesses.slice(0, 3).map((item) => (
            <Badge key={item} tone="warning">
              {item}
            </Badge>
          ))}
        </div>
      </Card>

      {/* -------------------------------------------------- categories */}
      <Section title="Category scores">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {feedback.categories.map((item) => (
            <div key={item.category} className="rounded-lg border border-line bg-panel px-3 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-meta text-ink-soft">
                  {CATEGORY_LABELS[item.category] ?? item.category}
                </span>
                <span className="text-button tabular-nums text-ink">{item.score}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line-strong">
                <div
                  className={cn(
                    "h-full rounded-full",
                    item.score >= 75 ? "bg-success" : item.score >= 50 ? "bg-warning" : "bg-error",
                  )}
                  style={{ width: `${item.score}%` }}
                />
              </div>
              {item.comment ? (
                <p className="mt-1.5 text-[0.6875rem] leading-4 text-ink-muted">{item.comment}</p>
              ) : null}
            </div>
          ))}
        </div>
      </Section>

      {/* -------------------------------------------------- corrections */}
      <Section
        title="Corrections"
        description={
          feedback.corrections.length > 0
            ? `${feedback.corrections.length} note${feedback.corrections.length === 1 ? "" : "s"} in this text`
            : undefined
        }
      >
        {feedback.corrections.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line px-4 py-3 text-meta text-ink-muted">
            The evaluator found nothing to correct in this submission.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowCorrected((value) => !value)}
                  iconLeft={
                    showCorrected ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )
                  }
                >
                  {showCorrected ? "Show your text" : "Show corrected text"}
                </Button>
                <span className="text-meta text-ink-muted">
                  {feedback.corrections.length} note
                  {feedback.corrections.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={activeIndex === 0}
                  onClick={() => setActiveIndex((value) => Math.max(0, value - 1))}
                  iconLeft={<ArrowLeft className="size-4" />}
                >
                  Previous
                </Button>
                <span className="text-meta tabular-nums text-ink-muted">
                  {feedback.corrections.length === 0
                    ? "0 / 0"
                    : `${activeIndex + 1} / ${feedback.corrections.length}`}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={activeIndex >= feedback.corrections.length - 1}
                  onClick={() =>
                    setActiveIndex((value) =>
                      Math.min(feedback.corrections.length - 1, value + 1),
                    )
                  }
                  iconRight={<ArrowRight className="size-4" />}
                >
                  Next
                </Button>
              </div>
            </div>

            <div className="rounded-lg border border-line bg-surface px-4 py-3">
              <p lang="de" className="text-body leading-7 text-ink">
                {showCorrected ? (
                  feedback.correctedText || "—"
                ) : (
                  segments.map((segment, index) =>
                    segment.correction ? (
                      <mark
                        key={index}
                        onClick={() => {
                          const found = feedback.corrections.indexOf(segment.correction!);
                          if (found >= 0) setActiveIndex(found);
                        }}
                        className={cn(
                          "cursor-pointer rounded-sm px-0.5",
                          segment.correction.kind === "error"
                            ? "bg-error/20 text-error underline decoration-error/60"
                            : "bg-warning/20 text-warning underline decoration-warning/60",
                        )}
                      >
                        {segment.text}
                      </mark>
                    ) : (
                      <span key={index}>{segment.text}</span>
                    ),
                  )
                )}
              </p>
            </div>

            {active ? (
              <Card padding="md" className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={active.kind === "error" ? "error" : "warning"}>
                    {active.kind === "error" ? "Actual error" : "Stylistic suggestion"}
                  </Badge>
                  <Badge tone="neutral">{active.category}</Badge>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-md border border-error/40 bg-error/10 px-3 py-2">
                    <p className="text-label text-ink-muted uppercase">Original</p>
                    <p lang="de" className="mt-1 text-body text-ink">{active.original}</p>
                  </div>
                  <div className="rounded-md border border-success/40 bg-success/10 px-3 py-2">
                    <p className="text-label text-ink-muted uppercase">Suggested</p>
                    <p lang="de" className="mt-1 text-body text-ink">{active.suggestion}</p>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <p className="text-label text-ink-muted uppercase">Why (English)</p>
                  <p className="text-body text-ink-soft">{active.explanation}</p>
                </div>

                {active.germanExample ? (
                  <div className="flex flex-col gap-1 border-t border-line pt-3">
                    <p className="text-label text-ink-muted uppercase">German example</p>
                    <p lang="de" className="text-body text-ink">{active.germanExample}</p>
                  </div>
                ) : null}
              </Card>
            ) : null}
          </div>
        )}
      </Section>

      {/* ------------------------------------------------ recommendations */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Recommendations">
          <Card padding="md">
            {feedback.recommendations.length === 0 ? (
              <p className="text-meta text-ink-muted">No specific recommendations returned.</p>
            ) : (
              <ul className="flex list-disc flex-col gap-1.5 pl-5 text-body text-ink-soft">
                {feedback.recommendations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </Card>
        </Section>

        <Section title="Review next">
          <Card padding="md" className="flex flex-col gap-3">
            {feedback.grammarLessons.length > 0 ? (
              <div className="flex flex-col gap-2">
                <p className="text-label text-ink-muted uppercase">Grammar</p>
                <ul className="flex list-disc flex-col gap-1 pl-5 text-meta text-ink-soft">
                  {feedback.grammarLessons.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {feedback.vocabulary.length > 0 ? (
              <div className="flex flex-col gap-2">
                <p className="text-label text-ink-muted uppercase">Vocabulary</p>
                <div className="flex flex-wrap gap-1.5">
                  {feedback.vocabulary.map((word) => (
                    <Badge key={word} tone="accent">
                      <span lang="de">{word}</span>
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}
            {feedback.grammarLessons.length === 0 && feedback.vocabulary.length === 0 ? (
              <p className="text-meta text-ink-muted">Nothing specific to review was returned.</p>
            ) : null}
          </Card>
        </Section>
      </div>

      {onSubmitAnother ? (
        <div className="flex gap-2">
          <Button onClick={onSubmitAnother}>Write another text</Button>
        </div>
      ) : null}
    </div>
  );
}
