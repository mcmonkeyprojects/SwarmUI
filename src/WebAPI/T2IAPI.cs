using FreneticUtilities.FreneticExtensions;
using FreneticUtilities.FreneticToolkit;
using Newtonsoft.Json.Linq;
using ImageMagick;
using SwarmUI.Accounts;
using SwarmUI.Core;
using SwarmUI.Media;
using SwarmUI.Text2Image;
using SwarmUI.Utils;
using System.Data;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using Image = SwarmUI.Utils.Image;

namespace SwarmUI.WebAPI;

[API.APIClass("API routes for actual text-to-image processing and directly related features.")]
public static class T2IAPI
{
    public static void Register()
    {
        // TODO: Some of these shouldn't be here?
        API.RegisterAPICall(GenerateText2Image, true, Permissions.BasicImageGeneration);
        API.RegisterAPICall(GenerateText2ImageWS, true, Permissions.BasicImageGeneration);
        API.RegisterAPICall(AddImageToHistory, true, Permissions.BasicImageGeneration);
        API.RegisterAPICall(EditMedia, true, Permissions.BasicImageGeneration);
        API.RegisterAPICall(ListImages, false, Permissions.ViewImageHistory);
        API.RegisterAPICall(ToggleImageStarred, true, Permissions.UserStarImages);
        API.RegisterAPICall(OpenImageFolder, true, Permissions.LocalImageFolder);
        API.RegisterAPICall(DeleteImage, true, Permissions.UserDeleteImage);
        API.RegisterAPICall(ListT2IParams, false, Permissions.FundamentalGenerateTabAccess);
        API.RegisterAPICall(TriggerRefresh, true, Permissions.FundamentalGenerateTabAccess); // Intentionally weird perm here: internal check for readonly vs true refresh
    }

    [API.APIDescription("Generate images from text prompts, with WebSocket updates. This is the most important route inside of Swarm.",
        """
            // A status update, contains a full `GetCurrentStatus` response, but pushed actively whenever status changes during generation
            "status":
            {
                "waiting_gens": 1,
                "loading_models": 0,
                "waiting_backends": 1,
                "live_gens": 0
            },
            "backend_status":
            {
                "status": "running",
                "class": "",
                "message": "",
                "any_loading": false
            },
            "supported_features": ["featureid", ...]

            // A progress update
            "gen_progress":
            {
                "batch_index": "0", // which image index within the batch is being updated here
                "overall_percent": 0.1, // eg how many nodes into a workflow graph, as a fraction from 0 to 1
                "current_percent": 0.0, // how far within the current node, as a fraction from 0 to 1
                "preview": "data:image/jpeg;base64,abc123" // a preview image (data-image-url), if available. If there's no preview, this key is omitted.
            }

            // An image generation result
            "image":
            {
                "image": "View/local/raw/2024-01-02/0304-a photo of a cat-etc-1.png", // the image file path, GET this path to read the image content. In some cases can be a 'data:...' encoded image.
                "batch_index": "0", // which image index within the batch this is
                "metadata": "{ ... }" // image metadata string, usually a JSON blob stringified. Not guaranteed to be.
            }

            // After image generations, sometimes there are images to discard (eg scoring extension may discard images below a certain score)
            "discard_indices": [0, 1, 2, ...] // batch indices of images to discard, if any
        """)]
    public static async Task<JObject> GenerateText2ImageWS(WebSocket socket, Session session,
        [API.APIParameter("The number of images to generate.")] int images,
        [API.APIParameter("Raw mapping of input should contain general T2I parameters (see listing on Generate tab of main interface) to values, eg `{ \"prompt\": \"a photo of a cat\", \"model\": \"OfficialStableDiffusion/sd_xl_base_1.0\", \"steps\": 20, ... }`. Note that this is the root raw map, ie all params go on the same level as `images`, `session_id`, etc.\nThe key 'extra_metadata' may be used to apply extra internal metadata as a JSON string:string map.")] JObject rawInput)
    {
        using CancellationTokenSource cancelTok = new();
        bool retain = false, ended = false;
        using CancellationTokenSource linked = CancellationTokenSource.CreateLinkedTokenSource(Program.GlobalProgramCancel, cancelTok.Token);
        SharedGenT2IData data = new();
        ConcurrentDictionary<Task, Task> tasks = [];
        static int guessBatchSize(JObject input)
        {
            if (input.TryGetValue("batchsize", out JToken batch))
            {
                return batch.Value<int>();
            }
            return 1;
        }
        _ = Utilities.RunCheckedTask(async () =>
        {
            try
            {
                int batchOffset = images * guessBatchSize(rawInput);
                while (!cancelTok.IsCancellationRequested)
                {
                    byte[] rec = await socket.ReceiveData(Program.ServerSettings.Network.MaxReceiveBytes, linked.Token);
                    Volatile.Write(ref retain, true);
                    if (socket.State != WebSocketState.Open || cancelTok.IsCancellationRequested || Volatile.Read(ref ended))
                    {
                        return;
                    }
                    JObject newInput = StringConversionHelper.UTF8Encoding.GetString(rec).ParseToJson();
                    int newImages = newInput.Value<int>("images");
                    Task handleMore = API.RunWebsocketHandlerCallWS(GenT2I_Internal, session, (newImages, newInput, data, batchOffset), socket);
                    tasks.TryAdd(handleMore, handleMore);
                    Volatile.Write(ref retain, false);
                    batchOffset += newImages * guessBatchSize(newInput);
                }
            }
            catch (TaskCanceledException)
            {
                return;
            }
            finally
            {
                Volatile.Write(ref retain, false);
            }
        });
        Task handle = API.RunWebsocketHandlerCallWS(GenT2I_Internal, session, (images, rawInput, data, 0), socket);
        tasks.TryAdd(handle, handle);
        while (Volatile.Read(ref retain) || tasks.Any())
        {
            if (tasks.Any())
            {
                await Task.WhenAny(tasks.Keys.ToList());
            }
            foreach (Task t in tasks.Keys.Where(t => t.IsCompleted).ToList())
            {
                tasks.TryRemove(t, out _);
            }
            if (tasks.IsEmpty())
            {
                await socket.SendJson(new JObject() { ["socket_intention"] = "close" }, API.WebsocketTimeout);
                await Task.Delay(TimeSpan.FromSeconds(2)); // Give 2 seconds to allow a new gen request before actually closing
                if (tasks.IsEmpty())
                {
                    Volatile.Write(ref ended, true);
                }
            }
        }
        await socket.SendJson(BasicAPIFeatures.GetCurrentStatusRaw(session), API.WebsocketTimeout);
        return null;
    }

