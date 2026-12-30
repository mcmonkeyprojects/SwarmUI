
/** Central helper class to handle the 'image full view' modal. */
class ImageFullViewHelper {
    constructor() {
        this.zoomRate = 1.1;
        this.modal = getRequiredElementById('image_fullview_modal');
        this.content = getRequiredElementById('image_fullview_modal_content');
        this.modalJq = $('#image_fullview_modal');
        this.noClose = false;
        document.addEventListener('click', (e) => {
            if (e.target.tagName == 'BODY') {
                return; // it's impossible on the genpage to actually click body, so this indicates a bugged click, so ignore it
            }
            if (!this.noClose && this.modal.style.display == 'block' && !findParentOfClass(e.target, 'imageview_popup_modal_undertext') && !findParentOfClass(e.target, 'video-controls') && !findParentOfClass(e.target, 'audio-controls') && !findParentOfClass(e.target, 'audio-waveform-wrap') && !findParentOfClass(e.target, 'image_fullview_extra_buttons')) {
                this.close();
                e.preventDefault();
                e.stopPropagation();
                return false;
            }
            this.noClose = false;
        }, true);
        this.modalJq.on('hidden.bs.modal', () => {
            this.close();
        });
        this.lastMouseX = 0;
        this.lastMouseY = 0;
        this.isDragging = false;
        this.didDrag = false;
        this.isPinching = false;
        this.lastPinchDist = 0;
        this.lastPinchMidX = 0;
        this.lastPinchMidY = 0;
        this.content.addEventListener('wheel', this.onWheel.bind(this));
        this.content.addEventListener('mousedown', this.onMouseDown.bind(this));
        this.content.addEventListener('touchstart', this.onTouchStart.bind(this), { passive: false });
        this.content.addEventListener('touchmove', this.onTouchMove.bind(this), { passive: false });
        this.content.addEventListener('touchend', this.onTouchEnd.bind(this));
        this.content.addEventListener('touchcancel', this.onTouchEnd.bind(this));
        document.addEventListener('mouseup', this.onGlobalMouseUp.bind(this));
        document.addEventListener('mousemove', this.onGlobalMouseMove.bind(this));
        this.fixButtonDelay = null;
        this.lastClosed = 0;
        this.showMetadata = true;
        this.didPasteState = false;
    }

    getImgOrContainer() {
        return getRequiredElementById('imageview_popup_modal_img');
    }

    getImg() {
        let container = this.getImgOrContainer();
        if (container.classList.contains('video-container')) {
            return container.querySelector('video');
        }
        if (container.classList.contains('audio-container')) {
            return container.querySelector('audio');
        }
        return container;
    }

    getHeightPercent() {
        return parseFloat((this.getImgOrContainer().style.height || '100%').replaceAll('%', ''));
    }

    getImgLeft() {
        return parseFloat((this.getImgOrContainer().style.left || '0').replaceAll('px', ''));
    }

    getImgTop() {
        return parseFloat((this.getImgOrContainer().style.top || '0').replaceAll('px', ''));
    }

    /** True if a pointer event is on the image wrap (not media controls / modifiers). */
    isImageWrapGesture(e) {
        return findParentOfClass(e.target, 'imageview_modal_imagewrap') && !findParentOfClass(e.target, 'video-controls') && !findParentOfClass(e.target, 'audio-controls') && !findParentOfClass(e.target, 'audio-waveform-wrap') && !e.ctrlKey && !e.shiftKey;
    }

    onMouseDown(e) {
        if (this.modal.style.display != 'block') {
            return;
        }
        if (e.button == 2) { // right-click
            return;
        }
        if (!this.isImageWrapGesture(e)) {
            return;
        }
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.isDragging = true;
        this.getImgOrContainer().style.cursor = 'grabbing';
        e.preventDefault();
        e.stopPropagation();
    }

    onGlobalMouseUp(e) {
        if (!this.isDragging) {
            return;
        }
        this.getImgOrContainer().style.cursor = 'grab';
        this.isDragging = false;
        this.noClose = this.didDrag;
        this.didDrag = false;
    }

    /** Distance between two touch points. */
    touchDistance(a, b) {
        let dx = a.clientX - b.clientX;
        let dy = a.clientY - b.clientY;
        return Math.sqrt(dx * dx + dy * dy);
    }

    onTouchStart(e) {
        if (this.modal.style.display != 'block' || !this.isImageWrapGesture(e)) {
            return;
        }
        if (e.touches.length >= 2) {
            this.isPinching = true;
            this.isDragging = false;
            this.lastPinchDist = this.touchDistance(e.touches[0], e.touches[1]);
            this.lastPinchMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
            this.lastPinchMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
            e.preventDefault();
            e.stopPropagation();
        }
        else if (e.touches.length == 1 && !this.isPinching) {
            this.lastMouseX = e.touches[0].clientX;
            this.lastMouseY = e.touches[0].clientY;
            this.isDragging = true;
        }
    }

