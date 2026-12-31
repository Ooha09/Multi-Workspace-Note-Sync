CREATE TABLE IF NOT EXISTS `__EFMigrationsHistory` (
    `MigrationId` varchar(150) CHARACTER SET utf8mb4 NOT NULL,
    `ProductVersion` varchar(32) CHARACTER SET utf8mb4 NOT NULL,
    CONSTRAINT `PK___EFMigrationsHistory` PRIMARY KEY (`MigrationId`)
) CHARACTER SET=utf8mb4;

START TRANSACTION;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    ALTER DATABASE CHARACTER SET utf8mb4;

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE TABLE `Users` (
        `Id` int NOT NULL AUTO_INCREMENT,
        `FullName` varchar(100) CHARACTER SET utf8mb4 NOT NULL,
        `Email` varchar(150) CHARACTER SET utf8mb4 NOT NULL,
        `PasswordHash` varchar(255) CHARACTER SET utf8mb4 NOT NULL,
        `Role` varchar(20) CHARACTER SET utf8mb4 NOT NULL,
        `IsActive` tinyint(1) NOT NULL,
        `CreatedAt` datetime(6) NOT NULL,
        CONSTRAINT `PK_Users` PRIMARY KEY (`Id`)
    ) CHARACTER SET=utf8mb4;

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE TABLE `AuditLogs` (
        `Id` int NOT NULL AUTO_INCREMENT,
        `UserId` int NULL,
        `Action` varchar(100) CHARACTER SET utf8mb4 NOT NULL,
        `EntityType` varchar(50) CHARACTER SET utf8mb4 NOT NULL,
        `EntityId` int NULL,
        `Details` varchar(500) CHARACTER SET utf8mb4 NOT NULL,
        `CreatedAt` datetime(6) NOT NULL,
        CONSTRAINT `PK_AuditLogs` PRIMARY KEY (`Id`),
        CONSTRAINT `FK_AuditLogs_Users_UserId` FOREIGN KEY (`UserId`) REFERENCES `Users` (`Id`) ON DELETE SET NULL
    ) CHARACTER SET=utf8mb4;

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE TABLE `Workspaces` (
        `Id` int NOT NULL AUTO_INCREMENT,
        `Name` varchar(100) CHARACTER SET utf8mb4 NOT NULL,
        `Description` varchar(300) CHARACTER SET utf8mb4 NOT NULL,
        `OwnerId` int NOT NULL,
        `IsArchived` tinyint(1) NOT NULL,
        `CreatedAt` datetime(6) NOT NULL,
        `UpdatedAt` datetime(6) NOT NULL,
        CONSTRAINT `PK_Workspaces` PRIMARY KEY (`Id`),
        CONSTRAINT `FK_Workspaces_Users_OwnerId` FOREIGN KEY (`OwnerId`) REFERENCES `Users` (`Id`) ON DELETE RESTRICT
    ) CHARACTER SET=utf8mb4;

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE TABLE `Folders` (
        `Id` int NOT NULL AUTO_INCREMENT,
        `WorkspaceId` int NOT NULL,
        `ParentFolderId` int NULL,
        `Name` varchar(100) CHARACTER SET utf8mb4 NOT NULL,
        `CreatedAt` datetime(6) NOT NULL,
        CONSTRAINT `PK_Folders` PRIMARY KEY (`Id`),
        CONSTRAINT `FK_Folders_Folders_ParentFolderId` FOREIGN KEY (`ParentFolderId`) REFERENCES `Folders` (`Id`) ON DELETE RESTRICT,
        CONSTRAINT `FK_Folders_Workspaces_WorkspaceId` FOREIGN KEY (`WorkspaceId`) REFERENCES `Workspaces` (`Id`) ON DELETE CASCADE
    ) CHARACTER SET=utf8mb4;

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE TABLE `Tags` (
        `Id` int NOT NULL AUTO_INCREMENT,
        `WorkspaceId` int NOT NULL,
        `Name` varchar(50) CHARACTER SET utf8mb4 NOT NULL,
        `ColorHex` varchar(7) CHARACTER SET utf8mb4 NOT NULL,
        CONSTRAINT `PK_Tags` PRIMARY KEY (`Id`),
        CONSTRAINT `FK_Tags_Workspaces_WorkspaceId` FOREIGN KEY (`WorkspaceId`) REFERENCES `Workspaces` (`Id`) ON DELETE CASCADE
    ) CHARACTER SET=utf8mb4;

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE TABLE `WorkspaceMembers` (
        `Id` int NOT NULL AUTO_INCREMENT,
        `WorkspaceId` int NOT NULL,
        `UserId` int NOT NULL,
        `Permission` varchar(20) CHARACTER SET utf8mb4 NOT NULL,
        `InvitedAt` datetime(6) NOT NULL,
        CONSTRAINT `PK_WorkspaceMembers` PRIMARY KEY (`Id`),
        CONSTRAINT `FK_WorkspaceMembers_Users_UserId` FOREIGN KEY (`UserId`) REFERENCES `Users` (`Id`) ON DELETE CASCADE,
        CONSTRAINT `FK_WorkspaceMembers_Workspaces_WorkspaceId` FOREIGN KEY (`WorkspaceId`) REFERENCES `Workspaces` (`Id`) ON DELETE CASCADE
    ) CHARACTER SET=utf8mb4;

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE TABLE `Notes` (
        `Id` int NOT NULL AUTO_INCREMENT,
        `WorkspaceId` int NOT NULL,
        `FolderId` int NULL,
        `AuthorId` int NOT NULL,
        `Title` varchar(200) CHARACTER SET utf8mb4 NOT NULL,
        `ContentMarkdown` longtext CHARACTER SET utf8mb4 NOT NULL,
        `IsPinned` tinyint(1) NOT NULL,
        `IsDeleted` tinyint(1) NOT NULL,
        `DeletedAt` datetime(6) NULL,
        `IsPublic` tinyint(1) NOT NULL,
        `PublicSlug` varchar(64) CHARACTER SET utf8mb4 NULL,
        `IsFlagged` tinyint(1) NOT NULL,
        `FlagReason` varchar(300) CHARACTER SET utf8mb4 NULL,
        `FlaggedAt` datetime(6) NULL,
        `VersionNumber` int NOT NULL,
        `CreatedAt` datetime(6) NOT NULL,
        `UpdatedAt` datetime(6) NOT NULL,
        CONSTRAINT `PK_Notes` PRIMARY KEY (`Id`),
        CONSTRAINT `FK_Notes_Folders_FolderId` FOREIGN KEY (`FolderId`) REFERENCES `Folders` (`Id`) ON DELETE SET NULL,
        CONSTRAINT `FK_Notes_Users_AuthorId` FOREIGN KEY (`AuthorId`) REFERENCES `Users` (`Id`) ON DELETE RESTRICT,
        CONSTRAINT `FK_Notes_Workspaces_WorkspaceId` FOREIGN KEY (`WorkspaceId`) REFERENCES `Workspaces` (`Id`) ON DELETE CASCADE
    ) CHARACTER SET=utf8mb4;

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE TABLE `NoteLinks` (
        `Id` int NOT NULL AUTO_INCREMENT,
        `SourceNoteId` int NOT NULL,
        `TargetNoteId` int NOT NULL,
        `CreatedAt` datetime(6) NOT NULL,
        CONSTRAINT `PK_NoteLinks` PRIMARY KEY (`Id`),
        CONSTRAINT `FK_NoteLinks_Notes_SourceNoteId` FOREIGN KEY (`SourceNoteId`) REFERENCES `Notes` (`Id`) ON DELETE CASCADE,
        CONSTRAINT `FK_NoteLinks_Notes_TargetNoteId` FOREIGN KEY (`TargetNoteId`) REFERENCES `Notes` (`Id`) ON DELETE CASCADE
    ) CHARACTER SET=utf8mb4;

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE TABLE `NoteMentions` (
        `Id` int NOT NULL AUTO_INCREMENT,
        `NoteId` int NOT NULL,
        `Title` varchar(200) CHARACTER SET utf8mb4 NOT NULL,
        CONSTRAINT `PK_NoteMentions` PRIMARY KEY (`Id`),
        CONSTRAINT `FK_NoteMentions_Notes_NoteId` FOREIGN KEY (`NoteId`) REFERENCES `Notes` (`Id`) ON DELETE CASCADE
    ) CHARACTER SET=utf8mb4;

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE TABLE `NoteRevisions` (
        `Id` int NOT NULL AUTO_INCREMENT,
        `NoteId` int NOT NULL,
        `EditedByUserId` int NOT NULL,
        `TitleSnapshot` varchar(200) CHARACTER SET utf8mb4 NOT NULL,
        `ContentSnapshot` longtext CHARACTER SET utf8mb4 NOT NULL,
        `VersionNumber` int NOT NULL,
        `CreatedAt` datetime(6) NOT NULL,
        CONSTRAINT `PK_NoteRevisions` PRIMARY KEY (`Id`),
        CONSTRAINT `FK_NoteRevisions_Notes_NoteId` FOREIGN KEY (`NoteId`) REFERENCES `Notes` (`Id`) ON DELETE CASCADE,
        CONSTRAINT `FK_NoteRevisions_Users_EditedByUserId` FOREIGN KEY (`EditedByUserId`) REFERENCES `Users` (`Id`) ON DELETE RESTRICT
    ) CHARACTER SET=utf8mb4;

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE TABLE `NoteTags` (
        `NoteId` int NOT NULL,
        `TagId` int NOT NULL,
        CONSTRAINT `PK_NoteTags` PRIMARY KEY (`NoteId`, `TagId`),
        CONSTRAINT `FK_NoteTags_Notes_NoteId` FOREIGN KEY (`NoteId`) REFERENCES `Notes` (`Id`) ON DELETE CASCADE,
        CONSTRAINT `FK_NoteTags_Tags_TagId` FOREIGN KEY (`TagId`) REFERENCES `Tags` (`Id`) ON DELETE CASCADE
    ) CHARACTER SET=utf8mb4;

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_AuditLogs_CreatedAt` ON `AuditLogs` (`CreatedAt`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_AuditLogs_UserId` ON `AuditLogs` (`UserId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_Folders_ParentFolderId` ON `Folders` (`ParentFolderId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_Folders_WorkspaceId` ON `Folders` (`WorkspaceId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE UNIQUE INDEX `IX_NoteLinks_SourceNoteId_TargetNoteId` ON `NoteLinks` (`SourceNoteId`, `TargetNoteId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_NoteLinks_TargetNoteId` ON `NoteLinks` (`TargetNoteId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_NoteMentions_NoteId` ON `NoteMentions` (`NoteId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_NoteMentions_Title` ON `NoteMentions` (`Title`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_NoteRevisions_EditedByUserId` ON `NoteRevisions` (`EditedByUserId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE UNIQUE INDEX `IX_NoteRevisions_NoteId_VersionNumber` ON `NoteRevisions` (`NoteId`, `VersionNumber`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_Notes_AuthorId` ON `Notes` (`AuthorId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_Notes_FolderId` ON `Notes` (`FolderId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_Notes_IsDeleted_DeletedAt` ON `Notes` (`IsDeleted`, `DeletedAt`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_Notes_IsFlagged` ON `Notes` (`IsFlagged`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE UNIQUE INDEX `IX_Notes_PublicSlug` ON `Notes` (`PublicSlug`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE FULLTEXT INDEX `IX_Notes_Title_ContentMarkdown` ON `Notes` (`Title`, `ContentMarkdown`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_Notes_WorkspaceId_IsDeleted_IsPinned_UpdatedAt` ON `Notes` (`WorkspaceId`, `IsDeleted`, `IsPinned`, `UpdatedAt`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_Notes_WorkspaceId_Title` ON `Notes` (`WorkspaceId`, `Title`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_NoteTags_TagId` ON `NoteTags` (`TagId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE UNIQUE INDEX `IX_Tags_WorkspaceId_Name` ON `Tags` (`WorkspaceId`, `Name`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE UNIQUE INDEX `IX_Users_Email` ON `Users` (`Email`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_WorkspaceMembers_UserId` ON `WorkspaceMembers` (`UserId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE UNIQUE INDEX `IX_WorkspaceMembers_WorkspaceId_UserId` ON `WorkspaceMembers` (`WorkspaceId`, `UserId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    CREATE INDEX `IX_Workspaces_OwnerId` ON `Workspaces` (`OwnerId`);

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

DROP PROCEDURE IF EXISTS MigrationsScript;
DELIMITER //
CREATE PROCEDURE MigrationsScript()
BEGIN
    IF NOT EXISTS(SELECT 1 FROM `__EFMigrationsHistory` WHERE `MigrationId` = '20261220200618_InitialCreate') THEN

    INSERT INTO `__EFMigrationsHistory` (`MigrationId`, `ProductVersion`)
    VALUES ('20261220200618_InitialCreate', '8.0.13');

    END IF;
END //
DELIMITER ;
CALL MigrationsScript();
DROP PROCEDURE MigrationsScript;

COMMIT;

