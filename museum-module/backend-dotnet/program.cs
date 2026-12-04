var builder = WebApplication.CreateBuilder(args);
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins("http://localhost:3000", "http://localhost:5173").AllowAnyHeader().AllowAnyMethod()));
var app = builder.Build(); app.UseCors();
app.MapGet("/health", () => Results.Ok(new { service="dcl-museum-api", status="ok" }));
app.MapGet("/api/museum/exhibits", async (IWebHostEnvironment env) => { var path=Path.Combine(env.ContentRootPath,"Data","exhibits.json"); if(!File.Exists(path)) return Results.Ok(Array.Empty<object>()); return Results.Content(await File.ReadAllTextAsync(path),"application/json"); });
app.Run();