    onTouchMove(e) {
        if (this.isPinching && e.touches.length >= 2) {
            e.preventDefault();
            e.stopPropagation();
            let dist = this.touchDistance(e.touches[0], e.touches[1]);
            let midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
            let midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
            if (this.lastPinchDist > 0) {
                this.zoomAround(midX, midY, dist / this.lastPinchDist);
            }
            this.moveImg(midX - this.lastPinchMidX, midY - this.lastPinchMidY);
            this.lastPinchDist = dist;
            this.lastPinchMidX = midX;
            this.lastPinchMidY = midY;
            this.didDrag = true;
        }
        else if (this.isDragging && e.touches.length == 1) {
            let xDiff = e.touches[0].clientX - this.lastMouseX;
            let yDiff = e.touches[0].clientY - this.lastMouseY;
            if (!this.didDrag && Math.abs(xDiff) < 2 && Math.abs(yDiff) < 2) {
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            this.detachImg();
            this.lastMouseX = e.touches[0].clientX;
            this.lastMouseY = e.touches[0].clientY;
            this.moveImg(xDiff, yDiff);
            this.didDrag = true;
        }
    }

    onTouchEnd(e) {
        if (e.touches.length < 2) {
            this.isPinching = false;
            this.lastPinchDist = 0;
        }
        if (e.touches.length == 1) {
            this.lastMouseX = e.touches[0].clientX;
            this.lastMouseY = e.touches[0].clientY;
            this.isDragging = true;
        }
        else if (e.touches.length == 0) {
            this.isDragging = false;
            this.noClose = this.didDrag;
            this.didDrag = false;
        }
    }

    moveImg(xDiff, yDiff) {
        let img = this.getImgOrContainer();
        let newLeft = this.getImgLeft() + xDiff;
        let newTop = this.getImgTop() + yDiff;
        let overWidth = img.parentElement.offsetWidth / 2;
        let overHeight = img.parentElement.offsetHeight / 2;
        newLeft = Math.min(overWidth, Math.max(newLeft, img.parentElement.offsetWidth - img.offsetWidth - overWidth));
        newTop = Math.min(overHeight, Math.max(newTop, img.parentElement.offsetHeight - img.offsetHeight - overHeight));
        img.style.left = `${newLeft}px`;
        img.style.top = `${newTop}px`;
    }

    onGlobalMouseMove(e) {
        if (!this.isDragging) {
            return;
        }
        this.detachImg();
        let xDiff = e.clientX - this.lastMouseX;
        let yDiff = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.moveImg(xDiff, yDiff);
        if (Math.abs(xDiff) > 1 || Math.abs(yDiff) > 1) {
            this.didDrag = true;
        }
    }

    detachImg() {
        let wrap = getRequiredElementById('imageview_modal_imagewrap');
        if (wrap.style.textAlign == 'center') {
            let img = this.getImgOrContainer();
            let width = img.naturalWidth ?? img.videoWidth;
            let height = img.naturalHeight ?? img.videoHeight;
            let imgAspectRatio = width / height;
            let wrapAspectRatio = wrap.offsetWidth / wrap.offsetHeight;
            let targetWidth = wrap.offsetHeight * imgAspectRatio;
            if (targetWidth > wrap.offsetWidth) {
                img.style.top = `${(wrap.offsetHeight - (wrap.offsetWidth / imgAspectRatio)) / 2}px`;
                img.style.height = `${(wrapAspectRatio / imgAspectRatio) * 100}%`;
                img.style.left = '0px';
            }
            else {
                img.style.top = '0px';
                img.style.left = `${(wrap.offsetWidth - targetWidth) / 2}px`;
                img.style.height = `100%`;
            }
            img.style.objectFit = '';
            img.style.maxWidth = '';
            img.style.marginLeft = '0';
            img.style.marginRight = '0';
            wrap.style.textAlign = 'left';
        }
    }

    copyState() {
        let img = this.getImgOrContainer();
        if (img.style.objectFit) {
            return {};
        }
        return {
            left: this.getImgLeft(),
            top: this.getImgTop(),
            height: this.getHeightPercent(),
            showMetadata: this.showMetadata
        };
    }

    pasteState(state) {
        if (!state || !state.left) {
            return;
        }
        let img = this.getImgOrContainer();
        this.detachImg();
        img.style.left = `${state.left}px`;
        img.style.top = `${state.top}px`;
        img.style.height = `${state.height}%`;
        this.toggleMetadataVisibility(state.showMetadata);
        this.didPasteState = true;
    }

    /** Zoom the full-view image around a client-space point by a multiplicative factor. */
    zoomAround(clientX, clientY, zoom) {
        this.detachImg();
        let img = this.getImg();
        let container = this.getImgOrContainer();
        let origHeight = this.getHeightPercent();
        let width = img.naturalWidth ?? img.videoWidth;
        let height = img.naturalHeight ?? img.videoHeight;
        let maxHeight = Math.sqrt(width * height) * 2;
        let newHeight = Math.max(10, Math.min(origHeight * zoom, maxHeight));
        if (newHeight > maxHeight / 5) {
            img.style.imageRendering = 'pixelated';
        }
        else {
            img.style.imageRendering = '';
        }
        if (newHeight > 100.1) {
            this.toggleMetadataVisibility(false);
        }
        else if (zoom < 1 && newHeight < 100.1) {
            this.toggleMetadataVisibility(true);
        }
        container.style.cursor = 'grab';
        let [imgLeft, imgTop] = [this.getImgLeft(), this.getImgTop()];
        let [mouseX, mouseY] = [clientX - container.offsetLeft, clientY - container.offsetTop];
        let [origX, origY] = [mouseX / origHeight - imgLeft, mouseY / origHeight - imgTop];
        let [newX, newY] = [mouseX / newHeight - imgLeft, mouseY / newHeight - imgTop];
        this.moveImg((newX - origX) * newHeight, (newY - origY) * newHeight);
        container.style.height = `${newHeight}%`;
    }

    onWheel(e) {
        if (!this.isImageWrapGesture(e)) {
            return;
        }
        this.zoomAround(e.clientX, e.clientY, Math.pow(this.zoomRate, -e.deltaY / 100));
    }

    toggleMetadataVisibility(showMetadata) {
        this.showMetadata = showMetadata;
        let undertext = this.content.querySelector('.imageview_popup_modal_undertext');
        let imagewrap = this.content.querySelector('.imageview_modal_imagewrap');
        if (showMetadata) {
            undertext.classList.remove('minimized-mode');
            imagewrap.classList.remove('expanded-mode');
        }
        else {
            undertext.classList.add('minimized-mode');
            imagewrap.classList.add('expanded-mode');
        }
    }

    /** Format fixes that need to run after the image content has loaded. */
    onImgLoad() {
        if (this.didPasteState) {
            return;
        }
        let img = this.getImg();
        if (getUserSetting('ui.outputview.defaulthidemetadatainfullview')) {
            let width = img.naturalWidth ?? img.videoWidth;
            let height = img.naturalHeight ?? img.videoHeight;
            let aspectRatio = width / height;
            let screenAspectRatio = window.innerWidth / window.innerHeight;
            if (aspectRatio <= screenAspectRatio) {
                this.toggleMetadataVisibility(false);
            }
            else {
                this.toggleMetadataVisibility(true);
            }
        }
        if (img.tagName == 'VIDEO') {
            this.detachImg();
            let container = this.getImgOrContainer();
            let imagewrap = this.content.querySelector('.imageview_modal_imagewrap');
            let videoAspectRatio = img.videoWidth / img.videoHeight;
            let wrapAspectRatio = imagewrap.offsetWidth / imagewrap.offsetHeight;
            let defaultHeight = Math.min(100, (wrapAspectRatio / videoAspectRatio) * 100);
            container.style.height = `${defaultHeight}%`;
            container.style.left = `${(imagewrap.offsetWidth - container.offsetWidth) / 2}px`;
            container.style.top = `${(imagewrap.offsetHeight - imagewrap.offsetHeight * defaultHeight / 100) / 2}px`;
        }
    }

    showImage(src, metadata, batchId = null) {
        this.didPasteState = false;
        this.currentSrc = src;
        this.currentMetadata = metadata;
        this.currentBatchId = batchId;
        this.updateCounter();
        let wasAlreadyOpen = this.isOpen();
        let mediaType = getMediaType(src);
        let encodedSrc = escapeHtmlForUrl(src);
        let imgHtml = `<img class="imageview_popup_modal_img" id="imageview_popup_modal_img" style="cursor:grab;max-width:100%;object-fit:contain;" src="${encodedSrc}" onload="imageFullView.onImgLoad()">`;
        if (mediaType == 'video') {
            imgHtml = `<div class="video-container imageview_popup_modal_img" id="imageview_popup_modal_img"><video class="imageview_popup_modal_img" style="cursor:grab;max-width:100%;object-fit:contain;" autoplay loop muted onloadeddata="imageFullView.onImgLoad()"><source src="${encodedSrc}" type="${isVideoExt(src)}"></video></div>`;
        }
        else if (mediaType == 'audio') {
            imgHtml = `<div class="audio-container imageview_popup_modal_img" id="imageview_popup_modal_img" style="cursor:grab;max-width:100%;"><audio class="imageview_popup_modal_img" preload="metadata" src="${encodedSrc}" onloadedmetadata="imageFullView.onImgLoad()"></audio></div>`;
        }
        this.content.innerHTML = `
        <div class="modal-dialog" style="display:none">(click outside image to close)</div>
        <div class="imageview_modal_inner_div">
            <div class="imageview_modal_imagewrap" id="imageview_modal_imagewrap" style="text-align:center;">
                ${imgHtml}
            </div>
            <div class="imageview_popup_modal_undertext">
                <div class="image_fullview_extra_buttons"></div>
                <div class="image_fullview_metadata">${formatMetadata(metadata)}</div>
            </div>
        </div>`;
        let subDiv = this.content.querySelector('.image_fullview_extra_buttons');
        for (let added of buttonsForImage(getImageFullSrc(src), src, metadata)) {
            if (added.multi_only || (added.media_types && !added.media_types.includes(mediaType))) {
                continue;
            }
            if (added.href) {
                if (added.is_download) {
                    subDiv.appendChild(createDiv(null, 'inline-block', `<a class="text_button basic-button translate" href="${added.href}" title="${added.title}" download>${added.label}</a>`));
                }
                else {
                    subDiv.appendChild(createDiv(null, 'inline-block', `<a class="text_button basic-button translate" href="${added.href}" title="${added.title}">${added.label}</a>`));
                }
            }
            else {
                quickAppendButton(subDiv, added.label, (e, button) => added.onclick(button), added.className || '', added.title);
            }
        }
        if (getUserSetting('ui.outputview.defaulthidemetadatainfullview')) {
            this.getImgOrContainer().style.height = '100.2%';
            this.toggleMetadataVisibility(false);
        }
        else {
            this.toggleMetadataVisibility(true);
        }
        this.modalJq.modal('show');
        if (mediaType == 'video') {
            new VideoControls(this.getImg());
        }
        else if (mediaType == 'audio') {
            new AudioControls(this.getImg());
        }
        if (mediaType == 'video' || mediaType == 'audio') {
            currentImageHelper.doAutoPause();
        }
        if (this.fixButtonDelay) {
            clearTimeout(this.fixButtonDelay);
        }
        if (Date.now() - this.lastClosed > 200 && !wasAlreadyOpen) {
            subDiv.style.pointerEvents = 'none';
            for (let button of subDiv.getElementsByTagName('button')) {
                button.disabled = true;
                button.classList.add('simpler-button-disable');
            }
            this.fixButtonDelay = setTimeout(() => {
                if (subDiv && subDiv.parentElement) {
                    subDiv.style.pointerEvents = 'auto';
                    for (let button of subDiv.getElementsByTagName('button')) {
                        button.disabled = false;
                    }
                }
                this.fixButtonDelay = null;
            }, 500);
        }
    }

    close() {
        if (this.isOpen()) {
            this.modalJq.modal('hide');
            this.lastClosed = Date.now();
        }
        this.isDragging = false;
        this.didDrag = false;
        this.isPinching = false;
        this.lastPinchDist = 0;
        this.content.innerHTML = '';
    }

    isOpen() {
        return this.modalJq.is(':visible');
    }

    updateCounter() {
        let counterElem = getRequiredElementById('image_fullview_modal_counter');
        if (!this.currentSrc) {
            counterElem.textContent = ``;
            return;
        }
        let items = [];
        let index = -1;
        if (this.currentBatchId == 'history' && lastHistoryImageDiv && lastHistoryImageDiv.parentElement) {
            items = [...lastHistoryImageDiv.parentElement.children].filter(div => div.classList.contains('image-block'));
            index = items.findIndex(div => div == lastHistoryImageDiv);
        }
        else {
            let currentImageBatchDiv = getRequiredElementById('current_image_batch');
            items = [...currentImageBatchDiv.getElementsByClassName('image-block')].filter(block => !block.classList.contains('image-block-placeholder'));
            index = items.findIndex(block => block.dataset.src == this.currentSrc);
        }
        if (index != -1 && items.length > 0) {
            counterElem.textContent = `${index + 1}/${items.length} `;
        }
        else {
            counterElem.textContent = `1/${items.length} `;
        }
    }
}

let imageFullView = new ImageFullViewHelper();

class CurrentImageHelper {

    getCurrentImage() {
        return document.getElementById('current_image_img');
    }

    getCurrentImageContainer() {
        let img = this.getCurrentImage();
        if (!img) {
            return null;
        }
        if (img.tagName == 'VIDEO' && img.parentElement.classList.contains('video-container')) {
            return img.parentElement;
        }
        if (img.tagName == 'AUDIO' && img.parentElement.classList.contains('audio-container')) {
            return img.parentElement;
        }
        return img;
    }

