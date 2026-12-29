let serverSettingsContainer = getRequiredElementById('server_settings_container');
let userSettingsContainer = getRequiredElementById('user_settings_container');

let userSettingsData = {
    known: {},
    altered: {}
};

let serverSettingsData = {
    known: {},
    altered: {}
};

/** Checks for common mistakes in settings values. */
function isSettingWrongLooking(id, value) {
    if (['paths.sdmodelfolder', 'paths.sdlorafolder', 'paths.sdvaefolder', 'paths.sdembeddingfolder', 'paths.sdcontrolnetsfolder', 'paths.sdclipfolder', 'paths.sdclipvisionfolder'].includes(id)) {
        if ((value.includes('/') || value.includes('\\')) && !value.includes(';')) {
            let roots = document.getElementById('serversettings_paths.modelroot').value.split(';').map(x => x.trim());
            if (roots.some(x => value.startsWith(x))) {
                return true;
            }
        }
    }
    return false;
}

function buildSettingsMenu(container, data, prefix, tracker) {
    let content = '';
    let runnables = [];
    let keys = [];
    function addBlock(block, blockPrefix = '') {
        let groups = Object.keys(block).filter(x => block[x].type == 'group');
        let settings = Object.keys(block).filter(x => block[x].type != 'group');
        for (let setting of settings) {
            let data = block[setting];
            let settingFull = `${blockPrefix}${setting}`;
            let visible = setting != 'language';
            let viewType = 'normal';
            if (data.is_secret) {
                viewType = 'secret';
            }
            let fakeParam = { feature_flag: null, type: data.type, id: settingFull, name: data.name, description: data.description, default: data.value, min: null, max: null, step: null, toggleable: false, view_type: viewType, values: data.values, visible: visible, value_names: data.value_names };
            let result = getHtmlForParam(fakeParam, prefix);
            content += result.html;
            keys.push(settingFull);
            tracker.known[settingFull] = data;
            if (result.runnable) {
                runnables.push(result.runnable);
            }
        }
        for (let setting of groups) {
            let data = block[setting];
            let settingFull = `${blockPrefix}${setting}`;
            content += `<div class="input-group input-group-open settings-group" id="auto-group-${prefix}${settingFull}"><span id="input_group_${prefix}${settingFull}" class="input-group-header input-group-shrinkable group-label"><span class="header-label-wrap"><span class="auto-symbol">&#x2B9F;</span><span class="header-label">${translateableHtml(data.name)}: ${safeHtmlOnly(data.description, true)}</span></span></span><div class="input-group-content" id="input_group_content_${prefix}${settingFull}">`;
            for (let i = 0; i < data.description.split('\n').length - 1; i++) {
                content += '<br>';
            }
            addBlock(data.value, `${settingFull}.`);
            content += '</div></div>';
        }
    }
    addBlock(data);
    container.innerHTML = content;
    applyTranslations(container);
    for (let runnable of runnables) {
        runnable();
    }
    let confirmer = getRequiredElementById(`${prefix}confirmer`);
    for (let key of keys) {
        let elem = getRequiredElementById(prefix + key);
        elem.addEventListener('input', () => {
            let value = null;
            if (elem.type == 'checkbox') {
                value = elem.checked;
            }
            else {
                value = elem.value;
            }
            if (isSettingWrongLooking(key, value)) {
                elem.classList.add('setting-looks-wrong');
                elem.title = "This setting looks wrong. Double-check the docs in the '?' button.";
            }
            else {
                elem.classList.remove('setting-looks-wrong');
                elem.title = '';
            }
            if (value == tracker.known[key].value) {
                delete tracker.altered[key];
            }
            else {
                tracker.altered[key] = value;
            }
            let count = Object.keys(tracker.altered).length;
            getRequiredElementById(`${prefix}edit_count`).innerText = count;
            confirmer.style.display = count == 0 ? 'none' : 'block';
        });
    }
    for (let key of keys) {
        let elem = getRequiredElementById(prefix + key);
        if (isSettingWrongLooking(key, getInputVal(elem))) {
            elem.classList.add('setting-looks-wrong');
            elem.title = "This setting looks wrong. Double-check the docs in the '?' button.";
        }
        let settingData = tracker.known[key];
        if (settingData.default_value === undefined || settingData.default_value === null || settingData.is_secret) {
            continue;
        }
        let autoInput = findParentOfClass(elem, 'auto-input');
        let resetIcon = document.createElement('span');
        resetIcon.className = 'setting-reset-to-default';
        resetIcon.title = `Reset to default (${settingData.default_value})`;
        resetIcon.innerHTML = '&#x21BA;';
        resetIcon.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (elem.type == 'checkbox') {
                elem.checked = `${settingData.default_value}` == 'true';
            }
            else {
                elem.value = settingData.default_value;
            }
            triggerChangeFor(elem);
        });
        let nameElem = autoInput.querySelector('.auto-input-name');
        nameElem.parentElement.insertBefore(resetIcon, nameElem.nextSibling);
        function updateResetIconVisibility() {
            let val = elem.type == 'checkbox' ? elem.checked : elem.value;
            resetIcon.classList.toggle('setting-reset-nonvalid', `${val}` == `${settingData.default_value}`);
        }
        updateResetIconVisibility();
        elem.addEventListener('input', updateResetIconVisibility);
        elem.addEventListener('change', updateResetIconVisibility);
    }
}

