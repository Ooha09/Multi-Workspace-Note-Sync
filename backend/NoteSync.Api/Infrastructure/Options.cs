namespace NoteSync.Api.Infrastructure;

public class JwtOptions
{
    public string Key { get; set; } = "";
    public string Issuer { get; set; } = "";
    public string Audience { get; set; } = "";
    public int ExpiryMinutes { get; set; } = 60;
}

public class NoteOptions
{
    public int TrashRetentionDays { get; set; } = 30;
    public int MaxRevisionsPerNote { get; set; } = 200;
}