    doAutoPause() {
        let curImgElem = this.getCurrentImage();
        if (curImgElem) {
            if (curImgElem.tagName == 'VIDEO' || curImgElem.tagName == 'AUDIO') {
                curImgElem.pause();
            }
        }
    }
}

currentImageHelper = new CurrentImageHelper();

/** Called when the user clicks the clear batch button. */
function clearBatch() {
    let currentImageBatchDiv = getRequiredElementById('current_image_batch');
    currentImageBatchDiv.innerHTML = '';
    currentImageBatchDiv.dataset.numImages = 0;
}

/** Reference to the auto-clear-batch toggle checkbox. */
let autoClearBatchElem = getRequiredElementById('auto_clear_batch_checkbox');
autoClearBatchElem.checked = localStorage.getItem('autoClearBatch') == 'true';
/** Called when the user changes auto-clear-batch toggle to update local storage. */
function toggleAutoClearBatch() {
    localStorage.setItem('autoClearBatch', `${autoClearBatchElem.checked}`);
}

/** Reference to the auto-load-previews toggle checkbox. */
let autoLoadPreviewsElem = getRequiredElementById('auto_load_previews_checkbox');
autoLoadPreviewsElem.checked = localStorage.getItem('autoLoadPreviews') == 'true';
/** Called when the user changes auto-load-previews toggle to update local storage. */
function toggleAutoLoadPreviews() {
    localStorage.setItem('autoLoadPreviews', `${autoLoadPreviewsElem.checked}`);
}

/** Reference to the auto-load-images toggle checkbox. */
let autoLoadImagesElem = getRequiredElementById('auto_load_images_checkbox');
autoLoadImagesElem.checked = localStorage.getItem('autoLoadImages') != 'false';
/** Called when the user changes auto-load-images toggle to update local storage. */
function toggleAutoLoadImages() {
    localStorage.setItem('autoLoadImages', `${autoLoadImagesElem.checked}`);
}

/** Reference to the auto-clear-batch toggle checkbox. */
let showLoadSpinnersElem = getRequiredElementById('show_load_spinners_checkbox');
showLoadSpinnersElem.checked = localStorage.getItem('showLoadSpinners') != 'false';
/** Called when the user changes show-load-spinners toggle to update local storage. */
function toggleShowLoadSpinners() {
    localStorage.setItem('showLoadSpinners', `${showLoadSpinnersElem.checked}`);
}

/** Reference to the separate-batches toggle checkbox. */
let separateBatchesElem = getRequiredElementById('separate_batches_checkbox');
separateBatchesElem.checked = localStorage.getItem('separateBatches') == 'true';
/** Called when the user changes separate-batches toggle to update local storage. */
function toggleSeparateBatches() {
    localStorage.setItem('separateBatches', `${separateBatchesElem.checked}`);
}

/** Reference to the play-batch-videos toggle checkbox. */
let playBatchVideosElem = getRequiredElementById('play_batch_videos_checkbox');
playBatchVideosElem.checked = localStorage.getItem('playBatchVideos') != 'false';
/** Called when the user changes play-batch-videos toggle to update local storage. */
function togglePlayBatchVideos() {
    localStorage.setItem('playBatchVideos', `${playBatchVideosElem.checked}`);
    for (let vid of getRequiredElementById('current_image_batch').getElementsByTagName('video')) {
        vid.autoplay = playBatchVideosElem.checked;
        if (playBatchVideosElem.checked) {
            vid.play().catch(() => {});
        }
        else {
            vid.pause();
        }
    }
}

function clickImageInBatch(div) {
    let imgElem = div.getElementsByTagName('img')[0];
    if (currentImgSrc == div.dataset.src) {
        imageFullView.showImage(div.dataset.src, div.dataset.metadata, div.dataset.batch_id);
        return;
    }
    setCurrentImage(div.dataset.src, div.dataset.metadata, div.dataset.batch_id ?? '', imgElem && imgElem.dataset.previewGrow == 'true', false, true, div.dataset.is_placeholder == 'true');
}

/** Removes a preview thumbnail and moves to either previous or next image. */
function removeImageBlockFromBatch(div, shift = false) {
    if (!div.classList.contains('image-block-current')) {
        div.remove();
        return;
    }
    let chosen = div.previousElementSibling || div.nextElementSibling;
    div.remove();
    if (shift && chosen) {
        clickImageInBatch(chosen);
    }
}

function rightClickImageInBatch(e, div) {
    if (e.shiftKey || e.ctrlKey) {
        return;
    }
    let src = div.dataset.src;
    let fullsrc = getImageFullSrc(src);
    let metadata = div.dataset.metadata;
    let mediaType = getMediaType(src);
    let popoverActions = [];
    for (let added of buttonsForImage(fullsrc, src, metadata)) {
        if (added.multi_only || (added.media_types && !added.media_types.includes(mediaType))) {
            continue;
        }
        if (added.href) {
            popoverActions.push({ key: added.label, href: added.href, is_download: added.is_download, title: added.title });
        }
        else {
            popoverActions.push({ key: added.label, action: added.onclick, title: added.title });
        }
    }
    popoverActions.push({ key: 'Remove From Batch View', action: () => removeImageBlockFromBatch(div, true) })
    let popover = new AdvancedPopover('image_batch_context_menu', popoverActions, false, mouseX, mouseY, document.body, null);
    e.preventDefault();
    e.stopPropagation();
    return false;
}

/** "Reuse Parameters" button impl. */
function copy_current_image_params() {
    if (!currentMetadataVal) {
        alert('No parameters to copy!');
        return;
    }
    let readable = interpretMetadata(currentMetadataVal);
    let metadataFull = JSON.parse(readable);
    let metadata = metadataFull.sui_image_params;
    let extra = metadataFull.sui_extra_data || metadata;
    for (let param of Object.keys(metadata)) {
        let remapId = window.parameter_remaps[param];
        if (remapId) {
            metadata[remapId] = metadata[param];
            delete metadata[param];
        }
    }
    if ('original_prompt' in extra) {
        metadata.prompt = extra.original_prompt;
    }
    if ('original_negativeprompt' in extra) {
        metadata.negativeprompt = extra.original_negativeprompt;
    }
    // Special hacks to repair edge cases in LoRA reuse
    // There should probably just be a direct "for lora in list, set lora X with weight Y" instead of this
    if ('lorasectionconfinement' in metadata && 'loras' in metadata && 'loraweights' in metadata) {
        let confinements = metadata.lorasectionconfinement;
        let loras = metadata.loras;
        let weights = metadata.loraweights;
        let promptedLoras = extra.prompted_loras || [];
        let isOldSwarmVers = !metadata.swarm_version || metadata.swarm_version.match(/^0\.9\.[0-6]\./);
        if (confinements.length == loras.length && loras.length == weights.length) {
            let newLoras = [];
            let newWeights = [];
            let newConfinements = [];
            for (let i = 0; i < confinements.length; i++) {
                if (isOldSwarmVers ? confinements[i] == -1 : !promptedLoras.includes(loras[i])) {
                    newLoras.push(loras[i]);
                    newWeights.push(weights[i]);
                    newConfinements.push(confinements[i]);
                }
            }
            metadata.loras = newLoras;
            metadata.loraweights = newWeights;
            if (isOldSwarmVers) {
                delete metadata.lorasectionconfinement;
            }
            else {
                metadata.lorasectionconfinement = newConfinements;
            }
        }
    }
    if ('loras' in metadata && 'loraweights' in metadata && document.getElementById('input_loras') && metadata.loras.length == metadata.loraweights.length) {
        let loraElem = getRequiredElementById('input_loras');
        for (let val of metadata.loras) {
            if (val && !$(loraElem).find(`option[value="${val}"]`).length) {
                $(loraElem).append(new Option(val, val, false, false));
            }
        }
        let valSet = [...loraElem.options].map(option => option.value);
        let newLoras = [];
        let newWeights = [];
        for (let val of valSet) {
            let index = metadata.loras.indexOf(val);
            if (index != -1) {
                newLoras.push(metadata.loras[index]);
                newWeights.push(metadata.loraweights[index]);
            }
        }
        metadata.loras = newLoras;
        metadata.loraweights = newWeights;
    }
    if (!('aspectratio' in metadata) && 'width' in metadata && 'height' in metadata) {
        metadata.aspectratio = 'Custom';
    }
    let exclude = getUserSetting('ui.outputview.reuseparamexcludelist').split(',').map(s => cleanParamName(s));
    let resetExclude = [...exclude, ...Object.keys(metadata), ...Object.keys(extra).map(e => e.endsWith('_filename') ? e.substring(0, e.length - '_filename'.length) : null).filter(e => e != null)];
    resetParamsToDefault(resetExclude, false);
    for (let param of gen_param_types) {
        if (param.nonreusable || exclude.includes(param.id)) {
            continue;
        }
        let elem = document.getElementById(`input_${param.id}`);
        let val = metadata[param.id];
        if (!val && (param.type == 'image' || param.type == 'audio' || param.type == 'video')) {
            let fn = extra[`${param.id}_filename`];
            if (isValidMediaPath(fn)) {
                val = fn;
            }
        }
        else if (!val && (param.type == 'image_list' || param.type == 'audio_list' || param.type == 'video_list')) {
            let filenames = extra[`${param.id}_filename`];
            if (Array.isArray(filenames)) {
                val = filenames.filter(isValidMediaPath);
            }
        }
        if (elem && val !== undefined && val !== null && val !== '') {
            let group = param.group;
            while (group) {
                if (group.toggles) {
                    let toggle = getRequiredElementById(`input_group_content_${group.id}_toggle`);
                    if (!toggle.checked) {
                        toggle.click();
                    }
                }
                group = group.parent;
            }
            if (param.group) {
                toggleGroupOpen(elem, true);
            }
            setDirectParamValue(param, val);
        }
        else if (elem && param.toggleable && param.visible && !resetExclude.includes(param.id)) {
            let toggle = getRequiredElementById(`input_${param.id}_toggle`);
            toggle.checked = false;
            doToggleEnable(elem.id);
        }
    }
    hideUnsupportableParams();
}

/**
 * Shifts the current image view (and full-view if open) to the next or previous image.
 * Returns true if the shift was successful, returns false if there was nothing to shift to.
 */
function shiftToNextImagePreview(next = true, expand = false, isArrows = false) {
    let curImgElem = currentImageHelper.getCurrentImage();
    if (!curImgElem) {
        return false;
    }
    let doCycle = getUserSetting('ui.imageshiftingcycles', 'true');
    doCycle = doCycle == 'true' || (isArrows && doCycle == 'only_arrows');
    let expandedState = imageFullView.isOpen() ? imageFullView.copyState() : {};
    if (curImgElem.dataset.batch_id == 'history') {
        if (lastHistoryImageDiv == null || lastHistoryImageDiv.parentElement == null) {
            return false;
        }
        let divs = [...lastHistoryImageDiv.parentElement.children].filter(div => div.classList.contains('image-block') || div.classList.contains('model-block'));
        let index = divs.findIndex(div => div == lastHistoryImageDiv);
        if (index == -1) {
            console.log(`Image preview shift failed as current image ${lastHistoryImage} is not in history area`);
            return false;
        }
        let newIndex = index + (next ? 1 : -1);
        if (newIndex < 0) {
            if (!doCycle) {
                return false;
            }
            newIndex = divs.length - 1;
        }
        else if (newIndex >= divs.length) {
            if (!doCycle) {
                return false;
            }
            newIndex = 0;
        }
        if (newIndex == index) {
            return false;
        }
        let target = divs[newIndex].querySelector('.image-block-img-inner');
        if (!target) {
            return false;
        }
        target.click();
        if (expand) {
            target.click();
            imageFullView.showImage(currentImgSrc, currentMetadataVal, 'history');
            imageFullView.pasteState(expandedState);
        }
        return true;
    }
    let batch_area = getRequiredElementById('current_image_batch');
    let imgs = [...batch_area.getElementsByClassName('image-block-img-inner')].filter(i => findParentOfClass(i, 'image-block-placeholder') == null);
    function getSrc(elem) {
        if (elem.tagName == 'VIDEO') {
            return elem.querySelector('source').src;
        }
        return elem.src;
    }
    let curImgSrc = getSrc(curImgElem);
    let index = imgs.findIndex(img => getSrc(img) == curImgSrc);
    if (index == -1) {
        let cleanSrc = (src) => src.length > 200 ? src.substring(0, 200) + '...' : src;
        console.log(`Image preview shift failed as current image ${cleanSrc(curImgSrc)} is not in batch area set [${imgs.map(getSrc).map(cleanSrc).join(', ')}]`);
        return false;
    }
    let newIndex = index + (next ? 1 : -1);
    if (newIndex < 0) {
        if (!doCycle) {
            return false;
        }
        newIndex = imgs.length - 1;
    }
    else if (newIndex >= imgs.length) {
        if (!doCycle) {
            return false;
        }
        newIndex = 0;
    }
    if (newIndex == index) {
        return false;
    }
    let newImg = imgs[newIndex];
    let block = findParentOfClass(newImg, 'image-block');
    setCurrentImage(block.dataset.src, block.dataset.metadata, block.dataset.batch_id, newImg.dataset.previewGrow == 'true');
    if (expand) {
        imageFullView.showImage(block.dataset.src, block.dataset.metadata, block.dataset.batch_id);
        imageFullView.pasteState(expandedState);
    }
    return true;
}

window.addEventListener('keydown', function(kbevent) {
    let isFullView = imageFullView.isOpen();
    let isCurImgFocused = document.activeElement &&
        (findParentOfClass(document.activeElement, 'current_image')
        || findParentOfClass(document.activeElement, 'current_image_batch')
        || document.activeElement.tagName == 'BODY');
    if (isFullView && kbevent.key == 'Escape') {
        $('#image_fullview_modal').modal('toggle');
    }
    else if ((kbevent.key == 'ArrowLeft' || kbevent.key == 'ArrowUp') && (isFullView || isCurImgFocused)) {
        shiftToNextImagePreview(false, isFullView, true);
    }
    else if ((kbevent.key == 'ArrowRight' || kbevent.key == 'ArrowDown') && (isFullView || isCurImgFocused)) {
        shiftToNextImagePreview(true, isFullView, true);
    }
    else if (kbevent.key === "Enter" && kbevent.ctrlKey && isVisible(getRequiredElementById('main_image_area'))) {
        getRequiredElementById('alt_generate_button').click();
    }
    else if (kbevent.key === "Enter" && kbevent.ctrlKey && isVisible(getRequiredElementById('simple_generate_button'))) {
        getRequiredElementById('simple_generate_button').click();
    }
    else {
        return;
    }
    kbevent.preventDefault();
    kbevent.stopPropagation();
    return false;
});

function alignImageDataFormat() {
    let curImg = getRequiredElementById('current_image');
    let img = currentImageHelper.getCurrentImage();
    if (!img) {
        curImg.classList.remove('current_image_sideblock');
        return;
    }
    let curImgContainer = currentImageHelper.getCurrentImageContainer();
    let format = getUserSetting('ui.outputview.imagemetadataformat', 'auto');
    let extrasWrapper = curImg.querySelector('.current-image-extras-wrapper');
    let scale = img.dataset.previewGrow == 'true' ? 8 : 1;
    let imgWidth = (img.naturalWidth ?? img.videoWidth) * scale;
    let imgHeight = (img.naturalHeight ?? img.videoHeight) * scale;
    let ratio = imgWidth / imgHeight;
    let height = Math.min(imgHeight, curImg.offsetHeight);
    let width = Math.min(imgWidth, height * ratio);
    let remainingWidth = curImg.clientWidth - width - 30;
    curImgContainer.style.maxWidth = `calc(min(100%, ${width}px))`;
    if ((remainingWidth > 30 * 16 && format == 'auto') || format == 'side') {
        curImg.classList.remove('current_image_small');
        curImg.classList.add('current_image_sideblock');
        extrasWrapper.style.display = 'inline-block';
        extrasWrapper.classList.add('extras-wrapper-sideblock');
        curImgContainer.style.maxHeight = `calc(max(15rem, 100%))`;
        if (remainingWidth < 30 * 16) {
            extrasWrapper.style.width = `${30 * 16}px`;
            extrasWrapper.style.maxWidth = `${30 * 16}px`;
            curImgContainer.style.maxWidth = `calc(min(100%, ${curImg.clientWidth - 30 * 16 - 30}px))`;
        }
        else {
            extrasWrapper.style.width = `${remainingWidth}px`;
            extrasWrapper.style.maxWidth = `${remainingWidth}px`;
        }
    }
    else {
        curImg.classList.add('current_image_small');
        curImg.classList.remove('current_image_sideblock');
        extrasWrapper.style.width = '100%';
        extrasWrapper.style.maxWidth = `100%`;
        extrasWrapper.style.display = 'block';
        extrasWrapper.classList.remove('extras-wrapper-sideblock');
        curImgContainer.style.maxHeight = `calc(max(15rem, 100% - 5.1rem))`;
    }
}

function toggleStar(path, rawSrc) {
    genericRequest('ToggleImageStarred', {'path': path}, data => {
        let curImgImg = currentImageHelper.getCurrentImage();
        if (curImgImg && curImgImg.dataset.src == rawSrc) {
            let oldMetadata = JSON.parse(curImgImg.dataset.metadata);
            let newMetadata = { ...oldMetadata, is_starred: data.new_state };
            curImgImg.dataset.metadata = JSON.stringify(newMetadata);
            let button = getRequiredElementById('current_image').querySelector('.star-button');
            if (button) {
                if (data.new_state) {
                    button.classList.add('button-starred-image');
                    button.innerText = 'Starred';
                }
                else {
                    button.classList.remove('button-starred-image');
                    button.innerText = 'Star';
                }
            }
        }
        let batchDiv = getRequiredElementById('current_image_batch').querySelector(`.image-block[data-src="${rawSrc}"]`);
        if (batchDiv) {
            batchDiv.dataset.metadata = JSON.stringify({ ...(JSON.parse(batchDiv.dataset.metadata ?? '{}') ?? {}), is_starred: data.new_state });
            batchDiv.classList.toggle('image-block-starred', data.new_state);
        }
        let historyDiv = getRequiredElementById('imagehistorybrowser-content').querySelector(`.image-block[data-src="${rawSrc}"]`);
        if (historyDiv) {
            historyDiv.dataset.metadata = JSON.stringify({ ...(JSON.parse(historyDiv.dataset.metadata ?? '{}') ?? {}), is_starred: data.new_state });
            historyDiv.classList.toggle('image-block-starred', data.new_state);
        }
        if (imageFullView.isOpen() && imageFullView.currentSrc == rawSrc) {
            let oldMetadata = JSON.parse(imageFullView.currentMetadata);
            let newMetadata = { ...oldMetadata, is_starred: data.new_state };
            let state = imageFullView.copyState();
            imageFullView.showImage(rawSrc, JSON.stringify(newMetadata), imageFullView.currentBatchId);
            imageFullView.pasteState(state);
        }
    });
}

defaultButtonChoices = 'Use As Init,Edit Image,Star,Reuse Parameters';

function getImageFullSrc(src) {
    if (src == null) {
        return null;
    }
    let fullSrc = src;
    if (fullSrc.startsWith("http://") || fullSrc.startsWith("https://")) {
        fullSrc = fullSrc.substring(fullSrc.indexOf('/', fullSrc.indexOf('/') + 2));
    }
    if (fullSrc.startsWith('/')) {
        fullSrc = fullSrc.substring(1);
    }
    if (fullSrc.startsWith('Output/')) {
        fullSrc = fullSrc.substring('Output/'.length);
    }
    if (fullSrc.startsWith('View/')) {
        fullSrc = fullSrc.substring('View/'.length);
        let firstSlash = fullSrc.indexOf('/');
        if (firstSlash != -1) {
            fullSrc = fullSrc.substring(firstSlash + 1);
        }
    }
    return fullSrc;
}

function setCurrentImage(src, metadata = '', batchId = '', previewGrow = false, smoothAdd = false, canReparse = true, isPlaceholder = false) {
    currentImgSrc = src;
    if (metadata) {
        metadata = interpretMetadata(metadata);
    }
    currentMetadataVal = metadata;
    if (src == null) {
        highlightSelectedImage(src);
        forceShowWelcomeMessage();
        return;
    }
    let mediaType = getMediaType(src);
    if (!metadata && canReparse && (mediaType == 'audio' || mediaType == 'video')) {
        parseMediaMetadata(src, (data, parsedMetadata) => {
            setCurrentImage(src, parsedMetadata, batchId, previewGrow, false, false);
        });
        return;
    }
    if ((smoothAdd || !metadata) && canReparse && mediaType == 'image') {
        let image = new Image();
        image.onload = () => {
            if (!metadata) {
                parseMetadata(image, (data, parsedMetadata) => {
                    setCurrentImage(src, parsedMetadata, batchId, previewGrow, false, false);
                });
            }
            else {
                setCurrentImage(src, metadata, batchId, previewGrow, false, false);
            }
        };
        image.src = src;
        return;
    }
    let curImg = getRequiredElementById('current_image');
    if (isPlaceholder) {
        curImg.classList.add('current_image_placeholder');
    }
    else {
        curImg.classList.remove('current_image_placeholder');
    }
    let container;
    let img;
    let isReuse = false;
    let srcTarget;
    if (mediaType == 'video') {
        container = createDiv(null, 'video-container current-image-img');
        curImg.innerHTML = '';
        img = document.createElement('video');
        img.className = 'current-image-img';
        img.loop = true;
        img.autoplay = true;
        let sourceObj = document.createElement('source');
        srcTarget = sourceObj;
        sourceObj.type = isVideoExt(src);
        img.appendChild(sourceObj);
        container.appendChild(img);
    }
    else if (mediaType == 'audio') {
        curImg.innerHTML = '';
        container = createDiv(null, 'audio-container current-image-img');
        img = document.createElement('audio');
        img.preload = 'metadata';
        srcTarget = img;
        container.appendChild(img);
    }
    else {
        img = currentImageHelper.getCurrentImage();
        if (!img || img.tagName != 'IMG') {
            curImg.innerHTML = '';
            img = document.createElement('img');
        }
        else {
            isReuse = true;
            delete img.dataset.previewGrow;
            img.removeAttribute('width');
            img.removeAttribute('height');
        }
        srcTarget = img;
        container = img;
    }
    function naturalDim() {
        if (mediaType == 'video') {
            return [img.videoWidth, img.videoHeight];
        }
        else if (mediaType == 'audio') {
            return [320, 140];
        }
        else {
            return [img.naturalWidth, img.naturalHeight];
        }
    }
    img.onload = () => {
        let [width, height] = naturalDim();
        if (previewGrow || getUserSetting('ui.outputview.centerimagealwaysgrow')) {
            img.width = width * 8;
            img.height = height * 8;
            img.dataset.previewGrow = 'true';
        }
        alignImageDataFormat();
    }
    if (mediaType == 'video' || mediaType == 'audio') {
        img.addEventListener('loadeddata', function() {
            if (img) {
                img.onload();
            }
        }, false);
    }
    srcTarget.src = src;
    container.classList.add('current-image-img');
    img.id = 'current_image_img';
    img.dataset.src = src;
    img.dataset.metadata = metadata || '{}';
    img.dataset.batch_id = batchId;
    img.onclick = () => imageFullView.showImage(img.dataset.src, img.dataset.metadata, img.dataset.batch_id);
    let extrasWrapper = isReuse ? document.getElementById('current-image-extras-wrapper') : createDiv('current-image-extras-wrapper', 'current-image-extras-wrapper');
    extrasWrapper.innerHTML = '';
    let buttons = createDiv(null, 'current-image-buttons');
    let imagePathClean = getImageFullSrc(src);
    let buttonsChoice = getUserSetting('ui.outputview.buttonsundermainimages', '');
    let isUsingDefaults = buttonsChoice == '';
    if (isUsingDefaults) {
        buttonsChoice = defaultButtonChoices;
    }
    let buttonDefs = {};
    let subButtons = [];
    let buttonsChoiceOrdered = [];
    function normalizeButtonKey(name) {
        let normalized = (name || '').toLowerCase().replaceAll(' ', '');
        if (normalized == 'starred') {
            normalized = 'star';
        }
        return normalized;
    }
    function includeButton(name, action, extraClass = '', title = '', mediaTypes = null) {
        buttonDefs[normalizeButtonKey(name)] = { name, action, extraClass, title, mediaTypes };
    }
    function includeLinkButton(name, href, isDownload = false, title = '', mediaTypes = null) {
        buttonDefs[normalizeButtonKey(name)] = { name, href, is_download: isDownload, title, mediaTypes };
    }
    function renderButtonsFromDefs() {
        for (let key of buttonsChoiceOrdered) {
            let def = buttonDefs[key];
            if (def) {
                delete buttonDefs[key];
                if (def.mediaTypes && !def.mediaTypes.includes(mediaType)) {
                    continue;
                }
                if (def.href) {
                    let link = document.createElement('a');
                    link.className = `basic-button${def.extraClass || ''}`;
                    link.innerHTML = def.name;
                    link.title = def.title || '';
                    link.href = def.href;
                    if (def.is_download) {
                        link.download = '';
                    }
                    buttons.appendChild(link);
                }
                else {
                    quickAppendButton(buttons, def.name, (e, button) => def.action(button), def.extraClass, def.title);
                }
            }
        }
        for (let def of Object.values(buttonDefs)) {
            if (def.mediaTypes && !def.mediaTypes.includes(mediaType)) {
                continue;
            }
            if (def.href) {
                subButtons.push({ key: def.name, href: def.href, is_download: def.is_download, title: def.title });
            }
            else {
                subButtons.push({ key: def.name, action: def.action, title: def.title });
            }
        }
    }
    let rawButtonsChoice = buttonsChoice.toLowerCase().split(',');
    for (let name of rawButtonsChoice) {
        let key = normalizeButtonKey(name);
        if (key) {
            buttonsChoiceOrdered.push(key);
        }
    }
    if (isUsingDefaults) {
        for (let reg of registeredMediaButtons) {
            if (reg.isDefault) {
                let key = normalizeButtonKey(reg.name);
                if (key && !buttonsChoiceOrdered.includes(key)) {
                    buttonsChoiceOrdered.push(key);
                }
            }
        }
    }
    let isDataImage = src.startsWith('data:');
    includeButton('Use As Init', () => {
        let initImageParam = document.getElementById('input_initimage');
        if (initImageParam) {
            let type = img.src.substring(img.src.lastIndexOf('.') + 1);
            let set = (blob) => {
                let file = new File([blob], imagePathClean, { type: `image/${type.length > 0 && type.length < 20 ? type : 'png'}` });
                let container = new DataTransfer();
                container.items.add(file);
                initImageParam.files = container.files;
                triggerChangeFor(initImageParam);
                toggleGroupOpen(initImageParam, true);
                let toggler = getRequiredElementById('input_group_content_initimage_toggle');
                toggler.checked = true;
                triggerChangeFor(toggler);
            };
            if (img.dataset.src && (img.dataset.src.startsWith('data:') || img.dataset.src.startsWith('/') || img.dataset.src.startsWith('View/'))) {
                fetch(img.dataset.src).then(response => response.blob()).then(blob => {
                    set(blob);
                });
            }
            else {
                let tmpImg = new Image();
                tmpImg.crossOrigin = 'Anonymous';
                tmpImg.onload = () => {
                    let canvas = document.createElement('canvas');
                    canvas.width = tmpImg.naturalWidth;
                    canvas.height = tmpImg.naturalHeight;
                    let ctx = canvas.getContext('2d');
                    ctx.drawImage(tmpImg, 0, 0);
                    canvas.toBlob(blob => {
                        set(blob);
                    });
                };
                tmpImg.src = img.src;
            }
        }
    }, '', 'Sets this image as the Init Image parameter input', ['image', 'video']);
    includeButton('Use As Image Prompt', () => {
        let altPromptRegion = document.getElementById('alt_prompt_region');
        if (!altPromptRegion) {
            return;
        }
        let tmpImg = new Image();
        tmpImg.crossOrigin = 'Anonymous';
        tmpImg.onload = () => {
            let canvas = document.createElement('canvas');
            canvas.width = tmpImg.naturalWidth;
            canvas.height = tmpImg.naturalHeight;
            let ctx = canvas.getContext('2d');
            ctx.drawImage(tmpImg, 0, 0);
            canvas.toBlob(blob => {
                let type = img.src.substring(img.src.lastIndexOf('.') + 1);
                let file = new File([blob], imagePathClean, { type: `image/${type.length > 0 && type.length < 20 ? type : 'png'}` });
                imagePromptAddImage(file);
            });
        };
        tmpImg.src = img.src;
    }, '', 'Uses this image as an Image Prompt input', ['image']);
    includeButton('Edit Image', () => {
        let initImageGroupToggle = document.getElementById('input_group_content_initimage_toggle');
        if (initImageGroupToggle) {
            initImageGroupToggle.checked = true;
            triggerChangeFor(initImageGroupToggle);
        }
        let initImageParam = document.getElementById('input_initimage');
        if (!initImageParam) {
            showError('Cannot use "Edit Image": Init Image parameter not found\nIf you have a custom workflow, deactivate it, or add an Init Image parameter.');
            return;
        }
        let inputWidth = document.getElementById('input_width');
        let inputHeight = document.getElementById('input_height');
        let inputAspectRatio = document.getElementById('input_aspectratio');
        if (inputWidth && inputHeight) {
            inputWidth.value = img.naturalWidth;
            inputHeight.value = img.naturalHeight;
            triggerChangeFor(inputWidth);
            triggerChangeFor(inputHeight);
        }
        if (inputAspectRatio) {
            inputAspectRatio.value = 'Custom';
            triggerChangeFor(inputAspectRatio);
        }
        imageEditor.setBaseImage(img);
        imageEditor.activate();
    }, '', 'Opens an Image Editor for this image', ['image']);
    includeButton('Upscale 2x', () => {
        toDataURL(img.src, (url => {
            let [width, height] = naturalDim();
            let input_overrides = {
                'initimage': url,
                'images': 1,
                'aspectratio': 'Custom',
                'width': width * 2,
                'height': height * 2
            };
            mainGenHandler.doGenerate(input_overrides, { 'initimagecreativity': 0.4 });
        }));
    }, '', 'Runs an instant generation with this image as the input and scale doubled', ['image', 'video']);
    includeButton('Refine Image', () => {
        toDataURL(img.src, (url => {
            let input_overrides = {
                'initimage': url,
                'initimagecreativity': 0,
                'images': 1
            };
            let startSize = getUserSetting('ui.refineimagestartsize');
            if (startSize != 'User Size') {
                let [width, height] = naturalDim();
                let precision = getResolutionPrecision();
                if (startSize == 'Image Aspect, User Size') {
                    let userWidth = getRequiredElementById('input_width').value;
                    let userHeight = getRequiredElementById('input_height').value;
                    let scale = Math.sqrt(userWidth * userHeight / (width * height));
                    width *= scale;
                    height *= scale;
                }
                input_overrides['aspectratio'] = 'Custom';
                input_overrides['width'] = roundTo(width, precision);
                input_overrides['height'] = roundTo(height, precision);
            }
            if (currentMetadataVal) {
                let readable = interpretMetadata(currentMetadataVal);
                let metadata = readable ? JSON.parse(readable).sui_image_params : {};
                if ('seed' in metadata && !('refinercontrolpercentage' in metadata)) { // (Special case to not seed-burn on double-refine)
                    input_overrides['seed'] = metadata.seed;
                }
            }
            let togglerInit = getRequiredElementById('input_group_content_initimage_toggle');
            let togglerRefine = getRequiredElementById('input_group_content_refineupscale_toggle');
            let togglerInitOriginal = togglerInit.checked;
            let togglerRefineOriginal = togglerRefine.checked;
            togglerInit.checked = false;
            togglerRefine.checked = true;
            triggerChangeFor(togglerInit);
            triggerChangeFor(togglerRefine);
            mainGenHandler.doGenerate(input_overrides, {}, () => {
                togglerInit.checked = togglerInitOriginal;
                togglerRefine.checked = togglerRefineOriginal;
                triggerChangeFor(togglerInit);
                triggerChangeFor(togglerRefine);
            });
        }));
    }, '', 'Runs an instant generation with Refine / Upscale turned on');
    includeButton('Run SeedVR', () => {
        let modelInput = document.getElementById('input_seedvrmodel');
        let model = modelInput && getInputVal(modelInput);
        if (!model || model == 'None') {
            showError('Select a SeedVR Model before using SeedVR.');
            return;
        }
        let [width, height] = naturalDim();
        toDataURL(src, url => {
            let overrides = { model, seedvronly: true, noloadmodels: true, images: 1, width, height, initimage: url };
            let source = metaParsed?.sui_image_params;
            overrides.prompt = source?.prompt ?? '';
            overrides.negativeprompt = source?.negativeprompt ?? '';
            if (source?.seed != null && !('seedvrmodel' in source)) {
                overrides.seed = source.seed;
            }
            let retained = new Set([...Object.keys(overrides), 'prompt', 'negativeprompt', 'seed', 'videoformat', 'colordepth', 'preferreddtype', 'modelattentionbackend', 'vaetilesize', 'vaetileoverlap', 'vaetemporaltilesize', 'vaetemporaltileoverlap']);
            for (let param of gen_param_types) {
                if (param.always_retain) {
                    retained.add(param.id);
                    continue;
                }
                for (let group = param.original_group || param.group; group; group = group.parent) {
                    if (group.id == 'seedvr') {
                        retained.add(param.id);
                        break;
                    }
                }
            }
            let toggler = getRequiredElementById('input_group_content_seedvr_toggle');
            let togglerOriginal = toggler.checked;
            toggler.checked = true;
            triggerChangeFor(toggler);
            mainGenHandler.doGenerate(overrides, {}, input => {
                toggler.checked = togglerOriginal;
                triggerChangeFor(toggler);
                for (let key of Object.keys(input)) {
                    if (!retained.has(key)) {
                        delete input[key];
                    }
                }
                if (source) {
                    input.extra_metadata = { seedvr_source_metadata: metadata };
                }
            });
        });
    }, '', 'Runs SeedVR on this image or video with the current SeedVR settings', ['image', 'video']);
    let metaParsed = { is_starred: false };
    if (metadata) {
        try {
            metaParsed = JSON.parse(metadata) || metaParsed;
        }
        catch (e) {
            console.log(`Error parsing metadata for image: '${e}', metadata was '${metadata}'`);
        }
    }
    if (!isDataImage) {
        includeButton(metaParsed.is_starred ? 'Starred' : 'Star', (e, button) => {
            toggleStar(imagePathClean, src);
        }, (metaParsed.is_starred ? ' star-button button-starred-image' : ' star-button'), 'Toggles this image as starred - starred images get moved to a separate folder and highlighted');
    }
    includeButton('Reuse Parameters', copy_current_image_params, '', 'Copies the parameters used to generate this image to the current generation settings');
    if (!isDataImage) {
        includeButton('View In History', () => {
            let folder = imagePathClean;
            let lastSlash = folder.lastIndexOf('/');
            if (lastSlash != -1) {
                folder = folder.substring(0, lastSlash);
            }
            getRequiredElementById('imagehistorytabclickable').click();
            imageHistoryBrowser.navigate(folder);
        }, '', 'Jumps the History browser to where this file is at.');
    }
    for (let added of buttonsForImage(imagePathClean, src, metadata, true)) {
        if (added.label == 'Star' || added.label == 'Unstar' || added.multi_only) {
            continue;
        }
        if (added.href) {
            includeLinkButton(added.label, added.href, added.is_download, added.title);
        }
        else {
            includeButton(added.label, added.onclick, '', added.title, added.media_types);
        }
    }
    renderButtonsFromDefs();
    quickAppendButton(buttons, 'More &#x2B9F;', (e, button) => {
        let rect = button.getBoundingClientRect();
        new AdvancedPopover('image_more_popover', subButtons, false, rect.x, rect.y + button.offsetHeight + 6, document.body, null);
    });
    extrasWrapper.appendChild(buttons);
    let data = createDiv(null, 'current-image-data');
    data.innerHTML = formatMetadata(metadata);
    extrasWrapper.appendChild(data);
    if (!isReuse) {
        curImg.appendChild(container);
        curImg.appendChild(extrasWrapper);
        if (mediaType == 'video') {
            new VideoControls(img);
        }
        else if (mediaType == 'audio') {
            new AudioControls(img);
        }
    }
    highlightSelectedImage(src);
}

function highlightSelectedImage(src) {
    let batchContainer = getRequiredElementById('current_image_batch');
    if (batchContainer) {
        for (let i of batchContainer.getElementsByClassName('image-block')) {
            i.classList.toggle('image-block-current', i.dataset.src == src);
        }
    }
    let historyContainer = document.getElementById('imagehistorybrowser-content');
    if (historyContainer) {
        let normalizedSrc = getImageFullSrc(src);
        for (let i of historyContainer.getElementsByClassName('image-block')) {
            // History browser images may have data-src (if clicked) or just data-name (if not clicked yet)
            let historyImgSrc = i.dataset.src || i.dataset.name;
            let normalizedHistorySrc = historyImgSrc ? getImageFullSrc(historyImgSrc) : null;
            i.classList.toggle('image-block-current', normalizedHistorySrc && normalizedSrc == normalizedHistorySrc);
        }
        for (let i of historyContainer.getElementsByClassName('model-block')) {
            i.classList.toggle('model-selected', i.dataset.src == src);
        }
    }
}

/** Gets the container div element for a generated image to put into, in the batch output view. If Separate Batches is enabled, will use or create a per-batch container. */
function getPreferredBatchContainer(batchId) {
    let mainContainer = getRequiredElementById('current_image_batch');
    let maxRetain = Math.max(1, parseInt(getUserSetting('ui.maxbatchretain', 10000)));
    let images = mainContainer.getElementsByClassName('image-block');
    if (maxRetain > 0 && images.length >= maxRetain) {
        let removeCount = maxRetain >= 200 ? 20 : 1;
        let firstRemoved = images[Math.max(0, images.length - removeCount)];
        while (firstRemoved.parentElement.classList.contains('batch-container') && firstRemoved.parentElement.firstElementChild == firstRemoved) {
            firstRemoved = firstRemoved.parentElement;
        }
        let range = document.createRange();
        range.setStartBefore(firstRemoved);
        range.setEnd(mainContainer, mainContainer.childNodes.length);
        range.deleteContents();
    }
    if (separateBatchesElem.checked) {
        let reqId = batchId.split('_')[0];
        let batchContainer = document.getElementById(`current_image_batch_${reqId}`);
        if (!batchContainer) {
            batchContainer = createDiv(`current_image_batch_${reqId}`, 'batch-container');
            mainContainer.prepend(batchContainer);
        }
        return batchContainer;
    }
    return mainContainer;
}

function appendImage(container, imageSrc, batchId, textPreview, metadata = '', type = 'legacy', prepend = true) {
    if (typeof container == 'string') {
        container = getRequiredElementById(container);
    }
    container.dataset.numImages = parseInt(container.dataset.numImages ?? 0) + 1;
    let div = createDiv(null, `image-block image-block-${type} image-batch-${batchId == "folder" ? "folder" : (container.dataset.numImages % 2 ? "1" : "0")}`);
    div.dataset.batch_id = batchId;
    if (batchId.includes('_')) {
        div.dataset.request_id = batchId.split('_')[0];
    }
    div.dataset.preview_text = textPreview;
    if (imageSrc.startsWith('DOPLACEHOLDER:')) {
        let model = imageSrc.substring('DOPLACEHOLDER:'.length);
        let cache = modelIconUrlCache[model] || modelIconUrlCache[`${model}.safetensors`];
        if (model && cache) {
            imageSrc = cache;
        }
        else {
            imageSrc = 'imgs/model_placeholder.jpg';
        }
        div.dataset.is_placeholder = true;
        div.classList.add('image-block-placeholder');
    }
    div.dataset.src = imageSrc;
    div.dataset.metadata = metadata;
    let isVideo = isVideoExt(imageSrc);
    let isAudio = isAudioExt(imageSrc);
    let img, srcTarget;
    if (isVideo) {
        img = document.createElement('video');
        img.loop = true;
        img.autoplay = !container.closest('#current_image_batch') || playBatchVideosElem.checked;
        img.muted = true;
        img.width = 16 * 10;
        let sourceObj = document.createElement('source');
        srcTarget = sourceObj;
        sourceObj.type = isVideo;
        img.appendChild(sourceObj);
    }
    else if (isAudio) {
        imageSrc = 'imgs/audio_placeholder.jpg';
        img = document.createElement('img');
        srcTarget = img;
    }
    else {
        img = document.createElement('img');
        srcTarget = img;
    }
    img.addEventListener(isVideo ? 'loadeddata' : 'load', () => {
        if (batchId != "folder") {
            let ratio = (img.naturalWidth || img.videoWidth) / (img.naturalHeight || img.videoHeight);
            div.style.width = `calc(${roundToStr(ratio * 10, 2)}rem + 2px)`;
        }
    });
    srcTarget.src = imageSrc;
    img.classList.add('image-block-img-inner');
    div.appendChild(img);
    if (type == 'legacy') {
        let textBlock = createDiv(null, 'image-preview-text');
        textBlock.innerText = textPreview;
        div.appendChild(textBlock);
    }
    if (prepend) {
        container.prepend(div);
    }
    else {
        container.appendChild(div);
    }
    return div;
}

function gotImageResult(image, metadata, batchId) {
    updateGenCount();
    let src = image;
    let fname = src && src.includes('/') ? src.substring(src.lastIndexOf('/') + 1) : src;
    let batch_div = appendImage(getPreferredBatchContainer(batchId), src, batchId, fname, metadata, 'batch');
    if (batch_div.dataset.request_id) {
        let insertAfter = null;
        for (let c of batch_div.parentElement.children) {
            if (c.dataset.is_generating == 'true' && c.dataset.request_id == batch_div.dataset.request_id && c.dataset.batch_id != batch_div.dataset.batch_id) {
                insertAfter = c;
                break;
            }
        }
        if (insertAfter) {
            batch_div.parentElement.insertBefore(batch_div, insertAfter.nextSibling);
        }
    }
    batch_div.addEventListener('click', () => clickImageInBatch(batch_div));
    batch_div.addEventListener('contextmenu', (e) => rightClickImageInBatch(e, batch_div));
    if (!currentImageHelper.getCurrentImage() || autoLoadImagesElem.checked) {
        setCurrentImage(src, metadata, batchId, false, true);
    }
    if ((getUserSetting('ui.outputview.autoswapimagesincludesfullview') || imageFullView.currentBatchId == batchId) && imageFullView.isOpen()) {
        imageFullView.showImage(src, metadata, batchId);
    }
    return batch_div;
}

function gotImagePreview(image, metadata, batchId) {
    updateGenCount();
    let src = image;
    let fname = src && src.includes('/') ? src.substring(src.lastIndexOf('/') + 1) : src;
    let batch_div = appendImage(getPreferredBatchContainer(batchId), src, batchId, fname, metadata, 'batch', true);
    batch_div.querySelector('img').dataset.previewGrow = 'true';
    batch_div.dataset.is_generating = 'true';
    batch_div.addEventListener('click', () => clickImageInBatch(batch_div));
    batch_div.addEventListener('contextmenu', (e) => rightClickImageInBatch(e, batch_div));
    if (showLoadSpinnersElem.checked) {
        let spinnerDiv = createDiv(null, "loading-spinner-parent", `<div class="loading-spinner"><div class="loadspin1"></div><div class="loadspin2"></div><div class="loadspin3"></div></div>`);
        batch_div.appendChild(spinnerDiv);
        uiImprover.runLoadSpinner(spinnerDiv);
    }
    if ((!currentImageHelper.getCurrentImage() || autoLoadPreviewsElem.checked) && !image.startsWith('DOPLACEHOLDER:')) {
        setCurrentImage(src, metadata, batchId, true);
    }
    return batch_div;
}

function imageInputHandler() {
    let imageArea = getRequiredElementById('current_image');
    imageArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
    });
    imageArea.addEventListener('drop', (e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            let file = e.dataTransfer.files[0];
            if (file.type.startsWith('image/')) {
                let reader = new FileReader();
                reader.onload = (e) => {
                    try {
                        parseMetadata(e.target.result, (data, metadata) => { setCurrentImage(data, metadata); });
                    }
                    catch (e) {
                        setCurrentImage(e.target.result, null);
                    }
                }
                reader.readAsDataURL(file);
            }
            else if (file.type.startsWith('video/') || file.type.startsWith('audio/')) {
                let reader = new FileReader();
                reader.onload = (e) => setCurrentImage(e.target.result);
                reader.readAsDataURL(file);
            }
            else if (file.name.endsWith('.json') || file.type == 'application/json') {
                let reader = new FileReader();
                reader.onload = (e) => {
                    try {
                        let metadata = interpretMetadata(e.target.result);
                        if (metadata) {
                            setCurrentImage('imgs/model_placeholder.jpg', metadata, '', false, false, false, true);
                        }
                    }
                    catch (e) {
                        showError(`Failed to parse JSON metadata: ${e}`);
                    }
                }
                reader.readAsText(file);
            }
        }
    });
}
imageInputHandler();

