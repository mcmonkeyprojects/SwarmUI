using Newtonsoft.Json.Linq;
using SwarmUI.Core;
using SwarmUI.Utils;
using SwarmUI.Accounts;
using SwarmUI.Text2Image;
using FreneticUtilities.FreneticExtensions;
using Microsoft.AspNetCore.Http;
using FreneticUtilities.FreneticDataSyntax;
using System.Net.WebSockets;
using SwarmUI.Backends;
using Newtonsoft.Json;
using Microsoft.Extensions.Primitives;
using System.Reflection;
using FreneticUtilities.FreneticToolkit;
using SwarmUI.Media;

namespace SwarmUI.WebAPI;

[API.APIClass("Basic general API routes, primarily for users and session handling.")]
public static class BasicAPIFeatures
{
    /// <summary>Called by <see cref="Program"/> to register the core API calls.</summary>
    public static void Register()
    {
        // Special APIs
        API.RegisterAPICall(Login);
        API.RegisterAPICall(RegisterBasic);
        API.RegisterAPICall(RegisterOAuth);
        API.RegisterAPICall(GetNewSession);
        // General APIs
        API.RegisterAPICall(Logout, true, Permissions.Fundamental);
        API.RegisterAPICall(InstallConfirmWS, true, Permissions.Install);
        API.RegisterAPICall(GetMyUserData, false, Permissions.FundamentalGenerateTabAccess);
        API.RegisterAPICall(ExportUserPresets, false, Permissions.FundamentalGenerateTabAccess);
        API.RegisterAPICall(SetStarredModels, true, Permissions.FundamentalModelAccess);
        API.RegisterAPICall(SetPresetLinks, true, Permissions.FundamentalModelAccess);
        API.RegisterAPICall(AddNewPreset, true, Permissions.ManagePresets);
        API.RegisterAPICall(DuplicatePreset, true, Permissions.ManagePresets);
        API.RegisterAPICall(DeletePreset, true, Permissions.ManagePresets);
        API.RegisterAPICall(GetCurrentStatus, false, Permissions.FundamentalGenerateTabAccess);
        API.RegisterAPICall(InterruptAll, true, Permissions.BasicImageGeneration);
        API.RegisterAPICall(GetUserSettings, false, Permissions.ReadUserSettings);
        API.RegisterAPICall(ChangeUserSettings, true, Permissions.EditUserSettings);
        API.RegisterAPICall(ChangePassword, true, Permissions.EditUserSettings);
        API.RegisterAPICall(SetParamEdits, true, Permissions.EditParams);
        API.RegisterAPICall(GetLanguage, false, Permissions.FundamentalGenerateTabAccess);
        API.RegisterAPICall(ServerDebugMessage, false, Permissions.ServerDebugMessage);
        API.RegisterAPICall(SetAPIKey, true, Permissions.EditUserSettings);
        API.RegisterAPICall(GetAPIKeyStatus, false, Permissions.ReadUserSettings);
        API.RegisterAPICall(ListMyAuthTokens, false, Permissions.ReadUserSettings);
        API.RegisterAPICall(RevokeMyAuthToken, true, Permissions.EditUserSettings);
        API.RegisterAPICall(CreateAuthToken, true, Permissions.EditUserSettings);
        T2IAPI.Register();
        ModelsAPI.Register();
        BackendAPI.Register();
        AdminAPI.Register();
        UtilAPI.Register();
    }

    /// <summary>Rate limiter for <see cref="Login(HttpContext, string, string)"/> to prevent spamming it, limited by IP address.</summary>
    public static SimpleRateLimiter<string> LoginRateLimiterByIP = new(5, TimeSpan.FromMinutes(1));

    /// <summary>Rate limiter for <see cref="Login(HttpContext, string, string)"/> to prevent spamming it, limited by username.</summary>
    public static SimpleRateLimiter<string> LoginRateLimiterByUser = new(15, TimeSpan.FromMinutes(1));

