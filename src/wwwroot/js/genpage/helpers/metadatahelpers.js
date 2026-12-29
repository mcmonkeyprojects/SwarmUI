
function upvertAutoWebuiMetadataToSwarm(metadata) {
    let realData = {};
    // Auto webui has no "proper formal" syntax like JSON or anything,
    // just a mishmash of text, and there's no way to necessarily predict newlines/colons/etc,
    // so just make best effort to import based on some easy examples
    if (metadata.includes("\nNegative prompt: ")) {
        let parts = splitWithTail(metadata, "\nNegative prompt: ", 2);
        realData['prompt'] = parts[0];
        let subSplit = parts[1].split("\n", 2);
        realData['negativeprompt'] = subSplit[0];
        metadata = subSplit[1];
    }
    else {
        let lines = metadata.split('\n');
        realData['prompt'] = lines.slice(0, lines.length - 1).join('\n');
        metadata = lines[lines.length - 1];
    }
    let lines = metadata.split('\n');
    if (lines.length > 0) {
        let dataParts = lines[lines.length - 1].split(',').map(x => x.split(':').map(y => y.trim()));
        for (let part of dataParts) {
            if (part.length == 2) {
                let clean = cleanParamName(part[0]);
                if (rawGenParamTypesFromServer.find(x => x.id == clean)) {
                    realData[clean] = part[1];
                }
                else if (clean == "size") {
                    let sizeParts = part[1].split('x').map(x => parseInt(x));
                    if (sizeParts.length == 2) {
                        realData['width'] = sizeParts[0];
                        realData['height'] = sizeParts[1];
                    }
                }
                else if (clean == "scheduletype") {
                    realData["scheduler"] = part[1].toLowerCase();
                }
                else {
                    realData[part[0]] = part[1];
                }
            }
        }
    }
    return JSON.stringify({ 'sui_image_params': realData });
}

let fooocusMetadataMap = [
    ['Prompt', 'prompt'],
    ['Negative', 'negativeprompt'],
    ['cfg', 'cfgscale'],
    ['sampler_name', 'sampler'],
    ['base_model_name', 'model'],
    ['denoise', 'imageinitcreativity']
];

function remapMetadataKeys(metadata, keymap) {
    for (let pair of keymap) {
        if (pair[0] in metadata) {
            metadata[pair[1]] = metadata[pair[0]];
            delete metadata[pair[0]];
        }
    }
    for (let key in metadata) {
        if (metadata[key] == null) { // Why does Fooocus emit nulls?
            delete metadata[key];
        }
    }
    return metadata;
}

const imageMetadataKeys = ['parameters', 'Parameters', 'userComment', 'UserComment', 'model', 'Model', 'prompt', 'Prompt'];

function interpretMetadata(metadata) {
    if (Array.isArray(metadata)) {
        metadata = new Uint8Array(metadata);
    }
    if (metadata instanceof Uint8Array) {
        let prefix = metadata.slice(0, 8);
        let data = metadata.slice(8);
        let encodeType = new TextDecoder().decode(prefix);
        if (encodeType.startsWith('UNICODE')) {
            if (data[0] == 0 && data[1] != 0) { // This is slightly dirty detection, but it works at least for English text.
                metadata = decodeUtf16LE(data);
            }
            else {
                metadata = decodeUtf16(data);
            }
        }
        else {
            metadata = new TextDecoder().decode(data);
        }
    }
    if (metadata) {
        metadata = metadata.trim();
        if (metadata.startsWith('{')) {
            let json = null;
            try {
                json = JSON.parse(metadata);
            }
            catch (e) {
                console.error(`Error parsing metadata '${metadata}': ${e}`);
            }
            if (json && 'sui_image_params' in json) {
                // It's swarm, we're good
            }
            else if (json && "Prompt" in json) {
                // Fooocus
                json = remapMetadataKeys(json, fooocusMetadataMap);
                metadata = JSON.stringify({ 'sui_image_params': json });
            }
            else {
                // Don't know - discard for now.
                metadata = null;
            }
        }
        else {
            let lines = metadata.split('\n');
            if (lines.length > 1) {
                try {
                    metadata = upvertAutoWebuiMetadataToSwarm(metadata);
                }
                catch (e) {
                    console.error(`Error parsing metadata '${metadata}': ${e}`);
                    metadata = null;
                }
            }
            else {
                // ???
                metadata = null;
            }
        }
    }
    return metadata;
}

