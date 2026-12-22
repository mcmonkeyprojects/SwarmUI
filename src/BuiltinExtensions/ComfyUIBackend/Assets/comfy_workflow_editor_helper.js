/** If true, the workflow iframe is present. If false, the tab has never been opened, or loading failed. */
let hasComfyLoaded = false;

/** Helper class managing the "ComfyUI Torch Versions" card on the Server Info tab. */
class ComfyTorchManager {

    constructor() {
        getRequiredElementById('serverinfotabbutton').addEventListener('click', () => this.refresh());
        getRequiredElementById('servertabbutton').addEventListener('click', () => this.refresh());
        let serverInfoTab = document.getElementById('Server-Info');
        let collection = createDiv(null, 'card-collection-inline');
        this.card = createDiv('comfy_torch_card', 'card border-secondary mb-3 card-center-container');
        this.card.dataset.requiredpermission = 'view_backends_list';
        this.card.style.display = 'none';
        this.card.innerHTML = `<div class="card-header translate">ComfyUI Torch Versions</div><div class="card-body"><span class="card-text" id="comfy_torch_card_body">(Loading...)</span></div>`;
        collection.appendChild(this.card);
        serverInfoTab.appendChild(collection);
        this.bodyElem = getRequiredElementById('comfy_torch_card_body');
    }

    /** Refreshes the torch install list from the server and rebuilds the card body. */
    refresh() {
        if (!permissions.hasPermission('view_backends_list')) {
            return;
        }
        genericRequest('ComfyListTorchInstalls', {}, (data) => {
            if (!data.installs || data.installs.length == 0) {
                this.card.style.display = 'none';
                return;
            }
            this.card.style.display = '';
            let html = `<table class="simple-table"><tr><th>Install Folder</th><th>Torch Version</th><th>Backend IDs</th><th>Action</th></tr>`;
            for (let install of data.installs) {
                let action;
                if (install.can_update) {
                    action = `<button class="basic-button translate" onclick="comfyTorchManager.updateTorch(this, '${escapeHtml(install.path)}', ${install.backend_ids[0]})">Update Torch</button>`;
                }
                else {
                    action = `(None)`;
                }
                html += `<tr><td><code>${escapeHtml(install.path)}</code></td><td><code>${escapeHtml(install.torch_version)}</code></td><td>${escapeHtml(install.backend_ids.join(', '))}</td><td>${action}</td></tr>`;
            }
            html += `</table>`;
            this.bodyElem.innerHTML = html;
        });
    }

    /** Triggered by the Update Torch button, to run a torch update for one install folder. */
    updateTorch(button, path, backendId) {
        if (!confirm(`Are you sure you want to update PyTorch for the ComfyUI install at:\n${path}\n\nThis is experimental! It will take a while, download several gigabytes of data, and might even break things!`)) {
            return;
        }
        button.disabled = true;
        button.parentElement.querySelectorAll('.installing_info').forEach(e => e.remove());
        let status = createDiv(null, 'installing_info', 'Updating torch (this may take several minutes, check server logs for details)...');
        button.parentElement.appendChild(status);
        genericRequest('ComfyUpdateTorch', { 'backendId': backendId }, (data) => {
            status.innerText = 'Torch updated, backends restarting.';
            setTimeout(() => this.refresh(), 3000);
        }, 0, (e) => {
            status.innerText = 'Failed to update torch: ' + e;
            button.disabled = false;
        });
    }
}

let comfyTorchManager = new ComfyTorchManager();

/** Helper class for managing the Comfy workflow tab. */
class ComfyWorkflowHelpers {

    constructor() {
        this.imageBlockElem = getRequiredElementById('comfy_save_image_block');
        let imageHtml = makeImageInput(null, 'comfy_save_image', null, 'Image', 'Image', true, false);
        this.imageBlockElem.innerHTML = imageHtml;
        this.imageElem = getRequiredElementById('comfy_save_image');
        this.enableImageElem = getRequiredElementById('comfy_save_image_toggle');
    }
}

/** Helper instance for comfy workflow save modal, just an instance of {@link ComfyWorkflowHelpers}. */
let comfyWorkflowHelpers = new ComfyWorkflowHelpers();

let comfyButtonsArea = getRequiredElementById('comfy_workflow_buttons');

let comfyObjectData = {};

let comfyIsOutputNodeMap = {};

let comfyHasTriedToLoad = false;

let comfyAltSaveNodes = ['ADE_AnimateDiffCombine', 'VHS_VideoCombine', 'SaveAnimatedWEBP', 'SaveAnimatedPNG', 'SwarmSaveAnimatedWebpWS', 'SwarmSaveAnimationWS'];

let swarmComfyInjectedHeaderSpacer = null, swarmComfySideToolbar = null, swarmComfySidePanel = null, swarmComfyBreadcrumbs = null, swarmComfySubGraphBar = null;

let swarmComfyHasPinia = false;

/** Tries to load the ComfyUI workflow frame. */
function comfyTryToLoad() {
    if (hasComfyLoaded) {
        return;
    }
    let oldSpinner = document.getElementById('comfy_workflow_loadspinner');
    if (oldSpinner) {
        oldSpinner.remove();
    }
    hasComfyLoaded = true;
    comfyButtonsArea.style.display = 'block';
    let container = getRequiredElementById('comfy_workflow_frameholder');
    container.innerHTML = `<div id="comfy_workflow_loadspinner" class="loading-spinner"><div class="loadspin1"></div><div class="loadspin2"></div><div class="loadspin3"></div></div><iframe class="comfy_workflow_frame" id="comfy_workflow_frame" src="ComfyBackendDirect/" style="visibility:hidden;" onload="comfyOnLoadCallback()" allowtransparency="true"></iframe>`;
    uiImprover.runLoadSpinner(getRequiredElementById('comfy_workflow_loadspinner'));
}

/** Returns the ComfyUI workflow frame (or errors if not present). */
function comfyFrame() {
    return getRequiredElementById('comfy_workflow_frame');
}

/** Returns the ComfyUI Vue app object wrapper. */
function comfyVueApp() {
    return comfyFrame()?.contentWindow?.document?.querySelector('[data-v-app]')?.__vue_app__;
}

/** Returns the ComfyUI Vue app Pinia object. */
function comfyVuePinia() {
    return comfyVueApp()?.config?.globalProperties?.$pinia;
}

/** Returns the ComfyUI Vue app i18n object. */
function comfyVueAppI18n() {
    let app = comfyVueApp();
    return app?._context?.provides?.[app?.__VUE_I18N_SYMBOL__]?.global;
}

/** Edits a message in the comfy translation locale. */
function comfyVueEditLocale(key, val) {
    let i18n = comfyVueAppI18n();
    if (!i18n) {
        return;
    }
    let currentLocale = i18n.locale.value;
    let current = i18n.getLocaleMessage(currentLocale);
    let target = current;
    for (let part of key.split('.').slice(0, -1)) {
        if (!target[part]) {
            target[part] = {};
        }
        target = target[part];
    }
    target[key.split('.').pop()] = val;
    i18n.setLocaleMessage(currentLocale, current);
}