class ImageCompareHelper {
    static modeDefinitions = {
        side: { layout: 'side' },
        slide_horizontal: { layout: 'slide', axis: 'x' },
        slide_vertical: { layout: 'slide', axis: 'y' },
        transparency: { layout: 'transparency' },
        single: { layout: 'single' }
    };

    constructor() {
        this.zoomRate = 1.1;
        this.modal = getRequiredElementById('image_compare_modal');
        this.modalJq = $(this.modal);
        this.stage = getRequiredElementById('image_compare_stage');
        document.addEventListener('click', (e) => {
            if (e.target.tagName == 'BODY') {
                return;
            }
            if (!this.noClose && this.isOpen() && !findParentOfClass(e.target, 'imageview_popup_modal_undertext') && !findParentOfClass(e.target, 'image_compare_metadata')) {
                this.close();
                e.preventDefault();
                e.stopPropagation();
                return false;
            }
            this.noClose = false;
        }, true);
        this.modalJq.on('hidden.bs.modal', () => {
            this.close();
        });
        this.modalJq.on('shown.bs.modal', () => {
            if (this.hasSelection()) {
                this.applyView();
            }
        });
        this.stage.addEventListener('wheel', this.onWheel.bind(this), { passive: false });
        this.stage.addEventListener('mousedown', this.onMouseDown.bind(this));
        document.addEventListener('mouseup', this.onGlobalMouseUp.bind(this));
        document.addEventListener('mousemove', this.onGlobalMouseMove.bind(this));
        window.addEventListener('resize', this.onWindowResize.bind(this));
        this.mode = 'side';
        this.left = null;
        this.right = null;
        this.showMetadata = false;
        this.resetViewportState();
        this.modeButtonMap = {};
        for (let button of this.modal.querySelectorAll('[data-compare-mode]')) {
            let mode = button.dataset.compareMode;
            button.addEventListener('click', () => this.setMode(mode));
            this.modeButtonMap[mode] = button;
        }
        this.swapButton = getRequiredElementById('image_compare_swap_button');
        this.swapButton.addEventListener('click', () => this.swapImages());
        this.metadataToggleButton = getRequiredElementById('image_compare_metadata_toggle_button');
        this.metadataToggleButton.addEventListener('click', () => this.toggleMetadataVisibility(!this.showMetadata));
        this.transparencyRow = getRequiredElementById('image_compare_transparency_row');
        this.transparencySlider = getRequiredElementById('image_compare_transparency_slider');
        this.transparencyValue = getRequiredElementById('image_compare_transparency_value');
        this.transparencySlider.addEventListener('input', () => {
            this.transparencyPercent = parseFloat(this.transparencySlider.value);
            this.transparencyValue.innerText = `${Math.round(this.transparencyPercent)}%`;
            this.getOverlay()?.style.setProperty('--image-compare-transparency', `${this.transparencyPercent / 100}`);
        });
        this.metadataDiv = createDiv(null, 'image_compare_metadata current-image-data extras-wrapper-sideblock');
        this.modal.querySelector('.imageview_modal_imagewrap').appendChild(this.metadataDiv);
        this.updateMetadataVisibility();
        this.updateModeControls();
        this.supportedTypes = ['image', 'video'];
        this.scrubRow = getRequiredElementById('image_compare_scrub_row');
        this.videoControls = null;
    }

