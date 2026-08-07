import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const projectRoot = process.cwd();
const sourceRoot = path.join(projectRoot, "src");
const sourceExtensions = [".js", ".jsx", ".mjs", ".json", ".css"];
const codeExtensions = new Set([".js", ".jsx", ".mjs"]);
const importPattern = /(?:from\s+|import\s*\()(["'])(\.[^"']+)\1/g;

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(target) : [target];
  });
}

function relative(file) {
  return path.relative(projectRoot, file).replaceAll(path.sep, "/");
}

function resolveRelativeImport(importer, specifier) {
  const base = path.resolve(path.dirname(importer), specifier);
  const candidates = path.extname(base)
    ? [base]
    : [
      ...sourceExtensions.map((extension) => `${base}${extension}`),
      path.join(base, "index.js"),
      path.join(base, "index.jsx"),
      path.join(base, "index.mjs"),
    ];
  return candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) || null;
}

const codeFiles = walk(sourceRoot).filter((file) => codeExtensions.has(path.extname(file)));
const graph = new Map(codeFiles.map((file) => [file, []]));
const failures = [];

for (const file of codeFiles) {
  const source = fs.readFileSync(file, "utf8");
  for (const match of source.matchAll(importPattern)) {
    const resolved = resolveRelativeImport(file, match[2]);
    if (!resolved) {
      failures.push(`${relative(file)}: 无法解析相对导入 ${match[2]}`);
      continue;
    }
    if (graph.has(resolved)) graph.get(file).push(resolved);
  }
}

const visited = new Set();
const active = new Set();
const stack = [];
const cycleKeys = new Set();

function visit(file) {
  visited.add(file);
  active.add(file);
  stack.push(file);
  for (const dependency of graph.get(file) || []) {
    if (!visited.has(dependency)) visit(dependency);
    else if (active.has(dependency)) {
      const index = stack.indexOf(dependency);
      const cycle = [...stack.slice(index), dependency].map(relative);
      const key = cycle.join(" -> ");
      if (!cycleKeys.has(key)) {
        cycleKeys.add(key);
        failures.push(`循环依赖：${key}`);
      }
    }
  }
  stack.pop();
  active.delete(file);
}

for (const file of codeFiles) {
  if (!visited.has(file)) visit(file);
}

const forbiddenMediaModule = path.join(sourceRoot, "studio", "modules", "media");
if (fs.existsSync(forbiddenMediaModule)) {
  failures.push("Studio 的 EXIF/Canvas/压缩逻辑必须位于 src/studio/lib/media，而不是业务 modules。 ");
}

for (const file of codeFiles) {
  const source = fs.readFileSync(file, "utf8");
  const normalized = relative(file);

  if (/\b(?:localStorage|sessionStorage)\b/.test(source) && normalized !== "src/shared/preferences.js") {
    failures.push(`${normalized}: 存储访问必须通过 src/shared/preferences.js`);
  }

  if (/\bcreateImageBitmap\b|\.getImageData\s*\(/.test(source) && !normalized.startsWith("src/studio/lib/media/")) {
    failures.push(`${normalized}: 图片算法必须留在 src/studio/lib/media/`);
  }

  const isComponentOrHook = /\/(?:components|hooks)\//.test(normalized);
  if (isComponentOrHook && source.includes("shared/services/social-client")) {
    failures.push(`${normalized}: UI 与 Hook 应通过模块 services 访问社交 API`);
  }
}

if (failures.length) {
  console.error(`模块结构检查失败（${failures.length} 项）：`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`模块结构检查通过：${codeFiles.length} 个 JS/JSX 模块，相对导入完整，无循环依赖。`);
