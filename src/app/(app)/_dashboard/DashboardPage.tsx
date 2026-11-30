import { getDashboardData } from "@/data/dashboardRepo";
import { PageContainer, Section } from "@/ui";
import { MODULE_NAV } from "../navigation";
import { STAT_ICONS } from "./icons";
import { ActivitySection } from "./components/ActivitySection";
import { ContinueSection } from "./components/ContinueSection";
import { ModuleCard } from "./components/ModuleCard";
import { StatCard } from "./components/StatCard";
import { WelcomeHeader } from "./components/WelcomeHeader";

const STAT_TILES = [
  { key: "vocabulary", label: "Vocabulary learned" },
  { key: "streak", label: "Learning streak" },
  { key: "exercises", label: "Exercises completed" },
  { key: "studyTime", label: "Learning time" },
] as const;

/**
 * Dashboard composition. This component only arranges data it receives from
 * `@/data` — every number, message and list is supplied by the repository,
 * never produced here.
 */
export default async function DashboardPage() {
  const data = await getDashboardData();

  return (
    <PageContainer className="flex flex-col gap-8">
      <WelcomeHeader level={data.level} summary={data.summary} />

      <Section
        title="Learning overview"
        description="Your progress across all five modules, in one place."
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {STAT_TILES.map((tile) => (
            <StatCard
              key={tile.key}
              label={tile.label}
              icon={STAT_ICONS[tile.key]}
              stat={data.stats[tile.key]}
            />
          ))}
        </div>
      </Section>

      <Section
        title="Learning modules"
        description="Jump straight into any section of the application."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {MODULE_NAV.map((item) => (
            <ModuleCard
              key={item.id}
              href={item.href}
              label={item.label}
              description={item.description}
              icon={item.icon}
            />
          ))}
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <ContinueSection items={data.continueItems} />
        <ActivitySection items={data.activity} />
      </div>
    </PageContainer>
  );
}
