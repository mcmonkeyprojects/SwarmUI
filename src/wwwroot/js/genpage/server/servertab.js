class ExtensionsManager {
    constructor() {
        this.newInstallsCard = getRequiredElementById('extensions_installed_card');
    }

    installExtension(name, button) {
        button.disabled = true;
        let infoDiv = createDiv(null, 'installing_info', 'Installing (check server logs for details)...');
        button.parentElement.querySelectorAll('.installing_info').forEach(e => e.remove());
        button.parentElement.appendChild(infoDiv);
        genericRequest('InstallExtension', {'extensionName': name}, data => {
            button.parentElement.innerHTML = 'Installed, restart to load';
            this.newInstallsCard.style.display = 'block';
        }, 0, e => {
            infoDiv.innerText = 'Failed to install: ' + e;
            button.disabled = false;
        });
    }

    restartServer() {
        let restartButton = getRequiredElementById('extension_restart_button');
        restartButton.disabled = true;
        restartButton.parentElement.appendChild(createDiv(null, null, 'Restarting server... please wait a moment then refresh the page'));
        genericRequest('UpdateAndRestart', {'force': true}, data => {});
    }

    updateExtension(name, button) {
        button.disabled = true;
        button.parentElement.querySelectorAll('.installing_info').forEach(e => e.remove());
        let infoDiv = createDiv(null, 'installing_info', 'Updating (check server logs for details)...');
        button.parentElement.appendChild(infoDiv);
        genericRequest('UpdateExtension', {'extensionName': name}, data => {
            if (data.success) {
                button.parentElement.innerHTML = 'Updated, restart to load';
                this.newInstallsCard.style.display = 'block';
            }
            else {
                button.disabled = false;
                infoDiv.innerText = 'No update available';
            }
        }, 0, e => {
            infoDiv.innerText = 'Failed to update: ' + e;
            button.disabled = false;
        });
    }

    uninstallExtension(name, button) {
        button.disabled = true;
        button.parentElement.querySelectorAll('.installing_info').forEach(e => e.remove());
        let infoDiv = createDiv(null, 'installing_info', 'Uninstalling (check server logs for details)...');
        button.parentElement.appendChild(infoDiv);
        genericRequest('UninstallExtension', {'extensionName': name}, data => {
            button.parentElement.innerHTML = 'Uninstalled, restart to apply';
            this.newInstallsCard.style.display = 'block';
        }, 0, e => {
            infoDiv.innerText = 'Failed to uninstall: ' + e;
            button.disabled = false;
        });
    }

    /** Toggles visibility of available extensions marked as hidden. */
    toggleShowHidden() {
        getRequiredElementById('available_extensions_table').classList.toggle('extensions-show-hidden', getRequiredElementById('extensions_show_hidden').checked);
    }

    setExtensionEnabled(extensionName, enabled, button) {
        button.disabled = true;
        button.parentElement.querySelectorAll('.installing_info').forEach(e => e.remove());
        let infoDiv = createDiv(null, 'installing_info', (enabled ? 'Enabling' : 'Disabling') + ' (restart required)...');
        button.parentElement.appendChild(infoDiv);
        genericRequest('SetExtensionEnabled', {'extensionName': extensionName, 'enabled': enabled}, data => {
            button.parentElement.innerHTML = (enabled ? 'Enabled' : 'Disabled') + ', restart to apply';
            this.newInstallsCard.style.display = 'block';
        }, 0, e => {
            infoDiv.innerText = (enabled ? 'Failed to enable: ' : 'Failed to disable: ') + e;
            button.disabled = false;
        });
    }
}

extensionsManager = new ExtensionsManager();

class UserAdminManager {
    constructor() {
        this.tabButton = getRequiredElementById('manageusersbutton');
        this.tabButton.addEventListener('click', () => this.onTabButtonClick());
        this.filterBox = getRequiredElementById('admin_user_filter');
        this.filterClear = getRequiredElementById('admin_user_clear_input_icon');
        this.leftBoxRoleList = getRequiredElementById('manage_users_leftbox_content_rolelist');
        this.leftBoxUserList = getRequiredElementById('manage_users_leftbox_content_userlist');
        this.rightBox = getRequiredElementById('manage_users_rightbox_content');
        this.addUserMenuInputs = getRequiredElementById('add_user_menu_inputs');
        this.addUserMenuInputs.innerHTML =
            makeGenericPopover('addusermenu_name', 'Username', 'text', "The name to give to the user.\nThis will be used as a unique lookup ID, so keep it simple.\nNo funky symbols, spaces, etc.", '')
            + makeTextInput(null, 'addusermenu_name', '', 'Username', '', '', 'normal', "New user's name...", false, false, true)
            + makeGenericPopover('addusermenu_pass', 'Password', 'text', "Initial password to give to the user. The user will be asked to change this immediately after logging in automatically.", '')
            + makeTextInput(null, 'addusermenu_pass', '', 'Password', '', '', 'password', "New user's password...", false, false, true)
            + makeGenericPopover('addusermenu_role', 'Role', 'dropdown', "Initial role to give to the user. This can be changed later.", '')
            + makeDropdownInput(null, 'addusermenu_role', '', 'Role', '', ['user', 'guest'], 'user', false, true, ['User', 'Guest']);
        this.addUserNameInput = getRequiredElementById('addusermenu_name');
        this.addUserPassInput = getRequiredElementById('addusermenu_pass');
        this.addUserRoleInput = getRequiredElementById('addusermenu_role');
        this.addRoleMenuInputs = getRequiredElementById('add_role_menu_inputs');
        this.addRoleMenuInputs.innerHTML =
            makeGenericPopover('addrolemenu_name', 'Role Name', 'text', "The name to give to the role.\nThis will be used as a unique lookup ID, so keep it simple.\nNo funky symbols, spaces, etc.", '')
            + makeTextInput(null, 'addrolemenu_name', '', 'Role Name', '', '', 'normal', "New role's name...", false, false, true);
        this.addRoleNameInput = getRequiredElementById('addrolemenu_name');
        this.displayedRole = null;
        this.displayedUser = null;
        this.roles = {};
        this.userNames = [];
        this.permissions_info = null;
        this.permissions_ordered = null;
    }