function canvasReadBinaryAlpha(canvas, ctx, length) {
    try {
        let data = '';
        for (let x = 0; x < canvas.width; x++) {
            for (let y = 0; y < canvas.height; y++) {
                let pixel = ctx.getImageData(x, y, 1, 1).data;
                data += (pixel[3] & 0x01) == 0 ? '0' : '1';
                if (data.length >= length * 8) {
                    return data;
                }
            }
        }
    }
    catch (e) {
        console.error(`Error reading binary alpha: ${e}`);
    }
    return null;
}

function binaryStringToBytes(binaryString) {
    let bytes = [];
    for (let i = 0; i < binaryString.length; i += 8) {
        bytes.push(parseInt(binaryString.slice(i, i + 8), 2));
    }
    return bytes;
}

function bytesToInt32(bytes) {
    return bytes[0] << 24 | bytes[1] << 16 | bytes[2] << 8 | bytes[3];
}

function parseMetadata(data, callback) {
    if (data instanceof Image) {
        data = data.src;
    }
    let backupPlan = () => {
        let img = new Image();
        img.src = data;
        img.onload = () => {
            try {
                let canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                let ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0);
                let alphaData = canvasReadBinaryAlpha(canvas, ctx, "stealth_pnginfo".length + 4);
                let headerBytes = binaryStringToBytes(alphaData);
                let headerType = new TextDecoder().decode(new Uint8Array(headerBytes.slice(0, "stealth_pnginfo".length)));
                if (headerType == "stealth_pnginfo" || headerType == "stealth_pngcomp") {
                    let dataLengthBytes = headerBytes.slice("stealth_pnginfo".length);
                    let dataLength = bytesToInt32(dataLengthBytes) / 8;
                    let alphaContent = canvasReadBinaryAlpha(canvas, ctx, dataLength + "stealth_pnginfo".length + 4);
                    let metadataBytes = new Uint8Array(binaryStringToBytes(alphaContent).slice("stealth_pnginfo".length + 4));
                    if (headerType == "stealth_pngcomp") {
                        ungzip(metadataBytes).then(decompressed => {
                            let metadata = new TextDecoder().decode(decompressed);
                            metadata = interpretMetadata(metadata);
                            callback(data, metadata);
                        }).catch(err => {
                            console.error(`Error unzipping metadata (stealth): ${err}`);
                            callback(data, null);
                        });
                    }
                    else {
                        let metadata = new TextDecoder().decode(metadataBytes);
                        metadata = interpretMetadata(metadata);
                        callback(data, metadata);
                    }
                }
                else {
                    callback(data, null);
                }
            }
            catch (e) {
                console.error(`Error parsing metadata (stealth): ${e}`);
                callback(data, null);
            }
        };
        img.src = data;
    };
    fetch(data).then(r => r.blob()).then(b => b.arrayBuffer()).then(buffer => ExifReader.load(buffer, {async: true})).then(parsed => {
        let metadata = null;
        if (parsed) {
            for (let key of imageMetadataKeys) {
                if (key in parsed) {
                    metadata = parsed[key].value;
                    break;
                }
            }
        }
        if (metadata == null) {
            backupPlan();
            return;
        }
        metadata = interpretMetadata(metadata);
        callback(data, metadata);
    }).catch(err => {
        console.error(`Error parsing metadata (exif): ${err}`);
        backupPlan();
    });
}

