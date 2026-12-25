/** The lessons being written in the background, looked in on while one is running. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Job } from "../server/jobs.ts";
import { get, post } from "../tutor/client.ts";

export type { Job };
export const PHASES: Record<Job["phase"], string> = {
  starting: "시작하는 중",
  reading: "프로필과 지도, 학습 기록을 읽는 중",
  writing: "수업을 쓰는 중",
  checking: "수업 파일을 검사하는 중",
  reviewing: "다른 눈으로 검토하는 중",
  fixing: "검토에서 나온 것을 고치는 중",
};

export type Jobs = {
  list: Job[];
  /** The job for a concept, if one was started since the server came up: the newest. */
  of: (book: string, concept: string) => Job | undefined;
  running: Job | undefined;
  start: (book: string, concept: string, again?: boolean) => Promise<void>;
  cancel: (id: string) => Promise<void>;
};

/** `onSettled` is called when a job that was running ends, so lists that show lessons can be read again. */
export function useJobs(onSettled: () => void): Jobs {
  const [list, setList] = useState<Job[]>([]);
  const settled = useRef(onSettled);
  settled.current = onSettled;
  const was = useRef(new Set<string>());
  const read = useCallback(async () => {
    const jobs = await get<Job[]>("/api/jobs").catch(() => null);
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
  return {
    list, running,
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
  return minutes < 1 ? "방금 시작" : `${minutes}분째`;
}
