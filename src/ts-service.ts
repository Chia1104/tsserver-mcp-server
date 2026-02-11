import ts from "typescript";
import path from "node:path";
import fs from "node:fs";

export interface TsServiceHostOptions {
  /** Project root (used for resolving tsconfig, node_modules) */
  projectPath: string;
  /** File path -> file content (in-memory; overrides disk when present) */
  files: Map<string, string>;
  /** Optional compilerOptions; uses defaults if not provided */
  compilerOptions?: ts.CompilerOptions;
  /**
   * When true (default), host will read files from disk when not in `files` map,
   * so node_modules and other project files are resolved. Set false for pure in-memory mode.
   */
  allowProjectFiles?: boolean;
}

function getTypescriptLibPath(): string {
  try {
    const tsPath = import.meta.resolve("typescript");
    let libPath = tsPath.replace(/\/typescript\.(mjs|js|cjs)$/, "/lib");
    if (libPath.startsWith("file:")) libPath = new URL(libPath).pathname;
    return libPath;
  } catch {
    const { createRequire } = require("module") as typeof import("module");
    const resolved = createRequire(import.meta.url).resolve("typescript");
    return path.join(path.dirname(resolved), "lib");
  }
}

function isLibPath(fileName: string, libPath: string): boolean {
  return fileName.startsWith(libPath) || fileName.includes("/lib.") || /^lib\.[\w.]+\.d\.ts$/.test(path.basename(fileName));
}

function resolveLibPath(fileName: string, libPath: string): string {
  return fileName.startsWith(libPath) ? fileName : path.join(libPath, path.basename(fileName));
}

/**
 * Creates a TypeScript Language Service host (supports in-memory files + project path).
 */
export function createLanguageServiceHost(
  options: TsServiceHostOptions
): ts.LanguageServiceHost {
  const { projectPath, files, compilerOptions = {}, allowProjectFiles = true } = options;
  const libPath = getTypescriptLibPath();

  function readFromDisk(filePath: string): string | undefined {
    try {
      const full = path.isAbsolute(filePath) ? filePath : path.join(projectPath, filePath);
      if (!fs.existsSync(full)) return undefined;
      return fs.readFileSync(full, "utf-8");
    } catch {
      return undefined;
    }
  }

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
      if (isLibPath(fileName, libPath)) {
        try {
          const text = fs.readFileSync(resolveLibPath(fileName, libPath), "utf-8");
          return ts.ScriptSnapshot.fromString(text);
        } catch {
          return undefined;
        }
      }
      if (allowProjectFiles) {
        const text = readFromDisk(fileName);
        if (text !== undefined) return ts.ScriptSnapshot.fromString(text);
      }
      return undefined;
    },
    getCurrentDirectory(): string {
      return projectPath;
    },
    getDefaultLibFileName(options: ts.CompilerOptions): string {
      return ts.getDefaultLibFilePath(options);
    },
    readFile(filePath: string, encoding?: string): string | undefined {
      const c = files.get(filePath);
      if (c !== undefined) return c;
      if (isLibPath(filePath, libPath)) {
        try {
          return fs.readFileSync(resolveLibPath(filePath, libPath), (encoding ?? "utf-8") as BufferEncoding);
        } catch {
          return undefined;
        }
      }
      if (allowProjectFiles) {
        const text = readFromDisk(filePath);
        if (text !== undefined) return text;
      }
      return undefined;
    },
    fileExists(filePath: string): boolean {
      if (files.has(filePath)) return true;
      if (isLibPath(filePath, libPath)) {
        return fs.existsSync(resolveLibPath(filePath, libPath));
      }
      if (allowProjectFiles) {
        const full = path.isAbsolute(filePath) ? filePath : path.join(projectPath, filePath);
        return fs.existsSync(full);
      }
      return false;
    },
  };
}

export { lineOffsetToPosition, positionToLineOffset } from "./utils.js";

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