function comfyFixMenuLocation() {
    let frame = document.getElementById('comfy_workflow_frame');
    if (!frame) {
        return;
    }
    let swarmComfyMenu = getRequiredElementById('comfy_workflow_buttons_actual');
    let bodyTop = frame.contentWindow.document.querySelector('.comfyui-body-top');
    let bodyTopMenu = bodyTop ? bodyTop.querySelector('.comfyui-menu') : null;
    let tabsContainer = frame.contentWindow.document.querySelector('.workflow-tabs-container');
    if (bodyTopMenu) {
        let logo = bodyTopMenu.querySelector('.comfyui-logo-wrapper') || bodyTopMenu.querySelector('.comfyui-logo');
        if (logo && !logo.parentElement.querySelector('.swarm-injected-header-spacer')) {
            let space = document.createElement('span');
            space.className = 'swarm-injected-header-spacer';
            let offsetTarget = (swarmComfyMenu.offsetWidth < 5 ? 296 : swarmComfyMenu.offsetWidth);
            space.style.width = `${offsetTarget}px`;
            space.dataset.offsetTarget = offsetTarget;
            logo.parentElement.insertBefore(space, logo.nextSibling);
            if (!swarmComfyInjectedHeaderSpacer && localStorage.getItem('comfy_buttons_closed')) {
                setTimeout(() => {
                    comfyToggleButtonsVisible();
                }, 100);
            }
            swarmComfyInjectedHeaderSpacer = space;
        }
        swarmComfyMenu.style.top = `${logo.offsetTop}px`;
        swarmComfyMenu.style.left = `${logo.offsetLeft + logo.offsetWidth}px`;
    }
    else if (tabsContainer) {
        let child = tabsContainer.querySelector('.flex');
        if (child && !child.querySelector('.swarm-injected-header-spacer')) {
            let space = document.createElement('span');
            space.className = 'swarm-injected-header-spacer';
            let offsetTarget = (swarmComfyMenu.offsetWidth < 5 ? 296 : swarmComfyMenu.offsetWidth);
            space.style.width = `${offsetTarget}px`;
            space.style.marginRight = '15px';
            space.dataset.offsetTarget = offsetTarget;
            child.prepend(space);
            if (!swarmComfyInjectedHeaderSpacer && localStorage.getItem('comfy_buttons_closed')) {
                setTimeout(() => {
                    comfyToggleButtonsVisible();
                }, 100);
            }
            swarmComfyInjectedHeaderSpacer = space;
        }
        swarmComfyMenu.style.top = `${tabsContainer.offsetTop}px`;
        swarmComfyMenu.style.left = `${tabsContainer.offsetLeft + 5}px`;
    }
    else {
        swarmComfyMenu.style.left = '5px';
        swarmComfyMenu.style.top = '0';
        let menu = frame.contentWindow.document.querySelector('.comfy-menu');
        if (menu) {
            let rect = menu.getBoundingClientRect();
            if (rect.x < 300 && rect.y < 120) {
                menu.style.top = '150px';
            }
        }
    }
    swarmComfySidePanel = frame.contentWindow.document.querySelector('.side-bar-panel');
    if (swarmComfySidePanel) {
        swarmComfySidePanel.style.paddingTop = '60px';
    }
    swarmComfySideToolbar = frame.contentWindow.document.querySelector('.side-toolbar-container')?.querySelector('.side-tool-bar-container');
    if (swarmComfySideToolbar) {
        swarmComfySideToolbar.style.paddingTop = '60px';
    }
    swarmComfyBreadcrumbs = frame.contentWindow.document.querySelector('.p-breadcrumb-list');
    if (swarmComfyBreadcrumbs) {
        swarmComfyBreadcrumbs.style.paddingLeft = '250px';
    }
    swarmComfySubGraphBar = frame.contentWindow.document.querySelector('.subgraph-breadcrumb');
    if (swarmComfySubGraphBar) {
        swarmComfySubGraphBar.style.paddingLeft = '250px';
    }
    // Comfy frontend added an aggro warning if frontend isn't fully up to date, but Swarm keeps it behind because it so often breaks on latest
    // so let's de-aggro the message a bit.
    comfyVueEditLocale('g.versionMismatchWarningMessage', 'Frontend version mismatch. In almost all cases, this message can be safely ignored.');
    setTimeout(() => {
        // eg Version Compatibility Warning: Frontend version 1.25.10 is outdated. Backend requires 1.25.11 or higher. Visit [docs link] for update instructions.
        for (let toast of frame.contentWindow.document.querySelectorAll('.p-toast-detail')) {
            if (toast.innerText.includes('Version Compatibility Warning: Frontend version') && toast.innerText.includes('for update instructions')) {
                toast.innerText = toast.innerText.split('. ').slice(0, 2).join('. ') + '. In almost all cases, this message can be safely ignored.';
            }
        }
    }, 100);
    if (!swarmComfyHasPinia) {
        let pinia = comfyVuePinia();
        if (pinia) {
            let store = pinia._s.get('workspace');
            store.$subscribe((mutation, state) => {
                setTimeout(() => {
                    comfyFixMenuLocation();
                }, 100);
            });
            swarmComfyHasPinia = true;
        }
    }
}

setTimeout(comfyFixMenuLocation, 10 * 1000);

let comfyEnableInterval = null;

let comfyFailedToLoad = translatable(`Failed to load ComfyUI Workflow backend. The server may still be loading.`);
let comfyTryAgain = translatable(`Try Again?`);

/**
 * Callback triggered when the ComfyUI workflow frame loads.
 */
function comfyOnLoadCallback() {
    comfyReloadObjectInfo(true);
    if (comfyFrame().contentWindow.document.body.getElementsByClassName('comfy-failed-to-load').length == 1) {
        hasComfyLoaded = false;
        comfyButtonsArea.style.display = 'none';
        comfyFrame().remove();
        getRequiredElementById('comfy_workflow_frameholder').innerHTML = `<h2>${comfyFailedToLoad.get()} <button onclick="comfyTryToLoad()">${comfyTryAgain.get()}</button></h2>`;
    }
    else {
        getJsonDirect('ComfyBackendDirect/object_info', (_, data) => {
            comfyObjectData = data;
            for (let key of Object.keys(data)) {
                if (data[key].output_node) {
                    comfyIsOutputNodeMap[key] = true;
                }
            }
        });
        comfyReconfigureQuickload();
        let comfyRefreshControlInterval = setInterval(() => {
            let app = comfyFrame().contentWindow.app;
            if (!app) {
                return;
            }
            if (!app.swarmHasReplacedRefresh) {
                let origRefreshFunc = app.refreshComboInNodes.bind(app);
                app.refreshComboInNodes = async function () {
                    await new Promise(r => {
                        genericRequest('ComfyEnsureRefreshable', {}, () => r(), 0, () => r());
                    });
                    return await origRefreshFunc();
                };
                app.swarmHasReplacedRefresh = true;
            }
            comfyFrame().style.visibility = 'visible';
            let spinner = document.getElementById('comfy_workflow_loadspinner');
            if (spinner) {
                spinner.remove();
            }
            comfyFixMenuLocation();
            clearInterval(comfyRefreshControlInterval);
        }, 500);
        if (getCookie('comfy_domulti') == 'true') {
            comfyEnableInterval = setInterval(() => {
                let api = comfyFrame().contentWindow.swarmApiDirect;
                if (!api) {
                    return;
                }
                clearInterval(comfyEnableInterval);
                comfyEnableInterval = null;
                let origQueuePrompt = api.queuePrompt.bind(api);
                async function swarmQueuePrompt(number, { output, workflow }) {
                    let nodeColorMap = {};
                    for (let node of workflow.nodes) {
                        let color = node.color || 'none';
                        if (comfyIsOutputNodeMap[node.type]) {
                            let set = nodeColorMap[color] || [];
                            set.push(node.id);
                            nodeColorMap[color] = set;
                        }
                    }
                    if (Object.keys(nodeColorMap).length == 1) {
                        return await origQueuePrompt(number, { output, workflow });
                    }
                    let promises = [];
                    for (let color of Object.keys(nodeColorMap)) {
                        let ids = nodeColorMap[color];
                        let newPrompt = {};
                        function addAncestors(nodeId) {
                            if (newPrompt[nodeId]) {
                                return;
                            }
                            newPrompt[nodeId] = output[nodeId];
                            for (let input of Object.values(output[nodeId].inputs || {})) {
                                if (typeof input == 'object' && input.length == 2) {
                                    addAncestors(input[0]);
                                }
                            }
                        }
                        for (let nodeId of ids) {
                            addAncestors(nodeId);
                        }
                        newPrompt['swarm_prefer'] = promises.length;
                        let newPromise = origQueuePrompt(number, { output: newPrompt, workflow: workflow });
                        promises.push(newPromise);
                    }
                    let results = await Promise.all(promises);
                    let newOutput = results[0];
                    for (let result of results.slice(1)) {
                        if (result.node_errors && result.node_errors.length > 0) {
                            newOutput.node_errors = newOutput.node_errors.concat(result.node_errors);
                        }
                    }
                    return newOutput;
                }
                api.queuePrompt = swarmQueuePrompt;
            }, 500);
        }
    }
}

/**
 * Callback when params refresh, to re-assign object_info.
 */
