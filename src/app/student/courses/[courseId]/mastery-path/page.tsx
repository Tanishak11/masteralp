import { redirect } from "next/navigation";

type Props = { params: Promise<{ courseId: string }> };

export default async function MasteryPathIndex({ params }: Props) {
  const { courseId } = await params;
  redirect(`/student/courses/${courseId}/mastery-path/today`);
}