    [API.APIDescription("Generate images from text prompts, directly as an HTTP route. See the examples in the API docs root page.",
        """
            "images":
            [
                "View/local/raw/2024-01-02/0304-a photo of a cat-etc-1.png", // the image file path, GET this path to read the image content. In some cases can be a 'data:...' encoded image.
            ]
        """)]
    public static async Task<JObject> GenerateText2Image(Session session,
        [API.APIParameter("The number of images to generate.")] int images,
        [API.APIParameter("Raw mapping of input should contain general T2I parameters (see listing on Generate tab of main interface) to values, eg `{ \"prompt\": \"a photo of a cat\", \"model\": \"OfficialStableDiffusion/sd_xl_base_1.0\", \"steps\": 20, ... }`. Note that this is the root raw map, ie all params go on the same level as `images`, `session_id`, etc.\nThe key 'extra_metadata' may be used to apply extra internal metadata as a JSON string:string map.")] JObject rawInput)
    {
        List<JObject> outputs = await API.RunWebsocketHandlerCallDirect(GenT2I_Internal, session, (images, rawInput, new SharedGenT2IData(), 0));
        Dictionary<int, string> imageOutputs = [];
        int[] discards = null;
        foreach (JObject obj in outputs)
        {
            if (obj.ContainsKey("error"))
            {
                return obj;
            }
            if (obj.TryGetValue("image", out JToken image) && obj.TryGetValue("batch_index", out JToken index))
            {
                imageOutputs.Add((int)index, image.ToString());
            }
            if (obj.TryGetValue("discard_indices", out JToken discard))
            {
                discards = [.. discard.Values<int>()];
            }
        }
        if (discards is not null)
        {
            foreach (int x in discards)
            {
                imageOutputs.Remove(x);
            }
        }
        return new JObject() { ["images"] = new JArray(imageOutputs.Values.ToArray()) };
    }

    public static HashSet<string> AlwaysTopKeys = [];

    /// <summary>Helper util to take a user-supplied JSON object of parameter data and turn it into a valid T2I request object.</summary>
    public static T2IParamInput RequestToParams(Session session, JObject rawInput, bool applyPresets = true)
    {
        T2IParamInput user_input = new(session);
        List<string> keys = [.. rawInput.Properties().Select(p => p.Name)];
        keys = [.. keys.Where(AlwaysTopKeys.Contains), .. keys.Where(k => !AlwaysTopKeys.Contains(k))];
        if (rawInput.TryGetValue("extra_metadata", out JToken extraMeta) && extraMeta is JObject obj)
        {
            foreach (JProperty prop in obj.Properties())
            {
                user_input.ExtraMeta[prop.Name] = prop.Value is JArray ? prop.Value.ToBasicObject() : prop.Value.ToString();
            }
        }
        foreach (string key in keys)
        {
            if (key == "session_id" || key == "presets" || key == "extra_metadata")
            {
                // Skip
            }
            else if (T2IParamTypes.TryGetType(key, out _, user_input))
            {
                JToken val = rawInput[key];
                string valStr = val is JArray jarr ? jarr.Select(v => $"{v}").JoinString("\n|||\n") : $"{val}";
                T2IParamTypes.ApplyParameter(key, valStr, user_input);
            }
            else
            {
                Logs.Warning($"T2I image request from user {session.User.UserID} had request parameter '{key}', but that parameter is unrecognized, skipping...");
            }
        }
        if (rawInput.TryGetValue("presets", out JToken presets) && presets.Any())
        {
            foreach (JToken presetName in presets.Values())
            {
                T2IPreset presetObj = session.User.GetPreset(presetName.ToString());
                if (presetObj is null)
                {
                    Logs.Warning($"User {session.User.UserID} tried to use preset '{presetName}', but it does not exist!");
                    continue;
                }
                if (applyPresets)
                {
                    presetObj.ApplyTo(user_input);
                }
                else
                {
                    user_input.PendingPresets.Add(presetObj);
                }
            }
            user_input.ExtraMeta["presets_used"] = presets.Values().Select(v => v.ToString()).ToList();
        }
        return user_input;
    }

    public class SharedGenT2IData
    {
        public int NumExtra, NumNonReal;
    }