    updateFilter() {
        this.buildRoleList();
        this.buildUserList();
        this.filterClear.style.display = this.filterBox.value.length > 0 ? 'block' : 'none';
    }

    clearFilter() {
        this.filterBox.value = '';
        this.filterBox.focus();
        this.updateFilter();
    }

    onTabButtonClick() {
        this.rebuildRoleList();
        this.setRightboxDefault();
        genericRequest('AdminListUsers', {}, data => {
            this.userNames = data.users;
            this.buildUserList();
        });
    }

    buildUserList() {
        let html = '';
        for (let user of this.userNames) {
            if (!this.filterBox.value || user.includes(this.filterBox.value)) {
                html += `<div class="admin-user-manage-name" onclick="userAdminManager.clickUser(unescapeHtml('${escapeHtml(user)}'))" title="Click to manage user '${escapeHtml(user)}'">${escapeHtml(user)}</div>`;
            }
        }
        this.leftBoxUserList.innerHTML = html;
    }

    setNothingDisplayed() {
        this.displayedRole = null;
        this.displayedUser = null;
    }

    setStaticRightBox(html) {
        this.setNothingDisplayed();
        this.rightBox.innerHTML = html;
    }

    setRightboxDefault() {
        this.setStaticRightBox(`<span class="translate">Welcome, admin! Select a user on the left to configure them.</span><br><br><b>THIS IS A WORK IN PROGRESS, IT IS NOT COMPLETE YET</b>`);
    }

    setRightboxLoading() {
        this.setStaticRightBox(`<span class="translate">Loading...</span><div class="loading-spinner-parent"><div class="loading-spinner"><div class="loadspin1"></div><div class="loadspin2"></div><div class="loadspin3"></div></div></div>`);
        uiImprover.runLoadSpinner(this.rightBox);
    }

    clickUser(name) {
        this.setRightboxLoading();
        // TODO
        this.setNothingDisplayed();
        this.displayedUser = name;
        this.curUserSettingsEditTracker = {
            known: {},
            altered: {}
        };
        let prefix = `admin_edit_user_${escapeHtml(name)}_settings_`;
        this.rightBox.innerHTML = `<div class="admin-user-right-titlebar">User: <span class="admin-user-right-titlebar-name">${escapeHtml(name)}</span></div>`
            + (name == user_id ? `<div class="admin-user-manage-notice translate">This is you! You shouldn't admin-edit yourself.</div>` : `<button type="button" class="basic-button translate" onclick="userAdminManager.deleteUser(unescapeHtml('${escapeHtml(name)}'))">Delete User</button> <button type="button" class="basic-button translate" onclick="userAdminManager.impersonateUser(unescapeHtml('${escapeHtml(name)}'))">Impersonate User</button>`)
            + `<br><br><button type="button" class="basic-button translate" onclick="userAdminManager.editUserPw(unescapeHtml('${escapeHtml(name)}'))">Change User Password</button>`
            + `&emsp;<span class="translate">Password was set by: </span><b class="translate password-set-by-field"></b>`
            + `<br><span class="translate">OAuth email: </span><input type="text" class="translate oauth-email-field" value="" /> <button type="button" class="basic-button translate" onclick="userAdminManager.editUserOAuth(unescapeHtml('${escapeHtml(name)}'))">Apply OAuth Email Change</button>`
            + `<br><span class="translate">Total generation time: </span><b class="total-gen-time-field"></b>`
            + `<br><br><div class="admin_edit_user_settings_container" id="admin_edit_user_settings_container"></div>
            <div class="settings_submit_confirmer" id="${prefix}confirmer">
                <span class="settings_submit_confirmer_text">Save <span id="${prefix}edit_count">0</span> edited setting(s)?</span>
                <button type="button" class="btn btn-primary basic-button translate" onclick="userAdminManager.saveUserSettings()">Save</button>
                <button type="button" class="btn btn-secondary basic-button translate" onclick="userAdminManager.cancelUserSettings()">Cancel</button>
            </div>`;
        let userSettingsContainer = getRequiredElementById('admin_edit_user_settings_container');
        genericRequest('AdminGetUserInfo', {'name': name}, data => {
            if (this.displayedUser != name) {
                return;
            }
            this.rightBox.querySelector('.password-set-by-field').innerText = data.password_set_by_admin ? 'Admin' : 'User';
            this.rightBox.querySelector('.oauth-email-field').value = data.oauth_email;
            this.rightBox.querySelector('.total-gen-time-field').innerText = durationStringify(data.total_gen_time_seconds);
            buildSettingsMenu(userSettingsContainer, data.settings, prefix, this.curUserSettingsEditTracker);
        });
    }

