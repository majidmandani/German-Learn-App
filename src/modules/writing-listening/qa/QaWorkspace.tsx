"use client";

import { useCallback, useEffect, useState } from "react";
import { MessageSquare, Play } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  Card,
  EmptyState,
  Spinner,
} from "@/ui";
import { cn } from "@/lib/cn";
import { CefrSelector, Instructions } from "../shared/components";
import { CEFR_LEVELS, type CefrLevel } from "../shared/types";

interface QaQuestion {
  id: string;
  question: string;
  topic: string;
  topicSlug: string;
  cefrLevel: string;
  difficulty: number;
  reference: string[];
  context: string | null;
  grammarTags: string[];
  audioUrl: string | null;
  audioAttribution: string | null;
  sourceName: string | null;
  sourceLicense: string | null;
}

interface QaSession {
  id: string;
  cefrLevel: string;
  status: string;
  position: number;
  questionCount: number;
  startedAt: string;
  finishedAt: string | null;
}

interface QaEvaluation {
  overall: number;
  quality: string;
  categories: Array<{ category: string; score: number; comment: string }>;
  correctedAnswer: string;
  explanation: string;
  corrections: Array<{ original: string; suggestion: string; explanation: string }>;
  grammarLessons: string[];
  vocabulary: string[];
}

interface QaStats {
  sessions: number;
  completed: number;
  answers: number;
  evaluated: number;
  failed: number;
  averageScore: number | null;
  repeatedMistakes: number;
  topics: Array<{ topic: string; count: number }>;
}

const QUALITY_LABEL: Record<string, { label: string; tone: "success" | "accent" | "warning" | "error" }> = {
  strong: { label: "Strong answer", tone: "success" },
  acceptable: { label: "Acceptable", tone: "accent" },
  unnatural: { label: "Correct but unnatural", tone: "warning" },
  incomplete: { label: "Incomplete", tone: "warning" },
  irrelevant: { label: "Off topic", tone: "error" },
  incorrect: { label: "Grammatically incorrect", tone: "error" },
};

const TOPICS = [
  { value: "", label: "All topics" },
  { value: "everyday", label: "Everyday conversations" },
  { value: "personal", label: "Personal information" },
  { value: "work-education", label: "Work and education" },
  { value: "travel-directions", label: "Travel and directions" },
  { value: "shopping-services", label: "Shopping and services" },
  { value: "opinions", label: "Opinions and preferences" },
  { value: "past-experiences", label: "Past experiences" },
  { value: "future-plans", label: "Future plans" },
  { value: "social", label: "Social situations" },
  { value: "workplace", label: "Workplace communication" },
  { value: "discussion", label: "Advanced discussion" },
];

/**
 * Question & Answer workspace: one German question at a time, a written answer,
 * an AI evaluation (when a provider is configured) and session history.
 * Speech recognition is deliberately not implemented.
 */