    /// <summary>Internal route for generating images.</summary>
    public static async Task GenT2I_Internal(Session session, (int, JObject, SharedGenT2IData, int) input, Action<JObject> output, bool isWS)
    {
        (int images, JObject rawInput, SharedGenT2IData data, int batchOffset) = input;
        using Session.GenClaim claim = session.Claim(gens: images);
        if (isWS)
        {
            output(BasicAPIFeatures.GetCurrentStatusRaw(session));
        }
        bool continueAfterErrors = false;
        T2IParamInput user_input = null;
        void setError(string message)
        {
            Logs.Warning($"Refused to generate image for {session.User.UserID}: {message}");
            if (!continueAfterErrors || claim.ShouldCancel)
            {
                JObject error = new() { ["error"] = message };
                if (user_input is not null)
                {
                    error["request_id"] = $"{user_input.UserRequestId}";
                }
                output(error);
                claim.LocalClaimInterrupt.Cancel();
                if (isWS)
                {
                    output(BasicAPIFeatures.GetCurrentStatusRaw(session));
                }
            }
        }
        long timeStart = Environment.TickCount64;
        try
        {
            user_input = RequestToParams(session, rawInput);
            continueAfterErrors = user_input.Get(T2IParamTypes.ContinueAfterErrors, false);
        }
        catch (SwarmReadableErrorException ex)
        {
            setError(ex.Message);
            return;
        }
        if (user_input.Get(T2IParamTypes.ForwardRawBackendData, false))
        {
            user_input.ReceiveRawBackendData = (type, data) =>
            {
                output(new JObject()
                {
                    ["raw_backend_data"] = new JObject()
                    {
                        ["type"] = type,
                        ["data"] = Convert.ToBase64String(data)
                    }
                });
            };
        }
        user_input.ApplySpecialLogic();
        images = user_input.Get(T2IParamTypes.Images, 1);
        claim.Extend(images - claim.WaitingGenerations);
        int maxQueued = session.User.CalculatedRole.Data.MaxQueued;
        if (maxQueued < 100_000_000) // (don't waste time calculating for admin/local)
        {
            int totalQueued = session.User.CalcTotalQueued;
            if (totalQueued > maxQueued)
            {
                int alreadyRunning = totalQueued - images;
                int available = maxQueued - alreadyRunning;
                setError($"Too many gens in queue. Your user account role has a MaxQueued of {maxQueued}, you had {alreadyRunning} already running and tried to request {images} more (total {totalQueued}). {(images > 1 && available > 0 ? $"Try setting your images count to {available} or less." : "Wait for your pending gens, or interrupt them.")}");
                return;
            }
        }
        Logs.Info($"User {session.User.UserID} requested {images} image{(images == 1 ? "" : "s")} with model '{user_input.Get(T2IParamTypes.Model)?.Name}'...");
        if (Logs.MinimumLevel <= Logs.LogLevel.Verbose)
        {
            Logs.Verbose($"User {session.User.UserID} above image request had parameters: {user_input}");
        }
        List<T2IEngine.ImageOutput> imageSet = [];
        List<Task> tasks = [];
        void removeDoneTasks()
        {
            for (int i = 0; i < tasks.Count; i++)
            {
                if (tasks[i].IsCompleted)
                {
                    if (tasks[i].IsFaulted)
                    {
                        Logs.Error($"Image generation failed: {tasks[i].Exception}");
                    }
                    tasks.RemoveAt(i--);
                }
            }
        }
        int max_degrees = session.User.CalcMaxT2ISimultaneous;
        List<int> discard = [];
        int batchSizeExpected = user_input.Get(T2IParamTypes.BatchSize, 1);
        void saveImage(T2IEngine.ImageOutput image, int actualIndex, T2IParamInput thisParams, string metadata)
        {
            Logs.Verbose($"T2IAPI received save request for index {actualIndex} for gen request id {thisParams.UserRequestId}, isreal={image.IsReal}");
            bool noSave = thisParams.Get(T2IParamTypes.DoNotSave, false);
            if (!image.IsReal && thisParams.Get(T2IParamTypes.DoNotSaveIntermediates, false))
            {
                noSave = true;
            }
            string url, filePath;
            if (noSave)
            {
                MediaFile file = image.File;
                if (session.User.Settings.FileFormat.ReformatTransientImages && image.ActualFileTask is not null)
                {
                    file = image.ActualFileTask.Result;
                }
                (url, filePath) = (file.AsDataString(), null);
            }
            else
            {
                (url, filePath) = session.SaveImage(image, actualIndex, thisParams, metadata);
            }
            if (url == "ERROR")
            {
                setError($"Server failed to save an image.");
                return;
            }
            image.RefuseImage = () =>
            {
                if (filePath is not null && File.Exists(filePath))
                {
                    File.Delete(filePath);
                }
                discard.Add(actualIndex);
                lock (imageSet)
                {
                    imageSet.Remove(image);
                }
            };
            lock (imageSet)
            {
                imageSet.Add(image);
            }
            WebhookManager.SendEveryGenWebhook(thisParams, url, image.File);
            if (thisParams.Get(T2IParamTypes.ForwardSwarmData, false))
            {
                output(new JObject() { ["raw_swarm_data"] = new JObject() { ["params_used"] = JArray.FromObject(thisParams.ParamsQueried.ToArray()) } });
            }
            output(new JObject() { ["image"] = url, ["batch_index"] = $"{actualIndex}", ["request_id"] = $"{thisParams.UserRequestId}", ["metadata"] = string.IsNullOrWhiteSpace(metadata) ? null : metadata });
        }
        for (int i = 0; i < images && !claim.ShouldCancel; i++)
        {
            removeDoneTasks();
            while (tasks.Count > max_degrees)
            {
                await Task.WhenAny(tasks);
                removeDoneTasks();
            }
            if (claim.ShouldCancel)
            {
                break;
            }
            int localIndex = i * batchSizeExpected;
            int imageIndex = localIndex + batchOffset;
            T2IParamInput thisParams = user_input.Clone();
            if (!thisParams.Get(T2IParamTypes.NoSeedIncrement, false))
            {
                if (thisParams.TryGet(T2IParamTypes.VariationSeed, out long varSeed) && thisParams.Get(T2IParamTypes.VariationSeedStrength) > 0)
                {
                    thisParams.Set(T2IParamTypes.VariationSeed, varSeed + localIndex);
                }
                else
                {
                    thisParams.Set(T2IParamTypes.Seed, thisParams.Get(T2IParamTypes.Seed) + localIndex);
                }
            }
            int numCalls = 0;
            tasks.Add(Task.Run(() => T2IEngine.CreateImageTask(thisParams, $"{imageIndex}", claim, output, setError, isWS,
                (image, metadata) =>
                {
                    int actualIndex = imageIndex + numCalls;
                    if (image.IsReal)
                    {
                        numCalls++;
                        if (numCalls > batchSizeExpected)
                        {
                            actualIndex = images * batchSizeExpected + Interlocked.Increment(ref data.NumExtra);
                        }
                    }
                    else
                    {
                        actualIndex = -10 - Interlocked.Increment(ref data.NumNonReal);
                    }
                    saveImage(image, actualIndex, thisParams, metadata);
                })));
            if (Program.Backends.QueuedRequests < Program.ServerSettings.Backends.MaxRequestsForcedOrder)
            {
                Task.Delay(20).Wait(); // Tiny few-ms delay to encourage tasks retaining order.
            }
        }
        while (tasks.Any())
        {
            Task timeout = Task.Delay(TimeSpan.FromSeconds(30));
            await Task.WhenAny([.. tasks, timeout]);
            output(new JObject() { ["keep_alive"] = true });
            removeDoneTasks();
        }
        long finalTime = Environment.TickCount64;
        T2IEngine.ImageOutput[] griddables = [.. imageSet.Where(i => i.IsReal)];
        if (griddables.Length <= session.User.Settings.MaxImagesInMiniGrid && griddables.Length > 1 && griddables.All(i => i.File.Type.MetaType == MediaMetaType.Image))
        {
            IMagickImage<ushort>[] imgs = [.. griddables.Select(i => (i.File as Image).ToMagick)];
            int columns = (int)Math.Ceiling(Math.Sqrt(imgs.Length));
            int rows = columns;
            if (griddables.Length <= columns * (columns - 1))
            {
                rows--;
            }
            if (imgs.Length <= GridShapeTable.Length)
            {
                (columns, rows) = GridShapeTable[imgs.Length - 1];
            }
            int widthPerImage = (int)imgs.Max(i => i.Width);
            int heightPerImage = (int)imgs.Max(i => i.Height);
            using MagickImage grid = new(MagickColors.Transparent, (uint)(widthPerImage * columns), (uint)(heightPerImage * rows)) { Depth = 8 };
            for (int i = 0; i < imgs.Length; i++)
            {
                int x = (i % columns) * widthPerImage, y = (i / columns) * heightPerImage;
                grid.Composite(imgs[i], x, y, CompositeOperator.Over);
            }
            Image gridImg = new(grid);
            long genTime = Environment.TickCount64 - timeStart;
            T2IParamInput finalInput = user_input.Clone();
            finalInput.NoUnusedParams = true;
            finalInput.ExtraMeta["generation_time"] = $"{genTime / 1000.0:0.00} total seconds (average {(finalTime - timeStart) / griddables.Length / 1000.0:0.00} seconds per image)";
            (Task<MediaFile> gridFileTask, string metadata) = finalInput.SourceSession.ApplyMetadata(gridImg, finalInput, imgs.Length);
            T2IEngine.ImageOutput gridOutput = new() { File = gridImg, ActualFileTask = gridFileTask, GenTimeMS = genTime };
            saveImage(gridOutput, -1, finalInput, metadata);
        }
        T2IEngine.PostBatchEvent?.Invoke(new(user_input, [.. griddables]));
        output(new JObject() { ["discard_indices"] = JToken.FromObject(discard) });
        WebhookManager.SendManualAtEndWebhook(user_input);
    }

    public static (int, int)[] GridShapeTable =
        [
            (1, 1), // 1
            (2, 1), // 2
            (3, 1), // 3
            (2, 2), // 4
            (3, 2), // 5
            (3, 2), // 6
            (4, 2), // 7
            (4, 2), // 8
            (3, 3), // 9
            (5, 2), // 10
            (4, 3), // 11
            (4, 3), // 12
        ];