    saveUserSettings() {
        genericRequest('AdminChangeUserSettings', { name: this.displayedUser, settings: this.curUserSettingsEditTracker.altered }, data => {
            getRequiredElementById(`admin_edit_user_${escapeHtml(this.displayedUser)}_settings_confirmer`).style.display = 'none';
            this.clickUser(this.displayedUser);
        });
    }

    cancelUserSettings() {
        doSettingsReset(`admin_edit_user_${escapeHtml(this.displayedUser)}_settings_`, this.curUserSettingsEditTracker);
    }

    editUserPw(name) {
        this.displayedUser = name;
        $('#server_change_user_password_modal').modal('show');
    }

    editUserOAuth(name) {
        let email = this.rightBox.querySelector('.oauth-email-field').value;
        genericRequest('AdminSetUserOAuthEmail', {'name': name, 'email': email}, data => {
            this.clickUser(name);
        });
    }

    impersonateUser(name) {
        let url = new URL(window.location.href);
        url.searchParams.set('impersonate', name);
        url.hash = '';
        window.location.href = url.toString();
    }

    async changeUserPwSubmit() {
        let resultArea = getRequiredElementById('server_change_user_password_result_area');
        let submitButton = getRequiredElementById('server_change_user_password_submit_button');
        let newPassword = getRequiredElementById('server_change_user_password_new_password');
        let newPassword2 = getRequiredElementById('server_change_user_password_new_password2');
        if (newPassword.value != newPassword2.value) {
            resultArea.innerText = 'New passwords do not match';
            return;
        }
        if (newPassword.value.length < 8) {
            resultArea.innerText = 'New password must be at least 8 characters long';
            return;
        }
        resultArea.innerText = 'Submitting...';
        submitButton.disabled = true;
        let pwHash = await doPasswordClientPrehash(this.displayedUser, newPassword.value);
        genericRequest('AdminSetUserPassword', {'name': this.displayedUser, 'password': pwHash}, data => {
            resultArea.innerText = 'Password changed.';
            setTimeout(() => {
                resultArea.innerText = '';
                newPassword.value = '';
                newPassword2.value = '';
                submitButton.disabled = false;
                $('#server_change_user_password_modal').modal('hide');
            }, 1000);
        }, 0, e => {
            resultArea.innerText = 'Error: ' + e;
            submitButton.disabled = false;
        });
    }

    deleteUser(name) {
        if (!confirm(`Are you sure you want to delete the user '${name}'?\nThis action cannot be undone.\nMost user data will be lost. Image outputs will remain on drive. Changes outside of user personal data will remain.`)) {
            return;
        }
        genericRequest('AdminDeleteUser', {'name': name}, data => {
            this.onTabButtonClick();
            this.setStaticRightBox(`<span class="translate">User deleted successfully</span>`);
        });
    }

    roleSettingMap = {
        'description': 'adminrolemenu_description',
        'max_outpath_depth': 'adminrolemenu_maxoutpathdepth',
        'max_t2i_simultaneous': 'adminrolemenu_maxt2isimultaneous',
        'max_queued': 'adminrolemenu_maxqueued',
        'allow_unsafe_outpaths': 'adminrolemenu_allowunsafeoutpaths',
        'model_whitelist': 'adminrolemenu_modelwhitelist',
        'model_blacklist': 'adminrolemenu_modelblacklist'
    };