    getImgOrContainer() {
        if (this.isOverlayMode()) {
            let overlay = this.getOverlay();
            return overlay ? [overlay] : [];
        }
        return [...this.stage.querySelectorAll('.image_compare_slot')];
    }

    getImg() {
        return [...this.stage.querySelectorAll('.image_compare_media')];
    }

    getContainerAlignment(container) {
        if (ImageCompareHelper.modeDefinitions[this.mode].layout != 'side' || window.matchMedia('(max-width: 900px)').matches) {
            return 'center';
        }
        if (this.getImgOrContainer()[0] == container) {
            return 'right';
        }
        return 'left';
    }

    getHeightPercent() {
        let img = this.getImg()[0];
        if (img && img.style.height) {
            return parseFloat((img.style.height || '100%').replaceAll('%', ''));
        }
        let layout = this.getStateLayout();
        if (!layout || !layout.rect.height) {
            return this.zoom * 100;
        }
        return (layout.mediaHeight * this.zoom / layout.rect.height) * 100;
    }

    getImgLeft() {
        let img = this.getImg()[0];
        let layout = this.getStateLayout();
        if (!img || !layout) {
            return this.panX;
        }
        let left = parseFloat((img.style.left || `${layout.baseLeft}px`).replaceAll('px', ''));
        if (isNaN(left)) {
            return this.panX;
        }
        return left - layout.baseLeft;
    }