    [API.APIDescription("Special route to log in as a user account. Generally only for UI users, bots/automated API usages should have a user account generate a token first.",
        """
            "success": "true" // and sets a cookie
            // or
            "error_id": "invalid_login" // or "ratelimit"
        """)]
    [API.APINonfinalMark]
    public static async Task<JObject> Login(HttpContext context,
        [API.APIParameter("Login username.")] string username,
        [API.APIParameter("Login password.")] string password)
    {
        if (!Program.ServerSettings.UserAuthorization.AllowSimplePasswordLogin)
        {
            return new JObject() { ["error_id"] = "invalid_login" };
        }
        username = SessionHandler.UsernameValidator.TrimToMatches(username).ToLowerFast();
        string ip = WebUtil.GetIPString(context);
        string userAgent = WebUtil.AllowedXForwardedForChars.TrimToMatches(context.Request.Headers.UserAgent[0] ?? "unknown");
        if (username.Length < 3 || username.Length > 100 || password.Length < 8 || password.Length > 500)
        {
            Logs.Warning($"Login attempt from {ip} as {username}, failed due to entirely invalid inputs.");
            return new JObject() { ["error_id"] = "invalid_login" };
        }
        if (!LoginRateLimiterByIP.TryUseOne(ip))
        {
            Logs.Warning($"Login attempt from {ip} as {username}, ratelimited by IP.");
            return new JObject() { ["error_id"] = "ratelimit" };
        }
        if (!LoginRateLimiterByUser.TryUseOne(username))
        {
            Logs.Warning($"Login attempt from {ip} as {username}, ratelimited by username.");
            return new JObject() { ["error_id"] = "ratelimit" };
        }
        User user = Program.Sessions.GetUser(username, false);
        if (user is null)
        {
            Logs.Warning($"Login attempt from {ip} as {username}, failed due to no such user.");
            return new JObject() { ["error_id"] = "invalid_login" };
        }
        if (user.Data.PasswordHashed.Length == 0)
        {
            Logs.Warning($"Login attempt from {ip} as {username}, failed due to no password set.");
            return new JObject() { ["error_id"] = "invalid_login" };
        }
        if (!Utilities.CompareHashedPassword(username, password, user.Data.PasswordHashed))
        {
            Logs.Warning($"Login attempt from {ip} as {username}, failed due to incorrect password.");
            return new JObject() { ["error_id"] = "invalid_login" };
        }
        (_, string tok) = user.CreateLoginSession(ip, userAgent);
        if (tok is null)
        {
            Logs.Warning($"Login attempt from {ip} as {username}, failed due to session creation failure.");
            return new JObject() { ["error_id"] = "internal_error" };
        }
        context.Response.Cookies.Append("swarm_token", tok, new CookieOptions() { HttpOnly = true, Expires = DateTimeOffset.UtcNow.AddYears(1), SameSite = SameSiteMode.Lax });
        Logs.Info($"Login attempt from {ip} as {username}, successful.");
        return new JObject() { ["success"] = "true" };
    }

    [API.APIDescription("Special route to register a new user account. Generally only for UI users, bots/automated API usages should have a user account generate a token first.",
        """
            "success": "true" // and sets a cookie
            // or
            "error_id": "invalid_input" // or "ratelimit", "username_exists" (or is reserved/invalid), "registration_failed" (internal)
        """)]
    [API.APINonfinalMark]
    public static async Task<JObject> RegisterBasic(HttpContext context,
        [API.APIParameter("New registered account username.")] string username,
        [API.APIParameter("New registered account password.")] string password)
    {
        if (!Program.ServerSettings.UserAuthorization.Registration.AllowRegistration || !Program.ServerSettings.UserAuthorization.Registration.SimplePasswordRegistration)
        {
            return new JObject() { ["error_id"] = "bad_api" };
        }
        username = SessionHandler.UsernameValidator.TrimToMatches(username).ToLowerFast();
        string ip = WebUtil.GetIPString(context);
        if (username.Length < 3 || username.Length > 100 || password.Length < 8 || password.Length > 500)
        {
            Logs.Warning($"Register attempt from {ip} as {username}, failed due to entirely invalid inputs.");
            return new JObject() { ["error_id"] = "invalid_input" };
        }
        if (!LoginRateLimiterByIP.TryUseOne(ip))
        {
            Logs.Warning($"Register attempt from {ip} as {username}, ratelimited by IP.");
            return new JObject() { ["error_id"] = "ratelimit" };
        }
        if (!LoginRateLimiterByUser.TryUseOne(username))
        {
            Logs.Warning($"Register attempt from {ip} as {username}, ratelimited by username.");
            return new JObject() { ["error_id"] = "ratelimit" };
        }
        User user = Program.Sessions.GetUser(username, false);
        if (user is not null)
        {
            Logs.Warning($"Register attempt from {ip} as {username}, failed due to username already existing.");
            return new JObject() { ["error_id"] = "username_exists" };
        }
        if (username[0] < 'a' || username[0] > 'z')
        {
            Logs.Warning($"Register attempt from {ip} as {username}, failed due to invalid starting character.");
            return new JObject() { ["error_id"] = "username_exists" };
        }
        if (SessionHandler.ReservedUsernames.Contains(username))
        {
            Logs.Warning($"Register attempt from {ip} as {username}, failed due to reserved username.");
            return new JObject() { ["error_id"] = "username_exists" };
        }
        user = Program.Sessions.RegisterUser(username, password, Program.ServerSettings.UserAuthorization.Registration.NewUserDefaultRole, false);
        if (user is null)
        {
            Logs.Warning($"Register attempt from {ip} as {username}, failed due to internal registration failure.");
            return new JObject() { ["error_id"] = "registration_failed" };
        }
        Logs.Info($"Register attempt from {ip} as {username}, successful.");
        return new JObject() { ["success"] = "true" };
    }

