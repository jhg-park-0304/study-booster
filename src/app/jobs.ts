/** The lessons being written in the background, looked in on while one is running. */
import { useCallback, useEffect, useRef, useState } from "react";
import { tr } from "../lang.ts";
import type { Job } from "../server/jobs.ts";
import type { Prepare } from "../server/prepare.ts";
import { get, post } from "../tutor/client.ts";

export type { Job };
export const PHASES: Record<Job["phase"], string> = {
  starting: tr("시작하는 중", "Starting"),
  reading: tr("프로필과 지도, 학습 기록을 읽는 중", "Reading the profile, the map and the study record"),
  writing: tr("수업을 쓰는 중", "Writing the lesson"),
  checking: tr("수업 파일을 검사하는 중", "Checking the lesson file"),
  reviewing: tr("다른 눈으로 검토하는 중", "Reviewing with fresh eyes"),
  fixing: tr("검토에서 나온 것을 고치는 중", "Fixing what the review found"),
};

export type Jobs = {
  list: Job[];
  /** The job for a concept, if one was started since the server came up: the newest. */
  of: (book: string, concept: string) => Job | undefined;
  running: Job | undefined;
  /** Whether this concept's lesson is one the app will write by itself, in its turn. */
  waiting: (book: string, concept: string) => boolean;
  start: (book: string, concept: string, again?: boolean) => Promise<void>;
  cancel: (id: string) => Promise<void>;
};

/** `onSettled` is called when a job that was running ends, so lists that show lessons can be read again. */
export function useJobs(onSettled: () => void): Jobs {
  const [list, setList] = useState<Job[]>([]);
  const [ahead, setAhead] = useState<Prepare | null>(null);
  const settled = useRef(onSettled);
  settled.current = onSettled;
  const was = useRef(new Set<string>());
  const read = useCallback(async () => {
    const [jobs, prepare] = await Promise.all([get<Job[]>("/api/jobs").catch(() => null), get<Prepare>("/api/prepare").catch(() => null)]);
    setAhead(prepare);
    if (!jobs) return;
    const now = new Set(jobs.filter((j) => j.state === "running").map((j) => j.id));
    if ([...was.current].some((id) => !now.has(id))) settled.current();
    was.current = now;
    setList(jobs);
  }, []);
  useEffect(() => { void read(); }, [read]);
  const running = list.find((j) => j.state === "running");
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(read, 2500);
    return () => clearInterval(timer);
  }, [running?.id, read]);
  // Lessons written ahead start on the server's own time, so while some are waiting the list is looked at now and then.
  const some = (ahead?.waiting.length ?? 0) > 0;
  useEffect(() => {
    if (running || !some) return;
    const timer = setInterval(read, 5000);
    return () => clearInterval(timer);
  }, [running?.id, some, read]);
  return {
    list, running,
    waiting: (book, concept) => ahead?.waiting.some((w) => w.book === book && w.concept === concept) ?? false,
    of: (book, concept) => list.find((j) => j.book === book && j.concept === concept),
    start: async (book, concept, again = false) => {
      // Asked for here, on the learner's own click: a lesson takes about twenty minutes, and the notice says when it is ready.
      if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
      try { await post("/api/generate", { book, concept, again }); } finally { await read(); }
    },
    cancel: async (id) => { await post("/api/jobs/cancel", { id }); await read(); },
  };
}

/** "3분째" for a job that is running, from when it started. */
export function elapsed(job: Job, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(job.startedAt)) / 60_000);
  return minutes < 1 ? tr("방금 시작", "just started") : tr(`${minutes}분째`, `${minutes} min so far`);
}
