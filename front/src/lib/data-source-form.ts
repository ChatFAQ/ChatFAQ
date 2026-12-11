export type SourceKind = "pdf" | "csv" | "url" | "parser";

export interface SourceFields {
    parser: string;
    original_url: string;
    csv_header: boolean;
    title_index_col: number;
    content_index_col: number;
    url_index_col: number;
    section_index_col: number;
    role_index_col: number;
    page_number_index_col: number;
    strategy: string;
    recursive: boolean;
    splitter: string;
    chunk_size: number;
    chunk_overlap: number;
}

export interface SourceDraft {
    id: string;
    kind: SourceKind;
    fields: SourceFields;
    file: File | null;
}

/** Reuse the API's native defaults when creating a source without a schema round trip. */
export function sourceDefaults(): SourceFields {
    return {
        parser: "", original_url: "", csv_header: true,
        title_index_col: 0, content_index_col: 1, url_index_col: 2,
        section_index_col: 3, role_index_col: 4, page_number_index_col: 5,
        strategy: "no_parsing", recursive: true, splitter: "sentences",
        chunk_size: 128, chunk_overlap: 16,
    };
}

/** Django's multipart serializer accepts only fields for the chosen ingestion path. */
export function sourceForm(
    baseId: string, kind: SourceKind, fields: SourceFields, file: File | null,
): FormData {
    const form = new FormData();
    form.set("knowledge_base", baseId);
    if (fields.parser.trim()) form.set("parser", fields.parser.trim());
    if (kind === "pdf" && file) form.set("original_pdf", file);
    if (kind === "csv") {
        if (file) form.set("original_csv", file);
        for (const key of ["title_index_col", "content_index_col", "url_index_col",
            "section_index_col", "role_index_col", "page_number_index_col"] as const) {
            form.set(key, String(fields[key]));
        }
        form.set("csv_header", String(fields.csv_header));
    }
    if (kind === "url") form.set("original_url", fields.original_url.trim());
    if (kind === "pdf" || kind === "url") {
        form.set("splitter", fields.splitter);
        form.set("chunk_size", String(fields.chunk_size));
        form.set("chunk_overlap", String(fields.chunk_overlap));
    }
    if (kind === "pdf") form.set("strategy", fields.strategy);
    if (kind === "url") form.set("recursive", String(fields.recursive));
    return form;
}