    [API.APIDescription("Special route to register a new user account via OAuth. Cannot be automated, must be via UI.",
        """
            "success": "true" // and sets a cookie
            // or
            "error_id": "invalid_input" // or "ratelimit", "username_exists" (or is reserved/invalid), "registration_failed" (internal)
        """)]
    [API.APINonfinalMark]
    public static async Task<JObject> RegisterOAuth(HttpContext context,
        [API.APIParameter("New registered account username.")] string username,
        [API.APIParameter("Tracker key to identify the source OAuth request.")] string oauth_tracker_key,
        [API.APIParameter("OAuth provider type.")] string oauth_type)
    {
        if (!Program.ServerSettings.UserAuthorization.Registration.AllowRegistration || !Program.ServerSettings.UserAuthorization.Registration.OAuthRegistration)
        {
            return new JObject() { ["error_id"] = "bad_api" };
        }
        username = SessionHandler.UsernameValidator.TrimToMatches(username).ToLowerFast();
        string ip = WebUtil.GetIPString(context);
        if (username.Length < 3 || username.Length > 100)
        {
            Logs.Warning($"Register attempt from {ip} as {username}, failed due to entirely invalid inputs.");
            return new JObject() { ["error_id"] = "invalid_input" };
        }
        if (!LoginRateLimiterByIP.TryUseOne(ip))
        {
            Logs.Warning($"Register attempt from {ip} as {username}, ratelimited by IP.");
            return new JObject() { ["error_id"] = "ratelimit" };
        }
        if (!LoginRateLimiterByUser.TryUseOne(username))
        {
            Logs.Warning($"Register attempt from {ip} as {username}, ratelimited by username.");
            return new JObject() { ["error_id"] = "ratelimit" };
        }
        User user = Program.Sessions.GetUser(username, false);
        if (user is not null)
        {
            Logs.Warning($"Register attempt from {ip} as {username}, failed due to username already existing.");
            return new JObject() { ["error_id"] = "username_exists" };
        }
        if (username[0] < 'a' || username[0] > 'z')
        {
            Logs.Warning($"Register attempt from {ip} as {username}, failed due to invalid starting character.");
            return new JObject() { ["error_id"] = "username_exists" };
        }
        if (SessionHandler.ReservedUsernames.Contains(username))
        {
            Logs.Warning($"Register attempt from {ip} as {username}, failed due to reserved username.");
            return new JObject() { ["error_id"] = "username_exists" };
        }
        if (!Program.Sessions.TempAuths.TryGetValue(oauth_tracker_key, out string email))
        {
            Logs.Warning($"Register attempt from {ip} as {username}, failed due to invalid OAuth tracker key.");
            return new JObject() { ["error_id"] = "invalid_input" };
        }
        user = Program.Sessions.RegisterUser(username, null, Program.ServerSettings.UserAuthorization.Registration.NewUserDefaultRole, false);
        if (user is null)
        {
            Logs.Warning($"Register attempt from {ip} as {username}, failed due to internal registration failure.");
            return new JObject() { ["error_id"] = "registration_failed" };
        }
        user.SetOAuthEmail(email);
        Program.Sessions.TempAuths.Remove(oauth_tracker_key, out _);
        Logs.Info($"Register attempt from {ip} as {username}, successful.");
        return new JObject() { ["success"] = "true" };
    }

    [API.APIDescription("Special route to create a new session ID. Must be called before any other API route. Also returns other fundamental user and server data.\nIntentionally no permission flag required, as permissions are not defined until you create a session.",
        """
            "session_id": "session_id",
            "user_id": "username",
            "output_append_user": true,
            "version": "1.2.3",
            "server_id": "abc123",
            "permissions": ["permission1", "permission2"]
        """)]
    public static async Task<JObject> GetNewSession(HttpContext context,
        [API.APIParameter("If you have an admin account with manage_users permission, specify the id of a different user to impersonate here.")] string impersonateUser = null)
    {
        User user = WebServer.GetUserFor(context);
        if (user is null)
        {
            return new JObject() { ["error"] = "Invalid or unauthorized." };
        }
        string source = WebUtil.GetIPString(context);
        if (source.Length > 100)
        {
            source = source[..100] + "...";
        }
        if (impersonateUser is not null)
        {
            if (!user.HasPermission(Permissions.ManageUsers))
            {
                return new JObject() { ["error"] = "You do not have permission to impersonate other users.", ["error_id"] = "bad_impersonate" };
            }
            User target = Program.Sessions.GetUser(impersonateUser, false);
            if (target is null)
            {
                return new JObject() { ["error"] = "The user you are trying to impersonate does not exist.", ["error_id"] = "bad_impersonate" };
            }
            user = target;
        }
        Session session = Program.Sessions.CreateSession(source, user.UserID);
        return new JObject()
        {
            ["session_id"] = session.ID,
            ["user_id"] = user.UserID,
            ["output_append_user"] = Program.ServerSettings.Paths.AppendUserNameToOutputPath,
            ["version"] = Utilities.VaryID,
            ["server_id"] = Utilities.LoopPreventionID.ToString(),
            ["permissions"] = JArray.FromObject(session.User.GetPermissions())
        };
    }