function comfyReloadObjectInfo(needed = false) {
    if (!needed && !comfyObjectData && !gen_param_types.some(p => p.revalueGetter)) {
        return;
    }
    let resolve = undefined;
    let promise = new Promise(r => { resolve = r });
    getJsonDirect('ComfyBackendDirect/object_info', (_, data) => {
        comfyObjectData = data;
        if (typeof gen_param_types != 'undefined') {
            for (let param of gen_param_types) {
                if (param.revalueGetter) {
                    param.values = param.revalueGetter();
                }
            }
        }
        resolve();
    });
    return promise;
}

/**
 * Gets the current Comfy API prompt and UI Workflow file (async) then calls a callback with the (workflow, prompt).
 */
function comfyGetPromptAndWorkflow(callback) {
    comfyFrame().contentWindow.app.graphToPrompt().then(r => callback(r.workflow, r.output));
}

/**
 * Gets the current Comfy workflow prompt (async) then calls a callback with the prompt object.
 */
function comfyGetPrompt(callback) {
    comfyFrame().contentWindow.app.graphToPrompt().then(r => callback(r.output));
}

/**
 * Workaround hack, Chrome does not pass mouseup events to iframes when the mouse is outside the iframe.
 * Comfy has multiple different ways of listening to mouseups so aggressively trigger all of them. And manually force the LiteGraph handler to be safe.
 */
function comfyAggressiveMouseUp() {
    if (!hasComfyLoaded || !comfyFrame().contentWindow || !comfyFrame().contentWindow.app) {
        return;
    }
    function sendUp(elem) {
        if (elem) {
            elem.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, target: elem }));
            elem.dispatchEvent(new PointerEvent('pointerup', { isPrimary: true, bubbles: true, cancelable: true, target: elem }));
            if (elem.onmouseup) {
                elem.onmouseup();
            }
            if (elem.onpointerup) {
                elem.onpointerup();
            }
        }
    }
    sendUp(comfyFrame().contentWindow);
    sendUp(comfyFrame().contentWindow.document);
    sendUp(comfyFrame().contentWindow.document.body);
    if (comfyFrame().contentWindow.app.canvas) {
        comfyFrame().contentWindow.app.canvas.processMouseUp(new PointerEvent('pointerup', { isPrimary: true, bubbles: true, cancelable: true }));
    }
}

document.addEventListener('mouseup', function (e) {
    if (hasComfyLoaded && e.button == 0) {
        comfyAggressiveMouseUp();
    }
});

/**
 * Builds a set of pseudo-parameters for the current Comfy workflow (async) then calls a callback with the parameter set object, the API workflow, and a list of retained default parameters, as callback(params, workflow, retained).
 */
