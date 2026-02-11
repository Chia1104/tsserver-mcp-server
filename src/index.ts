import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  createTsService,
  lineOffsetToPosition,
  positionToLineOffset,
} from "./ts-service.js";
import path from "node:path";
import ts from "typescript";

const server = new McpServer({
  name: "tsserver-mcp-server",
  version: "1.0.0",
});

const fileInputSchema = {
  filePath: z.string().describe("File path (absolute or relative to project root)"),
  fileContent: z.string().describe("File content (TypeScript/JavaScript source code)"),
  line: z.number().int().min(1).describe("Cursor line (1-based)"),
  offset: z.number().int().min(1).describe("Cursor column (1-based)"),
  projectPath: z
    .string()
    .optional()
    .describe("Project root directory; defaults to the directory of filePath if omitted"),
};

function buildService(
  filePath: string,
  fileContent: string,
  projectPath?: string
) {
  const root = projectPath ?? path.dirname(path.resolve(filePath));
  const absPath = path.isAbsolute(filePath) ? filePath : path.join(root, filePath);
  const files = new Map<string, string>([[absPath, fileContent]]);
  return createTsService({ projectPath: root, files });
}

function formatDiagnostic(d: import("typescript").Diagnostic): string {
  const file = d.file?.fileName ?? "<unknown>";
  const { line, offset } = d.file && d.start != null
    ? positionToLineOffset(d.file.getFullText(), d.start)
    : { line: 0, offset: 0 };
  const msg = typeof d.messageText === "string"
    ? d.messageText
    : d.messageText.messageText;
  return `${file}:${line}:${offset} - ${msg}`;
}

// --- Completions ---
server.registerTool(
  "get_completions",
  {
    description: "Get completion suggestions (completion list) at the given position",
    inputSchema: fileInputSchema,
  },
  async ({ filePath, fileContent, line, offset, projectPath }) => {
    const svc = buildService(filePath, fileContent, projectPath);
    const root = projectPath ?? path.dirname(path.resolve(filePath));
    const absPath = path.isAbsolute(filePath) ? filePath : path.join(root, filePath);
    const position = lineOffsetToPosition(fileContent, line, offset);
    const result = svc.getCompletionsAtPosition(absPath, position);
    if (!result.ok) {
      return { content: [{ type: "text", text: `Error: ${result.error}` }], isError: true };
    }
    const list = result.data?.entries?.map((e) => ({
      name: e.name,
      kind: e.kind,
      sortText: e.sortText,
      insertText: e.insertText ?? e.name,
    })) ?? [];
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            { isIncomplete: result.data?.isIncomplete ?? false, entries: list },
            null,
            2
          ),
        },
      ],
    };
  }
);

// --- Definition ---
server.registerTool(
  "get_definition",
  {
    description: "Get the definition location of the symbol at the cursor (Go to Definition)",
    inputSchema: fileInputSchema,
  },
  async ({ filePath, fileContent, line, offset, projectPath }) => {
    const svc = buildService(filePath, fileContent, projectPath);
    const root = projectPath ?? path.dirname(path.resolve(filePath));
    const absPath = path.isAbsolute(filePath) ? filePath : path.join(root, filePath);
    const position = lineOffsetToPosition(fileContent, line, offset);
    const result = svc.getDefinitionAtPosition(absPath, position);
    if (!result.ok) {
      return { content: [{ type: "text", text: `Error: ${result.error}` }], isError: true };
    }
    const defs = (result.data ?? []).map((d) => {
      const base: { fileName: string; line?: number; offset?: number; textSpan: { start: number; length: number } } = {
        fileName: d.fileName,
        textSpan: d.textSpan,
      };
      if (d.fileName === absPath) {
        const { line: l, offset: o } = positionToLineOffset(fileContent, d.textSpan.start);
        base.line = l;
        base.offset = o;
      }
      return base;
    });
    return {
      content: [{ type: "text", text: JSON.stringify(defs, null, 2) }],
    };
  }
);

// --- Type definition ---
server.registerTool(
  "get_type_definition",
  {
    description: "Get the definition location of the type at the cursor",
    inputSchema: fileInputSchema,
  },
  async ({ filePath, fileContent, line, offset, projectPath }) => {
    const svc = buildService(filePath, fileContent, projectPath);
    const root = projectPath ?? path.dirname(path.resolve(filePath));
    const absPath = path.isAbsolute(filePath) ? filePath : path.join(root, filePath);
    const position = lineOffsetToPosition(fileContent, line, offset);
    const result = svc.getTypeDefinitionAtPosition(absPath, position);
    if (!result.ok) {
      return { content: [{ type: "text", text: `Error: ${result.error}` }], isError: true };
    }
    return {
      content: [{ type: "text", text: JSON.stringify(result.data ?? [], null, 2) }],
    };
  }
);

