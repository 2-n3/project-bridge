import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { entryMarkdown, entryPath, projectContext, projectReadme, taskMarkdown, taskPath } from "./markdown.ts";
import type { BundlePreview, BridgeManifest, Entry, Project, Task } from "./types.ts";

export const ARCHIVE_LIMITS = { files: 250, fileBytes: 25 * 1024 * 1024, totalBytes: 100 * 1024 * 1024 };
const utf8 = new TextDecoder("utf-8", { fatal: true });

export type BundleAsset = { path: string; bytes: Uint8Array };

export function buildProjectArchive(project: Project, entries: Entry[], tasks: Task[], instructions = "", assets: BundleAsset[] = [], role = ""): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const entryManifest: BridgeManifest["entries"] = [];
  for (const entry of entries) {
    const path = entryPath(entry);
    if (files[path]) throw new Error(`Duplicate archive path: ${path}`);
    files[path] = strToU8(entryMarkdown(entry));
    entryManifest.push({ id: entry.id, type: entry.type, title: entry.title, occurred_at: entry.occurred_at, provenance: entry.provenance, tags: entry.tags, path });
  }
  const taskManifest: BridgeManifest["tasks"] = [];
  for (const task of tasks) {
    const path = taskPath(task);
    if (files[path]) throw new Error(`Duplicate archive path: ${path}`);
    files[path] = strToU8(taskMarkdown(task));
    taskManifest.push({ id: task.id, title: task.title, status: task.status, due_at: task.due_at, path });
  }
  files["README.md"] = strToU8(projectReadme(project));
  files["PROJECT_CONTEXT.md"] = strToU8(projectContext(project, entries, tasks));
  files["AI_INSTRUCTIONS.md"] = strToU8(`# AI Instructions — ${project.name}\n\n## Role\n\n${role.trim() || "You are a careful project collaborator. The human owns decisions."}\n\n## Instructions\n\n${instructions.trim() || "No project-specific AI instructions have been added."}\n`);
  for (const asset of assets) {
    const path = cleanArchivePath(asset.path);
    if (!path.startsWith("Attachments/")) throw new Error("Attachments must be stored under Attachments/.");
    if (files[path]) throw new Error(`Duplicate archive path: ${path}`);
    files[path] = asset.bytes;
  }
  const allPaths = Object.keys(files).sort();
  const portableProject = { id: project.id, name: project.name, slug: project.slug, description: project.description, color: project.color, created_at: project.created_at, updated_at: project.updated_at, archived_at: project.archived_at };
  const manifest: BridgeManifest = { format: "project-bridge", formatVersion: 1, exportedAt: new Date().toISOString(), project: portableProject, entries: entryManifest, tasks: taskManifest, aiProfile: { role: role.trim(), instructions: instructions.trim() }, files: allPaths };
  files["manifest.json"] = strToU8(JSON.stringify(manifest, null, 2) + "\n");
  if (Object.keys(files).length > ARCHIVE_LIMITS.files) throw new Error("This project has too many files for one export.");
  return zipSync(files, { level: 6 });
}

export function cleanArchivePath(path: string): string {
  if (!path || path.startsWith("/") || path.includes("\\") || /^[A-Za-z]:/.test(path) || /[\u0000-\u001f]/.test(path)) throw new Error("Unsafe archive path.");
  const parts = path.split("/");
  if (parts.some(part => !part || part === "." || part === "..")) throw new Error("Unsafe archive path.");
  return path;
}

function inspectCentralDirectory(data: Uint8Array): string[] {
  if (data.length < 22) throw new Error("This file is not a valid ZIP archive.");
  if (data.length > ARCHIVE_LIMITS.totalBytes + 16 * 1024 * 1024) throw new Error("ZIP archive itself exceeds the size limit.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const min = Math.max(0, data.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = data.length - 22; i >= min; i--) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("ZIP directory record is missing.");
  const count = view.getUint16(eocd + 10, true);
  const directoryBytes = view.getUint32(eocd + 12, true);
  const directoryStart = view.getUint32(eocd + 16, true);
  if (count === 0xffff || directoryBytes === 0xffffffff || directoryStart === 0xffffffff || directoryStart + directoryBytes > eocd) throw new Error("ZIP64 or malformed archives are not supported.");
  if (count > ARCHIVE_LIMITS.files) throw new Error(`ZIP contains more than ${ARCHIVE_LIMITS.files} files.`);
  const paths: string[] = [];
  let offset = directoryStart;
  let total = 0;
  for (let index = 0; index < count; index++) {
    if (offset + 46 > directoryStart + directoryBytes || view.getUint32(offset, true) !== 0x02014b50) throw new Error("ZIP central directory is malformed.");
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressed = view.getUint32(offset + 20, true);
    const uncompressed = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const externalAttributes = view.getUint32(offset + 38, true);
    const end = offset + 46 + nameLength + extraLength + commentLength;
    if (end > directoryStart + directoryBytes) throw new Error("ZIP filename is malformed.");
    if ((flags & 1) !== 0 || (method !== 0 && method !== 8)) throw new Error("Encrypted or unsupported ZIP entries are not allowed.");
    if (uncompressed === 0xffffffff || compressed === 0xffffffff) throw new Error("ZIP64 entries are not supported.");
    total += uncompressed;
    if (uncompressed > ARCHIVE_LIMITS.fileBytes || compressed > ARCHIVE_LIMITS.fileBytes + 65536) throw new Error("A ZIP file exceeds the per-file size limit.");
    if (total > ARCHIVE_LIMITS.totalBytes) throw new Error("ZIP exceeds the total uncompressed size limit.");
    const unixMode = externalAttributes >>> 16;
    if (((unixMode & 0xf000) === 0xa000)) throw new Error("Symbolic links are not allowed in imports.");
    const nameBytes = data.subarray(offset + 46, offset + 46 + nameLength);
    let path: string;
    try { path = cleanArchivePath(utf8.decode(nameBytes)); } catch { throw new Error("ZIP contains an invalid or unsafe path."); }
    if (paths.includes(path)) throw new Error("ZIP contains duplicate paths.");
    paths.push(path);
    offset = end;
  }
  return paths;
}

function frontmatter(markdown: string): { meta: Record<string, unknown>; body: string } {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) throw new Error("A project note is missing YAML frontmatter.");
  const meta: Record<string, unknown> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(":");
    if (at < 1) continue;
    const key = line.slice(0, at).trim();
    const raw = line.slice(at + 1).trim();
    try { meta[key] = JSON.parse(raw); }
    catch { if (raw.startsWith("[") && raw.endsWith("]")) { try { meta[key] = JSON.parse(raw.replaceAll("'", '"')); } catch { meta[key] = []; } } else meta[key] = raw; }
  }
  return { meta, body: match[2].trim() };
}

