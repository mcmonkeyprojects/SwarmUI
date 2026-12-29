language = getCookie("display_language");
translate_keys = {};
language_data = {};
known_translatables = Object.create(null);

class Translatable {
    constructor(key) {
        this.key = key;
        known_translatables[key] = this;
    }

    get() {
        return translate(this.key);
    }

    /** Sets the same translatable hint on an input and its tooltip. */
    setPlaceholderAndTitle(elem) {
        elem.dataset.pretranslated_placeholder = this.key;
        elem.dataset.pretranslated_title = this.key;
        elem.placeholder = this.get();
        elem.title = elem.placeholder;
    }
}

let neverTranslateCodes = [
    '192.168.', // addresses (eg backends list)
    '--listen', // args (eg backends list)
    'test/', 'tests/', 'Bad/', // test file paths
    'GeForce RTX', // hardware (eg server info resources)
    'Stable Diffusion XL 1.0 Base', // Models list data
    'sdxlofficial/', // presets list
    'raw/2024-', 'raw/2025-', 'raw/2026-', '2026-' // history list
]

/** Safety check for known text keys that definitely shouldn't be translated */
function validateTranslationSafety(text, context) {
    if (text == null || text == "") {
        return true;
    }
    if (neverTranslateCodes.some(code => text.includes(code))) {
        console.log(`ERROR BAD TRANSLATION CALL ${text} translated in context '${context}' at stack ${new Error().stack}`);
        return true;
    }
    return false;
}

function translate(text) {
    if (validateTranslationSafety(text, "translate")) {
        return text;
    }
    return text.split('\n').map(line => {
        let key = line.trim();
        return key ? line.replace(key, translateKey) : line;
    }).join('\n');
}

/** Looks up one trimmed line and records missing translations. */
function translateKey(text) {
    let result = translate_keys[text];
    if (!result) {
        translate_keys[text] = "";
        return text;
    }
    return result;
}

function translatable(key) {
    return known_translatables[key] ?? new Translatable(key);
}

function debugSubmitTranslatables() {
    let keys = Object.keys(translate_keys).concat(Object.keys(known_translatables));
    keys = keys.flatMap(key => key.split('\n')).map(line => line.trim()).filter(key => key != '');
    genericRequest('DebugLanguageAdd', { set: keys }, data => { });
}

function applyTranslations(root = null) {
    if (!language_data || !language_data.local_name) {
        return;
    }
    let dropdown = document.getElementById('language_dropdown_link');
    if (dropdown) {
        let newHtml = `<img class="translate-img" src="imgs/flags/${language_data.code}.jpg" /> ${escapeHtml(language_data.local_name)}`;
        if (dropdown.innerHTML != newHtml) { // try to avoid reload flicker
            dropdown.innerHTML = newHtml;
        }
    }
    if (root == null) {
        root = document;
    }
    function doTranslateNow(elem) {
        let title = elem.dataset.pretranslated_title || elem.title;
        if (elem.title && !validateTranslationSafety(title, `element title ${elem.id}`)) {
            let translated = translate(title);
            if (translated != elem.title) {
                elem.dataset.pretranslated_title = title;
                elem.title = translated;
            }
        }
        if (elem.placeholder) {
            if (validateTranslationSafety(elem.dataset.pretranslated_placeholder || elem.placeholder, `element placeholder ${elem.id}`)) {
                return;
            }
            let translated = (elem.dataset.pretranslated_placeholder || elem.placeholder).split(/<[^>]*>/).map(translate).join('');
            if (translated == elem.placeholder) {
                return;
            }
            if (!elem.dataset.pretranslated_placeholder) {
                elem.dataset.pretranslated_placeholder = elem.placeholder;
            }
            elem.placeholder = translated;
            return; // placeholdered elements are text inputs, ie don't replace content
        }
        if (elem.textContent && !elem.classList.contains("translate-no-text")) {
            if (validateTranslationSafety(elem.dataset.pretranslated || elem.innerHTML, `element textContent ${elem.id}`)) {
                return;
            }
            for (let node of getTextNodesIn(elem)) {
                if (node.nodeType != Node.TEXT_NODE || node.parentElement.closest('.translate, .translate-no-text') != elem) {
                    continue;
                }
                let data = elem.firstChild == node && elem.lastChild == node ? elem.dataset : node;
                let original = data.pretranslated ?? node.textContent;
                let translated = translate(original);
                if (translated != node.textContent) {
                    data.pretranslated = original;
                    elem.dataset.textContentWasTranslated = true;
                    node.textContent = translated;
                }
            }
        }
    }
    for (let elem of root.querySelectorAll(".translate")) {
        doTranslateNow(elem);
    }
}

function loadAndApplyTranslations() {
    genericRequest('GetLanguage', { language: language }, data => {
        language_data = data.language;
        translate_keys = data.language.keys;
        applyTranslations();
    });
}

function changeLanguage(code) {
    language = code;
    setCookie("display_language", code, 365);
    let langSetting = document.getElementById('usersettings_ui.language');
    if (langSetting) {
        langSetting.value = code;
        triggerChangeFor(langSetting);
        save_user_settings();
    }
    let installerSetting = document.getElementById('installer_language');
    if (installerSetting) {
        installerSetting.value = code;
        triggerChangeFor(installerSetting);
    }
    loadAndApplyTranslations();
}

function translateableHtml(key) {
    return key.split(/(<[^>]*>)/).map((part, i) => {
        if (i % 2 || !part.trim()) {
            return part;
        }
        return `<span class="translate" data-pretranslated="${part}">${translate(part)}</span>`;
    }).join('');
}
