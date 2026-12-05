(() => {
  const DEFAULT_CATEGORIES = ['General', 'Context', 'VC / Chat', 'Trades', 'Moderation', 'Reminder'];
  const TEXT_COLORS = [
    { label: 'Default', value: '#eef1f8' },
    { label: 'Red', value: '#ff6b6b' },
    { label: 'Orange', value: '#ffa94d' },
    { label: 'Yellow', value: '#ffd43b' },
    { label: 'Green', value: '#51cf66' },
    { label: 'Cyan', value: '#3bc9db' },
    { label: 'Blue', value: '#748ffc' },
    { label: 'Purple', value: '#b197fc' },
    { label: 'Pink', value: '#f783ac' },
  ];

  const ALLOWED_TAGS = new Set([
    'p', 'div', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del',
    'ul', 'ol', 'li', 'a', 'span', 'code', 'blockquote',
  ]);

  const state = {
    me: null,
    targets: [],
    selectedTargetId: null,
    selectedTarget: null,
    notes: [],
    searchQuery: '',
    activeTag: '',
    editingNoteId: null,
    noteSearchQuery: '',
    noteCategoryFilter: 'ALL',
    noteSort: 'pinned_newest',
    noteGroupByCategory: false,
  };

  const els = {
    authView: document.getElementById('auth-view'),
    appView: document.getElementById('app-view'),
    authErrorBanner: document.getElementById('auth-error-banner'),
    githubLoginBtn: document.getElementById('github-login-btn'),
    demoLoginBtn: document.getElementById('demo-login-btn'),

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
    mobileBackBtn: document.getElementById('mobile-back-btn'),
    mobileBarTitle: document.getElementById('mobile-bar-title'),

    detailBanner: document.getElementById('detail-banner'),
    detailAvatar: document.getElementById('detail-avatar'),
    detailDisplayName: document.getElementById('detail-display-name'),
    detailPronounsBadge: document.getElementById('detail-pronouns-badge'),
    detailUsername: document.getElementById('detail-username'),
    copyIdBtn: document.getElementById('copy-id-btn'),
    detailDiscordId: document.getElementById('detail-discord-id'),
    detailCreatedAt: document.getElementById('detail-created-at'),
    detailBioDisplay: document.getElementById('detail-bio-display'),

    profileEditDetails: document.getElementById('profile-edit-details'),
    detailAliasInput: document.getElementById('detail-alias-input'),
    detailPronounsInput: document.getElementById('detail-pronouns-input'),
    detailBioInput: document.getElementById('detail-bio-input'),
    saveProfileBtn: document.getElementById('save-profile-btn'),

    detailTags: document.getElementById('detail-tags'),
    addTagForm: document.getElementById('add-tag-form'),
    newTagInput: document.getElementById('new-tag-input'),
    pinTargetBtn: document.getElementById('pin-target-btn'),
    refreshDiscordBtn: document.getElementById('refresh-discord-btn'),
    deleteTargetBtn: document.getElementById('delete-target-btn'),

    noteForm: document.getElementById('note-form'),
    composerToolbar: document.getElementById('composer-toolbar'),
    noteEditor: document.getElementById('note-editor'),
    noteCategoryInput: document.getElementById('note-category-input'),
    noteCategorySuggestions: document.getElementById('note-category-suggestions'),
    notePinCheckbox: document.getElementById('note-pin-checkbox'),
    notesCountBadge: document.getElementById('notes-count-badge'),
    noteSearchInput: document.getElementById('note-search-input'),
    noteSortSelect: document.getElementById('note-sort-select'),
    noteGroupToggle: document.getElementById('note-group-toggle'),
    noteCategoryFilters: document.getElementById('note-category-filters'),
    notesList: document.getElementById('notes-list'),

    toast: document.getElementById('toast'),
  };

  function isMobileViewport() {
    return window.matchMedia('(max-width: 880px)').matches;
  }

  function setMobileDetailOpen(open) {
    els.appView.classList.toggle('mobile-detail-open', Boolean(open));
  }

  function defaultDiscordAvatar(discordUserId) {
    try {
      if (/^\d{17,20}$/.test(String(discordUserId || ''))) {
        const idx = Number((BigInt(discordUserId) >> 22n) % 6n);
        return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
      }
    } catch {
      // Fallback below
    }
    return 'https://cdn.discordapp.com/embed/avatars/0.png';
  }

  function attachAvatarFallback(imgEl, discordUserId) {
    const fallback = defaultDiscordAvatar(discordUserId);
    imgEl.dataset.fallbackApplied = '0';
    imgEl.onerror = () => {
      if (imgEl.dataset.fallbackApplied === '1') return;
      imgEl.dataset.fallbackApplied = '1';
      imgEl.src = fallback;
    };
  }

  function sanitizeCssColor(raw) {
    if (!raw) return null;
    const trimmed = String(raw).trim();
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed) || /^#[0-9a-fA-F]{6}$/.test(trimmed)) {
      return trimmed.toLowerCase();
    }
    const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(trimmed);
    if (rgb && Number(rgb[1]) <= 255 && Number(rgb[2]) <= 255 && Number(rgb[3]) <= 255) {
      return `rgb(${rgb[1]}, ${rgb[2]}, ${rgb[3]})`;
    }
    return null;
  }

  function sanitizeHref(raw) {
    if (!raw) return null;
    let candidate = String(raw).trim();
    if (!candidate) return null;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
      candidate = `https://${candidate}`;
    }
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
        return parsed.href;
      }
    } catch {
      return null;
    }
    return null;
  }

  function sanitizeNodeChildren(sourceParent, targetParent, doc) {
    for (const child of Array.from(sourceParent.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        targetParent.appendChild(doc.createTextNode(child.textContent || ''));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;

      const rawTag = child.tagName.toLowerCase();
      if (rawTag === 'script' || rawTag === 'style' || rawTag === 'iframe' || rawTag === 'object') {
        continue;
      }

      const tag = rawTag === 'font' ? 'span' : rawTag;
      if (!ALLOWED_TAGS.has(tag)) {
        sanitizeNodeChildren(child, targetParent, doc);
        continue;
      }

      const cleanEl = doc.createElement(tag);
      if (tag === 'a') {
        const href = sanitizeHref(child.getAttribute('href'));
        if (href) {
          cleanEl.setAttribute('href', href);
          cleanEl.setAttribute('target', '_blank');
          cleanEl.setAttribute('rel', 'noopener noreferrer');
        }
      }

      const colorVal = sanitizeCssColor(
        child.style?.color || (rawTag === 'font' ? child.getAttribute('color') : ''),
      );
      if (colorVal) {
        cleanEl.style.color = colorVal;
      }

      sanitizeNodeChildren(child, cleanEl, doc);
      targetParent.appendChild(cleanEl);
    }
  }

  function sanitizeHtmlClient(rawHtml) {
    if (!rawHtml || typeof rawHtml !== 'string') return '';
    const parser = new DOMParser();
    const parsed = parser.parseFromString(rawHtml, 'text/html');
    const container = document.createElement('div');
    sanitizeNodeChildren(parsed.body, container, document);
    return container.innerHTML.trim();
  }

  function saveSelection(editorEl) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    if (!editorEl.contains(range.commonAncestorContainer)) return null;
    return range.cloneRange();
  }

  function restoreSelection(editorEl, range) {
    editorEl.focus();
    if (!range) return;
    const sel = window.getSelection();
    if (!sel) return;
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function buildRichToolbar(toolbarEl, editorEl) {
    toolbarEl.replaceChildren();
    let savedRange = null;

    const actions = [
      { label: 'B', title: 'Bold (Ctrl+B)', cmd: 'bold', cls: 'fmt-bold' },
      { label: 'I', title: 'Italic (Ctrl+I)', cmd: 'italic', cls: 'fmt-italic' },
      { label: 'U', title: 'Underline (Ctrl+U)', cmd: 'underline', cls: 'fmt-underline' },
      { label: 'S', title: 'Strikethrough', cmd: 'strikeThrough', cls: 'fmt-strike' },
      { type: 'sep' },
      { label: '• List', title: 'Bullet list', cmd: 'insertUnorderedList' },
      { label: '1. List', title: 'Numbered list', cmd: 'insertOrderedList' },
      { type: 'sep' },
      { label: '🔗 Link', title: 'Insert hyperlink', custom: 'link' },
      { label: 'Tx', title: 'Clear formatting', cmd: 'removeFormat' },
    ];

    for (const item of actions) {
      if (item.type === 'sep') {
        const sep = document.createElement('span');
        sep.className = 'toolbar-sep';
        toolbarEl.appendChild(sep);
        continue;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toolbar-btn' + (item.cls ? ` ${item.cls}` : '');
      btn.textContent = item.label;
      btn.title = item.title;
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (item.custom === 'link') {
          savedRange = saveSelection(editorEl);
          const rawUrl = window.prompt('Enter URL (https://...):', 'https://');
          if (rawUrl === null) return;
          const safeUrl = sanitizeHref(rawUrl);
          if (!safeUrl) {
            showToast('Please enter a valid http(s) or mailto URL.', true);
            return;
          }
          restoreSelection(editorEl, savedRange);
          const sel = window.getSelection();
          if (sel && !sel.isCollapsed) {
            document.execCommand('createLink', false, safeUrl);
          } else {
            const anchor = document.createElement('a');
            anchor.href = safeUrl;
            anchor.target = '_blank';
            anchor.rel = 'noopener noreferrer';
            anchor.textContent = safeUrl;
            if (sel && sel.rangeCount > 0) {
              const r = sel.getRangeAt(0);
              r.insertNode(anchor);
              r.setStartAfter(anchor);
              r.collapse(true);
              sel.removeAllRanges();
              sel.addRange(r);
            } else {
              editorEl.appendChild(anchor);
            }
          }
          return;
        }
        editorEl.focus();
        document.execCommand(item.cmd, false);
      });
      toolbarEl.appendChild(btn);
    }

    // Color picker & swatches
    const sep = document.createElement('span');
    sep.className = 'toolbar-sep';
    toolbarEl.appendChild(sep);

    const colorWrap = document.createElement('div');
    colorWrap.className = 'toolbar-colors';

    for (const swatch of TEXT_COLORS) {
      const swBtn = document.createElement('button');
      swBtn.type = 'button';
      swBtn.className = 'color-swatch';
      swBtn.title = `Text color: ${swatch.label}`;
      swBtn.style.backgroundColor = swatch.value;
      swBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        editorEl.focus();
        document.execCommand('styleWithCSS', false, 'true');
        document.execCommand('foreColor', false, swatch.value);
      });
      colorWrap.appendChild(swBtn);
    }

    const customColorLabel = document.createElement('label');
    customColorLabel.className = 'color-picker-btn';
    customColorLabel.title = 'Custom text color';
    customColorLabel.textContent = 'A';

    const customColorInput = document.createElement('input');
    customColorInput.type = 'color';
    customColorInput.value = '#748ffc';
    customColorInput.addEventListener('mousedown', () => {
      savedRange = saveSelection(editorEl);
    });
    customColorInput.addEventListener('input', () => {
      restoreSelection(editorEl, savedRange);
      document.execCommand('styleWithCSS', false, 'true');
      document.execCommand('foreColor', false, customColorInput.value);
    });

    customColorLabel.appendChild(customColorInput);
    colorWrap.appendChild(customColorLabel);
    toolbarEl.appendChild(colorWrap);
  }

  function getEditorPayload(editorEl) {
    const contentHtml = sanitizeHtmlClient(editorEl.innerHTML);
    const content = (editorEl.innerText || '').replace(/\r\n/g, '\n').trim();
    return { content, contentHtml };
  }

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
        github_not_configured: 'GitHub OAuth is not configured yet.',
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
    els.githubLoginBtn.classList.toggle('hidden', !cfg.githubOAuthConfigured);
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
      avatar.referrerPolicy = 'no-referrer';
      attachAvatarFallback(avatar, target.discordUserId);
      avatar.src = target.discordAvatarUrl || defaultDiscordAvatar(target.discordUserId);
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

  function renderBanner(t) {
    if (t.discordBannerUrl) {
      els.detailBanner.style.backgroundImage = `url("${t.discordBannerUrl}")`;
      els.detailBanner.style.backgroundColor = t.discordAccentColor || '#1e2438';
      els.detailBanner.classList.add('has-image');
    } else if (t.discordAccentColor) {
      els.detailBanner.style.backgroundImage = `linear-gradient(135deg, ${t.discordAccentColor}, #1b2033 85%)`;
      els.detailBanner.style.backgroundColor = t.discordAccentColor;
      els.detailBanner.classList.remove('has-image');
    } else {
      els.detailBanner.style.backgroundImage = '';
      els.detailBanner.style.backgroundColor = '';
      els.detailBanner.classList.remove('has-image');
    }
  }

  function renderTargetDetail() {
    const t = state.selectedTarget;
    if (!t) {
      els.emptyDetail.classList.remove('hidden');
      els.targetDetail.classList.add('hidden');
      setMobileDetailOpen(false);
      return;
    }

    els.emptyDetail.classList.add('hidden');
    els.targetDetail.classList.remove('hidden');

    const primaryName = targetDisplayName(t);
    els.mobileBarTitle.textContent = primaryName;

    renderBanner(t);

    attachAvatarFallback(els.detailAvatar, t.discordUserId);
    els.detailAvatar.src = t.discordAvatarUrl || defaultDiscordAvatar(t.discordUserId);
    els.detailAvatar.alt = primaryName;

    els.detailDisplayName.textContent = primaryName;

    if (t.discordPronouns) {
      els.detailPronounsBadge.textContent = t.discordPronouns;
      els.detailPronounsBadge.classList.remove('hidden');
    } else {
      els.detailPronounsBadge.textContent = '';
      els.detailPronounsBadge.classList.add('hidden');
    }

    const handleParts = [];
    if (t.discordUsername) {
      handleParts.push(`@${t.discordUsername}`);
    }
    if (t.alias && t.discordGlobalName && t.alias !== t.discordGlobalName) {
      handleParts.push(`Display: ${t.discordGlobalName}`);
    }
    els.detailUsername.textContent = handleParts.length > 0 ? handleParts.join(' · ') : 'Username unavailable';

    els.detailDiscordId.textContent = t.discordUserId;
    els.detailCreatedAt.textContent = `Account created ${formatShortDate(t.discordCreatedAt)}`;
    els.pinTargetBtn.textContent = t.pinned ? '★ Pinned' : 'Pin User';

    if (t.discordBio) {
      els.detailBioDisplay.textContent = t.discordBio;
      els.detailBioDisplay.classList.remove('hidden');
    } else {
      els.detailBioDisplay.textContent = '';
      els.detailBioDisplay.classList.add('hidden');
    }

    els.detailAliasInput.value = t.alias || '';
    els.detailPronounsInput.value = t.discordPronouns || '';
    els.detailBioInput.value = t.discordBio || '';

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

    updateCategorySuggestions();
    renderNotesList();
  }

  function updateCategorySuggestions() {
    const used = new Set(DEFAULT_CATEGORIES);
    for (const n of state.notes) {
      if (n.category) used.add(n.category);
    }
    els.noteCategorySuggestions.replaceChildren();
    for (const cat of used) {
      const opt = document.createElement('option');
      opt.value = cat;
      els.noteCategorySuggestions.appendChild(opt);
    }
  }

  function renderNoteCategoryFilters() {
    els.noteCategoryFilters.replaceChildren();
    if (state.notes.length === 0) return;

    const activeNotes = state.notes.filter((n) => !n.archived);
    const archivedNotes = state.notes.filter((n) => n.archived);
    const categoryCounts = new Map();
    let pinnedCount = 0;
    let uncategorizedCount = 0;

    for (const note of activeNotes) {
      if (note.pinned) pinnedCount += 1;
      const cat = (note.category || '').trim();
      if (cat) {
        categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
      } else {
        uncategorizedCount += 1;
      }
    }

    const pills = [{ key: 'ALL', label: `Active (${activeNotes.length})` }];
    if (pinnedCount > 0) {
      pills.push({ key: 'PINNED', label: `★ Pinned (${pinnedCount})` });
    }
    const sortedCats = Array.from(categoryCounts.keys()).sort((a, b) => a.localeCompare(b));
    for (const cat of sortedCats) {
      pills.push({ key: `CAT:${cat}`, label: `${cat} (${categoryCounts.get(cat)})` });
    }
    if (sortedCats.length > 0 && uncategorizedCount > 0) {
      pills.push({ key: 'UNCATEGORIZED', label: `Uncategorized (${uncategorizedCount})` });
    }
    if (archivedNotes.length > 0 || state.noteCategoryFilter === 'ARCHIVED') {
      pills.push({ key: 'ARCHIVED', label: `Archived (${archivedNotes.length})` });
    }

    if (
      state.noteCategoryFilter !== 'ALL' &&
      !pills.some((p) => p.key === state.noteCategoryFilter)
    ) {
      state.noteCategoryFilter = 'ALL';
    }

    for (const pill of pills) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'note-cat-pill' + (state.noteCategoryFilter === pill.key ? ' active' : '');
      btn.textContent = pill.label;
      btn.addEventListener('click', () => {
        state.noteCategoryFilter = pill.key;
        renderNotesList();
      });
      els.noteCategoryFilters.appendChild(btn);
    }
  }

  function getFilteredAndSortedNotes() {
    const q = state.noteSearchQuery.trim().toLowerCase();
    const showArchived = state.noteCategoryFilter === 'ARCHIVED';

    let list = state.notes.filter((note) => {
      if (showArchived) {
        if (!note.archived) return false;
      } else {
        if (note.archived) return false;
        if (state.noteCategoryFilter === 'PINNED' && !note.pinned) return false;
        if (state.noteCategoryFilter === 'UNCATEGORIZED' && (note.category || '').trim()) return false;
        if (state.noteCategoryFilter.startsWith('CAT:')) {
          const expected = state.noteCategoryFilter.slice(4).toLowerCase();
          if ((note.category || '').trim().toLowerCase() !== expected) return false;
        }
      }

      if (q) {
        const inContent = note.content.toLowerCase().includes(q);
        const inCat = (note.category || '').toLowerCase().includes(q);
        if (!inContent && !inCat) return false;
      }
      return true;
    });

    list = [...list].sort((a, b) => {
      if (state.noteSort === 'pinned_newest') {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id;
      }
      if (state.noteSort === 'newest') {
        return Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id;
      }
      if (state.noteSort === 'oldest') {
        return Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id;
      }
      if (state.noteSort === 'category') {
        const catA = (a.category || 'zzz').toLowerCase();
        const catB = (b.category || 'zzz').toLowerCase();
        const cmp = catA.localeCompare(catB);
        if (cmp !== 0) return cmp;
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id;
      }
      return 0;
    });

    return list;
  }

  function buildNoteCard(note) {
    const card = document.createElement('article');
    card.className = 'note-card' + (note.pinned ? ' pinned' : '') + (note.archived ? ' archived' : '');

    if (state.editingNoteId === note.id) {
      const catRow = document.createElement('div');
      catRow.className = 'note-edit-cat-row';
      const catInput = document.createElement('input');
      catInput.type = 'text';
      catInput.className = 'note-edit-category';
      catInput.maxLength = 40;
      catInput.placeholder = 'Category (optional)';
      catInput.setAttribute('list', 'note-category-suggestions');
      catInput.value = note.category || '';
      catRow.appendChild(catInput);

      const editToolbar = document.createElement('div');
      editToolbar.className = 'rich-toolbar';

      const editEditor = document.createElement('div');
      editEditor.className = 'rich-editor';
      editEditor.contentEditable = 'true';
      editEditor.setAttribute('role', 'textbox');
      editEditor.setAttribute('aria-multiline', 'true');
      if (note.contentHtml) {
        editEditor.innerHTML = sanitizeHtmlClient(note.contentHtml);
      } else {
        editEditor.textContent = note.content;
      }

      buildRichToolbar(editToolbar, editEditor);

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
        const payload = getEditorPayload(editEditor);
        if (!payload.content) {
          showToast('Note content cannot be empty.', true);
          return;
        }
        await updateNote(note.id, {
          content: payload.content,
          contentHtml: payload.contentHtml,
          category: catInput.value.trim(),
        });
      });

      editEditor.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          saveBtn.click();
        }
      });

      actions.append(cancelBtn, saveBtn);
      footer.append(meta, actions);
      card.append(catRow, editToolbar, editEditor, footer);
      return card;
    }

    if (note.category || note.archived) {
      const topRow = document.createElement('div');
      topRow.className = 'note-card-top';
      if (note.category) {
        const catBadge = document.createElement('button');
        catBadge.type = 'button';
        catBadge.className = 'note-category-badge';
        catBadge.textContent = note.category;
        catBadge.title = `Filter by ${note.category}`;
        catBadge.addEventListener('click', () => {
          const key = `CAT:${note.category}`;
          state.noteCategoryFilter = state.noteCategoryFilter === key ? 'ALL' : key;
          renderNotesList();
        });
        topRow.appendChild(catBadge);
      }
      if (note.archived) {
        const archBadge = document.createElement('span');
        archBadge.className = 'note-archived-badge';
        archBadge.textContent = 'Archived';
        topRow.appendChild(archBadge);
      }
      card.appendChild(topRow);
    }

    const content = document.createElement('div');
    content.className = 'note-content rich-rendered';
    if (note.contentHtml) {
      content.innerHTML = sanitizeHtmlClient(note.contentHtml);
    } else {
      content.textContent = note.content;
    }

    const footer = document.createElement('div');
    footer.className = 'note-footer';

    const meta = document.createElement('span');
    const edited = note.updatedAt !== note.createdAt ? ` · Edited ${formatDate(note.updatedAt)}` : '';
    meta.textContent = `${note.pinned ? '★ Pinned · ' : ''}${formatDate(note.createdAt)}${edited}`;

    const actions = document.createElement('div');
    actions.className = 'note-actions';

    if (note.archived) {
      const unarchiveBtn = document.createElement('button');
      unarchiveBtn.type = 'button';
      unarchiveBtn.className = 'btn btn-secondary btn-xs';
      unarchiveBtn.textContent = 'Unarchive';
      unarchiveBtn.addEventListener('click', () =>
        updateNote(note.id, { archived: false }).then(() => showToast('Note restored from archive')),
      );
      actions.appendChild(unarchiveBtn);
    } else {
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

      const archiveBtn = document.createElement('button');
      archiveBtn.type = 'button';
      archiveBtn.className = 'btn btn-ghost btn-xs';
      archiveBtn.textContent = 'Archive';
      archiveBtn.addEventListener('click', () =>
        updateNote(note.id, { archived: true }).then(() => showToast('Note archived')),
      );

      actions.append(pinBtn, editBtn, archiveBtn);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger btn-xs';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => deleteNote(note.id));

    actions.appendChild(delBtn);
    footer.append(meta, actions);
    card.append(content, footer);
    return card;
  }

  function renderNotesList() {
    renderNoteCategoryFilters();
    els.notesList.replaceChildren();
    const activeCount = state.notes.filter((n) => !n.archived).length;
    els.notesCountBadge.textContent = String(activeCount);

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

    const visibleNotes = getFilteredAndSortedNotes();
    if (visibleNotes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'note-card';
      const msg = document.createElement('p');
      msg.className = 'note-content';
      msg.style.color = 'var(--text-muted)';
      msg.textContent = state.noteCategoryFilter === 'ARCHIVED'
        ? 'No archived notes for this user.'
        : 'No notes match the current filter.';
      empty.appendChild(msg);
      els.notesList.appendChild(empty);
      return;
    }

    if (state.noteGroupByCategory) {
      const groups = new Map();
      for (const note of visibleNotes) {
        const key = (note.category || '').trim() || 'Uncategorized';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(note);
      }

      const groupNames = Array.from(groups.keys()).sort((a, b) => {
        if (a === 'Uncategorized') return 1;
        if (b === 'Uncategorized') return -1;
        return a.localeCompare(b);
      });

      for (const groupName of groupNames) {
        const groupNotes = groups.get(groupName);
        const section = document.createElement('div');
        section.className = 'note-group';

        const header = document.createElement('div');
        header.className = 'note-group-header';

        const title = document.createElement('span');
        title.textContent = groupName;

        const count = document.createElement('span');
        count.className = 'count-pill';
        count.textContent = String(groupNotes.length);

        header.append(title, count);
        section.appendChild(header);

        for (const note of groupNotes) {
          section.appendChild(buildNoteCard(note));
        }

        els.notesList.appendChild(section);
      }
      return;
    }

    for (const note of visibleNotes) {
      els.notesList.appendChild(buildNoteCard(note));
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
    const switchingTarget = state.selectedTargetId !== targetId;
    state.selectedTargetId = targetId;
    state.editingNoteId = null;
    if (switchingTarget) {
      state.noteCategoryFilter = 'ALL';
      state.noteSearchQuery = '';
      els.noteSearchInput.value = '';
    }
    setMobileDetailOpen(true);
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
    if (!isMobileViewport()) {
      els.noteEditor.focus();
    }
  }

  async function saveProfileDetails() {
    if (!state.selectedTarget) return;
    const alias = els.detailAliasInput.value.trim();
    const discordPronouns = els.detailPronounsInput.value.trim();
    const discordBio = els.detailBioInput.value.trim();
    const data = await api(`/api/targets/${state.selectedTarget.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ alias, discordPronouns, discordBio }),
    });
    state.selectedTarget = data.target;
    await loadTargets();
    renderTargetDetail();
    showToast('Profile details saved');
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
    setMobileDetailOpen(false);
    await loadTargets();
    renderTargetDetail();
    showToast('Discord user deleted');
  }

  async function createNote(payload, category, pinned) {
    if (!state.selectedTarget) return;
    await api(`/api/targets/${state.selectedTarget.id}/notes`, {
      method: 'POST',
      body: JSON.stringify({
        content: payload.content,
        contentHtml: payload.contentHtml,
        category,
        pinned,
      }),
    });
    els.noteEditor.innerHTML = '';
    els.notePinCheckbox.checked = false;
    if (state.noteCategoryFilter === 'ARCHIVED') {
      state.noteCategoryFilter = 'ALL';
    }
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
    if (!window.confirm('Delete this note permanently?')) return;
    await api(`/api/notes/${noteId}`, { method: 'DELETE' });
    await selectTarget(state.selectedTarget.id);
    await loadTargets();
    showToast('Note deleted');
  }

  // Initialize composer toolbar
  buildRichToolbar(els.composerToolbar, els.noteEditor);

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
    setMobileDetailOpen(false);
    await init();
  });

  els.mobileBackBtn.addEventListener('click', () => {
    setMobileDetailOpen(false);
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

  els.saveProfileBtn.addEventListener('click', () => {
    saveProfileDetails().catch((err) => showToast(err.message, true));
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
    const payload = getEditorPayload(els.noteEditor);
    if (!payload.content) {
      showToast('Please enter a note first.', true);
      return;
    }
    const category = els.noteCategoryInput.value.trim();
    createNote(payload, category, els.notePinCheckbox.checked).catch((err) => showToast(err.message, true));
  });

  els.noteEditor.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      els.noteForm.requestSubmit();
    }
  });

  els.noteSearchInput.addEventListener('input', () => {
    state.noteSearchQuery = els.noteSearchInput.value;
    renderNotesList();
  });

  els.noteSortSelect.addEventListener('change', () => {
    state.noteSort = els.noteSortSelect.value;
    renderNotesList();
  });

  els.noteGroupToggle.addEventListener('click', () => {
    state.noteGroupByCategory = !state.noteGroupByCategory;
    els.noteGroupToggle.classList.toggle('active', state.noteGroupByCategory);
    els.noteGroupToggle.setAttribute('aria-pressed', String(state.noteGroupByCategory));
    renderNotesList();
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
    if (state.targets.length > 0 && !state.selectedTargetId && !isMobileViewport()) {
      await selectTarget(state.targets[0].id);
    } else {
      renderTargetDetail();
    }
  }

  init().catch((err) => {
    showToast(err.message || 'Failed to load application', true);
  });
})();
