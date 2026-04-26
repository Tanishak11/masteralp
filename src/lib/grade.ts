export function scoreToLetter(score: number): string {
  if (score >= 93) return "A";
  if (score >= 90) return "A-";
  if (score >= 87) return "B+";
  if (score >= 83) return "B";
  if (score >= 80) return "B-";
  if (score >= 77) return "C+";
  if (score >= 73) return "C";
  if (score >= 70) return "C-";
  if (score >= 67) return "D+";
  if (score >= 63) return "D";
  if (score >= 60) return "D-";
  return "F";
}

export type GradeTone = "success" | "warning" | "destructive";

export function gradeTone(score: number): GradeTone {
  if (score >= 75) return "success";
  if (score >= 55) return "warning";
  return "destructive";
}
