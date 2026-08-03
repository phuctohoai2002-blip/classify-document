/* ==========================================================
   KNOWLEDGE VAULT — MAIN APP
========================================================== */

"use strict";

(() => {
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const storage = () => window.KnowledgeVaultStorage;

  const state = {
    bookmarks: [],
    folders: [],
    view: "dashboard",
    search: "",
    folderLevel1Filter: "all",
    folderLevel2Filter: "all",
    folderLevel3Filter: "all",
    sourceFilter: "all",
    sort: "newest",
    viewMode: "grid",
    expandedFolderIds: new Set(),
    selectedIds: new Set(),
    editingBookmarkId: null,
    editingFolderId: null,
    confirmAction: null
  };

  const viewMeta = {
    dashboard: [
      "Kho kiến thức của bạn",
      "Lưu mọi tài nguyên hữu ích vào đúng thư mục để tìm lại trong vài giây.",
      "Tài liệu gần đây",
      true
    ],
    library: [
      "Thư viện",
      "Toàn bộ tài liệu chưa lưu trữ.",
      "Tất cả tài liệu",
      false
    ],
    inbox: [
      "Chưa phân loại",
      "Các tài liệu chưa được đặt vào folder.",
      "Tài liệu chưa phân loại",
      false
    ],
    favorites: [
      "Yêu thích",
      "Những tài liệu quan trọng đã đánh dấu sao.",
      "Tài liệu yêu thích",
      false
    ],
    archive: [
      "Lưu trữ",
      "Các tài liệu đã được đưa ra khỏi thư viện chính.",
      "Tài liệu đã lưu trữ",
      false
    ],
    folder: [
      "Folder",
      "Tài liệu trong folder đã chọn.",
      "Tài liệu trong folder",
      false
    ]
  };

  const clean = value => String(value ?? "").replace(/\s+/g, " ").trim();
  const normalize = value => clean(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const escapeHtml = value => {
    const element = document.createElement("div");
    element.textContent = String(value ?? "");
    return element.innerHTML;
  };

  function formatTime(value) {
    const time = new Date(value).getTime();
    if (!time) return "";

    const difference = Date.now() - time;
    if (difference < 60_000) return "Vừa xong";
    if (difference < 3_600_000) return `${Math.max(1, Math.floor(difference / 60_000))} phút trước`;
    if (difference < 86_400_000) return `${Math.max(1, Math.floor(difference / 3_600_000))} giờ trước`;
    if (difference < 604_800_000) return `${Math.max(1, Math.floor(difference / 86_400_000))} ngày trước`;

    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }).format(new Date(time));
  }

  function load() {
    state.bookmarks = storage().getAll();
    state.folders = storage().getFolders();

    const ui = storage().ui();
    state.view = viewMeta[ui.view] ? ui.view : "dashboard";
    state.sort = ["newest", "oldest", "title-asc", "title-desc"].includes(ui.sort)
      ? ui.sort
      : "newest";
    state.viewMode = ui.viewMode === "list" ? "list" : "grid";
    state.folderLevel1Filter = ui.folderLevel1Filter || "all";
    state.folderLevel2Filter = ui.folderLevel2Filter || "all";
    state.folderLevel3Filter = ui.folderLevel3Filter || "all";
    state.sourceFilter = ui.sourceFilter || "all";
    state.expandedFolderIds = new Set(Array.isArray(ui.expandedFolderIds) ? ui.expandedFolderIds : []);

    const existingBookmarkIds = new Set(state.bookmarks.map(bookmark => bookmark.id));
    state.selectedIds = new Set([...state.selectedIds].filter(id => existingBookmarkIds.has(id)));
  }

  function saveUi() {
    storage().saveUi({
      view: state.view,
      sort: state.sort,
      viewMode: state.viewMode,
      folderLevel1Filter: state.folderLevel1Filter,
      folderLevel2Filter: state.folderLevel2Filter,
      folderLevel3Filter: state.folderLevel3Filter,
      sourceFilter: state.sourceFilter,
      expandedFolderIds: [...state.expandedFolderIds]
    });
  }

  function toast(message, type = "success") {
    const element = document.createElement("div");
    element.className = `toast ${type}`;
    element.innerHTML = `
      <b>${type === "error" ? "!" : type === "warning" ? "⚠" : "✓"}</b>
      <div><strong>Knowledge Vault</strong><small>${escapeHtml(message)}</small></div>
      <button type="button" aria-label="Đóng">×</button>
    `;

    $("#toastContainer").appendChild(element);
    element.querySelector("button").onclick = () => element.remove();
    setTimeout(() => element.remove(), 3400);
  }

  function openModal(selector) {
    $(selector).classList.remove("hidden");
    document.body.classList.add("modal-open");
  }

  function closeModal(selector) {
    $(selector).classList.add("hidden");
    if (!$$('.modal-overlay:not(.hidden)').length) document.body.classList.remove("modal-open");
  }

  function confirmBox(title, message, action, label = "Xác nhận") {
    state.confirmAction = action;
    $("#confirmTitle").textContent = title;
    $("#confirmMessage").textContent = message;
    $("#confirmActionButton").textContent = label;
    openModal("#confirmModal");
  }

  function clearFolderFilters() {
    state.folderLevel1Filter = "all";
    state.folderLevel2Filter = "all";
    state.folderLevel3Filter = "all";
  }

  function getRoots() {
    return state.folders
      .filter(folder => folder.level === 1)
      .sort((a, b) => a.name.localeCompare(b.name, "vi"));
  }

  function getChildren(parentId) {
    return state.folders
      .filter(folder => folder.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name, "vi"));
  }

  function getSelectedFolderId() {
    if (state.folderLevel3Filter !== "all") return state.folderLevel3Filter;
    if (state.folderLevel2Filter !== "all") return state.folderLevel2Filter;
    if (!["all", "none"].includes(state.folderLevel1Filter)) return state.folderLevel1Filter;
    return null;
  }

  function folderCount(folderId) {
    const ids = new Set([folderId, ...storage().descendants(folderId, state.folders)]);
    return state.bookmarks.filter(bookmark => !bookmark.archived && ids.has(bookmark.folderId)).length;
  }

  function stats() {
    const result = storage().stats();
    $("#totalStat").textContent = result.total;
    $("#folderStat").textContent = result.folders;
    $("#tagStat").textContent = result.tags;
    $("#favoriteStat").textContent = result.favorites;
    $("#libraryCount").textContent = result.total;
    $("#inboxCount").textContent = result.inbox;
    $("#favoriteCount").textContent = result.favorites;
    $("#archiveCount").textContent = result.archive;

    const usage = storage().usage();
    $("#storageUsageText").textContent = usage.bytes < 1024 ? `${usage.bytes} B` : `${usage.kb} KB`;
    $("#storageUsageBar").style.width = `${Math.min(100, usage.bytes / (5 * 1024 * 1024) * 100)}%`;
  }

  function selectFolder(folder) {
    const levels = storage().getFolderLevels(folder.id, state.folders);
    state.view = "folder";
    state.folderLevel1Filter = levels.level1?.id || "all";
    state.folderLevel2Filter = levels.level2?.id || "all";
    state.folderLevel3Filter = levels.level3?.id || "all";

    [levels.level1?.id, levels.level2?.id].filter(Boolean).forEach(id => state.expandedFolderIds.add(id));
    state.selectedIds.clear();
    saveUi();
    render();
  }

  function createFolderNode(folder) {
    const node = document.createElement("div");
    node.className = "folder-node";

    const children = getChildren(folder.id);
    const expanded = state.expandedFolderIds.has(folder.id);
    const selectedFolderId = getSelectedFolderId();

    const row = document.createElement("div");
    row.className = `folder-row ${selectedFolderId === folder.id ? "active" : ""}`;
    row.dataset.level = String(folder.level);

    const toggle = children.length
      ? document.createElement("button")
      : document.createElement("span");

    toggle.className = children.length
      ? `folder-toggle ${expanded ? "expanded" : ""}`
      : "folder-toggle-spacer";

    if (children.length) {
      toggle.type = "button";
      toggle.textContent = "›";
      toggle.title = expanded ? "Thu gọn" : "Mở folder con";
      toggle.onclick = event => {
        event.stopPropagation();
        if (expanded) state.expandedFolderIds.delete(folder.id);
        else state.expandedFolderIds.add(folder.id);
        saveUi();
        renderFolderTree();
      };
    }

    const main = document.createElement("button");
    main.className = "folder-main";
    main.type = "button";
    main.innerHTML = `
      <span class="folder-icon">${folder.level === 1 ? "📁" : "📂"}</span>
      <span class="folder-name">${escapeHtml(folder.name)}</span>
    `;
    main.onclick = () => selectFolder(folder);

    const count = document.createElement("span");
    count.className = "folder-count";
    count.textContent = String(folderCount(folder.id));
    count.title = "Số tài liệu trong folder và folder con";

    const tools = document.createElement("span");
    tools.className = "folder-tools";
    tools.innerHTML = `
      <button type="button" data-action="add" title="Tạo folder con">＋</button>
      <button type="button" data-action="edit" title="Chỉnh sửa">✎</button>
      <button type="button" data-action="delete" title="Xóa">×</button>
    `;

    const addButton = tools.querySelector('[data-action="add"]');
    addButton.disabled = folder.level >= 3;
    addButton.onclick = event => {
      event.stopPropagation();
      openFolderForm(null, folder);
    };

    tools.querySelector('[data-action="edit"]').onclick = event => {
      event.stopPropagation();
      openFolderForm(folder);
    };

    tools.querySelector('[data-action="delete"]').onclick = event => {
      event.stopPropagation();
      confirmBox(
        "Xóa folder",
        `Xóa “${folder.name}” và toàn bộ folder con? Tài liệu sẽ được chuyển về Chưa phân loại.`,
        () => {
          storage().removeFolder(folder.id);
          state.expandedFolderIds.delete(folder.id);
          clearFolderFilters();
          state.view = "library";
          load();
          render();
          toast("Đã xóa folder.");
        },
        "Xóa"
      );
    };

    row.append(toggle, main, count, tools);
    node.appendChild(row);

    if (children.length && expanded) {
      const childContainer = document.createElement("div");
      childContainer.className = "folder-children";
      children.forEach(child => childContainer.appendChild(createFolderNode(child)));
      node.appendChild(childContainer);
    }

    return node;
  }

  function renderFolderTree() {
    const container = $("#folderTree");
    container.innerHTML = "";

    const roots = getRoots();
    if (!roots.length) {
      container.innerHTML = '<p class="folder-empty">Chưa có folder. Bấm ＋ để tạo.</p>';
      return;
    }

    roots.forEach(folder => container.appendChild(createFolderNode(folder)));
  }

  function renderQuickSources() {
    const container = $("#sourceQuickList");
    container.innerHTML = "";

    storage().sources().slice(0, 8).forEach(source => {
      const button = document.createElement("button");
      button.className = `source-chip ${state.sourceFilter === source.name ? "active" : ""}`;
      button.type = "button";
      button.textContent = `${source.name} ${source.count}`;
      button.onclick = () => {
        state.sourceFilter = state.sourceFilter === source.name ? "all" : source.name;
        state.selectedIds.clear();
        saveUi();
        render();
      };
      container.appendChild(button);
    });
  }

  function appendOption(select, value, label) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
  }

  function fillFolderFilters() {
    const level1Select = $("#folderLevel1Filter");
    const level2Select = $("#folderLevel2Filter");
    const level3Select = $("#folderLevel3Filter");

    level1Select.innerHTML = "";
    appendOption(level1Select, "all", "Folder cấp 1");
    appendOption(level1Select, "none", "Chưa phân loại");
    getRoots().forEach(folder => appendOption(level1Select, folder.id, folder.name));

    if (![...level1Select.options].some(option => option.value === state.folderLevel1Filter)) {
      state.folderLevel1Filter = "all";
    }
    level1Select.value = state.folderLevel1Filter;

    level2Select.innerHTML = "";
    appendOption(level2Select, "all", "Folder cấp 2");
    const level1Selected = !["all", "none"].includes(state.folderLevel1Filter);
    const level2Folders = level1Selected ? getChildren(state.folderLevel1Filter) : [];
    level2Folders.forEach(folder => appendOption(level2Select, folder.id, folder.name));
    level2Select.disabled = !level1Selected || !level2Folders.length;

    if (![...level2Select.options].some(option => option.value === state.folderLevel2Filter)) {
      state.folderLevel2Filter = "all";
    }
    level2Select.value = state.folderLevel2Filter;

    level3Select.innerHTML = "";
    appendOption(level3Select, "all", "Folder cấp 3");
    const level2Selected = state.folderLevel2Filter !== "all";
    const level3Folders = level2Selected ? getChildren(state.folderLevel2Filter) : [];
    level3Folders.forEach(folder => appendOption(level3Select, folder.id, folder.name));
    level3Select.disabled = !level2Selected || !level3Folders.length;

    if (![...level3Select.options].some(option => option.value === state.folderLevel3Filter)) {
      state.folderLevel3Filter = "all";
    }
    level3Select.value = state.folderLevel3Filter;
  }

  function fillSourceFilter() {
    const select = $("#sourceFilter");
    const current = state.sourceFilter;
    select.innerHTML = '<option value="all">Tất cả nguồn</option>';
    storage().sources().forEach(source => appendOption(select, source.name, `${source.name} (${source.count})`));
    state.sourceFilter = [...select.options].some(option => option.value === current) ? current : "all";
    select.value = state.sourceFilter;
  }

  function matchesView(bookmark) {
    if (state.view === "archive") return bookmark.archived;
    if (state.view === "favorites") return !bookmark.archived && bookmark.favorite;
    if (state.view === "inbox") return !bookmark.archived && !bookmark.folderId;
    return !bookmark.archived;
  }

  function matchesFolderFilters(bookmark) {
    if (state.folderLevel1Filter === "none") return !bookmark.folderId;
    if (state.folderLevel1Filter === "all") return true;
    if (!bookmark.folderId) return false;

    const levels = storage().getFolderLevels(bookmark.folderId, state.folders);
    if (levels.level1?.id !== state.folderLevel1Filter) return false;
    if (state.folderLevel2Filter !== "all" && levels.level2?.id !== state.folderLevel2Filter) return false;
    if (state.folderLevel3Filter !== "all" && levels.level3?.id !== state.folderLevel3Filter) return false;
    return true;
  }

  function visible() {
    let rows = state.bookmarks.filter(matchesView).filter(matchesFolderFilters);

    if (state.sourceFilter !== "all") {
      rows = rows.filter(bookmark => bookmark.source === state.sourceFilter);
    }

    if (state.search) {
      const query = normalize(state.search);
      rows = rows.filter(bookmark => normalize([
        bookmark.title,
        bookmark.url,
        bookmark.description,
        bookmark.source,
        bookmark.tags.join(" "),
        storage().folderPath(bookmark.folderId, state.folders)
      ].join(" ")).includes(query));
    }

    rows.sort((a, b) => {
      if (state.sort === "oldest") return new Date(a.createdAt) - new Date(b.createdAt);
      if (state.sort === "title-asc") return a.title.localeCompare(b.title, "vi", { sensitivity: "base" });
      if (state.sort === "title-desc") return b.title.localeCompare(a.title, "vi", { sensitivity: "base" });
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return rows;
  }

  async function copyText(value) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return;
    }

    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }

  function createCard(bookmark) {
    const fragment = $("#bookmarkCardTemplate").content.cloneNode(true);
    const card = fragment.querySelector(".bookmark-card");
    const favoriteButton = card.querySelector(".favorite-button");
    const menu = card.querySelector(".card-menu");
    const checkbox = card.querySelector(".bookmark-select-checkbox");

    card.dataset.bookmarkId = bookmark.id;
    card.classList.toggle("is-selected", state.selectedIds.has(bookmark.id));
    checkbox.checked = state.selectedIds.has(bookmark.id);
    checkbox.onchange = () => {
      if (checkbox.checked) state.selectedIds.add(bookmark.id);
      else state.selectedIds.delete(bookmark.id);
      card.classList.toggle("is-selected", checkbox.checked);
      updateBulkSelectionUI();
    };

    const title = card.querySelector(".bookmark-title");
    title.textContent = bookmark.title;
    title.href = bookmark.url;
    card.querySelector(".bookmark-domain").textContent = bookmark.domain;
    card.querySelector(".bookmark-description").textContent = bookmark.description || "Chưa có ghi chú.";

    const path = storage().folderPath(bookmark.folderId, state.folders);
    card.querySelector(".folder-path").textContent = path ? `📁 ${path}` : "⌁ Chưa phân loại";
    card.querySelector(".source-badge").textContent = bookmark.source;
    card.querySelector(".bookmark-time").textContent = formatTime(bookmark.createdAt);

    const tags = card.querySelector(".tag-list");
    bookmark.tags.slice(0, 6).forEach(tag => {
      const element = document.createElement("span");
      element.textContent = tag;
      tags.appendChild(element);
    });

    const image = card.querySelector(".favicon");
    const fallback = card.querySelector(".favicon-fallback");
    image.src = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(bookmark.domain)}&sz=64`;
    image.onload = () => fallback.classList.add("hidden");
    image.onerror = () => image.classList.add("hidden");

    favoriteButton.textContent = bookmark.favorite ? "★" : "☆";
    favoriteButton.classList.toggle("active", bookmark.favorite);
    favoriteButton.onclick = () => {
      storage().toggleFavorite(bookmark.id);
      load();
      render();
    };

    card.querySelector(".more-button").onclick = event => {
      event.stopPropagation();
      $$(".card-menu").forEach(item => item !== menu && item.classList.add("hidden"));
      menu.classList.toggle("hidden");
    };

    menu.onclick = async event => {
      const action = event.target.dataset.action;
      if (!action) return;
      menu.classList.add("hidden");

      if (action === "open") window.open(bookmark.url, "_blank", "noopener,noreferrer");
      if (action === "copy") {
        try {
          await copyText(bookmark.url);
          toast("Đã sao chép URL.");
        } catch {
          toast("Không thể sao chép URL.", "error");
        }
      }
      if (action === "edit") openBookmarkForm(bookmark);
      if (action === "archive") {
        const updated = storage().toggleArchive(bookmark.id);
        state.selectedIds.delete(bookmark.id);
        load();
        render();
        toast(updated.archived ? "Đã lưu trữ tài liệu." : "Đã khôi phục tài liệu.");
      }
      if (action === "delete") {
        confirmBox(
          "Xóa tài liệu",
          `Xóa “${bookmark.title}”?`,
          () => {
            storage().removeBookmark(bookmark.id);
            state.selectedIds.delete(bookmark.id);
            load();
            render();
            toast("Đã xóa tài liệu.");
          },
          "Xóa"
        );
      }
    };

    return fragment;
  }

  function renderCards() {
    const rows = visible();
    const container = $("#bookmarkGrid");
    container.innerHTML = "";
    container.classList.toggle("list-view", state.viewMode === "list");
    rows.forEach(bookmark => container.appendChild(createCard(bookmark)));

    $("#resultCountText").textContent = `${rows.length} tài liệu`;
    const empty = !rows.length;
    container.classList.toggle("hidden", empty);
    $("#emptyState").classList.toggle("hidden", !empty);

    if (state.search) {
      $("#emptyTitle").textContent = "Không tìm thấy kết quả";
      $("#emptyDescription").textContent = "Thử thay đổi từ khóa hoặc bộ lọc.";
    } else if (state.view === "favorites") {
      $("#emptyTitle").textContent = "Chưa có tài liệu yêu thích";
      $("#emptyDescription").textContent = "Đánh dấu sao cho tài liệu quan trọng.";
    } else if (state.view === "archive") {
      $("#emptyTitle").textContent = "Kho lưu trữ đang trống";
      $("#emptyDescription").textContent = "Tài liệu đã lưu trữ sẽ hiển thị tại đây.";
    } else {
      $("#emptyTitle").textContent = "Chưa có tài liệu";
      $("#emptyDescription").textContent = "Thêm tài liệu đầu tiên hoặc import từ CSV/JSON.";
    }

    updateBulkSelectionUI();
  }

  function renderHeader() {
    const meta = viewMeta[state.view] || viewMeta.dashboard;
    const selectedFolderId = getSelectedFolderId();
    $("#pageTitle").textContent = state.view === "folder" && selectedFolderId
      ? storage().getFolder(selectedFolderId)?.name || "Folder"
      : meta[0];
    $("#pageDescription").textContent = meta[1];
    $("#collectionTitle").textContent = meta[2];
    $("#dashboardStats").classList.toggle("hidden", !meta[3]);
    $$(".nav-item[data-view]").forEach(item => item.classList.toggle("active", item.dataset.view === state.view));
  }

  function renderChips() {
    const items = [];
    if (state.search) items.push(["search", `Tìm: ${state.search}`]);

    if (state.folderLevel1Filter === "none") {
      items.push(["folder1", "Chưa phân loại"]);
    } else {
      const folder1 = storage().getFolder(state.folderLevel1Filter);
      const folder2 = storage().getFolder(state.folderLevel2Filter);
      const folder3 = storage().getFolder(state.folderLevel3Filter);
      if (folder1) items.push(["folder1", `Cấp 1: ${folder1.name}`]);
      if (folder2) items.push(["folder2", `Cấp 2: ${folder2.name}`]);
      if (folder3) items.push(["folder3", `Cấp 3: ${folder3.name}`]);
    }

    if (state.sourceFilter !== "all") items.push(["source", `Nguồn: ${state.sourceFilter}`]);

    const container = $("#filterChips");
    container.innerHTML = "";

    items.forEach(([key, value]) => {
      const chip = document.createElement("span");
      chip.className = "filter-chip";
      chip.innerHTML = `${escapeHtml(value)} <button type="button">×</button>`;
      chip.querySelector("button").onclick = () => {
        if (key === "search") {
          state.search = "";
          $("#searchInput").value = "";
        }
        if (key === "folder1") clearFolderFilters();
        if (key === "folder2") {
          state.folderLevel2Filter = "all";
          state.folderLevel3Filter = "all";
        }
        if (key === "folder3") state.folderLevel3Filter = "all";
        if (key === "source") state.sourceFilter = "all";
        state.selectedIds.clear();
        saveUi();
        render();
      };
      container.appendChild(chip);
    });

    $("#activeFilters").classList.toggle("hidden", !items.length);
    $("#clearSearchButton").classList.toggle("hidden", !state.search);
  }

  function updateBulkSelectionUI() {
    const visibleIds = visible().map(bookmark => bookmark.id);
    const selectedVisibleCount = visibleIds.filter(id => state.selectedIds.has(id)).length;
    const selectAll = $("#selectAllVisibleCheckbox");

    selectAll.checked = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;
    selectAll.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < visibleIds.length;
    selectAll.disabled = visibleIds.length === 0;

    $("#bulkSelectionActions").classList.toggle("hidden", state.selectedIds.size === 0);
    $("#selectedCountText").textContent = `${state.selectedIds.size} tài liệu đã chọn`;
  }

  function render() {
    stats();
    renderHeader();
    renderFolderTree();
    renderQuickSources();
    fillFolderFilters();
    fillSourceFilter();
    $("#sortFilter").value = state.sort;
    renderChips();
    renderCards();
    $("#toggleViewButton").textContent = state.viewMode === "grid" ? "▦" : "☷";
  }

  function fillBookmarkFolderSelects(selectedFolderId = null) {
    const level1Select = $("#bookmarkFolderLevel1");
    const level2Select = $("#bookmarkFolderLevel2");
    const level3Select = $("#bookmarkFolderLevel3");
    const levels = storage().getFolderLevels(selectedFolderId, state.folders);

    level1Select.innerHTML = '<option value="">Chưa phân loại</option>';
    getRoots().forEach(folder => appendOption(level1Select, folder.id, folder.name));
    level1Select.value = levels.level1?.id || "";

    level2Select.innerHTML = '<option value="">Không chọn</option>';
    const level2Folders = level1Select.value ? getChildren(level1Select.value) : [];
    level2Folders.forEach(folder => appendOption(level2Select, folder.id, folder.name));
    level2Select.disabled = !level1Select.value || !level2Folders.length;
    level2Select.value = levels.level2?.id || "";

    level3Select.innerHTML = '<option value="">Không chọn</option>';
    const level3Folders = level2Select.value ? getChildren(level2Select.value) : [];
    level3Folders.forEach(folder => appendOption(level3Select, folder.id, folder.name));
    level3Select.disabled = !level2Select.value || !level3Folders.length;
    level3Select.value = levels.level3?.id || "";
  }

  function refreshBookmarkLevel2() {
    const level1Id = $("#bookmarkFolderLevel1").value;
    const select = $("#bookmarkFolderLevel2");
    select.innerHTML = '<option value="">Không chọn</option>';
    const folders = level1Id ? getChildren(level1Id) : [];
    folders.forEach(folder => appendOption(select, folder.id, folder.name));
    select.disabled = !level1Id || !folders.length;
    $("#bookmarkFolderLevel3").innerHTML = '<option value="">Không chọn</option>';
    $("#bookmarkFolderLevel3").disabled = true;
  }

  function refreshBookmarkLevel3() {
    const level2Id = $("#bookmarkFolderLevel2").value;
    const select = $("#bookmarkFolderLevel3");
    select.innerHTML = '<option value="">Không chọn</option>';
    const folders = level2Id ? getChildren(level2Id) : [];
    folders.forEach(folder => appendOption(select, folder.id, folder.name));
    select.disabled = !level2Id || !folders.length;
  }

  function openBookmarkForm(bookmark = null) {
    state.editingBookmarkId = bookmark?.id || null;
    $("#bookmarkForm").reset();
    $("#bookmarkUrlError").textContent = "";
    $("#bookmarkModalTitle").textContent = bookmark ? "Chỉnh sửa tài liệu" : "Thêm tài liệu";
    $("#saveBookmarkButton").textContent = bookmark ? "Lưu thay đổi" : "Lưu tài liệu";
    fillBookmarkFolderSelects(bookmark?.folderId || null);

    if (bookmark) {
      $("#bookmarkId").value = bookmark.id;
      $("#bookmarkUrl").value = bookmark.url;
      $("#bookmarkTitle").value = bookmark.title;
      $("#bookmarkSource").value = bookmark.source;
      $("#bookmarkTags").value = bookmark.tags.join(", ");
      $("#bookmarkDescription").value = bookmark.description;
      $("#bookmarkFavorite").checked = bookmark.favorite;
    } else {
      $("#bookmarkId").value = "";
      $("#bookmarkSource").value = "Website";
    }

    $("#descriptionCounter").textContent = `${$("#bookmarkDescription").value.length}/1000`;
    openModal("#bookmarkModal");
    setTimeout(() => $("#bookmarkUrl").focus(), 0);
  }

  function saveBookmark(event) {
    event.preventDefault();

    try {
      const url = storage().normalizeUrl($("#bookmarkUrl").value);
      const folderId = $("#bookmarkFolderLevel3").value ||
        $("#bookmarkFolderLevel2").value ||
        $("#bookmarkFolderLevel1").value ||
        null;

      const payload = {
        url,
        title: clean($("#bookmarkTitle").value),
        source: $("#bookmarkSource").value || storage().detectSource(url),
        folderId,
        tags: $("#bookmarkTags").value,
        description: $("#bookmarkDescription").value,
        favorite: $("#bookmarkFavorite").checked,
        captureMethod: "manual"
      };

      const bookmark = state.editingBookmarkId
        ? storage().updateBookmark(state.editingBookmarkId, payload)
        : storage().addBookmark(payload);

      closeModal("#bookmarkModal");
      load();
      render();
      toast(`Đã lưu “${bookmark.title}”.`);
    } catch (error) {
      $("#bookmarkUrlError").textContent = error.message;
    }
  }

  function fillFolderParentLevel1(selectedId = "") {
    const select = $("#folderParentLevel1");
    select.innerHTML = "";
    getRoots()
      .filter(folder => folder.id !== state.editingFolderId)
      .forEach(folder => appendOption(select, folder.id, folder.name));
    if (selectedId && [...select.options].some(option => option.value === selectedId)) select.value = selectedId;
  }

  function fillFolderParentLevel2(level1Id, selectedId = "") {
    const select = $("#folderParentLevel2");
    select.innerHTML = "";
    getChildren(level1Id)
      .filter(folder => folder.id !== state.editingFolderId)
      .forEach(folder => appendOption(select, folder.id, folder.name));
    if (selectedId && [...select.options].some(option => option.value === selectedId)) select.value = selectedId;
  }

  function refreshFolderParentFields() {
    const level = Number($("#folderLevel").value);
    $("#folderParentLevel1Field").classList.toggle("hidden", level < 2);
    $("#folderParentLevel2Field").classList.toggle("hidden", level < 3);

    if (level >= 2 && !$("#folderParentLevel1").options.length) fillFolderParentLevel1();
    if (level >= 3) fillFolderParentLevel2($("#folderParentLevel1").value);
  }

  function openFolderForm(folder = null, parentFolder = null) {
    state.editingFolderId = folder?.id || null;
    $("#folderForm").reset();
    $("#folderNameError").textContent = "";
    $("#folderModalTitle").textContent = folder ? "Chỉnh sửa folder" : "Tạo folder";

    const parentLevels = folder
      ? storage().getFolderLevels(folder.parentId, state.folders)
      : parentFolder
        ? storage().getFolderLevels(parentFolder.id, state.folders)
        : { level1: null, level2: null };

    const targetLevel = folder?.level || (parentFolder ? Math.min(3, parentFolder.level + 1) : 1);
    $("#folderId").value = folder?.id || "";
    $("#folderLevel").value = String(targetLevel);
    $("#folderName").value = folder?.name || "";

    fillFolderParentLevel1(parentLevels.level1?.id || (parentFolder?.level === 1 ? parentFolder.id : ""));
    fillFolderParentLevel2(
      $("#folderParentLevel1").value,
      parentLevels.level2?.id || (parentFolder?.level === 2 ? parentFolder.id : "")
    );
    refreshFolderParentFields();

    openModal("#folderModal");
    setTimeout(() => $("#folderName").focus(), 0);
  }

  function saveFolder(event) {
    event.preventDefault();

    try {
      const level = Number($("#folderLevel").value);
      let parentId = null;
      if (level === 2) parentId = $("#folderParentLevel1").value || null;
      if (level === 3) parentId = $("#folderParentLevel2").value || null;

      if (level >= 2 && !parentId) throw new Error(`Hãy chọn folder cha cho cấp ${level}.`);

      const payload = {
        name: $("#folderName").value,
        parentId
      };

      const folder = state.editingFolderId
        ? storage().updateFolder(state.editingFolderId, payload)
        : storage().addFolder(payload);

      if (folder.parentId) state.expandedFolderIds.add(folder.parentId);
      closeModal("#folderModal");
      load();
      render();
      toast("Đã lưu folder.");
    } catch (error) {
      $("#folderNameError").textContent = error.message;
    }
  }

  function selectAllVisible(checked) {
    const visibleIds = visible().map(bookmark => bookmark.id);
    visibleIds.forEach(id => checked ? state.selectedIds.add(id) : state.selectedIds.delete(id));
    renderCards();
  }

  function bulkDelete() {
    const count = state.selectedIds.size;
    if (!count) return;

    confirmBox(
      "Xóa nhiều tài liệu",
      `Xóa ${count} tài liệu đã chọn? Thao tác này không thể hoàn tác.`,
      () => {
        const removed = storage().removeBookmarks([...state.selectedIds]);
        state.selectedIds.clear();
        load();
        render();
        toast(`Đã xóa ${removed} tài liệu.`);
      },
      `Xóa ${count} tài liệu`
    );
  }

  function bind() {
    $("#openBookmarkButton").onclick = () => openBookmarkForm();
    $("#emptyAddButton").onclick = () => openBookmarkForm();
    $("#closeBookmarkModalButton").onclick = () => closeModal("#bookmarkModal");
    $("#cancelBookmarkButton").onclick = () => closeModal("#bookmarkModal");
    $("#bookmarkForm").onsubmit = saveBookmark;
    $("#bookmarkDescription").oninput = event => {
      $("#descriptionCounter").textContent = `${event.target.value.length}/1000`;
    };
    $("#bookmarkFolderLevel1").onchange = refreshBookmarkLevel2;
    $("#bookmarkFolderLevel2").onchange = refreshBookmarkLevel3;

    $("#bookmarkUrl").onblur = event => {
      try {
        const url = storage().normalizeUrl(event.target.value);
        event.target.value = url;
        $("#bookmarkSource").value = storage().detectSource(url);
        if (!$("#bookmarkTitle").value) $("#bookmarkTitle").value = new URL(url).hostname.replace(/^www\./, "");
      } catch {
        // Validate on submit.
      }
    };

    $("#addRootFolderButton").onclick = () => openFolderForm();
    $("#closeFolderModalButton").onclick = () => closeModal("#folderModal");
    $("#cancelFolderButton").onclick = () => closeModal("#folderModal");
    $("#folderForm").onsubmit = saveFolder;
    $("#folderLevel").onchange = refreshFolderParentFields;
    $("#folderParentLevel1").onchange = event => fillFolderParentLevel2(event.target.value);

    $$(".nav-item[data-view]").forEach(item => {
      item.onclick = () => {
        state.view = item.dataset.view;
        clearFolderFilters();
        state.selectedIds.clear();
        saveUi();
        render();
      };
    });

    $("#searchInput").oninput = event => {
      state.search = event.target.value;
      state.selectedIds.clear();
      render();
    };
    $("#clearSearchButton").onclick = () => {
      state.search = "";
      $("#searchInput").value = "";
      state.selectedIds.clear();
      render();
    };

    $("#folderLevel1Filter").onchange = event => {
      state.folderLevel1Filter = event.target.value;
      state.folderLevel2Filter = "all";
      state.folderLevel3Filter = "all";
      if (state.view === "folder" && event.target.value === "all") state.view = "library";
      state.selectedIds.clear();
      saveUi();
      render();
    };

    $("#folderLevel2Filter").onchange = event => {
      state.folderLevel2Filter = event.target.value;
      state.folderLevel3Filter = "all";
      state.selectedIds.clear();
      saveUi();
      render();
    };

    $("#folderLevel3Filter").onchange = event => {
      state.folderLevel3Filter = event.target.value;
      state.selectedIds.clear();
      saveUi();
      render();
    };

    $("#sourceFilter").onchange = event => {
      state.sourceFilter = event.target.value;
      state.selectedIds.clear();
      saveUi();
      render();
    };

    $("#sortFilter").onchange = event => {
      state.sort = event.target.value;
      saveUi();
      render();
    };

    $("#toggleViewButton").onclick = () => {
      state.viewMode = state.viewMode === "grid" ? "list" : "grid";
      saveUi();
      render();
    };

    $("#clearFiltersButton").onclick = () => {
      state.search = "";
      clearFolderFilters();
      state.sourceFilter = "all";
      state.selectedIds.clear();
      $("#searchInput").value = "";
      saveUi();
      render();
    };

    $("#selectAllVisibleCheckbox").onchange = event => selectAllVisible(event.target.checked);
    $("#clearSelectionButton").onclick = () => {
      state.selectedIds.clear();
      renderCards();
    };
    $("#bulkDeleteButton").onclick = bulkDelete;

    $("#exportJsonButton").onclick = storage().downloadJSON;
    $("#exportCsvButton").onclick = storage().downloadCSV;
    $("#settingsExportJsonButton").onclick = storage().downloadJSON;
    $("#settingsExportCsvButton").onclick = storage().downloadCSV;

    $("#openSettingsButton").onclick = () => openModal("#settingsModal");
    $("#closeSettingsModalButton").onclick = () => closeModal("#settingsModal");
    $("#deleteAllDataButton").onclick = () => confirmBox(
      "Xóa toàn bộ dữ liệu",
      "Toàn bộ tài liệu và folder sẽ bị xóa.",
      () => {
        storage().clearAll();
        state.selectedIds.clear();
        closeModal("#settingsModal");
        load();
        render();
        toast("Đã xóa toàn bộ dữ liệu.", "warning");
      },
      "Xóa tất cả"
    );

    $("#closeConfirmButton").onclick = () => closeModal("#confirmModal");
    $("#cancelConfirmButton").onclick = () => closeModal("#confirmModal");
    $("#confirmActionButton").onclick = async () => {
      const action = state.confirmAction;
      state.confirmAction = null;
      closeModal("#confirmModal");
      if (action) await action();
    };

    $("#mobileMenuButton").onclick = () => {
      $("#sidebar").classList.add("open");
      $("#sidebarBackdrop").classList.remove("hidden");
    };
    $("#sidebarBackdrop").onclick = () => {
      $("#sidebar").classList.remove("open");
      $("#sidebarBackdrop").classList.add("hidden");
    };

    ["#bookmarkModal", "#folderModal", "#settingsModal", "#confirmModal"].forEach(selector => {
      $(selector).onclick = event => {
        if (event.target === $(selector)) closeModal(selector);
      };
    });

    document.addEventListener("click", event => {
      if (!event.target.closest(".card-actions")) $$(".card-menu").forEach(menu => menu.classList.add("hidden"));
    });

    window.addEventListener("keydown", event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        $("#searchInput").focus();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "n") {
        event.preventDefault();
        openBookmarkForm();
      }
      if (event.key === "Escape") {
        $$(".card-menu").forEach(menu => menu.classList.add("hidden"));
        $("#sidebar").classList.remove("open");
        $("#sidebarBackdrop").classList.add("hidden");
      }
    });

    window.addEventListener("knowledgevault:storage-change", () => {
      load();
      render();
    });

    window.addEventListener("knowledgevault:import-complete", event => {
      load();
      render();
      const result = event.detail?.result;
      if (result) toast(`${result.imported} mới · ${result.updated} cập nhật · ${result.skipped} bỏ qua`);
    });

    window.addEventListener("knowledgevault:telegram-bookmark", () => {
      load();
      render();
    });
  }

  function init() {
    if (!window.KnowledgeVaultStorage) {
      console.error("KnowledgeVaultStorage chưa được tải.");
      return;
    }

    load();
    bind();
    render();
    console.info("Knowledge Vault App đã sẵn sàng.");
  }

  window.KnowledgeVaultApp = Object.freeze({
    init,
    render,
    openBookmarkForm,
    openFolderForm,
    getState: () => ({
      ...state,
      expandedFolderIds: [...state.expandedFolderIds],
      selectedIds: [...state.selectedIds]
    })
  });

  document.readyState === "loading"
    ? document.addEventListener("DOMContentLoaded", init, { once: true })
    : init();
})();
