"use client";

import { useEffect, useRef } from "react";

import { InfoBox } from "@/components/ui/InfoBox";
import type { ActionFeedback } from "@/lib/transfer-messages";

/** Comes into view when it appears, because the button of the action may be far from it. */
export function ActionFeedbackBox({ feedback }: Readonly<{ feedback: ActionFeedback }>) {
  const boxRef = useRef<HTMLDivElement>(null);

  // With braces: some browsers return a promise from `scrollIntoView`, which is not a cleanup function.
  useEffect(() => {
    boxRef.current?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <div className="scroll-m-4" ref={boxRef} role={feedback.tone === "error" ? "alert" : "status"}>
      <InfoBox>{feedback.text}</InfoBox>
    </div>
  );
}
