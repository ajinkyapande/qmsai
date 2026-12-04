"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { topicForPath } from "../lib/help-topics";

/** The ? icon in the top bar: opens the help topic of the screen you are on. */
export function HelpLink() {
  const path = usePathname();
  const slug = topicForPath(path);
  return (
    <Link href={slug ? `/help/${slug}` : "/help"} className="bell help-icon" aria-label="Help and documentation for this screen" title="Help for this screen">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4" />
        <line x1="12" y1="17.5" x2="12" y2="17.51" />
      </svg>
    </Link>
  );
}