function comfyBuildParams(requireSave, callback) {
    comfyGetPromptAndWorkflow((workflow, prompt) => {
        function getFreeIdStartingAt(start) {
            let id = start;
            while (id in prompt) {
                id++;
            }
            return id;
        }
        let params = {};
        let inputPrefix = 'comfyrawworkflowinput';
        let idsUsed = [];
        function addSimpleParam(name, defVal, type, groupName, values, view_type, min, max, step, inputIdDirect, groupId, priority, visible = true, toggles = true, revalueGetter = null) {
            let inputId = inputIdDirect;
            let counter = 0;
            while (inputId in params) {
                inputId = `${inputIdDirect}${numberToLetters(counter++)}`;
            }
            let groupObj = groupId == 'primitives' ? null : {
                name: groupName,
                id: groupId,
                open: false,
                priority: priority,
                advanced: groupId != 'primitives',
                can_shrink: true,
                toggles: false
            };
            params[inputId] = {
                name: name,
                default: defVal,
                id: inputId,
                type: type,
                description: `The ${name} input for ${groupName} (${type})`,
                values: values,
                view_type: view_type,
                min: min,
                max: max,
                step: step,
                visible: visible,
                toggleable: toggles,
                priority: priority,
                advanced: false,
                feature_flag: null,
                do_not_save: false,
                revalueGetter: revalueGetter,
                no_popover: true,
                group: groupObj
            };
        }
        let labelAlterations = {};
        let nodeStatics = {};
        let nodeIdToClean = {};
        let nodeStaticUnique = [];
        let nodeLabelPaths = {};
        let nodeIsRandomize = {};
        let claimedByPrimitives = [];
        let doAutoClaim = true;
        for (let node of workflow.nodes) {
            if (node.title) {
                labelAlterations[`${node.id}`] = node.title;
            }
            // This is weird edge case hacking. There's a lot of weird values this key can hold for some reason.
            let isRandom = node.widgets_values && "includes" in node.widgets_values && node.widgets_values.includes('randomize');
            if (isRandom) {
                nodeIsRandomize[`${node.id}`] = true;
            }
            if (node.type.startsWith("SwarmInput")) {
                doAutoClaim = false;
            }
            if (node.type == 'PrimitiveNode' && node.title) {
                let colon = node.title.indexOf(':');
                if (colon > 0) {
                    let before = node.title.substring(0, colon).trim().toLowerCase();
                    if (before == "swarmui") {
                        claimedByPrimitives.push(cleanParamName(node.title.substring(colon + 1)));
                    }
                }
                let cleanTitle = cleanParamName(node.title);
                let cleaned = inputPrefix + cleanTitle;
                let id = cleaned;
                let x = 0;
                while (nodeStaticUnique.includes(node.title)) {
                    id = `${cleaned}${numberToLetters(x++)}`;
                }
                nodeStaticUnique.push(id);
                for (let links of workflow.links) {
                    if (links[1] == node.id) {
                        nodeStatics[`${links[3]}.${links[4]}`] = id;
                        nodeIdToClean[id] = node.title;
                    }
                }
            }
        }
        for (let node of workflow.nodes) {
            if (node.inputs) {
                let x = 0;
                for (let input of node.inputs) {
                    nodeLabelPaths[`${node.id}.${input.name}`] = `${node.id}.${x++}`;
                    let link = `${node.id}`;
                    if (link in labelAlterations) {
                        labelAlterations[`${node.id}.${input.name}`] = labelAlterations[link];
                    }
                }
            }
        }
        let hasSaves = false;
        let saveNodeId = null;
        let previewNodes = [];
        for (let nodeId of Object.keys(prompt)) {
            let node = prompt[nodeId];
            if (node.class_type == 'PreviewImage') {
                previewNodes.push(nodeId);
                continue;
            }
            if (node.class_type == 'SaveImage') {
                if ('SwarmSaveImageWS' in comfyObjectData && requireSave) {
                    node.class_type = 'SwarmSaveImageWS';
                    delete node.inputs['filename_prefix'];
                }
                saveNodeId = nodeId;
                hasSaves = true;
            }
            else if (node.class_type == 'SwarmSaveImageWS') {
                saveNodeId = nodeId;
                hasSaves = true;
            }
            else if (comfyAltSaveNodes.includes(node.class_type)) {
                saveNodeId = nodeId;
                hasSaves = true;
            }
            if (node.inputs) {
                for (let inputId of Object.keys(node.inputs)) {
                    let val = node.inputs[inputId];
                    if (val == null) {
                        console.log(`Null input ${inputId} on node ${nodeId} (${JSON.stringify(node)})`);
                    }
                    else if (typeof val == 'object' && val.length == 2) {
                        if (inputId == 'negative' && val[1] == 0) {
                            labelAlterations[val[0]] = 'Negative Prompt';
                        }
                        else if (inputId == 'positive' && val[1] == 0) {
                            labelAlterations[val[0]] = 'Positive Prompt';
                        }
                    }
                }
            }
        }
        if (!hasSaves && previewNodes.length > 0 && requireSave) {
            prompt[previewNodes[0]].class_type = 'SwarmSaveImageWS';
            saveNodeId = previewNodes[0];
            hasSaves = true;
            previewNodes = previewNodes.slice(1);
        }
        if (hasSaves && parseInt(saveNodeId) < 200 && requireSave) {
            let newSaveId = getFreeIdStartingAt(200);
            prompt[newSaveId] = prompt[saveNodeId];
            delete prompt[saveNodeId];
        }
        for (let preview of previewNodes) {
            delete prompt[preview];
        }
        // Special case: propagate label alterations to conditioning nodes, for ReVision workflows
        let hasFixes = true;
        while (hasFixes) {
            hasFixes = false;
            for (let nodeId of Object.keys(prompt)) {
                let node = prompt[nodeId];
                if (node.class_type == 'unCLIPConditioning' && labelAlterations[nodeId]) {
                    let inputCond = node.inputs['conditioning'];
                    if (typeof inputCond == 'object' && inputCond.length == 2 && !labelAlterations[inputCond[0]]) {
                        labelAlterations[inputCond[0]] = labelAlterations[nodeId];
                        hasFixes = true;
                    }
                }
            }
        }
        if (!hasSaves && requireSave) {
            showError('ComfyUI Workflow must have at least one SaveImage node!');
            document.getElementById('maintab_comfyworkflow').click();
            return;
        }
        let initialRetainSet = ['images', 'model', 'comfyuicustomworkflow'];
        let defaultParamsRetain = [...initialRetainSet];
        let defaultParamValue = {};
        let groups = [];
        let findConnection = (target, pos) => {
            for (let nodeId of Object.keys(prompt)) {
                let node = prompt[nodeId];
                for (let inputId of Object.keys(node.inputs)) {
                    let val = node.inputs[inputId];
                    if (typeof val == 'object' && val.length == 2 && val[0] == target && val[1] == pos) {
                        return [nodeId, inputId];
                    }
                }
            }
            return [null, null];
        };
        for (let nodeId of Object.keys(prompt)) {
            let node = prompt[nodeId];
            let groupLabel = `${labelAlterations[nodeId] || node.class_type} (Node ${nodeId})`;
            let groupId = cleanParamName(labelAlterations[nodeId] || node.class_type);
            if (groups.includes(groupId)) {
                groupId = `${groupId}${numberToLetters(parseInt(nodeId))}`;
            }
            groups.push(groupId);
            let priority = 0;
            if (groupLabel.includes('Prompt')) {
                priority = -10;
            }
            else if (groupLabel.includes('EmptyLatent')) {
                priority = -7;
            }
            else if (groupLabel.includes('KSampler')) {
                priority = -5;
            }
            if (node.class_type.startsWith('SwarmInput') && node.class_type != 'SwarmInputGroup') {
                let type = '';
                let subtype = null;
                let defaultVal = node.inputs['value'];
                let values = null;
                let doFixMe = false;
                switch (node.class_type) {
                    case 'SwarmInputInteger': type = 'integer'; doFixMe = true; break;
                    case 'SwarmInputFloat': type = 'decimal'; doFixMe = true; break;
                    case 'SwarmInputText': type = 'text'; break;
                    case 'SwarmInputModelName':
                        type = 'model';
                        subtype = node.inputs['subtype'];
                        defaultVal = defaultVal.replaceAll('\\', '/').replaceAll('.safetensors', '');
                        break;
                    case 'SwarmInputCheckpoint':
                        type = 'model';
                        subtype = 'Stable-Diffusion';
                        defaultVal = defaultVal.replaceAll('\\', '/').replaceAll('.safetensors', '');
                        break;
                    case 'SwarmInputDropdown':
                        type = 'dropdown';
                        values = node.inputs['values'].split(',').map(s => s.trim());
                        if (values.length <= 1) {
                            let [remoteNodeId, remoteInput] = findConnection(nodeId, 1);
                            if (remoteNodeId && remoteInput) {
                                let remoteNode = prompt[remoteNodeId];
                                let data = comfyObjectData[remoteNode.class_type];
                                if (data) {
                                    if (remoteInput in data.input.required) {
                                        values = data.input.required[remoteInput];
                                    }
                                    else if (remoteInput in data.input.optional) {
                                        values = data.input.optional[remoteInput];
                                    }
                                    if (values && values.length > 1 && values[0] == 'COMBO' && 'options' in values[1]) {
                                        values = values[1].options;
                                    }
                                    else {
                                        values = values[0];
                                    }
                                }
                            }
                        }
                    break;
                    case 'SwarmInputBoolean': type = 'boolean'; doFixMe = true; break;
                    case 'SwarmInputImage': type = 'image'; break;
                    case 'SwarmInputAudio': type = 'audio'; break;
                    case 'SwarmInputVideo': type = 'video'; break;
                    default: throw new Error(`Unknown SwarmInput type ${node.class_type}`);
                }
                let inputIdDirect = node.inputs['raw_id'] || cleanParamName(node.inputs['title']);
                let inputId = inputIdDirect;
                let counter = 0;
                while (inputId in params) {
                    inputId = `${inputIdDirect}${numberToLetters(counter++)}`;
                }
                let groupObj = { name: 'Ungrouped', id: 'ungrouped', open: true, priority: 0, advanced: false, toggles: false, can_shrink: false };
                if (node.inputs.group) {
                    let groupData = prompt[node.inputs.group[0]];
                    groupObj = {
                        name: groupData.inputs.title,
                        id: cleanParamName(groupData.inputs.title),
                        open: groupData.inputs.open_by_default,
                        priority: groupData.inputs.order_priority,
                        advanced: groupData.inputs.is_advanced,
                        can_shrink: groupData.inputs.can_shrink,
                        toggles: false
                    };
                }
                params[inputId] = {
                    name: node.inputs['title'],
                    id: inputId,
                    type: type,
                    subtype: subtype,
                    description: node.inputs['description'],
                    default: defaultVal,
                    values: values,
                    view_type: node.inputs['view_type'],
                    min: node.inputs['min'] || 0,
                    max: node.inputs['max'] || 0,
                    view_max: node.inputs['view_max'] || 0,
                    step: node.inputs['step'] || 0,
                    visible: true,
                    toggleable: false,
                    priority: node.inputs['order_priority'],
                    advanced: node.inputs['is_advanced'],
                    feature_flag: null,
                    do_not_save: false,
                    revalueGetter: null,
                    no_popover: node.inputs['description'].length == 0,
                    group: groupObj
                };
                if (node.class_type == 'SwarmInputImage') {
                    params[inputId].image_should_resize = node.inputs['auto_resize'];
                    params[inputId].image_always_b64 = true;
                }
                if (doFixMe) {
                    node.inputs['value'] = "%%_COMFYFIXME_${" + inputId + ":" + `${node.inputs['value']}`.replaceAll('${', '(').replaceAll('}', ')') + "}_ENDFIXME_%%";
                }
                else {
                    node.inputs['value'] = "${" + inputId + ":" + `${node.inputs['value']}`.replaceAll('${', '(').replaceAll('}', ')') + "}";
                }
            }
            function injectType(id, type) {
                if (id.startsWith(inputPrefix)) {
                    id = inputPrefix + type + id.substring(inputPrefix.length);
                }
                return id;
            }
            function makeUniqueId(id, forceUniqueId) {
                if (forceUniqueId) {
                    let count = 0;
                    while (idsUsed.includes(id)) {
                        count++;
                        id = `${id}${numberToLetters(count)}`;
                    }
                }
                return id;
            }
            function getParamDataRaw(id) {
                if (node.class_type in comfyObjectData) {
                    let possible = comfyObjectData[node.class_type].input;
                    if (possible) {
                        if ('required' in possible && possible.required && id in possible.required) {
                            return possible.required[id];
                        }
                        if ('optional' in possible && possible.optional && id in possible.optional) {
                            return possible.optional[id];
                        }
                    }
                }
                return null;
            }
            function getDropdownOptions(raw) {
                if (!raw || raw.length == 0) {
                    return null;
                }
                let opts = null;
                if (Array.isArray(raw[0])) {
                    opts = raw[0];
                }
                else if (raw.length > 1 && raw[0] == 'COMBO' && raw[1] && typeof raw[1] == 'object' && Array.isArray(raw[1].options)) {
                    opts = raw[1].options;
                }
                if (opts && opts.length > 0) {
                    return opts;
                }
                return null;
            }
            function addParam(inputId, inputIdDirect, inputLabel, val, groupId, groupLabel, forceUniqueId) {
                let paramDataRaw = getParamDataRaw(inputId);
                let revalueGetter = null;
                let type, values = null, min = -9999999999, max = 9999999999, view_type = 'normal', step = 1;
                if (typeof val == 'number') {
                    let asSeed = false;
                    if (['seed', 'noise_seed'].includes(inputId)) {
                        type = 'integer';
                        view_type = 'seed';
                        asSeed = true;
                        if (nodeId in nodeIsRandomize) {
                            val = -1;
                        }
                        if (val < 0) {
                            val = -1;
                        }
                        else if (val > max) {
                            val = parseInt(`${val}`.substring(0, `${max}`.length - 1));
                        }
                    }
                    else if (['width', 'height'].includes(inputId)) {
                        type = 'integer';
                        view_type = 'pot_slider';
                        min = 128;
                        max = 8192;
                        step = 64;
                    }
                    else if (inputId == 'denoise') {
                        type = 'decimal';
                        min = 0;
                        max = 1;
                        step = 0.05;
                        view_type = 'slider';
                    }
                    else if (inputId == 'cfg') {
                        type = 'decimal';
                        min = 1;
                        max = 50;
                        step = 0.5;
                    }
                    else if (['steps', 'start_at_step', 'end_at_step'].includes(inputId)) {
                        type = 'integer';
                        min = 0;
                        max = 10000;
                        step = 1;
                    }
                    else {
                        if (paramDataRaw && paramDataRaw[0] == 'INT' && paramDataRaw.length == 2) {
                            type = 'integer';
                            view_type = 'big';
                            min = paramDataRaw[1].min ?? min;
                            max = paramDataRaw[1].max ?? max;
                            step = paramDataRaw[1].step ?? 1;
                            if (inputId == 'batch_size' && getUserSetting('resetbatchsizetoone') && !claimedByPrimitives.includes('batchsize')) {
                                val = 1;
                            }
                        }
                        else if (paramDataRaw && paramDataRaw[0] == 'FLOAT' && paramDataRaw.length == 2) {
                            type = 'decimal';
                            view_type = 'slider';
                            min = paramDataRaw[1].min ?? min;
                            max = paramDataRaw[1].max ?? max;
                            step = paramDataRaw[1].step ?? ((max - min) * 0.01);
                        }
                        else {
                            type = 'decimal';
                        }
                    }
                    inputIdDirect = makeUniqueId(injectType(inputIdDirect, asSeed ? 'seed' : type), forceUniqueId);
                    node.inputs[inputId] = "%%_COMFYFIXME_${" + inputIdDirect + (asSeed ? "+seed" : "") + ":" + val + "}_ENDFIXME_%%";
                }
                else if (typeof val == 'string') {
                    if (doAutoClaim && node.class_type == 'SaveImage' && inputId == 'filename_prefix') {
                        node.inputs[inputId] = "${prefix:}";
                        return inputIdDirect;
                    }
                    else if (doAutoClaim && node.class_type == 'CheckpointLoaderSimple' && inputId == 'ckpt_name') {
                        if (!('model' in defaultParamValue) && !claimedByPrimitives.includes('model')) {
                            let model = node.inputs[inputId];
                            node.inputs[inputId] = "${model:" + model.replaceAll('${', '(').replaceAll('}', ')') + "}";
                            if (model.endsWith('.safetensors')) {
                                model = model.substring(0, model.length - '.safetensors'.length);
                            }
                            defaultParamValue['model'] = model.replaceAll('\\', '/');
                            return inputIdDirect;
                        }
                        type = 'model';
                        values = allModels;
                    }
                    else if (node.class_type == 'KSamplerAdvanced' && inputId in ['add_noise', 'return_with_leftover_noise']) {
                        // TODO: Should be a checkbox.
                        type = 'dropdown';
                        values = ['enable', 'disable'];
                    }
                    else if (node.class_type == 'SwarmLoadImageB64') {
                        type = 'image';
                    }
                    else {
                        let comboOptions = getDropdownOptions(paramDataRaw);
                        if (comboOptions) {
                            type = 'dropdown';
                            function fixArr(arr) {
                                arr = JSON.parse(JSON.stringify(arr));
                                for (let i = 0; i < arr.length; i++) {
                                    if (Array.isArray(arr[i])) {
                                        arr[i] = arr[i][0];
                                    }
                                }
                                return arr;
                            }
                            values = fixArr(comboOptions);
                            revalueGetter = () => {
                                let opts = getDropdownOptions(getParamDataRaw(inputId));
                                return opts ? fixArr(opts) : values;
                            };
                        }
                        else {
                            view_type = 'prompt';
                            type = 'text';
                        }
                    }
                    inputIdDirect = makeUniqueId(injectType(inputIdDirect, type), forceUniqueId);
                    node.inputs[inputId] = "${" + inputIdDirect + ":" + val.replaceAll('${', '(').replaceAll('}', ')') + "}";
                }
                else if (typeof val == 'boolean') {
                    type = 'boolean';
                    inputIdDirect = makeUniqueId(injectType(inputIdDirect, type), forceUniqueId);
                    node.inputs[inputId] = "%%_COMFYFIXME_${" + inputIdDirect + ":" + val + "}_ENDFIXME_%%";
                }
                else {
                    return inputIdDirect;
                }
                if (!idsUsed.includes(inputIdDirect)) {
                    idsUsed.push(inputIdDirect);
                    addSimpleParam(inputLabel, val, type, groupLabel, values, view_type, min, max, step, inputIdDirect, groupId, groupId == 'primitives' ? -200 : priority, true, true, revalueGetter);
                }
                return inputIdDirect;
            }
            function claimOnce(classType, paramName, fieldName, numeric) {
                if (claimedByPrimitives.includes(cleanParamName(paramName))) {
                    return false;
                }
                if (node.class_type != classType) {
                    return false;
                }
                let val = node.inputs[fieldName];
                if (typeof val != (numeric ? 'number' : 'string')) {
                    return false;
                }
                if (paramName == 'seed' && nodeId in nodeIsRandomize) {
                    val = -1;
                }
                let redirId = nodeStatics[nodeLabelPaths[`${nodeId}.${fieldName}`]];
                let useParamName = paramName;
                let paramNameClean = cleanParamName(paramName);
                let actualId = useParamName;
                let result = false;
                if (redirId) {
                    useParamName = redirId;
                    actualId = redirId;
                    let title = nodeIdToClean[redirId] || redirId.substring(inputPrefix.length);
                    let colon = title.indexOf(':');
                    if (colon > 0 && cleanParamName(title.substring(0, colon)) == 'swarmui') {
                        let reuseParam = cleanParamName(title.substring(colon + 1));
                        if (rawGenParamTypesFromServer.filter(x => x.id == reuseParam).length > 0) {
                            if (!defaultParamsRetain.includes(reuseParam)) {
                                defaultParamsRetain.push(reuseParam);
                                defaultParamValue[reuseParam] = val;
                            }
                            node.inputs[fieldName] = numeric ? "%%_COMFYFIXME_${" + reuseParam + ":" + val + "}_ENDFIXME_%%" : "${" + reuseParam + ":" + val.replaceAll('${', '(').replaceAll('}', ')') + "}";
                            return true;
                        }
                    }
                    actualId = addParam(fieldName, actualId, title, val, 'primitives', 'Primitives', false);
                }
                else if (defaultParamsRetain.includes(paramNameClean)) {
                    return false;
                }
                else {
                    defaultParamsRetain.push(paramNameClean);
                    defaultParamValue[paramNameClean] = val;
                    result = true;
                }
                node.inputs[fieldName] = numeric ? "%%_COMFYFIXME_${" + actualId + ":" + val + "}_ENDFIXME_%%" : "${" + actualId + ":" + val.replaceAll('${', '(').replaceAll('}', ')') + "}";
                return result;
            }
            claimOnce('SwarmLoraLoader', 'loras', 'lora_names', false);
            claimOnce('SwarmLoraLoader', 'loraweights', 'lora_weights', false);
            if (doAutoClaim) {
                if (claimOnce('EmptyLatentImage', 'width', 'width', true) && claimOnce('EmptyLatentImage', 'height', 'height', true) && claimOnce('EmptyLatentImage', 'batchsize', 'batch_size', true)) {
                    defaultParamsRetain.push('aspectratio', 'sidelength');
                    defaultParamValue['aspectratio'] = 'Custom';
                    continue;
                }
                claimOnce('KSampler', 'seed', 'seed', true);
                claimOnce('KSampler', 'steps', 'steps', true);
                claimOnce('KSampler', 'sampler', 'sampler_name', false);
                claimOnce('KSampler', 'scheduler', 'scheduler', false);
                claimOnce('KSampler', 'cfg_scale', 'cfg', true);
                claimOnce('KSamplerAdvanced', 'seed', 'noise_seed', true);
                claimOnce('KSamplerAdvanced', 'steps', 'steps', true);
                claimOnce('KSamplerAdvanced', 'sampler', 'sampler_name', false);
                claimOnce('KSamplerAdvanced', 'scheduler', 'scheduler', false);
                claimOnce('KSamplerAdvanced', 'cfg_scale', 'cfg', true);
                claimOnce('SwarmLoadImageB64', 'init_image', 'image_base64', false);
                claimOnce('LoadImage', 'initimage', 'image', false);
                if (node.class_type == 'CLIPTextEncode' && groupLabel.startsWith("Positive Prompt") && !defaultParamsRetain.includes('prompt') && typeof node.inputs.text == 'string') {
                    defaultParamsRetain.push('prompt');
                    defaultParamValue['prompt'] = node.inputs.text;
                    node.inputs.text = "${prompt}";
                    continue;
                }
                else if (node.class_type == 'CLIPTextEncode' && groupLabel.startsWith("Negative Prompt") && !defaultParamsRetain.includes('negativeprompt') && typeof node.inputs.text == 'string') {
                    defaultParamsRetain.push('negativeprompt');
                    defaultParamValue['negativeprompt'] = node.inputs.text;
                    node.inputs.text = "${negativeprompt}";
                    continue;
                }
            }
            for (let inputId of Object.keys(node.inputs)) {
                if (inputId == 'choose file to upload' || inputId == 'image_upload') {
                    continue;
                }
                let val = node.inputs[inputId];
                if (`${val}`.startsWith('${') || `${val}`.startsWith('%%_COMFYFIXME_${')) {
                    continue;
                }
                if (['KSampler', 'KSamplerAdvanced'].includes(node.class_type) && inputId == 'control_after_generate') {
                    continue;
                }
                if (node.class_type.startsWith('SwarmInput')) {
                    continue;
                }
                let redirId = nodeStatics[nodeLabelPaths[`${nodeId}.${inputId}`]];
                if (redirId) {
                    let title = nodeIdToClean[redirId] || redirId.substring(inputPrefix.length);
                    let colon = title.indexOf(':');
                    if (colon > 0 && cleanParamName(title.substring(0, colon)) == 'swarmui') {
                        let reuseParam = cleanParamName(title.substring(colon + 1));
                        if (rawGenParamTypesFromServer.filter(x => x.id == reuseParam).length > 0) {
                            if (!defaultParamsRetain.includes(reuseParam)) {
                                defaultParamsRetain.push(reuseParam);
                                defaultParamValue[reuseParam] = val;
                            }
                            node.inputs[inputId] = typeof val != 'string' ? "%%_COMFYFIXME_${" + reuseParam + ":" + val + "}_ENDFIXME_%%" : "${" + reuseParam + ":" + val.replaceAll('${', '(').replaceAll('}', ')') + "}";
                            continue;
                        }
                    }
                    addParam(inputId, redirId, title, val, 'primitives', 'Primitives', false);
                }
                else {
                    let inputLabel = labelAlterations[`${nodeId}.${inputId}`] || inputId;
                    let inputIdDirect = cleanParamName(`${inputPrefix}${groupLabel}${inputId}${numberToLetters(parseInt(nodeId))}`);
                    addParam(inputId, inputIdDirect, inputLabel, val, groupId, groupLabel, true);
                }
            }
        }
        addSimpleParam('comfyworkflowparammetadata', JSON.stringify(params), 'text', 'Comfy Workflow', null, 'big', 0, 1, 1, 'comfyworkflowparammetadata', 'comfyworkflow', -999999, false, false, null);
        addSimpleParam('comfyworkflowraw', JSON.stringify(prompt), 'text', 'Comfy Workflow', null, 'big', 0, 1, 1, 'comfyworkflowraw', 'comfyworkflow', -999999, false, false, null);
        let coreRetain = [];
        if (defaultParamValue['model']) {
            coreRetain.push('model');
        }
        if (defaultParamsRetain.includes('width') && defaultParamsRetain.includes('height') && (!defaultParamsRetain.includes('aspectratio') || !defaultParamsRetain.includes('sidelength'))) {
            defaultParamsRetain.push('aspectratio', 'sidelength');
            defaultParamValue['aspectratio'] = 'Custom';
        }
        for (let param of defaultParamsRetain) {
            if (!initialRetainSet.includes(param) && param in defaultParamValue) {
                coreRetain.push(param);
            }
        }
        let sorted = sortAndFixComfyParameters(params, coreRetain, false, defaultParamValue, false);
        let newParams = {};
        for (let param of sorted) {
            newParams[param.id] = param;
        }
        callback(newParams, prompt, defaultParamsRetain, defaultParamValue, workflow);
    });
}

