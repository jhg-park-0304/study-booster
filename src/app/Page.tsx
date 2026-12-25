import { useEffect, type ReactNode } from "react";

type Props = {
  title: string;
  /** Beside the title: where this is, or how far along. */
  crumb?: ReactNode;
  /** The way on, along the bottom of the sheet. */
  foot?: ReactNode;
  /** A sheet as tall as what is on it. Without it the sheet keeps the lesson's height, so the way on stays in one place. */
  fit?: boolean;
  busy?: boolean;
  className?: string;
  children?: ReactNode;
};

/** A screen outside a lesson, built as a lesson is: a heading, then one sheet in the middle of the window. */
export function Page({ title, crumb, foot, fit, busy, className, children }: Props) {
  useEffect(() => { document.title = `${title} · Study Booster`; }, [title]);
  return (
    <main className="main page" aria-busy={busy || undefined}>
      <header className="head">
        <h1>{title}</h1>
        {crumb && <p className="crumb">{crumb}</p>}
      </header>
      <div className="deck">
        <section className={fit ? "lesson fit" : "lesson"}>
          <div className="step">
            <div className={className ? `col ${className}` : "col"}>{children}</div>
            {foot && <footer className="foot">{foot}</footer>}
          </div>
        </section>
      </div>
    </main>
  );
}

/** Three dots for something being waited on, with the words that say what. */
export function Waiting({ children }: { children: ReactNode }) {
  return <p className="reading waiting" role="status">{children}<span className="dots3" aria-hidden="true"><i /><i /><i /></span></p>;
}
