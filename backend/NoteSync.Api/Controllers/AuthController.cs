using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using NoteSync.Api.DTOs;
using NoteSync.Api.Infrastructure;
using NoteSync.Api.Services;

namespace NoteSync.Api.Controllers;

[ApiController, Authorize, Route("api/auth"), Produces("application/json")]
public class AuthController(IAuthService auth) : ControllerBase
{
    /// <summary>Register a new account and sign in.</summary>
    [HttpPost("register"), AllowAnonymous, EnableRateLimiting("auth")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Register(RegisterRequest request) =>
        CreatedAtAction(nameof(Me), await auth.RegisterAsync(request));

    /// <summary>Exchange an email and password for a JWT.</summary>
    [HttpPost("login"), AllowAnonymous, EnableRateLimiting("auth")]
    public Task<AuthResponse> Login(LoginRequest request) => auth.LoginAsync(request);

    /// <summary>The signed-in user's profile.</summary>
    [HttpGet("me")]
    public Task<UserDto> Me() => auth.GetProfileAsync(User.GetUserId());

    /// <summary>Change the signed-in user's name.</summary>
    [HttpPut("me")]
    public Task<UserDto> UpdateMe(UpdateProfileRequest request) => auth.UpdateProfileAsync(User.GetUserId(), request);

    /// <summary>Change the signed-in user's password.</summary>
    [HttpPut("password"), EnableRateLimiting("auth")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request)
    {
        await auth.ChangePasswordAsync(User.GetUserId(), request);
        return NoContent();
    }
}