    clickRole(roleId) {
        this.setRightboxLoading();
        genericRequest('AdminListRoles', {}, data => {
            if (!(roleId in data.roles)) {
                this.setStaticRightBox(`<span class="translate">Role not found, something went wrong</span>`);
                return;
            }
            let role = data.roles[roleId];
            let html = `<div class="admin-user-right-titlebar">Role: <span class="admin-user-right-titlebar-name">${escapeHtml(role.name)}</span></div>`
                + (role.is_auto_generated ? `<div class="admin-user-manage-notice translate">This is an auto-generated role. It may not be deleted, and some automations may apply to it (such as new permissions automatically enabling when first loaded).</div>` : `<button type="button" class="basic-button translate" onclick="userAdminManager.deleteRole('${escapeHtml(roleId)}')">Delete Role</button>`)
                + '<br><br>'
                + makeGenericPopover('adminrolemenu_description', 'Description', 'text', "Human-readable description text about this role.\nThis is for admin reference when picking roles.\nProbably describe here when/why a user should receive this role, and a short bit about what it unlocks.", '')
                + makeTextInput(null, 'adminrolemenu_description', '', 'Description', '', '', 'big', "Role description...", false, false, true)
                + makeGenericPopover('adminrolemenu_maxoutpathdepth', 'Max OutPath Depth', 'number', "How many directories deep a user's custom OutPath can be.\nDefault is 5.\nThis is just a minor protection to avoid filesystem corruption. Higher values are perfectly fine in most cases.\nThe actual limit applied to a user is whatever the highest value of all their roles is.", '')
                + makeNumberInput(null, 'adminrolemenu_maxoutpathdepth', '', 'Max OutPath Depth', '', 5, 1, 100, 1, 'normal', false, true)
                + makeGenericPopover('adminrolemenu_maxt2isimultaneous', 'Max T2I Simultaneous', 'number', "How many images this user can have actively generating at once.\nDefault is 32.\nThis is naturally sub-limited by the number of available backends.\nThis is a protection for many-backend servers, to guarantee one user cannot steal all backends at once.\nYou can set this to a very low value if you have few backends but many users.\nSet this to a very high value if you have many backends and no concern for their distribution.\nThe actual limit applied to a user is whatever the highest value of all their roles is.", '')
                + makeNumberInput(null, 'adminrolemenu_maxt2isimultaneous', '', 'Max T2I Simultaneous', '', 32, 1, 10000, 1, 'normal', false, true)
                + makeGenericPopover('adminrolemenu_maxqueued', 'Max Queued', 'number', "How many generations this user can have queued at once.\nDefault is 100,000 (ie effectively infinite).\nWhen customizing your roles, consider setting regular users low to prevent abuse and trusted users higher.\nThe actual limit applied to a user is whatever the highest value of all their roles is.", '')
                + makeNumberInput(null, 'adminrolemenu_maxqueued', '', 'Max Queued', '', 100000, 1, 999999999, 1, 'normal', false, true)
                + makeGenericPopover('adminrolemenu_allowunsafeoutpaths', 'Allow Unsafe OutPaths', 'checkbox', "Whether the '.' symbol can be used in OutPath - if enabled, users may cause file system issues or perform folder escapes.", '')
                + makeCheckboxInput(null, 'adminrolemenu_allowunsafeoutpaths', '', 'Allow Unsafe OutPaths', '', false, false, true)
                + makeGenericPopover('adminrolemenu_modelwhitelist', 'Model Whitelist', 'text', "What models are allowed, as a list of prefixes.\nFor example 'sdxl/' allows only models in the SDXL folder.\nOr, 'sdxl/,flux/' allows models in the SDXL or Flux folders.\nIf empty, no whitelist logic is applied.\nNote that blacklist is 'more powerful' than whitelist and overrides it.\nThis stacks between roles, roles can add whitelist entries together.", '')
                + makeTextInput(null, 'adminrolemenu_modelwhitelist', '', 'Model Whitelist', '', '', 'normal', "Model Whitelist...", false, false, true)
                + makeGenericPopover('adminrolemenu_modelblacklist', 'Model Blacklist', 'text', "What models are forbidden, as a list of prefixes.\nFor example 'sdxl/' forbids models in the SDXL folder.\nOr, 'sdxl/,flux/' forbids models in the SDXL or Flux folders.\nIf empty, no blacklist logic is applied.\nNote that blacklist is 'more powerful' than whitelist and overrides it.\nThis stacks between roles, roles can add blacklist entries together.", '')
                + makeTextInput(null, 'adminrolemenu_modelblacklist', '', 'Model Blacklist', '', '', 'normal', "Model Blacklist...", false, false, true)
                + '\n<br><hr><br>\n<h4 class="translate">Permissions</h4><br>\n'
                + `<div class="settings_submit_confirmer" id="adminrolemenu_confirmer">
                    <span class="settings_submit_confirmer_text">Save <span id="adminrolemenu_edit_count">0</span> edited setting(s)?</span>
                    <button type="button" class="btn btn-primary basic-button translate" onclick="userAdminManager.saveRoleSettings()">Save</button>
                    <button type="button" class="btn btn-secondary basic-button translate" onclick="userAdminManager.cancelRoleSettings()">Cancel</button>
                </div>`;
            let lastGroupName = null;
            let isFirst = true;
            for (let perm of this.permissions_ordered) {
                let permInfo = this.permissions_info[perm];
                if (lastGroupName != permInfo.group.name) {
                    lastGroupName = permInfo.group.name;
                    let groupId = `adminrolemenu_permgroup_${lastGroupName}`;
                    let [groupPopover, _] = getPopoverElemsFor(groupId, true);
                    if (!isFirst) {
                        html += '</table></div>';
                    }
                    isFirst = false;
                    html += `<div class="admin_perm_group">
                            ${makeGenericPopover(groupId, permInfo.group.name, 'checkbox', permInfo.group.description, '')}
                            <h5 class="translate">
                                ${translateableHtml(permInfo.group.name)}${groupPopover}
                            </h5>
                        <table class="simple-table">`;
                }
                let id = `adminrolemenu_perm_${perm}`;
                let [popover, _] = getPopoverElemsFor(id, true);
                html +=
                    `<tr>
                        <td>
                        ${makeGenericPopover(id, permInfo.name, 'checkbox', permInfo.description, '')}
                        <span class="translate" title="${perm}">${translateableHtml(permInfo.name)}</span>${popover}
                        </td>
                        <td>
                            <span class="form-check form-switch toggle-switch display-inline-block"><input class="auto-slider-toggle form-check-input" type="checkbox" id="${id}_toggle" title="Enable/disable ${perm}" autocomplete="off"${(role.permissions.includes(perm) ? ' checked' : '')} onchange="userAdminManager.checkShowRoleEditConfirm()"><div class="auto-slider-toggle-content"></div></span>
                        </td>
                    </tr>`;
            }
            html += '</table></div>';
            this.setNothingDisplayed();
            this.roles = data.roles;
            this.displayedRole = roleId;
            this.rightBox.innerHTML = html;
            let descriptionBox = getRequiredElementById('adminrolemenu_description');
            descriptionBox.value = role.description;
            dynamicSizeTextBox(descriptionBox);
            for (let key in this.roleSettingMap) {
                let elem = getRequiredElementById(this.roleSettingMap[key]);
                elem.addEventListener('input', () => {
                    this.checkShowRoleEditConfirm();
                });
                let val = role[key];
                if (Array.isArray(val)) {
                    val = val.join(', ');
                }
                if (elem.type == 'checkbox') {
                    elem.checked = val;
                }
                else {
                    elem.value = val;
                }
            }
        });
    }

