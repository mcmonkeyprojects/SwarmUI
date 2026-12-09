# Obscure Model Support in SwarmUI

See [Model Support](/docs/Model%20Support.md) for general information about model support.

This doc tracks specifically the old, bad, unpopular, etc. models that are supported in SwarmUI but not relevant for most people to use.

| Model | Architecture | Year | Author | Scale | Censored? | Quality/Status |
| ----  | ---- | ---- | ---- | ---- | ---- | ---- |
[Stable Diffusion v1 and v2](#stable-diffusion-v1-and-v2) | unet | 2022 | Stability AI | 1B | No | Outdated |
[Stable Diffusion v1 Inpainting Models](#stable-diffusion-v1-inpainting-models) | unet | 2022 | RunwayML | 1B | No | Outdated |
[Segmind SSD 1B](#segmind-ssd-1b) | unet | 2023 | Segmind | 1B | Partial | Outdated |
[Stable Cascade](#stable-cascade) | unet cascade | 2024 | Stability AI | 5B | Partial | Outdated |
[PixArt Sigma](#pixart-sigma) | DiT | 2024 | PixArt | 1B | ? | Outdated |
[AuraFlow](#auraflow) | MMDiT | 2024 | Fal.AI | 6B | Yes | Outdated |
[Nvidia Sana](#nvidia-sana) | DiT | 2024 | NVIDIA | 1.6B | No | Just Bad |
[Nvidia Cosmos Predict2](#cosmos-predict2) | DiT | 2025 | NVIDIA | 2B/14B | Partial | Just Bad |
[HiDream i1](#hidream-i1) | MMDiT | 2025 | HiDream AI (Vivago) | 17B | Minimal | Good Quality, lost community attention |
[OmniGen 2](#omnigen-2) | MLLM | 2025 | VectorSpaceLab | 7B | No | Decent Quality, quickly outclassed |
[Chroma Radiance](#chroma-radiance) | Pixel MMDiT | 2025 | Lodestone Rock | 8.9B  | No | Recent, Bad Quality (WIP, abandoned) |
[Lumina 2.0](#lumina-2) | NextDiT | 2025 | Alpha-VLLM | 2.6B | Partial | Passable Quality, but outclassed |
[Kandinsky 5](#kandinsky-5-image) | DiT | 2025 | Kandinsky Lab | 6B | No | Decent Quality, but outclassed |
[Ovis](#ovis) | MMDiT | 2025 | AIDC-AI (Alibaba) | 7B | No | Passable quality, but outclassed on launch |
[LongCat-Image](#longcat-image) | MMDiT | 2025 | LongCat | 6B | No | Passable quality, but outclassed on launch |
[Zeta Chroma](#zeta-chroma) | Pixel S3-DiT | 2026 | Lodestone Rock | 6B | No | Interesting concept (WIP, abandoned) |
[PixelDiT](#pixeldit) | Pixel DiT | 2026 | NVIDIA | 1.3B | Minimal | Fast, pixel-space, but very bad relative quality on launch |
[MageFlow](#mageflow) | MMDiT | 2026 | Microsoft | 4B | No | Very bad quality compared to contemporary models |
[ERNIE](#ernie) | DiT | 2026 | Baidu | 8B | Minimal | Intelligent, good quality, fast, outclassed quickly |
[Lens](#lens) | MMDiT | 2026 | Microsoft | 4B | Minimal | Lightweight, eh quality |
[SenseNova-U1](#sensenova) | "Pixel UiT" | 2026 | SenseNova | 8B | Minimal | Modern, very intelligent but bad details |
[Boogu](#boogu) | MMDiT | 2026 | Boogu | 10B | Minimal | Fast, decent quality but outclassed on launch |
[Fibo 2](#bria-fibo-2) | DiT | 2026 | Bria | 8B | Minimal | Meh quality, outclassed on launch |

Obscure video models are tracked at the [Video Models heading](#video-models)

# Stable Diffusion v1 and v2

![img](/docs/images/models/sd15.jpg)
*(Above image is SDv1.5)*

SDv1/SDv2 models work exactly as normal. Even legacy (pre-[ModelSpec](<https://github.com/Stability-AI/ModelSpec>) models are supported).

### Stable Diffusion v1 Inpainting Models

SDv1 inpaint models (RunwayML) are supported, but will work best if you manually edit the Architecture ID to be `stable-diffusion-v1/inpaint`.

Under `Init Image` param group, checkmark `Use Inpainting Encode`.

# SegMind SSD-1B

SegMind SSD-1B models work the same as SD models.

# Stable Cascade

![img](/docs/images/models/cascade.jpg)

Stable Cascade is supported if you use the "ComfyUI Format" models (aka "All In One") <https://huggingface.co/stabilityai/stable-cascade/tree/main/comfyui_checkpoints> that come as a pair of `stage_b` and `stage_c` models.

You must keep the two in the same folder, named the same with the only difference being `stage_b` vs `stage_c` in the filename.

Either model can be selected in the UI to use them, it will automatically use both.

# PixArt Sigma

![img](/docs/images/models/pixart-sigma-xl-2.jpg)
*(above image is PixArt Sigma XL 2 1024 MS)*

The [PixArt Sigma MS models](<https://huggingface.co/PixArt-alpha/PixArt-Sigma/tree/main>) are supported in Swarm with a few setup steps.

These steps are not friendly to beginners (if PixArt gains popularity, likely more direct/automated/native support will be added), but advanced users can follow:

- After downloading the model, run Swarm's **Utilities** -> **Pickle To Safetensors** -> `Convert Models`. You need a safetensors models for Swarm to accurately identify model type.
    - Or download a preconverted copy, like this one: <https://huggingface.co/HDiffusion/Pixart-Sigma-Safetensors>
- After you have a safetensors model, find it in the Models tab and click the menu button on the model and select "`Edit Metadata`"
    - From the `Architecture` dropdown, select `PixArtMS Sigma XL 2` for 1024 or lower models, or `XL 2 (2K)` for the 2k
    - In the `Standard Resolution` box, enter `1024x1024` for 1024 or `512x512` for the 512, or `2048x2048` for the 2k
- The first time you run a PixArt model, it will prompt you to install [Extra Models by City96](https://github.com/city96/ComfyUI_ExtraModels). You must accept this for PixArt models to work.
- Make sure in **User Settings**, you have a `DefaultSDXLVae` selected. If not, Swarm will autodownload a valid SDXL VAE.
- Swarm will autodownload T5XXL-EncoderOnly for you on first run (same as SD3-Medium T5-Only mode)
- You can now use the model as easily as any other model. Some feature compatibility features might arise.

# AuraFlow

![img](/docs/images/models/auraflow-02.jpg)
*(above image is AuraFlow v0.2)*

- [Fal.ai's AuraFlow v0.1](https://huggingface.co/fal/AuraFlow/tree/main) and [v0.2](https://huggingface.co/fal/AuraFlow-v0.2) and v0.3 are supported in Swarm, but you must manually select architecture to use it.
- The model used "Pile T5-XXL" as it's text encoder.
- The model used the SDXL VAE as its VAE.
- This model group was quickly forgotten by the community due to quality issues, but came back into popular attention much later via community finetune "Pony v7".
    - Pony wants to be in the `diffusion_models` folder, but regular AuraFlow goes in `Stable-Diffusion` folder
- Parameters and usage is the same as any other normal model.
    - CFG recommended around 3.5 or 4.
    - Pony v7 allows higher resolutions than base AuraFlow normally targets.

# NVIDIA Sana

![img](/docs/images/models/sana-1600m.jpg)
*(above image is Nvidia Sana 1600M 1024)*

The [Nvidia Sana models](<https://huggingface.co/Efficient-Large-Model/Sana_1600M_1024px>) are supported in Swarm with a few setup steps.

These steps are not friendly to beginners (if Sana gains popularity, likely more direct/automated/native support will be added), but advanced users can follow:

- Recommended: use the [preconverted Sana model](<https://huggingface.co/mcmonkey/sana-models/blob/main/Sana_1600M_1024px.safetensors>)
- Otherwise, if you use the original 'pth' version, after downloading the model, run Swarm's **Utilities** -> **Pickle To Safetensors** -> `Convert Models`. You need a safetensors models for Swarm to accurately identify model type.
- The first time you run a Sana model, it will prompt you to install [Extra Models by City96](<https://github.com/city96/ComfyUI_ExtraModels>). You must accept this for Sana models to work.
- You may need to manually install pip packages: `python -s -m pip install -U transformers`, possibly also `bitsandbytes`
- Swarm will autodownload the Sana DCAE VAE for you on the first run.
- The text encoder, Gemma 2B, will also be autodownloaded (in this case by the backing comfy nodes)
- You can now use the model as easily as any other model. Some feature compatibility features might arise.
- Only Sana 1600M 1024 has been validated currently
- use a CFG around 4

# Cosmos Predict2

![img](/docs/images/models/cosmos-predict2-14b.jpg)

*(Nvidia Cosmos Predict2 14B Text2Image)*

- Nvidia Cosmos Predict2 Text2Image models are natively supported in SwarmUI.
    - Do not recommend, generally just worse than other contemporary models.
    - There is a 2B and a 14B variant.
        - 2B: <https://huggingface.co/Comfy-Org/Cosmos_Predict2_repackaged/blob/main/cosmos_predict2_2B_t2i.safetensors>
        - 14B: <https://huggingface.co/Comfy-Org/Cosmos_Predict2_repackaged/blob/main/cosmos_predict2_14B_t2i.safetensors>
        - 14B GGUFs here <https://huggingface.co/city96/Cosmos-Predict2-14B-Text2Image-gguf/tree/main>
    - **Resolution:** ? 1024-ish.
    - **CFG and Steps:** Default recommends CFG=4 and Steps=35
    - **Performance:** Oddly slower than similar sized models by a fair margin. It does not make up for this in quality.
    - The text encoder is old T5-XXL v1, not the same T5-XXL used by other models.
        - It will be automatically downloaded.
    - The VAE is the Wan VAE, and will be automatically downloaded.

# HiDream-i1

![img](/docs/images/models/hidream-i1-dev.jpg)
*(Generated with HiDream-i1 Dev, CFG=1, Steps=20, SigmaShift=3)*

- HiDream-i1 Models are supported in SwarmUI.
    - You can pick Full, Dev, or Fast variant. Most users should prefer Dev or Fast.
        - **Full:** Uses standard CFG and step counts, no distillation or other tricks. Slowest option, theoretically smartest model (in practice visual quality is poor, but prompt understanding is strong)
        - **Dev:** Uses CFG=1 distillation but standard step counts, akin to Flux-Dev. Best middle ground option.
        - **Fast:** Uses CFG=1 and low step count distillation, akin to Flux-Schnell. Best for speed focus, at cost of quality.
    - The models are 17B, which is massive, so you'll likely prefer a quantized version.
        - Dev model gguf quant: <https://huggingface.co/city96/HiDream-I1-Dev-gguf/tree/main>
        - Full model gguf quant: <https://huggingface.co/city96/HiDream-I1-Full-gguf/tree/main>
        - `Q6_K` is best accuracy on high VRAM, but `Q4_K_S` cuts VRAM requirements while still being very close to original quality, other variants shouldn't be used normally
        - Comfy Org's fp8 and fat bf16 versions: <https://huggingface.co/Comfy-Org/HiDream-I1_ComfyUI/tree/main/split_files/diffusion_models>
        - Goes in `(Swarm)/Models/diffusion_models`
        - All models share the same architecture identifiers. Make sure to configure parameters appropriately for the specific variant you're using (CFG and Steps).
    - There's also "Edit", a version that does ip2p style editing (give an init image, set creativity to 1, and prompt it with a change request, eg "draw a mustache on her")
        - BF16 raw fat file here <https://huggingface.co/Comfy-Org/HiDream-I1_ComfyUI/blob/main/split_files/diffusion_models/hidream_e1_full_bf16.safetensors>
        - This model class cannot be automatically detected, and so you must manually click the `☰` hamburger menu on a model, then `Edit Metadata`, and set the `Architecture:` field to `HiDream i1 Edit`, otherwise it will not use the input image properly
        - Also set `Resolution:` to `768x768`, the Edit model misbehaves at high res
    - HiDream uses the Flux VAE, it will be autodownloaded for you if not already present
    - HiDream uses a quad-textencoder of Long-CLIP L, Long-CLIP G, T5-XXL, and LLaMA-3.1-8B (this is unhinged I'm so sorry for your RAM size)
        - These will be autodownloaded for you if not already present
    - LoRAs cross-apply between the three variants, but best alignment between dev/fast, full tends to be more different
- Parameters:
    - **CFG Scale:** HiDream Full uses standard standard CFG ranges (eg 6), HiDream Dev and Fast use CFG=1
    - **Steps:** HiDream Dev uses standard step counts (eg 20), HiDream Fast can use low counts (eg 8). HiDream Full requires higher than normal step counts (at least 30, maybe 50) for clean results.
        - Official recommendation from HiDream team is: Full=50, Dev=28, Fast=16.
    - **Sampler and Scheduler:** Standard samplers/schedulers work. Defaults to `Euler` and `Normal`
        - The dev model is more open to weirder samplers like `LCM` and official recommendation for Full is UniPC, but these are not needed
    - **Sigma Shift:** Sigma shift defaults to 3 and does not need to be modified.
        - Officially, HiDream Full and Fast recommend Shift of 3, but for Dev they recommend 6. That 6 on dev seems to look worse though, so I don't recommend it.

# OmniGen 2

- [OmniGen 2](<https://github.com/VectorSpaceLab/OmniGen2>) is natively partially supported in SwarmUI.
    - It is technically an LLM, and the LLM features are not supported, only the direct raw image features.
- Download the model here <https://huggingface.co/Comfy-Org/Omnigen2_ComfyUI_repackaged/blob/main/split_files/diffusion_models/omnigen2_fp16.safetensors>
        - Save it to `diffusion_models`
    - The text encoder is Qwen 2.5 VL 3B (LLM), and will be automatically downloaded.
    - The VAE is the Flux VAE, and will be automatically downloaded.
    - Add images to the prompt box to use them as input images for the model. If no input images are given, but you have an Init Image, that will be used as the input image.
    - **CFG:** Usual CFG rules, around 5 to 7 is a good baseline
        - The reference workflows for comfy used dual-CFG guidance, IP2P style. If you want to do this, you can use advanced param `IP2P CFG 2` to control the secondary CFG, defaults to 2, and set regular CFG to around 5.
    - **Steps:** normal ~20
    - **Resolution:** Normal 1024x1024-ish.
    - **Performance:** Pretty terribly slow. Incompatible with fp8, incompatible with sage attention.
    - **Prompts:** their demo page has some prompt tips and examples <https://huggingface.co/spaces/OmniGen2/OmniGen2>

# Chroma Radiance

- Chroma Radiance is a pixel-space model derived from Flux, and is supported in SwarmUI
    - It is a work in progress, expect quality to be limited for now
    - Download here [lodestones/Chroma1-Radiance](<https://huggingface.co/lodestones/Chroma1-Radiance/tree/main>)
        - Model files goes in `diffusion_models`
    - It does not use a VAE
- **Parameters**
    - **CFG Scale:** around `3.5`
    - **Sampler:** Defaults to regular `Euler`
    - **Scheduler:** Defaults to `Beta`
    - **Steps:** Normal step counts work, higher is recommended to reduce quality issues
    - **Sigma Shift:** Defaults to `1`. Set to `0` to explicitly remove shift and use the underlying comfy default behavior.
    - **Prompt:** Long and detailed prompts are recommended.
    - **Negative Prompt:** Due to the model's experimental early train status, a good negative prompt is essential.
        - Official example: `This low quality greyscale unfinished sketch is inaccurate and flawed. The image is very blurred and lacks detail with excessive chromatic aberrations and artifacts. The image is overly saturated with excessive bloom. It has a toony aesthetic with bold outlines and flat colors.`

# Lumina 2

![img](/docs/images/models/lumina-2.png)
*(Generated with the `highest degree of image-text alignment` preprompt, CFG=4, SigmaShift=6, Steps=20)*

- Lumina 2 is an image diffusion transformer model, similar in structure to SD3/Flux/etc. rectified flow DiTs, with an LLM (Gemma 2 2B) as its input handler.
- It is a 2.6B model, similar size to SDXL or SD3.5M, much smaller than Flux or SD3.5L
- You can download the Comfy Org repackaged version of the model for use in SwarmUI here: <https://huggingface.co/Comfy-Org/Lumina_Image_2.0_Repackaged/blob/main/all_in_one/lumina_2.safetensors>
    - Or the `diffusion_models` variant <https://huggingface.co/Comfy-Org/Lumina_Image_2.0_Repackaged/blob/main/split_files/diffusion_models/lumina_2_model_bf16.safetensors> (this version will by default load in fp8, and run a bit faster on 40xx cards)
- Because of the LLM input, you have to prompt it like an LLM.
    - This means `a cat` yields terrible results, instead give it: `You are an assistant designed to generate superior images with the superior degree of image-text alignment based on textual prompts or user prompts. <Prompt Start> a cat` to get good results
    - Lumina's published reference list of prompt prefixes from [source code](https://github.com/Alpha-VLLM/Lumina-Image-2.0/blob/main/sample.py#L246):
        - `You are an assistant designed to generate high-quality images with the highest degree of image-text alignment based on textual prompts. <Prompt Start> `
        - `You are an assistant designed to generate high-quality images based on user prompts. <Prompt Start> `
        - `You are an assistant designed to generate high-quality images with highest degree of aesthetics based on user prompts. <Prompt Start> `
        - `You are an assistant designed to generate superior images with the superior degree of image-text alignment based on textual prompts or user prompts. <Prompt Start> `
        - `You are an assistant designed to generate four high-quality images with highest degree of aesthetics arranged in 2x2 grids based on user prompts. <Prompt Start> `
        - You can absolutely make up your own though.
        - For longer prompts the prefix becomes less needed.
- The model uses the Flux.1 VAE
- **Parameters:**
    - **CFG**: 4 is their base recommendation
    - **Sigma Shift:** The default is `6` per Lumina reference script, Comfy recommends `3` for use with lower step counts, so you can safely mess with this parameter if you want to. 6 seems to be generally better for structure, while 3 is better for fine details by sacrificing structure, but may have unwanted artifacts. Raising step count reduces some artifacts.
    - **Steps:** The usual 20 steps is fine, but reference Lumina script uses 250(?!) by default (it has a weird sampler that is akin to Euler at 36 steps actually supposedly?)
        - Quick initial testing shows that raising steps high doesn't work any particularly different on this model than others, but the model at SigmaShift=6 produces some noise artifacts at regular 20 steps, raising closer to 40 cuts those out.
    - **Renorm CFG:** Lumina 2 reference code sets a new advanced parameter `Renorm CFG` to 1. This is available in Swarm under `Advanced Sampling`.
        - The practical difference is subjective and hard to predict, but enabling it seems to tend towards more fine detail


# Kandinsky 5 Image

- Kandinsky 5 Image Lite is supported in SwarmUI
    - Also the video models, docs [in the video model support doc](/docs/Video%20Model%20Support.md#kandinsky-5)
- There are multiple variants, pick one to download from here: [kandinskylab/kandinsky-50-image-lite](<https://huggingface.co/collections/kandinskylab/kandinsky-50-image-lite>)
- **Parameters:**
    - **CFG Scale:** regular CFG such as `5` works.
    - **Steps:** Regular 20+ steps.
    - **Resolution:** Side length 1024.

# Ovis

- [Ovis](<https://huggingface.co/AIDC-AI/Ovis-Image-7B>) is supported in SwarmUI.
    - It is a 7B-scale MMDiT image model from Alibaba's AIDC-AI, with image quality roughly a bit above base SDXL and a focus on strong text understanding.
- Download the model from [Comfy-Org/Ovis-Image](<https://huggingface.co/Comfy-Org/Ovis-Image/blob/main/split_files/diffusion_models/ovis_image_bf16.safetensors>)
    - Save in `diffusion_models`
- Uses the Flux.1 VAE
- **Parameters:**
    - **Prompt:** Supports general prompting in any format just fine. Speaks English and Chinese.
    - **Sampler:** Default is fine (`Euler`)
    - **Scheduler:** Default works, but `Beta` may be better
    - **CFG Scale:** Normal CFG ranges, `5` is the official recommendation
    - **Steps:** Normal step counts (eg `20`), but they recommend `50`
    - **Resolution:** Side length `1024`. Quickly breaks above that.

# LongCat-Image

- [LongCat-Image](<https://huggingface.co/meituan-longcat/LongCat-Image>) is supported in SwarmUI.
    - It is a 6B-scale MMDiT image model, with image quality roughly a bit above base SDXL and a fairly strong text understanding.
- Download the model from [Comfy-Org/LongCat-Image](<https://huggingface.co/Comfy-Org/LongCat-Image/blob/main/split_files/diffusion_models/longcat_image_bf16.safetensors>)
    - Save in `diffusion_models`
- Uses the Flux.1 VAE
- **Parameters:**
    - **Prompt:** Supports general prompting in any format just fine. Speaks English and Chinese.
    - **Sampler:** Default is fine (`Euler`)
    - **Scheduler:** Default works, but `Beta` may be better
    - **CFG Scale:** Normal CFG ranges, `4` is the official recommendation
    - **Steps:** Normal step counts (eg `20`)
    - **Resolution:** Side length `1024` is default, but works with custom sizes freely

# Zeta Chroma

- [Zeta Chroma](<https://huggingface.co/lodestones/Zeta-Chroma>) is supported in SwarmUI.
    - It is a pixel-space variant of Z-Image by the Chroma team, similar to what Chroma Radiance is to regular Chroma.
    - Still under active development, results are pretty poor at the moment. Like Chroma, likely to improve as new versions are released. Z-Image LORAs will not work on it.
- Download the model from [lodestones/Zeta-Chroma](<https://huggingface.co/lodestones/Zeta-Chroma/tree/main>)
    - Save model files in `diffusion_models`
    - It does not use a VAE
- **Parameters**
    - **CFG Scale:** Normal CFG ranges (eg `4` or `7`)
    - **Steps:** Normal step counts (eg `20`), higher values may help compensate for the early pretrain
    - **Sampler:** Default is fine (`Euler`)
    - **Scheduler:** Default is fine
    - **Resolution:** Side length `1024` is the standard, broadly supports the same range as regular Z-Image (roughly 512 to 2048)

# PixelDiT

- NVIDIA's [PixelDiT](<https://huggingface.co/Comfy-Org/PixelDiT>) is supported in SwarmUI!
- The smaller FP8 model can be downloaded here: [Comfy-Org/PixelDiT - fp8](<https://huggingface.co/Comfy-Org/PixelDiT/resolve/main/diffusion_models/pixeldit_1300m_1024px_mxfp8.safetensors>)
    - Or fat BF16 version: [Comfy-Org/PixelDiT - bf16](<https://huggingface.co/Comfy-Org/PixelDiT/resolve/main/diffusion_models/pixeldit_1300m_1024px_bf16.safetensors>)
    - Save in `diffusion_models`
    - Released as a pair with PiD (Pixel Decoder), which is a separate pixel decode/upscale model. See [Features/Upscaling: PiD](/docs/Features/Upscaling.md#pixel-decoder-pid) for more info.
- It does not use a VAE
- Uses the Gemma 2 2B text encoder, will be downloaded and handled automatically
- **Parameters:**
    - **Sampler:** Default is fine.
    - **Scheduler:** Default is fine.
    - **CFG Scale:** `4` is recommended.
    - **Steps:** `30` is recommended.
    - **Resolution:** Side length `1024` is the standard.

# MageFlow

Microsoft's [Mage Flow](https://huggingface.co/microsoft/Mage-Flow) is supported in SwarmUI
    - It is poor quality compared to contemporary models, and can pretty much just be ignored.
- Downloads are here: [Comfy-Org/Mage-Flow](<https://huggingface.co/Comfy-Org/Mage-Flow/tree/main/diffusion_models>)
    - There is a base, turbo, edit, and edit turbo variant
    - Base does text2image, edit is for editing images, and turbo are fast slow-step cfg-1 turbo variants
- **Parameters:**
    - **Sampler:** Default is fine.
    - **Scheduler:** Default is fine.
    - **CFG Scale:** Usual (`5`-ish) for base, `1` for Turbo
    - **Steps:** Usual (`20`-ish) for base, `4` for Turbo
    - **Resolution:** Any side-length from 512 to 2048 works, defaults to `1024`.

# ERNIE

![img](/docs/images/models/ernie.jpg)

*(ERNIE Base, Steps=20, CFG=4)*

- Baidu's [ERNIE Image](<https://huggingface.co/baidu/ERNIE-Image>) is supported in SwarmUI!
- It is an 8B model, with both a strong base and an official turbo designed to run extremely fast while competing at the top level of image models
    - The "Turbo" model (in fat BF16) can be downloaded here [Comfy-Org/ERNIE-Image - turbo](<https://huggingface.co/Comfy-Org/ERNIE-Image/resolve/main/diffusion_models/ernie-image-turbo.safetensors>)
    - Or the base version (in fat BF16) [Comfy-Org/ERNIE-Image - base](<https://huggingface.co/Comfy-Org/ERNIE-Image/resolve/main/diffusion_models/ernie-image.safetensors>)
    - FP8 links pending
    - Save in `diffusion_models`
- Uses the Flux.2 VAE, will be downloaded and handled automatically
- Uses the Ministral 3 3b text encoder, will be downloaded and handled automatically
- **Parameters:**
    - **Prompt:** Supports general prompting in any format just fine. Speaks English and Chinese deeply.
    - **Sampler:** Default is fine.
    - **Scheduler:** Default is fine.
    - **CFG Scale:** For Turbo, `1`, for base normal CFG ranges (around `4`)
    - **Steps:** For Turbo `8` is recommended. For Base, 20+ steps as normal.
    - **Resolution:** Side length `1024` is the standard.
        - Down to 512 works still, up to 1536 is fine.
        - Out of range doesn't corrupt immediately but will fail at composition.
        - Prefers aspects from square to 16:9, gets funny in 21:9

# Lens

![img](/docs/images/models/lens.jpg)

*(Lens Turbo fp8, Steps=8, CFG=1, SideLength=1440)*

- Microsoft's [Lens](<https://huggingface.co/microsoft/Lens>) is supported in SwarmUI!
- It is a 4B model (Officially listed as 3.8B), with a base model and an official turbo distill designed to run fast.
    - The raw base model (FP8) can be downloaded here: [Comfy-Org/Lens](<https://huggingface.co/Comfy-Org/Lens/resolve/main/diffusion_models/lens_mxfp8.safetensors>)
    - The Turbo model (FP8) can be downloaded here: [Comfy-Org/Lens - Turbo](<https://huggingface.co/Comfy-Org/Lens/resolve/main/diffusion_models/lens_turbo_mxfp8.safetensors>)
    - Or fat BF16 versions [Comfy-Org/Lens - base bf16](<https://huggingface.co/Comfy-Org/Lens/resolve/main/diffusion_models/lens_bf16.safetensors>) [Comfy-Org/Lens - turbo bf16](<https://huggingface.co/Comfy-Org/Lens/resolve/main/diffusion_models/lens_turbo_bf16.safetensors>)
    - Save in `diffusion_models`
- Uses the Flux.2 VAE, will be downloaded and handled automatically
- Uses the GPT-OSS 20B text encoder, will be downloaded and handled automatically
- **Parameters:**
    - **Sampler:** Default is fine.
    - **Scheduler:** Default is fine.
    - **CFG Scale:** For Turbo, `1`, for base normal CFG ranges (around `5`)
    - **Steps:** For Turbo, `4` is recommended, `8` works well. For Base, `20` as normal.
    - **Resolution:** Side length `1440` is the official default, but 1024 is a reasonable option. It retains coherence down to about 512 and up to about 2048.

# SenseNova

- [SenseNova](<https://huggingface.co/sensenova/SenseNova-U1-8B-MoT>) is supported in SwarmUI! It is a derivative of HiDream-O1.
- Download int8 version here [jtreminio/SenseNova-int8: Regular](<https://huggingface.co/jtreminio/SenseNova-U1.5-8B-MoT-int8_convrot/blob/main/SenseNova-U1.5-8B-MoT-int8_convrot.safetensors>)
    - Or the SFT version here [jtreminio/SenseNova-int8: SFT](<https://huggingface.co/jtreminio/SenseNova-U1.5-8B-MoT-int8_convrot/blob/main/SenseNova-U1.5-8B-MoT-SFT-T8-int8_convrot.safetensors>)
    - Guidance on differences between the two unclear. Non-SFT may be better?
    - Save in `Stable-Diffusion`
- It has no VAE, but has in-middle dedicated large patch scaling to compensate
- Its text encoding is similarly native-integrated
- **Parameters:**
    - Broadly, see the HiDream-O1 usage info
    - **CFG Scale:** normal CFG ranges (around `5`)
    - **Steps:** Normal ranges (around `20`)
    - **Sigma Shift:** Default is `3`, but higher values such as `7` can help recover detail quality
    - **Resolution:** Side length `2048` is the model's standard, but a wide range works well.
        - Because of the aggressive patch scaling, 2048 on this model looks more like 1024 on most other models. 1024 on this model looks noticeably worse. Going above 2048 will have some color distortion.

# Boogu

![img](/docs/images/models2/boogu.jpg)

- [Boogu](<https://huggingface.co/Boogu>) is supported in SwarmUI!
- It is a 10B model, derived from OmniGen, that comes in three separate variants - **Base**, **Edit**, and **Turbo**:
    - **Base**: [Comfy-Org/Boogu-Image - Base FP8](<https://huggingface.co/Comfy-Org/Boogu-Image/resolve/main/diffusion_models/boogu_image_base_fp8_scaled.safetensors>)
    - **Turbo** - very fast, low step counts: [Comfy-Org/Boogu-Image - Turbo FP8](<https://huggingface.co/Comfy-Org/Boogu-Image/resolve/main/diffusion_models/boogu_image_turbo_fp8_scaled.safetensors>)
        - Or the NVFP4 (6 gigs) here: [Comfy-Org/Boogu-Image - Turbo nvfp4](<https://huggingface.co/Comfy-Org/Boogu-Image/resolve/main/diffusion_models/boogu_image_turbo_nvfp4.safetensors>)
    - **Edit** - image editing, takes a prompt image as a reference: [Comfy-Org/Boogu-Image - Edit FP8](<https://huggingface.co/Comfy-Org/Boogu-Image/resolve/main/diffusion_models/boogu_image_edit_fp8_scaled.safetensors>)
        - Or the NVFP4 (6 gigs) here: [Comfy-Org/Boogu-Image - Edit nvfp4](<https://huggingface.co/Comfy-Org/Boogu-Image/resolve/main/diffusion_models/boogu_image_edit_nvfp4.safetensors>)
    - **Edit Turbo** - image editing, takes a prompt image as a reference, turbo step/cfg handling: [Comfy-Org/Boogu-Image - Edit Turbo int8](<https://huggingface.co/Comfy-Org/Boogu-Image/blob/main/diffusion_models/boogu_image_edit_turbo_int8_convrot.safetensors>)
- Uses the Flux.1 VAE and a Qwen3-VL8B text encoder, both downloaded and handled automatically.
- For editing, use the `Edit` model and give it a prompt image - SwarmUI automatically wires it in as the reference.
- **Parameters:** recommendations differ between the Base, Edit, and Turbo models:
    - **Sampler:** For Turbo, use LCM, otherwise default is fine, DPM++ 2M is recommended as a bit better than Euler for these models.
    - **Scheduler:** For Turbo, use SGM Uniform, otherwise default is fine.
    - **CFG Scale:** For Turbo, `1`, otherwise normal CFG ranges (around `4`).
    - **Steps:** For Turbo, `4` is recommended, otherwise `20` as normal.
    - **Resolution:** Side length `1024` is the default.
    - **Sigma Shift:** Default is `3.16`.

# Bria Fibo 2

![img](/docs/images/models2/fibo2.jpg)

- [Fibo 2](<https://huggingface.co/briaai/Fibo-2.0-dev>) is supported in SwarmUI!
- It is an 8B model with a "dev" model and an Edit model
    - Download here [Comfy-Org/Fibo-2.0](<https://huggingface.co/Comfy-Org/Fibo-2.0/tree/main/diffusion_models>)
    - int8_convrot recommended
    - You can probably ignore dev and just grab the Edit, it does regular t2i fine
    - Save in `diffusion_models`
- The VAE (Flux 2) and Text Encoder (Qwen 3 VL 4B) will be automatically downloaded
- **Parameters:**
    - **Prompt:** This model was trained for very long JSON prompts.
        - It works without those, but the quality and understanding is poor.
    - **CFG Scale:** `1`
    - **Steps:** `8` or higher for dev, `4` for edit
    - **Resolution:** defaults to `1024` but can do anywhere from `256` to `1536` well, starts losing coherence above that but not unusuable

--------------------------------------------------------------------------

# Video Models

| Model | Year | Author | Scale | Type | Censored? | Quality/Status |
| ----  | ---- | ---- | ---- | ---- | ---- | ---- |
[Stable Video Diffusion](#stable-video-diffusion) | 2023 | Stability AI | 1B Unet | Image2Video | Yes | Outdated |
[Genmo Mochi 1](#genmo-mochi-1-text2video) | 2024 | Genmo | 10B DiT | Text2Video | ? | Outdated |
[Nvidia Cosmos](#nvidia-cosmos) | 2025 | NVIDIA | Various | Text/Image/Video 2Video | ? | Modern, very slow, poor quality |
[Kandinsky 5](#kandinsky-5) | 2025 | Kandinsky Lab | 2B, 19B | Text/Image 2Video | No | Modern, Decent Quality |

--------------------------------------------------------------------------

# Stable Video Diffusion

![svd11_out](https://github.com/user-attachments/assets/ebeb3419-2c96-4746-863c-85ae4bc250d6)

*(SVD XT 1.1, Generated using SDXL 1.0 Base as the Text2Image model)*

- SVD models are supported via the `Image To Video` parameter group. Like XL, video by default uses enhanced inference settings (better sampler and larger sigma value).
- The model has no native text2video, so do not select it as your main model.
- You can do image2video by using an Init Image and setting Creativity to 0.
- You can replicate text2video by just using a normal image model (eg SDXL) as the first-frame generator.
- This model was released after SDXL, but was built based on SDv2.

# Genmo Mochi 1 (Text2Video)

![mochi](https://github.com/user-attachments/assets/4d64443e-c46f-415d-8203-17f6aa0f4cc5)

- Genmo Mochi 1 is supported natively in SwarmUI as a Text-To-Video model.
- You can get either the all-in-one checkpoint <https://huggingface.co/Comfy-Org/mochi_preview_repackaged/tree/main/all_in_one>
    - save to `Stable-Diffusion` folder
- Or get the DiT only variant <https://huggingface.co/Comfy-Org/mochi_preview_repackaged/tree/main/split_files/diffusion_models> (FP8 Scaled option recommended)
    - save to `diffusion_models` folder
- The text encoder (T5-XXL) and VAE will be automatically downloaded
    - You can also set these manually if preferred
- When selected, the `Text To Video` parameter group will become visible
- Mochi is very GPU and memory intensive, especially the VAE
- Standard CFG values, eg `7`.
- The model is trained for 24 fps, and frame counts dynamic anywhere up to 200. Multiples of 6 plus 1 (7, 13, 19, 25, ...) are required due to the 6x temporal compression in the Mochi VAE. The input parameter will automatically round if you enter an invalid value.
- The VAE has a harsh memory requirement that may limit you from high duration videos.
    - To reduce VRAM impact and fit on most normal GPUs, set `VAE Tile Size` to `160` or `128`, and `VAE Tile Overlap` to `64` or `96`. There will be a slightly noticeable tiling pattern on the output, but not too bad at 160 and 96.
    - If you have a lot of VRAM (eg 4090) and want to max quality but can't quite fit the VAE without tiling, Tile Size 480 Overlap 32 will tile the VAE in just two chunks to cut the VAE VRAM usage significantly while retaining near perfect quality.

# NVIDIA Cosmos

![cosmos-7b](https://github.com/user-attachments/assets/d4e4047e-1706-4f61-b560-3fe6f70783c6)

*(Cosmos 7B Text2World)*

### Nvidia Cosmos Basic Install

- NVIDIA Cosmos Text2World and Video2World (image2video) has initial support in SwarmUI.
- Cosmos Autoregressive is not yet supported.
- You can download the models from here: <https://huggingface.co/mcmonkey/cosmos-1.0/tree/main>
    - pick 7B (small) or 14B (large) - 7B needs less memory/time, but has worse quality. 14B needs more but has better quality. Both will be very slow even on a 4090.
    - Text2World takes a prompt and generates a video (as a base model in Swarm), Video2World takes text+an image and generates a video (via the Image To Video param group in Swarm).
    - Save to `diffusion_models`
- The text encoder is old T5-XXL v1, not the same T5-XXL used by other models.
    - It will be automatically downloaded.
- The VAE will be automatically downloaded.

### Nvidia Cosmos Parameters

- **Prompt:** Cosmos responds poorly to standard prompts, as it was trained for very long LLM-generated prompts.
- **FPS:** The model is trained for 24 FPS, but supports any value in a range from 12 to 40.
- **Resolution:** The model is trained for 1280x704 but works at other resolutions, including 960x960 as base square res.
    - Cannot go below 704x704.
- **Frame Count:** The model is trained only for 121 frames. Some of the model variants work at lower frame counts with quality loss, but generally you're stuck at exactly 121.
- **CFG and Steps:** Nvidia default recommends CFG=7 and Steps=35
- **Performance:** The models are extremely slow. Expect over 10 minutes for a single video even on a 4090.

# Kandinsky 5

- Kandinsky 5 Video Lite and Video Pro are supported in SwarmUI!
    - Also the image models, docs [in the image model support doc](#kandinsky-5-image)
- They come in a variety of variants, you will have to pick what you want, or experimental with several.
    - Do you want "Lite" or "Pro"?
        - Lite is a 2B (very small) video model with a variety of distilled and other variants. Its quality is not quite on par with competitors like Wan 14B, but its small size makes it easier to run.
            - Files are here <https://huggingface.co/collections/kandinskylab/kandinsky-50-video-lite>
                - NoCFG or Distilled16Steps are the fastest variants, SFT is supposedly the best quality.
        - Pro is a 19B (very large) video model with only different quality tune variants.
            - Files are here <https://huggingface.co/collections/kandinskylab/kandinsky-50-video-pro>
                - You probably want the SFT 10s version.
- At time of writing, the current implementation has bugs, and some hacks are used to workaround them. Not all features work. What does work is kinda bad.
- **Parameters:**
    - These vary heavily based on model you choose.
    - **CFG Scale:** for regular models, regular CFG such as `5` works. For CFG-distill and step distill, use CFG of `1`.
    - **Steps:** For regular, 20 or higher is used. For Step Distill, 16 is the target. Going lower will work but with a severe quality hit.
    - **Resolution:** All video models primarily target a side length of 640. Higher resolutions can work, Pro handles 960x960 fine.

<br><br><br><br><br><br><br><br><br><br><br><br><br><br><br>
