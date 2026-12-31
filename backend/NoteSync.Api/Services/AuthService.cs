using System.Security.Claims;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using NoteSync.Api.Data;
using NoteSync.Api.DTOs;
using NoteSync.Api.Entities;
using NoteSync.Api.Infrastructure;

namespace NoteSync.Api.Services;

public interface IAuthService
{
    Task<AuthResponse> RegisterAsync(RegisterRequest request);
    Task<AuthResponse> LoginAsync(LoginRequest request);
    Task<UserDto> GetProfileAsync(int userId);
    Task<UserDto> UpdateProfileAsync(int userId, UpdateProfileRequest request);
    Task ChangePasswordAsync(int userId, ChangePasswordRequest request);
}

public class AuthService(AppDbContext db, IAuditService audit, IOptions<JwtOptions> jwt, TimeProvider clock) : IAuthService
{
    public const int WorkFactor = 11;

    // Checked when the email is unknown, so that a login attempt takes as long either way.
    private static readonly string DummyHash = BCrypt.Net.BCrypt.HashPassword("no-such-user", WorkFactor);

    public async Task<AuthResponse> RegisterAsync(RegisterRequest request)
    {
        var email = NormalizeEmail(request.Email);
        if (await db.Users.AnyAsync(u => u.Email == email))
            throw AppException.Conflict("An account with this email already exists.");

        var user = new User
        {
            FullName = request.FullName.Trim(),
            Email = email,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password, WorkFactor),
            CreatedAt = clock.GetUtcNow().UtcDateTime
        };
        db.Users.Add(user);
        await using var tx = await db.Database.BeginTransactionAsync();
        await db.SaveChangesAsync();
        audit.Add(user.Id, "UserRegistered", nameof(User), user.Id);
        await db.SaveChangesAsync();
        await tx.CommitAsync();
        return IssueToken(user);
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest request)
    {
        var email = NormalizeEmail(request.Email);
        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == email);
        var passwordOk = BCrypt.Net.BCrypt.Verify(request.Password, user?.PasswordHash ?? DummyHash);
        if (user is null || !passwordOk)
        {
            audit.Add(user?.Id, "LoginFailed", nameof(User), user?.Id);
            await db.SaveChangesAsync();
            throw AppException.Unauthorized("The email or password is incorrect.");
        }
        if (!user.IsActive) throw AppException.Forbidden("This account has been suspended.");

        audit.Add(user.Id, "LoginSucceeded", nameof(User), user.Id);
        await db.SaveChangesAsync();
        return IssueToken(user);
    }

    public async Task<UserDto> GetProfileAsync(int userId) => ToDto(await FindAsync(userId));

    public async Task<UserDto> UpdateProfileAsync(int userId, UpdateProfileRequest request)
    {
        var user = await FindAsync(userId);
        user.FullName = request.FullName.Trim();
        await db.SaveChangesAsync();
        return ToDto(user);
    }

    public async Task ChangePasswordAsync(int userId, ChangePasswordRequest request)
    {
        var user = await FindAsync(userId);
        if (!BCrypt.Net.BCrypt.Verify(request.CurrentPassword, user.PasswordHash))
            throw AppException.BadRequest("The current password is incorrect.");
        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword, WorkFactor);
        audit.Add(userId, "PasswordChanged", nameof(User), userId);
        await db.SaveChangesAsync();
    }

    public static string NormalizeEmail(string email) => email.Trim().ToLowerInvariant();

    public static UserDto ToDto(User u) => new(u.Id, u.FullName, u.Email, u.Role, u.IsActive, u.CreatedAt);

    private async Task<User> FindAsync(int id) =>
        await db.Users.FindAsync(id) ?? throw AppException.NotFound("The user");

    private AuthResponse IssueToken(User user)
    {
        var options = jwt.Value;
        var now = clock.GetUtcNow().UtcDateTime;
        var expires = now.AddMinutes(options.ExpiryMinutes);
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = options.Issuer,
            Audience = options.Audience,
            IssuedAt = now,
            NotBefore = now,
            Expires = expires,
            Subject = new ClaimsIdentity(
            [
                new Claim("sub", user.Id.ToString()),
                new Claim("email", user.Email),
                new Claim("name", user.FullName),
                new Claim("role", user.Role)
            ]),
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(options.Key)), SecurityAlgorithms.HmacSha256)
        });
        return new AuthResponse(token, expires, ToDto(user));
    }
}