    saveRoleSettings() {
        let role = this.roles[this.displayedRole];
        let inData = {
            'name': this.displayedRole
        };
        for (let key in this.roleSettingMap) {
            let elem = getRequiredElementById(this.roleSettingMap[key]);
            let val;
            if (elem.type == 'checkbox') {
                val = elem.checked;
            }
            else {
                val = elem.value;
            }
            inData[key] = val;
        }
        let permissions = [];
        for (let perm of this.permissions_ordered) {
            let isChecked = getRequiredElementById(`adminrolemenu_perm_${perm}_toggle`).checked;
            if (isChecked) {
                permissions.push(perm);
            }
        }
        inData['permissions'] = permissions.join(',');
        genericRequest('AdminEditRole', inData, data => {
            this.clickRole(this.displayedRole);
        });
    }

    cancelRoleSettings() {
        let role = this.roles[this.displayedRole];
        for (let key in this.roleSettingMap) {
            let elem = getRequiredElementById(this.roleSettingMap[key]);
            let val = role[key];
            if (Array.isArray(val)) {
                val = val.join(', ');
            }
            if (elem.type == 'checkbox') {
                elem.checked = val;
            }
            else {
                elem.value = val;
            }
        }
        for (let perm of this.permissions_ordered) {
            getRequiredElementById(`adminrolemenu_perm_${perm}_toggle`).checked = role.permissions.includes(perm);
        }
        getRequiredElementById('adminrolemenu_confirmer').style.display = 'none';
    }

    checkShowRoleEditConfirm() {
        let shouldShow = false;
        let role = this.roles[this.displayedRole];
        let count = 0;
        for (let key in this.roleSettingMap) {
            let elem = getRequiredElementById(this.roleSettingMap[key]);
            let roleVal = role[key];
            if (Array.isArray(roleVal)) {
                roleVal = roleVal.join(', ');
            }
            let elemVal;
            if (elem.type == 'checkbox') {
                elemVal = elem.checked;
            }
            else {
                elemVal = elem.value;
            }
            if (roleVal != elemVal) {
                shouldShow = true;
                count++;
            }
        }
        for (let perm of this.permissions_ordered) {
            let isChecked = getRequiredElementById(`adminrolemenu_perm_${perm}_toggle`).checked;
            if (isChecked != role.permissions.includes(perm)) {
                shouldShow = true;
                count++;
            }
        }
        getRequiredElementById('adminrolemenu_confirmer').style.display = shouldShow ? 'block' : 'none';
        getRequiredElementById('adminrolemenu_edit_count').innerText = count;
    }

    deleteRole(roleId) {
        if (!confirm(`Are you sure you want to delete the role '${roleId}'?\nThis action cannot be undone.`)) {
            return;
        }
        genericRequest('AdminDeleteRole', {'name': roleId}, data => {
            this.onTabButtonClick();
            this.setStaticRightBox(`<span class="translate">Role deleted successfully</span>`);
        });
    }

    rebuildRoleList() {
        if (!permissions.hasPermission('configure_roles')) {
            return;
        }
        if (!this.permissions_info) {
            genericRequest('AdminListPermissions', {}, data => {
                this.permissions_info = data.permissions;
                this.permissions_ordered = data.ordered;
                this.rebuildRoleList();
            });
            return;
        }
        genericRequest('AdminListRoles', {}, data => {
            this.roles = data.roles;
            let selected = this.addUserRoleInput.value;
            let optionListHtml = '';
            for (let roleId of Object.keys(data.roles)) {
                let role = data.roles[roleId];
                optionListHtml += `<option value="${escapeHtml(roleId)}" title="${escapeHtml(role.description)}">${escapeHtml(role.name)}</option>`;
            }
            this.addUserRoleInput.innerHTML = optionListHtml;
            this.addUserRoleInput.value = selected;
            this.buildRoleList();
        });
    }

