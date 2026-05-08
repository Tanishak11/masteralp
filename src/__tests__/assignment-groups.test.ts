import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/services/materials", () => ({
  isAllowedMimeType: () => true,
  isAllowedFileSize: () => true,
  processMaterial: vi.fn(),
}));
vi.mock("@/lib/storage", () => ({
  getStorage: () => ({
    save: vi.fn(),
    delete: vi.fn(),
    getSignedUrl: vi.fn().mockResolvedValue("http://signed.example/file"),
  }),
}));
vi.mock("@/lib/services/event-bus", () => ({}));
vi.mock("@google-cloud/pubsub", () => ({}));

vi.mock("@/lib/db", () => ({
  db: {
    course: { findUnique: vi.fn() },
    enrollment: { findMany: vi.fn(), findUnique: vi.fn() },
    assignment: { findUnique: vi.fn() },
    assignmentGroup: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
    assignmentGroupMember: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
    },
  },
}));

import {
  autoGenerateGroups,
  studentJoinGroupByCode,
  AssignmentError,
} from "@/lib/services/assignments";

beforeEach(() => vi.clearAllMocks());

describe("autoGenerateGroups", () => {
  it("splits enrollment into groups of <= maxGroupSize", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.assignment.findUnique).mockImplementation(async (args) => {
      const select = (args as { select?: Record<string, unknown> }).select;
      // First call (assertProfessorOwnsAssignment) selects course.professorId.
      if (select && "course" in select) {
        return {
          id: "a1",
          courseId: "c1",
          course: { professorId: "prof" },
        } as never;
      }
      // Second call (autoGenerateGroups) — different shape.
      return {
        courseId: "c1",
        mode: "GROUP",
        maxGroupSize: 5,
      } as never;
    });

    // 13 enrolled students → expect 3 groups (5, 5, 3)
    const enrollments = Array.from({ length: 13 }, (_, i) => ({
      student: { id: `s${i + 1}`, name: `Student ${i + 1}` },
    }));
    vi.mocked(db.enrollment.findMany).mockResolvedValue(enrollments as never);
    vi.mocked(db.assignmentGroupMember.findMany).mockResolvedValue([] as never);
    vi.mocked(db.assignmentGroup.count).mockResolvedValue(0);

    const created: { id: string; name: string }[] = [];
    vi.mocked(db.assignmentGroup.create).mockImplementation(async (args) => {
      const data = (args as { data: { name: string } }).data;
      const g = { id: `g${created.length + 1}`, name: data.name };
      created.push(g);
      return g as never;
    });

    const result = await autoGenerateGroups("a1", "prof");
    expect(result).toHaveLength(3);

    // All create calls should have <= 5 members
    for (const call of vi.mocked(db.assignmentGroup.create).mock.calls) {
      const data = (call[0] as { data: { members: { create: unknown[] } } }).data;
      expect(data.members.create.length).toBeLessThanOrEqual(5);
    }
  });

  it("rejects when caller is not the course professor", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.assignment.findUnique).mockResolvedValueOnce({
      id: "a1",
      courseId: "c1",
      course: { professorId: "different" },
    } as never);
    await expect(autoGenerateGroups("a1", "prof")).rejects.toBeInstanceOf(
      AssignmentError
    );
  });
});

describe("studentJoinGroupByCode", () => {
  it("happy path: joins when code matches and group has space", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.assignment.findUnique).mockResolvedValue({
      courseId: "c1",
      mode: "GROUP",
      groupCreationMode: "SELF_ASSIGN",
      maxGroupSize: 6,
      status: "PUBLISHED",
    } as never);
    vi.mocked(db.enrollment.findUnique).mockResolvedValue({
      id: "e1",
      status: "APPROVED",
    } as never);
    vi.mocked(db.assignmentGroup.findUnique).mockResolvedValue({
      id: "g1",
      assignmentId: "a1",
      _count: { members: 3 },
    } as never);
    vi.mocked(db.assignmentGroupMember.findMany).mockResolvedValue([] as never);
    vi.mocked(db.assignmentGroupMember.create).mockResolvedValue({} as never);

    const result = await studentJoinGroupByCode("a1", "s1", "abcd23");
    expect(result.groupId).toBe("g1");
    expect(vi.mocked(db.assignmentGroupMember.create)).toHaveBeenCalled();
  });

  it("rejects when group is full", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.assignment.findUnique).mockResolvedValue({
      courseId: "c1",
      mode: "GROUP",
      groupCreationMode: "SELF_ASSIGN",
      maxGroupSize: 3,
      status: "PUBLISHED",
    } as never);
    vi.mocked(db.enrollment.findUnique).mockResolvedValue({
      id: "e1",
      status: "APPROVED",
    } as never);
    vi.mocked(db.assignmentGroup.findUnique).mockResolvedValue({
      id: "g1",
      assignmentId: "a1",
      _count: { members: 3 },
    } as never);
    await expect(
      studentJoinGroupByCode("a1", "s1", "abcd23")
    ).rejects.toBeInstanceOf(AssignmentError);
  });

  it("rejects when join code is for a different assignment", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.assignment.findUnique).mockResolvedValue({
      courseId: "c1",
      mode: "GROUP",
      groupCreationMode: "SELF_ASSIGN",
      maxGroupSize: 6,
      status: "PUBLISHED",
    } as never);
    vi.mocked(db.enrollment.findUnique).mockResolvedValue({
      id: "e1",
      status: "APPROVED",
    } as never);
    vi.mocked(db.assignmentGroup.findUnique).mockResolvedValue({
      id: "g1",
      assignmentId: "OTHER",
      _count: { members: 1 },
    } as never);
    await expect(
      studentJoinGroupByCode("a1", "s1", "abcd23")
    ).rejects.toBeInstanceOf(AssignmentError);
  });

  it("rejects when groupCreationMode is not SELF_ASSIGN", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.assignment.findUnique).mockResolvedValue({
      courseId: "c1",
      mode: "GROUP",
      groupCreationMode: "PROFESSOR_CREATED",
      maxGroupSize: 6,
      status: "PUBLISHED",
    } as never);
    vi.mocked(db.enrollment.findUnique).mockResolvedValue({
      id: "e1",
      status: "APPROVED",
    } as never);
    await expect(
      studentJoinGroupByCode("a1", "s1", "abcd23")
    ).rejects.toBeInstanceOf(AssignmentError);
  });

  it("rejects when student already in a group for this assignment", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.assignment.findUnique).mockResolvedValue({
      courseId: "c1",
      mode: "GROUP",
      groupCreationMode: "SELF_ASSIGN",
      maxGroupSize: 6,
      status: "PUBLISHED",
    } as never);
    vi.mocked(db.enrollment.findUnique).mockResolvedValue({
      id: "e1",
      status: "APPROVED",
    } as never);
    vi.mocked(db.assignmentGroup.findUnique).mockResolvedValue({
      id: "g1",
      assignmentId: "a1",
      _count: { members: 1 },
    } as never);
    vi.mocked(db.assignmentGroupMember.findMany).mockResolvedValue([
      { studentId: "s1" },
    ] as never);
    await expect(
      studentJoinGroupByCode("a1", "s1", "abcd23")
    ).rejects.toBeInstanceOf(AssignmentError);
  });
});