export function QaWorkspace() {
  const [level, setLevel] = useState<CefrLevel>("A1");
  const [topic, setTopic] = useState("");
  const [stats, setStats] = useState<QaStats | null>(null);
  const [ai, setAi] = useState<{ configured: boolean; provider: string | null; model: string | null } | null>(null);

  const [session, setSession] = useState<QaSession | null>(null);
  const [question, setQuestion] = useState<QaQuestion | null>(null);
  const [answer, setAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    evaluation: QaEvaluation | null;
    error?: string;
    savedAnswer: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [audioFailed, setAudioFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/qa");
      if (!response.ok) throw new Error("load failed");
      const data = (await response.json()) as {
        stats: QaStats;
        ai: { configured: boolean; provider: string | null; model: string | null };
      };
      setStats(data.stats);
      setAi(data.ai);
    } catch {
      setError("Statistics could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const start = async () => {
    setSubmitting(true);
    setError(null);
    setResult(null);
    setAnswer("");
    setAudioFailed(false);
    try {
      const response = await fetch("/api/qa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start", cefrLevel: level, topicSlug: topic || null }),
      });
      const data = (await response.json()) as {
        session?: QaSession;
        question?: QaQuestion | null;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "start failed");
      if (!data.session || !data.question) {
        setError("No questions are available for that selection yet.");
        setSession(null);
        setQuestion(null);
        return;
      }
      setSession(data.session);
      setQuestion(data.question);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The session could not be started.");
    } finally {
      setSubmitting(false);
    }
  };

  const submit = async () => {
    if (!session || !question || submitting || !answer.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/qa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "answer", sessionId: session.id, answer }),
      });
      const data = (await response.json()) as {
        session: QaSession;
        question: QaQuestion;
        nextQuestion: QaQuestion | null;
        evaluation: QaEvaluation | null;
        error?: string;
      };

      setSession(data.session);
      setResult({
        evaluation: data.evaluation,
        error: data.error,
        savedAnswer: answer,
      });

      if (response.ok) {
        setQuestion(data.nextQuestion);
        setAnswer("");
      }
      if (data.error) setError(data.error);
    } catch {
      setError("Your answer could not be submitted. It is still shown below.");
    } finally {
      setSubmitting(false);
    }
  };

  const finish = async () => {
    if (!session) return;
    try {
      await fetch("/api/qa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "finish", sessionId: session.id }),
      });
    } catch {
      /* progress already recorded */
    }
    setSession(null);
    setQuestion(null);
    setResult(null);
    setAnswer("");
    void load();
  };

  const nextQuestion = () => {
    setResult(null);
    setAnswer("");
    setAudioFailed(false);
    // The server advanced the session; fetch the following question.
    void (async () => {
      if (!session) return;
      try {
        const response = await fetch(`/api/qa?sessionId=${encodeURIComponent(session.id)}`);
        if (!response.ok) return;
      } catch {
        /* ignore */
      }
    })();
  };

  const quality = result?.evaluation
    ? (QUALITY_LABEL[result.evaluation.quality] ?? QUALITY_LABEL.acceptable)
    : null;

  return (
    <div className="flex flex-col gap-5">
      {/* ------------------------------------------------------ statistics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {[
          { label: "Sessions", value: String(stats?.sessions ?? 0) },
          { label: "Completed", value: String(stats?.completed ?? 0), tone: "text-success" },
          { label: "Answers", value: String(stats?.answers ?? 0) },
          {
            label: "Average score",
            value:
              stats?.averageScore == null ? "—" : `${Math.round(stats.averageScore)}/100`,
          },
          {
            label: "Repeated mistakes",
            value: String(stats?.repeatedMistakes ?? 0),
            tone: stats && stats.repeatedMistakes > 0 ? "text-warning" : undefined,
          },
        ].map((tile) => (
          <div key={tile.label} className="rounded-lg border border-line bg-panel px-3 py-2.5">
            <p className={cn("text-title tabular-nums text-ink", tile.tone)}>{tile.value}</p>
            <p className="mt-0.5 text-[0.6875rem] leading-4 text-ink-muted">{tile.label}</p>
          </div>
        ))}
      </div>

      {ai && !ai.configured ? (
        <Callout tone="info" title="AI evaluation is not configured">
          You can answer and see your question history. Written answers are stored, but feedback
          and scores only appear once an AI provider is configured — nothing is scored without it.
        </Callout>
      ) : null}

      {error ? (
        <Callout tone="error" title="Unavailable" onDismiss={() => setError(null)}>
          {error}
        </Callout>
      ) : null}

      {/* ----------------------------------------------------- start panel */}
      {!session ? (
        <Card padding="lg" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <CefrSelector value={level} onChange={setLevel} label="Level" />
              <div className="w-64">
                <select
                  value={topic}
                  onChange={(event) => setTopic(event.target.value)}
                  aria-label="Topic"
                  className="ds-select h-[var(--control-h-sm)] w-full rounded-md border border-line-strong bg-surface px-3 text-meta text-ink focus:border-accent focus:outline-none"
                >
                  {TOPICS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <Button
              onClick={() => void start()}
              loading={submitting}
              iconLeft={<MessageSquare className="size-4" />}
            >
              Start session
            </Button>
          </div>

          <Instructions title="How this works">
            You will see one German question at a time. Answer it in German, then submit to get a
            structured evaluation: score, category feedback, an improved answer and explanations in
            English. Any correct, natural answer is accepted — you never have to reproduce one
            fixed sentence.
          </Instructions>

          {loading ? (
            <div className="flex items-center gap-3 text-meta text-ink-muted">
              <Spinner size="sm" />
              Loading statistics…
            </div>
          ) : null}

          {stats && stats.topics.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {stats.topics.slice(0, 8).map((item) => (
                <Badge key={item.topic} tone="neutral">
                  {item.topic}: {item.count}
                </Badge>
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* --------------------------------------------------------- question */}
      {session && question ? (
        <Card padding="lg" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="accent">
                Question {Math.min(session.position + 1, session.questionCount)} of{" "}
                {session.questionCount}
              </Badge>
              <Badge tone="info">{question.cefrLevel}</Badge>
              <Badge tone="neutral">{question.topic}</Badge>
              <Badge tone="neutral">Difficulty {question.difficulty}/5</Badge>
            </div>
            <Button variant="text" size="sm" onClick={() => void finish()}>
              End session
            </Button>
          </div>

          <h3 lang="de" className="text-vocab font-medium text-ink">
            {question.question}
          </h3>

          {question.context ? (
            <p className="text-meta text-ink-muted">Context: {question.context}</p>
          ) : null}

          {question.grammarTags.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {question.grammarTags.map((tag) => (
                <Badge key={tag} tone="neutral">
                  {tag}
                </Badge>
              ))}
            </div>
          ) : null}

          {question.audioUrl ? (
            <div className="flex flex-wrap items-center gap-3">
              <audio
                src={question.audioUrl}
                preload="none"
                onError={() => setAudioFailed(true)}
                onEnded={() => undefined}
                className="hidden"
              />
              <Button
                variant="secondary"
                size="sm"
                iconLeft={<Play className="size-4" />}
                onClick={() => {
                  const element = document.querySelector<HTMLAudioElement>(
                    `audio[src="${question.audioUrl}"]`,
                  );
                  if (element) void element.play().catch(() => setAudioFailed(true));
                }}
              >
                Play the question
              </Button>
              {audioFailed ? (
                <span className="text-meta text-error">
                  The recording could not be loaded — no substitute audio is used.
                </span>
              ) : question.audioAttribution ? (
                <span className="text-meta text-ink-muted">{question.audioAttribution}</span>
              ) : null}
            </div>
          ) : (
            <p className="text-meta text-ink-muted">No recording is available for this question.</p>
          )}

          {!result ? (
            <div className="flex flex-col gap-2">
              <label htmlFor="qa-answer" className="text-label font-medium text-ink-soft uppercase">
                Your answer in German
              </label>
              <textarea
                id="qa-answer"
                rows={5}
                lang="de"
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                placeholder="Antworte auf Deutsch …"
                className="ds-scroll w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-body leading-7 text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
              <div className="flex items-center justify-between gap-3">
                <span className="text-meta tabular-nums text-ink-muted">
                  {answer.trim().split(/\s+/).filter(Boolean).length} words
                </span>
                <Button
                  onClick={() => void submit()}
                  loading={submitting}
                  disabled={!answer.trim()}
                >
                  Submit answer
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* ------------------------------------------------------- evaluation */}
      {result ? (
        <Card padding="lg" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {result.evaluation ? (
                <>
                  <span className="text-title tabular-nums text-accent">
                    {result.evaluation.overall}/100
                  </span>
                  <Badge tone={quality!.tone}>{quality!.label}</Badge>
                </>
              ) : (
                <Badge tone="warning">Not evaluated</Badge>
              )}
            </div>
            <Button
              onClick={() =>
                session?.status === "completed" ? void finish() : nextQuestion()
              }
            >
              {session?.status === "completed" ? "Finish session" : "Next question"}
            </Button>
          </div>

          {result.error ? (
            <Callout tone="warning" title="Evaluation unavailable">
              {result.error} Your answer has been saved and is shown below.
            </Callout>
          ) : null}

          <div className="rounded-lg border border-line bg-surface px-4 py-3">
            <p className="text-label text-ink-muted uppercase">Your answer</p>
            <p lang="de" className="mt-1 text-body text-ink">{result.savedAnswer}</p>
          </div>

          {result.evaluation ? (
            <>
              <p className="max-w-3xl text-body text-ink-soft">
                {result.evaluation.explanation}
              </p>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {result.evaluation.categories.map((item) => (
                  <div key={item.category} className="rounded-lg border border-line bg-panel px-3 py-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-meta text-ink-soft">{item.category}</span>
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

              {result.evaluation.correctedAnswer &&
              result.evaluation.correctedAnswer !== result.savedAnswer ? (
                <div className="rounded-lg border border-success/40 bg-success/10 px-4 py-3">
                  <p className="text-label text-ink-muted uppercase">A more natural way to say it</p>
                  <p lang="de" className="mt-1 text-body text-ink">
                    {result.evaluation.correctedAnswer}
                  </p>
                </div>
              ) : null}

              {result.evaluation.corrections.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <p className="text-label text-ink-muted uppercase">Corrections</p>
                  <ul className="flex flex-col gap-2">
                    {result.evaluation.corrections.map((item, index) => (
                      <li key={`${item.original}-${index}`} className="rounded-lg border border-line bg-surface px-4 py-2.5">
                        <p className="flex flex-wrap gap-2 text-body">
                          <span lang="de" className="text-error line-through">{item.original}</span>
                          <span className="text-ink-muted">→</span>
                          <span lang="de" className="text-success">{item.suggestion}</span>
                        </p>
                        <p className="mt-1 text-meta text-ink-soft">{item.explanation}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {result.evaluation.grammarLessons.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  <span className="text-label text-ink-muted uppercase w-full">Grammar to review</span>
                  {result.evaluation.grammarLessons.map((item) => (
                    <Badge key={item} tone="accent">{item}</Badge>
                  ))}
                </div>
              ) : null}
              {result.evaluation.vocabulary.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  <span className="text-label text-ink-muted uppercase w-full">Vocabulary to review</span>
                  {result.evaluation.vocabulary.map((item) => (
                    <Badge key={item} tone="neutral"><span lang="de">{item}</span></Badge>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
        </Card>
      ) : null}

      {/* -------------------------------------------------- session summary */}
      {session && session.status === "completed" && !question ? (
        <Card padding="lg" className="flex flex-col gap-3">
          <p className="text-label text-ink-muted uppercase">Session complete</p>
          <h3 className="text-title text-ink">
            {session.position} of {session.questionCount} questions answered
          </h3>
          <div className="flex gap-2">
            <Button onClick={() => void finish()}>Back to overview</Button>
          </div>
        </Card>
      ) : null}

      {!session && stats && stats.answers === 0 ? (
        <EmptyState
          icon={<MessageSquare className="size-5" strokeWidth={1.8} />}
          title="No answers yet"
          description="Start a session to practise understanding German questions and answering them naturally."
        />
      ) : null}
    </div>
  );
}

const CEFR_LEVELS_UNUSED = CEFR_LEVELS;
