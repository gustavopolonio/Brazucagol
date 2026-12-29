"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Render it with the step as `key`: the title gets the focus, so that a new step is seen, and read, from its start. */
export function StepSection({
  children,
  description,
  progressText,
  title,
}: Readonly<{
  children: ReactNode;
  description?: string;
  progressText?: string;
  title: string;
}>) {
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  return (
    <section className="space-y-5">
      <div className="space-y-1">
        {progressText ? (
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[var(--homepage-panel-text-muted)]">
            {progressText}
          </p>
        ) : null}
        <h2
          className="scroll-mt-16 text-xl font-black text-[var(--homepage-panel-text-strong)] outline-none"
          ref={titleRef}
          tabIndex={-1}
        >
          {title}
        </h2>
        {description ? (
          <p className="text-sm font-semibold text-[var(--homepage-panel-text)]">{description}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}
