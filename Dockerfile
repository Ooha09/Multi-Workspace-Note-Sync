FROM node:22-bookworm-slim AS frontend
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build -- --configuration production

FROM mcr.microsoft.com/dotnet/sdk:8.0 AS api
WORKDIR /src
COPY backend/NoteSync.Api/ ./
RUN dotnet publish -c Release -o /out

FROM mcr.microsoft.com/dotnet/aspnet:8.0
WORKDIR /app
COPY --from=api /out/ ./
COPY --from=frontend /ui/dist/frontend/browser/ ./wwwroot/
USER app
EXPOSE 8080
ENTRYPOINT ["dotnet","NoteSync.Api.dll"]
