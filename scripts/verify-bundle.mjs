import { execFileSync } from "node:child_process";
import { platform } from "node:os";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const root = process.cwd();
const manifest = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const fail = message => { console.error("Bundle verification failed: " + message); process.exitCode = 1; };
const requireFile = file => { if (!existsSync(resolve(root, file))) fail("missing " + file); };
if (!manifest.name || !manifest.dsh?.bundle?.patch) fail("package.json must declare name and dsh.bundle.patch");
const patchPath = manifest.dsh?.bundle?.patch?.replace(/^\.\//, "");
if (patchPath) requireFile(patchPath);
if (!manifest.main) fail("package.json main entry is missing"); else requireFile(manifest.main.replace(/^\.\//, ""));
for (const file of ["packages/dsh-plugin/lib/index.js","packages/dsh-adapter/dist/index.js","packages/gateway-core/dist/server.js","packages/gateway-core/dist/errors.js","packages/gateway-core/dist/index.js","packages/shared/dist/index.js","cordis.patch.yml","icon.svg","locale/en.json","locale/zh.json",".env.example"]) requireFile(file);
const patch = readFileSync(resolve(root, patchPath), "utf8");
if (!patch.includes("name: '" + manifest.name + "'")) fail("bundle patch does not reference the root package name");
const pluginSource = readFileSync(resolve(root, "packages/dsh-plugin/src/index.ts"), "utf8");
if (!pluginSource.includes('export const inject = ["llm"]')) fail("plugin entry must inject the DSH llm service");
if (!manifest.engines?.node || !manifest.engines?.dsh) fail("Node.js and DSH compatibility ranges must be declared");
for (const hook of ["prepare", "prepack", "preinstall", "install", "postinstall", "prepare:git"]) {
  if (manifest.scripts?.[hook]) fail("package.json must not declare install-time script '" + hook + "' (GitHub installs must work without pnpm build approvals)");
}
if (manifest.exports?.["./locale/*.json"] !== "./locale/*.json" || manifest.exports?.["./package.json"] !== "./package.json") fail("plugin locale and package metadata exports must be declared");
if (manifest.icon !== "./icon.svg") fail("package icon must reference the packaged icon.svg");
if (!manifest.dependencies?.fastify || !manifest.dependencies?.dotenv) fail("runtime dependencies must be declared at the bundle root");
for (const file of ["packages/dsh-plugin/lib/index.js","packages/dsh-adapter/dist/index.js","packages/gateway-core/dist/server.js","packages/gateway-core/dist/index.js"]) {
  const source = readFileSync(resolve(root, file), "utf8");
  if (source.includes("@dsh-gateway/shared")) fail(file + " has an unresolved workspace-only runtime import");
}
try {
  const packed = JSON.parse(execFileSync(platform() === "win32" ? "npm.cmd" : "npm", ["pack", "--dry-run", "--json"], {
    cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
    shell: platform() === "win32",
  }));
  const included = new Set((packed[0]?.files ?? []).map(file => file.path));
  for (const file of ["package.json", patchPath, manifest.main.replace(/^\.\//, ""), "packages/dsh-adapter/dist/index.js", "packages/gateway-core/dist/server.js", "packages/shared/dist/index.js", "icon.svg", "locale/en.json", "locale/zh.json"]) {
    if (!included.has(file)) fail("npm package would omit required runtime file " + file);
  }
} catch (error) {
  fail("npm pack --dry-run failed: " + (error instanceof Error ? error.message : String(error)));
}
if (process.exitCode !== 1) console.log("DSH Bundle manifest, runtime dependencies, generated entrypoints and packed file contents verified.");
