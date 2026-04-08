"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Search } from "lucide-react";
import { useCallback, useState, useTransition } from "react";

interface Props {
  courses: { id: string; code: string }[];
}

export function QuestionBankFilters({ courses }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");

  const updateParams = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value && value !== "all") {
        params.set(key, value);
      } else {
        params.delete(key);
      }
      params.delete("page");
      startTransition(() => {
        router.push(`/professor/question-bank?${params.toString()}`);
      });
    },
    [router, searchParams]
  );

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    updateParams("q", query.trim());
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center mb-6">
      <form onSubmit={handleSearch} className="relative flex-1 max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search questions..."
          className="pl-9 h-9"
        />
      </form>
      <Select
        value={searchParams.get("difficulty") ?? "all"}
        onValueChange={(v) => updateParams("difficulty", v ?? "all")}
      >
        <SelectTrigger className="w-[160px] h-9">
          <SelectValue placeholder="Difficulty" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All difficulties</SelectItem>
          <SelectItem value="EASY">Easy</SelectItem>
          <SelectItem value="MEDIUM">Medium</SelectItem>
          <SelectItem value="HARD">Hard</SelectItem>
        </SelectContent>
      </Select>
      {courses.length > 1 && (
        <Select
          value={searchParams.get("course") ?? "all"}
          onValueChange={(v) => updateParams("course", v ?? "all")}
        >
          <SelectTrigger className="w-[160px] h-9">
            <SelectValue placeholder="Course" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All courses</SelectItem>
            {courses.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.code}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {isPending && (
        <span className="text-xs text-muted-foreground animate-pulse">
          Filtering...
        </span>
      )}
    </div>
  );
}