// --- Quick info (type / docs) ---
server.registerTool(
  "get_quick_info",
  {
    description: "Get type and documentation at the cursor (hover)",
    inputSchema: fileInputSchema,
  },
  async ({ filePath, fileContent, line, offset, projectPath }) => {
    const svc = buildService(filePath, fileContent, projectPath);
    const root = projectPath ?? path.dirname(path.resolve(filePath));
    const absPath = path.isAbsolute(filePath) ? filePath : path.join(root, filePath);
    const position = lineOffsetToPosition(fileContent, line, offset);
    const result = svc.getQuickInfoAtPosition(absPath, position);
    if (!result.ok) {
      return { content: [{ type: "text", text: `Error: ${result.error}` }], isError: true };
    }
    const info = result.data;
    if (!info) {
      return { content: [{ type: "text", text: "No quick info at this position." }] };
    }
    const display = ts.displayPartsToString(info.displayParts);
    const doc = ts.displayPartsToString(info.documentation);
    const text = [display, doc].filter(Boolean).join("\n\n");
    return { content: [{ type: "text", text }] };
  }
);

// --- Signature help ---
server.registerTool(
  "get_signature_help",
  {
    description: "Get signature help (parameter hints) at a function call",
    inputSchema: fileInputSchema,
  },
  async ({ filePath, fileContent, line, offset, projectPath }) => {
    const svc = buildService(filePath, fileContent, projectPath);
    const root = projectPath ?? path.dirname(path.resolve(filePath));
    const absPath = path.isAbsolute(filePath) ? filePath : path.join(root, filePath);
    const position = lineOffsetToPosition(fileContent, line, offset);
    const result = svc.getSignatureHelpItems(absPath, position);
    if (!result.ok) {
      return { content: [{ type: "text", text: `Error: ${result.error}` }], isError: true };
    }
    const items = result.data;
    if (!items?.items?.length) {
      return { content: [{ type: "text", text: "No signature help at this position." }] };
    }
    const current = items.items[items.selectedItemIndex ?? 0]!;
    const label = [
      ts.displayPartsToString(current.prefixDisplayParts),
      current.parameters
        .map((p) => ts.displayPartsToString(p.displayParts))
        .join(ts.displayPartsToString(current.separatorDisplayParts)),
      ts.displayPartsToString(current.suffixDisplayParts),
    ].join("");
    const doc = ts.displayPartsToString(current.documentation);
    const text = [label, doc].filter(Boolean).join("\n\n");
    return { content: [{ type: "text", text }] };
  }
);

// --- References ---
server.registerTool(
  "get_references",
  {
    description: "Get all reference locations of the symbol at the cursor (Find References)",
    inputSchema: fileInputSchema,
  },
  async ({ filePath, fileContent, line, offset, projectPath }) => {
    const svc = buildService(filePath, fileContent, projectPath);
    const root = projectPath ?? path.dirname(path.resolve(filePath));
    const absPath = path.isAbsolute(filePath) ? filePath : path.join(root, filePath);
    const position = lineOffsetToPosition(fileContent, line, offset);
    const result = svc.getReferencesAtPosition(absPath, position);
    if (!result.ok) {
      return { content: [{ type: "text", text: `Error: ${result.error}` }], isError: true };
    }
    const refs = (result.data ?? []).map((ref) => {
      const base: { fileName: string; line?: number; offset?: number; textSpan: { start: number; length: number } } = {
        fileName: ref.fileName,
        textSpan: ref.textSpan,
      };
      if (ref.fileName === absPath) {
        const { line: l, offset: o } = positionToLineOffset(fileContent, ref.textSpan.start);
        base.line = l;
        base.offset = o;
      }
      return base;
    });
    return {
      content: [{ type: "text", text: JSON.stringify(refs, null, 2) }],
    };
  }
);

// --- Diagnostics (syntax + semantic) ---
server.registerTool(
  "get_diagnostics",
  {
    description: "Get syntactic and semantic diagnostics (errors/warnings) for the file",
    inputSchema: {
      filePath: z.string().describe("File path"),
      fileContent: z.string().describe("File content"),
      projectPath: z.string().optional().describe("Project root directory"),
    },
  },
  async ({ filePath, fileContent, projectPath }) => {
    const svc = buildService(filePath, fileContent, projectPath);
    const root = projectPath ?? path.dirname(path.resolve(filePath));
    const absPath = path.isAbsolute(filePath) ? filePath : path.join(root, filePath);
    const syn = svc.getSyntacticDiagnostics(absPath);
    const sem = svc.getSemanticDiagnostics(absPath);
    if (!syn.ok || !sem.ok) {
      return {
        content: [
          {
            type: "text",
            text: `Errors: ${syn.ok ? "" : syn.error} ${sem.ok ? "" : sem.error}`,
          },
        ],
        isError: true,
      };
    }
    const all = [...syn.data, ...sem.data];
    const lines = all.map(formatDiagnostic);
    return {
      content: [
        {
          type: "text",
          text: lines.length ? lines.join("\n") : "No diagnostics.",
        },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
