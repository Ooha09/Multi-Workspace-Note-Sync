using System.Security.Cryptography;
using System.Text.Json;

namespace NoteSync.Api.Infrastructure;

// Only used for local development. Keep secrets outside the checkout.
internal static class DevelopmentSecrets
{
    internal static readonly string[] Roles = ["Admin", "Owner", "Editor", "Viewer"];

    internal static void Configure(IConfiguration config)
    {
        var home = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (string.IsNullOrEmpty(home)) throw new InvalidOperationException("Local application data is unavailable.");
        var directory = Path.Combine(home, "NoteSync");
        Directory.CreateDirectory(directory);
        var path = Path.Combine(directory, "development.json");
        if (!File.Exists(path))
        {
            var values = Roles.ToDictionary(role => $"Demo:{role}", _ =>
                "N7" + Convert.ToHexString(RandomNumberGenerator.GetBytes(18)));
            values["Jwt:Key"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48));
            var temp = Path.Combine(directory, Path.GetRandomFileName());
            try
            {
                var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
                if (!OperatingSystem.IsWindows())
                    options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
                using (var stream = new FileStream(temp, options))
                    JsonSerializer.Serialize(stream, values, new JsonSerializerOptions { WriteIndented = true });
                try { File.Move(temp, path); }
                catch (IOException) when (File.Exists(path)) { /* Another local process initialized it. */ }
            }
            finally { File.Delete(temp); }
        }
        var entries = JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(path))
            ?? throw new InvalidDataException("Invalid local NoteSync configuration.");
        foreach (var key in Roles.Select(role => $"Demo:{role}").Append("Jwt:Key"))
            if (string.IsNullOrWhiteSpace(config[key])) config[key] = entries[key];
        Console.WriteLine("Local development settings and sample passwords: {0}", path);
    }
}
