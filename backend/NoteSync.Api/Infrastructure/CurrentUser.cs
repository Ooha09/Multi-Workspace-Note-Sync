using System.Security.Claims;

namespace NoteSync.Api.Infrastructure;

public static class CurrentUser
{
    /// <summary>The signed-in user's id, taken from the token's <c>sub</c> claim.</summary>
    public static int GetUserId(this ClaimsPrincipal user) =>
        int.TryParse(user.FindFirstValue("sub"), out var id)
            ? id
            : throw AppException.Unauthorized("The token has no valid user id.");
}
