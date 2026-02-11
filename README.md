# tsserver-mcp-server

An MCP (Model Context Protocol) server built on the TypeScript Language Service. It exposes tools for completions, go-to-definition, type info, diagnostics, and more for use by AI or IDE clients.

## Install dependencies

```bash
bun install
```

## Run

```bash
bun serve
```

Runs in stdio mode for MCP client connections.

## Tools

| Tool | Description |
|------|-------------|
| `get_completions` | Get completion suggestions at the cursor position |
| `get_definition` | Get the definition location of a symbol (Go to Definition) |
| `get_type_definition` | Get the definition location of a type |
| `get_quick_info` | Get type and documentation at the cursor (Hover) |
| `get_signature_help` | Get signature help (parameter hints) at a function call |
| `get_references` | Get all reference locations of a symbol (Find References) |
| `get_diagnostics` | Get syntactic and semantic diagnostics (errors/warnings) for a file |

## Input parameters (shared by most tools)

- **filePath**: File path (absolute or relative to project root)
- **fileContent**: File content (TypeScript/JavaScript source code)
- **line** / **offset**: Cursor line and column (1-based)
- **projectPath** (optional): Project root directory; defaults to the directory of `filePath` if omitted

## Cursor MCP configuration example

Add to your Cursor MCP settings:

```json
{
  "mcpServers": {
    "tsserver": {
      "command": "bun",
      "args": ["run", "/path/to/tsserver-mcp-server/index.ts"]
    }
  }
}
```

Replace `/path/to/tsserver-mcp-server` with the actual path to this project.

## Technical notes

- Uses TypeScript’s built-in `ts.createLanguageService`; does not depend on a separate tsserver process.
- Supports “single-file content only” usage, so you can query types and completions without a full project on disk.