/**
 * Updates the parameter list to match the currently ComfyUI workflow.
 */
function replaceParamsToComfy() {
    comfyBuildParams(true, (params, prompt, retained, paramVal, workflow) => {
        setComfyWorkflowInput(params, retained, paramVal, true);
    });
}

let comfyInfoSpanNotice = '<b>(Custom Comfy Workflow <button class="basic-button interrupt-button" onclick="comfyParamsDisable()">Disable</button>)</b>';

function sortAndFixComfyParameters(params, retained, applyValues = false, paramVal = null, includeAlwaysRetain = true) {
    let actualParams = [];
    for (let pid of ['comfyworkflowraw', 'comfyworkflowparammetadata']) {
        params[pid].extra_hidden = true;
        params[pid].always_first = true;
    }
    actualParams.push(params['comfyworkflowraw']); // must be first
    delete params['comfyworkflowraw'];
    let handled = {};
    for (let param of rawGenParamTypesFromServer.filter(p => retained.includes(p.id) || (p.always_retain && includeAlwaysRetain))) {
        if (paramVal && param.id in paramVal) {
            param = JSON.parse(JSON.stringify(param));
            param.default = paramVal[param.id];
        }
        actualParams.push(param);
        handled[param.id] = true;
        if (applyValues) {
            let val = paramVal[param.id];
            if (val) {
                // Comfy can do full 2^64 but that causes backend issues (can't have 2^64 *and* -1 as options, so...) so cap to 2^63
                if (param.type == 'integer' && param.view_type == 'seed' && val > 2**63) {
                    val = -1;
                }
                if (val !== null && val !== undefined) {
                    if (param.id == 'model') {
                        val = val.replaceAll('\\', '/');
                        setCookie('selected_model', val, 90);
                        forceSetDropdownValue('input_model', val);
                        forceSetDropdownValue('current_model', val);
                        let setModelVal = val;
                        setTimeout(() => {
                            setCookie('selected_model', setModelVal, 90);
                            forceSetDropdownValue('input_model', setModelVal);
                            forceSetDropdownValue('current_model', setModelVal);
                        }, 100);
                    }
                    else {
                        setCookie(`lastparam_input_${param.id}`, `${val}`, getParamMemoryDays());
                    }
                }
            }
        }
    }
    let isSortTop = p => p.id == 'prompt' || p.id == 'negativeprompt' || p.id == 'comfyworkflowraw' || p.id == 'comfyworkflowparammetadata';
    let prompt = Object.values(actualParams).filter(isSortTop);
    let otherParams = Object.values(actualParams).filter(p => !isSortTop(p));
    return sortParameterList(Object.values(params).filter(p => !handled[p.id]), prompt, otherParams);
}

