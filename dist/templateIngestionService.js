"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TemplateIngestionService = void 0;
// Fetches the Confluence template page and splits its storage-format XHTML
// into sections at each top-level <h1>/<h2> heading.
class TemplateIngestionService {
    client;
    constructor(client) {
        this.client = client;
    }
    async ingestTemplate(pageId) {
        const page = await this.client.getPage(pageId);
        return parseSections(page.storageValue);
    }
}
exports.TemplateIngestionService = TemplateIngestionService;
// NOTE: simplified regex-based split; assumes headings aren't nested inside
// other markup, which holds for heading-structured template pages.
function parseSections(xhtml) {
    const headingRegex = /<h[12][^>]*>(.*?)<\/h[12]>/gis;
    const matches = [...xhtml.matchAll(headingRegex)];
    if (matches.length === 0) {
        return [];
    }
    const sections = [];
    for (let i = 0; i < matches.length; i++) {
        const match = matches[i];
        const heading = stripTags(match[1]).trim();
        const start = match.index + match[0].length;
        const end = i + 1 < matches.length ? matches[i + 1].index : xhtml.length;
        sections.push({
            id: slugify(heading),
            heading,
            contentXhtml: xhtml.slice(start, end).trim(),
        });
    }
    return sections;
}
function stripTags(html) {
    return html.replace(/<[^>]+>/g, '');
}
function slugify(text) {
    return text
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
}
//# sourceMappingURL=templateIngestionService.js.map