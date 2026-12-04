using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace Dcl.Museum.Api;

public sealed class ExhibitRepository(IWebHostEnvironment environment, IMemoryCache cache, ILogger<ExhibitRepository> logger)
{
    private const string CacheKey = "museum:exhibits:v1";
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    public async Task<IReadOnlyList<Exhibit>> GetAllAsync(CancellationToken cancellationToken)
    {
        if (cache.TryGetValue(CacheKey, out IReadOnlyList<Exhibit>? cached) && cached is not null)
            return cached;

        var path = Path.Combine(environment.ContentRootPath, "Data", "exhibits.json");
        if (!File.Exists(path))
        {
            logger.LogWarning("Museum exhibit data file is missing at {Path}", path);
            return Array.Empty<Exhibit>();
        }

        await using var stream = File.OpenRead(path);
        var items = await JsonSerializer.DeserializeAsync<List<Exhibit>>(stream, JsonOptions, cancellationToken)
                    ?? [];
        var safeItems = items.Where(IsValid).ToArray();
        cache.Set(CacheKey, safeItems, TimeSpan.FromMinutes(2));
        return safeItems;
    }

    public async Task<Exhibit?> GetByIdAsync(string id, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(id) || id.Length > 80) return null;
        return (await GetAllAsync(cancellationToken)).FirstOrDefault(x =>
            string.Equals(x.Id, id, StringComparison.OrdinalIgnoreCase));
    }

    private static bool IsValid(Exhibit item) =>
        !string.IsNullOrWhiteSpace(item.Id) && item.Id.Length <= 80 &&
        !string.IsNullOrWhiteSpace(item.Title) && item.Title.Length <= 160 &&
        item.Impact.Length <= 30 && item.Documents.Length <= 100;
}