function setComfyWorkflowInput(params, retained, paramVal, applyValues) {
    let stringified = JSON.stringify({params, retained, paramVal});
    try {
        localStorage.setItem('last_comfy_workflow_input', stringified);
    }
    catch (e) {
        console.log(`Failed to save comfy workflow input to local storage ${e}`);
    }
    gen_param_types = sortAndFixComfyParameters(params, retained, applyValues, paramVal, true);
    genInputs(true);
    let buttonHolder = getRequiredElementById('comfy_workflow_disable_button');
    buttonHolder.style.display = 'block';
    if (!otherInfoSpanContent.includes(comfyInfoSpanNotice)) {
        otherInfoSpanContent.push(comfyInfoSpanNotice);
        updateOtherInfoSpan();
    }
}

/**
 * Called to forced the parameter list back to default (instead of comfy-workflow-specific).
 */
function comfyParamsDisable() {
    localStorage.removeItem('last_comfy_workflow_input');
    gen_param_types = rawGenParamTypesFromServer;
    genInputs(true);
    let buttonHolder = getRequiredElementById('comfy_workflow_disable_button');
    buttonHolder.style.display = 'none';
    if (otherInfoSpanContent.includes(comfyInfoSpanNotice)) {
        otherInfoSpanContent.splice(otherInfoSpanContent.indexOf(comfyInfoSpanNotice), 1);
        updateOtherInfoSpan();
    }
}

