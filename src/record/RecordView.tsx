/**
 * The study record of one concept: what was written down of the sessions on it, with the learner's own answers
 * as they were given. A concept finished in conversation with the tutor, before it had a lesson, is looked at
 * again here; one finished in a lesson has the lesson itself as well, with every answer in its place.
 */
import { useEffect, useState } from "react";
import { Page, Waiting } from "../app/Page.tsx";
import type { Route } from "../app/route.ts";
import { dayText } from "../app/text.ts";
import { tr } from "../lang.ts";
import type { ConceptRecord } from "../server/routes.ts";
import { get } from "../tutor/client.ts";
import { Markdown } from "./Markdown.tsx";

export function RecordView({ book, concept, go }: { book: string; concept: string; go: (next: Route) => void }) {
  const [found, setFound] = useState<ConceptRecord | "missing" | null>(null);
  useEffect(() => {
    let live = true;
    setFound(null);
    get<ConceptRecord>(`/api/record?book=${encodeURIComponent(book)}&concept=${encodeURIComponent(concept)}`).then((r) => { if (live) setFound(r); }, () => { if (live) setFound("missing"); });
    return () => { live = false; };
  }, [book, concept]);

  const toMap = <button type="button" className="btn" onClick={() => go({ view: "map", book, concept })}>{tr("개념 지도", "Concept map")}</button>;
  if (found === null) return <Page title={tr("학습 기록", "Study record")} fit busy><Waiting>{tr("기록을 읽는 중", "Reading the record")}</Waiting></Page>;
  if (found === "missing") {
    return (
      <Page title={tr("학습 기록", "Study record")} fit foot={toMap}>
        <p className="mdnone">{tr("이 개념에는 남아 있는 학습 기록이 없습니다.", "There is no study record for this concept.")}</p>
      </Page>
    );
  }

  const days = found.sessions.map(dayText).join(", ");
  const when = found.done ? tr(`${dayText(found.done)}에 마침`, `Done on ${dayText(found.done)}`) : days ? tr(`${days}에 공부함`, `Studied on ${days}`) : "";
  return (
    <Page title={found.title} fit className="record"
      crumb={<><b>{found.book}</b><span>{found.chapter}</span>{when && <span>{when}</span>}</>}
      foot={(
        <>
          <p className="pos">{found.lesson
            ? (found.opened ? tr("수업에서 한 답은 수업 안에 그대로 있습니다.", "Your answers in the lesson are kept in the lesson.") : tr("이 개념은 대화로 공부했습니다. 수업으로 한 번 더 할 수 있습니다.", "This concept was studied in conversation. You can go through it again as a lesson."))
            : tr("이 개념은 대화로 공부해서 수업은 없고, 그때 남긴 기록이 있습니다.", "This concept was studied in conversation, so it has no lesson, only the record written then.")}</p>
          {toMap}
          {found.lesson && <button type="button" className="btn pri next" onClick={() => go({ view: "lesson", path: found.lesson! })}>{found.opened ? tr("수업 열기", "Open lesson") : tr("수업으로 다시 하기", "Do it as a lesson")}</button>}
        </>
      )}>
      <p className="eyebrow">{tr("학습 기록", "Study record")}</p>
      <Markdown text={found.text} />
    </Page>
  );
}
