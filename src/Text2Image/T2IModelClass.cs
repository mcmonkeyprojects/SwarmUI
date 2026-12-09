using Newtonsoft.Json.Linq;

namespace SwarmUI.Text2Image;

/// <summary>Represents a class of models (eg SDv1).</summary>
public record class T2IModelClass
{
    /// <summary>Standard resolution for this model class.</summary>
    public int StandardWidth, StandardHeight;

    /// <summary>ID of this model type.</summary>
    public string ID;

    /// <summary>A clean name for this model class.</summary>
    public string Name;

    /// <summary>URL to documentation for this model class, or null to use the compatibility class documentation.</summary>
    public string DocsUrl;

    /// <summary>An identifier for a compatibility-class this class falls within (eg all SDv1 classes have the same compat class).</summary>
    public T2IModelCompatClass CompatClass;

    /// <summary>Matcher, return true if the model x safetensors header is the given class, or false if not.</summary>
    public Func<T2IModel, JObject, bool> IsThisModelOfClass;

    /// <summary>If true, this model class represents a LoRA type. This bool is just a minor performance tweak.</summary>
    public bool IsLora;

    /// <summary>Get a networkable JObject for this model class.</summary>
    public JObject ToNetData()
    {
        return new JObject()
        {
            ["id"] = ID,
            ["name"] = Name,
            ["docs_url"] = DocsUrl ?? CompatClass?.DocsUrl,
            ["compat_class"] = CompatClass?.ID,
            ["standard_width"] = StandardWidth,
            ["standard_height"] = StandardHeight,
        };
    }
}

public record class T2IModelCompatClass
{
    /// <summary>ID of this model compat type.</summary>
    public string ID;

    /// <summary>A short label for this compat class, usually 4 letters long (but not always), used for quick previewing model types in UI.</summary>
    public string ShortCode;

    /// <summary>URL to documentation shared by models in this compatibility class, or null if unavailable.</summary>
    public string DocsUrl;

    /// <summary>If true, loras may target the text encoder. If false, they never do.</summary>
    public bool LorasTargetTextEnc = true;

    /// <summary>If true, this class group can input text and output video. May be over-broad.</summary>
    public bool IsText2Video = false;

    /// <summary>If true, this class group can input an image and output video. May be over-broad.</summary>
    public bool IsImage2Video = false;

    /// <summary>If true, this is a model that primarily operates on audio.</summary>
    public bool IsAudioModel = false;

    /// <summary>If true, this model samples video and audio together in a single joint AV latent.</summary>
    public bool HasJointAVLatents = false;

    /// <summary>If true, this model's image output may contain an alpha channel.</summary>
    public bool SupportsAlpha = false;

    /// <summary>What family of shared latent space this model works in.</summary>
    public T2IVAEFamily VaeFamily = null;

    /// <summary>The minimum valid multiplier for resolution that models of this family can handle.</summary>
    public int ResolutionPrecision = 16;

    /// <summary>If true, this family supports the legacy (A1111/Comfy) prompt syntax parser.</summary>
    public bool SupportLegacyPromptParser = false;

    /// <summary>JSON bounding box element format for this family, or null to use the generic format.</summary>
    public T2IBoundingBoxFormat BoundingBoxFormat;

    /// <summary>Get a networkable JObject for this compat class.</summary>
    public JObject ToNetData()
    {
        return new JObject()
        {
            ["id"] = ID,
            ["short_code"] = ShortCode,
            ["loras_target_text_enc"] = LorasTargetTextEnc,
            ["is_text2video"] = IsText2Video,
            ["is_image2video"] = IsImage2Video,
            ["is_audio_model"] = IsAudioModel,
            ["has_joint_av_latents"] = HasJointAVLatents,
            ["supports_alpha"] = SupportsAlpha,
            ["resolution_precision"] = ResolutionPrecision,
            ["vae_family"] = VaeFamily?.ID,
            ["support_legacy_prompt_parser"] = SupportLegacyPromptParser
        };
    }
}

public record class T2IVAEFamily
{
    /// <summary>ID of this model VAE family.</summary>
    public string ID;

    /// <summary>ID of the known-VAE file from common models.</summary>
    public string KnownVaeID;

    /// <summary>The ID of the relevant model compat class.</summary>
    public string CompatClassID;
}
