export type Project = {
  id: string; owner_id: string; name: string; slug: string; description: string;
  color: string; created_at: string; updated_at: string; archived_at: string | null;
};

export type Entry = {
  id: string; project_id: string; owner_id: string; type: string; title: string;
  content_md: string; occurred_at: string; tags: string[]; provenance: "user_confirmed" | "ai_proposed" | "unverified";
  metadata: Record<string, unknown>; created_at: string; updated_at: string;
};

export type Task = {
  id: string; project_id: string; owner_id: string; title: string; notes: string;
  status: "open" | "in_progress" | "done"; due_at: string | null; created_at: string;
};

export type BridgeManifest = {
  format: "project-bridge"; formatVersion: 1; exportedAt: string;
  project: Omit<Project, "owner_id">; entries: Array<Pick<Entry, "id" | "type" | "title" | "occurred_at" | "provenance" | "tags"> & { path: string }>;
  tasks: Array<Pick<Task, "id" | "title" | "status" | "due_at"> & { path: string }>;
  aiProfile?: { role: string; instructions: string };
  files: string[];
};

export type BundlePreview = {
  manifest: BridgeManifest; entryRecords: Entry[]; taskRecords: Task[];
  paths: string[]; totalBytes: number; aiProfile: { role: string; instructions: string } | null;
};
