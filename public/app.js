(() => {
  const state = {
    me: null,
    targets: [],
    selectedTargetId: null,
    selectedTarget: null,
    notes: [],
    searchQuery: '',
    activeTag: '',
    editingNoteId: null,
  };

  const els = {
    authView: document.getElementById('auth-view'),
    appView: document.getElementById('app-view'),
    authErrorBanner: document.getElementById('auth-error-banner'),
    githubLoginBtn: document.getElementById('github-login-btn'),
    demoLoginBtn: document.getElementById('demo-login-btn'),
    oauthSetupGuide: document.getElementById('oauth-setup-guide'),
    callbackUrlCode: document.getElementById('callback-url-code'),
    copyCallbackBtn: document.getElementById('copy-callback-btn'),

    quickAddForm: document.getElementById('quick-add-form'),
    discordIdInput: document.getElementById('discord-id-input'),
    ghAvatar: document.getElementById('gh-avatar'),
    ghLogin: document.getElementById('gh-login'),
    logoutBtn: document.getElementById('logout-btn'),

    searchInput: document.getElementById('search-input'),
    tagFilters: document.getElementById('tag-filters'),
    targetsCount: document.getElementById('targets-count'),
    targetsList: document.getElementById('targets-list'),

    emptyDetail: document.getElementById('empty-detail'),
    targetDetail: document.getElementById('target-detail'),
    detailAvatar: document.getElementById('detail-avatar'),
    detailAliasInput: document.getElementById('detail-alias-input'),
    saveAliasBtn: document.getElementById('save-alias-btn'),
    detailDiscordName: document.getElementById('detail-discord-name'),
    copyIdBtn: document.getElementById('copy-id-btn'),
    detailDiscordId: document.getElementById('detail-discord-id'),
    detailCreatedAt: document.getElementById('detail-created-at'),
    detailTags: document.getElementById('detail-tags'),
    addTagForm: document.getElementById('add-tag-form'),
    newTagInput: document.getElementById('new-tag-input'),
    pinTargetBtn: document.getElementById('pin-target-btn'),
    refreshDiscordBtn: document.getElementById('refresh-discord-btn'),
    deleteTargetBtn: document.getElementById('delete-target-btn'),

    noteForm: document.getElementById('note-form'),
    noteInput: document.getElementById('note-input'),
    notePinCheckbox: document.getElementById('note-pin-checkbox'),
    notesCountBadge: document.getElementById('notes-count-badge'),
    notesList: document.getElementById('notes-list'),

    toast: document.getElementById('toast'),
  };

  let toastTimer = null;
  function showToast(message, isError = false) {
    els.toast.textContent = message;
    els.toast.classList.toggle('error', isError);
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.add('hidden');
    }, 3200);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function formatShortDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  function targetDisplayName(t) {
    return t.alias || t.discordGlobalName || t.discordUsername || `User ${t.discordUserId}`;
  }

  function renderAuthView(meData) {
    els.authView.classList.remove('hidden');
    els.appView.classList.add('hidden');

    const params = new URLSearchParams(window.location.search);
    const authError = params.get('auth_error');
    if (authError) {
      const errorMessages = {
        github_not_configured: 'GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET to .env.',
        invalid_state: 'Sign-in verification failed (state mismatch). Please try again.',
        access_denied: 'GitHub sign-in was cancelled.',
        token_exchange_failed: 'Could not exchange GitHub OAuth code. Check your Client ID & Secret.',
      };
      els.authErrorBanner.textContent = errorMessages[authError] || `GitHub sign-in error: ${authError}`;
      els.authErrorBanner.classList.remove('hidden');
    } else {
      els.authErrorBanner.classList.add('hidden');
    }

    const cfg = meData.config || {};
    if (!cfg.githubOAuthConfigured) {
      els.oauthSetupGuide.classList.remove('hidden');
      els.callbackUrlCode.textContent = cfg.callbackUrl || `${window.location.origin}/auth/github/callback`;
      els.githubLoginBtn.classList.add('hidden');
    } else {
      els.oauthSetupGuide.classList.add('hidden');
      els.githubLoginBtn.classList.remove('hidden');
    }

    els.demoLoginBtn.classList.toggle('hidden', !cfg.demoLoginEnabled);
  }

  function renderAppView() {
    els.authView.classList.add('hidden');
    els.appView.classList.remove('hidden');

    const user = state.me.user;
    els.ghLogin.textContent = `@${user.login}`;
    els.ghAvatar.src = user.avatarUrl || 'https://avatars.githubusercontent.com/u/9919?v=4';
    els.ghAvatar.alt = user.login;

    const lookupConfigured = Boolean(state.me.config?.discordLookupConfigured);
    els.refreshDiscordBtn.classList.toggle('hidden', !lookupConfigured);
  }

  function renderTagFilters() {
    const allTags = new Set();
    for (const t of state.targets) {
      for (const tag of t.tags || []) {
        allTags.add(tag);
      }
    }

    els.tagFilters.replaceChildren();
    if (allTags.size === 0 && !state.activeTag) return;

    const sorted = Array.from(allTags).sort((a, b) => a.localeCompare(b));
    if (state.activeTag && !sorted.some((t) => t.toLowerCase() === state.activeTag.toLowerCase())) {
      sorted.unshift(state.activeTag);
    }

    for (const tag of sorted) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tag-filter-btn' + (state.activeTag.toLowerCase() === tag.toLowerCase() ? ' active' : '');
      btn.textContent = `#${tag}`;
      btn.addEventListener('click', () => {
        state.activeTag = state.activeTag.toLowerCase() === tag.toLowerCase() ? '' : tag;
        loadTargets();
      });
      els.tagFilters.appendChild(btn);
    }
  }

  function renderTargetsList() {
    els.targetsList.replaceChildren();
    els.targetsCount.textContent = `${state.targets.length} ${state.targets.length === 1 ? 'user' : 'users'}`;
    renderTagFilters();

    if (state.targets.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'sidebar-meta';
      empty.textContent = state.searchQuery || state.activeTag
        ? 'No matching Discord users.'
        : 'No Discord users added yet.';
      els.targetsList.appendChild(empty);
      return;
    }

    for (const target of state.targets) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'target-item' + (target.id === state.selectedTargetId ? ' active' : '');

      const avatar = document.createElement('img');
      avatar.className = 'target-item-avatar';
      avatar.src = target.discordAvatarUrl || 'https://cdn.discordapp.com/embed/avatars/0.png';
      avatar.alt = '';

      const body = document.createElement('div');
      body.className = 'target-item-body';

      const top = document.createElement('div');
      top.className = 'target-item-top';

      const name = document.createElement('span');
      name.className = 'target-item-name';
      name.textContent = targetDisplayName(target);

      const badges = document.createElement('span');
      badges.className = 'target-item-badges';
      if (target.pinned) {
        const pin = document.createElement('span');
        pin.className = 'pin-dot';
        pin.textContent = '★';
        pin.title = 'Pinned user';
        badges.appendChild(pin);
      }
      const count = document.createElement('span');
      count.className = 'count-pill';
      count.textContent = String(target.noteCount || 0);
      badges.appendChild(count);

      top.append(name, badges);

      const idLine = document.createElement('div');
      idLine.className = 'target-item-id';
      idLine.textContent = target.discordUsername
        ? `@${target.discordUsername} · ${target.discordUserId}`
        : target.discordUserId;

      body.append(top, idLine);

      if (target.latestNote) {
        const preview = document.createElement('div');
        preview.className = 'target-item-preview';
        preview.textContent = target.latestNote;
        body.appendChild(preview);
      }

      item.append(avatar, body);
      item.addEventListener('click', () => selectTarget(target.id));
      els.targetsList.appendChild(item);
    }
  }

  function renderTargetDetail() {
    const t = state.selectedTarget;
    if (!t) {
      els.emptyDetail.classList.remove('hidden');
      els.targetDetail.classList.add('hidden');
      return;
    }

    els.emptyDetail.classList.add('hidden');
    els.targetDetail.classList.remove('hidden');

    els.detailAvatar.src = t.discordAvatarUrl || 'https://cdn.discordapp.com/embed/avatars/0.png';
    els.detailAvatar.alt = targetDisplayName(t);
    els.detailAliasInput.value = t.alias || '';

    if (t.discordGlobalName || t.discordUsername) {
      const parts = [];
      if (t.discordGlobalName) parts.push(t.discordGlobalName);
      if (t.discordUsername) parts.push(`@${t.discordUsername}`);
      els.detailDiscordName.textContent = parts.join(' · ');
    } else {
      els.detailDiscordName.textContent = 'Discord User';
    }

    els.detailDiscordId.textContent = t.discordUserId;
    els.detailCreatedAt.textContent = `Account created ${formatShortDate(t.discordCreatedAt)}`;
    els.pinTargetBtn.textContent = t.pinned ? 'Unpin User' : 'Pin User';

    // Tags
    els.detailTags.replaceChildren();
    for (const tag of t.tags || []) {
      const chip = document.createElement('span');
      chip.className = 'tag-chip';

      const label = document.createElement('span');
      label.textContent = `#${tag}`;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'tag-remove';
      removeBtn.textContent = '×';
      removeBtn.title = `Remove tag ${tag}`;
      removeBtn.addEventListener('click', () => removeTag(tag));

      chip.append(label, removeBtn);
      els.detailTags.appendChild(chip);
    }

    renderNotesList();
  }

  function renderNotesList() {
    els.notesList.replaceChildren();
    els.notesCountBadge.textContent = String(state.notes.length);

    if (state.notes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'note-card';
      const msg = document.createElement('p');
      msg.className = 'note-content';
      msg.style.color = 'var(--text-muted)';
      msg.textContent = 'No notes yet for this Discord user. Add your first note above.';
      empty.appendChild(msg);
      els.notesList.appendChild(empty);
      return;
    }

    for (const note of state.notes) {
      const card = document.createElement('article');
      card.className = 'note-card' + (note.pinned ? ' pinned' : '');

      if (state.editingNoteId === note.id) {
        const textarea = document.createElement('textarea');
        textarea.className = 'note-edit-textarea';
        textarea.rows = 3;
        textarea.value = note.content;

        const footer = document.createElement('div');
        footer.className = 'note-footer';

        const meta = document.createElement('span');
        meta.textContent = `Created ${formatDate(note.createdAt)}`;

        const actions = document.createElement('div');
        actions.className = 'note-actions';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-ghost btn-xs';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', () => {
          state.editingNoteId = null;
          renderNotesList();
        });

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'btn btn-primary btn-xs';
        saveBtn.textContent = 'Save';
        saveBtn.addEventListener('click', async () => {
          await updateNote(note.id, { content: textarea.value });
        });

        actions.append(cancelBtn, saveBtn);
        footer.append(meta, actions);
        card.append(textarea, footer);
      } else {
        const content = document.createElement('p');
        content.className = 'note-content';
        content.textContent = note.content;

        const footer = document.createElement('div');
        footer.className = 'note-footer';

        const meta = document.createElement('span');
        const edited = note.updatedAt !== note.createdAt ? ` · Edited ${formatDate(note.updatedAt)}` : '';
        meta.textContent = `${note.pinned ? '★ Pinned · ' : ''}${formatDate(note.createdAt)}${edited}`;

        const actions = document.createElement('div');
        actions.className = 'note-actions';

        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = 'btn btn-ghost btn-xs';
        pinBtn.textContent = note.pinned ? 'Unpin' : 'Pin';
        pinBtn.addEventListener('click', () => updateNote(note.id, { pinned: !note.pinned }));

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-ghost btn-xs';
        editBtn.textContent = 'Edit';
        editBtn.addEventListener('click', () => {
          state.editingNoteId = note.id;
          renderNotesList();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger btn-xs';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', () => deleteNote(note.id));

        actions.append(pinBtn, editBtn, delBtn);
        footer.append(meta, actions);
        card.append(content, footer);
      }

      els.notesList.appendChild(card);
    }
  }

  async function loadTargets() {
    const params = new URLSearchParams();
    if (state.searchQuery) params.set('q', state.searchQuery);
    if (state.activeTag) params.set('tag', state.activeTag);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const data = await api(`/api/targets${qs}`);
    state.targets = data.targets || [];
    renderTargetsList();
  }

  async function selectTarget(targetId) {
    state.selectedTargetId = targetId;
    state.editingNoteId = null;
    renderTargetsList();

    const data = await api(`/api/targets/${targetId}`);
    state.selectedTarget = data.target;
    state.notes = data.notes || [];
    renderTargetDetail();
  }

  async function addOrOpenDiscordUser(discordUserId) {
    const data = await api('/api/targets', {
      method: 'POST',
      body: JSON.stringify({ discordUserId }),
    });
    if (data.lookupWarning) {
      showToast(data.lookupWarning);
    } else if (data.created) {
      showToast(`Added Discord user ${data.target.discordUserId}`);
    }
    await loadTargets();
    await selectTarget(data.target.id);
    els.noteInput.focus();
  }

  async function saveAlias() {
    if (!state.selectedTarget) return;
    const alias = els.detailAliasInput.value.trim();
    const data = await api(`/api/targets/${state.selectedTarget.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ alias }),
    });
    state.selectedTarget = data.target;
    await loadTargets();
    renderTargetDetail();
    showToast('Alias updated');
  }

  async function addTag(tag) {
    if (!state.selectedTarget) return;
    const clean = tag.trim();
    if (!clean) return;
    const nextTags = [...(state.selectedTarget.tags || []), clean];
    const data = await api(`/api/targets/${state.selectedTarget.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ tags: nextTags }),
    });
    state.selectedTarget = data.target;
    await loadTargets();
    renderTargetDetail();
  }

  async function removeTag(tagToRemove) {
    if (!state.selectedTarget) return;
    const nextTags = (state.selectedTarget.tags || []).filter((t) => t !== tagToRemove);
    const data = await api(`/api/targets/${state.selectedTarget.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ tags: nextTags }),
    });
    state.selectedTarget = data.target;
    await loadTargets();
    renderTargetDetail();
  }

  async function togglePinTarget() {
    if (!state.selectedTarget) return;
    const data = await api(`/api/targets/${state.selectedTarget.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ pinned: !state.selectedTarget.pinned }),
    });
    state.selectedTarget = data.target;
    await loadTargets();
    renderTargetDetail();
  }

  async function refreshDiscordProfile() {
    if (!state.selectedTarget) return;
    const data = await api(`/api/targets/${state.selectedTarget.id}/refresh`, {
      method: 'POST',
    });
    state.selectedTarget = data.target;
    await loadTargets();
    renderTargetDetail();
    showToast(data.lookupWarning || 'Discord profile refreshed');
  }

  async function deleteCurrentTarget() {
    if (!state.selectedTarget) return;
    const label = targetDisplayName(state.selectedTarget);
    if (!window.confirm(`Delete "${label}" (${state.selectedTarget.discordUserId}) and all its notes?`)) {
      return;
    }
    await api(`/api/targets/${state.selectedTarget.id}`, { method: 'DELETE' });
    state.selectedTargetId = null;
    state.selectedTarget = null;
    state.notes = [];
    await loadTargets();
    renderTargetDetail();
    showToast('Discord user deleted');
  }

  async function createNote(content, pinned) {
    if (!state.selectedTarget) return;
    await api(`/api/targets/${state.selectedTarget.id}/notes`, {
      method: 'POST',
      body: JSON.stringify({ content, pinned }),
    });
    els.noteInput.value = '';
    els.notePinCheckbox.checked = false;
    await selectTarget(state.selectedTarget.id);
    await loadTargets();
    showToast('Note saved');
  }

  async function updateNote(noteId, patch) {
    await api(`/api/notes/${noteId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    state.editingNoteId = null;
    await selectTarget(state.selectedTarget.id);
    await loadTargets();
  }

  async function deleteNote(noteId) {
    if (!window.confirm('Delete this note?')) return;
    await api(`/api/notes/${noteId}`, { method: 'DELETE' });
    await selectTarget(state.selectedTarget.id);
    await loadTargets();
    showToast('Note deleted');
  }

  // Event listeners
  els.copyCallbackBtn.addEventListener('click', async () => {
    await navigator.clipboard.writeText(els.callbackUrlCode.textContent);
    showToast('Callback URL copied');
  });

  els.demoLoginBtn.addEventListener('click', async () => {
    try {
      await api('/auth/demo', { method: 'POST' });
      window.history.replaceState({}, '', '/');
      await init();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.logoutBtn.addEventListener('click', async () => {
    await api('/auth/logout', { method: 'POST' });
    state.me = null;
    state.targets = [];
    state.selectedTargetId = null;
    state.selectedTarget = null;
    state.notes = [];
    await init();
  });

  els.quickAddForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = els.discordIdInput.value.trim();
    if (!raw) return;
    try {
      await addOrOpenDiscordUser(raw);
      els.discordIdInput.value = '';
    } catch (err) {
      showToast(err.message, true);
    }
  });

  let searchDebounce = null;
  els.searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      state.searchQuery = els.searchInput.value.trim();
      loadTargets().catch((err) => showToast(err.message, true));
    }, 180);
  });

  els.saveAliasBtn.addEventListener('click', () => {
    saveAlias().catch((err) => showToast(err.message, true));
  });

  els.detailAliasInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveAlias().catch((err) => showToast(err.message, true));
    }
  });

  els.copyIdBtn.addEventListener('click', async () => {
    if (!state.selectedTarget) return;
    await navigator.clipboard.writeText(state.selectedTarget.discordUserId);
    showToast('Discord User ID copied');
  });

  els.addTagForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = els.newTagInput.value;
    els.newTagInput.value = '';
    addTag(val).catch((err) => showToast(err.message, true));
  });

  els.pinTargetBtn.addEventListener('click', () => {
    togglePinTarget().catch((err) => showToast(err.message, true));
  });

  els.refreshDiscordBtn.addEventListener('click', () => {
    refreshDiscordProfile().catch((err) => showToast(err.message, true));
  });

  els.deleteTargetBtn.addEventListener('click', () => {
    deleteCurrentTarget().catch((err) => showToast(err.message, true));
  });

  els.noteForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const content = els.noteInput.value.trim();
    if (!content) {
      showToast('Please enter a note first.', true);
      return;
    }
    createNote(content, els.notePinCheckbox.checked).catch((err) => showToast(err.message, true));
  });

  els.noteInput.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      els.noteForm.requestSubmit();
    }
  });

  async function init() {
    const meData = await api('/api/me');
    state.me = meData;
    if (!meData.authenticated) {
      renderAuthView(meData);
      return;
    }

    renderAppView();
    await loadTargets();
    if (state.targets.length > 0 && !state.selectedTargetId) {
      await selectTarget(state.targets[0].id);
    } else {
      renderTargetDetail();
    }
  }

  init().catch((err) => {
    showToast(err.message || 'Failed to load application', true);
  });
})();