    [API.APIDescription("Takes an image and stores it directly in the user's history.\nBehaves identical to GenerateText2Image but never queues a generation.",
        """
            "images":
            [
                {
                    "image": "View/local/raw/2024-01-02/0304-a photo of a cat-etc-1.png", // the image file path, GET this path to read the image content
                    "batch_index": "0", // which image index within the batch this is
                    "metadata": "{ ... }" // image metadata string, usually a JSON blob stringified. Not guaranteed to be.
                }
            ]
        """)]
    public static async Task<JObject> AddImageToHistory(Session session,
        [API.APIParameter("Data URL of the image to save.")] string image,
        [API.APIParameter("Raw mapping of input should contain general T2I parameters (see listing on Generate tab of main interface) to values, eg `{ \"prompt\": \"a photo of a cat\", \"model\": \"OfficialStableDiffusion/sd_xl_base_1.0\", \"steps\": 20, ... }`. Note that this is the root raw map, ie all params go on the same level as `images`, `session_id`, etc.")] JObject rawInput)
    {
        // TODO: Recognize audio/video inputs properly
        ImageFile img = ImageFile.FromDataString(image);
        T2IParamInput user_input;
        rawInput.Remove("image");
        try
        {
            user_input = RequestToParams(session, rawInput);
        }
        catch (SwarmReadableErrorException ex)
        {
            return new() { ["error"] = ex.Message };
        }
        user_input.ApplySpecialLogic();
        Logs.Info($"User {session.User.UserID} stored an image to history.");
        (Task<MediaFile> imgTask, string metadata) = user_input.SourceSession.ApplyMetadata(img, user_input, 1);
        T2IEngine.ImageOutput outputImage = new() { File = img as Image, ActualFileTask = imgTask };
        (string path, _) = session.SaveImage(outputImage, 0, user_input, metadata);
        return new() { ["images"] = new JArray() { new JObject() { ["image"] = path, ["batch_index"] = "0", ["request_id"] = $"{user_input.UserRequestId}", ["metadata"] = metadata } } };
    }

    /// <summary>Resolves a video or audio data URL or reusable media path to a local file.</summary>
    private static async Task<(string inputFile, string temporaryInput, string sourceName, MediaMetaType mediaType)> ResolveMediaSource(Session session, string media, string filename, string action)
    {
        string root = Utilities.CombinePathWithAbsolute(Environment.CurrentDirectory, session.User.OutputDirectory);
        string temporaryInput = null;
        string sourceName = string.IsNullOrWhiteSpace(filename) ? null : filename;
        try
        {
            string inputFile;
            MediaType sourceType;
            if (media.StartsWith("data:"))
            {
                string mimeType = media.Before(";base64,").After("data:");
                if (!MediaType.TypesByMimeType.TryGetValue(mimeType, out sourceType) || (sourceType.MetaType != MediaMetaType.Video && sourceType.MetaType != MediaMetaType.Audio))
                {
                    throw new SwarmUserErrorException("The supplied data is not a recognized video or audio type.");
                }
                MediaFile mediaFile = sourceType.MetaType.FromDataString(media);
                temporaryInput = Path.Combine(Program.TempDir, $"swarm-media-source-{Guid.NewGuid():N}.{mediaFile.Type.Extension}");
                await File.WriteAllBytesAsync(temporaryInput, mediaFile.RawData);
                inputFile = temporaryInput;
            }
            else
            {
                (string checkedPath, string consoleError, string userError) = WebServer.CheckFilePath(root, media);
                if (consoleError is not null)
                {
                    Logs.Error(consoleError);
                    throw new SwarmUserErrorException(userError);
                }
                inputFile = UserImageHistoryHelper.GetRealPathFor(session.User, checkedPath, root: root);
                sourceName ??= media;
                string extension = Path.GetExtension(inputFile).TrimStart('.').ToLowerFast();
                sourceType = MediaType.GetByExtension(extension);
                if (sourceType is null || (sourceType.MetaType != MediaMetaType.Video && sourceType.MetaType != MediaMetaType.Audio))
                {
                    throw new SwarmUserErrorException("The supplied media path is not video or audio.");
                }
                string fullInputPath = Path.GetFullPath(inputFile);
                if (Session.StillSavingFiles.TryGetValue(fullInputPath, out Task<byte[]> pendingData))
                {
                    await pendingData;
                }
                if (!File.Exists(inputFile))
                {
                    throw new SwarmUserErrorException("The media file does not exist.");
                }
            }
            return (inputFile, temporaryInput, sourceName ?? "media", sourceType.MetaType);
        }
        catch
        {
            if (temporaryInput is not null && File.Exists(temporaryInput))
            {
                File.Delete(temporaryInput);
            }
            throw;
        }
    }

    [API.APIDescription("Applies complex edits to media files (video, audio).",
        """
            "result": "inputs/edited_audio/audio-edited-1.mp3"
        """)]
    public static async Task<JObject> EditMedia(Session session,
        [API.APIParameter("Video or audio data URL or reusable server media path.")] string media,
        [API.APIParameter("Raw request data.\nOptionally include timelineSections as an ordered JSON array of section objects with: startMilliseconds (int), endMilliseconds (int), excluded (bool), and volume (float [0..1])")] JObject raw,
        [API.APIParameter("Original media filename, used to name the edited media.")] string filename = null,
        [API.APIParameter("Trim start in milliseconds.")] int startMilliseconds = 0,
        [API.APIParameter("Trim end in milliseconds, or -1 for the end of the media.")] int endMilliseconds = -1,
        [API.APIParameter("Video crop left coordinate in pixels.")] int cropX = 0,
        [API.APIParameter("Video crop top coordinate in pixels.")] int cropY = 0,
        [API.APIParameter("Video crop width in pixels, or zero to retain the full frame.")] int cropWidth = 0,
        [API.APIParameter("Video crop height in pixels, or zero to retain the full frame.")] int cropHeight = 0,
        [API.APIParameter("Video output scale factor. 1 leaves the cropped size unchanged.")] double scale = 1,
        [API.APIParameter("If true, outputs only the audio track and ignores crop and scale options.")] bool audioOnly = false)
    {
        if (startMilliseconds < 0 || endMilliseconds < -1 || (endMilliseconds >= 0 && endMilliseconds <= startMilliseconds))
        {
            throw new SwarmUserErrorException("Invalid media trim range.");
        }
        string root = Utilities.CombinePathWithAbsolute(Environment.CurrentDirectory, session.User.OutputDirectory);
        (string inputFile, string temporaryInput, string sourceName, MediaMetaType mediaType) = await ResolveMediaSource(session, media, filename, "media editing");
        try
        {
            bool audioOutput = mediaType == MediaMetaType.Audio || audioOnly;
            if (!audioOutput && (cropWidth < 0 || cropHeight < 0 || (cropWidth == 0) != (cropHeight == 0) || cropWidth % 2 != 0 || cropHeight % 2 != 0))
            {
                throw new SwarmUserErrorException("Invalid video crop bounds.");
            }
            if (!audioOutput && (scale < 0 || scale > 16))
            {
                throw new SwarmUserErrorException("Invalid video scale.");
            }
            List<MediaEditorSection> timelineSections = ParseMediaTimelineSections(raw, startMilliseconds, endMilliseconds);
            byte[] mediaData = await UserImageHistoryHelper.EditMedia(inputFile, audioOutput, startMilliseconds / 1000.0, endMilliseconds / 1000.0, cropX, cropY, cropWidth, cropHeight, scale, timelineSections);
            string typeName = audioOutput ? "audio" : "video";
            string baseName = Utilities.StrictFilenameClean(sourceName);
            if (string.IsNullOrWhiteSpace(baseName))
            {
                baseName = typeName;
            }
            T2IParamInput outputInput = new(session);
            outputInput.Set(T2IParamTypes.OverrideOutpathFormat, $"inputs/edited_{typeName}/{baseName.Replace('/', '_')}-edited-[number]");
            string metadata = T2IParamInput.MetadataToString(new JObject()
            {
                ["sui_image_params"] = new JObject(),
                ["sui_extra_data"] = new JObject()
                {
                    [$"source {mediaType.Name.ToLowerFast()}"] = filename ?? "raw data",
                    ["operation applied"] = $"{(audioOutput ? "Audio" : "Video")} Edit"
                }
            });
            MediaFile outputMedia;
            if (audioOutput)
            {
                AudioFile audioFile = new(mediaData, MediaType.AudioMp3);
                if (session.User.Settings.FileFormat.SaveMetadata)
                {
                    audioFile = audioFile.WithMetadata(metadata);
                }
                outputMedia = audioFile;
            }
            else
            {
                VideoFile videoFile = new(mediaData, MediaType.VideoMp4);
                if (session.User.Settings.FileFormat.SaveMetadata)
                {
                    videoFile = videoFile.WithMetadata(metadata);
                }
                outputMedia = videoFile;
            }
            T2IEngine.ImageOutput output = new() { File = outputMedia };
            (string src, string localPath) = session.SaveImage(output, 0, outputInput, metadata);
            if (src == "ERROR" || localPath is null)
            {
                throw new SwarmUserErrorException($"Failed to save the edited {typeName}. Ensure file saving is enabled.");
            }
            string inputPath = Path.GetRelativePath(root, localPath).Replace('\\', '/');
            Logs.Info($"User {session.User.UserID} edited {typeName} '{sourceName}' to '{inputPath}'.");
            return new()
            {
                ["result"] = inputPath
            };
        }
        finally
        {
            if (temporaryInput is not null && File.Exists(temporaryInput))
            {
                File.Delete(temporaryInput);
            }
        }
    }

