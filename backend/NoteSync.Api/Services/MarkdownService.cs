using System.Net;
using Ganss.Xss;
using Markdig;
using Markdig.Helpers;
using Markdig.Parsers;
using Markdig.Renderers;
using Markdig.Renderers.Html;
using Markdig.Syntax;
using Markdig.Syntax.Inlines;

namespace NoteSync.Api.Services;

public interface IMarkdownService
{
    /// <summary>Distinct titles referenced with <c>[[Title]]</c> or <c>[[Title|label]]</c>, ignoring code.</summary>
    IReadOnlyList<string> ExtractLinkTitles(string markdown);
    /// <summary>Renders Markdown to HTML that is safe to show to anyone.</summary>
    string ToSafeHtml(string markdown);
    /// <summary>A complete, printable HTML document.</summary>
    string ToHtmlDocument(string title, string markdown);
}

public sealed class WikiLinkInline : LeafInline
{
    public required string Title { get; init; }
    public required string Label { get; init; }
}

/// <summary>
/// Reads <c>[[...]]</c> as part of the Markdown grammar rather than with a bare regex over the text,
/// so that samples inside code spans and code blocks are not mistaken for links.
/// </summary>
public sealed class WikiLinkParser : InlineParser
{
    public WikiLinkParser() => OpeningCharacters = ['['];

    public override bool Match(InlineProcessor processor, ref StringSlice slice)
    {
        if (slice.PeekChar() != '[') return false;
        var start = slice.Start + 2;
        var end = start;
        while (end <= slice.End && slice.Text[end] is not ('[' or ']' or '\n')) end++;
        if (end + 1 > slice.End || slice.Text[end] != ']' || slice.Text[end + 1] != ']') return false;

        var parts = slice.Text[start..end].Split('|', 2);
        var title = parts[0].Trim();
        if (title.Length is 0 or > 200) return false;
        var label = parts.Length == 2 && parts[1].Trim().Length > 0 ? parts[1].Trim() : title;

        processor.Inline = new WikiLinkInline { Title = title, Label = label };
        slice.Start = end + 2;
        return true;
    }
}

public sealed class WikiLinkRenderer : HtmlObjectRenderer<WikiLinkInline>
{
    // Links are shown as text: the linked note may be private, so exported and public pages must not point at it.
    protected override void Write(HtmlRenderer renderer, WikiLinkInline link)
    {
        if (renderer.EnableHtmlForInline) renderer.Write("<span class=\"wiki-link\">");
        renderer.WriteEscape(link.Label);
        if (renderer.EnableHtmlForInline) renderer.Write("</span>");
    }
}

public sealed class WikiLinkExtension : IMarkdownExtension
{
    public void Setup(MarkdownPipelineBuilder pipeline) => pipeline.InlineParsers.Insert(0, new WikiLinkParser());

    public void Setup(MarkdownPipeline pipeline, IMarkdownRenderer renderer)
    {
        if (renderer is HtmlRenderer html) html.ObjectRenderers.Insert(0, new WikiLinkRenderer());
    }
}

public class MarkdownService : IMarkdownService
{
    private static readonly MarkdownPipeline Pipeline = new MarkdownPipelineBuilder()
        .UsePipeTables().UseTaskLists().UseAutoLinks().UseEmphasisExtras()
        .Use<WikiLinkExtension>().Build();

    private static readonly HtmlSanitizer Sanitizer = CreateSanitizer();

    private static HtmlSanitizer CreateSanitizer()
    {
        var s = new HtmlSanitizer();
        s.AllowedAttributes.Add("class");
        s.AllowedAttributes.Remove("style");
        foreach (var tag in new[] { "form", "button", "select", "textarea", "option", "style" }) s.AllowedTags.Remove(tag);
        s.AllowedSchemes.Add("mailto");
        return s;
    }

    public IReadOnlyList<string> ExtractLinkTitles(string markdown) =>
        Markdown.Parse(markdown, Pipeline).Descendants<WikiLinkInline>()
            .Select(x => x.Title).Distinct(StringComparer.OrdinalIgnoreCase).ToList();

    public string ToSafeHtml(string markdown) => Sanitizer.Sanitize(Markdown.ToHtml(markdown, Pipeline));

    public string ToHtmlDocument(string title, string markdown) => $$"""
        <!DOCTYPE html>
        <html lang="en">
        <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>{{WebUtility.HtmlEncode(title)}}</title>
        <style>
        body { font: 16px/1.65 system-ui, sans-serif; color: #1d2723; max-width: 46rem; margin: 2.5rem auto; padding: 0 1.25rem; }
        pre { background: #f2f4f1; padding: 1rem; overflow-x: auto; border-radius: 6px; }
        code { font-family: ui-monospace, Consolas, monospace; font-size: .9em; }
        table { border-collapse: collapse; } th, td { border: 1px solid #c9d0cb; padding: .4rem .7rem; }
        blockquote { margin-left: 0; padding-left: 1rem; border-left: 3px solid #c9d0cb; color: #55625b; }
        img { max-width: 100%; } .wiki-link { text-decoration: underline dotted; }
        @media print { body { margin: 0; max-width: none; } pre { white-space: pre-wrap; } }
        </style>
        </head>
        <body>
        <h1>{{WebUtility.HtmlEncode(title)}}</h1>
        {{ToSafeHtml(markdown)}}
        </body>
        </html>
        """;
}
