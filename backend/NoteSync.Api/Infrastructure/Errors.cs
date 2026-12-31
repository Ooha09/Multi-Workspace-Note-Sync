using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MySqlConnector;
using NoteSync.Api.DTOs;

namespace NoteSync.Api.Infrastructure;

/// <summary>An expected failure that maps directly to an HTTP status code.</summary>
public class AppException(int status, string message) : Exception(message)
{
    public int Status { get; } = status;

    public static AppException BadRequest(string message) => new(StatusCodes.Status400BadRequest, message);
    public static AppException Unauthorized(string message) => new(StatusCodes.Status401Unauthorized, message);
    public static AppException Forbidden(string message) => new(StatusCodes.Status403Forbidden, message);
    public static AppException NotFound(string what) => new(StatusCodes.Status404NotFound, $"{what} was not found.");
    public static AppException Conflict(string message) => new(StatusCodes.Status409Conflict, message);
}

/// <summary>Raised when a note is saved from an out-of-date version. Carries the current server copy.</summary>
public class VersionConflictException(NoteDetailDto current)
    : AppException(StatusCodes.Status409Conflict, "This note was changed somewhere else since you opened it.")
{
    public NoteDetailDto Current { get; } = current;
}

/// <summary>Turns every unhandled exception into an RFC 7807 ProblemDetails response.</summary>
public class GlobalExceptionHandler(IProblemDetailsService problems, ILogger<GlobalExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception ex, CancellationToken ct)
    {
        if (ex is OperationCanceledException && http.RequestAborted.IsCancellationRequested) return true;

        var (status, detail) = ex switch
        {
            AppException app => (app.Status, app.Message),
            BadHttpRequestException bad => (bad.StatusCode, "The request could not be read."),
            DbUpdateException { InnerException: MySqlException { ErrorCode: MySqlErrorCode.DuplicateKeyEntry } } =>
                (StatusCodes.Status409Conflict, "That item already exists."),
            _ => (StatusCodes.Status500InternalServerError, "Something went wrong on the server.")
        };
        if (status >= 500) logger.LogError(ex, "Unhandled exception");

        var problem = new ProblemDetails
        {
            Status = status,
            Title = Microsoft.AspNetCore.WebUtilities.ReasonPhrases.GetReasonPhrase(status),
            Detail = detail,
            Instance = http.Request.Path
        };
        if (ex is VersionConflictException conflict) problem.Extensions["currentNote"] = conflict.Current;

        http.Response.StatusCode = status;
        return await problems.TryWriteAsync(new ProblemDetailsContext { HttpContext = http, ProblemDetails = problem });
    }
}