    /// <summary>Validates timeline section JSON and returns the sections intersected with the trim range.</summary>
    private static List<MediaEditorSection> ParseMediaTimelineSections(JObject raw, int startMilliseconds, int endMilliseconds)
    {
        if (raw?["timelineSections"] is null)
        {
            return null;
        }
        if (raw["timelineSections"] is not JArray sections || sections.Count == 0 || sections.Count > 100_000)
        {
            return null;
        }
        List<MediaEditorSection> result = [];
        int priorEnd = -1;
        foreach (JToken token in sections)
        {
            if (token is not JObject section || section["startMilliseconds"]?.Type != JTokenType.Integer || section["endMilliseconds"]?.Type != JTokenType.Integer)
            {
                throw new SwarmUserErrorException("Each timeline section must have integer startMilliseconds and endMilliseconds values.");
            }
            int sectionStart = section["startMilliseconds"].Value<int>();
            int sectionEnd = section["endMilliseconds"].Value<int>();
            if (sectionStart < 0 || sectionEnd <= sectionStart || sectionStart < priorEnd)
            {
                throw new SwarmUserErrorException("Timeline sections must have valid, ordered, non-overlapping ranges.");
            }
            priorEnd = sectionEnd;
            JToken excludedToken = section["excluded"];
            if (excludedToken is not null && excludedToken.Type != JTokenType.Boolean)
            {
                throw new SwarmUserErrorException("Timeline section excluded values must be boolean.");
            }
            JToken volumeToken = section["volume"];
            if (volumeToken is not null && volumeToken.Type != JTokenType.Integer && volumeToken.Type != JTokenType.Float)
            {
                throw new SwarmUserErrorException("Timeline section volume values must be numbers.");
            }
            float volume = volumeToken?.Value<float>() ?? 1;
            if (!float.IsFinite(volume) || volume < 0 || volume > 1)
            {
                throw new SwarmUserErrorException("Timeline section volume values must be between 0 and 1.");
            }
            int clippedStart = Math.Max(sectionStart, startMilliseconds);
            int clippedEnd = endMilliseconds < 0 ? sectionEnd : Math.Min(sectionEnd, endMilliseconds);
            if (clippedEnd <= clippedStart)
            {
                continue;
            }
            result.Add(new MediaEditorSection(clippedStart / 1000.0, clippedEnd / 1000.0, excludedToken?.Value<bool>() ?? false, volume));
        }
        if (!result.Any(section => !section.Excluded))
        {
            throw new SwarmUserErrorException("The media edit must include at least one timeline section.");
        }
        return result;
    }

    public static HashSet<string> HistoryExtensions = // TODO: Use MediaType?
    [
        "png", "jpg", // image
        "html", // special
        "gif", "webp", // animation
        "webm", "mp4", "mov", // video
        "mp3", "aac", "wav", "flac" // audio
    ];

    public enum ImageHistorySortMode { Name, Date, Random }

