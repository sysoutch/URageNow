// A fake GitHub for the tool catalog update checks: the commits and trees API,
// raw catalog.json, codeload archives and the latest app release.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

export type Files = Record<string, string>;

export const html = (name: string, version: number) => `<!doctype html><title>${name}</title><p>${name} v${version}</p>`;

export function catalogJson(tools: Array<{ key: string; title: string; minAppVersion?: string }>): string {
  return JSON.stringify({
    categories: [],
    tools: tools.map(tool => ({ id: tool.key.replace("/", "__"), title: tool.title, href: `/${tool.key}/`, ...(tool.minAppVersion ? { minAppVersion: tool.minAppVersion } : {}) }))
  });
}

const sha = (label: string) => createHash("sha1").update(label).digest("hex");
const blob = (content: string) => createHash("sha1").update(`blob ${Buffer.byteLength(content)}\0`).update(content).digest("hex");

export async function startFakeGithub(work: string, repository = "test/URageTools", appRepository = "test/URageNow") {
  const commits = new Map<string, Files>();
  const branches = new Map<string, string>();
  const state = { latestRelease: "v0.1.6" };
  const repoPath = repository.replace("/", "\\/");
  const appPath = `/api/repos/${appRepository}/releases/latest`;

  function tarball(commit: string): Buffer {
    const root = path.join(work, "tarballs", commit);
    const top = path.join(root, `URageTools-${commit}`);
    for (const [file, content] of Object.entries(commits.get(commit) ?? {})) {
      mkdirSync(path.dirname(path.join(top, file)), { recursive: true });
      writeFileSync(path.join(top, file), content);
    }
    const out = path.join(root, "archive.tgz");
    const tar = process.platform === "win32" ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
    execFileSync(tar, ["-czf", out, "-C", root, `URageTools-${commit}`]);
    return readFileSync(out);
  }

  const commitsRoute = new RegExp(`^/api/repos/${repoPath}/commits/([^/]+)$`);
  const treesRoute = new RegExp(`^/api/repos/${repoPath}/git/trees/([0-9a-f]{40})$`);
  const rawRoute = new RegExp(`^/raw/${repoPath}/([0-9a-f]{40})/catalog\\.json$`);
  const codeloadRoute = new RegExp(`^/codeload/${repoPath}/tar\\.gz/(?:refs/heads/)?([^/]+)$`);

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://fake");
    const send = (status: number, body: string | Buffer, type = "application/json") => {
      response.writeHead(status, { "content-type": type });
      response.end(body);
    };
    let match = url.pathname.match(commitsRoute);
    if (match) {
      const commit = branches.get(decodeURIComponent(match[1] ?? ""));
      return commit ? send(200, commit, "text/plain") : send(404, "{}");
    }
    match = url.pathname.match(treesRoute);
    if (match) {
      const files = commits.get(match[1] ?? "");
      if (!files) return send(404, "{}");
      return send(200, JSON.stringify({ truncated: false, tree: Object.entries(files).map(([file, content]) => ({ path: file, type: "blob", sha: blob(content) })) }));
    }
    match = url.pathname.match(rawRoute);
    if (match) {
      const files = commits.get(match[1] ?? "");
      return files ? send(200, files["catalog.json"] ?? "{}") : send(404, "");
    }
    match = url.pathname.match(codeloadRoute);
    if (match) {
      const ref = match[1] ?? "";
      const commit = commits.has(ref) ? ref : branches.get(ref);
      return commit ? send(200, tarball(commit), "application/gzip") : send(404, "");
    }
    if (url.pathname === appPath) {
      return send(200, JSON.stringify({ tag_name: state.latestRelease, html_url: `https://github.com/${appRepository}/releases/tag/${state.latestRelease}` }));
    }
    send(404, "{}");
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    server,
    state,
    env: {
      URAGE_TOOL_CATALOG_REPOSITORY: repository,
      URAGE_APP_REPOSITORY: appRepository,
      URAGE_GITHUB_API_BASE: `${base}/api`,
      URAGE_GITHUB_CODELOAD_BASE: `${base}/codeload`,
      URAGE_GITHUB_RAW_BASE: `${base}/raw`
    },
    publish(branch: string, label: string, files: Files): string {
      const commit = sha(label);
      commits.set(commit, files);
      branches.set(branch, commit);
      return commit;
    },
    async close(): Promise<void> {
      if (!server.listening) return;
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  };
}

/** Writes files into a folder, as an older Get Tools would have left them. */
export function writeFiles(root: string, files: Files): void {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }
}
