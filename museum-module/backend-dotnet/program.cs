using Dcl.Museum.Api;

var builder = WebApplication.CreateBuilder(args);
var configuredOrigins = builder.Configuration["FRONTEND_ORIGINS"];
var frontendOrigins = string.IsNullOrWhiteSpace(configuredOrigins)
    ? ["http://localhost:3000", "http://localhost:5173"]
    : configuredOrigins.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

builder.Services.AddMemoryCache();
builder.Services.AddSingleton<ExhibitRepository>();
builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy =>
        policy.WithOrigins(frontendOrigins).AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();
app.UseCors();

app.MapGet("/health", () => Results.Ok(new { service = "dcl-museum-api", status = "ok" }));
app.MapGet(
    "/api/museum/exhibits",
    async (ExhibitRepository repository, CancellationToken cancellationToken) =>
        Results.Ok(await repository.GetAllAsync(cancellationToken)));
app.MapGet(
    "/api/museum/exhibits/{id}",
    async (string id, ExhibitRepository repository, CancellationToken cancellationToken) =>
    {
        var exhibit = await repository.GetByIdAsync(id, cancellationToken);
        return exhibit is null ? Results.NotFound() : Results.Ok(exhibit);
    });

app.Run();