/** Reads generation metadata from an audio or video file using music-metadata. */
function parseMediaMetadata(data, callback) {
    let blobPromise = data instanceof Blob ? Promise.resolve(data) : fetch(data).then(response => response.blob());
    blobPromise.then(blob => MusicMetadata.parseBlob(blob, { duration: false, skipCovers: true })).then(parsed => {
        let metadata = null;
        for (let comment of parsed?.common?.comment ?? []) {
            let text = typeof comment == 'string' ? comment : comment?.text;
            let interpreted = interpretMetadata(text);
            if (interpreted) {
                metadata = interpreted;
                break;
            }
        }
        callback(data, metadata);
    }).catch(err => {
        console.error(`Error parsing metadata (audio/video): ${err}`);
        callback(data, null);
    });
}

let metadataKeyFormatCleaners = [];
let promptCidMatcher = new RegExp('\<(.*?)//cid=\\d+>', 'g');

function formatMetadataEntry(entry) {
    return `<span class="param_view_block tag-text tag-type-${entry.hash}${entry.added}"><span class="param_view_name" title="${escapeHtmlNoBr(entry.keyTitle)}">${escapeHtml(entry.key)}:</span> ${entry.valueHtml}${entry.extras}</span>`;
}

/** Combines media filenames, resolutions, and durations into their corresponding parameter metadata values. */
function combineMediaMetadata(data) {
    if (!data.sui_extra_data) {
        return;
    }
    let mediaTypes = ['image', 'audio', 'video', 'image_list', 'audio_list', 'video_list'];
    for (let filenameKey of Object.keys(data.sui_extra_data).filter(key => key.endsWith('_filename'))) {
        let paramId = filenameKey.substring(0, filenameKey.length - '_filename'.length);
        let param = getParamById(paramId);
        if (!param || !mediaTypes.includes(param.type)) {
            continue;
        }
        let filenames = data.sui_extra_data[filenameKey];
        let resolutions = data.sui_extra_data[`${paramId}_resolution`];
        let durations = data.sui_extra_data[`${paramId}_duration`];
        let values = data.sui_image_params[paramId];
        let isList = param.type.endsWith('_list');
        let filenameList = Array.isArray(filenames) ? filenames : [filenames];
        let resolutionList = Array.isArray(resolutions) ? resolutions : [resolutions];
        let durationList = Array.isArray(durations) ? durations : [durations];
        let valueList = Array.isArray(values) ? values : [values];
        let combined = [];
        let count = isList ? Math.max(filenameList.length, valueList.length) : 1;
        for (let i = 0; i < count; i++) {
            let value = filenameList[i] || valueList[i];
            if (!value) {
                continue;
            }
            let duration = durationList[i];
            if (duration) {
                let durationNumber = parseFloat(duration);
                value += ` (${Number.isNaN(durationNumber) ? duration : roundTo(durationNumber, 0.01)}s)`;
            }
            if (resolutionList[i]) {
                value += ` (${resolutionList[i]})`;
            }
            combined.push(value);
        }
        if (combined.length > 0) {
            data.sui_image_params[paramId] = isList ? combined : combined[0];
        }
        delete data.sui_extra_data[filenameKey];
        delete data.sui_extra_data[`${paramId}_resolution`];
        delete data.sui_extra_data[`${paramId}_duration`];
    }
}

