using System.Reflection;
using System.Text;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using NoteSync.Api.Data;
using NoteSync.Api.Infrastructure;
using NoteSync.Api.Repositories;
using NoteSync.Api.Services;

var builder = WebApplication.CreateBuilder(args);
var services = builder.Services;
var config = builder.Configuration;

// ---------- Settings ----------
if (builder.Environment.IsDevelopment())
{
    DevelopmentSecrets.Configure(config);
    if (args.Contains("--prepare-seed"))
    {
        var directory = Path.GetFullPath(Path.Combine(builder.Environment.ContentRootPath, "../../database"));
        var sql = File.ReadAllText(Path.Combine(directory, "seed.sql"));
        foreach (var role in DevelopmentSecrets.Roles)
        {
            var hash = BCrypt.Net.BCrypt.HashPassword(config[$"Demo:{role}"]!, AuthService.WorkFactor);
            sql = sql.Replace($"@{role}Hash", $"'{hash}'");
        }
        File.WriteAllText(Path.Combine(directory, "seed.local.sql"), sql);
        return;
    }
}
services.Configure<JwtOptions>(config.GetSection("Jwt"));
services.Configure<NoteOptions>(config.GetSection("Notes"));
var jwt = config.GetSection("Jwt").Get<JwtOptions>() ?? new JwtOptions();
if (Encoding.UTF8.GetByteCount(jwt.Key) < 32)
    throw new InvalidOperationException("Set Jwt:Key to a secret of at least 32 bytes, for example with the Jwt__Key environment variable.");
var connection = config.GetConnectionString("Default");
if (string.IsNullOrWhiteSpace(connection))
    throw new InvalidOperationException("Set ConnectionStrings:Default, for example with the ConnectionStrings__Default environment variable.");

// ---------- Data and services ----------
services.AddSingleton(TimeProvider.System);
services.AddDbContext<AppDbContext>(o => o.UseMySql(connection, new MySqlServerVersion(new Version(8, 0, 36))));
services.AddScoped<IWorkspaceRepository, WorkspaceRepository>();
services.AddScoped<INoteRepository, NoteRepository>();
services.AddSingleton<IMarkdownService, MarkdownService>();
services.AddScoped<IAuditService, AuditService>();
services.AddScoped<IAuthService, AuthService>();
services.AddScoped<IWorkspaceAuthorizationService, WorkspaceAuthorizationService>();
services.AddScoped<IWorkspaceService, WorkspaceService>();
services.AddScoped<IFolderService, FolderService>();
services.AddScoped<ITagService, TagService>();
services.AddScoped<INoteLinkService, NoteLinkService>();
services.AddScoped<INoteService, NoteService>();
services.AddScoped<IAdminService, AdminService>();
services.AddScoped<DbSeeder>();
services.AddSingleton<TrashCleanupService>();
services.AddHostedService(sp => sp.GetRequiredService<TrashCleanupService>());

// ---------- Web ----------
services.AddControllers().AddJsonOptions(o =>
    o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter(allowIntegerValues: false)));
services.AddProblemDetails();
services.AddExceptionHandler<GlobalExceptionHandler>();
services.AddCors(o => o.AddDefaultPolicy(p => p
    .WithOrigins(config.GetSection("Cors:Origins").Get<string[]>() ?? [])
    .AllowAnyHeader().AllowAnyMethod().WithExposedHeaders("Content-Disposition")));

services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    void PerMinute(string policy, int permits) => o.AddPolicy(policy, http => RateLimitPartition.GetFixedWindowLimiter(
        http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromMinutes(1) }));
    PerMinute("auth", config.GetValue("RateLimits:AuthPerMinute", 20));
    PerMinute("flag", config.GetValue("RateLimits:FlagPerMinute", 5));
});

services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidIssuer = jwt.Issuer,
        ValidAudience = jwt.Audience,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
        ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
        ClockSkew = TimeSpan.FromSeconds(30),
        NameClaimType = "name",
        RoleClaimType = "role"
    };
    o.Events = new JwtBearerEvents
    {
        // A token lasts an hour, so check the account each time. Otherwise suspending someone would not lock them out until then.
        OnTokenValidated = async context =>
        {
            var userId = context.Principal!.GetUserId();
            var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
            if (!await db.Users.AnyAsync(u => u.Id == userId && u.IsActive)) context.Fail("The account is not active.");
        }
    };
});
services.AddAuthorization();

services.AddEndpointsApiExplorer();
services.AddSwaggerGen(o =>
{
    o.SwaggerDoc("v1", new OpenApiInfo { Title = "Multi-Workspace Note Sync API", Version = "v1" });
    o.IncludeXmlComments(Path.Combine(AppContext.BaseDirectory, $"{Assembly.GetExecutingAssembly().GetName().Name}.xml"));
    var scheme = new OpenApiSecurityScheme
    {
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        Description = "Paste the token returned by /api/auth/login.",
        Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
    };
    o.AddSecurityDefinition("Bearer", scheme);
    o.AddSecurityRequirement(new OpenApiSecurityRequirement { [scheme] = [] });
});

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages(); // gives bare 401, 403, 404 and 429 answers a ProblemDetails body
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    app.UseHsts();
    app.UseHttpsRedirection();
}
var serveFrontend = File.Exists(Path.Combine(app.Environment.ContentRootPath, "wwwroot", "index.html"));
if (serveFrontend) app.UseStaticFiles();
app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
if (serveFrontend)
{
    app.MapFallback("/api/{**path}", () => Results.NotFound());
    app.MapFallbackToFile("index.html");
}

await using (var scope = app.Services.CreateAsyncScope())
{
    if (config.GetValue<bool>("Database:MigrateOnStartup"))
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
    if (config.GetValue<bool>("Database:SeedSampleData"))
        await scope.ServiceProvider.GetRequiredService<DbSeeder>().SeedAsync();
}

app.Run();

public partial class Program;