    [API.APIDescription("Causes a user to log out, closing all assocated sessions in the process.",
        """
            "success": "true"
        """)]
    [API.APINonfinalMark]
    public static async Task<JObject> Logout(HttpContext context, Session session)
    {
        if (!Program.ServerSettings.UserAuthorization.AuthorizationRequired)
        {
            return new JObject() { ["error"] = "Authorization is not enabled, you have no account to log out of." };
        }
        string[] parts = WebUtil.GetSwarmTokenFor(context);
        if (parts is null)
        {
            return new JObject() { ["error"] = "You do not appear to be actually logged in. How'd you get here?" };
        }
        string token = parts[1];
        lock (Program.Sessions.DBLock)
        {
            foreach (Session sess in Program.Sessions.Sessions.Values.Where(sess => sess.OriginToken == token))
            {
                Program.Sessions.RemoveSession(sess);
            }
        }
        context.Response.Cookies.Append("swarm_token", "", new CookieOptions() { HttpOnly = true, MaxAge = TimeSpan.FromSeconds(-1), SameSite = SameSiteMode.Lax });
        return new JObject() { ["success"] = "true" };
    }

    [API.APIDescription("Websocket route for the initial installation from the UI.",
    """
        // ... (do not automate calls to this)
    """)]
    public static async Task<JObject> InstallConfirmWS(Session session, WebSocket socket,
        [API.APIParameter("Selected user theme.")] string theme,
        [API.APIParameter("Selected install_for (network mode choice) value.")] string installed_for,
        [API.APIParameter("Selected backend (comfy/none).")] string backend,
        [API.APIParameter("Selected models to predownload.")] string models,
        [API.APIParameter("If true, install with AMD GPU compatibility.")] bool install_amd,
        [API.APIParameter("Selected user language.")] string language,
        [API.APIParameter("If true, make a Desktop shortcut.")] bool make_shortcut = false)
    {
        if (Program.ServerSettings.IsInstalled)
        {
            await socket.SendAndReportError($"InstallConfirmWS triggered by {session.User.UserID}", "Server is already installed!", API.WebsocketTimeout);
            return null;
        }
        try
        {
            await Installation.Install(socket, theme, installed_for, backend, models, install_amd, language, make_shortcut, session);
        }
        catch (SwarmReadableErrorException ex)
        {
            Logs.Init($"[Installer] Error: {ex.Message}");
            await socket.SendJson(new JObject() { ["info"] = $"Error: {ex.Message}" }, API.WebsocketTimeout);
            await socket.SendJson(new JObject() { ["error"] = ex.Message }, API.WebsocketTimeout);
        }
        return null;
    }

    [API.APIDescription("User route to get the user's own base data.",
        """
            "user_name": "username",
            "presets": [
                {
                    "author": "username",
                    "title": "Preset Title",
                    "description": "Preset Description",
                    "param_map": {
                        "key": "value"
                    },
                    "preview_image": "/ViewSpecial/Preset/Preset Title",
                    "is_starred": false
                }
            ],
            "language": "en",
            "permissions": ["permission1", "permission2"],
            "starred_models": {
                "LoRA": ["one", "two"]
            },
            "model_preset_links": {
                "Stable-Diffusion": {
                    "modelnamehere": ["preset_title"]
                },
                "LoRA": {
                    "modelnamehere": ["preset_title"]
                }
            },
            "autocompletions": ["Word\nword\ntag\n3"]
        """)]
    public static async Task<JObject> GetMyUserData(Session session)
    {
        Settings.User.AutoCompleteData settings = session.User.Settings.AutoComplete;
        return new JObject()
        {
            ["user_name"] = session.User.UserID,
            ["presets"] = new JArray(session.User.GetAllPresets().Select(p => p.NetData(false)).ToArray()),
            ["language"] = session.User.Settings.UI.Language,
            ["permissions"] = JArray.FromObject(session.User.GetPermissions()),
            ["starred_models"] = JObject.Parse(session.User.GetGenericData("starred_models", "full") ?? "{}"),
            ["model_preset_links"] = JObject.Parse(session.User.GetGenericData("modelpresetlinks", "full") ?? "{}"),
            // TODO: Paren escaping is model-specific now, so maybe the escape should be handled elsewhere?
            ["autocompletions"] = string.IsNullOrWhiteSpace(settings.Source) ? null : new JArray(AutoCompleteListHelper.GetData(settings.Source, settings.EscapeParens && session.User.Settings.ParamParsing.ParseAlternativePromptSyntaxes, settings.Suffix, settings.SpacingMode))
        };
    }