    buildRoleList() {
        let roleListHtml = '';
        for (let roleId of Object.keys(this.roles)) {
            let role = this.roles[roleId];
            if (!this.filterBox.value || role.name.includes(this.filterBox.value) || roleId.includes(this.filterBox.value)) {
                roleListHtml += `<div class="admin-user-manage-name" onclick="userAdminManager.clickRole('${escapeHtml(roleId)}')" title="${escapeHtml(role.description)}">${escapeHtml(role.name)}</div>`;
            }
        }
        this.leftBoxRoleList.innerHTML = roleListHtml;
    }

    showAddUserMenu() {
        this.addUserNameInput.value = '';
        this.addUserPassInput.value = '';
        this.addUserRoleInput.value = 'user';
        this.rebuildRoleList();
        $('#server_add_user_menu').modal('show');
    }

    async addUserMenuSubmit() {
        let name = this.addUserNameInput.value;
        if (!name) {
            alert('Please fill in the name field, or cancel');
            return;
        }
        let pass = this.addUserPassInput.value;
        let role = this.addUserRoleInput.value;
        if (!pass) {
            alert('Please fill in the password field, or cancel');
            return;
        }
        if (pass.length < 8) {
            alert('New password must be at least 8 characters long');
            return;
        }
        $('#server_add_user_menu').modal('hide');
        let password = await doPasswordClientPrehash(name, pass);
        genericRequest('AdminAddUser', {'name': name, 'password': password, 'role': role}, data => {
            this.onTabButtonClick();
        });
    }

    showAddRoleMenu() {
        this.addRoleNameInput.value = '';
        this.rebuildRoleList();
        $('#server_add_role_menu').modal('show');
    }

    addRoleMenuSubmit() {
        let name = this.addRoleNameInput.value;
        if (!name) {
            alert('Please fill in the name field, or cancel');
            return;
        }
        $('#server_add_role_menu').modal('hide');
        genericRequest('AdminAddRole', {'name': name}, data => {
            this.rebuildRoleList();
        });
    }
}

userAdminManager = new UserAdminManager();

//// TODO: Put these in classes

let shutdownConfirmationText = translatable("Are you sure you want to shut SwarmUI down?");

function shutdown_server() {
    if (confirm(shutdownConfirmationText.get())) {
        genericRequest('ShutdownServer', {}, data => {
            close();
        });
    }
}

let checkingForUpdatesText = translatable("Checking for updates...");
let updatesAvailableSwarmText = translatable("update(s) available for SwarmUI:");
let updatesAvailableGenericText = translatable("update(s) available for:");
let extensionsAvailableText = translatable("extension(s) can be updated:");
let backendsAvailableText = translatable("backend(s) can be updated:");

let hasEverCheckedForUpdates = false;

function buildUpdateCheckRow(id, typeId, targetName, titleText, previewLines) {
    let row = createDiv(null, 'update-check-row');
    let checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    checkbox.className = 'form-check-input update-check-checkbox';
    checkbox.id = id;
    checkbox.dataset.updateType = typeId;
    checkbox.dataset.updateName = targetName;
    row.appendChild(checkbox);
    let label = document.createElement('label');
    label.htmlFor = id;
    label.className = 'update-check-label';
    let titleSpan = document.createElement('b');
    titleSpan.innerText = titleText;
    label.appendChild(titleSpan);
    let preview = document.createElement('small');
    preview.className = 'update-check-preview';
    preview.innerText = '\n' + previewLines.map(line => {
        if (line.length > 100) {
            line = line.substring(0, 97) + '...';
        }
        return line;
    }).join('\n');
    label.appendChild(preview);
    row.appendChild(label);
    return row;
}

function check_for_updates() {
    if (!permissions.hasPermission('restart')) {
        return;
    }
    let updatesCard = getRequiredElementById('server_updates_card');
    let noticeArea = getRequiredElementById('updates_available_notice_area');
    noticeArea.innerText = checkingForUpdatesText.get();
    hasEverCheckedForUpdates = true;
    genericRequest('CheckForUpdates', {}, data => {
        noticeArea.innerHTML = '';
        let hasAnyUpdates = false;
        if (data.server.count > 0) {
            hasAnyUpdates = true;
            let row = buildUpdateCheckRow('update_check_server', 'server', 'server',
                `${updatesAvailableSwarmText.get()} ${data.server.count}`, data.server.preview);
            noticeArea.appendChild(row);
        }
        let extensionNames = Object.keys(data.extensions);
        let count = 0;
        if (extensionNames.length > 0) {
            hasAnyUpdates = true;
            noticeArea.appendChild(createDiv(null, 'update-check-header', `${extensionNames.length} ${extensionsAvailableText.get()}`));
            let extBlock = createDiv(null, 'update-check-block');
            for (let ext of extensionNames) {
                let elemId = `update_check_ext_${count++}`;
                let row = buildUpdateCheckRow(elemId, 'extension', ext, `${data.extensions[ext].count} ${updatesAvailableGenericText.get()} ${ext}`, data.extensions[ext].preview);
                extBlock.appendChild(row);
            }
            noticeArea.appendChild(extBlock);
        }
        let backendNames = Object.keys(data.backends);
        if (backendNames.length > 0) {
            hasAnyUpdates = true;
            noticeArea.appendChild(createDiv(null, 'update-check-header', `${backendNames.length} ${backendsAvailableText.get()}`));
            let backendBlock = createDiv(null, 'update-check-block');
            for (let backend of backendNames) {
                let elemId = `update_check_backend_${count++}`;
                let row = buildUpdateCheckRow(elemId, 'backend', backend, `${data.backends[backend].count} ${updatesAvailableGenericText.get()} ${backend}`, data.backends[backend].preview);
                backendBlock.appendChild(row);
            }
            noticeArea.appendChild(backendBlock);
        }
        let updateButton = getRequiredElementById('update_and_restart_button');
        updatesCard.classList.remove('border-secondary');
        updatesCard.classList.remove('border-success');
        if (!hasAnyUpdates) {
            noticeArea.innerText = 'No updates available';
            updatesCard.classList.add('border-secondary');
            updateButton.disabled = true;
        }
        else {
            updatesCard.classList.add('border-success');
            updateButton.disabled = false;
        }
    }, 0, e => {
        noticeArea.innerText = e;
    });
}