    getImgTop() {
        let img = this.getImg()[0];
        let layout = this.getStateLayout();
        if (!img || !layout) {
            return this.panY;
        }
        let top = parseFloat((img.style.top || `${layout.baseTop}px`).replaceAll('px', ''));
        if (isNaN(top)) {
            return this.panY;
        }
        return top - layout.baseTop;
    }

    onMouseDown(e) {
        if (!this.hasSelection()) {
            return;
        }
        if (e.button == 2) { // right-click
            return;
        }
        let viewport = this.getViewportFromTarget(e.target);
        if (!viewport || e.ctrlKey || e.shiftKey) {
            return;
        }
        let divider = this.getOverlayDividerFromTarget(e.target);
        if (divider) {
            this.updateOverlaySplitFromClientPosition(viewport, e.clientX, e.clientY);
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;
            this.isAdjustingOverlaySplit = true;
            this.setViewportCursor(this.getSlideAxis() == 'y' ? 'ns-resize' : 'ew-resize');
            e.preventDefault();
            e.stopPropagation();
            return;
        }
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.isDragging = true;
        this.setViewportCursor('grabbing');
        e.preventDefault();
        e.stopPropagation();
    }

    onGlobalMouseUp(e) {
        if (!this.isDragging && !this.isAdjustingOverlaySplit) {
            return;
        }
        this.setViewportCursor('grab');
        this.isDragging = false;
        this.isAdjustingOverlaySplit = false;
        this.noClose = this.didDrag;
        this.didDrag = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;
    }

