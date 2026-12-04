import { readFileSync } from "node:fs";
import path from "node:path";
import { marked } from "marked";
import { HELP_TOPICS, type HelpTopic } from "./help-topics";

export { HELP_TOPICS, topicForPath, type HelpTopic } from "./help-topics";

const slugify = (text: string) => text.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function readTopicMarkdown(topic: HelpTopic): string {
  return readFileSync(path.join(process.cwd(), "content", "help", `${topic.file}.md`), "utf8");
}

/** The topic as HTML (headings get ids) and its outline for the "On this page" list. */
export function renderTopic(topic: HelpTopic): { html: string; outline: { id: string; text: string; level: number }[] } {
  const md = readTopicMarkdown(topic);
  const outline: { id: string; text: string; level: number }[] = [];
  const renderer = new marked.Renderer();
  renderer.heading = function ({ tokens, depth }) {
    const text = this.parser.parseInline(tokens);
    const id = slugify(text);
    if (depth === 2 || depth === 3) outline.push({ id, text: text.replace(/<[^>]+>/g, ""), level: depth });
    return `<h${depth} id="${id}">${text}</h${depth}>\n`;
  };
  const html = marked.parse(md, { async: false, gfm: true, renderer }) as string;
  return { html, outline };
}

/** Topics whose text contains the words, with the first matching line as a snippet. */
export function searchTopics(query: string): { topic: HelpTopic; snippet: string }[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const out: { topic: HelpTopic; snippet: string }[] = [];
  for (const topic of HELP_TOPICS) {
    const line = readTopicMarkdown(topic).split("\n").find((l) => l.toLowerCase().includes(q));
    if (line !== undefined) out.push({ topic, snippet: line.replace(/[|*`#]/g, " ").replace(/\s+/g, " ").trim().slice(0, 220) });
  }
  return out;
}