let restartConfirmationText = translatable("Are you sure you want to update and restart SwarmUI?");

function update_and_restart_server() {
    let noticeArea = getRequiredElementById('update_server_notice_area');
    let noticeParent = getRequiredElementById('updates_available_notice_area');
    let checkboxes = noticeParent.querySelectorAll('.update-check-checkbox');
    let doUpdateServer = false;
    let extensionsToUpdate = [];
    let backendsToUpdate = [];
    for (let checkbox of checkboxes) {
        if (!checkbox.checked) {
            continue;
        }
        if (checkbox.dataset.updateType == 'server') {
            doUpdateServer = true;
        }
        else if (checkbox.dataset.updateType == 'extension') {
            extensionsToUpdate.push(checkbox.dataset.updateName);
        }
        else if (checkbox.dataset.updateType == 'backend') {
            backendsToUpdate.push(checkbox.dataset.updateName);
        }
    }
    noticeArea.style.display = 'block';
    if (confirm(restartConfirmationText.get())) {
        noticeArea.innerText = checkingForUpdatesText.get();
        let aggressive = getRequiredElementById('server_update_aggressive').checked;
        let force = getRequiredElementById('server_update_force_restart').checked;
        genericRequest('UpdateAndRestart', { 'doUpdateServer': doUpdateServer, 'extensionsToUpdate': extensionsToUpdate, 'backendsToUpdate': backendsToUpdate, 'aggressive': aggressive, 'force': force }, data => {
            noticeArea.innerText = data.result;
        }, 0, e => {
            noticeArea.innerText = e;
        });
    }
}

function server_clear_vram() {
    genericRequest('FreeBackendMemory', { 'system_ram': false }, data => {});
}

function server_clear_sysram() {
    genericRequest('FreeBackendMemory', { 'system_ram': true }, data => {});
}

function adminInterruptUser(userId) {
    genericRequest('AdminInterruptUser', { 'name': userId }, data => {});
}

/** Manages the Server Status pane on the Server Info tab. Builds the DOM once, then updates values in place. */
class ServerStatusManager {
    constructor() {
        this.resourceArea = getRequiredElementById('resource_usage_area');
        this.usersArea = getRequiredElementById('connected_users_list');
        this.gpuIds = null;
        this.userIds = null;
        this.cpuMeter = null;
        this.ramMeter = null;
        this.gpuRows = {};
        this.userRows = {};
        this.loopInterval = null;
        sessionReadyCallbacks.push(() => {
            this.loopInterval = setInterval(this.refreshLoop, 1000);
        });
    }

    /** Fetches current server status reports from the server and applies them. */
    refresh() {
        genericRequest('GetServerResourceInfo', {}, data => this.updateResources(data));
        genericRequest('ListConnectedUsers', {}, data => this.updateUsers(data));
    }

    /** Applies a GetServerResourceInfo payload. Rebuilds fully if the GPU set changes. */
    updateResources(data) {
        let gpus = data.gpus ? Object.values(data.gpus) : [];
        let gpuIds = gpus.map(gpu => gpu.id).join(',');
        if (this.gpuIds != gpuIds) {
            this.buildResources(gpus);
            this.gpuIds = gpuIds;
        }
        let cpuPct = Math.round(data.cpu.usage * 100);
        this.setMeter(this.cpuMeter, cpuPct, `${cpuPct}% &middot; ${data.cpu.cores} cores`, true);
        let ramPct = Math.round(data.system_ram.used / data.system_ram.total * 100);
        this.setMeter(this.ramMeter, ramPct, `${ramPct}% &middot; ${fileSizeStringify(data.system_ram.used)} / ${fileSizeStringify(data.system_ram.total)}`, data.system_ram.total > 0);
        for (let gpu of gpus) {
            let row = this.gpuRows[gpu.id];
            row.name.innerHTML = `GPU ${gpu.id} &middot; ${escapeHtml(gpu.name)}`;
            row.temp.innerHTML = `${gpu.temperature}&deg;C`;
            this.setMeter(row.core, gpu.utilization_gpu, `${gpu.utilization_gpu}%`, true);
            let vramPct = Math.round(gpu.used_memory / gpu.total_memory * 100);
            this.setMeter(row.vram, vramPct, `${vramPct}% &middot; ${fileSizeStringify(gpu.used_memory)} / ${fileSizeStringify(gpu.total_memory)}`, gpu.total_memory > 0);
        }
    }

