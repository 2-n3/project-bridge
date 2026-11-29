import type { Entry, Project, Task } from "./types.ts";

const quote = (value: string) => JSON.stringify(value);
const safeName = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9 _-]/g, "").trim().replace(/\s+/g, "-").slice(0, 70) || "untitled";

export function entryPath(entry: Entry): string {
  const type = entry.type.toLowerCase();
  const section = ["journal", "session"].includes(type) ? "Journal"
    : ["research", "source"].includes(type) ? "Research"
      : ["ai_skill", "skill", "instruction", "agent_instruction"].includes(type) ? "AI-Skills"
        : ["code", "snippet"].includes(type) ? "Code"
          : ["documentation", "manual", "procedure"].includes(type) ? "Documentation"
            : ["visualization", "visual", "diagram"].includes(type) ? "Visuals" : "Knowledge";
  return `${section}/${entry.occurred_at.slice(0, 10)}-${safeName(entry.title)}-${entry.id.slice(0, 8)}.md`;
}

export function taskPath(task: Task): string { return `Tasks/${safeName(task.title)}-${task.id.slice(0, 8)}.md`; }

export function entryMarkdown(entry: Entry): string {
  const lines = ["---", `id: ${quote(entry.id)}`, `type: ${quote(entry.type)}`, `title: ${quote(entry.title)}`, `date: ${quote(entry.occurred_at)}`, `provenance: ${quote(entry.provenance)}`, `tags: [${entry.tags.map(quote).join(", ")}]`, "---", "", entry.content_md.trim(), ""];
  return lines.join("\n");
}

export function taskMarkdown(task: Task): string {
  return ["---", `id: ${quote(task.id)}`, 'type: "task"', `title: ${quote(task.title)}`, `status: ${quote(task.status)}`, `due: ${quote(task.due_at ?? "")}`, "---", "", task.notes.trim(), ""].join("\n");
}

export function projectReadme(project: Project): string {
  return `# ${project.name}\n\n${project.description || "A Project Bridge workspace. This folder is plain Markdown and can be opened directly in Obsidian."}\n\n## Folders\n\n- [[PROJECT_CONTEXT]] — project summary for collaborators and AI tools\n- [[AI_INSTRUCTIONS]] — project-specific working instructions\n- [[Knowledge/|Knowledge]] — durable notes and discoveries\n- [[Journal/|Journal]] — dated work log\n- [[Research/|Research]] — sources and investigations\n- [[Tasks/|Tasks]] — project tasks\n- [[AI-Skills/|AI Skills]] — reusable instructions and procedures\n- [[Code/|Code]] — project code and snippets\n- [[Documentation/|Documentation]] — manuals and technical notes\n- [[Visuals/|Visuals]] — diagrams and visual records\n- [[Attachments/|Attachments]] — original project files\n\nExport format: Project Bridge ZIP v1.\n`;
}

export function projectContext(project: Project, entries: Entry[], tasks: Task[]): string {
  const recent = [...entries].sort((a,b) => b.occurred_at.localeCompare(a.occurred_at)).slice(0, 20);
  return `# ${project.name} — Project Context\n\n${project.description || "No project description has been added yet."}\n\n## Current state\n\n${recent.length ? recent.map((e) => `- [[${entryPath(e).replace(/\.md$/, "")}|${e.title}]] (${e.type}, ${e.occurred_at.slice(0,10)})`).join("\n") : "No entries yet."}\n\n## Open tasks\n\n${tasks.filter(t => t.status !== "done").length ? tasks.filter(t => t.status !== "done").map(t => `- [[${taskPath(t).replace(/\.md$/, "")}|${t.title}]] — ${t.status}`).join("\n") : "No open tasks."}\n`;
}