/**
 * Called when the user wants to use the workflow (via button press) to load the workflow and tab over.
 */
function comfyUseWorkflowNow() {
    replaceParamsToComfy();
    getRequiredElementById('text2imagetabbutton').click();
}

let lastComfyMessageId = 0;

function comfyNoticeMessage(message) {
    let messageId = ++lastComfyMessageId;
    let infoSlot = getRequiredElementById('comfy_notice_slot');
    infoSlot.innerText = message;
    setTimeout(() => {
        if (lastComfyMessageId == messageId) {
            infoSlot.innerText = "";
        }
    }, 2000);
}

/**
 * Called when the user wants to save the workflow (via button press).
 */
function comfySaveWorkflowNow() {
    comfyReconfigureQuickload();
    getRequiredElementById('comfy_save_modal_replace').value = '';
    let curImg = currentImageHelper.getCurrentImage();
    comfyWorkflowHelpers.enableImageElem.checked = false;
    let run = () => {
        triggerChangeFor(comfyWorkflowHelpers.enableImageElem);
        $('#comfy_workflow_save_modal').modal('show');
    };
    if (curImg && curImg.tagName == 'IMG') {
        setMediaFileDirect(comfyWorkflowHelpers.imageElem, curImg.src, 'image', 'cur', 'cur', () => {
            comfyWorkflowHelpers.enableImageElem.checked = false;
            run();
        });
    }
    else {
        run();
    }
}

function comfyLoadByName(name) {
    comfyNoticeMessage("Loading...");
    genericRequest('ComfyReadWorkflow', { 'name': name }, (data) => {
        let workflow = data.result.workflow;
        // Note: litegraph does some dumb prototype hacks so this clone forces it to work properly
        comfyFrame().contentWindow.app.loadGraphData(comfyFrame().contentWindow.LiteGraph.cloneObject(JSON.parse(workflow)));
        comfyNoticeMessage("Loaded.");
    });
}

let comfySaveSearchPopover = null;
let comfySaveModalName = getRequiredElementById('comfy_save_modal_name');

comfySaveModalName.addEventListener('input', e => {
    let popId = `uiimprover_comfy_save_modal_name`;
    let rect = e.target.getBoundingClientRect();
    let selector = getRequiredElementById('comfy_quickload_select');
    let search = e.target.value.toLowerCase();
    let buttons = [...selector.options].filter(o => o.value && !o.value.startsWith("--") && o.value.toLowerCase().includes(search));
    buttons = buttons.map(o => { return { key: o.innerText, action: () => { e.target.value = o.value; } }; });
    if (comfySaveSearchPopover) {
        comfySaveSearchPopover.remove();
        comfySaveSearchPopover = null;
    }
    if (buttons.length > 0) {
        comfySaveSearchPopover = new AdvancedPopover(popId, buttons, false, rect.x, rect.y + e.target.offsetHeight + 6, e.target.parentElement, null, e.target.offsetHeight + 6);
    }
});
comfySaveModalName.addEventListener('keydown', e => {
    if (comfySaveSearchPopover) {
        comfySaveSearchPopover.onKeyDown(e);
    }
}, true);

/** Save button in the Save modal. */
function comfySaveModalSaveNow() {
    let saveName = comfySaveModalName.value;
    if (!saveName || !saveName.trim()) {
        alert("No name given, can't save");
        return;
    }
    let selector = getRequiredElementById('comfy_quickload_select');
    let search = saveName.toLowerCase();
    let match = [...selector.options].find(o => o.value.toLowerCase() == search);
    if (match) {
        if (!confirm(`Are you sure you want to overwrite the workflow "${match.value}"?`)) {
            return;
        }
        saveName = match.value;
    }
    let doSave = (image) => {
        $('#comfy_workflow_save_modal').modal('hide');
        comfyNoticeMessage("Saving...");
        comfyBuildParams(false, (params, prompt_text, retained, paramVal, workflow) => {
            params = JSON.parse(JSON.stringify(params));
            delete params.comfyworkflowparammetadata;
            delete params.comfyworkflowraw;
            let description = getRequiredElementById('comfy_save_description').value;
            let simpleTab = getRequiredElementById('comfy_save_enable_simple').checked;
            for (let node of workflow.nodes) {
                if (node.type == 'SwarmWorkflowDescription') {
                    description = node.widgets_values[0];
                    simpleTab = node.widgets_values[1];
                    break;
                }
            }
            let inputs = {
                'name': saveName,
                'description': description,
                'enable_in_simple': simpleTab,
                'workflow': JSON.stringify(workflow),
                'prompt': prompt_text,
                'custom_params': params,
                'param_values': paramVal,
                'image': image,
                'replace': getRequiredElementById('comfy_save_modal_replace').value
            };
            genericRequest('ComfySaveWorkflow', inputs, (data) => {
                comfyNoticeMessage("Saved!");
                comfyReconfigureQuickload();
                if (comfyWorkflowBrowser.everLoaded) {
                    comfyWorkflowBrowser.refresh();
                }
            });
        });
    };
    if (comfyWorkflowHelpers.enableImageElem.checked) {
        let imageVal = getInputVal(comfyWorkflowHelpers.imageElem);
        if (imageVal) {
            imageToData(imageVal, (dataURL) => {
                doSave(dataURL);
            }, true);
            return;
        }
        else {
            doSave('clear');
            return;
        }
    }
    doSave(null);
}

/** Cancel button in the Save modal. */
function comfyHideSaveModal() {
    getRequiredElementById('comfy_save_modal_replace').value = '';
    $('#comfy_workflow_save_modal').modal('hide');
}

/** Fills the quick-load selector with the provided values. */
function comfyFillQuickLoad(vals) {
    let selector = getRequiredElementById('comfy_quickload_select');
    selector.innerHTML = '<option value="" selected>-- Quick Load --</option>';
    for (let workflow of vals) {
        let option = document.createElement('option');
        option.innerText = workflow.name;
        selector.appendChild(option);
    }
}

/** Ensures the quick-load list is up-to-date. */
function comfyReconfigureQuickload() {
    genericRequest('ComfyListWorkflows', {}, (data) => {
        comfyFillQuickLoad(data.workflows);
    });
}

/** Triggered when the quick-load selector changes, to cause a load if needed. */
function comfyQuickloadSelectChanged() {
    let selector = getRequiredElementById('comfy_quickload_select');
    let opt = selector.options[selector.selectedIndex].value;
    if (!opt) {
        return;
    }
    comfyLoadByName(opt);
    selector.selectedIndex = 0;
}

/** Triggered when the multi-GPU selector changes, to change the setting. */
function comfyMultiGPUSelectChanged() {
    let multiGpuSelector = getRequiredElementById('comfy_multigpu_select');
    if (multiGpuSelector.value == 'all') {
        setCookie('comfy_domulti', 'true', 365);
    }
    else if (multiGpuSelector.value == 'reserve') {
        setCookie('comfy_domulti', 'reserve', 365);
    }
    else if (multiGpuSelector.value == 'queue') {
        setCookie('comfy_domulti', 'queue', 365);
    }
    else if (multiGpuSelector.value == 'none') {
        deleteCookie('comfy_domulti');
    }
    multiGpuSelector.selectedIndex = 0;
    let container = getRequiredElementById('comfy_workflow_frameholder');
    container.innerHTML = '';
    hasComfyLoaded = false;
    if (comfyEnableInterval != null) {
        clearInterval(comfyEnableInterval);
        comfyEnableInterval = null;
    }
    comfyTryToLoad();
}

