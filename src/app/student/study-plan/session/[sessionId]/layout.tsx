/**
 * Session layout overrides the parent study-plan layout to remove the
 * StudyPlanNav tabs. The student gets a focused, distraction-free experience.
 * The StudentLayout sidebar still renders on desktop but is hidden on mobile.
 */
export default function SessionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