    moveImg(xDiff, yDiff) {
        if (this.getImgOrContainer().length == 0) {
            return;
        }
        let newLeft = this.getImgLeft() + xDiff;
        let newTop = this.getImgTop() + yDiff;
        this.clampPan(newLeft, newTop);
    }

    onGlobalMouseMove(e) {
        if (this.isAdjustingOverlaySplit) {
            let xDiff = e.clientX - this.lastMouseX;
            let yDiff = e.clientY - this.lastMouseY;
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;
            let overlay = this.getOverlay();
            if (overlay) {
                this.updateOverlaySplitFromClientPosition(overlay, e.clientX, e.clientY);
            }
            if (Math.abs(xDiff) > 1 || Math.abs(yDiff) > 1) {
                this.didDrag = true;
            }
            e.preventDefault();
            return;
        }
        if (!this.isDragging) {
            return;
        }
        let xDiff = e.clientX - this.lastMouseX;
        let yDiff = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.moveImg(xDiff, yDiff);
        if (Math.abs(xDiff) > 1 || Math.abs(yDiff) > 1) {
            this.didDrag = true;
        }
        this.applyView();
        e.preventDefault();
    }

    onWheel(e) {
        if (!this.hasSelection() || e.ctrlKey || e.shiftKey) {
            return;
        }
        let viewport = this.getViewportFromTarget(e.target);
        let layout = this.getViewportLayout(viewport);
        if (!viewport || !e.deltaY) {
            return;
        }
        if (!layout) {
            return;
        }
        let rect = layout.rect;
        if (!rect.width || !rect.height) {
            return;
        }
        let origHeight = this.getHeightPercent();
        let zoom = Math.pow(this.zoomRate, -e.deltaY / 100);
        let minHeight = 10;
        let maxHeight = this.getMaxHeight();
        if (maxHeight <= 0) {
            maxHeight = Math.max(minHeight, origHeight * 4);
        }
        let newHeight = Math.max(minHeight, Math.min(origHeight * zoom, maxHeight));
        if (Math.abs(newHeight - origHeight) < 0.0001) {
            e.preventDefault();
            return;
        }
        this.updateImageRendering(newHeight);
        this.setViewportCursor('grab');
        let localX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        let localY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
        let zoomRatio = newHeight / origHeight;
        let imgLeft = this.getImgLeft();
        let imgTop = this.getImgTop();
        let newPanX = localX - layout.baseLeft - (localX - layout.baseLeft - imgLeft) * zoomRatio;
        let newPanY = localY - layout.baseTop - (localY - layout.baseTop - imgTop) * zoomRatio;
        this.panX = newPanX;
        this.panY = newPanY;
        this.setHeightPercent(newHeight);
        this.clampPan(newPanX, newPanY);
        this.applyView();
        e.preventDefault();
    }

    onImgLoad() {
        this.applyView();
    }

    renderMediaElement(src, mediaClass, imageAttrs = '', videoAttrs = '', audioAttrs = '', allowAudio = true) {
        let encodedSrc = escapeHtmlForUrl(src);
        let videoType = isVideoExt(src);
        if (videoType) {
            return `<video class="${mediaClass}" ${videoAttrs}><source src="${encodedSrc}" type="${videoType}"></video>`;
        }
        if (allowAudio && isAudioExt(src)) {
            return `<audio class="${mediaClass}" src="${encodedSrc}" ${audioAttrs}></audio>`;
        }
        return `<img class="${mediaClass}" src="${encodedSrc}" ${imageAttrs}>`;
    }

    getMetadataEntryMap(metadata) {
        let formatted = getFormattedMetadataEntries(metadata);
        let result = {};
        for (let entry of formatted.entries) {
            result[entry.id] = entry;
        }
        return result;
    }

    renderMetadataCell(entry) {
        if (!entry) {
            return '';
        }
        return entry.valueHtml + entry.extras;
    }

    renderMetadataTable() {
        let leftEntries = this.getMetadataEntryMap(this.left?.metadata);
        let rightEntries = this.getMetadataEntryMap(this.right?.metadata);
        let ids = Object.keys(leftEntries);
        for (let id of Object.keys(rightEntries)) {
            if (!ids.includes(id)) {
                ids.push(id);
            }
        }
        if (ids.length == 0) {
            return '';
        }
        let result = '<table class="image_compare_metadata_table"><thead><tr><th class="translate">Parameter</th><th class="translate">Image 1</th><th class="translate">Image 2</th></tr></thead><tbody>';
        for (let id of ids) {
            let entry = leftEntries[id] || rightEntries[id];
            let leftEntry = leftEntries[id];
            let rightEntry = rightEntries[id];
            let sameClass = leftEntry && rightEntry && leftEntry.compareValue == rightEntry.compareValue ? ' image_compare_metadata_same' : '';
            result += `<tr class="param_view_block tag-text tag-type-${entry.hash}${entry.added}${sameClass}"><td><span class="param_view_name" title="${escapeHtmlNoBr(entry.keyTitle)}">${escapeHtml(entry.key)}</span></td><td>${this.renderMetadataCell(leftEntry)}</td><td>${this.renderMetadataCell(rightEntry)}</td></tr>`;
        }
        return `${result}</tbody></table>`;
    }

    updateMetadataVisibility() {
        this.metadataDiv.style.display = this.showMetadata && this.metadataDiv.innerHTML ? '' : 'none';
        this.metadataToggleButton.setAttribute('aria-pressed', this.showMetadata ? 'true' : 'false');
    }

    toggleMetadataVisibility(showMetadata) {
        this.showMetadata = showMetadata;
        this.updateMetadataVisibility();
        if (this.hasSelection()) {
            this.applyView();
        }
    }

    showComparison(left, right) {
        if (this.left?.src != left?.src || this.right?.src != right?.src) {
            this.clearVideoControls();
        }
        this.left = left;
        this.right = right;
        let wasAlreadyOpen = this.isOpen();
        this.render();
        if (wasAlreadyOpen) {
            this.applyView();
        }
        else {
            this.modalJq.modal('show');
        }
    }

    close() {
        if (this.isOpen()) {
            if (this.modal.contains(document.activeElement)) {
                document.activeElement.blur();
            }
            this.modalJq.modal('hide');
        }
        this.reset();
    }

    isOpen() {
        return this.modalJq.is(':visible');
    }

    isShowingPair(a, b) {
        return this.isOpen() && this.left?.src == a?.src && this.right?.src == b?.src;
    }

    getMediaLayout(container, media) {
        if (!container || !media) {
            return null;
        }
        let rect = container.getBoundingClientRect();
        if (!rect.width || !rect.height) {
            return null;
        }
        let width = media.naturalWidth ?? media.videoWidth;
        let height = media.naturalHeight ?? media.videoHeight;
        if (!width || !height) {
            return null;
        }
        let imgAspectRatio = width / height;
        let targetWidth = rect.height * imgAspectRatio;
        let mediaWidth = targetWidth;
        let mediaHeight = rect.height;
        if (targetWidth > rect.width) {
            mediaWidth = rect.width;
            mediaHeight = rect.width / imgAspectRatio;
        }
        let baseLeft = 0;
        let alignment = this.getContainerAlignment(container);
        if (alignment == 'center') {
            baseLeft = (rect.width - mediaWidth) / 2;
        }
        else if (alignment == 'right') {
            baseLeft = rect.width - mediaWidth;
        }
        return {
            viewport: container,
            media: media,
            rect: rect,
            mediaWidth: mediaWidth,
            mediaHeight: mediaHeight,
            baseLeft: baseLeft,
            baseTop: (rect.height - mediaHeight) / 2
        };
    }

    getStateLayout() {
        return this.getViewportLayout(this.getImgOrContainer()[0]);
    }

    getMediaMaxHeight(img) {
        if (!img) {
            return 0;
        }
        let width = img.naturalWidth ?? img.videoWidth;
        let height = img.naturalHeight ?? img.videoHeight;
        if (!width || !height) {
            return 0;
        }
        return Math.sqrt(width * height) * 2;
    }

    getMaxHeight() {
        let maxHeight = 0;
        for (let img of this.getImg()) {
            maxHeight = Math.max(maxHeight, this.getMediaMaxHeight(img));
        }
        return maxHeight;
    }

    updateImageRendering(heightPercent = this.getHeightPercent()) {
        for (let img of this.getImg()) {
            let maxHeight = this.getMediaMaxHeight(img);
            if (maxHeight > 0 && heightPercent > maxHeight / 5) {
                img.style.imageRendering = 'pixelated';
            }
            else {
                img.style.imageRendering = '';
            }
        }
    }

