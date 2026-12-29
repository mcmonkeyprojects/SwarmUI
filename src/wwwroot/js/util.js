/** Dirt-simple direct POST request sender. */
function sendJsonToServer(url, json_input, callback, error_callback) {
    var xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.responseType = 'json';
    xhr.onload = function() {
        callback(xhr.status, xhr.response);
    };
    xhr.onerror = error_callback;
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.send(JSON.stringify(json_input));
};

/** Dirt-simple direct GET request sender. */
function getJsonDirect(url, callback, error_callback) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'json';
    xhr.onload = function() {
        callback(xhr.status, xhr.response);
    };
    xhr.onerror = error_callback;
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.send();
};

/** Gets the appropriate current WebSocket address for the server. */
function getWSAddress() {
    let url = document.URL;
    let wsPrefix = null;
    if (url.startsWith("http://")) {
        wsPrefix = "ws://";
        url = url.substring("http://".length);
    }
    else if (url.startsWith("https://")) {
        wsPrefix = "wss://";
        url = url.substring("https://".length);
    }
    else {
        console.log("URL is not HTTP or HTTPS, cannot determine WebSocket path.");
        return null;
    }
    let slashIndex = url.lastIndexOf("/");
    if (slashIndex != -1) {
        url = url.substring(0, slashIndex);
    }
    return wsPrefix + url;
}

/** Creates a new HTML span with the given ID and classnames. */
function createSpan(id, classes, html = null) {
    let span = document.createElement('span');
    if (id != null) {
        span.id = id;
    }
    span.className = classes;
    if (html) {
        span.innerHTML = html;
    }
    return span;
}

/**
 * Creates a new HTML div with the given ID and classnames.
 */
function createDiv(id, classes, html = null) {
    let div = document.createElement('div');
    if (id) {
        div.id = id;
    }
    if (classes) {
        div.className = classes;
    }
    if (html) {
        div.innerHTML = html;
    }
    return div;
}

/** Escapes a string for use in HTML. */
function escapeHtml(text) {
    if (text == null) {
        return '';
    }
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;').replaceAll('\n', '\n<br>');
}