export function inspectProjectArchive(data: Uint8Array): BundlePreview {
  const paths = inspectCentralDirectory(data);
  const extracted = unzipSync(data);
  const actual = Object.keys(extracted).sort();
  paths.sort();
  if (actual.length !== paths.length || actual.some((path, i) => path !== paths[i])) throw new Error("ZIP directory and file list do not match.");
  const manifestBytes = extracted["manifest.json"];
  if (!manifestBytes) throw new Error("manifest.json is required.");
  let manifest: BridgeManifest;
  try { manifest = JSON.parse(strFromU8(manifestBytes)); } catch { throw new Error("manifest.json is not valid JSON."); }
  if (manifest.format !== "project-bridge" || manifest.formatVersion !== 1 || !manifest.project?.id || !Array.isArray(manifest.entries) || !Array.isArray(manifest.tasks) || !Array.isArray(manifest.files)) throw new Error("Unsupported or invalid Project Bridge manifest.");
  if (manifest.aiProfile !== undefined && (!manifest.aiProfile || typeof manifest.aiProfile.role !== "string" || typeof manifest.aiProfile.instructions !== "string")) throw new Error("Manifest AI instructions are invalid.");
  for (const path of manifest.files) cleanArchivePath(path);
  if (new Set(manifest.files).size !== manifest.files.length) throw new Error("Manifest lists duplicate paths.");
  if (new Set(manifest.entries.map(item => item.id)).size !== manifest.entries.length || new Set(manifest.tasks.map(item => item.id)).size !== manifest.tasks.length) throw new Error("Manifest contains duplicate record IDs.");
  const listed = [...manifest.files].sort();
  if (listed.length !== actual.filter(p => p !== "manifest.json").length || listed.some((p, i) => p !== actual.filter(x => x !== "manifest.json")[i])) throw new Error("Manifest file list does not match ZIP contents.");
  const entryRecords: Entry[] = [];
  for (const item of manifest.entries) {
    const bytes = extracted[cleanArchivePath(item.path)];
    if (!bytes) throw new Error(`Missing entry note: ${item.path}`);
    const { meta, body } = frontmatter(strFromU8(bytes));
    if (meta.id !== item.id || typeof meta.title !== "string" || typeof meta.type !== "string") throw new Error(`Entry metadata does not match ${item.path}.`);
    entryRecords.push({ id: String(meta.id), project_id: manifest.project.id, owner_id: "", type: String(meta.type), title: String(meta.title), content_md: body, occurred_at: String(meta.date ?? ""), tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [], provenance: (meta.provenance === "ai_proposed" || meta.provenance === "unverified" ? meta.provenance : "user_confirmed"), metadata: {}, created_at: "", updated_at: "" });
  }
  const taskRecords: Task[] = [];
  for (const item of manifest.tasks) {
    const bytes = extracted[cleanArchivePath(item.path)];
    if (!bytes) throw new Error(`Missing task note: ${item.path}`);
    const { meta, body } = frontmatter(strFromU8(bytes));
    if (meta.id !== item.id || typeof meta.title !== "string") throw new Error(`Task metadata does not match ${item.path}.`);
    taskRecords.push({ id: String(meta.id), project_id: manifest.project.id, owner_id: "", title: String(meta.title), notes: body, status: (meta.status === "done" || meta.status === "in_progress" ? meta.status : "open"), due_at: String(meta.due || "") || null, created_at: "" });
  }
  return { manifest, entryRecords, taskRecords, paths: actual, totalBytes: actual.reduce((sum,path) => sum + (extracted[path]?.length ?? 0),0), aiProfile: manifest.aiProfile ?? null };
}

export function extractArchiveFile(data: Uint8Array, path: string): Uint8Array | null {
  const clean = cleanArchivePath(path);
  const files = unzipSync(data);
  return files[clean] ?? null;
}