    /** Applies a ListConnectedUsers payload. Rebuilds fully if the user set changes. */
    updateUsers(data) {
        let users = data.users;
        let userIds = users.map(user => user.id).join(',');
        if (this.userIds != userIds) {
            this.buildUsers(users);
            this.userIds = userIds;
        }
        for (let user of users) {
            let row = this.userRows[user.id];
            row.lastActive.innerText = user.last_active;
            row.sessions.innerText = user.active_sessions.map(sess => `${sess.count}x from ${sess.address}`).join(', ');
            row.gens.innerHTML = currentGenString(user.waiting_gens, user.loading_models, user.live_gens, user.waiting_backends);
            let busy = user.waiting_gens != 0 || user.loading_models != 0 || user.waiting_backends != 0 || user.live_gens != 0;
            row.button.style.display = busy ? '' : 'none';
        }
    }

    /** Rebuilds the resource usage meters fully. */
    buildResources(gpus) {
        this.gpuRows = {};
        let list = createDiv(null, 'server-resource-list');
        this.cpuMeter = this.makeMeter('CPU');
        this.ramMeter = this.makeMeter('RAM');
        list.appendChild(this.cpuMeter.root);
        list.appendChild(this.ramMeter.root);
        for (let gpu of gpus) {
            let block = createDiv(null, 'server-resource-gpu');
            let head = createDiv(null, 'server-resource-gpu-head');
            let name = document.createElement('span');
            name.className = 'server-resource-gpu-name';
            let temp = document.createElement('span');
            temp.className = 'server-resource-gpu-temp';
            head.appendChild(name);
            head.appendChild(temp);
            let core = this.makeMeter('Core');
            let vram = this.makeMeter('VRAM');
            block.appendChild(head);
            block.appendChild(core.root);
            block.appendChild(vram.root);
            list.appendChild(block);
            this.gpuRows[gpu.id] = { name, temp, core, vram };
        }
        this.resourceArea.innerHTML = '';
        this.resourceArea.appendChild(list);
    }

    /** Rebuilds the connected-users table fully. */
    buildUsers(users) {
        this.userRows = {};
        let table = document.createElement('table');
        table.className = 'simple-table';
        let header = document.createElement('tr');
        for (let title of ['Name', 'Last Active', 'Active Sessions', 'Current Gens']) {
            let th = document.createElement('th');
            th.innerText = title;
            header.appendChild(th);
        }
        table.appendChild(header);
        for (let user of users) {
            let tr = document.createElement('tr');
            let name = document.createElement('td');
            name.innerText = user.id;
            let lastActive = document.createElement('td');
            let sessions = document.createElement('td');
            let gensCell = document.createElement('td');
            let gens = document.createElement('span');
            let button = document.createElement('button');
            button.className = 'basic-button';
            button.innerText = 'Interrupt';
            button.addEventListener('click', () => adminInterruptUser(user.id));
            gensCell.appendChild(gens);
            gensCell.appendChild(button);
            tr.appendChild(name);
            tr.appendChild(lastActive);
            tr.appendChild(sessions);
            tr.appendChild(gensCell);
            table.appendChild(tr);
            this.userRows[user.id] = { lastActive, sessions, gens, button };
        }
        this.usersArea.innerHTML = '';
        this.usersArea.appendChild(table);
    }

    /** Creates a labeled meter row with a fill bar. */
    makeMeter(labelText) {
        let root = createDiv(null, 'server-resource-meter', `<div class="server-resource-meter-head"><span class="server-resource-meter-label">${escapeHtml(labelText)}</span><span class="server-resource-meter-value"></span></div><div class="server-resource-meter-bar"><div class="server-resource-meter-fill"></div></div>`);
        return { root, value: root.querySelector('.server-resource-meter-value'), fill: root.querySelector('.server-resource-meter-fill') };
    }

    /** Updates a meter's fill width and value text. */
    setMeter(meter, percent, text, show) {
        meter.fill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
        meter.value.innerHTML = text;
        meter.root.style.display = show ? '' : 'none';
    }

    refreshLoop() {
        if (isVisible(getRequiredElementById('server_tab'))) {
            fixTabHeights();
        }
        if (isVisible(getRequiredElementById('Server-Info'))) {
            if (!hasEverCheckedForUpdates) {
                if (window.checkForUpdatesAutomatically) {
                    check_for_updates();
                }
                else {
                    hasEverCheckedForUpdates = true;
                    getRequiredElementById('updates_available_notice_area').innerText = 'Automatic update checks disabled in Server Configuration';
                }
            }
            serverStatusManager.refresh();
        }
        if (isVisible(backendsListView)) {
            backendLoopUpdate();
        }
    }
}

serverStatusManager = new ServerStatusManager();