/** Escapes a string for use in HTML (no line break handling). */
function escapeHtmlNoBr(text) {
    if (text == null) {
        return '';
    }
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

/** Undoes escapeHtml. */
function unescapeHtml(text) {
    if (text == null) {
        return '';
    }
    return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#039;', "'").replaceAll('&amp;', '&');
}

/** Escapes a string for use in a JavaScript string literal. */
function escapeJsString(text) {
    if (text == null) {
        return '';
    }
    return text.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll("'", "\\'").replaceAll('\n', '\\n').replaceAll('\r', '\\r').replaceAll('\t', '\\t');
}

/** Escapes a string for use in a URL. */
function escapeHtmlForUrl(text) {
    if (text == null) {
        return '';
    }
    return text.replaceAll('&', '%26').replaceAll('<', '%3C').replaceAll('>', '%3E').replaceAll('"', '%22').replaceAll("'", '%27').replaceAll('\n', '%0A').replaceAll('\r', '%0D').replaceAll('\t', '%09');
}

function isHtmlSpanStyleAllowed(text) {
    if (text.startsWith('"') && text.endsWith('"')) {
        text = text.substring(1, text.length - 1);
    }
    let parts = text.split(';');
    for (let part of parts) {
        if (part.trim() == '') {
            continue;
        }
        let split = part.split(':');
        if (split.length != 2) {
            return false;
        }
        let key = split[0].trim();
        let value = split[1].trim();
        if (key == 'color' || key == 'background-color') {
            // #ff00ff or rgb(255, 0, 255)
            if (!value.match(/^#[0-9a-fA-F]{6}$/) && !value.match(/^rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)$/)) { return false; }
        }
        else if (key == 'font-weight') {
            if (value != 'bold' && value != 'normal') { return false; }
        }
        else if (key == 'text-decoration') {
            if (value != 'underline' && value != 'line-through' && value != 'none') { return false; }
        }
        else if (key == 'font-style') {
            if (value != 'italic' && value != 'normal') { return false; }
        }
        else if (key == 'font-size') {
            // percentages in limited range
            if (!value.match(/^[0-2]?[0-9][0-9]%$/)) { return false; }
        }
        else {
            return false;
        }
    }
    return true;
}

let allowedHtmlTagNames = ['a', 'abbr', 'acronym', 'b', 'i', 's', 'span', 'u', 'br', 'hr', 'p', 'li', 'ul', 'ol', 'strong', 'h6', 'h5', 'h4', 'em', 'mark', 'aside', 'blockquote', 'q', 'pre', 'code', 'strike'];
let htmlTagSafeRemaps = { 'h3': 'h4', 'h2': 'h4', 'h1': 'h4'};
let allowedHtmlTagAttrs = ['href', 'title', 'style'];
let allowedHtmlFullAttrs = ['target="_blank"', 'target="_new"', 'rel="noopener noreferrer"', 'rel="noopener"', 'rel="noreferrer"', 'rel="ugc"', 'class="translate"'];
let autoExcludeHtmlAttrs = ['id', 'class'];
/** Partially escapes HTML, allowing 'basic format' codes (bold, italic, etc) to remain. */
function safeHtmlOnly(text, translatable = false) {
    function inner(text) {
        if (text == null) {
            return ['', null];
        }
        let tagStart = text.indexOf('<');
        if (tagStart < 0) {
            return [text.replaceAll('>', '&gt;').replaceAll('\n', '\n<br>'), null];
        }
        let tagEnd = text.indexOf('>', tagStart);
        if (tagEnd < 0) {
            return [escapeHtml(text), null];
        }
        let prefix = text.substring(0, tagStart).replaceAll('>', '&gt;').replaceAll('\n', '\n<br>');
        let tag = text.substring(tagStart + 1, tagEnd);
        let suffix = text.substring(tagEnd + 1);
        let tagForSplit = tag.endsWith('/') ? tag.substring(0, tag.length - 1).trim() : tag;
        tagForSplit = tag.startsWith('/') ? tagForSplit.substring(1) : tagForSplit;
        let parts = splitWithQuoting(tagForSplit, ' ');
        let readdParts = parts.filter(part => allowedHtmlFullAttrs.includes(part));
        parts = parts.filter(part => !allowedHtmlFullAttrs.includes(part));
        let tagName = parts[0];
        if (htmlTagSafeRemaps[tagName]) {
            tagName = htmlTagSafeRemaps[tagName];
        }
        parts.shift();
        let splitParts = parts.map(part => splitWithQuoting(part, '=')).filter(part => !autoExcludeHtmlAttrs.includes(part[0]));
        let styleAttr = splitParts.find(part => part[0] == 'style');
        if (allowedHtmlTagNames.includes(tagName)
            && splitParts.every(part => part.length == 2 && part[1].startsWith('"') && part[1].endsWith('"'))
            && splitParts.every(part => allowedHtmlTagAttrs.includes(part[0]))
            && (!styleAttr || isHtmlSpanStyleAllowed(styleAttr[1]))
            && splitParts.filter(part => part[0] == 'style').length <= 1) {
                let result = `${prefix}<`;
                if (tag.startsWith('/')) {
                    result += '/';
                }
                else {
                    if (!suffix.includes(`</${tagName}>`)) {
                        suffix += `</${tagName}>`;
                    }
                }
                result += tagName;
                for (let part of splitParts) {
                    result += ` ${part[0]}=${part[1]}`;
                }
                for (let part of readdParts) {
                    result += ` ${part}`;
                }
                return [`${result}>`, suffix];
        }
        return [`${prefix}&lt;${escapeHtml(tag)}&gt;`, suffix];
    }
    // Avoid recursion via direct looping here
    let result = '';
    let suffix = text;
    while (suffix != null) {
        let [newResult, newSuffix] = inner(suffix);
        result += newResult;
        suffix = newSuffix;
    }
    return `<div class="safe-html-only${translatable ? ' translate' : ''}">${result}</div>`;
}

/** Splits the text around the splitChar, but allowing for "quoted sections" to be contained. */
function splitWithQuoting(text, splitChar) {
    let parts = [];
    let startInd = 0;
    let inQuote = false;
    for (let i = 0; i < text.length; i++) {
        let c = text.charAt(i);
        if (c == '"') {
            inQuote = !inQuote;
        }
        else if (c == splitChar && !inQuote) {
            parts.push(text.substring(startInd, i));
            startInd = i + 1;
            continue;
        }
    }
    parts.push(text.substring(startInd));
    return parts;
}

let shiftMonitor = false;
document.addEventListener('keydown', (event) => {
    shiftMonitor = event.shiftKey;
});
document.addEventListener('keyup', (event) => {
    shiftMonitor = event.shiftKey;
});

/**
 * This function has the goal of never being noticed until it's missing. A thankless mathematical hero to the end-user.
 * Used for width/height sliders, this shifts the range of the slider into exponential Power-of-Two (POT) range.
 * That is to say, it naturally sections the values in even 256, 512, 1024, etc. increments, with sub-increments like 768 accessible in-between.
 * This makes the slider an absolute pleasure to use, even with a very large potential range of values.
 * (This is as opposed to a normal linear slider, which would have very small steps that are hard to land on exactly the number you want if the range is too high.)
 */
function linearToPot(val, max, min, step) {
    if (val < min + step) {
        return min;
    }
    let norm = val / max;
    let increments = Math.log2(max);
    let discardIncr = min == 0 ? 0 : Math.log2(min);
    let normIncr = norm * (increments - discardIncr) + discardIncr;
    if (shiftMonitor) {
        return roundTo(Math.round(2 ** normIncr), step);
    }
    let incrLow = Math.floor(normIncr);
    let incrHigh = Math.ceil(normIncr);
    let realLow = Math.round(2 ** incrLow); // Note: round to prevent floating point errors
    let realHigh = Math.round(2 ** incrHigh);
    if (realLow == realHigh) {
        return realLow;
    }
    let stepCount = 9999;
    step /= 2;
    while (stepCount > 4) {
        step *= 2;
        stepCount = Math.round((realHigh - realLow) / step);
        if (stepCount <= 1) {
            return 2 ** Math.round(normIncr);
        }
    }
    let subProg = (normIncr - incrLow) / (incrHigh - incrLow);
    let subStep = Math.round(subProg * stepCount);
    return realLow + subStep * step;
}

/** Power-of-two to linear conversion. See linearToPot for more info. */
function potToLinear(val, max, min, step) {
    let norm = Math.log2(val);
    let increments = Math.log2(max);
    let discardIncr = min == 0 ? 0 : Math.log2(min);
    let normIncr = (norm - discardIncr) / (increments - discardIncr);
    return Math.round(normIncr * max);
}

/** Returns the first parent element of the given element that has the given class, or null if none. */
function findParentOfClass(elem, className) {
    while (elem != null) {
        if (elem.classList && elem.classList.contains(className)) {
            return elem;
        }
        elem = elem.parentElement;
    }
    return null;
}

/** Returns all of the text nodes within an element. */
function getTextNodesIn(node) {
    if (node.nodeType == 3) {
        if (node.textContent == '\n' && node.nextSibling && node.nextSibling.tagName == 'BR') {
            // Some form of browser wonk, enter inserts a "\n" node and also a "<br>" node, which is visually only a single newline, so just... pretend we don't see the stray node I guess???
            return [];
        }
        return [node];
    }
    else {
        var textNodes = [];
        if (node.tagName == 'BR') {
            textNodes.push(node);
        }
        for (let child of node.childNodes) {
            textNodes.push.apply(textNodes, getTextNodesIn(child));
        }
        return textNodes;
    }
}

/** Sets the selection range of the given element to the given start and end character indices. This is for fixing contenteditable elements. */
function setSelectionRange(el, start, end) {
    let range = document.createRange();
    range.selectNodeContents(el);
    let textNodes = getTextNodesIn(el);
    let foundStart = false;
    let charCount = 0
    let endCharCount;
    function isSpacer(node) { return node.tagName == 'BR' || (node.parentElement?.classList?.contains('wc_line_spacer')); }
    for (let i = 0; i < textNodes.length; i++) {
        let textNode = textNodes[i];
        endCharCount = charCount + (textNode.tagName == 'BR' ? 1 : textNode.textContent.length);
        if (!foundStart && start >= charCount && (i == textNodes.length - 1 ? start <= endCharCount : start < endCharCount)) {
            range.setStart(textNode, start - charCount);
            foundStart = true;
        }
        else if (!foundStart && start >= charCount && start == endCharCount && i + 1 < textNodes.length && isSpacer(textNodes[i + 1])) {
            range.setStart(textNode, start - charCount);
            foundStart = true;
        }
        if (foundStart && end <= endCharCount) {
            range.setEnd(textNode, end - charCount);
            break;
        }
        charCount = endCharCount;
    }
    let sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
}

/** Returns true if the given node is a child of the given parent. */
function isChildOf(node, parentId) {
    while (node != null) {
        if (node.id == parentId) {
            return true;
        }
        node = node.parentNode;
    }
    return false;
}

/** Returns the current cursor position in the given contenteditable span, in a way that compensates for sub-spans. */
function getCurrentCursorPosition(parentId, getEnd = false) {
    let selection = window.getSelection();
    if (selection.rangeCount == 0) {
        return -1;
    }
    let range = selection.getRangeAt(0);
    let charCount = -1;
    let node;
    let containerTarget = getEnd ? range.endContainer : range.startContainer;
    let offsetTarget = getEnd ? range.endOffset : range.startOffset;
    if (containerTarget && isChildOf(containerTarget, parentId)) {
        node = containerTarget;
        charCount = offsetTarget;
        if (node.id == parentId) {
            let i = 0;
            let altCount = 0;
            for (let child of node.childNodes) {
                if (i++ < charCount) {
                    altCount += child.tagName == 'BR' ? 1 : child.textContent.length;
                }
            }
            return altCount;
        }
        while (node) {
            if (node.id == parentId) {
                break;
            }
            else if (node.previousSibling) {
                node = node.previousSibling;
                charCount += node.tagName == 'BR' ? 1 : node.textContent.length;
            }
            else {
                node = node.parentNode;
            }
        }
    }
    return charCount;
}

/** Returns the text content of the given element, compatible with both textareas and contenteditable spans. */
function getTextContent(box) {
    if (box.tagName == 'TEXTAREA') {
        return box.value;
    }
    let nodes = getTextNodesIn(box);
    let text = '';
    for (let node of nodes) {
        text += node.tagName == 'BR' ? '\n' : node.textContent;
    }
    return text;
}

/** Sets the text content of the given element, compatible with both textareas and contenteditable spans. */
function setTextContent(box, text) {
    if (box.tagName == 'TEXTAREA') {
        box.value = text;
    }
    else {
        box.innerText = text;
    }
}

/** Sets the selection range of the given element, compatible with both textareas and contenteditable spans. */
function setTextSelRange(box, start, end) {
    if (box.tagName == 'TEXTAREA') {
        box.selectionStart = start;
        box.selectionEnd = end;
    }
    else {
        setSelectionRange(box, start, end);
    }
}

/** Returns the selection range of the given element, compatible with both textareas and contenteditable spans. */
function getTextSelRange(box) {
    if (box.tagName == 'TEXTAREA') {
        return [box.selectionStart, box.selectionEnd];
    }
    let start = getCurrentCursorPosition(box.id, false);
    let end = getCurrentCursorPosition(box.id, true);
    return [start, end];
}

/** Downloads the data at the given URL and returns a 'data:whatever,base64:...' URL. */
function toDataURL(url, callback) {
    var xhr = new XMLHttpRequest();
    xhr.onload = function() {
        var reader = new FileReader();
        reader.onloadend = function() {
            callback(reader.result);
        }
        reader.readAsDataURL(xhr.response);
    };
    xhr.open('GET', url);
    xhr.responseType = 'blob';
    xhr.send();
}

/** Copies the image at the given URL (http(s) or data: URL) to the clipboard as image/png. */
function copyImageToClipboard(url) {
    if (!navigator.clipboard) {
        let img = document.createElement('img');
        img.src = url;
        img.style.position = 'absolute';
        img.style.opacity = '0';
        img.style.left = '-999999px';
        let focusedElement = document.activeElement;
        document.body.appendChild(img);
        let range = document.createRange();
        range.selectNode(img);
        let sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        document.execCommand('copy');
        sel.removeAllRanges();
        document.body.removeChild(img);
        if (focusedElement) {
            focusedElement.focus();
        }
        return;
    }
    let xhr = new XMLHttpRequest();
    xhr.onload = function() {
        let blob = xhr.response;
        if (!blob) {
            return;
        }
        navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    };
    xhr.open('GET', url);
    xhr.responseType = 'blob';
    xhr.send();
}

/** Returns the given value rounded to the nearest multiple of the given step. */
function roundTo(val, step) {
    if (step == 0) {
        return val;
    }
    return Math.round(val / step) * step;
}

/** Returns the given value rounded to the nearest multiple of the given step, and fixed to have a reasonable number of digits after the decimal, then reparsed. */
function roundToAuto(val, step) {
    return parseFloat(roundToStrAuto(val, step));
}

/** Returns a string of the given value rounded to the nearest multiple of the given step, and fixed to have a reasonable number of digits after the decimal. */
function roundToStrAuto(val, step) {
    let stepStr = `${step}`;
    let dot = stepStr.indexOf('.');
    let decimals = dot < 0 ? 0 : stepStr.length - dot - 1;
    return roundToStr(roundTo(val, step), decimals + 2);
}

/** Returns a string of the given value rounded to have the given max number of digits after the decimal. */
function roundToStr(val, decimals) {
    let frac = 10 ** -decimals;
    let newVal = roundTo(val, frac) + frac * 0.001 * Math.sign(val);
    if (newVal < frac && newVal > -frac) {
        return '0';
    }
    let valStr = `${newVal}`;
    let dot = valStr.indexOf('.');
    if (dot < 0 || valStr.includes('e')) {
        return valStr;
    }
    let subStr = valStr.substring(0, dot + 1 + 2);
    while (subStr.endsWith('0')) {
        subStr = subStr.substring(0, subStr.length - 1);
    }
    if (subStr.endsWith('.')) {
        subStr = subStr.substring(0, subStr.length - 1);
    }
    return subStr;
}

/** Mini-helper for English text gen, returns "s" if num is not 1, "" otherwise. */
function autoS(num) {
    return num == 1 ? "" : "s";
}

/** Sets a cookie with the given name and value, which will expire after the given number of days. */
function setCookie(name, value, expirationDays, sameSite = 'Lax') {
    value = encodeURIComponent(value);
    const d = new Date();
    d.setTime(d.getTime() + (expirationDays * 24 * 60 * 60 * 1000));
    document.cookie = `${name}=${value};expires=${d.toUTCString()};path=/;SameSite=${sameSite}`;
}

/** Returns the value of the cookie with the given name, or an empty string if it doesn't exist. */
function getCookie(name) {
    name = name + "=";
    for(let part of document.cookie.split(';')) {
        let clean = part.trimStart();
        if (clean.startsWith(name)) {
            return decodeURIComponent(clean.substring(name.length));
        }
    }
    return "";
}

/** Lists all cookies that start with the given prefix. */
function listCookies(prefix) {
    try {
        let decodedCookie = decodeURIComponent(document.cookie);
        let ca = decodedCookie.split(';');
        let result = [];
        for(let i = 0; i < ca.length; i++) {
            let c = ca[i].trim();
            let equal = c.indexOf('=');
            let name = c.substring(0, equal);
            if (name.startsWith(prefix)) {
                result.push(name);
            }
        }
        return result;
    }
    catch (e) {
        console.error('Error listing cookies:', e);
        if (e instanceof URIError) { // Malformed cookie data, try to nuke em
            for (let cookie of document.cookie.split(';')) {
                let name = cookie.trim().split('=')[0];
                deleteCookie(name);
            }
        }
        return [];
    }
}

/** Deletes the cookie with the given name. */
function deleteCookie(name) {
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;SameSite=Lax`;
}

/** Returns the element with the given ID, or throws an error if it doesn't exist.
 * Equivalent to document.getElementById(id), but with a more helpful error message. */
function getRequiredElementById(id) {
    let elem = document.getElementById(id);
    if (!elem) {
        throw new Error(`Required element '${id}' not found.`);
    }
    return elem;
}

/** Gives the user a download for simple plaintext file content. */
function downloadPlainText(filename, text) {
    var element = document.createElement('a');
    element.setAttribute('href', 'data:text/plain;charset=utf-8,' + encodeURIComponent(text));
    element.setAttribute('download', filename);
    element.style.display = 'none';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
}

/** Tiny parser for simple YAML files. */
function microYamlParse(text) {
    text = text.replaceAll('\r', '\n');
    let lines = text.split('\n');
    return microYamlParseBlock(lines, 0, 0).result;
}

/** Internal function for parsing YAML files. Use microYamlParse instead. */
function microYamlParseBlock(lines, start, minSpace) {
    let result = {};
    let i;
    let buildKey = null;
    for (i = start; i < lines.length; i++) {
        let line = lines[i];
        let trimStart = line.trimStart();
        let content = trimStart.trimEnd();
        let commentIndex = content.indexOf('#');
        if (commentIndex >= 0) {
            content = content.substring(0, commentIndex).trim();
        }
        if (content.length == 0) {
            continue;
        }
        let spaceCount = line.length - trimStart.length;
        if (spaceCount < minSpace) {
            break;
        }
        if (spaceCount > minSpace) {
            if (buildKey) {
                let subResult = microYamlParseBlock(lines, i, spaceCount);
                result[buildKey] = subResult.result;
                i = subResult.i - 1;
                continue;
            }
            else {
                throw new Error(`Invalid micro yaml line: ${line}, expected key:value or sub block`);
            }
        }
        buildKey = null;
        let colon = content.indexOf(':');
        if (colon < 0) {
            throw new Error(`Invalid micro yaml line: ${line}`);
        }
        let key = content.substring(0, colon).trim();
        let value = content.substring(colon + 1).trim();
        if (value == '') {
            buildKey = key;
            result[key] = {};
            continue;
        }
        if (value.startsWith('"') && value.endsWith('"')) {
            value = value.substring(1, value.length - 1);
        }
        else if (value.startsWith("'") && value.endsWith("'")) {
            value = value.substring(1, value.length - 1);
        }
        result[key] = value;
    }
    return { result, i };
}

/** Tiny CSV line parser. */
function parseCsvLine(text) {
    let result = [];
    let inQuotes = false;
    let current = '';
    for (let i = 0; i < text.length; i++) {
        let c = text.charAt(i);
        if (c == '"') {
            if (inQuotes) {
                if (i + 1 < text.length && text.charAt(i + 1) == '"') {
                    current += '"';
                    i++;
                }
                else {
                    inQuotes = false;
                }
            }
            else {
                inQuotes = true;
            }
        }
        else if (c == ',') {
            if (inQuotes) {
                current += ',';
            }
            else {
                result.push(current);
                current = '';
            }
        }
        else {
            current += c;
        }
    }
    result.push(current);
    return result;
}

/** Reads the given file as text and passes the result to the given handler. Ignores null file inputs. */
function readFileText(file, handler) {
    if (!file) {
        return;
    }
    let reader = new FileReader();
    reader.onload = (e) => {
        handler(e.target.result);
    };
    reader.readAsText(file);
}

/** Converts a number to a string of letters, where 1=a, 2=b, 3=c, ..., 26=aa, 27=ab, etc. */
function numberToLetters(id) {
    if (id > 26) {
        let rem = id % 26;
        id /= 26;
        return numberToLetters(id) + numberToLetters(rem);
    }
    return String.fromCharCode(id + 'a'.charCodeAt(0));
}

/** Converts eg the 1 in '1rem' for a CSS style to pixels (eg 16px). */
function convertRemToPixels(rem) {
    return rem * parseFloat(getComputedStyle(document.documentElement).fontSize);
}

/** Gets the value of the radio button that is selected in the given fieldset. */
function getRadioSelectionInFieldset(fieldset) {
    if (typeof fieldset == 'string') {
        fieldset = getRequiredElementById(fieldset);
    }
    for (let radio of fieldset.getElementsByTagName('input')) {
        if (radio.getAttribute('type') == 'radio' && radio.checked) {
            return radio.value;
        }
    }
    return null;
}

/** Creates a small data URL for the given image. */
function imageToSmallPreviewData(img) {
    let width = 256, height = 256;
    if (img.naturalWidth < img.naturalHeight) {
        width = Math.round(img.naturalWidth / img.naturalHeight * 256);
    }
    else if (img.naturalWidth > img.naturalHeight) {
        height = Math.round(img.naturalHeight / img.naturalWidth * 256);
    }
    let canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    let ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, width, height);
    let result = canvas.toDataURL('image/jpeg');
    canvas.remove();
    return result;
}

/** Takes raw html input and strips all tags, leaving only the text. */
function stripHtmlToText(raw) {
    let div = document.createElement('div');
    div.innerHTML = raw.replaceAll('\n<br>', '\n').replaceAll('<br>\n', '\n').replaceAll('<br>', '\n');
    return div.textContent || div.innerText || '';
}

/** Forcibly guarantees a dropdown is updated to a given server, adding a new option if needed. */
function forceSetDropdownValue(elem, val) {
    if (typeof elem == 'string') {
        elem = getRequiredElementById(elem);
    }
    elem.value = val;
    if (elem.value != val) {
        let option = document.createElement('option');
        option.value = val;
        option.innerHTML = val;
        elem.appendChild(option);
        elem.value = val;
    }
    elem.dispatchEvent(new Event('change'));
    if (elem.onchange) {
        elem.onchange();
    }
}

/** Returns a string representing the given count in a human-readable format. For example "1.2M" */
function largeCountStringify(size) {
    if (size > 1000 * 1000 * 1000) {
        return `${(size / (1000 * 1000 * 1000)).toFixed(1)}B`;
    }
    if (size > 1000 * 1000) {
        return `${(size / (1000 * 1000)).toFixed(1)}M`;
    }
    if (size > 1000) {
        return `${(size / 1000).toFixed(1)}K`;
    }
    return `${size}`;
}

/** Returns a string representing the given file size in a human-readable format. For example "1.23 GiB" */
function fileSizeStringify(size) {
    if (size > 1024 * 1024 * 1024) {
        return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
    }
    if (size > 1024 * 1024) {
        return `${(size / (1024 * 1024)).toFixed(2)} MiB`;
    }
    if (size > 1024) {
        return `${(size / 1024).toFixed(2)} KiB`;
    }
    return `${size} B`;
}

/** Returns a string representing the given duration in a human-readable format. For example "1h 23m" */
function durationStringify(seconds) {
    let hours = Math.floor(seconds / 3600);
    seconds -= hours * 3600;
    let minutes = Math.floor(seconds / 60);
    seconds -= minutes * 60;
    let result = '';
    if (hours > 0) {
        result += `${hours}h `;
    }
    if (minutes > 0) {
        result += `${minutes}m `;
    }
    if (hours == 0) {
        result += `${Math.floor(seconds)}s`;
    }
    return result;
}

/** Returns a duration as MM:SS, or HH:MM:SS when it is at least one hour long. */
function durationStringifyColons(seconds, decimalPlaces = 0) {
    decimalPlaces = Math.max(0, Math.floor(decimalPlaces));
    if (!isFinite(seconds) || isNaN(seconds)) {
        seconds = 0;
    }
    let precision = 10 ** decimalPlaces;
    let durationUnits = Math.max(0, decimalPlaces > 0 ? Math.round(seconds * precision) : Math.floor(seconds));
    let hours = Math.floor(durationUnits / (3600 * precision));
    let minutes = Math.floor(durationUnits / (60 * precision)) % 60;
    let wholeSeconds = Math.floor(durationUnits / precision) % 60;
    let result = hours > 0 ? `${hours.toString().padStart(2, '0')}:` : '';
    result += `${minutes.toString().padStart(2, '0')}:${wholeSeconds.toString().padStart(2, '0')}`;
    if (decimalPlaces > 0) {
        result += `.${(durationUnits % precision).toString().padStart(decimalPlaces, '0')}`;
    }
    return result;
}

/** Filters the array to only contain values for which the map function returns a distinct (unique) value. */
function filterDistinctBy(array, map) {
    return array.filter((value, index) => {
        let mapped = map(value);
         return array.findIndex(v => map(v) == mapped) == index;
    });
}

/** Gets the current value of an input element (in a checkbox-compatible way). */
function getInputVal(input, rawLists = false) {
    if (input.tagName == 'INPUT' && input.type == 'checkbox') {
        return input.checked;
    }
    else if (input.tagName == 'INPUT' && input.type == 'file') {
        if (input.dataset.filedata) {
            return input.dataset.filedata;
        }
        return null;
    }
    else if (input.tagName == 'SELECT' && input.multiple) {
        let valSet = [...input.selectedOptions].map(option => option.value);
        if (rawLists) {
            return valSet;
        }
        if (valSet.length > 0) {
            return valSet.join(',');
        }
        return '';
    }
    return input.value;
}

/** Sets the current value of an input element (in a checkbox-compatible way). */
function setInputVal(input, val) {
    if (input.type && input.type == 'checkbox') {
        input.checked = `${val}` == "true";
    }
    else {
        input.value = val;
    }
}

/** JavaScript sucks at floating point numerics, so this is a hacky way to format numbers un-stupidly. */
function formatNumberClean(num, maxDigits) {
    let fixed = num.toFixed(maxDigits);
    return parseFloat(fixed);
}

/** Gets a data image URL from an image src. */
function imageToData(src, callback, resize256 = false) {
    if (src.startsWith('inputs/')) {
        src = `${getImageOutPrefix()}/${src}`;
    }
    if (src.startsWith('https://image.civitai.com/')) {
        genericRequest('ForwardImageRequest', { 'url': src }, (data) => {
            if (!data.image) {
                callback(null);
                return;
            }
            imageToData(data.image, callback, resize256);
        }, 0, () => {
            callback(null);
        });
        return;
    }
    if (resize256) {
        var image = new Image();
        image.crossOrigin = 'Anonymous';
        image.onload = () => {
                let canvas = document.createElement('canvas');
                let context = canvas.getContext('2d');
                let targetMp = 256 * 256;
                let mp = image.width * image.height;
                let ratio = Math.sqrt(targetMp / mp);
                let widthFixed = Math.round(image.width * ratio);
                let heightFixed = Math.round(image.height * ratio);
                canvas.width = widthFixed;
                canvas.height = heightFixed;
                context.drawImage(image, 0, 0, widthFixed, heightFixed);
                callback(canvas.toDataURL('image/jpeg'));
        };
        image.onerror = () => {
            callback(null);
        };
        image.src = src;
    }
    else {
        let xhr = new XMLHttpRequest();
        xhr.onload = () => {
            let reader = new FileReader();
            reader.onloadend = () => {
                callback(reader.result);
            };
            reader.readAsDataURL(xhr.response);
        };
        xhr.onerror = () => {
            callback(null);
        };
        xhr.open('GET', src);
        xhr.responseType = 'blob';
        xhr.send();
    }
}

/** Takes a UTF-16 Uint8Array and returns a string. */
function decodeUtf16(data) {
    let output = [];
    for (let i = 0; i < data.length; i += 2) {
        output.push(String.fromCharCode((data[i + 1] << 8) + data[i]));
    }
    return output.join('');
}

/** Takes a UTF-16 Little Endian Uint8Array and returns a string. */
function decodeUtf16LE(data) {
    let output = [];
    for (let i = 0; i < data.length; i += 2) {
        output.push(String.fromCharCode((data[i] << 8) + data[i + 1]));
    }
    return output.join('');
}

/** Returns whether two arrays are equal. */
function arraysEqual(arr1, arr2) {
    if (arr1.length != arr2.length) {
        return false;
    }
    for (let i = 0; i < arr1.length; i++) {
        if (arr1[i] != arr2[i]) {
            return false;
        }
    }
    return true;
}

/** Returns an integer hashcode for a string. */
function hashCode(s) {
    let h;
    for(let i = 0; i < s.length; i++) {
          h = Math.imul(31, h) + s.charCodeAt(i) | 0;
    }
    return h;
}

/** Returns a human-readable string formatting of the Date object's date-time value (yyyy-MM-dd HH:mm:ss) */
function formatDateTime(date) {
    function pad(n) {
        return n < 10 ? '0' + n : n;
    }
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Escapes a string for use in a regex. */
function regexEscape(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Gets a hex string from a byte array. */
function toHexString(byteArray) {
    // Efficient method from https://stackoverflow.com/a/55426656
    let chars = new Uint8Array(byteArray.length * 2);
    const alpha = 'a'.charCodeAt(0) - 10;
    const digit = '0'.charCodeAt(0);
    let p = 0;
    for (let i = 0; i < byteArray.length; i++) {
        let nibble = byteArray[i] >>> 4;
        chars[p++] = nibble > 9 ? nibble + alpha : nibble + digit;
        nibble = byteArray[i] & 0xF;
        chars[p++] = nibble > 9 ? nibble + alpha : nibble + digit;
    }
    return String.fromCharCode.apply(null, chars);
}

/** Gets the section of a string before the last index of a given character. If the character is not present, returns the full string. */
function strBeforeLast(str, char) {
    let index = str.lastIndexOf(char);
    return index < 0 ? str : str.substring(0, index);
}

/** Returns a simple matcher function based on some asterisked text. */
function simpleAsteriskedMatcher(matcher, caseSensitive = false) {
    if (!caseSensitive) {
        matcher = matcher.toLowerCase();
    }
    let parts = matcher.split('*');
    return (text) => {
        if (!caseSensitive) {
            text = text.toLowerCase();
        }
        if (!text.startsWith(parts[0]) || !text.endsWith(parts[parts.length - 1])) {
            return false;
        }
        let index = 0;
        for (let part of parts) {
            let found = text.indexOf(part, index);
            if (found < 0) {
                return false;
            }
            index = found + part.length;
        }
        return true;
    };
}

const mimeTypeForExtension = {
    'png': 'image/png', 'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'webp': 'image/webp',
    'gif': 'image/gif', 'ico': 'image/x-icon', 'svg': 'image/svg+xml', 'mp3': 'audio/mpeg',
    'wav': 'audio/x-wav', 'js': 'application/javascript', 'ogg': 'application/ogg', 'json': 'application/json',
    'zip': 'application/zip', 'dat': 'application/octet-stream', 'css': 'text/css', 'htm': 'text/html',
    'html': 'text/html', 'txt': 'text/plain', 'yml': 'text/plain', 'fds': 'text/plain',
    'xml': 'text/xml', 'mp4': 'video/mp4', 'mpeg': 'video/mpeg', 'mov': 'video/quicktime', 'webm': 'video/webm'
};

/** Guesses the mime type for a given filename based on its extension. */
function guessMimeTypeForExtension(filename) {
    if (filename.startsWith('data:')) {
        return filename.split(';')[0].split(':')[1];
    }
    let ext = filename.split('.').pop();
    return mimeTypeForExtension[ext] || '';
}

/** Returns a mimetype if the given filename is for a video file based on the extension, or boolean false if it is not. */
function isVideoExt(filename) {
    if (filename.startsWith('data:')) {
        let semicolonIndex = filename.indexOf(';');
        let colonIndex = filename.indexOf(':');
        if (semicolonIndex >= 0 && colonIndex >= 0) {
            let mimeType = filename.substring(colonIndex + 1, semicolonIndex);
            if (mimeType == 'video/webp') {
                return false;
            }
            if (mimeType.startsWith('video/')) {
                return mimeType;
            }
        }
        return false;
    }
    let ext = filename.split('.').pop();
    if (['mp4', 'mpeg', 'mov', 'webm'].includes(ext)) {
        return `video/${ext}`;
    }
    return false;
}

/** Returns a mimetype if the given filename is for an audio file based on the extension, or boolean false if it is not. */
function isAudioExt(filename) {
    if (filename.startsWith('data:')) {
        let semicolonIndex = filename.indexOf(';');
        let colonIndex = filename.indexOf(':');
        if (semicolonIndex >= 0 && colonIndex >= 0) {
            let mimeType = filename.substring(colonIndex + 1, semicolonIndex);
            if (mimeType.startsWith('audio/')) {
                return mimeType;
            }
            return false;
        }
    }
    let ext = filename.split('.').pop();
    if (['mp3', 'wav', 'aac', 'ogg', 'flac'].includes(ext)) {
        return `audio/${ext}`;
    }
    return false;
}

/** Fetches/reads audio and returns its duration and downsampled waveform peaks. */
async function getAudioWaveformData(audio, targetBars = 600) {
    let audioBuffer;
    if (typeof AudioBuffer != 'undefined' && audio instanceof AudioBuffer) {
        audioBuffer = audio;
    }
    else {
        let source = (typeof HTMLMediaElement != 'undefined' && audio instanceof HTMLMediaElement) ? (audio.currentSrc || audio.src) : audio;
        let arrayBuffer;
        if (source instanceof ArrayBuffer) {
            arrayBuffer = source;
        }
        else if (ArrayBuffer.isView(source)) {
            arrayBuffer = source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
        }
        else if (source instanceof Blob) {
            arrayBuffer = await source.arrayBuffer();
        }
        else {
            let response = await fetch(source, { credentials: 'same-origin' });
            if (!response.ok) {
                throw new Error(`Failed to fetch audio: ${response.status}`);
            }
            arrayBuffer = await response.arrayBuffer();
        }
        let Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) {
            throw new Error('Web Audio API is unavailable');
        }
        let audioContext = new Ctx();
        try {
            audioBuffer = await audioContext.decodeAudioData(arrayBuffer.slice(0));
        }
        finally {
            audioContext.close();
        }
    }
    if (audioBuffer.numberOfChannels < 1) {
        return { duration: audioBuffer.duration, peaks: [] };
    }
    let blockSize = Math.max(1, Math.floor(audioBuffer.length / targetBars));
    let numBars = Math.ceil(audioBuffer.length / blockSize);
    let peaks = [];
    for (let i = 0; i < numBars; i++) {
        let start = i * blockSize;
        let end = Math.min(start + blockSize, audioBuffer.length);
        let peak = 0;
        for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
            let data = audioBuffer.getChannelData(c);
            for (let s = start; s < end; s++) {
                peak = Math.max(peak, Math.abs(data[s]));
            }
        }
        peaks.push(peak);
    }
    return { duration: audioBuffer.duration, peaks };
}

/** Fetches/reads audio and downsamples it into waveform peak values. */
async function getAudioWaveformPeaks(audio, targetBars = 600) {
    return (await getAudioWaveformData(audio, targetBars)).peaks;
}

/** Renders waveform peaks to a canvas. */
function renderWaveform(canvas, peaks, options = {}) {
    let width = options.width || canvas.clientWidth || canvas.width;
    let height = options.height || canvas.clientHeight || canvas.height;
    let pixelRatio = options.pixelRatio || 1;
    canvas.width = Math.floor(width * pixelRatio);
    canvas.height = Math.floor(height * pixelRatio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    let ctx = canvas.getContext('2d');
    if (!ctx) {
        return;
    }
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (options.backgroundColor) {
        ctx.fillStyle = options.backgroundColor;
        ctx.fillRect(0, 0, width, height);
    }
    let progress = Math.max(0, Math.min(1, options.progress || 0));
    let playedColor = options.playedColor || '#6cf';
    let waveformColor = options.waveformColor || 'rgba(255, 255, 255, 0.28)';
    let mid = height / 2;
    let lineHalf = 0.5;
    ctx.fillStyle = waveformColor;
    ctx.fillRect(0, mid - lineHalf, width, lineHalf * 2);
    ctx.fillStyle = playedColor;
    ctx.fillRect(0, mid - lineHalf, width * progress, lineHalf * 2);
    if (peaks && peaks.length) {
        let maxPeak = 0.0001;
        for (let peak of peaks) {
            maxPeak = Math.max(maxPeak, peak);
        }
        let maxHalfAmp = height * 0.42;
        for (let i = 0; i < peaks.length; i++) {
            let fraction = (i + 0.5) / peaks.length;
            let amplitudeScale = typeof options.amplitudeScale == 'function' ? options.amplitudeScale(fraction) : (options.amplitudeScale ?? 1);
            let norm = peaks[i] / maxPeak * Math.max(0, amplitudeScale);
            if (norm < 0.018) {
                continue;
            }
            let x0 = Math.floor((i / peaks.length) * width);
            let x1 = Math.ceil(((i + 1) / peaks.length) * width);
            ctx.fillStyle = fraction <= progress ? playedColor : waveformColor;
            ctx.fillRect(x0, mid - norm * maxHalfAmp, Math.max(1, x1 - x0), norm * maxHalfAmp * 2);
        }
    }
    if (options.hoverFraction != null && !isNaN(options.hoverFraction)) {
        let x = options.hoverFraction * width;
        if (x >= 0 && x <= width) {
            ctx.strokeStyle = options.hoverColor || 'rgba(255, 255, 255, 0.75)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x + 0.5, 0);
            ctx.lineTo(x + 0.5, height);
            ctx.stroke();
        }
    }
}

/** Renders audio as a waveform PNG data URL, with optional centered text or a waveform-to-text callback. */
async function renderWaveformImage(audio, width, height, text = '') {
    let waveform = await getAudioWaveformData(audio, width);
    let canvas = document.createElement('canvas');
    let styles = getComputedStyle(document.documentElement);
    let backgroundColor = styles.getPropertyValue('--background-soft').trim() || '#222';
    renderWaveform(canvas, waveform.peaks, {
        width,
        height,
        progress: 1,
        playedColor: styles.getPropertyValue('--emphasis').trim() || '#6cf',
        backgroundColor
    });
    if (typeof text == 'function') {
        text = text(waveform);
    }
    if (text) {
        let ctx = canvas.getContext('2d');
        ctx.font = `bold ${Math.max(12, Math.round(height * 0.09))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = backgroundColor;
        ctx.strokeText(text, width / 2, height / 2);
        ctx.fillStyle = styles.getPropertyValue('--text').trim() || '#fff';
        ctx.fillText(text, width / 2, height / 2);
    }
    return canvas.toDataURL('image/png');
}

/** Returns 'video', 'audio', or 'image' based on the file source. */
function getMediaType(src) {
    if (isVideoExt(src)) {
        return 'video';
    }
    if (isAudioExt(src)) {
        return 'audio';
    }
    return 'image';
}

/** 'string.split' with a count limit, and without the stupid misbehavior of the default JS 'string.split'. */
function splitWithTail(str, splitter, limit) {
    let parts = str.split(splitter);
    if (parts.length <= limit) {
        return parts;
    }
    limit--;
    let tail = parts.slice(limit).join(splitter);
    let result = parts.slice(0, limit);
    result.push(tail);
    return result;
}

/** Async function to sleep for a given number of milliseconds. */
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/** Copies text to the clipboard, including compensation for the very stupid secure-context rule
 * (browsers will refuse to let you use a lot of features over LAN, which makes no sense at all,
 * they were trying to push for HTTPS adoption, but that doesn't work on LAN so wtf??). */
function copyText(text) {
    if (navigator.clipboard) {
        navigator.clipboard.writeText(text);
    }
    else {
        let temp = document.createElement('textarea');
        temp.style.position = 'absolute';
        temp.style.opacity = '0';
        temp.style.left = '-999999px';
        temp.value = text;
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
    }
}

/** Measures the width of a given text in a given relative div. */
function measureText(text, relativeDiv = null) {
    relativeDiv = relativeDiv || document.body;
    let div = document.createElement('div');
    div.style.position = 'absolute';
    div.style.opacity = '0';
    div.style.left = '-999999px';
    div.innerText = text;
    relativeDiv.appendChild(div);
    let width = div.offsetWidth;
    relativeDiv.removeChild(div);
    return width;
}

/** Unzips a gzip-compressed Uint8Array. */
async function ungzip(gzippedBytes) {
    gzippedBytes = gzippedBytes.slice(0, 899);
    let ds = new DecompressionStream('gzip');
    let writer = ds.writable.getWriter();
    writer.write(gzippedBytes);
    writer.close();
    let chunks = [];
    let reader = ds.readable.getReader();
    while (true) {
        let {done, value} = await reader.read();
        if (done) {
            break;
        }
        chunks.push(value);
    }
    return new Uint8Array(chunks.reduce((acc, chunk) => [...acc, ...chunk], []));
}

/** Trims leading spaces from a string. */
function trimStartSpaces(text) {
    let count = 0;
    for (let i = 0; i < text.length; i++) {
        if (text[i] != ' ') {
            break;
        }
        count++;
    }
    return text.substring(count);
}

/** Trims trailing spaces from a string. */
function trimEndSpaces(text) {
    let count = 0;
    for (let i = text.length - 1; i >= 0; i--) {
        if (text[i] != ' ') {
            break;
        }
        count++;
    }
    return text.substring(0, text.length - count);
}

/** Trims leading and trailing spaces from a string. */
function trimSpaces(text) {
    return trimStartSpaces(trimEndSpaces(text));
}

/** Converts basic ANSI foreground color codes in already HTML-escaped text to colored spans. */
function ansiHtml(text) {
    let colors = { '30': '#000000', '31': '#cd3131', '32': '#0dbc79', '33': '#e5e510', '34': '#2472c8', '35': '#bc3fbc', '36': '#11a8cd', '37': '#e5e5e5', '90': '#666666', '91': '#f14c4c', '92': '#23d18b', '93': '#f5f543', '94': '#3b8eea', '95': '#d670d6', '96': '#29b8db', '97': '#ffffff' };
    let result = '';
    let currentColor = null;
    let i = 0;
    while (i < text.length) {
        if (text.charCodeAt(i) == 27 && text[i + 1] == '[') {
            let j = i + 2;
            while (j < text.length && text[j] != 'm') {
                j++;
            }
            if (j < text.length) {
                let codes = text.substring(i + 2, j).split(';');
                let newColor = currentColor;
                for (let code of codes) {
                    if (code == '' || code == '0') {
                        newColor = null;
                    }
                    else if (colors[code]) {
                        newColor = colors[code];
                    }
                }
                if (newColor != currentColor) {
                    if (currentColor != null) {
                        result += '</span>';
                    }
                    if (newColor != null) {
                        result += `<span style="color:${newColor}">`;
                    }
                    currentColor = newColor;
                }
                i = j + 1;
                continue;
            }
        }
        result += text[i];
        i++;
    }
    if (currentColor != null) {
        result += '</span>';
    }
    return result;
}