    private static JObject GetListAPIInternal(Session session, string rawPath, string root, HashSet<string> extensions, Func<string, bool> isAllowed, int depth, ImageHistorySortMode sortBy, bool sortReverse, string filter = null)
    {
        int maxInHistory = session.User.Settings.MaxImagesInHistory;
        int maxScanned = session.User.Settings.MaxImagesScannedInHistory;
        bool hasFilter = !string.IsNullOrWhiteSpace(filter);
        Logs.Verbose($"User {session.User.UserID} wants to list images in '{rawPath}', maxDepth={depth}, sortBy={sortBy}, reverse={sortReverse}, maxInHistory={maxInHistory}, maxScanned={maxScanned}, filter={(hasFilter ? filter : "none")}");
        long timeStart = Environment.TickCount64;
        int limit = sortBy == ImageHistorySortMode.Name && !hasFilter ? maxInHistory : Math.Max(maxInHistory, maxScanned);
        (string path, string consoleError, string userError) = WebServer.CheckFilePath(root, rawPath);
        path = UserImageHistoryHelper.GetRealPathFor(session.User, path, root: root);
        if (consoleError is not null)
        {
            Logs.Error(consoleError);
            return new JObject() { ["error"] = userError };
        }
        try
        {
            ConcurrentDictionary<string, string> dirsConc = [];
            ConcurrentDictionary<string, string> finalDirs = [];
            ConcurrentDictionary<string, Task> tasks = [];
            void addDirs(string dir, int subDepth)
            {
                tasks.TryAdd(dir, Utilities.RunCheckedTask(() =>
                {
                    if (dir.EndsWith('/'))
                    {
                        dir = dir[..^1];
                    }
                    if (dir != "")
                    {
                        (subDepth == 0 ? finalDirs : dirsConc).TryAdd(dir, dir);
                    }
                    if (subDepth > 0)
                    {
                        string actualPath = $"{path}/{dir}";
                        actualPath = UserImageHistoryHelper.GetRealPathFor(session.User, actualPath, root: root);
                        if (!Directory.Exists(actualPath))
                        {
                            return;
                        }
                        IEnumerable<string> subDirs = Directory.EnumerateDirectories(actualPath).Select(Path.GetFileName).OrderDescending();
                        foreach (string subDir in subDirs)
                        {
                            if (subDir.StartsWithFast('.'))
                            {
                                continue;
                            }
                            string subPath = dir == "" ? subDir : $"{dir}/{subDir}";
                            if (isAllowed(subPath))
                            {
                                addDirs(subPath, subDepth - 1);
                            }
                        }
                    }
                }, "t2i getlist add dir"));
            }
            addDirs("", depth);
            string rawRefPath = Path.GetRelativePath(root, path).Replace('\\', '/');
            if (!rawRefPath.EndsWith('/'))
            {
                rawRefPath += '/';
            }
            if (rawRefPath == "./")
            {
                rawRefPath = "";
            }
            foreach (string specialFolder in UserImageHistoryHelper.SharedSpecialFolders.Keys)
            {
                if (specialFolder.StartsWith(rawRefPath))
                {
                    addDirs(specialFolder[rawRefPath.Length..], depth);
                }
            }
            while (tasks.Any(t => !t.Value.IsCompleted))
            {
                Task.WaitAll([.. tasks.Values]);
            }
            List<string> dirs = [.. dirsConc.Keys.OrderDescending()];
            if (sortReverse)
            {
                dirs.Reverse();
            }
            IEnumerable<string> scanDirs = dirs.Append("");
            if (sortBy == ImageHistorySortMode.Random)
            {
                List<string> shuffledDirs = [.. scanDirs];
                Random.Shared.Shuffle(CollectionsMarshal.AsSpan(shuffledDirs));
                scanDirs = shuffledDirs;
            }
            ConcurrentDictionary<int, List<ImageHistoryHelper>> filesConc = [];
            bool starNoFolders = session.User.Settings.StarNoFolders;
            int id = 0;
            int remaining = limit;
            void sortList(List<ImageHistoryHelper> list)
            {
                if (sortBy == ImageHistorySortMode.Name)
                {
                    list.Sort((a, b) => b.Name.CompareTo(a.Name));
                }
                else if (sortBy == ImageHistorySortMode.Date)
                {
                    list.Sort((a, b) => b.Metadata.FileTime.CompareTo(a.Metadata.FileTime));
                }
                else if (sortBy == ImageHistorySortMode.Random)
                {
                    Random.Shared.Shuffle(CollectionsMarshal.AsSpan(list));
                    return;
                }
                if (sortReverse)
                {
                    list.Reverse();
                }
            }
            Parallel.ForEach(scanDirs, new ParallelOptions() { MaxDegreeOfParallelism = 5, CancellationToken = Program.GlobalProgramCancel }, folder =>
            {
                int localId = Interlocked.Increment(ref id);
                int localLimit = Interlocked.CompareExchange(ref remaining, 0, 0);
                if (localLimit <= 0)
                {
                    return;
                }
                string prefix = folder == "" ? "" : folder + "/";
                string actualPath = $"{path}/{prefix}";
                actualPath = UserImageHistoryHelper.GetRealPathFor(session.User, actualPath, root: root);
                if (!Directory.Exists(actualPath))
                {
                    return;
                }
                List<string> subFiles = [.. Directory.EnumerateFiles(actualPath).Take(localLimit)];
                IEnumerable<string> newFileNames = subFiles.Select(f => f.Replace('\\', '/')).Where(isAllowed).Where(f => !f.AfterLast('/').StartsWithFast('.') && extensions.Contains(f.AfterLast('.')) && !f.EndsWith(".swarmpreview.jpg") && !f.EndsWith(".swarmpreview.webp"));
                List<ImageHistoryHelper> localFiles = [.. newFileNames.Select(f => new ImageHistoryHelper(prefix + f.AfterLast('/'), OutputMetadataTracker.GetMetadataFor(f, root, starNoFolders))).Where(f => f.Metadata is not null)];
                int leftOver = Interlocked.Add(ref remaining, -localFiles.Count);
                if (hasFilter)
                {
                    localFiles = [.. localFiles.Where(f => ImageHistoryMatchesFilter(f, filter))];
                }
                sortList(localFiles);
                filesConc.TryAdd(localId, localFiles);
                if (leftOver <= 0)
                {
                    return;
                }
            });
            List<ImageHistoryHelper> files = [.. filesConc.Values.SelectMany(f => f).Take(limit)];
            HashSet<string> included = [.. files.Select(f => f.Name)];
            for (int i = 0; i < files.Count; i++)
            {
                if (!files[i].Name.StartsWith("Starred/"))
                {
                    string starPath = $"Starred/{(session.User.Settings.StarNoFolders ? files[i].Name.Replace("/", "") : files[i].Name)}";
                    if (included.Contains(starPath))
                    {
                        files[i] = files[i] with { Name = null };
                    }
                }
            }
            files = [.. files.Where(f => f.Name is not null)];
            sortList(files);
            long timeEnd = Environment.TickCount64;
            Logs.Verbose($"Listed {files.Count} images in {(timeEnd - timeStart) / 1000.0:0.###} seconds.");
            return new JObject()
            {
                ["folders"] = JToken.FromObject(dirs.Union(finalDirs.Keys).ToList()),
                ["files"] = JToken.FromObject(files.Take(maxInHistory).Select(f => new JObject() { ["src"] = f.Name, ["metadata"] = f.Metadata.Metadata }).ToList())
            };
        }
        catch (Exception ex)
        {
            if (ex is FileNotFoundException || ex is DirectoryNotFoundException || ex is PathTooLongException)
            {
                return new JObject() { ["error"] = "404, path not found." };
            }
            else
            {
                Logs.Error($"Error reading file list: {ex.ReadableString()}");
                return new JObject() { ["error"] = "Error reading file list." };
            }
        }
    }

    public record struct ImageHistoryHelper(string Name, OutputMetadataTracker.OutputMetadataEntry Metadata);

    public static string[] MetadataFilterTargetSections = ["sui_image_params", "sui_extra_data"];

