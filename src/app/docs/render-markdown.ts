import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";

// Minimal mdast/hast -> HTML for the docs page. react-markdown is a client
// component here, so rendering 143 KB of markdown on the device (and shipping
// the whole tree twice through the RSC payload) is what made /docs lag.

type Node = { type: string; value?: string; tagName?: string; properties?: Record<string, any>; children?: Node[] };

const VOID = new Set(["br", "hr", "img"]);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const slug = (s: string) => s.toLowerCase().replace(/[^\w]+/g, "-");
const text = (n: Node): string => n.type === "text" ? n.value ?? "" : (n.children ?? []).map(text).join("");

function attrs(tag: string, node: Node, extra: string[] = []) {
    const p = node.properties ?? {};
    const parts = [...extra];
    if (p.href) parts.push(`href="${esc(String(p.href))}"`);
    if (p.src) parts.push(`src="${esc(String(p.src))}"`);
    if (p.alt) parts.push(`alt="${esc(String(p.alt))}"`);
    if (p.start) parts.push(`start="${p.start}"`);
    return parts.length ? " " + parts.join(" ") : "";
}

function codeBlock(node: Node): string {
    const code = (node.children ?? []).find(c => c.tagName === "code") ?? node;
    const cls = String((code.properties?.className ?? []).join(" "));
    const lang = /language-(\w+)/.exec(cls)?.[1] ?? "";
    const body = esc(text(code).replace(/\n$/, ""));
    return `<div data-code-block><div class="docs-code-head"><span class="docs-lang">${esc(lang)}</span>`
        + `<button type="button" data-copy class="docs-copy">Copy</button>`
        + `</div><pre class="styled-scrollbar"><code>${body}</code></pre></div>`;
}

function serialize(node: Node): string {
    if (node.type === "text") return esc(node.value ?? "");
    if (node.type === "root") return (node.children ?? []).map(serialize).join("");
    if (node.type !== "element" || !node.tagName) return "";
    const tag = node.tagName;

    if (tag === "pre") return codeBlock(node);
    if (tag === "code") return `<code>${esc(text(node))}</code>`;
    if (tag === "table") return `<div class="docs-table-wrap styled-scrollbar"><table>${(node.children ?? []).map(serialize).join("")}</table></div>`;
    if (tag === "img") return `<img${attrs(tag, node, [])} />`;

    const extra: string[] = [];
    if (tag === "h2" || tag === "h3") extra.push(`id="${slug(text(node))}"`);

    const inner = (node.children ?? []).map(serialize).join("");
    if (VOID.has(tag)) return `<${tag}${attrs(tag, node, extra)} />`;
    return `<${tag}${attrs(tag, node, extra)}>${inner}</${tag}>`;
}

let cache: { md: string; html: string } | null = null;

export function renderDocsHtml(markdown: string): string {
    if (cache?.md === markdown) return cache.html;
    const processor = unified().use(remarkParse).use(remarkGfm).use(remarkRehype);
    const tree = processor.runSync(processor.parse(markdown)) as unknown as Node;
    cache = { md: markdown, html: serialize(tree) };
    return cache.html;
}