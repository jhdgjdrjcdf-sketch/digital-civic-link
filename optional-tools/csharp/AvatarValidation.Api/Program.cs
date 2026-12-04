using System.Text.RegularExpressions;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

app.MapGet("/health", () => Results.Ok(new { status = "ok", service = "DCL Avatar Validation" }));

app.MapPost("/api/avatar/validate", (AvatarConfig? config) =>
{
    if (config is null) return Results.BadRequest(new { error = "Avatar configuration is required." });

    var errors = new List<string>();
    if (config.Gender is not ("male" or "female")) errors.Add("gender must be male or female");
    if (config.Hairstyle is not ("curly" or "straight" or "short" or "long")) errors.Add("unsupported hairstyle");
    if (config.Outfit is not ("formal" or "casual" or "academic")) errors.Add("unsupported outfit");
    if (!IsHexColor(config.HairColor)) errors.Add("hairColor must be a 6-digit hex color");
    if (!IsHexColor(config.SkinTone)) errors.Add("skinTone must be a 6-digit hex color");
    if (!IsHexColor(config.OutfitColor)) errors.Add("outfitColor must be a 6-digit hex color");

    return errors.Count == 0
        ? Results.Ok(new { valid = true })
        : Results.ValidationProblem(errors.ToDictionary(x => x, _ => new[] { "Invalid avatar configuration." }));
});

app.Run();

static bool IsHexColor(string? value) =>
    value is not null && Regex.IsMatch(value, "^#[0-9a-fA-F]{6}$", RegexOptions.CultureInvariant);

public sealed record AvatarConfig(
    string Gender,
    string Hairstyle,
    string Outfit,
    string HairColor,
    string SkinTone,
    string OutfitColor);