    setHeightPercent(heightPercent) {
        let layout = this.getStateLayout();
        if (!layout || !layout.rect.height || !layout.mediaHeight) {
            this.zoom = Math.max(0.1, heightPercent / 100);
            return;
        }
        let baseHeightPercent = (layout.mediaHeight / layout.rect.height) * 100;
        if (baseHeightPercent <= 0) {
            return;
        }
        this.zoom = Math.max(0.1, heightPercent / baseHeightPercent);
    }

    resetViewportState() {
        this.overlaySplitPercent = 50;
        this.transparencyPercent = 50;
        this.zoom = 1;
        this.panX = 0;
        this.panY = 0;
        this.lastMouseX = 0;
        this.lastMouseY = 0;
        this.isDragging = false;
        this.isAdjustingOverlaySplit = false;
        this.didDrag = false;
        this.noClose = false;
    }

    reset() {
        this.stopPanning(true);
        this.left = null;
        this.right = null;
        this.mode = 'side';
        this.showMetadata = false;
        this.resetViewportState();
        this.setStageContent('side', '');
        this.clearVideoControls();
        this.metadataDiv.innerHTML = '';
        this.updateMetadataVisibility();
        this.updateModeControls();
    }

    isOverlayMode() {
        return this.isSlideMode() || ImageCompareHelper.modeDefinitions[this.mode].layout == 'transparency';
    }

    isSlideMode() {
        return ImageCompareHelper.modeDefinitions[this.mode].layout == 'slide';
    }

    getSlideAxis() {
        return ImageCompareHelper.modeDefinitions[this.mode].axis || 'x';
    }

    swapImages() {
        if (!this.hasSelection()) {
            return;
        }
        [this.left, this.right] = [this.right, this.left];
        this.render();
    }

    setMode(mode) {
        if (mode == this.mode) {
            this.updateModeControls();
            return;
        }
        this.mode = mode;
        if (this.hasSelection()) {
            this.render();
        }
        else {
            this.updateModeControls();
        }
    }

    updateModeControls() {
        for (let [mode, button] of Object.entries(this.modeButtonMap)) {
            button.setAttribute('aria-pressed', this.mode == mode ? 'true' : 'false');
        }
        this.transparencyRow.style.display = ImageCompareHelper.modeDefinitions[this.mode].layout == 'transparency' ? '' : 'none';
        this.transparencySlider.value = this.transparencyPercent;
        updateRangeStyle(this.transparencySlider);
        this.transparencyValue.innerText = `${Math.round(this.transparencyPercent)}%`;
    }

    setStageContent(layout, html) {
        for (let media of this.stage.querySelectorAll('video, audio')) {
            media.pause();
        }
        this.stage.classList.toggle('image_compare_stage_overlay', layout == 'overlay');
        this.stage.classList.toggle('image_compare_stage_side', layout == 'side');
        this.stage.classList.toggle('image_compare_stage_single', layout == 'single');
        this.stage.innerHTML = html;
    }

    render() {
        this.stopPanning(true);
        this.updateModeControls();
        let resumeTime = this.videoControls ? this.videoControls.media.currentTime : 0;
        let resumePaused = this.videoControls ? this.videoControls.media.paused : false;
        if (!this.hasSelection()) {
            this.setStageContent('side', '');
            this.clearVideoControls();
            this.metadataDiv.innerHTML = '';
            this.updateMetadataVisibility();
            this.updateModeControls();
            return;
        }
        if (this.isOverlayMode()) {
            this.renderOverlay();
        }
        else if (ImageCompareHelper.modeDefinitions[this.mode].layout == 'single') {
            this.setStageContent('single', `<div class="image_compare_slot">${this.renderMedia(this.left, 'left')}</div>`);
        }
        else {
            this.setStageContent('side', `
                <div class="image_compare_slot">${this.renderMedia(this.left, 'left')}</div>
                <div class="image_compare_slot">${this.renderMedia(this.right, 'right')}</div>`
            );
        }
        this.setupVideoControls(resumeTime, resumePaused);
        let metadataHtml = this.renderMetadataTable();
        this.metadataDiv.innerHTML = metadataHtml;
        this.updateMetadataVisibility();
        this.applyView();
    }

    renderOverlay() {
        let overlayClasses = ['image_compare_overlay'];
        if (this.isSlideMode()) {
            if (this.getSlideAxis() == 'y') {
                overlayClasses.push('image_compare_overlay_slide_vertical');
            }
        }
        else {
            overlayClasses.push('image_compare_overlay_transparency');
        }
        this.setStageContent('overlay', `
            <div class="image_compare_slot">
                <div class="${overlayClasses.join(' ')}" style="--image-compare-split:${this.overlaySplitPercent}%;--image-compare-transparency:${this.transparencyPercent / 100};">
                    <div class="image_compare_overlay_layer image_compare_overlay_layer_left">${this.renderMedia(this.left, 'left')}</div>
                    <div class="image_compare_overlay_layer image_compare_overlay_layer_right">${this.renderMedia(this.right, 'right')}</div>
                    ${this.isSlideMode() ? '<div class="image_compare_overlay_divider"></div>' : ''}
                </div>
            </div>`
        );
    }

    setupVideoControls(resumeTime, resumePaused) {
        this.videoControls?.destroy();
        this.videoControls = null;
        let videos = [...this.stage.querySelectorAll('video.image_compare_media')];
        this.scrubRow.classList.toggle('image_compare_scrub_row_active', videos.length > 0);
        if (videos.length == 0) {
            return;
        }
        let primary = videos.find(video => video.dataset.compareSide == 'left') ?? videos[0];
        this.videoControls = new CompareVideoControls(videos, primary, this.scrubRow, resumeTime, resumePaused);
    }

    clearVideoControls() {
        this.videoControls?.destroy();
        this.videoControls = null;
        this.scrubRow.classList.remove('image_compare_scrub_row_active');
    }

    updateOverlaySplitFromClientPosition(stage, clientX, clientY) {
        let rect = stage.getBoundingClientRect();
        let split;
        if (this.getSlideAxis() == 'y') {
            if (!rect.height) {
                return;
            }
            split = ((clientY - rect.top) / rect.height) * 100;
        }
        else {
            if (!rect.width) {
                return;
            }
            split = ((clientX - rect.left) / rect.width) * 100;
        }
        this.overlaySplitPercent = Math.max(2, Math.min(98, split));
        stage.style.setProperty('--image-compare-split', `${this.overlaySplitPercent}%`);
    }

    stopPanning(ignoreDragClose = false) {
        this.setViewportCursor('grab');
        this.isDragging = false;
        this.isAdjustingOverlaySplit = false;
        this.noClose = ignoreDragClose ? false : this.didDrag;
        this.didDrag = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;
    }

    getViewportLayout(viewport) {
        if (!viewport) {
            return;
        }
        let media = viewport.querySelector('.image_compare_media');
        if (!media) {
            return;
        }
        return this.getMediaLayout(media.parentElement, media);
    }

    clampPan(panX = this.getImgLeft(), panY = this.getImgTop()) {
        let imgs = this.getImg();
        if (imgs.length == 0) {
            return;
        }
        let minPanX = -Infinity;
        let maxPanX = Infinity;
        let minPanY = -Infinity;
        let maxPanY = Infinity;
        for (let img of imgs) {
            let layout = this.getMediaLayout(img.parentElement, img);
            if (!layout) {
                continue;
            }
            let zoomedWidth = layout.mediaWidth * this.zoom;
            let zoomedHeight = layout.mediaHeight * this.zoom;
            let overWidth = layout.rect.width / 2;
            let overHeight = layout.rect.height / 2;
            minPanX = Math.max(minPanX, layout.rect.width - zoomedWidth - overWidth - layout.baseLeft);
            maxPanX = Math.min(maxPanX, overWidth - layout.baseLeft);
            minPanY = Math.max(minPanY, layout.rect.height - zoomedHeight - overHeight - layout.baseTop);
            maxPanY = Math.min(maxPanY, overHeight - layout.baseTop);
        }
        if (minPanX > maxPanX) {
            this.panX = (minPanX + maxPanX) / 2;
        }
        else {
            this.panX = Math.min(maxPanX, Math.max(minPanX, panX));
        }
        if (minPanY > maxPanY) {
            this.panY = (minPanY + maxPanY) / 2;
        }
        else {
            this.panY = Math.min(maxPanY, Math.max(minPanY, panY));
        }
    }

    getViewportFromTarget(target) {
        if (!target || !target.closest) {
            return null;
        }
        if (this.isOverlayMode()) {
            return target.closest('.image_compare_overlay');
        }
        return target.closest('.image_compare_slot');
    }

    getOverlayDividerFromTarget(target) {
        if (!this.isSlideMode() || !target || !target.closest) {
            return null;
        }
        return target.closest('.image_compare_overlay_divider');
    }

    setViewportCursor(cursor) {
        for (let viewport of this.getImgOrContainer()) {
            viewport.style.cursor = cursor;
        }
        let divider = this.stage.querySelector('.image_compare_overlay_divider');
        if (divider) {
            let idleCursor = this.getSlideAxis() == 'y' ? 'ns-resize' : 'ew-resize';
            divider.style.cursor = cursor == 'grab' ? idleCursor : cursor;
        }
    }

    getOverlay() {
        return this.stage.querySelector('.image_compare_overlay');
    }

    applyView() {
        let imgs = this.getImg();
        if (imgs.length == 0) {
            return;
        }
        this.clampPan(this.panX, this.panY);
        for (let img of imgs) {
            let container = img.parentElement;
            let layout = this.getMediaLayout(container, img);
            if (!layout) {
                continue;
            }
            img.style.left = `${layout.baseLeft + this.panX}px`;
            img.style.top = `${layout.baseTop + this.panY}px`;
            img.style.height = `${(layout.mediaHeight * this.zoom / layout.rect.height) * 100}%`;
            img.style.maxWidth = 'none';
            img.style.maxHeight = 'none';
            img.style.objectFit = 'unset';
            img.style.margin = '0';
        }
        let overlay = this.getOverlay();
        overlay?.style.setProperty('--image-compare-split', `${this.overlaySplitPercent}%`);
        overlay?.style.setProperty('--image-compare-transparency', `${this.transparencyPercent / 100}`);
        this.updateImageRendering();
    }

    onWindowResize() {
        if (!this.hasSelection() || !this.isOpen()) {
            return;
        }
        this.applyView();
    }

    renderMedia(media, side) {
        return this.renderMediaElement(
            media.src,
            'image_compare_media',
            `alt="Compared media" data-compare-side="${side}" onload="imageCompareHelper.onImgLoad()"`,
            `autoplay loop muted playsinline data-compare-side="${side}" onloadedmetadata="imageCompareHelper.onImgLoad()"`,
            '',
            false,
        );
    }

    hasSelection() {
        return this.left && this.right;
    }

    evaluateSelection(items) {
        if (items.length == 0) {
            return { state: 'partial', reason: 'Select 2 images or 2 videos to compare.' };
        }
        if (items.length == 1) {
            return { state: 'partial', reason: 'Select 1 more image or video to compare.' };
        }
        if (items.length > 2) {
            return { state: 'invalid', reason: 'Compare only supports exactly 2 selected items.' };
        }
        if (!this.supportedTypes.includes(items[0].mediaType) || !this.supportedTypes.includes(items[1].mediaType)) {
            return { state: 'invalid', reason: 'Compare only supports images and videos.' };
        }
        return { state: 'ready', reason: 'Compare the selected items.' };
    }
}

let imageCompareHelper = new ImageCompareHelper();