    [API.APIDescription("Gets the user's presets with full base64 preview images embedded.",
        """
            "presets": [
                {
                    "author": "username",
                    "title": "Preset Title",
                    "description": "Preset Description",
                    "param_map": { "key": "value" },
                    "preview_image": "data:image/jpeg;base64,...",
                    "is_starred": false
                }
            ]
        """)]
    public static async Task<JObject> ExportUserPresets(Session session,
        [API.APIParameter("Optional 'titles' key holding a JSON array of preset titles to include.")] JObject raw)
    {
        HashSet<string> wanted = null;
        if (raw is not null && raw.TryGetValue("titles", out JToken titlesTok) && titlesTok is JArray titlesArr)
        {
            wanted = [.. titlesArr.Select(t => t.ToString())];
        }
        IEnumerable<T2IPreset> presets = session.User.GetAllPresets();
        if (wanted is not null)
        {
            presets = presets.Where(p => wanted.Contains(p.Title));
        }
        return new JObject()
        {
            ["presets"] = new JArray(presets.Select(p => p.NetData(true)).ToArray())
        };
    }

    [API.APIDescription("User route to update the user's starred models lists.",
        """
            "success": true
        """)]
    public static async Task<JObject> SetStarredModels(Session session,
        [API.APIParameter("Send the raw data as eg 'LoRA': ['one', 'two'], 'Stable-Diffusion': [ ... ]")] JObject raw)
    {
        raw.Remove("session_id");
        session.User.SaveGenericData("starred_models", "full", raw.ToString(Formatting.None));
        session.User.Save();
        return new JObject() { ["success"] = true };
    }

    [API.APIDescription("Saves a reference to a preset for a model or LoRA to the user's data.", "\"success\": \"true\"")]
    public static async Task<JObject> SetPresetLinks(Session session,
        [API.APIParameter("Send the raw data as eg 'LoRA': { 'Name': ['Preset'] }, 'Stable-Diffusion': { ... }")] JObject raw)
    {
        raw.Remove("session_id");
        session.User.SaveGenericData("modelpresetlinks", "full", raw.ToString(Formatting.None));
        session.User.Save();
        return new JObject() { ["success"] = true };
    }

    [API.APIDescription("User route to add a new parameter preset.",
        """
            "success": true
            // or:
            "preset_fail": "Some friendly error text here"
        """)]
    public static async Task<JObject> AddNewPreset(Session session,
        [API.APIParameter("Name of the new preset.")] string title,
        [API.APIParameter("User-facing description text.")] string description,
        [API.APIParameter("Use 'param_map' key to send the raw parameter mapping, equivalent to GenerateText2Image.")] JObject raw,
        [API.APIParameter("Optional preview image data base64 string.")] string preview_image = null,
        [API.APIParameter("Optional raw text of metadata to inject to the preview image.")] string preview_image_metadata = null,
        [API.APIParameter("If true, edit an existing preset. If false, do not override pre-existing presets of the same name.")] bool is_edit = false,
        [API.APIParameter("If is_edit is set, include the original preset name here.")] string editing = null,
        [API.APIParameter("Whether the preset is starred.")] bool is_starred = false)
    {
        title = Utilities.StrictFilenameClean(title);
        if (string.IsNullOrWhiteSpace(title))
        {
            return new JObject() { ["preset_fail"] = "Invalid or empty title." };
        }
        JObject paramData = (JObject)raw["param_map"];
        T2IPreset existingPreset = session.User.GetPreset(is_edit ? editing : title);
        if (existingPreset is not null && !is_edit)
        {
            return new JObject() { ["preset_fail"] = "A preset with that title already exists." };
        }
        if (preview_image is not null && preview_image.StartsWith("/ViewSpecial/"))
        {
            preview_image = null;
        }
        if (!string.IsNullOrWhiteSpace(preview_image) && preview_image != "imgs/model_placeholder.jpg")
        {
            if ((!preview_image.StartsWith("data:image/jpeg;base64,") && !preview_image.StartsWith("/Output")) || preview_image.Contains('?'))
            {
                Logs.Info($"User {session.User.UserID} tried to set a preset preview image to forbidden path: {preview_image}");
                return new JObject() { ["preset_fail"] = "Forbidden preview-image path." };
            }
            ImageFile img = ImageFile.FromDataString(preview_image).ToMetadataJpg(preview_image_metadata);
            preview_image = img.AsDataString();
        }
        if (string.IsNullOrWhiteSpace(preview_image) && existingPreset is not null)
        {
            preview_image = existingPreset.PreviewImage;
        }
        T2IPreset preset = new()
        {
            Author = session.User.UserID,
            Title = title,
            Description = description,
            ParamMap = paramData.Properties().Select(p => (p.Name, p.Value.ToString())).PairsToDictionary(),
            PreviewImage = string.IsNullOrWhiteSpace(preview_image) ? "imgs/model_placeholder.jpg" : preview_image,
            IsStarred = is_starred
        };
        Interlocked.Increment(ref ModelsAPI.ModelEditID);
        if (is_edit && existingPreset is not null && editing != title)
        {
            session.User.DeletePreset(editing);
        }
        session.User.SavePreset(preset);
        return new JObject() { ["success"] = true };
    }

