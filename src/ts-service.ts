import ts from "typescript";

export interface TsServiceHostOptions {
  /** Project root (used for resolving tsconfig, node_modules) */
  projectPath: string;
  /** File path -> file content (in-memory; does not have to be read from disk) */
  files: Map<string, string>;
  /** Optional compilerOptions; uses defaults if not provided */
  compilerOptions?: ts.CompilerOptions;
}

function getTypescriptLibPath(): string {
  try {
    const tsPath = import.meta.resolve("typescript");
    let libPath = tsPath.replace(/\/typescript\.(mjs|js|cjs)$/, "/lib");
    if (libPath.startsWith("file:")) libPath = new URL(libPath).pathname;
    return libPath;
  } catch {
    const { createRequire } = require("module") as typeof import("module");
    const path = require("path") as typeof import("path");
    const resolved = createRequire(import.meta.url).resolve("typescript");
    return path.join(path.dirname(resolved), "lib");
  }
}

/**
 * Creates a TypeScript Language Service host (supports in-memory files + project path).
 */
export function createLanguageServiceHost(
  options: TsServiceHostOptions
): ts.LanguageServiceHost {
  const { projectPath, files, compilerOptions = {} } = options;
  const libPath = getTypescriptLibPath();

  return {
    getCompilationSettings(): ts.CompilerOptions {
      return {
        ...compilerOptions,
        allowJs: compilerOptions.allowJs ?? true,
        noEmit: true,
      };
    },
    getScriptFileNames(): string[] {
      return Array.from(files.keys());
    },
    getScriptVersion(fileName: string): string {
      return "0";
    },
    getScriptSnapshot(fileName: string): ts.IScriptSnapshot | undefined {
      const content = files.get(fileName);
      if (content !== undefined) return ts.ScriptSnapshot.fromString(content);
      // Try to read lib files (e.g. lib.d.ts)
      if (fileName.startsWith(libPath) || fileName.includes("/lib.")) {
        try {
          const fs = require("fs") as { readFileSync: (p: string, enc: string) => string };
          const text = fs.readFileSync(fileName, "utf-8");
          return ts.ScriptSnapshot.fromString(text);
        } catch {
          return undefined;
        }
      }
      return undefined;
    },
    getCurrentDirectory(): string {
      return projectPath;
    },
    getDefaultLibFileName(options: ts.CompilerOptions): string {
      return ts.getDefaultLibFilePath(options);
    },
    readFile(path: string, encoding?: string): string | undefined {
      const c = files.get(path);
      if (c !== undefined) return c;
      const pathMod = require("path") as typeof import("path");
      const fullPath = path.startsWith(libPath)
        ? path
        : /^lib\.[\w.]+\.d\.ts$/.test(pathMod.basename(path))
          ? pathMod.join(libPath, pathMod.basename(path))
          : path;
      if (fullPath.startsWith(libPath)) {
        try {
          const fs = require("fs") as { readFileSync: (p: string, enc?: string) => string };
          return fs.readFileSync(fullPath, encoding ?? "utf-8");
        } catch {
          return undefined;
        }
      }
      return undefined;
    },
    fileExists(path: string): boolean {
      if (files.has(path)) return true;
      try {
        const fs = require("fs");
        return fs.existsSync(path);
      } catch {
        return false;
      }
    },
  };
}

/** Convert 1-based line and 1-based offset to 0-based position */
export function lineOffsetToPosition(
  content: string,
  line: number,
  offset: number
): number {
  const lines = content.split(/\r?\n/);
  let pos = 0;
  for (let i = 0; i < line - 1 && i < lines.length; i++) pos += lines[i]!.length + 1;
  return Math.min(pos + (offset - 1), content.length);
}

/** Convert 0-based position to 1-based line and 1-based offset */
export function positionToLineOffset(
  content: string,
  position: number
): { line: number; offset: number } {
  const lines = content.split(/\r?\n/);
  let pos = 0;
  for (let i = 0; i < lines.length; i++) {
    const lineLen = lines[i]!.length + 1;
    if (position < pos + lineLen) {
      return { line: i + 1, offset: position - pos + 1 };
    }
    pos += lineLen;
  }
  const last = lines.length;
  return { line: last, offset: (lines[last - 1]?.length ?? 0) + 1 };
}

export type TsServiceResult<T> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Creates a Language Service and a simple wrapper for running queries.
 */
export function createTsService(options: TsServiceHostOptions) {
  const host = createLanguageServiceHost(options);
  const languageService = ts.createLanguageService(host);

  return {
    getCompletionsAtPosition(
      fileName: string,
      position: number
    ): TsServiceResult<ts.CompletionInfo | undefined> {
      try {
        const info = languageService.getCompletionsAtPosition(fileName, position, undefined);
        return { ok: true, data: info ?? undefined };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    getCompletionEntryDetails(
      fileName: string,
      position: number,
      entryName: string
    ): TsServiceResult<ts.CompletionEntryDetails | undefined> {
      try {
        const info = languageService.getCompletionsAtPosition(fileName, position, undefined);
        const details = info
          ? languageService.getCompletionEntryDetails(
              fileName,
              position,
              entryName,
              undefined,
              undefined,
              undefined,
              undefined
            )
          : undefined;
        return { ok: true, data: details ?? undefined };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    getDefinitionAtPosition(
      fileName: string,
      position: number
    ): TsServiceResult<ts.DefinitionInfo[] | undefined> {
      try {
        const defs = languageService.getDefinitionAtPosition(fileName, position);
        return { ok: true, data: defs ? [...defs] : undefined };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    getTypeDefinitionAtPosition(
      fileName: string,
      position: number
    ): TsServiceResult<ts.DefinitionInfo[] | undefined> {
      try {
        const defs = languageService.getTypeDefinitionAtPosition(fileName, position);
        return { ok: true, data: defs ? [...defs] : undefined };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    getQuickInfoAtPosition(
      fileName: string,
      position: number
    ): TsServiceResult<ts.QuickInfo | undefined> {
      try {
        const info = languageService.getQuickInfoAtPosition(fileName, position);
        return { ok: true, data: info ?? undefined };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    getSignatureHelpItems(
      fileName: string,
      position: number
    ): TsServiceResult<ts.SignatureHelpItems | undefined> {
      try {
        const items = languageService.getSignatureHelpItems(fileName, position, undefined);
        return { ok: true, data: items ?? undefined };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    getReferencesAtPosition(
      fileName: string,
      position: number
    ): TsServiceResult<ts.ReferenceEntry[] | undefined> {
      try {
        const refs = languageService.getReferencesAtPosition(fileName, position);
        return { ok: true, data: refs ? [...refs] : undefined };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    getSemanticDiagnostics(fileName: string): TsServiceResult<ts.Diagnostic[]> {
      try {
        const diag = languageService.getSemanticDiagnostics(fileName);
        return { ok: true, data: [...diag] };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    getSyntacticDiagnostics(fileName: string): TsServiceResult<ts.Diagnostic[]> {
      try {
        const diag = languageService.getSyntacticDiagnostics(fileName);
        return { ok: true, data: [...diag] };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
  };
}