/** Returns the current value of the specified user setting (by ID). */
function getUserSetting(id, def = 'require') {
    id = id.toLowerCase();
    let elem = document.getElementById(`usersettings_${id}`);
    if (!elem) {
        if (def == 'require') {
            throw new Error(`Unknown user setting: ${id}`);
        }
        return def;
    }
    if (elem.type == 'checkbox') {
        return elem.checked;
    }
    else {
        return elem.value;
    }
}

function aggressivelySetTheme(them_id) {
    let themeSelectorElement = getRequiredElementById('usersettings_ui.theme');
    themeSelectorElement.value = them_id;
    triggerChangeFor(themeSelectorElement);
    save_user_settings();
}

function applyThemeSetting(theme_info) {
    setTimeout(() => {
        let themeSelectorElement = getRequiredElementById('usersettings_ui.theme');
        function setTheme() {
            let theme_id = themeSelectorElement.value;
            let theme = theme_info[theme_id];
            setCookie('sui_theme_id', theme_id, 365);
            let themeCss = document.head.querySelectorAll('.theme_sheet_header');
            let oldPaths = Array.from(themeCss).map(x => x.href.split('?')[0]);
            if (theme.css_paths.map(p => p.split('?')[0]).every(x => oldPaths.some(o => o.endsWith(x)))) {
                return;
            }
            let siteHeader = getRequiredElementById('sitecssheader');
            let varyInfo = siteHeader.href.split('?')[1];
            getRequiredElementById('bs_theme_header').href = theme.is_dark ? '/css/bootstrap.min.css' : '/css/bootstrap_light.min.css';
            themeCss.forEach(x => x.remove());
            let newTheme = theme.css_paths.map(p => p.includes('?') ? p : `${p}?${varyInfo}`).map(path => `<link class="theme_sheet_header" rel="stylesheet" href="${path}" />`).join('\n');
            document.head.insertAdjacentHTML('beforeend', newTheme);
        }
        themeSelectorElement.addEventListener('change', setTheme);
        setTheme();
    }, 1);
}

function loadUserSettings(callback = null) {
    genericRequest('GetUserSettings', {}, data => {
        if (coreModelMap['VAE'] != null) {
            for (let setting of Object.keys(data.settings.vaes.value).filter(x => x.startsWith('default') && x.endsWith('vae'))) {
                data.settings.vaes.value[setting].values = ['None'].concat(coreModelMap['VAE']);
            }
        }
        let languageDropdown = findParentOfClass(getRequiredElementById('language_dropdown_link'), 'auto-input');
        buildSettingsMenu(userSettingsContainer, data.settings, 'usersettings_', userSettingsData);
        applyThemeSetting(data.themes);
        // Build a second time to self-apply settings
        buildSettingsMenu(userSettingsContainer, data.settings, 'usersettings_', userSettingsData);
        let languageInput = findParentOfClass(getRequiredElementById('usersettings_ui.language'), 'auto-input');
        languageInput.style.display = 'none';
        languageInput.before(languageDropdown);
        if (callback) {
            callback();
        }
    });
}

function loadServerSettings() {
    genericRequest('ListServerSettings', {}, data => {
        buildSettingsMenu(serverSettingsContainer, data.settings, 'serversettings_', serverSettingsData);
        toggleGroupOpen(getRequiredElementById('input_group_serversettings_defaultuser'), false);
    });
}

function loadSettingsEditor() {
    if (permissions.hasPermission('read_server_settings')) {
        loadServerSettings();
    }
    loadUserSettings(() => {
        let inputBatchSize = document.getElementById('input_batchsize');
        let shouldResetBatch = getUserSetting('ui.parameters.resetbatchsizetoone', false);
        if (inputBatchSize && shouldResetBatch) {
            inputBatchSize.value = 1;
            triggerChangeFor(inputBatchSize);
        }
        genInputs(true);
    });
}

document.getElementById('serverconfigtabbutton').addEventListener('click', loadServerSettings);
document.getElementById('usersettingstabbutton').addEventListener('click', () => loadUserSettings());

sessionReadyCallbacks.push(loadSettingsEditor);

function save_user_settings() {
    genericRequest('ChangeUserSettings', { settings: userSettingsData.altered }, data => {
        getRequiredElementById(`usersettings_confirmer`).style.display = 'none';
        loadUserSettings();
        loadUserData();
    });
}

function save_server_settings() {
    genericRequest('ChangeServerSettings', { settings: serverSettingsData.altered }, data => {
        getRequiredElementById(`serversettings_confirmer`).style.display = 'none';
        loadServerSettings();
    });
}

function doSettingsReset(prefix, tracker) {
    for (let setting of Object.keys(tracker.altered)) {
        let data = tracker.known[setting];
        let element = getRequiredElementById(prefix + setting);
        if (data.type == 'boolean') {
            element.checked = data.value;
        }
        else {
            element.value = data.value;
        }
    }
    tracker.altered = {};
    let confirmer = getRequiredElementById(`${prefix}confirmer`);
    confirmer.style.display = 'none';
}

function cancel_server_settings_edit() {
    doSettingsReset('serversettings_', serverSettingsData);
}

function cancel_user_settings_edit() {
    doSettingsReset('usersettings_', serverSettingsData);
}