    [API.APIDescription("User route to duplicate an existing preset.",
        """
            "success": true
        """)]
    public static async Task<JObject> DuplicatePreset(Session session,
        [API.APIParameter("Name of the preset to duplicate.")] string preset)
    {
        T2IPreset existingPreset = session.User.GetPreset(preset);
        if (existingPreset is null)
        {
            return new JObject() { ["preset_fail"] = "No such preset." };
        }
        int id = 2;
        while (session.User.GetPreset($"{preset} ({id})") is not null)
        {
            id++;
        }
        T2IPreset newPreset = new()
        {
            Author = session.User.UserID,
            Title = $"{preset} ({id})",
            Description = existingPreset.Description,
            ParamMap = new(existingPreset.ParamMap),
            PreviewImage = existingPreset.PreviewImage,
            IsStarred = existingPreset.IsStarred
        };
        session.User.SavePreset(newPreset);
        return new JObject() { ["success"] = true };
    }

    [API.APIDescription("User route to delete a preset.",
        """
            "success": true
        """)]
    public static async Task<JObject> DeletePreset(Session session,
        [API.APIParameter("Name of the preset to delete.")] string preset)
    {
        return new JObject() { ["success"] = session.User.DeletePreset(preset) };
    }

    /// <summary>Gets current session status. Not an API call.</summary>
    public static JObject GetCurrentStatusRaw(Session session)
    {
        JObject backendStatus = Program.Backends.CurrentBackendStatus.GetValue();
        string[] features = [.. Program.Backends.GetAllSupportedFeatures()];
        Interlocked.MemoryBarrier();
        JObject stats = new()
        {
            ["waiting_gens"] = session.WaitingGenerations,
            ["loading_models"] = session.LoadingModels,
            ["waiting_backends"] = session.WaitingBackends,
            ["live_gens"] = session.LiveGens
        };
        return new JObject
        {
            ["status"] = stats,
            ["backend_status"] = backendStatus,
            ["supported_features"] = new JArray(features)
        };
    }

    [API.APIDescription("Get current waiting generation count, model loading count, etc.",
        """
            "status": {
                "waiting_gens": 0,
                "loading_models": 0,
                "waiting_backends": 0,
                "live_gens": 0
            },
            "backend_status": {
                "status": "running", // "idle", "unknown", "disabled", "loading", "running", "some_loading", "errored", "all_disabled", "empty"
                "class": "", // "error", "warn", "soft", ""
                "message": "", // User-facing English text
                "any_loading": false
            },
            "supported_features": ["feature_id1", "feature_id2"]
        """)]
    public static async Task<JObject> GetCurrentStatus(Session session)
    {
        return GetCurrentStatusRaw(session);
    }

    [API.APIDescription("Tell all waiting generations in this session or all sessions to interrupt.",
        """
            "success": true
        """)]
    public static async Task<JObject> InterruptAll(Session session,
        [API.APIParameter("If true, generations from all this user's sessions will be closed (ie even from other web page tabs or API usages). If false, only the current session is interrupted.")] bool other_sessions = false)
    {
        session.Interrupt();
        if (other_sessions)
        {
            Logs.Debug($"User '{session.User.UserID}' interrupted all of their sessions.");
            foreach (Session sess in session.User.CurrentSessions.Values.ToArray())
            {
                sess.Interrupt();
            }
        }
        else
        {
            Logs.Debug($"User '{session.User.UserID}' interrupted a single session.");
        }
        return new JObject() { ["success"] = true };
    }

    [API.APIDescription("Gets the user's current settings.",
        """
            "themes": {
                "theme_id": {
                    "name": "Theme Name",
                    "is_dark": true,
                    "css_paths": ["path1", "path2"]
                }
            },
            "settings": {
                "setting_id": "value"
            }
        """)]
    public static async Task<JObject> GetUserSettings(Session session)
    {
        JObject themes = [];
        foreach (WebServer.ThemeData theme in Program.Web.RegisteredThemes.Values)
        {
            themes[theme.ID] = new JObject()
            {
                ["name"] = theme.Name,
                ["is_dark"] = theme.IsDark,
                ["css_paths"] = JArray.FromObject(theme.CSSPaths)
            };
        }
        return new JObject() { ["themes"] = themes, ["settings"] = AdminAPI.AutoConfigToParamData(session.User.Settings, true) };
    }

