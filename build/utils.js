import path from "node:path";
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
export function resolveRootAndPath(filePath, projectPath) {
    const root = projectPath ?? path.dirname(path.resolve(filePath));
    const absPath = path.isAbsolute(filePath) ? filePath : path.join(root, filePath);
    return { root, absPath };
}
export function toolError(message) {
    return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
}
export function toDefinitionOrRefEntry(fileName, textSpan, absPath, fileContent) {
    const base = { fileName, textSpan };
    if (fileName === absPath) {
        const { line, offset } = positionToLineOffset(fileContent, textSpan.start);
        base.line = line;
        base.offset = offset;
    }
    return base;
}
export function formatDiagnostic(d) {
    const file = d.file?.fileName ?? "<unknown>";
    const { line, offset } = d.file && d.start != null
        ? positionToLineOffset(d.file.getFullText(), d.start)
        : { line: 0, offset: 0 };
    const msg = typeof d.messageText === "string"
        ? d.messageText
        : d.messageText.messageText;
    return `${file}:${line}:${offset} - ${msg}`;
}
