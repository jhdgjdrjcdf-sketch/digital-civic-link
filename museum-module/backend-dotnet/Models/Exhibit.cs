namespace Dcl.Museum.Api;

public sealed record Exhibit
{
    public string Id { get; init; } = string.Empty;
    public string Title { get; init; } = string.Empty;
    public string Subtitle { get; init; } = string.Empty;
    public string Year { get; init; } = string.Empty;
    public string Category { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;
    public string[] Impact { get; init; } = [];
    public ExhibitDocument[] Documents { get; init; } = [];
    public double[] Position { get; init; } = [];
    public string Color { get; init; } = string.Empty;
}

public sealed record ExhibitDocument
{
    public string Label { get; init; } = string.Empty;
    public string Url { get; init; } = string.Empty;
}
