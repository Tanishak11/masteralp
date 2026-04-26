import { notFound } from "next/navigation";
import { getTutorAgent } from "@/lib/agents/definitions/tutors";
import { TutorChat } from "@/components/features/mastery-path-v2/tutor/TutorChat";

type Props = { params: Promise<{ mode: string }> };

export default async function TutorModePage({ params }: Props) {
  const { mode } = await params;
  const agent = getTutorAgent(mode);
  if (!agent) notFound();

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-xl font-semibold">{agent.label}</h1>
      </div>
      <TutorChat mode={mode} agentLabel={agent.label} />
    </div>
  );
}
