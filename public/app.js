(() => {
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
    'ul', 'ol', 'li', 'a', 'span', 'code', 'pre', 'blockquote',
  ]);

  const state = {
    me: null,
    targets: [],
    folders: [],
    categories: [],
    templates: [],
    whitelistEntries: [],
    whitelistEnvAllowed: [],
    selectedTargetId: null,
    selectedTarget: null,
    selectedTargetHistory: [],
    notes: [],
    viewMode: 'detail',
    searchQuery: '',
    activeFolder: 'ALL',
    editingNoteId: null,
    composerPinned: false,
    pendingFiles: [],
    noteSearchQuery: '',
    noteCategoryFilter: 'ALL',
    noteSort: 'pinned_newest',
    noteGroupByCategory: false,
    activityIncludeArchived: false,
    compactSidebar: localStorage.getItem('cordnotes_compact_sidebar') === '1',
    expandedNoteIds: new Set(),
    jumpSelectedIdx: 0,
    refreshTimer: null,
    deferredInstallPrompt: null,
  };

  const els = {
    authView: document.getElementById('auth-view'),
    redirectView: document.getElementById('redirect-view'),
    redirectTitle: document.getElementById('redirect-title'),
    redirectSubtitle: document.getElementById('redirect-subtitle'),
    redirectFallbackLink: document.getElementById('redirect-fallback-link'),
    appView: document.getElementById('app-view'),
    authErrorBanner: document.getElementById('auth-error-banner'),
    authInfoBanner: document.getElementById('auth-info-banner'),
    githubLoginBtn: document.getElementById('github-login-btn'),
    demoLoginBtn: document.getElementById('demo-login-btn'),

    quickAddForm: document.getElementById('quick-add-form'),
    discordIdInput: document.getElementById('discord-id-input'),
    installAppBtn: document.getElementById('install-app-btn'),
    openJumpBtn: document.getElementById('open-jump-btn'),
    openRosterBtn: document.getElementById('open-roster-btn'),
    openActivityBtn: document.getElementById('open-activity-btn'),
    openAdminBtn: document.getElementById('open-admin-btn'),
    openSettingsBtn: document.getElementById('open-settings-btn'),
    ghAvatar: document.getElementById('gh-avatar'),
    ghLogin: document.getElementById('gh-login'),
    logoutBtn: document.getElementById('logout-btn'),

    searchInput: document.getElementById('search-input'),
    quickNewFolderBtn: document.getElementById('quick-new-folder-btn'),
    folderFilters: document.getElementById('folder-filters'),
    targetsCount: document.getElementById('targets-count'),
    sidebarDensityToggle: document.getElementById('sidebar-density-toggle'),
    targetsList: document.getElementById('targets-list'),

    emptyDetail: document.getElementById('empty-detail'),
    activityView: document.getElementById('activity-view'),
    mobileActivityBackBtn: document.getElementById('mobile-activity-back-btn'),
    activitySearchInput: document.getElementById('activity-search-input'),
    activityIncludeArchived: document.getElementById('activity-include-archived'),
    activityList: document.getElementById('activity-list'),
    targetDetail: document.getElementById('target-detail'),
    mobileBackBtn: document.getElementById('mobile-back-btn'),
    mobileBarTitle: document.getElementById('mobile-bar-title'),

    detailBanner: document.getElementById('detail-banner'),
    detailAvatar: document.getElementById('detail-avatar'),
    detailDisplayName: document.getElementById('detail-display-name'),
    detailPronounsBadge: document.getElementById('detail-pronouns-badge'),
    detailUsername: document.getElementById('detail-username'),
    copyIdBtn: document.getElementById('copy-id-btn'),
    copyMentionBtn: document.getElementById('copy-mention-btn'),
    detailDiscordId: document.getElementById('detail-discord-id'),
    detailCreatedAt: document.getElementById('detail-created-at'),
    detailMutualGuilds: document.getElementById('detail-mutual-guilds'),
    detailFolderDot: document.getElementById('detail-folder-dot'),
    detailFolderSelect: document.getElementById('detail-folder-select'),
    manageFoldersShortcut: document.getElementById('manage-folders-shortcut'),

    detailAliasInput: document.getElementById('detail-alias-input'),
    detailPronounsInput: document.getElementById('detail-pronouns-input'),
    saveProfileBtn: document.getElementById('save-profile-btn'),
    profileHistoryDetails: document.getElementById('profile-history-details'),
    profileHistorySummary: document.getElementById('profile-history-summary'),
    profileHistoryList: document.getElementById('profile-history-list'),

    pinTargetBtn: document.getElementById('pin-target-btn'),
    compareTargetBtn: document.getElementById('compare-target-btn'),
    refreshDiscordBtn: document.getElementById('refresh-discord-btn'),
    deleteTargetBtn: document.getElementById('delete-target-btn'),

    noteForm: document.getElementById('note-form'),
    composerToolbar: document.getElementById('composer-toolbar'),
    noteEditor: document.getElementById('note-editor'),
    composerFilesList: document.getElementById('composer-files-list'),
    noteFilesInput: document.getElementById('note-files-input'),
    composerCategoryDot: document.getElementById('composer-category-dot'),
    noteCategorySelect: document.getElementById('note-category-select'),
    composerTemplateSelect: document.getElementById('composer-template-select'),
    notePinToggle: document.getElementById('note-pin-toggle'),
    notePinLabel: document.getElementById('note-pin-label'),
    notesCountBadge: document.getElementById('notes-count-badge'),
    noteSearchInput: document.getElementById('note-search-input'),
    noteSortSelect: document.getElementById('note-sort-select'),
    noteGroupToggle: document.getElementById('note-group-toggle'),
    noteCategoryFilters: document.getElementById('note-category-filters'),
    notesList: document.getElementById('notes-list'),

    settingsModal: document.getElementById('settings-modal'),
    closeSettingsBtn: document.getElementById('close-settings-btn'),
    settingsThemesGrid: document.getElementById('settings-themes-grid'),
    customAccentInput: document.getElementById('custom-accent-input'),
    resetAccentBtn: document.getElementById('reset-accent-btn'),
    settingsDiscordStatus: document.getElementById('settings-discord-status'),
    addCategoryForm: document.getElementById('add-category-form'),
    newCategoryColor: document.getElementById('new-category-color'),
    newCategoryName: document.getElementById('new-category-name'),
    settingsCategoriesList: document.getElementById('settings-categories-list'),
    addFolderForm: document.getElementById('add-folder-form'),
    newFolderColor: document.getElementById('new-folder-color'),
    newFolderName: document.getElementById('new-folder-name'),
    settingsFoldersList: document.getElementById('settings-folders-list'),
    addTemplateForm: document.getElementById('add-template-form'),
    newTemplateName: document.getElementById('new-template-name'),
    newTemplateCategory: document.getElementById('new-template-category'),
    newTemplateBody: document.getElementById('new-template-body'),
    settingsTemplatesList: document.getElementById('settings-templates-list'),
    importBackupInput: document.getElementById('import-backup-input'),
    adminModal: document.getElementById('admin-modal'),
    closeAdminBtn: document.getElementById('close-admin-btn'),
    adminModalSubtitle: document.getElementById('admin-modal-subtitle'),
    settingsWhitelistSection: document.getElementById('settings-whitelist-section'),
    addWhitelistForm: document.getElementById('add-whitelist-form'),
    newWhitelistLogin: document.getElementById('new-whitelist-login'),
    newWhitelistDiscordId: document.getElementById('new-whitelist-discord-id'),
    newWhitelistNote: document.getElementById('new-whitelist-note'),
    settingsWhitelistList: document.getElementById('settings-whitelist-list'),
    settingsWhitelistEnvNote: document.getElementById('settings-whitelist-env-note'),

    jumpModal: document.getElementById('jump-modal'),
    jumpCloseBtn: document.getElementById('jump-close-btn'),
    jumpSearchInput: document.getElementById('jump-search-input'),
    jumpResultsList: document.getElementById('jump-results-list'),

    compareModal: document.getElementById('compare-modal'),
    compareCloseBtn: document.getElementById('compare-close-btn'),
    compareLeftSelect: document.getElementById('compare-left-select'),
    compareRightSelect: document.getElementById('compare-right-select'),
    compareSwapBtn: document.getElementById('compare-swap-btn'),
    compareDeltaBanner: document.getElementById('compare-delta-banner'),
    compareGrid: document.getElementById('compare-grid'),
    compareMergeBtn: document.getElementById('compare-merge-btn'),

    revisionsModal: document.getElementById('revisions-modal'),
    revisionsCloseBtn: document.getElementById('revisions-close-btn'),
    revisionsList: document.getElementById('revisions-list'),

    rosterModal: document.getElementById('roster-modal'),
    rosterCloseBtn: document.getElementById('roster-close-btn'),
    rosterGuildSelect: document.getElementById('roster-guild-select'),
    rosterSearchInput: document.getElementById('roster-search-input'),
    rosterMembersList: document.getElementById('roster-members-list'),

    confirmModal: document.getElementById('confirm-modal'),
    confirmTitle: document.getElementById('confirm-modal-title'),
    confirmMessage: document.getElementById('confirm-modal-message'),
    confirmCloseBtn: document.getElementById('confirm-close-btn'),
    confirmCancelBtn: document.getElementById('confirm-cancel-btn'),
    confirmOkBtn: document.getElementById('confirm-ok-btn'),

    linkModal: document.getElementById('link-modal'),
    linkForm: document.getElementById('link-modal-form'),
    linkUrlInput: document.getElementById('link-url-input'),
    linkTextGroup: document.getElementById('link-text-group'),
    linkTextInput: document.getElementById('link-text-input'),
    linkCloseBtn: document.getElementById('link-close-btn'),
    linkCancelBtn: document.getElementById('link-cancel-btn'),

    toast: document.getElementById('toast'),
  };

  let activeConfirmResolver = null;
  function closeConfirmModal(result = false) {
    els.confirmModal.classList.add('hidden');
    if (activeConfirmResolver) {
      const resolve = activeConfirmResolver;
      activeConfirmResolver = null;
      resolve(Boolean(result));
    }
  }

  function showConfirmModal({ title = 'Confirm Action', message, confirmLabel = 'Delete' }) {
    if (activeConfirmResolver) {
      closeConfirmModal(false);
    }
    els.confirmTitle.textContent = title;
    els.confirmMessage.textContent = message;
    els.confirmOkBtn.textContent = confirmLabel;
    els.confirmModal.classList.remove('hidden');
    els.confirmCancelBtn.focus();
    return new Promise((resolve) => {
      activeConfirmResolver = resolve;
    });
  }

  let activeLinkResolver = null;
  function closeLinkModal(result = null) {
    els.linkModal.classList.add('hidden');
    if (activeLinkResolver) {
      const resolve = activeLinkResolver;
      activeLinkResolver = null;
      resolve(result);
    }
  }

  function showLinkModal(showTextInput = false) {
    if (activeLinkResolver) {
      closeLinkModal(null);
    }
    els.linkUrlInput.value = 'https://';
    els.linkTextInput.value = '';
    els.linkTextGroup.classList.toggle('hidden', !showTextInput);
    els.linkModal.classList.remove('hidden');
    els.linkUrlInput.focus();
    els.linkUrlInput.select();
    return new Promise((resolve) => {
      activeLinkResolver = resolve;
    });
  }

  function isMobileViewport() {
    return window.matchMedia('(max-width: 880px)').matches;
  }

  function setMobileDetailOpen(open) {
    els.appView.classList.toggle('mobile-detail-open', Boolean(open));
  }

  function hexToRgb(hex) {
    const clean = String(hex || '').trim().replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    return {
      r: Number.parseInt(clean.slice(0, 2), 16),
      g: Number.parseInt(clean.slice(2, 4), 16),
      b: Number.parseInt(clean.slice(4, 6), 16),
    };
  }

  function applyTintedBadgeStyle(el, hexColor) {
    const rgb = hexToRgb(hexColor);
    if (!rgb) return;
    el.style.backgroundColor = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.16)`;
    el.style.borderColor = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.5)`;
    el.style.color = '#eef1f8';
  }

  function getCategoryColor(categoryName) {
    if (!categoryName) return null;
    const match = state.categories.find(
      (c) => c.name.toLowerCase() === String(categoryName).trim().toLowerCase(),
    );
    return match ? match.color : null;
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

      if (tag === 'ul' && child.getAttribute('data-checklist') === 'true') {
        cleanEl.setAttribute('data-checklist', 'true');
      }

      if (tag === 'li') {
        const checked = child.getAttribute('data-checked');
        if (checked === 'true' || checked === 'false') {
          cleanEl.setAttribute('data-checked', checked);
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

  function colorValueToHex(raw) {
    if (!raw) return null;
    const trimmed = String(raw).trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
    if (/^#[0-9a-f]{3}$/.test(trimmed)) {
      return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
    }
    const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(trimmed);
    if (rgb) {
      const toHex = (n) => Math.min(255, Number(n)).toString(16).padStart(2, '0');
      return `#${toHex(rgb[1])}${toHex(rgb[2])}${toHex(rgb[3])}`;
    }
    return null;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function isSelectionInAnchor(editorEl) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;
    let node = sel.anchorNode;
    while (node && node !== editorEl) {
      if (node.nodeType === Node.ELEMENT_NODE && node.tagName.toLowerCase() === 'a') {
        return true;
      }
      node = node.parentNode;
    }
    return false;
  }

  const mentionState = {
    menuEl: null,
    activeEditor: null,
    matches: [],
    selectedIdx: 0,
    context: null,
  };

  function ensureMentionMenu() {
    if (mentionState.menuEl) return mentionState.menuEl;
    const menu = document.createElement('div');
    menu.className = 'mention-menu hidden';
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', 'Mention tracked Discord user');
    document.body.appendChild(menu);
    mentionState.menuEl = menu;
    return menu;
  }

  function hideMentionMenu() {
    if (mentionState.menuEl) {
      mentionState.menuEl.classList.add('hidden');
      mentionState.menuEl.replaceChildren();
    }
    mentionState.activeEditor = null;
    mentionState.matches = [];
    mentionState.selectedIdx = 0;
    mentionState.context = null;
  }

  function isMentionMenuOpenFor(editorEl) {
    return (
      mentionState.activeEditor === editorEl &&
      Boolean(mentionState.menuEl) &&
      !mentionState.menuEl.classList.contains('hidden') &&
      mentionState.matches.length > 0
    );
  }

  function renderMentionMenu() {
    const menu = ensureMentionMenu();
    menu.replaceChildren();

    mentionState.matches.forEach((target, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mention-option' + (idx === mentionState.selectedIdx ? ' active' : '');
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(idx === mentionState.selectedIdx));

      const avatar = document.createElement('img');
      avatar.className = 'mention-option-avatar';
      avatar.referrerPolicy = 'no-referrer';
      attachAvatarFallback(avatar, target.discordUserId);
      avatar.src = target.discordAvatarUrl || defaultDiscordAvatar(target.discordUserId);
      avatar.alt = '';

      const meta = document.createElement('span');
      meta.className = 'mention-option-meta';
      const nameEl = document.createElement('span');
      nameEl.className = 'mention-option-name';
      nameEl.textContent = targetDisplayName(target);
      const subEl = document.createElement('span');
      subEl.className = 'mention-option-sub';
      subEl.textContent = target.discordUsername
        ? `@${target.discordUsername} · ${target.discordUserId}`
        : target.discordUserId;
      meta.append(nameEl, subEl);

      btn.append(avatar, meta);
      btn.addEventListener('mouseenter', () => {
        mentionState.selectedIdx = idx;
        Array.from(menu.children).forEach((child, childIdx) => {
          child.classList.toggle('active', childIdx === idx);
          child.setAttribute('aria-selected', String(childIdx === idx));
        });
      });
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        applyMentionSelection(target);
      });

      menu.appendChild(btn);
    });
  }

  function positionMentionMenu(editorEl, caretRange) {
    const menu = ensureMentionMenu();
    menu.classList.remove('hidden');

    let rect = caretRange.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0 && rect.top === 0 && rect.left === 0)) {
      rect = editorEl.getBoundingClientRect();
    }

    const menuWidth = Math.min(300, window.innerWidth - 24);
    const menuHeight = Math.min(menu.scrollHeight || 220, 260);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - menuWidth - 12));
    const fitsBelow = rect.bottom + menuHeight + 10 <= window.innerHeight;
    const top = fitsBelow
      ? rect.bottom + 6
      : Math.max(12, rect.top - menuHeight - 6);

    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.style.width = `${menuWidth}px`;
  }

  function applyMentionSelection(target) {
    const editorEl = mentionState.activeEditor;
    const ctx = mentionState.context;
    if (!editorEl || !ctx || !editorEl.contains(ctx.node)) {
      hideMentionMenu();
      return;
    }

    const token = target.discordUsername
      ? `@${target.discordUsername} `
      : `<@${target.discordUserId}> `;
    const val = ctx.node.nodeValue || '';
    const safeStart = Math.max(0, Math.min(ctx.start, val.length));
    const safeEnd = Math.max(safeStart, Math.min(ctx.end, val.length));
    ctx.node.nodeValue = val.slice(0, safeStart) + token + val.slice(safeEnd);

    const newCaret = safeStart + token.length;
    editorEl.focus();
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.setStart(ctx.node, newCaret);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    hideMentionMenu();
    editorEl.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function findMentionMatches(query) {
    if (!state.targets || state.targets.length === 0) return [];
    const q = query.toLowerCase();
    const scored = [];

    for (const t of state.targets) {
      const alias = (t.alias || '').toLowerCase();
      const uname = (t.discordUsername || '').toLowerCase();
      const gname = (t.discordGlobalName || '').toLowerCase();
      const uid = t.discordUserId || '';

      if (!q) {
        scored.push({ target: t, score: t.pinned ? 1 : 2 });
        continue;
      }

      let score = 0;
      if (uname.startsWith(q) || alias.startsWith(q) || gname.startsWith(q)) {
        score = 1;
      } else if (
        uname.includes(q) ||
        alias.includes(q) ||
        gname.includes(q) ||
        uid.includes(q)
      ) {
        score = 2;
      }
      if (score > 0) {
        scored.push({ target: t, score: score * 10 + (t.pinned ? 0 : 1) });
      }
    }

    scored.sort((a, b) => a.score - b.score);
    return scored.slice(0, 8).map((entry) => entry.target);
  }

  function updateMentionForEditor(editorEl) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) {
      if (mentionState.activeEditor === editorEl) hideMentionMenu();
      return;
    }

    let textNode = null;
    let caretOffset = 0;
    if (sel.anchorNode && sel.anchorNode.nodeType === Node.TEXT_NODE) {
      textNode = sel.anchorNode;
      caretOffset = sel.anchorOffset;
    } else if (
      sel.anchorNode &&
      sel.anchorNode.nodeType === Node.ELEMENT_NODE &&
      sel.anchorOffset > 0
    ) {
      const prev = sel.anchorNode.childNodes[sel.anchorOffset - 1];
      if (prev && prev.nodeType === Node.TEXT_NODE) {
        textNode = prev;
        caretOffset = (prev.nodeValue || '').length;
      }
    }

    if (!textNode || !editorEl.contains(textNode)) {
      if (mentionState.activeEditor === editorEl) hideMentionMenu();
      return;
    }

    const beforeCaret = (textNode.nodeValue || '').slice(0, caretOffset);
    const match = /(?:^|[\s\u00a0])@([a-zA-Z0-9_.]{0,32})$/.exec(beforeCaret);
    if (!match) {
      if (mentionState.activeEditor === editorEl) hideMentionMenu();
      return;
    }

    const atStart = match.index + (match[0].startsWith('@') ? 0 : 1);
    const query = match[1] || '';
    const matches = findMentionMatches(query);
    if (matches.length === 0) {
      if (mentionState.activeEditor === editorEl) hideMentionMenu();
      return;
    }

    mentionState.activeEditor = editorEl;
    mentionState.matches = matches;
    mentionState.selectedIdx = Math.min(mentionState.selectedIdx, matches.length - 1);
    mentionState.context = { node: textNode, start: atStart, end: caretOffset };

    const caretRange = document.createRange();
    caretRange.setStart(textNode, atStart);
    caretRange.setEnd(textNode, caretOffset);

    renderMentionMenu();
    positionMentionMenu(editorEl, caretRange);
  }

  function attachMentionAutocomplete(editorEl) {
    editorEl.addEventListener('keydown', (e) => {
      if (!isMentionMenuOpenFor(editorEl)) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopImmediatePropagation();
        mentionState.selectedIdx = (mentionState.selectedIdx + 1) % mentionState.matches.length;
        renderMentionMenu();
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopImmediatePropagation();
        mentionState.selectedIdx =
          (mentionState.selectedIdx - 1 + mentionState.matches.length) % mentionState.matches.length;
        renderMentionMenu();
        return;
      }
      if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || e.key === 'Tab') {
        e.preventDefault();
        e.stopImmediatePropagation();
        const chosen = mentionState.matches[mentionState.selectedIdx];
        if (chosen) applyMentionSelection(chosen);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        hideMentionMenu();
      }
    });

    editorEl.addEventListener('input', () => {
      updateMentionForEditor(editorEl);
    });

    editorEl.addEventListener('keyup', (e) => {
      if (['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) return;
      updateMentionForEditor(editorEl);
    });

    editorEl.addEventListener('click', () => {
      updateMentionForEditor(editorEl);
    });

    editorEl.addEventListener('blur', () => {
      setTimeout(() => {
        if (mentionState.activeEditor === editorEl && document.activeElement !== editorEl) {
          hideMentionMenu();
        }
      }, 120);
    });
  }

  function buildRichToolbar(toolbarEl, editorEl) {
    toolbarEl.replaceChildren();
    attachMentionAutocomplete(editorEl);
    let savedRange = null;
    const trackedButtons = [];
    const trackedSwatches = [];
    let linkBtn = null;

    const actions = [
      { label: 'B', title: 'Bold (Ctrl+B)', cmd: 'bold', cls: 'fmt-bold', trackState: true },
      { label: 'I', title: 'Italic (Ctrl+I)', cmd: 'italic', cls: 'fmt-italic', trackState: true },
      { label: 'U', title: 'Underline (Ctrl+U)', cmd: 'underline', cls: 'fmt-underline', trackState: true },
      { label: 'S', title: 'Strikethrough', cmd: 'strikeThrough', cls: 'fmt-strike', trackState: true },
      { type: 'sep' },
      { label: '• List', title: 'Bullet list', cmd: 'insertUnorderedList', trackState: true },
      { label: '1. List', title: 'Numbered list', cmd: 'insertOrderedList', trackState: true },
      { label: '☑ Task', title: 'Interactive checklist', custom: 'checklist' },
      { label: '⇥ Indent', title: 'Indent bullet / list (Tab)', cmd: 'indent' },
      { label: '⇤ Outdent', title: 'Outdent bullet / list (Shift+Tab)', cmd: 'outdent' },
      { type: 'sep' },
      { label: '❝ Quote', title: 'Quote block', custom: 'blockquote' },
      { label: '</> Code', title: 'Inline code', custom: 'code' },
      { label: '{ } Block', title: 'Code block', custom: 'codeblock' },
      { label: '🔗 Link', title: 'Insert hyperlink', custom: 'link' },
      { label: 'Tx', title: 'Clear formatting', cmd: 'removeFormat' },
    ];

    const findAncestorInEditor = (tagNames) => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return null;
      let node = sel.anchorNode;
      while (node && node !== editorEl) {
        if (
          node.nodeType === Node.ELEMENT_NODE &&
          tagNames.includes(node.tagName.toLowerCase())
        ) {
          return node;
        }
        node = node.parentNode;
      }
      return null;
    };

    const customTracked = {};

    const updateToolbarState = () => {
      const sel = window.getSelection();
      const focused =
        document.activeElement === editorEl ||
        (sel && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode));

      for (const entry of trackedButtons) {
        let isActive = false;
        if (focused) {
          try {
            isActive = Boolean(document.queryCommandState(entry.cmd));
          } catch {
            isActive = false;
          }
        }
        entry.btn.classList.toggle('active', isActive);
        entry.btn.setAttribute('aria-pressed', String(isActive));
      }

      if (linkBtn) {
        const inLink = focused && isSelectionInAnchor(editorEl);
        linkBtn.classList.toggle('active', inLink);
        linkBtn.setAttribute('aria-pressed', String(inLink));
      }
      if (customTracked.checklist) {
        const ul = focused ? findAncestorInEditor(['ul']) : null;
        const active = Boolean(ul && ul.getAttribute('data-checklist') === 'true');
        customTracked.checklist.classList.toggle('active', active);
        customTracked.checklist.setAttribute('aria-pressed', String(active));
      }
      if (customTracked.blockquote) {
        const active = focused && Boolean(findAncestorInEditor(['blockquote']));
        customTracked.blockquote.classList.toggle('active', active);
        customTracked.blockquote.setAttribute('aria-pressed', String(active));
      }
      if (customTracked.codeblock) {
        const active = focused && Boolean(findAncestorInEditor(['pre']));
        customTracked.codeblock.classList.toggle('active', active);
        customTracked.codeblock.setAttribute('aria-pressed', String(active));
      }
      if (customTracked.code) {
        const preEl = focused ? findAncestorInEditor(['pre']) : null;
        const codeEl = focused ? findAncestorInEditor(['code']) : null;
        const active = Boolean(codeEl && !preEl);
        customTracked.code.classList.toggle('active', active);
        customTracked.code.setAttribute('aria-pressed', String(active));
      }

      let activeColorHex = null;
      if (focused) {
        try {
          activeColorHex = colorValueToHex(document.queryCommandValue('foreColor'));
        } catch {
          activeColorHex = null;
        }
      }
      for (const sw of trackedSwatches) {
        const isMatch = Boolean(activeColorHex && activeColorHex === sw.hex);
        sw.btn.classList.toggle('active', isMatch);
        sw.btn.setAttribute('aria-pressed', String(isMatch));
      }
    };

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
      btn.setAttribute('aria-pressed', 'false');

      if (item.trackState) {
        trackedButtons.push({ cmd: item.cmd, btn });
      }
      if (item.custom === 'link') {
        linkBtn = btn;
      } else if (item.custom && ['checklist', 'blockquote', 'code', 'codeblock'].includes(item.custom)) {
        customTracked[item.custom] = btn;
      }

      btn.addEventListener('mousedown', async (e) => {
        e.preventDefault();
        if (item.custom === 'checklist') {
          editorEl.focus();
          const sel = window.getSelection();
          const currentUl = findAncestorInEditor(['ul']);
          if (currentUl) {
            const isCheck = currentUl.getAttribute('data-checklist') === 'true';
            if (isCheck) {
              currentUl.removeAttribute('data-checklist');
              currentUl.querySelectorAll(':scope > li').forEach((li) => li.removeAttribute('data-checked'));
            } else {
              currentUl.setAttribute('data-checklist', 'true');
              currentUl.querySelectorAll(':scope > li').forEach((li) => {
                if (!li.getAttribute('data-checked')) li.setAttribute('data-checked', 'false');
              });
            }
          } else {
            const ul = document.createElement('ul');
            ul.setAttribute('data-checklist', 'true');
            const li = document.createElement('li');
            li.setAttribute('data-checked', 'false');
            const selectedText = sel && !sel.isCollapsed ? sel.toString().trim() : '';
            li.textContent = selectedText || 'Task item';
            ul.appendChild(li);

            if (sel && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode)) {
              const range = sel.getRangeAt(0);
              range.deleteContents();
              range.insertNode(ul);
            } else {
              editorEl.appendChild(ul);
            }
            if (sel) {
              const r = document.createRange();
              r.selectNodeContents(li);
              if (selectedText) r.collapse(false);
              sel.removeAllRanges();
              sel.addRange(r);
            }
          }
          updateToolbarState();
          return;
        }

        if (item.custom === 'blockquote') {
          editorEl.focus();
          const inQuote = Boolean(findAncestorInEditor(['blockquote']));
          document.execCommand('formatBlock', false, inQuote ? 'p' : 'blockquote');
          updateToolbarState();
          return;
        }

        if (item.custom === 'code') {
          editorEl.focus();
          const sel = window.getSelection();
          const existingCode = findAncestorInEditor(['code']);
          const existingPre = findAncestorInEditor(['pre']);
          if (existingCode && !existingPre) {
            const textNode = document.createTextNode(existingCode.textContent || '');
            existingCode.parentNode?.replaceChild(textNode, existingCode);
            if (sel) {
              const r = document.createRange();
              r.setStartAfter(textNode);
              r.collapse(true);
              sel.removeAllRanges();
              sel.addRange(r);
            }
          } else {
            const codeEl = document.createElement('code');
            const selectedText = sel && !sel.isCollapsed ? sel.toString() : '';
            codeEl.textContent = selectedText || 'code';
            if (sel && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode)) {
              const range = sel.getRangeAt(0);
              range.deleteContents();
              range.insertNode(codeEl);
              const r = document.createRange();
              r.selectNodeContents(codeEl);
              if (selectedText) r.collapse(false);
              sel.removeAllRanges();
              sel.addRange(r);
            } else {
              editorEl.appendChild(codeEl);
            }
          }
          updateToolbarState();
          return;
        }

        if (item.custom === 'codeblock') {
          editorEl.focus();
          const sel = window.getSelection();
          const existingPre = findAncestorInEditor(['pre']);
          if (existingPre) {
            const p = document.createElement('p');
            p.textContent = existingPre.textContent || '';
            existingPre.parentNode?.replaceChild(p, existingPre);
            if (sel) {
              const r = document.createRange();
              r.selectNodeContents(p);
              r.collapse(false);
              sel.removeAllRanges();
              sel.addRange(r);
            }
          } else {
            const preEl = document.createElement('pre');
            const codeEl = document.createElement('code');
            const selectedText = sel && !sel.isCollapsed ? sel.toString() : '';
            codeEl.textContent = selectedText || 'code here';
            preEl.appendChild(codeEl);
            if (sel && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode)) {
              const range = sel.getRangeAt(0);
              range.deleteContents();
              range.insertNode(preEl);
              const r = document.createRange();
              r.selectNodeContents(codeEl);
              if (selectedText) r.collapse(false);
              sel.removeAllRanges();
              sel.addRange(r);
            } else {
              editorEl.appendChild(preEl);
            }
          }
          updateToolbarState();
          return;
        }

        if (item.custom === 'link') {
          savedRange = saveSelection(editorEl);
          const hasSelection = Boolean(savedRange && !savedRange.collapsed);
          const linkResult = await showLinkModal(!hasSelection);
          if (!linkResult) return;
          const safeUrl = sanitizeHref(linkResult.url);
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
            anchor.textContent = linkResult.text || safeUrl;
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
          updateToolbarState();
          return;
        }
        editorEl.focus();
        document.execCommand(item.cmd, false);
        updateToolbarState();
      });
      toolbarEl.appendChild(btn);
    }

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
      swBtn.setAttribute('aria-pressed', 'false');
      trackedSwatches.push({ hex: swatch.value.toLowerCase(), btn: swBtn });
      swBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        editorEl.focus();
        document.execCommand('styleWithCSS', false, 'true');
        document.execCommand('foreColor', false, swatch.value);
        updateToolbarState();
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
      updateToolbarState();
    });

    customColorLabel.appendChild(customColorInput);
    colorWrap.appendChild(customColorLabel);
    toolbarEl.appendChild(colorWrap);

    editorEl.addEventListener('mousedown', (e) => {
      const li = e.target?.closest?.('ul[data-checklist="true"] > li');
      if (li && editorEl.contains(li)) {
        const rect = li.getBoundingClientRect();
        if (e.clientX <= rect.left + 26) {
          e.preventDefault();
          const next = li.getAttribute('data-checked') === 'true' ? 'false' : 'true';
          li.setAttribute('data-checked', next);
        }
      }
    });

    editorEl.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        document.execCommand(e.shiftKey ? 'outdent' : 'indent', false);
        updateToolbarState();
      } else if (e.key === 'Enter') {
        // Ensure new checklist <li> defaults cleanly to unchecked after browser inserts it
        setTimeout(() => {
          editorEl.querySelectorAll('ul[data-checklist="true"] > li:not([data-checked])').forEach((li) => {
            li.setAttribute('data-checked', 'false');
          });
        }, 0);
      }
    });

    for (const evt of ['keyup', 'mouseup', 'focus', 'input', 'blur']) {
      editorEl.addEventListener(evt, updateToolbarState);
    }

    const onSelectionChange = () => {
      if (!document.body.contains(toolbarEl)) {
        document.removeEventListener('selectionchange', onSelectionChange);
        return;
      }
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode)) {
        updateToolbarState();
      }
    };
    document.addEventListener('selectionchange', onSelectionChange);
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

  function setComposerPinned(pinned) {
    state.composerPinned = Boolean(pinned);
    els.notePinToggle.classList.toggle('active', state.composerPinned);
    els.notePinToggle.setAttribute('aria-pressed', String(state.composerPinned));
    els.notePinLabel.textContent = state.composerPinned ? 'Pinned to top' : 'Pin to top';
  }

  const WORKSPACE_THEMES = [
    { id: 'midnight', name: 'Midnight Discord', bg: '#0e1017', accent: '#5865f2' },
    { id: 'amoled', name: 'Pitch AMOLED', bg: '#000000', accent: '#5865f2' },
    { id: 'sakura', name: 'Sakura Dusk', bg: '#151019', accent: '#ec6b9f' },
    { id: 'emerald', name: 'Emerald Slate', bg: '#0b1311', accent: '#3ecf8e' },
    { id: 'ember', name: 'Sunset Ember', bg: '#15100e', accent: '#ff7a59' },
    { id: 'solar', name: 'Solar Light', bg: '#f1f4fa', accent: '#4f5de8' },
  ];

  function applyThemeFromStorage() {
    const themeId = localStorage.getItem('cordnotes_theme') || 'midnight';
    const themeObj = WORKSPACE_THEMES.find((t) => t.id === themeId) || WORKSPACE_THEMES[0];
    if (themeObj.id === 'midnight') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', themeObj.id);
    }

    const customAccent = localStorage.getItem('cordnotes_accent');
    if (customAccent && /^#[0-9a-fA-F]{6}$/.test(customAccent)) {
      document.documentElement.style.setProperty('--accent', customAccent);
      document.documentElement.style.setProperty('--accent-hover', customAccent);
      if (els.customAccentInput) els.customAccentInput.value = customAccent;
    } else {
      document.documentElement.style.removeProperty('--accent');
      document.documentElement.style.removeProperty('--accent-hover');
      if (els.customAccentInput) els.customAccentInput.value = themeObj.accent;
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', themeObj.bg);
  }
  applyThemeFromStorage();

  // Pretty in-theme custom select dropdown enhancer
  const prettySelectRegistry = new WeakMap();
  const prettyMenuState = {
    el: null,
    activeSelect: null,
    activeTrigger: null,
  };

  function closePrettySelectMenu() {
    if (prettyMenuState.el) {
      prettyMenuState.el.classList.add('hidden');
      prettyMenuState.el.replaceChildren();
    }
    if (prettyMenuState.activeTrigger) {
      prettyMenuState.activeTrigger.classList.remove('open');
      prettyMenuState.activeTrigger.setAttribute('aria-expanded', 'false');
    }
    prettyMenuState.activeSelect = null;
    prettyMenuState.activeTrigger = null;
  }

  function ensurePrettySelectMenu() {
    if (prettyMenuState.el) return prettyMenuState.el;
    const menu = document.createElement('div');
    menu.className = 'pretty-select-menu hidden';
    menu.setAttribute('role', 'listbox');
    document.body.appendChild(menu);
    prettyMenuState.el = menu;
    document.addEventListener('mousedown', (e) => {
      if (!prettyMenuState.el || prettyMenuState.el.classList.contains('hidden')) return;
      if (
        prettyMenuState.el.contains(e.target) ||
        prettyMenuState.activeTrigger?.contains(e.target)
      ) {
        return;
      }
      closePrettySelectMenu();
    });
    window.addEventListener('resize', closePrettySelectMenu);
    return menu;
  }

  function syncPrettySelect(selectEl) {
    if (!selectEl) return;
    let ctrl = prettySelectRegistry.get(selectEl);
    if (!ctrl) {
      selectEl.classList.add('pretty-select-native-hidden');
      const wrap = document.createElement('div');
      wrap.className = 'pretty-select-wrap';

      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'pretty-select-trigger';
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');

      const main = document.createElement('span');
      main.className = 'pretty-select-trigger-main';
      const dot = document.createElement('span');
      dot.className = 'color-dot hidden';
      const label = document.createElement('span');
      label.className = 'pretty-select-trigger-label';
      main.append(dot, label);

      const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      chevron.setAttribute('class', 'pretty-select-chevron');
      chevron.setAttribute('width', '13');
      chevron.setAttribute('height', '13');
      chevron.setAttribute('viewBox', '0 0 24 24');
      chevron.setAttribute('fill', 'none');
      chevron.setAttribute('stroke', 'currentColor');
      chevron.setAttribute('stroke-width', '2.4');
      chevron.setAttribute('stroke-linecap', 'round');
      chevron.setAttribute('stroke-linejoin', 'round');
      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      poly.setAttribute('points', '6 9 12 15 18 9');
      chevron.appendChild(poly);

      trigger.append(main, chevron);
      wrap.appendChild(trigger);
      selectEl.insertAdjacentElement('afterend', wrap);

      const refreshLabel = () => {
        const selectedOpt =
          selectEl.selectedOptions?.[0] ||
          Array.from(selectEl.options).find((o) => o.value === selectEl.value) ||
          selectEl.options[0];
        label.textContent = selectedOpt ? selectedOpt.textContent : 'Select...';
        const dotColor = selectedOpt?.dataset?.dotColor;
        if (dotColor) {
          dot.style.backgroundColor = dotColor;
          dot.classList.remove('hidden');
        } else {
          dot.classList.add('hidden');
        }
      };

      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (prettyMenuState.activeSelect === selectEl) {
          closePrettySelectMenu();
          return;
        }
        const menu = ensurePrettySelectMenu();
        closePrettySelectMenu();
        menu.replaceChildren();

        const options = Array.from(selectEl.options);
        for (const opt of options) {
          const optBtn = document.createElement('button');
          optBtn.type = 'button';
          const isSelected = opt.value === selectEl.value;
          optBtn.className = 'pretty-select-option' + (isSelected ? ' selected' : '');
          optBtn.setAttribute('role', 'option');
          optBtn.setAttribute('aria-selected', String(isSelected));

          const left = document.createElement('span');
          left.className = 'pretty-select-opt-left';
          if (opt.dataset.dotColor) {
            const optDot = document.createElement('span');
            optDot.className = 'color-dot';
            optDot.style.backgroundColor = opt.dataset.dotColor;
            left.appendChild(optDot);
          }
          const txt = document.createElement('span');
          txt.textContent = opt.textContent;
          left.appendChild(txt);
          optBtn.appendChild(left);

          if (isSelected) {
            const chk = document.createElement('span');
            chk.className = 'pretty-select-check';
            chk.textContent = '✓';
            optBtn.appendChild(chk);
          }

          optBtn.addEventListener('click', () => {
            selectEl.value = opt.value;
            refreshLabel();
            closePrettySelectMenu();
            selectEl.dispatchEvent(new Event('change', { bubbles: true }));
          });

          menu.appendChild(optBtn);
        }

        const rect = trigger.getBoundingClientRect();
        menu.classList.remove('hidden');
        const width = Math.max(rect.width, 175);
        const menuHeight = Math.min(menu.scrollHeight || 220, 260);
        const left = Math.max(10, Math.min(rect.left, window.innerWidth - width - 10));
        const fitsBelow = rect.bottom + menuHeight + 10 <= window.innerHeight;
        const top = fitsBelow
          ? rect.bottom + 5
          : Math.max(10, rect.top - menuHeight - 5);

        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;
        menu.style.minWidth = `${width}px`;

        trigger.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
        prettyMenuState.activeSelect = selectEl;
        prettyMenuState.activeTrigger = trigger;
      });

      selectEl.addEventListener('change', refreshLabel);
      ctrl = { wrap, trigger, refreshLabel };
      prettySelectRegistry.set(selectEl, ctrl);
    }
    ctrl.refreshLabel();
  }

  function populateCategorySelect(selectEl, selectedValue = '') {
    const prev = selectedValue;
    selectEl.replaceChildren();

    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = 'No Category';
    selectEl.appendChild(noneOpt);

    let matched = false;
    for (const cat of state.categories) {
      const opt = document.createElement('option');
      opt.value = cat.name;
      opt.textContent = cat.name;
      if (cat.color) opt.dataset.dotColor = cat.color;
      if (prev && cat.name.toLowerCase() === prev.toLowerCase()) {
        opt.selected = true;
        matched = true;
      }
      selectEl.appendChild(opt);
    }

    if (prev && !matched) {
      const legacyOpt = document.createElement('option');
      legacyOpt.value = prev;
      legacyOpt.textContent = prev;
      legacyOpt.selected = true;
      selectEl.appendChild(legacyOpt);
    }
    syncPrettySelect(selectEl);
  }

  function updateComposerCategoryDot() {
    const color = getCategoryColor(els.noteCategorySelect.value);
    if (color) {
      els.composerCategoryDot.style.backgroundColor = color;
      els.composerCategoryDot.classList.remove('hidden');
    } else {
      els.composerCategoryDot.classList.add('hidden');
    }
    syncPrettySelect(els.noteCategorySelect);
  }

  function populateDetailFolderSelect(selectedFolderId) {
    els.detailFolderSelect.replaceChildren();

    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = 'No Folder';
    els.detailFolderSelect.appendChild(noneOpt);

    let selectedColor = null;
    for (const folder of state.folders) {
      const opt = document.createElement('option');
      opt.value = String(folder.id);
      opt.textContent = folder.name;
      if (folder.color) opt.dataset.dotColor = folder.color;
      if (selectedFolderId !== null && selectedFolderId === folder.id) {
        opt.selected = true;
        selectedColor = folder.color;
      }
      els.detailFolderSelect.appendChild(opt);
    }

    if (selectedColor) {
      els.detailFolderDot.style.backgroundColor = selectedColor;
      els.detailFolderDot.classList.remove('hidden');
    } else {
      els.detailFolderDot.classList.add('hidden');
    }
    syncPrettySelect(els.detailFolderSelect);
  }

  function showRedirectScreen({ title, subtitle, fallbackHref = null, fallbackLabel = null }) {
    els.authView.classList.add('hidden');
    els.appView.classList.add('hidden');
    els.redirectTitle.textContent = title;
    els.redirectSubtitle.textContent = subtitle;
    if (fallbackHref) {
      els.redirectFallbackLink.href = fallbackHref;
      els.redirectFallbackLink.textContent = fallbackLabel || 'Continue →';
      els.redirectFallbackLink.classList.remove('hidden');
    } else {
      els.redirectFallbackLink.classList.add('hidden');
    }
    els.redirectView.classList.remove('hidden');
  }

  function hideRedirectScreen() {
    els.redirectView.classList.add('hidden');
  }

  function renderAuthView(meData) {
    hideRedirectScreen();
    els.authView.classList.remove('hidden');
    els.appView.classList.add('hidden');

    const params = new URLSearchParams(window.location.search);
    const authError = params.get('auth_error');
    const attemptedLogin = params.get('attempted_login');
    const authInfo = params.get('auth_info');

    if (authError) {
      const errorMessages = {
        github_not_configured: 'GitHub OAuth is not configured yet.',
        invalid_state: 'Sign-in verification failed (state mismatch). Please try again.',
        access_denied: 'GitHub sign-in was cancelled.',
        token_exchange_failed: 'Could not exchange GitHub OAuth code. Check your Client ID & Secret.',
        not_whitelisted: attemptedLogin
          ? `Access denied: @${attemptedLogin} is not on the whitelist for this app.`
          : 'Access denied: your GitHub account is not on the whitelist for this app.',
      };
      els.authErrorBanner.textContent = errorMessages[authError] || `GitHub sign-in error: ${authError}`;
      els.authErrorBanner.classList.remove('hidden');
    } else {
      els.authErrorBanner.classList.add('hidden');
    }

    if (authInfo === 'signed_out') {
      els.authInfoBanner.textContent = 'You have been signed out cleanly.';
      els.authInfoBanner.classList.remove('hidden');
    } else {
      els.authInfoBanner.classList.add('hidden');
    }

    const cfg = meData.config || {};
    els.githubLoginBtn.classList.toggle('hidden', !cfg.githubOAuthConfigured);
    els.demoLoginBtn.classList.toggle('hidden', !cfg.demoLoginEnabled);
  }

  function renderAppView() {
    hideRedirectScreen();
    els.authView.classList.add('hidden');
    els.appView.classList.remove('hidden');

    const user = state.me.user;
    els.ghLogin.textContent = `@${user.login}`;
    els.ghAvatar.src = user.avatarUrl || 'https://avatars.githubusercontent.com/u/9919?v=4';
    els.ghAvatar.alt = user.login;

    const lookupConfigured = Boolean(state.me.config?.discordLookupConfigured);
    els.refreshDiscordBtn.classList.toggle('hidden', !lookupConfigured);
    els.openRosterBtn.classList.toggle('hidden', !state.me.discordConnection);
    els.openAdminBtn.classList.toggle('hidden', !state.me.config?.canManageWhitelist);
    applySidebarDensity();
  }

  function applySidebarDensity() {
    els.targetsList.classList.toggle('compact', state.compactSidebar);
    els.sidebarDensityToggle.classList.toggle('active', state.compactSidebar);
    els.sidebarDensityToggle.setAttribute('aria-pressed', String(state.compactSidebar));
  }

  function renderFolderFilters() {
    els.folderFilters.replaceChildren();

    const makePill = (key, label, color = null, count = null) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'folder-filter-btn' + (state.activeFolder === key ? ' active' : '');
      if (color) {
        const dot = document.createElement('span');
        dot.className = 'color-dot';
        dot.style.backgroundColor = color;
        btn.appendChild(dot);
      }
      const txt = document.createElement('span');
      txt.textContent = count !== null ? `${label} (${count})` : label;
      btn.appendChild(txt);
      btn.addEventListener('click', () => {
        state.activeFolder = state.activeFolder === key && key !== 'ALL' ? 'ALL' : key;
        loadTargets();
      });
      els.folderFilters.appendChild(btn);
    };

    makePill('ALL', 'All Users');

    for (const folder of state.folders) {
      makePill(String(folder.id), folder.name, folder.color, folder.targetCount ?? 0);
    }

    if (state.folders.length > 0) {
      makePill('NONE', 'Unfiled');
    }
  }

  function renderTargetsList() {
    els.targetsList.replaceChildren();
    els.targetsCount.textContent = `${state.targets.length} ${state.targets.length === 1 ? 'user' : 'users'}`;
    renderFolderFilters();

    if (state.targets.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'sidebar-meta';
      empty.textContent = state.searchQuery || state.activeFolder !== 'ALL'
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

      if (target.folderName) {
        const folderChip = document.createElement('span');
        folderChip.className = 'target-folder-chip';
        const dot = document.createElement('span');
        dot.className = 'color-dot';
        dot.style.backgroundColor = target.folderColor || '#5865f2';
        const label = document.createElement('span');
        label.textContent = target.folderName;
        folderChip.append(dot, label);
        body.appendChild(folderChip);
      }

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

    els.detailMutualGuilds.replaceChildren();
    els.detailMutualGuilds.classList.add('hidden');
    if (state.me?.discordConnection && state.me?.config?.discordLookupConfigured) {
      loadMutualGuilds(t.id);
    }

    els.detailAliasInput.value = t.alias || '';
    els.detailPronounsInput.value = t.discordPronouns || '';

    renderProfileHistory(state.selectedTargetHistory);
    populateDetailFolderSelect(t.folderId ?? null);
    populateCategorySelect(els.noteCategorySelect, els.noteCategorySelect.value);
    updateComposerCategoryDot();
    renderNotesList();
  }

  function renderProfileHistory(history) {
    els.profileHistoryList.replaceChildren();
    if (!history || history.length === 0) {
      els.profileHistoryDetails.classList.add('hidden');
      els.profileHistoryDetails.open = false;
      return;
    }

    els.profileHistoryDetails.classList.remove('hidden');
    els.profileHistorySummary.textContent = `Profile Change History (${history.length})`;

    for (const entry of history) {
      const row = document.createElement('div');
      row.className = 'history-row';

      const body = document.createElement('div');
      body.className = 'history-body';

      if (entry.field === 'username') {
        const label = document.createElement('span');
        label.className = 'history-label';
        label.textContent = 'Username: ';
        const change = document.createElement('span');
        change.textContent = `${entry.oldValue ? '@' + entry.oldValue : 'none'} → ${entry.newValue ? '@' + entry.newValue : 'none'}`;
        body.append(label, change);
      } else if (entry.field === 'global_name') {
        const label = document.createElement('span');
        label.className = 'history-label';
        label.textContent = 'Display Name: ';
        const change = document.createElement('span');
        change.textContent = `${entry.oldValue || 'none'} → ${entry.newValue || 'none'}`;
        body.append(label, change);
      } else if (entry.field === 'avatar') {
        const label = document.createElement('span');
        label.className = 'history-label';
        label.textContent = 'Avatar changed';
        body.appendChild(label);
        if (entry.oldValue || entry.newValue) {
          const thumbs = document.createElement('span');
          thumbs.className = 'history-avatars';
          if (entry.oldValue) {
            const oldImg = document.createElement('img');
            oldImg.src = entry.oldValue;
            oldImg.alt = 'Previous avatar';
            oldImg.referrerPolicy = 'no-referrer';
            thumbs.appendChild(oldImg);
          } else {
            const none = document.createElement('span');
            none.textContent = 'default';
            thumbs.appendChild(none);
          }
          const arrow = document.createElement('span');
          arrow.textContent = '→';
          thumbs.appendChild(arrow);
          if (entry.newValue) {
            const newImg = document.createElement('img');
            newImg.src = entry.newValue;
            newImg.alt = 'New avatar';
            newImg.referrerPolicy = 'no-referrer';
            thumbs.appendChild(newImg);
          } else {
            const none = document.createElement('span');
            none.textContent = 'default';
            thumbs.appendChild(none);
          }
          body.appendChild(thumbs);
        }
      } else if (entry.field === 'banner') {
        const label = document.createElement('span');
        label.className = 'history-label';
        label.textContent = entry.newValue
          ? entry.oldValue
            ? 'Banner changed'
            : 'Banner added'
          : 'Banner removed';
        body.appendChild(label);
      }

      const time = document.createElement('span');
      time.className = 'history-time';
      time.textContent = formatDate(entry.changedAt);

      row.append(body, time);
      els.profileHistoryList.appendChild(row);
    }
  }

  function decorateCrossUserLinks(containerEl) {
    if (!containerEl) return;
    const byId = new Map();
    const byUsername = new Map();
    for (const t of state.targets) {
      byId.set(t.discordUserId, t);
      if (t.discordUsername) {
        byUsername.set(t.discordUsername.toLowerCase(), t);
      }
    }

    const walker = document.createTreeWalker(containerEl, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let current = walker.nextNode();
    while (current) {
      const parentTag = current.parentElement?.tagName;
      if (
        parentTag !== 'A' &&
        parentTag !== 'BUTTON' &&
        parentTag !== 'CODE' &&
        parentTag !== 'PRE'
      ) {
        textNodes.push(current);
      }
      current = walker.nextNode();
    }

    const tokenRegex = /<@!?(\d{17,20})>|\b(\d{17,20})\b|@([a-zA-Z0-9_.]{2,32})/g;

    for (const node of textNodes) {
      const text = node.nodeValue || '';
      tokenRegex.lastIndex = 0;
      let match = tokenRegex.exec(text);
      if (!match) continue;

      const frag = document.createDocumentFragment();
      let lastIndex = 0;
      let replacedAny = false;

      while (match) {
        const matchStart = match.index;
        const fullMatch = match[0];
        const mentionId = match[1] || match[2] || null;
        const username = match[3] || null;

        let linkTarget = null;
        let labelText = fullMatch;
        let untrackedId = null;

        if (mentionId) {
          linkTarget = byId.get(mentionId) || null;
          if (linkTarget) {
            labelText = `@${targetDisplayName(linkTarget)}`;
          } else {
            untrackedId = mentionId;
            labelText = fullMatch;
          }
        } else if (username) {
          linkTarget = byUsername.get(username.toLowerCase()) || null;
          if (linkTarget) {
            labelText = `@${username}`;
          }
        }

        if (linkTarget || untrackedId) {
          if (matchStart > lastIndex) {
            frag.appendChild(document.createTextNode(text.slice(lastIndex, matchStart)));
          }
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'cross-user-link' + (untrackedId ? ' untracked' : '');
          btn.textContent = labelText;
          btn.dataset.rawToken = fullMatch;
          if (linkTarget) {
            btn.title = `Open ${targetDisplayName(linkTarget)} (${linkTarget.discordUserId})`;
            const targetId = linkTarget.id;
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              selectTarget(targetId);
            });
          } else {
            btn.title = `Look up Discord User ID ${untrackedId}`;
            const rawId = untrackedId;
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              addOrOpenDiscordUser(rawId).catch((err) => showToast(err.message, true));
            });
          }
          frag.appendChild(btn);
          lastIndex = matchStart + fullMatch.length;
          replacedAny = true;
        }

        match = tokenRegex.exec(text);
      }

      if (replacedAny) {
        if (lastIndex < text.length) {
          frag.appendChild(document.createTextNode(text.slice(lastIndex)));
        }
        node.parentNode?.replaceChild(frag, node);
      }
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

    const pills = [{ key: 'ALL', label: `Active (${activeNotes.length})`, color: null }];
    if (pinnedCount > 0) {
      pills.push({ key: 'PINNED', label: `★ Pinned (${pinnedCount})`, color: '#f0b232' });
    }
    const sortedCats = Array.from(categoryCounts.keys()).sort((a, b) => a.localeCompare(b));
    for (const cat of sortedCats) {
      pills.push({
        key: `CAT:${cat}`,
        label: `${cat} (${categoryCounts.get(cat)})`,
        color: getCategoryColor(cat),
      });
    }
    if (sortedCats.length > 0 && uncategorizedCount > 0) {
      pills.push({ key: 'UNCATEGORIZED', label: `Uncategorized (${uncategorizedCount})`, color: null });
    }
    if (archivedNotes.length > 0 || state.noteCategoryFilter === 'ARCHIVED') {
      pills.push({ key: 'ARCHIVED', label: `Archived (${archivedNotes.length})`, color: null });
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
      if (pill.color) {
        const dot = document.createElement('span');
        dot.className = 'color-dot';
        dot.style.backgroundColor = pill.color;
        btn.appendChild(dot);
      }
      const txt = document.createElement('span');
      txt.textContent = pill.label;
      btn.appendChild(txt);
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

      const catDot = document.createElement('span');
      catDot.className = 'color-dot';

      const catSelect = document.createElement('select');
      catSelect.className = 'category-select';
      populateCategorySelect(catSelect, note.category || '');

      const syncEditCatDot = () => {
        const c = getCategoryColor(catSelect.value);
        if (c) {
          catDot.style.backgroundColor = c;
          catDot.classList.remove('hidden');
        } else {
          catDot.classList.add('hidden');
        }
      };
      syncEditCatDot();
      catSelect.addEventListener('change', syncEditCatDot);

      catRow.append(catDot, catSelect);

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

      const editAttachWrap = document.createElement('div');
      editAttachWrap.className = 'edit-attach-row';
      const editAttachLabel = document.createElement('label');
      editAttachLabel.className = 'attach-file-btn';
      editAttachLabel.textContent = '📎 Upload Files';
      const editFileInput = document.createElement('input');
      editFileInput.type = 'file';
      editFileInput.multiple = true;
      editFileInput.className = 'hidden-file-input';
      editFileInput.addEventListener('change', async () => {
        const files = Array.from(editFileInput.files || []);
        editFileInput.value = '';
        if (files.length === 0) return;
        try {
          await uploadNoteFiles(note.id, files);
          await selectTarget(state.selectedTarget.id);
          showToast(`Uploaded ${files.length} file${files.length === 1 ? '' : 's'}`);
        } catch (err) {
          showToast(err.message, true);
        }
      });
      editAttachLabel.appendChild(editFileInput);
      editAttachWrap.appendChild(editAttachLabel);

      const existingAttEl = renderNoteAttachments(note, true);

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
          category: catSelect.value,
        });
      });

      editEditor.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          saveBtn.click();
        }
      });

      attachPasteAndDrop(card, editEditor, async (droppedFiles) => {
        try {
          await uploadNoteFiles(note.id, droppedFiles);
          await selectTarget(state.selectedTarget.id);
          showToast(`Uploaded ${droppedFiles.length} file${droppedFiles.length === 1 ? '' : 's'}`);
        } catch (err) {
          showToast(err.message, true);
        }
      });

      actions.append(cancelBtn, saveBtn);
      footer.append(meta, actions);
      card.append(catRow, editToolbar, editEditor, editAttachWrap);
      if (existingAttEl) card.appendChild(existingAttEl);
      card.appendChild(footer);
      return card;
    }

    if (note.category || note.archived) {
      const topRow = document.createElement('div');
      topRow.className = 'note-card-top';
      if (note.category) {
        const catColor = getCategoryColor(note.category);
        const catBadge = document.createElement('button');
        catBadge.type = 'button';
        catBadge.className = 'note-category-badge';
        if (catColor) {
          applyTintedBadgeStyle(catBadge, catColor);
          const dot = document.createElement('span');
          dot.className = 'color-dot';
          dot.style.backgroundColor = catColor;
          catBadge.appendChild(dot);
        }
        const label = document.createElement('span');
        label.textContent = note.category;
        catBadge.appendChild(label);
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
    decorateCrossUserLinks(content);
    wireChecklistInteractions(content, note);
    const expandBtn = applyCollapsibleNote(content, note);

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

    if ((note.revisionCount || 0) > 0) {
      const revBtn = document.createElement('button');
      revBtn.type = 'button';
      revBtn.className = 'btn btn-ghost btn-xs';
      revBtn.textContent = `History (${note.revisionCount})`;
      revBtn.title = 'View previous edits & restore';
      revBtn.addEventListener('click', () =>
        openRevisionsModal(note).catch((err) => showToast(err.message, true)),
      );
      actions.appendChild(revBtn);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger btn-xs';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => deleteNote(note.id));

    actions.appendChild(delBtn);
    footer.append(meta, actions);
    card.appendChild(content);
    if (expandBtn) card.appendChild(expandBtn);
    const attEl = renderNoteAttachments(note, false);
    if (attEl) card.appendChild(attEl);
    card.appendChild(footer);
    return card;
  }

  function serializeCleanRenderedHtml(containerEl) {
    const clone = containerEl.cloneNode(true);
    clone.querySelectorAll('.checklist-box-btn').forEach((btn) => btn.remove());
    clone.querySelectorAll('.cross-user-link').forEach((btn) => {
      const raw = btn.dataset.rawToken || btn.textContent || '';
      btn.replaceWith(document.createTextNode(raw));
    });
    return sanitizeHtmlClient(clone.innerHTML);
  }

  function wireChecklistInteractions(containerEl, note) {
    const items = containerEl.querySelectorAll('ul[data-checklist="true"] > li');
    if (items.length === 0) return;

    items.forEach((li) => {
      const checked = li.getAttribute('data-checked') === 'true';
      li.setAttribute('data-checked', checked ? 'true' : 'false');

      const box = document.createElement('button');
      box.type = 'button';
      box.className = 'checklist-box-btn' + (checked ? ' checked' : '');
      box.setAttribute('aria-label', checked ? 'Mark item incomplete' : 'Mark item complete');
      box.setAttribute('aria-pressed', String(checked));
      box.textContent = checked ? '✓' : '';

      box.addEventListener('click', async (e) => {
        e.stopPropagation();
        const isNowChecked = li.getAttribute('data-checked') !== 'true';
        li.setAttribute('data-checked', isNowChecked ? 'true' : 'false');
        box.classList.toggle('checked', isNowChecked);
        box.setAttribute('aria-pressed', String(isNowChecked));
        box.setAttribute('aria-label', isNowChecked ? 'Mark item incomplete' : 'Mark item complete');
        box.textContent = isNowChecked ? '✓' : '';

        const updatedHtml = serializeCleanRenderedHtml(containerEl);
        try {
          const res = await api(`/api/notes/${note.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ contentHtml: updatedHtml, skipRevision: true }),
          });
          if (res.note) {
            note.content = res.note.content;
            note.contentHtml = res.note.contentHtml;
            note.updatedAt = res.note.updatedAt;
          }
        } catch (err) {
          showToast(err.message, true);
        }
      });

      li.prepend(box);
    });
  }

  function applyCollapsibleNote(contentEl, note) {
    const text = note.content || '';
    const lineCount = text.split('\n').length;
    const isLong = text.length > 260 || lineCount > 4;
    if (!isLong) return null;

    let expanded = state.expandedNoteIds.has(note.id);
    if (!expanded) {
      contentEl.classList.add('note-content-collapsed');
    }

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'note-expand-btn';
    toggleBtn.textContent = expanded ? 'Show less' : 'Show more';
    toggleBtn.addEventListener('click', () => {
      expanded = !expanded;
      if (expanded) {
        state.expandedNoteIds.add(note.id);
      } else {
        state.expandedNoteIds.delete(note.id);
      }
      contentEl.classList.toggle('note-content-collapsed', !expanded);
      toggleBtn.textContent = expanded ? 'Show less' : 'Show more';
    });
    return toggleBtn;
  }

  async function openRevisionsModal(note) {
    els.revisionsList.replaceChildren();
    const loading = document.createElement('p');
    loading.className = 'settings-empty';
    loading.textContent = 'Loading revision history...';
    els.revisionsList.appendChild(loading);
    els.revisionsModal.classList.remove('hidden');

    const data = await api(`/api/notes/${note.id}/revisions`);
    const revisions = data.revisions || [];
    els.revisionsList.replaceChildren();

    if (revisions.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'settings-empty';
      empty.textContent = 'No previous revisions saved for this note yet.';
      els.revisionsList.appendChild(empty);
      return;
    }

    for (const rev of revisions) {
      const card = document.createElement('div');
      card.className = 'revision-card';

      const header = document.createElement('div');
      header.className = 'revision-header';

      const meta = document.createElement('div');
      meta.className = 'revision-meta';
      const dateSpan = document.createElement('span');
      dateSpan.textContent = `Saved ${formatDate(rev.savedAt)}`;
      meta.appendChild(dateSpan);

      if (rev.category) {
        const badge = document.createElement('span');
        badge.className = 'note-category-badge';
        const col = getCategoryColor(rev.category);
        if (col) applyTintedBadgeStyle(badge, col);
        badge.textContent = rev.category;
        meta.appendChild(badge);
      }

      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'btn btn-secondary btn-xs';
      restoreBtn.textContent = 'Restore Version';
      restoreBtn.addEventListener('click', async () => {
        const ok = await showConfirmModal({
          title: 'Restore Note Revision',
          message: `Restore the version from ${formatDate(rev.savedAt)}? Your current note text will be saved in revision history.`,
          confirmLabel: 'Restore',
          confirmClass: 'btn-primary',
        });
        if (!ok) return;
        try {
          await api(`/api/notes/${note.id}/revisions/${rev.id}/restore`, { method: 'POST' });
          closeRevisionsModal();
          if (state.selectedTarget) {
            await selectTarget(state.selectedTarget.id);
          }
          await loadTargets();
          showToast('Note revision restored');
        } catch (err) {
          showToast(err.message, true);
        }
      });

      header.append(meta, restoreBtn);

      const body = document.createElement('div');
      body.className = 'note-content rich-rendered';
      if (rev.contentHtml) {
        body.innerHTML = sanitizeHtmlClient(rev.contentHtml);
      } else {
        body.textContent = rev.content;
      }

      card.append(header, body);
      els.revisionsList.appendChild(card);
    }
  }

  function closeRevisionsModal() {
    els.revisionsModal.classList.add('hidden');
  }

  function renderNoteAttachments(note, allowDelete) {
    const attachments = note.attachments || [];
    if (attachments.length === 0) return null;

    const list = document.createElement('div');
    list.className = 'attachments-strip';

    for (const att of attachments) {
      const item = document.createElement('div');
      item.className = 'attachment-item' + (att.isImage ? ' is-image' : '');

      if (att.isImage) {
        const previewLink = document.createElement('a');
        previewLink.href = att.url;
        previewLink.target = '_blank';
        previewLink.rel = 'noopener noreferrer';
        previewLink.className = 'attachment-thumb-link';

        const img = document.createElement('img');
        img.src = att.url;
        img.alt = att.filename;
        img.className = 'attachment-thumb';
        img.loading = 'lazy';
        previewLink.appendChild(img);
        item.appendChild(previewLink);
      } else {
        const icon = document.createElement('span');
        icon.className = 'attachment-file-icon';
        icon.textContent = '📄';
        item.appendChild(icon);
      }

      const info = document.createElement('div');
      info.className = 'attachment-meta';

      const name = document.createElement('span');
      name.className = 'attachment-name';
      name.textContent = att.filename;
      name.title = att.filename;

      const size = document.createElement('span');
      size.className = 'attachment-size';
      size.textContent = formatBytes(att.sizeBytes);

      const controls = document.createElement('div');
      controls.className = 'attachment-controls';

      const dl = document.createElement('a');
      dl.href = att.downloadUrl;
      dl.download = att.filename;
      dl.className = 'btn btn-ghost btn-xs';
      dl.textContent = 'Download';
      controls.appendChild(dl);

      if (allowDelete) {
        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'btn btn-danger btn-xs';
        rmBtn.textContent = 'Remove';
        rmBtn.addEventListener('click', async () => {
          const ok = await showConfirmModal({
            title: 'Remove Attachment',
            message: `Remove "${att.filename}" from this note?`,
            confirmLabel: 'Remove',
          });
          if (!ok) return;
          try {
            await api(`/api/attachments/${att.id}`, { method: 'DELETE' });
            await selectTarget(state.selectedTarget.id);
            showToast('Attachment removed');
          } catch (err) {
            showToast(err.message, true);
          }
        });
        controls.appendChild(rmBtn);
      }

      info.append(name, size, controls);
      item.appendChild(info);
      list.appendChild(item);
    }

    return list;
  }

  function renderPendingFiles() {
    els.composerFilesList.replaceChildren();
    if (state.pendingFiles.length === 0) {
      els.composerFilesList.classList.add('hidden');
      return;
    }

    els.composerFilesList.classList.remove('hidden');
    state.pendingFiles.forEach((file, idx) => {
      const item = document.createElement('div');
      item.className = 'attachment-item pending';

      if (file.type && file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
        const img = document.createElement('img');
        img.className = 'attachment-thumb';
        const objectUrl = URL.createObjectURL(file);
        img.src = objectUrl;
        img.alt = file.name;
        img.onload = () => URL.revokeObjectURL(objectUrl);
        item.appendChild(img);
      } else {
        const icon = document.createElement('span');
        icon.className = 'attachment-file-icon';
        icon.textContent = '📄';
        item.appendChild(icon);
      }

      const info = document.createElement('div');
      info.className = 'attachment-meta';

      const name = document.createElement('span');
      name.className = 'attachment-name';
      name.textContent = file.name;

      const size = document.createElement('span');
      size.className = 'attachment-size';
      size.textContent = formatBytes(file.size);

      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'btn btn-ghost btn-xs';
      rmBtn.textContent = '× Remove';
      rmBtn.addEventListener('click', () => {
        state.pendingFiles.splice(idx, 1);
        renderPendingFiles();
      });

      info.append(name, size, rmBtn);
      item.appendChild(info);
      els.composerFilesList.appendChild(item);
    });
  }

  async function uploadNoteFiles(noteId, files) {
    if (!files || files.length === 0) return;
    const formData = new FormData();
    for (const file of files) {
      formData.append('file', file, file.name);
    }
    const res = await fetch(`/api/notes/${noteId}/attachments`, {
      method: 'POST',
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Upload failed (${res.status})`);
    }
    return data;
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

        const groupColor = groupName === 'Uncategorized' ? null : getCategoryColor(groupName);
        if (groupColor) {
          const dot = document.createElement('span');
          dot.className = 'color-dot';
          dot.style.backgroundColor = groupColor;
          header.appendChild(dot);
        }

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

  function renderSettingsModal() {
    // Render Themes & Accent
    const activeThemeId = localStorage.getItem('cordnotes_theme') || 'midnight';
    els.settingsThemesGrid.replaceChildren();
    for (const theme of WORKSPACE_THEMES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-card' + (theme.id === activeThemeId ? ' active' : '');

      const sw = document.createElement('span');
      sw.className = 'theme-swatch';
      sw.style.backgroundColor = theme.bg;
      const dot = document.createElement('span');
      dot.className = 'theme-swatch-dot';
      dot.style.backgroundColor = theme.accent;
      sw.appendChild(dot);

      const lbl = document.createElement('span');
      lbl.textContent = theme.name;
      btn.append(sw, lbl);
      btn.addEventListener('click', () => {
        localStorage.setItem('cordnotes_theme', theme.id);
        applyThemeFromStorage();
        renderSettingsModal();
        showToast(`Theme switched to ${theme.name}`);
      });
      els.settingsThemesGrid.appendChild(btn);
    }

    // Render Connected Discord Account
    els.settingsDiscordStatus.replaceChildren();
    const conn = state.me?.discordConnection || null;
    const discordOAuthReady = Boolean(state.me?.config?.discordOAuthConfigured);
    if (conn) {
      const row = document.createElement('div');
      row.className = 'discord-connect-row';

      const idWrap = document.createElement('div');
      idWrap.className = 'discord-connect-identity';
      const av = document.createElement('img');
      av.className = 'discord-connect-avatar';
      av.referrerPolicy = 'no-referrer';
      attachAvatarFallback(av, conn.discordUserId);
      av.src = conn.avatarUrl || defaultDiscordAvatar(conn.discordUserId);
      av.alt = '';
      const txtWrap = document.createElement('div');
      const title = document.createElement('div');
      title.style.fontWeight = '600';
      title.textContent = conn.globalName ? `${conn.globalName} (@${conn.username})` : `@${conn.username}`;
      const sub = document.createElement('div');
      sub.className = 'settings-help';
      sub.style.margin = '0';
      sub.textContent = `Connected ID: ${conn.discordUserId} · ${conn.guildCount} servers`;
      txtWrap.append(title, sub);
      idWrap.append(av, txtWrap);

      const btns = document.createElement('div');
      btns.style.display = 'flex';
      btns.style.gap = '8px';
      const serversBtn = document.createElement('button');
      serversBtn.type = 'button';
      serversBtn.className = 'btn btn-secondary btn-xs';
      serversBtn.textContent = 'Browse Servers';
      serversBtn.addEventListener('click', () => {
        closeSettingsModal();
        openRosterModal().catch((err) => showToast(err.message, true));
      });
      const discBtn = document.createElement('button');
      discBtn.type = 'button';
      discBtn.className = 'btn btn-danger btn-xs';
      discBtn.textContent = 'Disconnect';
      discBtn.addEventListener('click', async () => {
        const ok = await showConfirmModal({
          title: 'Disconnect Discord Account',
          message: 'Unlink your Discord account from this CordNotes profile?',
          confirmLabel: 'Disconnect',
        });
        if (!ok) return;
        await api('/api/discord/disconnect', { method: 'POST' });
        state.me.discordConnection = null;
        els.openRosterBtn.classList.add('hidden');
        renderSettingsModal();
        renderTargetDetail();
        showToast('Discord account disconnected');
      });
      btns.append(serversBtn, discBtn);
      row.append(idWrap, btns);
      els.settingsDiscordStatus.appendChild(row);
    } else if (discordOAuthReady) {
      const row = document.createElement('div');
      row.className = 'discord-connect-row';
      const msg = document.createElement('span');
      msg.className = 'settings-help';
      msg.style.margin = '0';
      msg.textContent = 'Not connected yet. Link Discord to browse server members and mutual servers.';
      const linkBtn = document.createElement('button');
      linkBtn.type = 'button';
      linkBtn.className = 'btn btn-primary btn-sm';
      linkBtn.textContent = 'Connect Discord Account';
      linkBtn.addEventListener('click', () => {
        closeSettingsModal();
        showRedirectScreen({
          title: 'Redirecting to Discord…',
          subtitle: 'Linking your Discord account to CordNotes (not a login method).',
          fallbackHref: '/auth/discord/connect',
          fallbackLabel: 'Continue to Discord →',
        });
        setTimeout(() => {
          window.location.assign('/auth/discord/connect');
        }, 250);
      });
      row.append(msg, linkBtn);
      els.settingsDiscordStatus.appendChild(row);
    } else {
      const note = document.createElement('div');
      note.className = 'settings-help';
      note.style.margin = '0';
      note.textContent = `Discord OAuth connect requires DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET set on the server (Callback URL: ${state.me?.config?.discordCallbackUrl || '/auth/discord/callback'}).`;
      els.settingsDiscordStatus.appendChild(note);
    }

    // Render Note Categories
    els.settingsCategoriesList.replaceChildren();
    if (state.categories.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'settings-empty';
      empty.textContent = 'No categories yet. Add one above.';
      els.settingsCategoriesList.appendChild(empty);
    } else {
      for (const cat of state.categories) {
        const row = document.createElement('div');
        row.className = 'settings-row';

        const colorInput = document.createElement('input');
        colorInput.type = 'color';
        colorInput.className = 'settings-color-input';
        colorInput.value = cat.color || '#748ffc';
        colorInput.setAttribute('aria-label', `Color for ${cat.name}`);

        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.className = 'field-input';
        nameInput.maxLength = 40;
        nameInput.value = cat.name;

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'btn btn-secondary btn-xs';
        saveBtn.textContent = 'Save';
        saveBtn.addEventListener('click', async () => {
          try {
            await api(`/api/categories/${cat.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ name: nameInput.value.trim(), color: colorInput.value }),
            });
            await syncAfterSettingsChange();
            showToast('Category updated');
          } catch (err) {
            showToast(err.message, true);
          }
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger btn-xs';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', async () => {
          const ok = await showConfirmModal({
            title: 'Delete Category',
            message: `Delete category "${cat.name}"? Notes in it will become uncategorized.`,
            confirmLabel: 'Delete Category',
          });
          if (!ok) return;
          try {
            await api(`/api/categories/${cat.id}`, { method: 'DELETE' });
            await syncAfterSettingsChange();
            showToast('Category deleted');
          } catch (err) {
            showToast(err.message, true);
          }
        });

        row.append(colorInput, nameInput, saveBtn, delBtn);
        els.settingsCategoriesList.appendChild(row);
      }
    }

    // Render User Folders
    els.settingsFoldersList.replaceChildren();
    if (state.folders.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'settings-empty';
      empty.textContent = 'No folders yet. Create one above to group Discord users.';
      els.settingsFoldersList.appendChild(empty);
    } else {
      for (const folder of state.folders) {
        const row = document.createElement('div');
        row.className = 'settings-row';

        const colorInput = document.createElement('input');
        colorInput.type = 'color';
        colorInput.className = 'settings-color-input';
        colorInput.value = folder.color || '#5865f2';
        colorInput.setAttribute('aria-label', `Color for folder ${folder.name}`);

        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.className = 'field-input';
        nameInput.maxLength = 40;
        nameInput.value = folder.name;

        const count = document.createElement('span');
        count.className = 'count-pill';
        count.textContent = `${folder.targetCount ?? 0}`;
        count.title = 'Users in folder';

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'btn btn-secondary btn-xs';
        saveBtn.textContent = 'Save';
        saveBtn.addEventListener('click', async () => {
          try {
            await api(`/api/folders/${folder.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ name: nameInput.value.trim(), color: colorInput.value }),
            });
            await syncAfterSettingsChange();
            showToast('Folder updated');
          } catch (err) {
            showToast(err.message, true);
          }
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger btn-xs';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', async () => {
          const ok = await showConfirmModal({
            title: 'Delete Folder',
            message: `Delete folder "${folder.name}"? Users inside will stay in Unfiled.`,
            confirmLabel: 'Delete Folder',
          });
          if (!ok) return;
          try {
            if (state.activeFolder === String(folder.id)) {
              state.activeFolder = 'ALL';
            }
            await api(`/api/folders/${folder.id}`, { method: 'DELETE' });
            await syncAfterSettingsChange();
            showToast('Folder deleted');
          } catch (err) {
            showToast(err.message, true);
          }
        });

        row.append(colorInput, nameInput, count, saveBtn, delBtn);
        els.settingsFoldersList.appendChild(row);
      }
    }

    // Render Note Templates
    populateCategorySelect(els.newTemplateCategory, '');
    els.settingsTemplatesList.replaceChildren();
    if (state.templates.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'settings-empty';
      empty.textContent = 'No templates yet. Create one above to speed up note taking.';
      els.settingsTemplatesList.appendChild(empty);
    } else {
      for (const tpl of state.templates) {
        const card = document.createElement('div');
        card.className = 'settings-template-card';

        const topRow = document.createElement('div');
        topRow.className = 'template-form-row';

        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.className = 'field-input';
        nameInput.maxLength = 50;
        nameInput.value = tpl.name;

        const catSelect = document.createElement('select');
        catSelect.className = 'category-select';
        populateCategorySelect(catSelect, tpl.category || '');

        topRow.append(nameInput, catSelect);

        const bodyInput = document.createElement('textarea');
        bodyInput.className = 'field-textarea';
        bodyInput.rows = 2;
        bodyInput.maxLength = 5000;
        bodyInput.value = tpl.content;

        const actionsRow = document.createElement('div');
        actionsRow.className = 'settings-template-actions';

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'btn btn-secondary btn-xs';
        saveBtn.textContent = 'Save';
        saveBtn.addEventListener('click', async () => {
          try {
            await api(`/api/templates/${tpl.id}`, {
              method: 'PATCH',
              body: JSON.stringify({
                name: nameInput.value.trim(),
                category: catSelect.value,
                content: bodyInput.value.trim(),
              }),
            });
            await syncAfterSettingsChange();
            showToast('Template updated');
          } catch (err) {
            showToast(err.message, true);
          }
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger btn-xs';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', async () => {
          const ok = await showConfirmModal({
            title: 'Delete Template',
            message: `Delete template "${tpl.name}"?`,
            confirmLabel: 'Delete Template',
          });
          if (!ok) return;
          try {
            await api(`/api/templates/${tpl.id}`, { method: 'DELETE' });
            await syncAfterSettingsChange();
            showToast('Template deleted');
          } catch (err) {
            showToast(err.message, true);
          }
        });

        actionsRow.append(saveBtn, delBtn);
        card.append(topRow, bodyInput, actionsRow);
        els.settingsTemplatesList.appendChild(card);
      }
    }
  }

  function renderAdminModal() {
    const canManageWhitelist = Boolean(state.me?.config?.canManageWhitelist);
    if (!canManageWhitelist) return;

    els.adminModalSubtitle.textContent =
      `Signed in as Admin @${state.me.user.login} · ${state.whitelistEntries.length} whitelisted ${state.whitelistEntries.length === 1 ? 'account' : 'accounts'}. Regular users cannot see Admin Controls.`;

    els.settingsWhitelistList.replaceChildren();
    if (state.whitelistEntries.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'settings-empty';
      empty.textContent = 'No database whitelist entries yet. Add a GitHub username above.';
      els.settingsWhitelistList.appendChild(empty);
    } else {
      const currentLogin = (state.me?.user?.login || '').toLowerCase();
      for (const entry of state.whitelistEntries) {
        const row = document.createElement('div');
        row.className = 'settings-row';

        const loginSpan = document.createElement('span');
        loginSpan.className = 'field-input';
        loginSpan.style.display = 'inline-flex';
        loginSpan.style.alignItems = 'center';
        loginSpan.textContent = `@${entry.githubLogin}`;

        const noteSpan = document.createElement('span');
        noteSpan.className = 'settings-help';
        noteSpan.style.margin = '0';
        noteSpan.style.flex = '1';
        const parts = [];
        if (entry.discordUserId) parts.push(`Discord ID: ${entry.discordUserId}`);
        if (entry.note) parts.push(entry.note);
        else if (entry.addedBy) parts.push(`Added by @${entry.addedBy}`);
        noteSpan.textContent = parts.join(' · ') || 'Allowed';

        row.append(loginSpan, noteSpan);

        if (entry.githubLogin.toLowerCase() === currentLogin) {
          const adminPill = document.createElement('span');
          adminPill.className = 'admin-only-badge';
          adminPill.textContent = 'ADMIN (YOU)';
          row.appendChild(adminPill);
        } else {
          const rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'btn btn-danger btn-xs';
          rmBtn.textContent = 'Remove';
          rmBtn.addEventListener('click', async () => {
            const ok = await showConfirmModal({
              title: 'Remove From Whitelist',
              message: `Revoke sign-in access for @${entry.githubLogin}?`,
              confirmLabel: 'Remove Access',
            });
            if (!ok) return;
            try {
              await api(`/api/whitelist/${entry.id}`, { method: 'DELETE' });
              await syncAfterSettingsChange();
              showToast(`Removed @${entry.githubLogin} from whitelist`);
            } catch (err) {
              showToast(err.message, true);
            }
          });
          row.appendChild(rmBtn);
        }

        els.settingsWhitelistList.appendChild(row);
      }
    }

    if (state.whitelistEnvAllowed.length > 0) {
      els.settingsWhitelistEnvNote.textContent =
        `Always allowed via server config: ${state.whitelistEnvAllowed.map((u) => '@' + u).join(', ')}`;
      els.settingsWhitelistEnvNote.classList.remove('hidden');
    } else {
      els.settingsWhitelistEnvNote.classList.add('hidden');
    }
  }

  function openAdminModal() {
    if (!state.me?.config?.canManageWhitelist) return;
    renderAdminModal();
    els.adminModal.classList.remove('hidden');
  }

  function closeAdminModal() {
    els.adminModal.classList.add('hidden');
  }

  function populateTemplateSelect() {
    els.composerTemplateSelect.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Insert template...';
    els.composerTemplateSelect.appendChild(placeholder);

    for (const tpl of state.templates) {
      const opt = document.createElement('option');
      opt.value = String(tpl.id);
      opt.textContent = tpl.category ? `${tpl.name} (${tpl.category})` : tpl.name;
      els.composerTemplateSelect.appendChild(opt);
    }
    syncPrettySelect(els.composerTemplateSelect);
  }

  function attachPasteAndDrop(containerEl, editorEl, onFilesAdded) {
    editorEl.addEventListener('paste', (e) => {
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length === 0) return;
      e.preventDefault();
      onFilesAdded(files);
    });

    containerEl.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      containerEl.classList.add('drag-over');
    });

    containerEl.addEventListener('dragleave', (e) => {
      if (!containerEl.contains(e.relatedTarget)) {
        containerEl.classList.remove('drag-over');
      }
    });

    containerEl.addEventListener('drop', (e) => {
      containerEl.classList.remove('drag-over');
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length === 0) return;
      e.preventDefault();
      onFilesAdded(files);
    });
  }

  function addPendingFiles(newFiles) {
    const combined = [...state.pendingFiles, ...newFiles].slice(0, 10);
    if (state.pendingFiles.length + newFiles.length > 10) {
      showToast('Up to 10 attachments per note.', true);
    }
    state.pendingFiles = combined;
    renderPendingFiles();
    if (newFiles.length > 0) {
      showToast(`Attached ${newFiles.length} file${newFiles.length === 1 ? '' : 's'}`);
    }
  }

  function appendHighlightedText(parentEl, text, query) {
    const source = String(text || '');
    const q = String(query || '').trim();
    if (!q) {
      parentEl.textContent = source;
      return;
    }
    const lowerSource = source.toLowerCase();
    const lowerQ = q.toLowerCase();
    let idx = 0;
    while (idx < source.length) {
      const matchIdx = lowerSource.indexOf(lowerQ, idx);
      if (matchIdx === -1) {
        parentEl.appendChild(document.createTextNode(source.slice(idx)));
        break;
      }
      if (matchIdx > idx) {
        parentEl.appendChild(document.createTextNode(source.slice(idx, matchIdx)));
      }
      const mark = document.createElement('mark');
      mark.textContent = source.slice(matchIdx, matchIdx + q.length);
      parentEl.appendChild(mark);
      idx = matchIdx + q.length;
    }
  }

  function setViewMode(mode) {
    state.viewMode = mode;
    els.openActivityBtn.classList.toggle('active', mode === 'activity');
    if (mode === 'activity') {
      els.emptyDetail.classList.add('hidden');
      els.targetDetail.classList.add('hidden');
      els.activityView.classList.remove('hidden');
      setMobileDetailOpen(true);
    } else {
      els.activityView.classList.add('hidden');
    }
  }

  async function loadActivityFeed() {
    const q = els.activitySearchInput.value.trim();
    const includeArchived = state.activityIncludeArchived ? '1' : '0';
    els.activityIncludeArchived.classList.toggle('active', state.activityIncludeArchived);
    els.activityIncludeArchived.setAttribute('aria-pressed', String(state.activityIncludeArchived));
    const pillEl = els.activityIncludeArchived.querySelector('.toggle-state-pill');
    if (pillEl) pillEl.textContent = state.activityIncludeArchived ? 'ON' : 'OFF';
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    params.set('includeArchived', includeArchived);
    const data = await api(`/api/activity?${params.toString()}`);
    const items = data.items || [];

    els.activityList.replaceChildren();
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'note-card';
      const msg = document.createElement('p');
      msg.className = 'note-content';
      msg.style.color = 'var(--text-muted)';
      msg.textContent = q
        ? 'No matching notes found across any users.'
        : state.activityIncludeArchived
          ? 'No notes recorded yet.'
          : 'No active notes yet. Try toggling "Include archived".';
      empty.appendChild(msg);
      els.activityList.appendChild(empty);
      return;
    }

    for (const item of items) {
      const card = document.createElement('article');
      card.className = 'note-card' + (item.pinned ? ' pinned' : '') + (item.archived ? ' archived' : '');

      const head = document.createElement('div');
      head.className = 'activity-item-head';

      const userBtn = document.createElement('button');
      userBtn.type = 'button';
      userBtn.className = 'activity-user-link';
      userBtn.addEventListener('click', () => selectTarget(item.target.id));

      const avatar = document.createElement('img');
      avatar.className = 'activity-avatar';
      avatar.referrerPolicy = 'no-referrer';
      attachAvatarFallback(avatar, item.target.discordUserId);
      avatar.src = item.target.discordAvatarUrl || defaultDiscordAvatar(item.target.discordUserId);
      avatar.alt = '';

      const userInfo = document.createElement('div');
      userInfo.className = 'activity-user-meta';
      const userName = document.createElement('span');
      userName.className = 'activity-user-name';
      userName.textContent = targetDisplayName(item.target);
      const userSub = document.createElement('span');
      userSub.className = 'activity-user-sub';
      userSub.textContent = item.target.discordUsername
        ? `@${item.target.discordUsername}`
        : item.target.discordUserId;
      userInfo.append(userName, userSub);
      userBtn.append(avatar, userInfo);

      const badges = document.createElement('div');
      badges.className = 'activity-item-badges';
      if (item.target.folderName) {
        const fChip = document.createElement('span');
        fChip.className = 'target-folder-chip';
        const dot = document.createElement('span');
        dot.className = 'color-dot';
        dot.style.backgroundColor = item.target.folderColor || '#5865f2';
        const fLabel = document.createElement('span');
        fLabel.textContent = item.target.folderName;
        fChip.append(dot, fLabel);
        badges.appendChild(fChip);
      }
      if (item.category) {
        const cBadge = document.createElement('span');
        cBadge.className = 'note-category-badge';
        const cColor = getCategoryColor(item.category);
        if (cColor) {
          applyTintedBadgeStyle(cBadge, cColor);
          const dot = document.createElement('span');
          dot.className = 'color-dot';
          dot.style.backgroundColor = cColor;
          cBadge.appendChild(dot);
        }
        const cLabel = document.createElement('span');
        cLabel.textContent = item.category;
        cBadge.appendChild(cLabel);
        badges.appendChild(cBadge);
      }
      if (item.archived) {
        const arch = document.createElement('span');
        arch.className = 'note-archived-badge';
        arch.textContent = 'Archived';
        badges.appendChild(arch);
      }

      head.append(userBtn, badges);

      const body = document.createElement('div');
      body.className = 'note-content';
      if (q) {
        appendHighlightedText(body, item.content, q);
      } else if (item.contentHtml) {
        body.classList.add('rich-rendered');
        body.innerHTML = sanitizeHtmlClient(item.contentHtml);
      } else {
        body.textContent = item.content;
      }
      decorateCrossUserLinks(body);
      if (!q && item.contentHtml) {
        wireChecklistInteractions(body, item);
      }
      const expandBtn = applyCollapsibleNote(body, item);

      const footer = document.createElement('div');
      footer.className = 'note-footer';
      const meta = document.createElement('span');
      meta.textContent = `${item.pinned ? '★ Pinned · ' : ''}${formatDate(item.updatedAt || item.createdAt)}`;
      const footerActions = document.createElement('div');
      footerActions.className = 'note-actions';
      if (item.archived) {
        const unarchiveBtn = document.createElement('button');
        unarchiveBtn.type = 'button';
        unarchiveBtn.className = 'btn btn-secondary btn-xs';
        unarchiveBtn.textContent = 'Unarchive';
        unarchiveBtn.addEventListener('click', async () => {
          await api(`/api/notes/${item.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ archived: false }),
          });
          showToast('Note restored from archive');
          await loadTargets();
          await loadActivityFeed();
        });
        footerActions.appendChild(unarchiveBtn);
      }
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'btn btn-ghost btn-xs';
      openBtn.textContent = 'Open User →';
      openBtn.addEventListener('click', () => selectTarget(item.target.id));
      footerActions.appendChild(openBtn);

      footer.append(meta, footerActions);
      card.append(head, body);
      if (expandBtn) card.appendChild(expandBtn);
      const attEl = renderNoteAttachments(item, false);
      if (attEl) card.appendChild(attEl);
      card.appendChild(footer);
      els.activityList.appendChild(card);
    }
  }

  function getJumpMatches() {
    const q = els.jumpSearchInput.value.trim().toLowerCase();
    if (!q) return state.targets.slice(0, 20);
    return state.targets
      .filter((t) => {
        if (t.discordUserId.includes(q)) return true;
        if (t.alias.toLowerCase().includes(q)) return true;
        if ((t.discordUsername || '').toLowerCase().includes(q)) return true;
        if ((t.discordGlobalName || '').toLowerCase().includes(q)) return true;
        if ((t.folderName || '').toLowerCase().includes(q)) return true;
        return false;
      })
      .slice(0, 20);
  }

  function renderJumpResults() {
    const matches = getJumpMatches();
    if (state.jumpSelectedIdx >= matches.length) {
      state.jumpSelectedIdx = Math.max(0, matches.length - 1);
    }
    els.jumpResultsList.replaceChildren();
    if (matches.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'settings-empty';
      empty.textContent = 'No matching Discord users.';
      els.jumpResultsList.appendChild(empty);
      return;
    }

    matches.forEach((target, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'jump-result-item' + (idx === state.jumpSelectedIdx ? ' active' : '');

      const avatar = document.createElement('img');
      avatar.className = 'jump-avatar';
      avatar.referrerPolicy = 'no-referrer';
      attachAvatarFallback(avatar, target.discordUserId);
      avatar.src = target.discordAvatarUrl || defaultDiscordAvatar(target.discordUserId);
      avatar.alt = '';

      const info = document.createElement('div');
      info.className = 'jump-info';
      const name = document.createElement('span');
      name.className = 'jump-name';
      name.textContent = targetDisplayName(target);
      const sub = document.createElement('span');
      sub.className = 'jump-sub';
      sub.textContent = target.discordUsername
        ? `@${target.discordUsername} · ${target.discordUserId}`
        : target.discordUserId;
      info.append(name, sub);

      btn.append(avatar, info);
      btn.addEventListener('click', () => {
        closeJumpModal();
        selectTarget(target.id);
      });
      els.jumpResultsList.appendChild(btn);
    });
  }

  function openJumpModal() {
    state.jumpSelectedIdx = 0;
    els.jumpSearchInput.value = '';
    renderJumpResults();
    els.jumpModal.classList.remove('hidden');
    els.jumpSearchInput.focus();
  }

  function closeJumpModal() {
    els.jumpModal.classList.add('hidden');
  }

  function populateCompareSelects(leftId, rightId) {
    const fill = (selectEl, selectedId) => {
      selectEl.replaceChildren();
      for (const t of state.targets) {
        const opt = document.createElement('option');
        opt.value = String(t.id);
        opt.textContent = t.discordUsername
          ? `${targetDisplayName(t)} (@${t.discordUsername})`
          : `${targetDisplayName(t)} (${t.discordUserId})`;
        selectEl.appendChild(opt);
      }
      if (selectedId) selectEl.value = String(selectedId);
    };
    fill(els.compareLeftSelect, leftId);
    fill(els.compareRightSelect, rightId);
    syncPrettySelect(els.compareLeftSelect);
    syncPrettySelect(els.compareRightSelect);
  }

  async function loadMutualGuilds(targetId) {
    try {
      const data = await api(`/api/targets/${targetId}/mutual-guilds`);
      if (!state.selectedTarget || state.selectedTarget.id !== targetId) return;
      const guilds = data.mutualGuilds || [];
      if (guilds.length === 0) return;

      els.detailMutualGuilds.replaceChildren();
      const label = document.createElement('span');
      label.className = 'created-chip';
      label.textContent = 'Mutual servers:';
      els.detailMutualGuilds.appendChild(label);

      for (const g of guilds) {
        const chip = document.createElement('span');
        chip.className = 'mutual-guild-chip';
        if (g.iconUrl) {
          const img = document.createElement('img');
          img.src = g.iconUrl;
          img.alt = '';
          img.referrerPolicy = 'no-referrer';
          chip.appendChild(img);
        }
        const nameSpan = document.createElement('span');
        nameSpan.textContent = g.nick ? `${g.name} (${g.nick})` : g.name;
        chip.appendChild(nameSpan);
        els.detailMutualGuilds.appendChild(chip);
      }
      els.detailMutualGuilds.classList.remove('hidden');
    } catch {
      // Mutual server checks are opportunistic
    }
  }

  let rosterMembersCache = [];

  function renderRosterMembers() {
    const q = els.rosterSearchInput.value.trim().toLowerCase();
    els.rosterMembersList.replaceChildren();
    const filtered = q
      ? rosterMembersCache.filter(
          (m) =>
            m.discordUserId.includes(q) ||
            (m.username || '').toLowerCase().includes(q) ||
            (m.globalName || '').toLowerCase().includes(q),
        )
      : rosterMembersCache;

    if (filtered.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'settings-empty';
      empty.textContent = rosterMembersCache.length === 0
        ? 'No members loaded for this server.'
        : 'No matching server members.';
      els.rosterMembersList.appendChild(empty);
      return;
    }

    for (const m of filtered) {
      const row = document.createElement('div');
      row.className = 'settings-row';

      const av = document.createElement('img');
      av.className = 'jump-avatar';
      av.referrerPolicy = 'no-referrer';
      attachAvatarFallback(av, m.discordUserId);
      av.src = m.avatarUrl || defaultDiscordAvatar(m.discordUserId);
      av.alt = '';

      const meta = document.createElement('div');
      meta.className = 'jump-info';
      meta.style.flex = '1';
      const name = document.createElement('span');
      name.className = 'jump-name';
      name.textContent = m.globalName || m.username || m.discordUserId;
      const sub = document.createElement('span');
      sub.className = 'jump-sub';
      sub.textContent = m.username ? `@${m.username} · ${m.discordUserId}` : m.discordUserId;
      meta.append(name, sub);

      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = m.trackedTargetId ? 'btn btn-secondary btn-xs' : 'btn btn-primary btn-xs';
      actionBtn.textContent = m.trackedTargetId ? 'Open' : 'Add & Open';
      actionBtn.addEventListener('click', async () => {
        closeRosterModal();
        if (m.trackedTargetId) {
          await selectTarget(m.trackedTargetId);
        } else {
          await addOrOpenDiscordUser(m.discordUserId);
        }
      });

      row.append(av, meta, actionBtn);
      els.rosterMembersList.appendChild(row);
    }
  }

  async function loadRosterMembersForGuild(guildId) {
    rosterMembersCache = [];
    els.rosterMembersList.replaceChildren();
    if (!guildId) return;
    const loading = document.createElement('p');
    loading.className = 'settings-empty';
    loading.textContent = 'Loading server members...';
    els.rosterMembersList.appendChild(loading);
    try {
      const data = await api(`/api/discord/guilds/${guildId}/members`);
      rosterMembersCache = data.members || [];
      renderRosterMembers();
    } catch (err) {
      els.rosterMembersList.replaceChildren();
      const warn = document.createElement('p');
      warn.className = 'settings-empty';
      warn.textContent = err.message || 'Could not load server members.';
      els.rosterMembersList.appendChild(warn);
    }
  }

  async function openRosterModal() {
    els.rosterMembersList.replaceChildren();
    els.rosterSearchInput.value = '';
    els.rosterModal.classList.remove('hidden');

    const data = await api('/api/discord/guilds');
    const guilds = data.guilds || [];
    els.rosterGuildSelect.replaceChildren();

    const botGuilds = guilds.filter((g) => g.botPresent);
    if (guilds.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No servers found';
      els.rosterGuildSelect.appendChild(opt);
      syncPrettySelect(els.rosterGuildSelect);
      return;
    }

    for (const g of guilds) {
      const opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = g.botPresent ? `${g.name} (Bot ready)` : `${g.name} (No bot)`;
      els.rosterGuildSelect.appendChild(opt);
    }
    const initialGuild = (botGuilds[0] || guilds[0]).id;
    els.rosterGuildSelect.value = initialGuild;
    syncPrettySelect(els.rosterGuildSelect);
    await loadRosterMembersForGuild(initialGuild);
  }

  function closeRosterModal() {
    els.rosterModal.classList.add('hidden');
  }

  function formatAccountAgeGap(isoA, isoB) {
    const tsA = Date.parse(isoA);
    const tsB = Date.parse(isoB);
    if (!Number.isFinite(tsA) || !Number.isFinite(tsB)) return '';
    const diffMs = Math.abs(tsA - tsB);
    const days = Math.round(diffMs / (1000 * 60 * 60 * 24));
    if (days === 0) return 'Both accounts were created on the same day.';
    if (days < 30) return `Accounts created ${days} day${days === 1 ? '' : 's'} apart.`;
    const months = Math.round(days / 30);
    if (months < 24) return `Accounts created ~${months} month${months === 1 ? '' : 's'} apart (${days} days).`;
    const years = (days / 365).toFixed(1);
    return `Accounts created ~${years} years apart (${days} days).`;
  }

  async function renderCompareView() {
    const leftId = Number.parseInt(els.compareLeftSelect.value, 10);
    const rightId = Number.parseInt(els.compareRightSelect.value, 10);
    els.compareGrid.replaceChildren();
    els.compareDeltaBanner.classList.add('hidden');
    els.compareMergeBtn.disabled = !leftId || !rightId || leftId === rightId;

    if (!leftId || !rightId) return;

    const [leftData, rightData] = await Promise.all([
      api(`/api/targets/${leftId}`),
      leftId === rightId ? Promise.resolve(null) : api(`/api/targets/${rightId}`),
    ]);

    const pairs = [
      { role: 'Primary (Keep)', data: leftData },
      { role: 'Secondary', data: rightData || leftData },
    ];

    if (leftData?.target && rightData?.target) {
      const gap = formatAccountAgeGap(
        leftData.target.discordCreatedAt,
        rightData.target.discordCreatedAt,
      );
      if (gap) {
        els.compareDeltaBanner.textContent = gap;
        els.compareDeltaBanner.classList.remove('hidden');
      }
    }

    for (const item of pairs) {
      const t = item.data.target;
      const notes = item.data.notes || [];
      const hist = item.data.history || [];

      const col = document.createElement('div');
      col.className = 'compare-column';

      const head = document.createElement('div');
      head.className = 'compare-col-head';
      const av = document.createElement('img');
      av.className = 'compare-col-avatar';
      av.referrerPolicy = 'no-referrer';
      attachAvatarFallback(av, t.discordUserId);
      av.src = t.discordAvatarUrl || defaultDiscordAvatar(t.discordUserId);
      av.alt = '';

      const meta = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'compare-col-title';
      title.textContent = `${targetDisplayName(t)}`;
      const sub = document.createElement('div');
      sub.className = 'compare-col-sub';
      sub.textContent = `${item.role} · ${t.discordUserId}`;
      meta.append(title, sub);
      head.append(av, meta);

      const facts = document.createElement('div');
      facts.className = 'compare-facts';
      const rows = [
        ['Username', t.discordUsername ? `@${t.discordUsername}` : '—'],
        ['Pronouns', t.discordPronouns || '—'],
        ['Created', formatShortDate(t.discordCreatedAt)],
        ['Folder', t.folderName || 'Unfiled'],
        ['Notes', `${notes.filter((n) => !n.archived).length} active · ${notes.filter((n) => n.archived).length} archived`],
        ['Profile Changes', String(hist.length)],
      ];
      for (const [k, v] of rows) {
        const lk = document.createElement('span');
        lk.className = 'compare-fact-label';
        lk.textContent = k;
        const lv = document.createElement('span');
        lv.textContent = v;
        facts.append(lk, lv);
      }

      const previews = document.createElement('div');
      previews.className = 'compare-notes-preview';
      for (const n of notes.slice(0, 3)) {
        const snip = document.createElement('div');
        snip.className = 'compare-note-snippet';
        snip.textContent = (n.category ? `[${n.category}] ` : '') + n.content;
        previews.appendChild(snip);
      }

      col.append(head, facts);
      if (previews.childNodes.length > 0) col.appendChild(previews);
      els.compareGrid.appendChild(col);
    }
  }

  async function openCompareModal() {
    if (state.targets.length < 2) {
      showToast('Add at least 2 tracked Discord users to compare or merge.', true);
      return;
    }
    const leftId = state.selectedTargetId || state.targets[0].id;
    const rightTarget = state.targets.find((t) => t.id !== leftId) || state.targets[0];
    populateCompareSelects(leftId, rightTarget.id);
    els.compareModal.classList.remove('hidden');
    await renderCompareView();
  }

  function closeCompareModal() {
    els.compareModal.classList.add('hidden');
  }

  async function syncAllDiscordProfiles() {
    if (!state.me?.authenticated || !state.me?.config?.discordLookupConfigured) return;
    try {
      const res = await api('/api/targets/refresh-all', { method: 'POST' });
      if (res.skipped || !res.updatedCount) return;
      await loadTargets();
      if (state.selectedTargetId && state.viewMode === 'detail' && !state.editingNoteId) {
        const data = await api(`/api/targets/${state.selectedTargetId}`);
        state.selectedTarget = data.target;
        state.selectedTargetHistory = data.history || [];
        renderTargetDetail();
      }
    } catch {
      // Background sync fails silently
    }
  }

  function openSettingsModal(focusTarget = null) {
    renderSettingsModal();
    els.settingsModal.classList.remove('hidden');
    if (focusTarget === 'folder') {
      els.newFolderName.focus();
    } else if (focusTarget === 'category') {
      els.newCategoryName.focus();
    }
  }

  function closeSettingsModal() {
    els.settingsModal.classList.add('hidden');
  }

  async function loadMetadata() {
    const requests = [
      api('/api/folders'),
      api('/api/categories'),
      api('/api/templates'),
    ];
    if (state.me?.config?.canManageWhitelist) {
      requests.push(api('/api/whitelist').catch(() => ({ entries: [], envAllowed: [] })));
    }
    const [foldersRes, categoriesRes, templatesRes, whitelistRes] = await Promise.all(requests);
    state.folders = foldersRes.folders || [];
    state.categories = categoriesRes.categories || [];
    state.templates = templatesRes.templates || [];
    state.whitelistEntries = whitelistRes?.entries || [];
    state.whitelistEnvAllowed = whitelistRes?.envAllowed || [];
    populateTemplateSelect();
  }

  async function syncAfterSettingsChange() {
    await loadMetadata();
    await loadTargets();
    if (state.selectedTargetId && state.viewMode === 'detail') {
      await selectTarget(state.selectedTargetId);
    } else {
      populateCategorySelect(els.noteCategorySelect, els.noteCategorySelect.value);
      updateComposerCategoryDot();
    }
    if (state.viewMode === 'activity') {
      await loadActivityFeed();
    }
    renderSettingsModal();
    if (!els.adminModal.classList.contains('hidden')) {
      renderAdminModal();
    }
  }

  async function loadTargets() {
    const params = new URLSearchParams();
    if (state.searchQuery) params.set('q', state.searchQuery);
    if (state.activeFolder === 'NONE') {
      params.set('folder', 'none');
    } else if (state.activeFolder !== 'ALL') {
      params.set('folder', state.activeFolder);
    }
    const qs = params.toString() ? `?${params.toString()}` : '';
    const data = await api(`/api/targets${qs}`);
    state.targets = data.targets || [];
    renderTargetsList();
  }

  async function selectTarget(targetId) {
    setViewMode('detail');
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
    state.selectedTargetHistory = data.history || [];
    state.notes = data.notes || [];
    renderTargetDetail();
  }

  async function addOrOpenDiscordUser(discordUserId) {
    const folderId =
      state.activeFolder !== 'ALL' && state.activeFolder !== 'NONE'
        ? Number.parseInt(state.activeFolder, 10)
        : undefined;
    const data = await api('/api/targets', {
      method: 'POST',
      body: JSON.stringify({
        discordUserId,
        ...(Number.isInteger(folderId) ? { folderId } : {}),
      }),
    });
    if (data.lookupWarning) {
      showToast(data.lookupWarning);
    } else if (data.created) {
      showToast(`Added Discord user ${data.target.discordUserId}`);
    }
    await loadMetadata();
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
    const data = await api(`/api/targets/${state.selectedTarget.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ alias, discordPronouns }),
    });
    state.selectedTarget = data.target;
    await loadTargets();
    renderTargetDetail();
    showToast('Profile details saved');
  }

  async function assignTargetFolder(folderValue) {
    if (!state.selectedTarget) return;
    const folderId = folderValue ? Number.parseInt(folderValue, 10) : null;
    const data = await api(`/api/targets/${state.selectedTarget.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ folderId }),
    });
    state.selectedTarget = data.target;
    await loadMetadata();
    await loadTargets();
    renderTargetDetail();
    showToast(folderId ? `Moved to "${data.target.folderName}"` : 'Removed from folder');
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
    await selectTarget(state.selectedTarget.id);
    await loadTargets();
    showToast(data.lookupWarning || 'Discord profile refreshed');
  }

  async function deleteCurrentTarget() {
    if (!state.selectedTarget) return;
    const label = targetDisplayName(state.selectedTarget);
    const ok = await showConfirmModal({
      title: 'Delete User',
      message: `Delete "${label}" (${state.selectedTarget.discordUserId}) and all its notes?`,
      confirmLabel: 'Delete User',
    });
    if (!ok) return;
    await api(`/api/targets/${state.selectedTarget.id}`, { method: 'DELETE' });
    state.selectedTargetId = null;
    state.selectedTarget = null;
    state.selectedTargetHistory = [];
    state.notes = [];
    setMobileDetailOpen(false);
    await loadMetadata();
    await loadTargets();
    renderTargetDetail();
    showToast('Discord user deleted');
  }

  async function createNote(payload, category, pinned, files = []) {
    if (!state.selectedTarget) return;
    const contentText =
      payload.content ||
      (files.length > 0 ? `Attached ${files.length} file${files.length === 1 ? '' : 's'}` : '');

    const created = await api(`/api/targets/${state.selectedTarget.id}/notes`, {
      method: 'POST',
      body: JSON.stringify({
        content: contentText,
        contentHtml: payload.content ? payload.contentHtml : '',
        category,
        pinned,
      }),
    });

    if (files.length > 0 && created.note?.id) {
      await uploadNoteFiles(created.note.id, files);
    }

    els.noteEditor.innerHTML = '';
    state.pendingFiles = [];
    renderPendingFiles();
    setComposerPinned(false);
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
    const ok = await showConfirmModal({
      title: 'Delete Note',
      message: 'Delete this note permanently? You can also archive notes to keep them hidden.',
      confirmLabel: 'Delete Note',
    });
    if (!ok) return;
    await api(`/api/notes/${noteId}`, { method: 'DELETE' });
    await selectTarget(state.selectedTarget.id);
    await loadTargets();
    showToast('Note deleted');
  }

  // Initialize composer toolbar, paste/drop, & pin toggle
  buildRichToolbar(els.composerToolbar, els.noteEditor);
  attachPasteAndDrop(els.noteForm, els.noteEditor, addPendingFiles);
  setComposerPinned(false);

  els.notePinToggle.addEventListener('click', () => {
    setComposerPinned(!state.composerPinned);
  });

  els.noteCategorySelect.addEventListener('change', updateComposerCategoryDot);

  els.composerTemplateSelect.addEventListener('change', () => {
    const tplId = Number.parseInt(els.composerTemplateSelect.value, 10);
    els.composerTemplateSelect.value = '';
    const tpl = state.templates.find((t) => t.id === tplId);
    if (!tpl) return;

    const cleanHtml = tpl.contentHtml ? sanitizeHtmlClient(tpl.contentHtml) : '';
    const current = getEditorPayload(els.noteEditor);
    if (!current.content) {
      if (cleanHtml) {
        els.noteEditor.innerHTML = cleanHtml;
      } else {
        els.noteEditor.textContent = tpl.content;
      }
    } else if (cleanHtml) {
      els.noteEditor.insertAdjacentHTML('beforeend', cleanHtml);
    } else {
      const p = document.createElement('p');
      p.textContent = tpl.content;
      els.noteEditor.appendChild(p);
    }

    if (tpl.category && !els.noteCategorySelect.value) {
      populateCategorySelect(els.noteCategorySelect, tpl.category);
      updateComposerCategoryDot();
    }
    els.noteEditor.focus();
  });

  els.githubLoginBtn.addEventListener('click', (e) => {
    e.preventDefault();
    showRedirectScreen({
      title: 'Redirecting to GitHub…',
      subtitle: 'Taking you to GitHub to verify your whitelisted account.',
      fallbackHref: '/auth/github',
      fallbackLabel: 'Continue to GitHub →',
    });
    setTimeout(() => {
      window.location.assign('/auth/github');
    }, 250);
  });

  els.demoLoginBtn.addEventListener('click', async () => {
    try {
      showRedirectScreen({
        title: 'Signing in…',
        subtitle: 'Opening your local Demo Workspace.',
      });
      await Promise.all([
        api('/auth/demo', { method: 'POST' }),
        new Promise((r) => setTimeout(r, 450)),
      ]);
      window.history.replaceState({}, '', '/');
      await init();
    } catch (err) {
      hideRedirectScreen();
      els.authView.classList.remove('hidden');
      showToast(err.message, true);
    }
  });

  els.logoutBtn.addEventListener('click', async () => {
    showRedirectScreen({
      title: 'Signing out…',
      subtitle: 'Ending your session and clearing your local view.',
    });
    try {
      await Promise.all([
        api('/auth/logout', { method: 'POST' }),
        new Promise((r) => setTimeout(r, 550)),
      ]);
    } catch {
      // Proceed to signed-out view
    }
    clearInterval(state.refreshTimer);
    state.refreshTimer = null;
    state.me = null;
    state.targets = [];
    state.folders = [];
    state.categories = [];
    state.templates = [];
    state.whitelistEntries = [];
    state.whitelistEnvAllowed = [];
    state.selectedTargetId = null;
    state.selectedTarget = null;
    state.selectedTargetHistory = [];
    state.notes = [];
    setViewMode('detail');
    setMobileDetailOpen(false);
    closeSettingsModal();
    closeAdminModal();
    closeJumpModal();
    closeCompareModal();
    closeRevisionsModal();
    window.history.replaceState({}, '', '/?auth_info=signed_out');
    await init();
  });

  els.openJumpBtn.addEventListener('click', openJumpModal);
  els.jumpCloseBtn.addEventListener('click', closeJumpModal);
  els.jumpModal.addEventListener('click', (e) => {
    if (e.target === els.jumpModal) closeJumpModal();
  });
  els.jumpSearchInput.addEventListener('input', () => {
    state.jumpSelectedIdx = 0;
    renderJumpResults();
  });
  els.jumpSearchInput.addEventListener('keydown', (e) => {
    const matches = getJumpMatches();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      state.jumpSelectedIdx = Math.min(matches.length - 1, state.jumpSelectedIdx + 1);
      renderJumpResults();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      state.jumpSelectedIdx = Math.max(0, state.jumpSelectedIdx - 1);
      renderJumpResults();
    } else if (e.key === 'Enter' && matches.length > 0) {
      e.preventDefault();
      const target = matches[state.jumpSelectedIdx] || matches[0];
      closeJumpModal();
      selectTarget(target.id);
    }
  });

  els.openActivityBtn.addEventListener('click', () => {
    if (state.viewMode === 'activity' && !isMobileViewport()) {
      setViewMode('detail');
      renderTargetDetail();
      return;
    }
    setViewMode('activity');
    loadActivityFeed().catch((err) => showToast(err.message, true));
  });

  els.mobileActivityBackBtn.addEventListener('click', () => {
    setViewMode('detail');
    setMobileDetailOpen(false);
  });

  let activityDebounce = null;
  els.activitySearchInput.addEventListener('input', () => {
    clearTimeout(activityDebounce);
    activityDebounce = setTimeout(() => {
      loadActivityFeed().catch((err) => showToast(err.message, true));
    }, 180);
  });
  els.sidebarDensityToggle.addEventListener('click', () => {
    state.compactSidebar = !state.compactSidebar;
    localStorage.setItem('cordnotes_compact_sidebar', state.compactSidebar ? '1' : '0');
    applySidebarDensity();
  });

  els.activityIncludeArchived.addEventListener('click', () => {
    state.activityIncludeArchived = !state.activityIncludeArchived;
    loadActivityFeed().catch((err) => showToast(err.message, true));
  });

  els.compareTargetBtn.addEventListener('click', () => {
    openCompareModal().catch((err) => showToast(err.message, true));
  });
  els.compareCloseBtn.addEventListener('click', closeCompareModal);
  els.compareModal.addEventListener('click', (e) => {
    if (e.target === els.compareModal) closeCompareModal();
  });
  els.compareLeftSelect.addEventListener('change', () => {
    renderCompareView().catch((err) => showToast(err.message, true));
  });
  els.compareRightSelect.addEventListener('change', () => {
    renderCompareView().catch((err) => showToast(err.message, true));
  });
  els.compareSwapBtn.addEventListener('click', () => {
    const l = els.compareLeftSelect.value;
    const r = els.compareRightSelect.value;
    els.compareLeftSelect.value = r;
    els.compareRightSelect.value = l;
    renderCompareView().catch((err) => showToast(err.message, true));
  });
  els.compareMergeBtn.addEventListener('click', async () => {
    const destId = Number.parseInt(els.compareLeftSelect.value, 10);
    const sourceId = Number.parseInt(els.compareRightSelect.value, 10);
    if (!destId || !sourceId || destId === sourceId) return;
    const dest = state.targets.find((t) => t.id === destId);
    const source = state.targets.find((t) => t.id === sourceId);
    const ok = await showConfirmModal({
      title: 'Merge Tracked Users',
      message: `Move all notes, attachments, and history from "${source ? targetDisplayName(source) : sourceId}" into "${dest ? targetDisplayName(dest) : destId}" and delete the duplicate entry?`,
      confirmLabel: 'Merge Users',
    });
    if (!ok) return;
    try {
      const res = await api(`/api/targets/${destId}/merge`, {
        method: 'POST',
        body: JSON.stringify({ sourceTargetId: sourceId }),
      });
      closeCompareModal();
      await loadMetadata();
      await loadTargets();
      await selectTarget(destId);
      showToast(`Merged ${res.movedNotes ?? 0} notes into ${dest ? targetDisplayName(dest) : 'primary user'}`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.revisionsCloseBtn.addEventListener('click', closeRevisionsModal);
  els.revisionsModal.addEventListener('click', (e) => {
    if (e.target === els.revisionsModal) closeRevisionsModal();
  });

  els.openAdminBtn.addEventListener('click', openAdminModal);
  els.closeAdminBtn.addEventListener('click', closeAdminModal);
  els.adminModal.addEventListener('click', (e) => {
    if (e.target === els.adminModal) closeAdminModal();
  });

  els.openSettingsBtn.addEventListener('click', () => openSettingsModal());
  els.quickNewFolderBtn.addEventListener('click', () => openSettingsModal('folder'));
  els.manageFoldersShortcut.addEventListener('click', () => openSettingsModal('folder'));
  els.closeSettingsBtn.addEventListener('click', closeSettingsModal);
  els.settingsModal.addEventListener('click', (e) => {
    if (e.target === els.settingsModal) closeSettingsModal();
  });

  els.confirmCloseBtn.addEventListener('click', () => closeConfirmModal(false));
  els.confirmCancelBtn.addEventListener('click', () => closeConfirmModal(false));
  els.confirmOkBtn.addEventListener('click', () => closeConfirmModal(true));
  els.confirmModal.addEventListener('click', (e) => {
    if (e.target === els.confirmModal) closeConfirmModal(false);
  });

  els.linkCloseBtn.addEventListener('click', () => closeLinkModal(null));
  els.linkCancelBtn.addEventListener('click', () => closeLinkModal(null));
  els.linkModal.addEventListener('click', (e) => {
    if (e.target === els.linkModal) closeLinkModal(null);
  });
  els.linkForm.addEventListener('submit', (e) => {
    e.preventDefault();
    closeLinkModal({
      url: els.linkUrlInput.value.trim(),
      text: els.linkTextInput.value.trim(),
    });
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      if (!state.me?.authenticated) return;
      e.preventDefault();
      if (els.jumpModal.classList.contains('hidden')) {
        openJumpModal();
      } else {
        closeJumpModal();
      }
      return;
    }

    if (e.key === '/' && state.me?.authenticated) {
      const active = document.activeElement;
      const inInput =
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable);
      if (!inInput && els.settingsModal.classList.contains('hidden')) {
        e.preventDefault();
        openJumpModal();
        return;
      }
    }

    if (e.key !== 'Escape') return;
    if (!els.confirmModal.classList.contains('hidden')) {
      closeConfirmModal(false);
      return;
    }
    if (!els.linkModal.classList.contains('hidden')) {
      closeLinkModal(null);
      return;
    }
    if (!els.jumpModal.classList.contains('hidden')) {
      closeJumpModal();
      return;
    }
    if (!els.revisionsModal.classList.contains('hidden')) {
      closeRevisionsModal();
      return;
    }
    if (!els.compareModal.classList.contains('hidden')) {
      closeCompareModal();
      return;
    }
    if (!els.rosterModal.classList.contains('hidden')) {
      closeRosterModal();
      return;
    }
    if (!els.adminModal.classList.contains('hidden')) {
      closeAdminModal();
      return;
    }
    if (!els.settingsModal.classList.contains('hidden')) {
      closeSettingsModal();
    }
  });

  els.addCategoryForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = els.newCategoryName.value.trim();
    if (!name) return;
    try {
      await api('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ name, color: els.newCategoryColor.value }),
      });
      els.newCategoryName.value = '';
      await syncAfterSettingsChange();
      showToast(`Added category "${name}"`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.addFolderForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = els.newFolderName.value.trim();
    if (!name) return;
    try {
      await api('/api/folders', {
        method: 'POST',
        body: JSON.stringify({ name, color: els.newFolderColor.value }),
      });
      els.newFolderName.value = '';
      await syncAfterSettingsChange();
      showToast(`Added folder "${name}"`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.addTemplateForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = els.newTemplateName.value.trim();
    const content = els.newTemplateBody.value.trim();
    if (!name || !content) return;
    try {
      await api('/api/templates', {
        method: 'POST',
        body: JSON.stringify({
          name,
          category: els.newTemplateCategory.value,
          content,
        }),
      });
      els.newTemplateName.value = '';
      els.newTemplateBody.value = '';
      await syncAfterSettingsChange();
      showToast(`Added template "${name}"`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.addWhitelistForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const githubLogin = els.newWhitelistLogin.value.trim().replace(/^@+/, '');
    const discordUserId = els.newWhitelistDiscordId.value.trim();
    const note = els.newWhitelistNote.value.trim();
    if (!githubLogin) return;
    try {
      await api('/api/whitelist', {
        method: 'POST',
        body: JSON.stringify({ githubLogin, discordUserId, note }),
      });
      els.newWhitelistLogin.value = '';
      els.newWhitelistDiscordId.value = '';
      els.newWhitelistNote.value = '';
      await syncAfterSettingsChange();
      showToast(`Whitelisted @${githubLogin}`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.customAccentInput.addEventListener('input', () => {
    localStorage.setItem('cordnotes_accent', els.customAccentInput.value);
    applyThemeFromStorage();
  });

  els.resetAccentBtn.addEventListener('click', () => {
    localStorage.removeItem('cordnotes_accent');
    applyThemeFromStorage();
    showToast('Accent color reset to theme default');
  });

  els.openRosterBtn.addEventListener('click', () => {
    openRosterModal().catch((err) => showToast(err.message, true));
  });
  els.rosterCloseBtn.addEventListener('click', closeRosterModal);
  els.rosterModal.addEventListener('click', (e) => {
    if (e.target === els.rosterModal) closeRosterModal();
  });
  els.rosterGuildSelect.addEventListener('change', () => {
    loadRosterMembersForGuild(els.rosterGuildSelect.value).catch((err) => showToast(err.message, true));
  });
  els.rosterSearchInput.addEventListener('input', renderRosterMembers);

  els.importBackupInput.addEventListener('change', async () => {
    const file = els.importBackupInput.files?.[0];
    els.importBackupInput.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api('/api/import', {
        method: 'POST',
        body: JSON.stringify(parsed),
      });
      await syncAfterSettingsChange();
      showToast(
        `Imported ${res.importedTargets} users, ${res.importedNotes} notes, ${res.importedFolders} folders`,
      );
    } catch (err) {
      showToast(err.message || 'Failed to import backup JSON', true);
    }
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

  els.detailFolderSelect.addEventListener('change', () => {
    assignTargetFolder(els.detailFolderSelect.value).catch((err) => showToast(err.message, true));
  });

  els.saveProfileBtn.addEventListener('click', () => {
    saveProfileDetails().catch((err) => showToast(err.message, true));
  });

  els.copyIdBtn.addEventListener('click', async () => {
    if (!state.selectedTarget) return;
    await navigator.clipboard.writeText(state.selectedTarget.discordUserId);
    showToast('Discord User ID copied');
  });

  els.copyMentionBtn.addEventListener('click', async () => {
    if (!state.selectedTarget) return;
    await navigator.clipboard.writeText(`<@${state.selectedTarget.discordUserId}>`);
    showToast('Discord mention copied');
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

  els.noteFilesInput.addEventListener('change', () => {
    const picked = Array.from(els.noteFilesInput.files || []);
    els.noteFilesInput.value = '';
    if (picked.length === 0) return;
    addPendingFiles(picked);
  });

  els.noteForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const payload = getEditorPayload(els.noteEditor);
    if (!payload.content && state.pendingFiles.length === 0) {
      showToast('Please enter a note or attach a file.', true);
      return;
    }
    const category = els.noteCategorySelect.value;
    createNote(payload, category, state.composerPinned, [...state.pendingFiles]).catch((err) =>
      showToast(err.message, true),
    );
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
    const params = new URLSearchParams(window.location.search);
    const isSigningInRedirect = params.get('auth_status') === 'signed_in';
    const discordStatus = params.get('discord_status');
    const discordError = params.get('discord_error');
    if (isSigningInRedirect) {
      showRedirectScreen({
        title: 'Signed in — Redirecting…',
        subtitle: 'Loading your CordNotes workspace.',
      });
      window.history.replaceState({}, '', '/');
    } else if (discordStatus || discordError) {
      window.history.replaceState({}, '', '/');
    }

    syncPrettySelect(els.noteSortSelect);

    const meData = await api('/api/me');
    state.me = meData;
    if (!meData.authenticated) {
      renderAuthView(meData);
      return;
    }

    if (isSigningInRedirect) {
      await new Promise((r) => setTimeout(r, 450));
    }

    renderAppView();
    await loadMetadata();
    populateCategorySelect(els.noteCategorySelect, '');
    updateComposerCategoryDot();
    await loadTargets();
    if (state.targets.length > 0 && !state.selectedTargetId && !isMobileViewport()) {
      await selectTarget(state.targets[0].id);
    } else {
      renderTargetDetail();
    }

    if (discordStatus === 'connected') {
      showToast('Discord account connected!');
    } else if (discordError) {
      const errMap = {
        discord_oauth_not_configured: 'Discord OAuth client credentials are not configured yet.',
        discord_id_mismatch: 'Your connected Discord account did not match the ID bound to your whitelist entry.',
        access_denied: 'Discord connection was cancelled.',
      };
      showToast(errMap[discordError] || `Discord connect error: ${discordError}`, true);
    }

    // Automatically refresh Discord profiles on page load and every 10 minutes
    clearInterval(state.refreshTimer);
    if (meData.config?.discordLookupConfigured) {
      syncAllDiscordProfiles();
      state.refreshTimer = setInterval(syncAllDiscordProfiles, 10 * 60 * 1000);
    }
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    els.installAppBtn.classList.remove('hidden');
  });

  window.addEventListener('appinstalled', () => {
    state.deferredInstallPrompt = null;
    els.installAppBtn.classList.add('hidden');
  });

  els.installAppBtn.addEventListener('click', async () => {
    const promptEvent = state.deferredInstallPrompt;
    if (!promptEvent) return;
    promptEvent.prompt();
    try {
      await promptEvent.userChoice;
    } finally {
      state.deferredInstallPrompt = null;
      els.installAppBtn.classList.add('hidden');
    }
  });

  init().catch((err) => {
    showToast(err.message || 'Failed to load application', true);
  });
})();