function getFormattedMetadataEntries(metadata) {
    if (!metadata) {
        return { entries: [], error: '' };
    }
    let data;
    try {
        let readable = interpretMetadata(metadata);
        if (!readable) {
            return { entries: [], error: '' };
        }
        data = JSON.parse(readable);
    }
    catch (e) {
        console.log(`Error parsing metadata '${metadata}': ${e}`);
        return { entries: [], error: `Broken metadata: ${escapeHtml(metadata)}` };
    }
    function appendObject(obj) {
        let result = [];
        if (obj) {
            for (let key of Object.keys(obj)) {
                let val = obj[key];
                if (val !== null && val !== '') { // According to javascript, 0 == '', so have to === to block that. Argh.
                    for (let cleaner of metadataKeyFormatCleaners) {
                        key = cleaner(key);
                    }
                    let id = key;
                    let hash = Math.abs(hashCode(key.toLowerCase().replaceAll(' ', '').replaceAll('_', ''))) % 10;
                    let title = '';
                    let keyTitle = '';
                    let added = '';
                    let extras = '';
                    if (key.includes('model') || key.includes('lora') || key.includes('embedding')) {
                        added += ' param_view_block_model';
                    }
                    if (key == 'parser_warnings') {
                        added += ' param_view_block_parser_warnings';
                    }
                    if (key.toLowerCase().includes('prompt')) {
                        extras = `<button title="Click to copy" class="basic-button prompt-copy-button" onclick="copyText('${escapeHtmlNoBr(escapeJsString(`${val}`))}');doNoticePopover('Copied!', 'notice-pop-green');">&#x29C9;</button>`;
                    }
                    if (key == 'unused_parameters' && Array.isArray(val)) {
                        val = val.join(', ');
                    }
                    let param = getParamById(key);
                    if (param) {
                        key = param.name;
                        keyTitle = param.description;
                        if (param.values && param.value_names && param.values.length == param.value_names.length) {
                            let index = param.values.indexOf(val);
                            if (index != -1) {
                                title = val;
                                val = param.value_names[index];
                            }
                        }
                        if (param.view_type == 'video_frames') {
                            let frames = parseInt(val);
                            if (Number.isFinite(frames)) {
                                let fps = parseFloat((data.sui_image_params && data.sui_image_params.videofps) || (getParamById('videofps') || {}).default);
                                if (!Number.isFinite(fps) || fps <= 0) {
                                    fps = 24;
                                }
                                let seconds = formatNumberClean(frames / fps, 2);
                                val = `${seconds} second${seconds == 1 ? '' : 's'} (${frames} frames)`;
                            }
                        }
                    }
                    let valueHtml, compareValue;
                    if (typeof val == 'object') {
                        valueHtml = appendObject(val).map(entry => formatMetadataEntry(entry)).join(', ');
                        compareValue = JSON.stringify(val);
                    }
                    else {
                        valueHtml = `<span class="param_view tag-text-soft tag-type-${hash}" title="${escapeHtmlNoBr(title)}">${escapeHtml(`${val}`)}</span>`;
                        compareValue = `${val}`;
                    }
                    result.push({ id: id, key: key, keyTitle: keyTitle, hash: hash, added: added, extras: extras, valueHtml: valueHtml, compareValue: compareValue });
                }
            }
        }
        return result;
    };
    let entries = [];
    function appendEntries(newEntries, breakAfter = false) {
        if (newEntries.length == 0) {
            return;
        }
        if (breakAfter) {
            newEntries[newEntries.length - 1].breakAfter = true;
        }
        entries.push(...newEntries);
    }
    combineMediaMetadata(data);
    if ('swarm_version' in data.sui_image_params && 'sui_extra_data' in data) {
        data.sui_extra_data['Swarm Version'] = data.sui_image_params.swarm_version;
        delete data.sui_image_params.swarm_version;
    }
    if ('prompt' in data.sui_image_params && data.sui_image_params.prompt) {
        let prompt = data.sui_image_params.prompt;
        if ('sui_extra_data' in data && 'original_prompt' in data.sui_extra_data) {
            let originalPrompt = data.sui_extra_data.original_prompt;
            delete data.sui_extra_data.original_prompt;
            if (prompt.replaceAll(promptCidMatcher, '<$1>') == originalPrompt) {
                prompt = originalPrompt;
            }
            else {
                if (getUserSetting('ui.outputview.interpretedpromptontop', false)) {
                    appendEntries(appendObject({ 'Interpreted Prompt': prompt }), true);
                    appendEntries(appendObject({ 'Original Prompt': originalPrompt }), true);
                }
                else {
                    appendEntries(appendObject({ 'Original Prompt': originalPrompt }), true);
                    appendEntries(appendObject({ 'Interpreted Prompt': prompt }), true);
                }
                prompt = null;
            }
        }
        if (prompt != null) {
            appendEntries(appendObject({ 'prompt': prompt }), true);
        }
        delete data.sui_image_params.prompt;
    }
    if ('negativeprompt' in data.sui_image_params && data.sui_image_params.negativeprompt) {
        appendEntries(appendObject({ 'negativeprompt': data.sui_image_params.negativeprompt }), true);
        delete data.sui_image_params.negativeprompt;
    }
    if ('loras' in data.sui_image_params && 'loraweights' in data.sui_image_params) {
        let loras = data.sui_image_params.loras;
        let loraWeights = data.sui_image_params.loraweights;
        let loraSectionConfinement = data.sui_image_params['lorasectionconfinement'];
        let simpleLoras = [];
        // TODO: Maybe look up some metadata on the models here?
        for (let i = 0; i < loras.length; i++) {
            let lora = loras[i];
            let weight = `${loraWeights[i]}`;
            if (loraSectionConfinement && loraSectionConfinement[i] > 0) {
                let name = loraHelper.confinementNames[loraSectionConfinement[i]] || loraSectionConfinement[i];
                weight = `${weight} (${name})`;
            }
            simpleLoras.push(`${lora} : ${weight}`);
        }
        delete data.sui_image_params.loras;
        delete data.sui_image_params.loraweights;
        delete data.sui_image_params['lorasectionconfinement'];
        data.sui_image_params['loras'] = simpleLoras;
    }
    if ('width' in data.sui_image_params && 'height' in data.sui_image_params) {
        let res = `${data.sui_image_params.width}x${data.sui_image_params.height}`;
        if ('aspectratio' in data.sui_image_params && 'sidelength' in data.sui_image_params) {
            res += ` (${data.sui_image_params.aspectratio} @ ${data.sui_image_params.sidelength})`;
        }
        else if ('aspectratio' in data.sui_image_params) {
            res += ` (${data.sui_image_params.aspectratio})`;
        }
        delete data.sui_image_params.width;
        delete data.sui_image_params.height;
        delete data.sui_image_params.aspectratio;
        delete data.sui_image_params.sidelength;
        data.sui_image_params['Resolution'] = res;
    }
    let explicitTopKeys = ['prompt', 'negativeprompt', 'model', 'images', 'Resolution'];
    let paramMap = {};
    for (let key of explicitTopKeys) {
        if (key in data.sui_image_params) {
            paramMap[key] = data.sui_image_params[key];
            delete data.sui_image_params[key];
        }
    }
    for (let key of Object.keys(data.sui_image_params)) {
        paramMap[key] = data.sui_image_params[key];
    }
    appendEntries(appendObject(paramMap), true);
    if ('sui_extra_data' in data) {
        if ('prep_time' in data.sui_extra_data && 'generation_time' in data.sui_extra_data) {
            data.sui_extra_data['Generation Time'] = `${data.sui_extra_data.prep_time} prep, ${data.sui_extra_data.generation_time} gen`;
            delete data.sui_extra_data.prep_time;
            delete data.sui_extra_data.generation_time;
        }
        appendEntries(appendObject(data.sui_extra_data));
    }
    return { entries: entries, error: '' };
}

function formatMetadata(metadata) {
    let formatted = getFormattedMetadataEntries(metadata);
    if (formatted.error) {
        return formatted.error;
    }
    let result = '';
    for (let entry of formatted.entries) {
        result += `${formatMetadataEntry(entry)}, `;
        if (entry.breakAfter) {
            result += '\n<br>';
        }
    }
    return result;
}