    /// <summary>True if the image name or metadata contains the filter text (case-insensitive).</summary>
    private static bool ImageHistoryMatchesFilter(ImageHistoryHelper file, string filter)
    {
        if (file.Name.Contains(filter, StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }
        string meta = file.Metadata?.Metadata;
        if (string.IsNullOrEmpty(meta))
        {
            return false;
        }
        if (meta.Contains(filter, StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }
        if (!meta.StartsWithFast('{'))
        {
            return false;
        }
        try
        {
            JObject parsed = meta.ParseToJson();
            foreach (string section in MetadataFilterTargetSections)
            {
                if (parsed[section] is not JObject values)
                {
                    continue;
                }
                foreach (JProperty prop in values.Properties())
                {
                    if (prop.Value is JArray list)
                    {
                        foreach (JToken entry in list)
                        {
                            if ($"{prop.Name}: {entry}".Contains(filter, StringComparison.OrdinalIgnoreCase))
                            {
                                return true;
                            }
                        }
                    }
                    else if ($"{prop.Name}: {prop.Value}".Contains(filter, StringComparison.OrdinalIgnoreCase))
                    {
                        return true;
                    }
                }
            }
        }
        catch (Exception)
        {
            return false;
        }
        return false;
    }

    [API.APIDescription("Gets a list of images in a saved image history folder.",
        """
            "folders": ["Folder1", "Folder2"],
            "files":
            [
                {
                    "src": "path/to/image.jpg",
                    "metadata": "some-metadata" // usually a JSON blob encoded as a string. Not guaranteed.
                }
            ]
        """)]
    public static async Task<JObject> ListImages(Session session,
        [API.APIParameter("The folder path to start the listing in. Use an empty string for root.")] string path,
        [API.APIParameter("Maximum depth (number of recursive folders) to search.")] int depth,
        [API.APIParameter("What to sort the list by - `Name`, `Date`, or `Random`.")] string sortBy = "Name",
        [API.APIParameter("If true, the sorting should be done in reverse.")] bool sortReverse = false,
        [API.APIParameter("Optional case-insensitive text filter. When set, scans up to MaxImagesScannedInHistory and returns matching files.")] string filter = null)
    {
        if (!Enum.TryParse(sortBy, true, out ImageHistorySortMode sortMode))
        {
            return new JObject() { ["error"] = $"Invalid sort mode '{sortBy}'." };
        }
        string root = Utilities.CombinePathWithAbsolute(Environment.CurrentDirectory, session.User.OutputDirectory);
        return GetListAPIInternal(session, path, root, HistoryExtensions, f => true, depth, sortMode, sortReverse, filter);
    }

    [API.APIDescription("Open an image folder in the file explorer. Used for local users directly.", "\"success\": true")]
    public static async Task<JObject> OpenImageFolder(Session session,
        [API.APIParameter("The path to the image to show in the image folder.")] string path)
    {
        string origPath = path;
        string root = Utilities.CombinePathWithAbsolute(Environment.CurrentDirectory, session.User.OutputDirectory);
        (path, string consoleError, string userError) = WebServer.CheckFilePath(root, path);
        if (consoleError is not null)
        {
            Logs.Error(consoleError);
            return new JObject() { ["error"] = userError };
        }
        path = UserImageHistoryHelper.GetRealPathFor(session.User, path, root: root);
        if (!File.Exists(path))
        {
            Logs.Warning($"User {session.User.UserID} tried to open image path '{origPath}' which maps to '{path}', but cannot as the image does not exist.");
            return new JObject() { ["error"] = "That file does not exist, cannot open." };
        }
        if (RuntimeInformation.IsOSPlatform(OSPlatform.Windows))
        {
            Process.Start("explorer.exe", $"/select,\"{Path.GetFullPath(path)}\"");
        }
        else if (RuntimeInformation.IsOSPlatform(OSPlatform.Linux))
        {
            Process.Start("xdg-open", $"\"{Path.GetDirectoryName(Path.GetFullPath(path))}\"");
        }
        else if (RuntimeInformation.IsOSPlatform(OSPlatform.OSX))
        {
            Process.Start("open", $"-R \"{Path.GetFullPath(path)}\"");
        }
        else
        {
            Logs.Warning("Cannot open image path on unrecognized OS type.");
            return new JObject() { ["error"] = "Cannot open image folder on this OS." };
        }
        return new JObject() { ["success"] = true };
    }

    public static string[] DeletableFileExtensions = [".txt", ".metadata.js", ".swarm.json", ".swarmpreview.jpg", ".swarmpreview.webp"];

    [API.APIDescription("Delete an image from history.", "\"success\": true")]
    public static async Task<JObject> DeleteImage(Session session,
        [API.APIParameter("The path to the image to delete.")] string path)
    {
        string origPath = path;
        string root = Utilities.CombinePathWithAbsolute(Environment.CurrentDirectory, session.User.OutputDirectory);
        (path, string consoleError, string userError) = WebServer.CheckFilePath(root, path);
        if (consoleError is not null)
        {
            Logs.Error(consoleError);
            return new JObject() { ["error"] = userError };
        }
        path = UserImageHistoryHelper.GetRealPathFor(session.User, path, root: root);
        if (!File.Exists(path))
        {
            Logs.Warning($"User {session.User.UserID} tried to delete image path '{origPath}' which maps to '{path}', but cannot as the image does not exist.");
            return new JObject() { ["error"] = "That file does not exist, cannot delete." };
        }
        string standardizedPath = Path.GetFullPath(path);
        Session.RecentlyBlockedFilenames[standardizedPath] = standardizedPath;
        Action<string> deleteFile = Program.ServerSettings.Paths.RecycleDeletedImages ? Utilities.SendFileToRecycle : File.Delete;
        deleteFile(path);
        string fileBase = path.BeforeLast('.');
        foreach (string str in DeletableFileExtensions)
        {
            string altFile = $"{fileBase}{str}";
            if (File.Exists(altFile))
            {
                deleteFile(altFile);
            }
        }
        OutputMetadataTracker.RemoveMetadataFor(path);
        return new JObject() { ["success"] = true };
    }

    [API.APIDescription("Toggle whether an image is starred or not.", "\"new_state\": true")]
    public static async Task<JObject> ToggleImageStarred(Session session,
        [API.APIParameter("The path to the image to star.")] string path)
    {
        bool wasStar = false;
        path = path.Replace('\\', '/').Trim('/');
        if (path.StartsWith("Starred/"))
        {
            wasStar = true;
            path = path["Starred/".Length..];
        }
        string origPath = path;
        string root = Utilities.CombinePathWithAbsolute(Environment.CurrentDirectory, session.User.OutputDirectory);
        (path, string consoleError, string userError) = WebServer.CheckFilePath(root, path);
        if (consoleError is not null)
        {
            Logs.Error(consoleError);
            return new JObject() { ["error"] = userError };
        }
        path = UserImageHistoryHelper.GetRealPathFor(session.User, path, root: root);
        string pathBeforeDot = path.BeforeLast('.');
        string starPath = $"Starred/{(session.User.Settings.StarNoFolders ? origPath.Replace("/", "") : origPath)}";
        (starPath, _, _) = WebServer.CheckFilePath(root, starPath);
        starPath = UserImageHistoryHelper.GetRealPathFor(session.User, starPath, root: root);
        string starBeforeDot = starPath.BeforeLast('.');
        if (!File.Exists(path))
        {
            if (wasStar && File.Exists(starPath))
            {
                Logs.Debug($"User {session.User.UserID} un-starred '{path}' without a raw, moving back to raw");
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                File.Move(starPath, path);
                foreach (string ext in DeletableFileExtensions)
                {
                    if (File.Exists($"{starBeforeDot}{ext}"))
                    {
                        File.Move($"{starBeforeDot}{ext}", $"{pathBeforeDot}{ext}");
                    }
                }
                OutputMetadataTracker.RemoveMetadataFor(path);
                OutputMetadataTracker.RemoveMetadataFor(starPath);
                return new JObject() { ["new_state"] = false };
            }
            Logs.Warning($"User {session.User.UserID} tried to star image path '{origPath}' which maps to '{path}', but cannot as the image does not exist.");
            return new JObject() { ["error"] = "That file does not exist, cannot star." };
        }
        if (File.Exists(starPath))
        {
            Logs.Debug($"User {session.User.UserID} un-starred '{path}'");
            File.Delete(starPath);
            foreach (string ext in DeletableFileExtensions)
            {
                if (File.Exists($"{starBeforeDot}{ext}"))
                {
                    File.Delete($"{starBeforeDot}{ext}");
                }
            }
            OutputMetadataTracker.RemoveMetadataFor(path);
            OutputMetadataTracker.RemoveMetadataFor(starPath);
            return new JObject() { ["new_state"] = false };
        }
        else
        {
            Logs.Debug($"User {session.User.UserID} starred '{path}'");
            Directory.CreateDirectory(Path.GetDirectoryName(starPath));
            File.Copy(path, starPath);
            foreach (string ext in DeletableFileExtensions)
            {
                if (File.Exists($"{pathBeforeDot}{ext}"))
                {
                    File.Copy($"{pathBeforeDot}{ext}", $"{starBeforeDot}{ext}");
                }
            }
            OutputMetadataTracker.RemoveMetadataFor(path);
            OutputMetadataTracker.RemoveMetadataFor(starPath);
            return new JObject() { ["new_state"] = true };
        }
    }

    public static SemaphoreSlim RefreshSemaphore = new(1, 1);

    public static long LastRefreshed = Environment.TickCount64;

    [API.APIDescription("Trigger a refresh of the server's data, returning parameter data. Requires permission 'control_model_refresh' to actually take effect, otherwise just pulls latest data.",
        """
            // see `ListT2IParams` for details
            "list": [...],
            "groups": [...],
            "models": [...],
            "wildcards": [...],
            "param_edits": [...]
        """)]
    public static async Task<JObject> TriggerRefresh(Session session,
        [API.APIParameter("If true, fully refresh everything. If false, just grabs the list of current available parameters (waiting for any pending refreshes first).")] bool strong = true,
        [API.APIParameter("Optional type of data to refresh. If unspecified, runs a general refresh. Valid options: ['wildcards']")] string refreshType = null)
    {
        Logs.Verbose($"User {session.User.UserID} triggered a {(strong ? "strong" : "weak")} data refresh");
        bool botherToRun = strong && RefreshSemaphore.CurrentCount > 0; // no need to run twice at once
        if (botherToRun && Environment.TickCount64 - LastRefreshed < 10000)
        {
            Logs.Debug($"User {session.User.UserID} requested weak refresh within 10 seconds of last refresh, ignoring as redundant.");
            botherToRun = false;
        }
        if (!session.User.HasPermission(Permissions.ControlModelRefresh))
        {
            Logs.Debug($"User {session.User.UserID} requested refresh, but will not perform actual refresh as they lack permission.");
            botherToRun = false;
        }
        try
        {
            await RefreshSemaphore.WaitAsync(Program.GlobalProgramCancel);
            if (botherToRun)
            {
                using ManyReadOneWriteLock.WriteClaim claim = Program.RefreshLock.LockWrite();
                if (string.IsNullOrWhiteSpace(refreshType))
                {
                    Program.ModelRefreshEvent?.Invoke();
                    LastRefreshed = Environment.TickCount64;
                }
                else if (refreshType == "wildcards")
                {
                    WildcardsHelper.Refresh();
                }
                else
                {
                    Logs.Warning($"User {session.User.UserID} requested refresh type '{refreshType}' which is unrecognized, ignoring.");
                }
            }
        }
        finally
        {
            RefreshSemaphore.Release();
        }
        Logs.Debug($"Data refreshed!");
        return await ListT2IParams(session);
    }

    [API.APIDescription("Get a list of available T2I parameters.",
        """
        "list":
        [
            {
                "name": "Param Name Here",
                "id": "paramidhere",
                "description": "parameter description here",
                "type": "type", // text, integer, etc
                "subtype": "Stable-Diffusion", // can be null
                "default": "default value here",
                "min": 0,
                "max": 10,
                "view_max": 10,
                "step": 1,
                "values": ["value1", "value2"], // or null
                "examples": ["example1", "example2"], // or null
                "visible": true,
                "advanced": false,
                "feature_flag": "flagname", // or null
                "toggleable": true,
                "priority": 0,
                "group": "idhere", // or null
                "always_retain": false,
                "do_not_save": false,
                "do_not_preview": false,
                "view_type": "big", // dependent on type
                "extra_hidden": false
            }
        ],
        "groups":
        [
            {
                "name": "Group Name Here",
                "id": "groupidhere",
                "toggles": true,
                "open": false,
                "priority": 0,
                "description": "group description here",
                "advanced": false,
                "can_shrink": true,
                "parent": "idhere" // or null
            }
        ],
        "model_compat_classes":
        {
            "stable-diffusion-xl-v1": {"shortcode": "SDXL", ... },
            // etc
        },
        "model_classes":
        {
            "stable-diffusion-xl-v1-base": {"compat_class": "stable-diffusion-xl-v1", ... },
            // etc
        }
        "models":
        {
            "Stable-Diffusion": [["model1", "archid"], ["model2", "archid"]],
            "LoRA": [["model1", "archid"], ["model2", "archid"]],
            // etc
        },
        "wildcards": ["wildcard1", "wildcard2"],
        "param_edits": // can be null
        {
            // (This is interface-specific data)
        }
        """)]
    public static async Task<JObject> ListT2IParams(Session session)
    {
        JObject modelData = [];
        foreach (T2IModelHandler handler in Program.T2IModelSets.Values)
        {
            modelData[handler.ModelType] = new JArray(handler.ListModelsFor(session).OrderBy(m => m.Name).Select(m => new JArray(m.Name, m.ModelClass?.ID)).ToArray());
        }
        T2IParamType[] types = [.. T2IParamTypes.Types.Values.Where(p => p.Permission is null || session.User.HasPermission(p.Permission))];
        Dictionary<string, T2IParamGroup> groups = new(64);
        foreach (T2IParamType type in types)
        {
            T2IParamGroup group = type.Group;
            while (group is not null)
            {
                groups[group.ID] = group;
                group = group.Parent;
            }
        }
        JObject modelCompatClasses = [];
        foreach (T2IModelCompatClass clazz in T2IModelClassSorter.CompatClasses.Values)
        {
            modelCompatClasses[clazz.ID] = clazz.ToNetData();
        }
        JObject modelClasses = [];
        foreach (T2IModelClass clazz in T2IModelClassSorter.ModelClasses.Values)
        {
            modelClasses[clazz.ID] = clazz.ToNetData();
        }
        return new JObject()
        {
            ["list"] = new JArray(types.Select(v => v.ToNet(session)).ToList()),
            ["groups"] = new JArray(groups.Values.OrderBy(g => g.OrderPriority).Select(g => g.ToNet(session)).ToList()),
            ["models"] = modelData,
            ["model_compat_classes"] = modelCompatClasses,
            ["model_classes"] = modelClasses,
            ["wildcards"] = new JArray(WildcardsHelper.ListFiles),
            ["param_edits"] = string.IsNullOrWhiteSpace(session.User.Data.RawParamEdits) ? null : JObject.Parse(session.User.Data.RawParamEdits)
        };
    }
}
