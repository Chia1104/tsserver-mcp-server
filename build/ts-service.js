import ts from "typescript";
function getTypescriptLibPath() {
    try {
        const tsPath = import.meta.resolve("typescript");
        let libPath = tsPath.replace(/\/typescript\.(mjs|js|cjs)$/, "/lib");
        if (libPath.startsWith("file:"))
            libPath = new URL(libPath).pathname;
        return libPath;
    }
    catch {
        const { createRequire } = require("module");
        const path = require("path");
        const resolved = createRequire(import.meta.url).resolve("typescript");
        return path.join(path.dirname(resolved), "lib");
    }
}
/**
 * Creates a TypeScript Language Service host (supports in-memory files + project path).
 */
export function createLanguageServiceHost(options) {
    const { projectPath, files, compilerOptions = {} } = options;
    const libPath = getTypescriptLibPath();
    return {
        getCompilationSettings() {
            return {
                ...compilerOptions,
                allowJs: compilerOptions.allowJs ?? true,
                noEmit: true,
            };
        },
        getScriptFileNames() {
            return Array.from(files.keys());
        },
        getScriptVersion(fileName) {
            return "0";
        },
        getScriptSnapshot(fileName) {
            const content = files.get(fileName);
            if (content !== undefined)
                return ts.ScriptSnapshot.fromString(content);
            // Try to read lib files (e.g. lib.d.ts)
            if (fileName.startsWith(libPath) || fileName.includes("/lib.")) {
                try {
                    const fs = require("fs");
                    const text = fs.readFileSync(fileName, "utf-8");
                    return ts.ScriptSnapshot.fromString(text);
                }
                catch {
                    return undefined;
                }
            }
            return undefined;
        },
        getCurrentDirectory() {
            return projectPath;
        },
        getDefaultLibFileName(options) {
            return ts.getDefaultLibFilePath(options);
        },
        readFile(path, encoding) {
            const c = files.get(path);
            if (c !== undefined)
                return c;
            const pathMod = require("path");
            const fullPath = path.startsWith(libPath)
                ? path
                : /^lib\.[\w.]+\.d\.ts$/.test(pathMod.basename(path))
                    ? pathMod.join(libPath, pathMod.basename(path))
                    : path;
            if (fullPath.startsWith(libPath)) {
                try {
                    const fs = require("fs");
                    return fs.readFileSync(fullPath, encoding ?? "utf-8");
                }
                catch {
                    return undefined;
                }
            }
            return undefined;
        },
        fileExists(path) {
            if (files.has(path))
                return true;
            try {
                const fs = require("fs");
                return fs.existsSync(path);
            }
            catch {
                return false;
            }
        },
    };
}
/** Convert 1-based line and 1-based offset to 0-based position */
export function lineOffsetToPosition(content, line, offset) {
    const lines = content.split(/\r?\n/);
    let pos = 0;
    for (let i = 0; i < line - 1 && i < lines.length; i++)
        pos += lines[i].length + 1;
    return Math.min(pos + (offset - 1), content.length);
}
/** Convert 0-based position to 1-based line and 1-based offset */
export function positionToLineOffset(content, position) {
    const lines = content.split(/\r?\n/);
    let pos = 0;
    for (let i = 0; i < lines.length; i++) {
        const lineLen = lines[i].length + 1;
        if (position < pos + lineLen) {
            return { line: i + 1, offset: position - pos + 1 };
        }
        pos += lineLen;
    }
    const last = lines.length;
    return { line: last, offset: (lines[last - 1]?.length ?? 0) + 1 };
}
/**
 * Creates a Language Service and a simple wrapper for running queries.
 */
export function createTsService(options) {
    const host = createLanguageServiceHost(options);
    const languageService = ts.createLanguageService(host);
    return {
        getCompletionsAtPosition(fileName, position) {
            try {
                const info = languageService.getCompletionsAtPosition(fileName, position, undefined);
                return { ok: true, data: info ?? undefined };
            }
            catch (e) {
                return { ok: false, error: e instanceof Error ? e.message : String(e) };
            }
        },
        getCompletionEntryDetails(fileName, position, entryName) {
            try {
                const info = languageService.getCompletionsAtPosition(fileName, position, undefined);
                const details = info
                    ? languageService.getCompletionEntryDetails(fileName, position, entryName, undefined, undefined, undefined, undefined)
                    : undefined;
                return { ok: true, data: details ?? undefined };
            }
            catch (e) {
                return { ok: false, error: e instanceof Error ? e.message : String(e) };
            }
        },
        getDefinitionAtPosition(fileName, position) {
            try {
                const defs = languageService.getDefinitionAtPosition(fileName, position);
                return { ok: true, data: defs ? [...defs] : undefined };
            }
            catch (e) {
                return { ok: false, error: e instanceof Error ? e.message : String(e) };
            }
        },
        getTypeDefinitionAtPosition(fileName, position) {
            try {
                const defs = languageService.getTypeDefinitionAtPosition(fileName, position);
                return { ok: true, data: defs ? [...defs] : undefined };
            }
            catch (e) {
                return { ok: false, error: e instanceof Error ? e.message : String(e) };
            }
        },
        getQuickInfoAtPosition(fileName, position) {
            try {
                const info = languageService.getQuickInfoAtPosition(fileName, position);
                return { ok: true, data: info ?? undefined };
            }
            catch (e) {
                return { ok: false, error: e instanceof Error ? e.message : String(e) };
            }
        },
        getSignatureHelpItems(fileName, position) {
            try {
                const items = languageService.getSignatureHelpItems(fileName, position, undefined);
                return { ok: true, data: items ?? undefined };
            }
            catch (e) {
                return { ok: false, error: e instanceof Error ? e.message : String(e) };
            }
        },
        getReferencesAtPosition(fileName, position) {
            try {
                const refs = languageService.getReferencesAtPosition(fileName, position);
                return { ok: true, data: refs ? [...refs] : undefined };
            }
            catch (e) {
                return { ok: false, error: e instanceof Error ? e.message : String(e) };
            }
        },
        getSemanticDiagnostics(fileName) {
            try {
                const diag = languageService.getSemanticDiagnostics(fileName);
                return { ok: true, data: [...diag] };
            }
            catch (e) {
                return { ok: false, error: e instanceof Error ? e.message : String(e) };
            }
        },
        getSyntacticDiagnostics(fileName) {
            try {
                const diag = languageService.getSyntacticDiagnostics(fileName);
                return { ok: true, data: [...diag] };
            }
            catch (e) {
                return { ok: false, error: e instanceof Error ? e.message : String(e) };
            }
        },
    };
}