    [API.APIDescription("User route to change user settings data.",
        """
            "success": true
        """)]
    public static async Task<JObject> ChangeUserSettings(Session session,
        [API.APIParameter("Simple object map of key as setting ID to new setting value to apply, under 'settings'.")] JObject rawData)
    {
        JObject settings = (JObject)rawData["settings"];
        foreach ((string key, JToken val) in settings)
        {
            AutoConfiguration.Internal.SingleFieldData field = session.User.Settings.TryGetFieldInternalData(key, out _);
            if (field is null)
            {
                Logs.Error($"User '{session.User.UserID}' tried to set unknown setting '{key}' to '{val}'.");
                continue;
            }
            if (field.Field.GetCustomAttribute<ValueIsRestrictedAttribute>() is not null)
            {
                Logs.Error($"User '{session.User.UserID}' tried to set restricted setting '{key}' to '{val}'.");
                continue;
            }
            object obj = AdminAPI.DataToType(val, field.Field.FieldType);
            if (obj is null)
            {
                Logs.Error($"User '{session.User.UserID}' tried to set setting '{key}' of type '{field.Field.FieldType.Name}' to '{val}', but type-conversion failed.");
                continue;
            }
            session.User.Settings.TrySetFieldValue(key, obj);
        }
        session.User.Save();
        return new JObject() { ["success"] = true };
    }

    /// <summary>Rate limiter for <see cref="ChangePassword(Session, string, string)"/> to prevent spamming it.</summary>
    public static SimpleRateLimiter<string> PasswordChangeRateLimiter = new(5, TimeSpan.FromMinutes(1));

    [API.APIDescription("User route to change their own password. Has a ratelimit built in.",
        """
            "success": true
        """)]
    [API.APINonfinalMark]
    public static async Task<JObject> ChangePassword(Session session,
        [API.APIParameter("Your current password.")] string oldPassword,
        [API.APIParameter("Your new password. Must be at least 8 characters.")] string newPassword)
    {
        if (newPassword.Length < 8)
        {
            return new JObject() { ["error"] = "New password must be at least 8 characters long." };
        }
        if (newPassword.Length > 500)
        {
            return new JObject() { ["error"] = "New password is too long." };
        }
        if (!PasswordChangeRateLimiter.TryUseOne(session.User.UserID))
        {
            return new JObject() { ["error"] = "Rate-limit hit, you're trying to change password too quickly. Wait a minute before trying again." };
        }
        if (session.User.Data.PasswordHashed.Length > 0 && !Utilities.CompareHashedPassword(session.User.UserID, oldPassword, session.User.Data.PasswordHashed))
        {
            return new JObject() { ["error"] = "Incorrect old password. Refused." };
        }
        session.User.Data.PasswordHashed = Utilities.HashPassword(session.User.UserID, newPassword);
        session.User.Data.IsPasswordSetByAdmin = false;
        session.User.Save();
        return new JObject() { ["success"] = true };
    }

    [API.APIDescription("UI internal helper for user customization of parameters.",
        """
            "success": true
        """)]
    public static async Task<JObject> SetParamEdits(Session session,
        [API.APIParameter("Blob of parameter edit data.")] JObject rawData)
    {
        JObject edits = (JObject)rawData["edits"];
        session.User.Data.RawParamEdits = edits.ToString(Formatting.None);
        session.User.Save();
        return new JObject() { ["success"] = true };
    }

    [API.APIDescription("Get the details of a given language file.",
        """
            "language": {
                "code": "en",
                "name": "English",
                "local_name": "English",
                "keys": {
                    "key": "value"
                }
            }
        """)]
    public static async Task<JObject> GetLanguage(Session session,
        [API.APIParameter("The language ID, eg 'en'.")] string language)
    {
        if (!LanguagesHelper.Languages.TryGetValue(language, out LanguagesHelper.Language lang))
        {
            return new JObject() { ["error"] = "No such language." };
        }
        return new JObject() { ["language"] = lang.ToJSON() };
    }

    [API.APIDescription("Send a debug message to server logs.",
        """
            "success": true
        """)]
    public static async Task<JObject> ServerDebugMessage(Session session,
        [API.APIParameter("The message to log.")] string message)
    {
        Logs.Info($"User '{session.User.UserID}' sent a debug message: {message}");
        return new JObject() { ["success"] = true };
    }

