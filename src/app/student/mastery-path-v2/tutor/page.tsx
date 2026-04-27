import { TutorCardGrid } from "@/components/features/mastery-path-v2/tutor/TutorCardGrid";

export default function TutorPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Tutor</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Pick the kind of help you need. Atlas grounds every answer in your course&apos;s materials.
        </p>
      </div>
      <TutorCardGrid />
    </div>
  );
}