/** Button to get the buttons out of the way. */
function comfyToggleButtonsVisible() {
    let button = getRequiredElementById('comfy_buttons_closer');
    let area = getRequiredElementById('comfy_buttons_closeable_area');
    if (area.style.display == 'none') {
        area.style.display = '';
        button.innerHTML = '&#x2B9D;';
        area.parentElement.classList.remove('comfy_buttons_closeable_area_closed');
        if (swarmComfyInjectedHeaderSpacer) {
            swarmComfyInjectedHeaderSpacer.style.width = `${swarmComfyInjectedHeaderSpacer.dataset.offsetTarget}px`;
        }
        if (swarmComfySidePanel) {
            swarmComfySidePanel.style.paddingTop = '60px';
        }
        if (swarmComfySideToolbar) {
            swarmComfySideToolbar.style.paddingTop = '60px';
        }
        if (swarmComfyBreadcrumbs) {
            swarmComfyBreadcrumbs.style.paddingLeft = '250px';
        }
        if (swarmComfySubGraphBar) {
            swarmComfySubGraphBar.style.paddingLeft = '250px';
        }
        localStorage.removeItem('comfy_buttons_closed');
    }
    else {
        area.style.display = 'none';
        button.innerHTML = '&#x2B9F;';
        area.parentElement.classList.add('comfy_buttons_closeable_area_closed');
        if (swarmComfyInjectedHeaderSpacer) {
            swarmComfyInjectedHeaderSpacer.style.width = `30px`;
        }
        if (swarmComfySidePanel) {
            swarmComfySidePanel.style.paddingTop = '0';
        }
        if (swarmComfySideToolbar) {
            swarmComfySideToolbar.style.paddingTop = '0';
        }
        if (swarmComfyBreadcrumbs) {
            swarmComfyBreadcrumbs.style.paddingLeft = '0';
        }
        if (swarmComfySubGraphBar) {
            swarmComfySubGraphBar.style.paddingLeft = '0';
        }
        localStorage.setItem('comfy_buttons_closed', 'true');
    }
}

/** Triggered when the 'import from generate tab' button is clicked. */
function comfyImportWorkflow() {
    genericRequest('ComfyGetGeneratedWorkflow', getGenInput(), (data) => {
        if (!data.workflow) {
            showError('No workflow found.');
            return;
        }
        comfyFrame().contentWindow.app.loadApiJson(comfyFrame().contentWindow.LiteGraph.cloneObject(JSON.parse(data.workflow)));
    });
}

getRequiredElementById('maintab_comfyworkflow').addEventListener('click', comfyTryToLoad);

featureSetChangedCallbacks.push(() => {
    let hasAny = currentBackendFeatureSet.includes('comfyui');
    getRequiredElementById('maintab_comfyworkflow').style.display = hasAny ? 'block' : 'none';
    if (hasAny && !comfyHasTriedToLoad) {
        comfyHasTriedToLoad = true;
        comfyReloadObjectInfo(false);
    }
    if (isVisible(getRequiredElementById('Server-Info'))) {
        comfyTorchManager.refresh();
    }
});

function comfyListWorkflowsForBrowser(path, isRefresh, callback, depth) {
    genericRequest('ComfyListWorkflows', {}, (data) => {
        let relevant = data.workflows.filter(w => w.name.startsWith(path));
        let workflowsWithSlashes = relevant.map(w => w.name.substring(path.length)).map(w => w.startsWith('/') ? w.substring(1) : w).filter(w => w.includes('/'));
        let preSlashes = workflowsWithSlashes.map(w => w.substring(0, w.lastIndexOf('/')));
        let fixedFolders = preSlashes.map(w => w.split('/').map((_, i, a) => a.slice(0, i + 1).join('/'))).flat();
        let deduped = [...new Set(fixedFolders)];
        let folders = deduped.sort((a, b) => b.toLowerCase().localeCompare(a.toLowerCase()));
        let mapped = relevant.map(f => {
            return { 'name': f.name, 'data': f };
        });
        callback(folders, mapped);
    });
}

function comfyDescribeWorkflowForBrowser(workflow) {
    let buttons = [
        {
            label: 'Replace',
            onclick: (e) => {
                getRequiredElementById('comfy_save_modal_name').value = workflow.name;
                getRequiredElementById('comfy_save_description').value = workflow.data.description;
                getRequiredElementById('comfy_save_enable_simple').checked = workflow.data.enable_in_simple;
                comfySaveWorkflowNow();
                getRequiredElementById('comfy_save_modal_replace').value = workflow.name;
            }
        },
        {
            label: 'Delete',
            onclick: (e) => {
                comfyNoticeMessage("Deleting...");
                genericRequest('ComfyDeleteWorkflow', {'name': workflow.name}, data => {
                    comfyNoticeMessage("Deleted.");
                    e.remove();
                });
            }
        }
    ];
    return { name: workflow.name, description: `<b>${escapeHtmlNoBr(workflow.name)}</b><br>${safeHtmlOnly(workflow.data.description ?? "")}`, image: workflow.data.image, buttons: buttons, className: '', searchable: `${workflow.name}\n${workflow.description}` };
}

function comfySelectWorkflowForBrowser(workflow) {
    comfyLoadByName(workflow.name);
}

let comfyWorkflowBrowser = new GenPageBrowserClass('comfy_workflow_browser_container', comfyListWorkflowsForBrowser, 'comfyworkflowbrowser', 'Small Thumbnails', comfyDescribeWorkflowForBrowser, comfySelectWorkflowForBrowser);
comfyWorkflowBrowser.folderTreeVerticalSpacing = '6rem';
comfyWorkflowBrowser.splitterMinWidth = 375;

/**
 * Called when the user wants to browse their workflows (via button press).
 */
function comfyBrowseWorkflowsNow() {
    let holder = getRequiredElementById('comfy_workflow_topbar_holder');
    let button = getRequiredElementById('comfy_workflow_browse_button');
    let frameholder = getRequiredElementById('comfy_workflow_frameholder');
    if (holder.style.display == 'none') {
        holder.style.display = 'block';
        if (comfyWorkflowBrowser.everLoaded) {
            comfyWorkflowBrowser.update(false);
        }
        else {
            comfyWorkflowBrowser.navigate('');
        }
        button.innerText = translate('Hide Workflows');
        frameholder.style.height = 'calc(100% - 20rem)';
    }
    else {
        holder.style.display = 'none';
        button.innerText = translate('Browse Workflows');
        frameholder.style.height = '100%';
    }
}

let comfyTabBody = getRequiredElementById('comfyworkflow');
let wasComfyTabActive = comfyTabBody.classList.contains('show');

/** Workaround browser-specific comfy canvas bugs. */
function comfyDoCanvasFreeze() {
    if (!hasComfyLoaded) {
        return;
    }
    let frame = comfyFrame();
    let canvas = frame?.contentWindow?.comfyAPI?.app?.app?.canvas;
    if (!canvas) {
        return;
    }
    if (comfyTabBody.classList.contains('show')) {
        comfyTabBody.classList.remove('comfy_tab_hackhide');
    }
    else {
        comfyTabBody.classList.add('comfy_tab_hackhide');
    }
}

const observer = new MutationObserver((mutations) => {
    for (let mutation of mutations) {
        if (mutation.type === 'attributes' && mutation.attributeName === 'class') {
            let isActive = comfyTabBody.classList.contains('show');
            if (wasComfyTabActive != isActive) {
                comfyDoCanvasFreeze();
            }
            wasComfyTabActive = isActive;
        }
    }
});

observer.observe(comfyTabBody, { attributes: true });

/**
 * Prep-callback that can restore the last comfy workflow input you had.
 */
function comfyCheckPrep() {
    let lastComfyWorkflowInput = localStorage.getItem('last_comfy_workflow_input');
    if (lastComfyWorkflowInput) {
        let {params, retained, paramVal} = JSON.parse(lastComfyWorkflowInput);
        setComfyWorkflowInput(params, retained, paramVal, false);
    }
    metadataKeyFormatCleaners.push(key => {
        if (key.startsWith('comfyrawworkflowinput')) {
            key = key.substring('comfyrawworkflowinput'.length);
            for (let type of ['decimal', 'seed', 'integer', 'string']) {
                if (key.startsWith(type)) {
                    key = key.substring(type.length);
                    break;
                }
            }
        }
        return key;
    });
}

sessionReadyCallbacks.push(comfyCheckPrep);
