import test from "node:test";
import assert from "node:assert/strict";
import { zipSync, unzipSync, strFromU8, strToU8 } from "fflate";
import { buildProjectArchive, extractArchiveFile, inspectProjectArchive } from "../lib/archive.ts";
import { entryPath } from "../lib/markdown.ts";
import { buildBridgeZipPrompt } from "../lib/bridge-prompt.ts";
import type { Entry, Project, Task } from "../lib/types.ts";

const project: Project = { id:"11111111-1111-4111-8111-111111111111", owner_id:"22222222-2222-4222-8222-222222222222", name:"Internet", slug:"internet", description:"Research and experiments", color:"#83a7ff", created_at:"2026-01-01T00:00:00.000Z", updated_at:"2026-01-03T00:00:00.000Z", archived_at:null };
const entry: Entry = { id:"33333333-3333-4333-8333-333333333333", project_id:project.id, owner_id:project.owner_id, type:"journal", title:"First research session", content_md:"# Work completed\n\nRead about creator marketplaces.\n\n- Next: compare fees", occurred_at:"2026-01-03T12:00:00.000Z", tags:["research","marketplace"], provenance:"user_confirmed", metadata:{ source:"user" }, created_at:"2026-01-03T12:00:00.000Z", updated_at:"2026-01-03T12:00:00.000Z" };
const task: Task = { id:"44444444-4444-4444-8444-444444444444", project_id:project.id, owner_id:project.owner_id, title:"Compare marketplace fees", notes:"Record source links", status:"open", due_at:null, created_at:"2026-01-03T12:00:00.000Z" };

test("ZIP export/import preserves Markdown data and binary attachments", () => {
  const binary = new Uint8Array([0,255,17,128,3,42,0,211]);
  const archive = buildProjectArchive(project,[entry],[task],"Use careful source attribution.",[{path:"Attachments/circuit-photo.bin",bytes:binary}]);
  const preview = inspectProjectArchive(archive);
  assert.equal(preview.manifest.project.name,"Internet");
  assert.equal(preview.entryRecords.length,1);
  assert.equal(preview.entryRecords[0].content_md,entry.content_md);
  assert.deepEqual(preview.entryRecords[0].tags,entry.tags);
  assert.equal(preview.entryRecords[0].provenance,"user_confirmed");
  assert.equal(preview.taskRecords[0].title,task.title);
  assert.deepEqual(extractArchiveFile(archive,"Attachments/circuit-photo.bin"),binary);
  const readme = new TextDecoder().decode(extractArchiveFile(archive,"README.md")!);
  assert.match(readme,/\[\[PROJECT_CONTEXT\]\]/);
});

test("ZIP round-trip preserves project AI profile and exposes it only as an explicit import choice", () => {
  const archive = buildProjectArchive(project, [entry], [], "Keep source links.", [], "Research partner");
  const preview = inspectProjectArchive(archive);
  assert.deepEqual(preview.aiProfile, { role: "Research partner", instructions: "Keep source links." });
  const instructions = new TextDecoder().decode(extractArchiveFile(archive, "AI_INSTRUCTIONS.md")!);
  assert.match(instructions, /Research partner/);
  assert.match(instructions, /Keep source links/);
});

test("project notes use flexible Obsidian folders and generated handoff prompt describes the import contract", () => {
  const typed = (type: string) => ({ ...entry, type });
  assert.match(entryPath(typed("ai_skill") as Entry), /^AI-Skills\//);
  assert.match(entryPath(typed("code") as Entry), /^Code\//);
  assert.match(entryPath(typed("procedure") as Entry), /^Documentation\//);
  const prompt = buildBridgeZipPrompt(project, "## Existing fact\nKeep its UUID.", "en");
  assert.match(prompt, /formatVersion: 1/);
  assert.match(prompt, /manifest\.aiProfile/);
  assert.match(prompt, /Do not use `user_confirmed`/);
  assert.match(prompt, /Existing fact/);
});

test("import rejects zip-slip paths before extraction", () => {
  const malicious = zipSync({ "../outside.md": strToU8("escape"), "manifest.json": strToU8("{}") });
  assert.throws(() => inspectProjectArchive(malicious),/unsafe path/i);
});

test("import rejects archives without a supported manifest", () => {
  const archive = zipSync({ "README.md": strToU8("not a bridge archive") });
  assert.throws(() => inspectProjectArchive(archive),/manifest.json is required/i);
});

test("import rejects unsupported manifest versions", () => {
  const files = unzipSync(buildProjectArchive(project,[],[]));
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  manifest.formatVersion = 99;
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  assert.throws(() => inspectProjectArchive(zipSync(files)),/Unsupported or invalid Project Bridge manifest/);
});

test("export rejects duplicate generated paths", () => {
  assert.throws(() => buildProjectArchive(project,[entry, { ...entry }],[]),/Duplicate archive path/);
});