    [API.APIDescription("User route to list the current user's auth tokens (login sessions).\nOnly valid if authorization is enabled.",
        """
            "tokens": [
                {
                    "id": "abc123", // Note this is not the full token, just the ID prefix.
                    "created": 1700000000, // Unix time seconds.
                    "last_active": 1700001000,
                    "user_agent": "Mozilla/5.0...",
                    "origin_address": "127.0.0.1",
                    "is_current": true // If this was the token that sent this request.
                }
            ]
        """)]
    public static async Task<JObject> ListMyAuthTokens(HttpContext context, Session session)
    {
        if (!Program.ServerSettings.UserAuthorization.AuthorizationRequired)
        {
            return new JObject() { ["error"] = "Authorization is not enabled." };
        }
        string[] swarmToken = WebUtil.GetSwarmTokenFor(context);
        string currentTokenId = swarmToken?[1];
        JArray tokens = [];
        lock (Program.Sessions.DBLock)
        {
            foreach (string tokenId in session.User.Data.LoginSessions)
            {
                SessionHandler.LoginSession loginSession = Program.Sessions.LoginSessions.FindById(tokenId);
                if (loginSession is null)
                {
                    continue;
                }
                tokens.Add(new JObject()
                {
                    ["id"] = tokenId,
                    ["created"] = loginSession.CreatedUnixTime,
                    ["last_active"] = loginSession.LastActiveUnixTime,
                    ["user_agent"] = loginSession.OriginUserAgent ?? "unknown",
                    ["origin_address"] = loginSession.OriginAddress ?? "unknown",
                    ["is_current"] = tokenId == currentTokenId
                });
            }
        }
        return new JObject() { ["tokens"] = tokens };
    }

    [API.APIDescription("User route to revoke (delete) one of the current user's auth tokens.",
        """
            "success": true
        """)]
    public static async Task<JObject> RevokeMyAuthToken(HttpContext context, Session session,
        [API.APIParameter("The ID of the token to revoke.")] string tokenId)
    {
        if (!Program.ServerSettings.UserAuthorization.AuthorizationRequired)
        {
            return new JObject() { ["error"] = "Authorization is not enabled." };
        }
        lock (Program.Sessions.DBLock)
        {
            if (!session.User.Data.LoginSessions.Remove(tokenId))
            {
                return new JObject() { ["error"] = "Token not found." };
            }
            Program.Sessions.LoginSessions.Delete(tokenId);
            foreach (Session sess in Program.Sessions.Sessions.Values.Where(s => s.OriginToken == tokenId).ToArray())
            {
                Program.Sessions.RemoveSession(sess);
            }
            session.User.Save();
        }
        return new JObject() { ["success"] = true };
    }

    [API.APIDescription("User route to create a new auth token (login session) for the current user.\nOnly valid if authorization is enabled.",
        """
            "token": "useridhex.tokenid.validationtext"
        """)]
    public static async Task<JObject> CreateAuthToken(HttpContext context, Session session,
        [API.APIParameter("A user-provided reason/label for this token, stored as the user-agent.")] string reason)
    {
        if (!Program.ServerSettings.UserAuthorization.AuthorizationRequired)
        {
            return new JObject() { ["error"] = "Authorization is not enabled." };
        }
        if (string.IsNullOrWhiteSpace(reason) || reason.Length > 500)
        {
            return new JObject() { ["error"] = "Reason must be between 1 and 500 characters." };
        }
        string ip = WebUtil.GetIPString(context);
        (_, string rawToken) = session.User.CreateLoginSession(ip, reason);
        if (rawToken is null)
        {
            return new JObject() { ["error"] = "Failed to create token." };
        }
        return new JObject() { ["token"] = rawToken };
    }

    public static HashSet<string> AcceptedAPIKeyTypes = ["stability_api", "civitai_api", "huggingface_api"];

    [API.APIDescription("User route to set an API key.",
        """
            "success": true
        """)]
    public static async Task<JObject> SetAPIKey(Session session,
        [API.APIParameter("The key type ID, eg 'stability_api'.")] string keyType,
        [API.APIParameter("The new value of the key, or 'none' to unset.")] string key)
    {
        if (!AcceptedAPIKeyTypes.Contains(keyType))
        {
            return new JObject() { ["error"] = $"Invalid key type '{AcceptedAPIKeyTypes}'." };
        }
        if (key == "none")
        {
            session.User.DeleteGenericData(keyType, "key");
            session.User.DeleteGenericData(keyType, "key_last_updated");
        }
        else
        {
            session.User.SaveGenericData(keyType, "key", key);
            session.User.SaveGenericData(keyType, "key_last_updated", $"{DateTimeOffset.Now:yyyy-MM-dd HH:mm}");
        }
        session.User.Save();
        return new JObject() { ["success"] = true };
    }

    [API.APIDescription("User route to get the current status of a given API key.",
        """
            "status": "last updated 2025-01-01 01:01" // or "not set"
        """)]
    public static async Task<JObject> GetAPIKeyStatus(Session session,
        [API.APIParameter("The key type ID, eg 'stability_api'.")] string keyType)
    {
        string updated = session.User.GetGenericData(keyType, "key_last_updated");
        if (string.IsNullOrWhiteSpace(updated))
        {
            return new JObject() { ["status"] = "not set" };
        }
        return new JObject() { ["status"] = $"last updated {updated}" };
    }
}
