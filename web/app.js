'use strict';

// 10 nhóm lĩnh vực chuẩn dùng chung cho bảng tổng hợp và sơ đồ cây
const CATALOG_DOMAINS = [
  'Sự kiện lịch sử ít người biết',
  'Nhân vật kỳ lạ trong lịch sử',
  'Chuyện hậu trường thế giới hiện đại',
  'Tự nhiên & Khoa học bất ngờ',
  'Sai sót kỹ thuật & Hiệu ứng dây chuyền',
  'Bí ẩn khảo cổ & Cổ vật',
  'Tình báo & Chiến tranh tâm lý',
  'Địa lý đặc biệt & Vùng đất kỳ lạ',
  'Tâm lý, Xã hội & Văn hóa',
  'Phát minh táo bạo & Chuyện nghệ thuật',
];

const DOMAIN_PALETTE = [
  '#b8532a', // đất nung
  '#1f6b63', // xanh lục trầm
  '#8c4a7f', // tím mận
  '#2d6a9f', // xanh lam
  '#b57b16', // vàng hổ phách
  '#3f7a44', // xanh lá
  '#a63d40', // đỏ gạch
  '#525b99', // xanh chàm
  '#9e5a2c', // nâu trầm
  '#2a7b88', // xanh biển
];

const state = {
  stories: [],
  currentView: 'reader',
  currentStoryId: null,
  searchQuery: '',
  selectedDomain: 'all',
  selectedTag: null,
  favoritesOnly: false,
  sortDesc: true,
  treeMode: 'domain', // 'domain' | 'lineage'
  showBuds: true,
  showLinks: true,
  selectedTreeNodeKey: null,
  panX: 40,
  panY: 40,
  zoom: 1,
};

const domainColorCache = new Map();
function getDomainColor(domain) {
  if (!domain) return DOMAIN_PALETTE[0];
  if (domainColorCache.has(domain)) return domainColorCache.get(domain);
  const knownIdx = CATALOG_DOMAINS.indexOf(domain);
  let color;
  if (knownIdx >= 0) {
    color = DOMAIN_PALETTE[knownIdx % DOMAIN_PALETTE.length];
  } else {
    let hash = 0;
    for (let i = 0; i < domain.length; i++) hash = (hash * 31 + domain.charCodeAt(i)) >>> 0;
    color = DOMAIN_PALETTE[hash % DOMAIN_PALETTE.length];
  }
  domainColorCache.set(domain, color);
  return color;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Chỉ hỗ trợ in đậm (**...**) và in nghiêng (*...*) sau khi đã thoát mã HTML
function formatInline(text) {
  let out = escapeHtml(text);
  out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*(.+?)\*/g, '<em>$1</em>');
  return out;
}

function formatDateVN(iso) {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function estimateReadingMinutes(story) {
  const words = [story.hook, ...(story.body || []), ...(story.twist || [])]
    .join(' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}

function getLatestStory() {
  if (!state.stories.length) return null;
  return state.stories[state.stories.length - 1];
}

function getStoryById(id) {
  return state.stories.find((s) => s.id === id) || null;
}

function findChildForRabbitHole(storyId, rhId) {
  return state.stories.find((s) => s.parentId === storyId && s.parentRabbitHoleId === rhId) || null;
}

function getChildrenStories(storyId) {
  return state.stories.filter((s) => s.parentId === storyId);
}

function getRelatedStories(story) {
  const ids = new Set(story.relatedIds || []);
  for (const other of state.stories) {
    if (other.id === story.id) continue;
    if ((other.relatedIds || []).includes(story.id)) ids.add(other.id);
    const sharedTag = (other.tags || []).some((t) => (story.tags || []).includes(t));
    if (sharedTag) ids.add(other.id);
  }
  return [...ids].map(getStoryById).filter(Boolean);
}

// ---------- THÔNG BÁO & SAO CHÉP ----------
function showToast(message, actionLabel, onAction) {
  const stack = document.getElementById('toastStack');
  const el = document.createElement('div');
  el.className = 'toast';
  const span = document.createElement('span');
  span.textContent = message;
  el.appendChild(span);

  if (actionLabel && onAction) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = actionLabel;
    btn.addEventListener('click', () => {
      onAction();
      el.remove();
    });
    el.appendChild(btn);
  }

  stack.appendChild(el);
  setTimeout(() => el.remove(), actionLabel ? 6500 : 3200);
}

async function copyPrompt(promptText) {
  try {
    await navigator.clipboard.writeText(promptText);
    showToast('Đã sao chép câu hỏi. Bạn chỉ cần dán vào khung trò chuyện để đọc tiếp nhánh này.');
  } catch {
    showToast('Không thể tự động sao chép: ' + promptText);
  }
}

// ---------- TẢI DỮ LIỆU & CẬP NHẬT TRỰC TIẾP ----------
async function fetchStories({ isLiveUpdate = false } = {}) {
  const prevCount = state.stories.length;
  const prevLatestId = getLatestStory()?.id || null;

  const res = await fetch('/api/stories', { cache: 'no-store' });
  if (!res.ok) throw new Error('Không thể tải dữ liệu câu chuyện');
  const data = await res.json();
  state.stories = (data.stories || []).slice().sort((a, b) => a.dayNumber - b.dayNumber);

  const newLatest = getLatestStory();
  if (!state.currentStoryId || !getStoryById(state.currentStoryId)) {
    state.currentStoryId = newLatest ? newLatest.id : null;
  }

  if (isLiveUpdate && state.stories.length > prevCount && newLatest) {
    const wasViewingLatest = !prevLatestId || state.currentStoryId === prevLatestId;
    if (wasViewingLatest && state.currentView === 'reader') {
      state.currentStoryId = newLatest.id;
      showToast(`Đã cập nhật bài mới: Ngày #${newLatest.dayNumber} — ${newLatest.shortTitle}`);
    } else {
      showToast(
        `Có bài học mới: Ngày #${newLatest.dayNumber} — ${newLatest.shortTitle}`,
        'Đọc ngay',
        () => openStory(newLatest.id)
      );
    }
  }

  document.getElementById('historyCount').textContent = String(state.stories.length);
  renderAll();
}

function connectSSE() {
  const statusEl = document.getElementById('liveStatus');
  const labelEl = statusEl.querySelector('.live-label');
  const es = new EventSource('/api/events');

  es.addEventListener('connected', () => {
    statusEl.classList.add('online');
    labelEl.textContent = 'Tự động cập nhật';
  });

  es.addEventListener('update', () => {
    fetchStories({ isLiveUpdate: true }).catch(() => {});
  });

  es.onerror = () => {
    statusEl.classList.remove('online');
    labelEl.textContent = 'Đang kết nối lại...';
  };
}

async function patchStory(id, patch) {
  const res = await fetch(`/api/stories/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error('Không thể lưu thay đổi');
  const updated = await res.json();
  const idx = state.stories.findIndex((s) => s.id === id);
  if (idx >= 0) state.stories[idx] = updated;
  return updated;
}

// ---------- ĐIỀU HƯỚNG ----------
function switchView(viewName) {
  state.currentView = viewName;
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    const active = btn.dataset.view === viewName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.view').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${viewName}`);
  });
  if (viewName === 'tree') {
    renderTree();
    requestAnimationFrame(fitTreeToView);
  }
}

function openStory(id) {
  state.currentStoryId = id;
  switchView('reader');
  renderReader();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function filterByDomain(domain) {
  state.selectedDomain = domain;
  state.selectedTag = null;
  switchView('history');
  renderHistory();
}

function filterByTag(tag) {
  state.selectedTag = tag;
  state.selectedDomain = 'all';
  switchView('history');
  renderHistory();
}

function renderAll() {
  renderReader();
  renderHistory();
  renderSynthesis();
  if (state.currentView === 'tree') renderTree();
}

// ---------- MÀN HÌNH 1: ĐỌC BÀI HỌC ----------
function renderReader() {
  const container = document.getElementById('readerContent');
  if (!state.stories.length) {
    container.innerHTML = `<div class="empty-state">Kho tri thức chưa có bài học nào. Hãy nhắn <strong>"hôm nay"</strong> hoặc <strong>"kiến thức mới"</strong> trong khung trò chuyện để bắt đầu Ngày #1.</div>`;
    return;
  }

  const story = getStoryById(state.currentStoryId) || getLatestStory();
  state.currentStoryId = story.id;
  const idx = state.stories.findIndex((s) => s.id === story.id);
  const prevStory = idx > 0 ? state.stories[idx - 1] : null;
  const nextStory = idx < state.stories.length - 1 ? state.stories[idx + 1] : null;
  const isLatest = idx === state.stories.length - 1;
  const domainColor = getDomainColor(story.domain);
  const parentStory = story.parentId ? getStoryById(story.parentId) : null;
  const related = getRelatedStories(story);
  const readMins = estimateReadingMinutes(story);

  const selectOptions = state.stories
    .slice()
    .reverse()
    .map(
      (s) =>
        `<option value="${escapeHtml(s.id)}" ${s.id === story.id ? 'selected' : ''}>Ngày #${s.dayNumber} · ${escapeHtml(s.shortTitle)}</option>`
    )
    .join('');

  const rabbitHtml = (story.rabbitHoles || [])
    .map((rh) => {
      const exploredChild = findChildForRabbitHole(story.id, rh.id);
      if (exploredChild) {
        return `
          <div class="rabbit-card explored">
            <div>
              <span class="rabbit-status">✓ Đã mở nhánh này</span>
              <p class="rabbit-title">${escapeHtml(rh.title)}</p>
            </div>
            <button class="rabbit-action" type="button" data-open-story="${escapeHtml(exploredChild.id)}">
              Đọc Ngày #${exploredChild.dayNumber} →
            </button>
          </div>`;
      }
      return `
        <div class="rabbit-card">
          <div>
            <span class="rabbit-status">Gợi ý mở rộng</span>
            <p class="rabbit-title">${escapeHtml(rh.title)}</p>
          </div>
          <button class="rabbit-action" type="button" data-copy-prompt="${escapeHtml(rh.prompt)}">
            Sao chép câu hỏi đào sâu
          </button>
        </div>`;
    })
    .join('');

  container.innerHTML = `
    <div class="reader-nav">
      <div class="reader-nav-group">
        <button class="btn" id="prevStoryBtn" type="button" ${prevStory ? '' : 'disabled'}>← Bài trước</button>
        <select class="story-select" id="storyQuickSelect" aria-label="Chọn nhanh bài học">${selectOptions}</select>
        <button class="btn" id="nextStoryBtn" type="button" ${nextStory ? '' : 'disabled'}>Bài tiếp →</button>
      </div>
      <div class="reader-nav-group">
        ${!isLatest ? `<button class="btn" id="jumpLatestBtn" type="button">✦ Về bài mới nhất</button>` : ''}
        <button class="btn btn-fav ${story.favorite ? 'is-fav' : ''}" id="readerFavBtn" type="button">
          ${story.favorite ? '★ Đã lưu yêu thích' : '☆ Yêu thích'}
        </button>
      </div>
    </div>

    <article class="article-card">
      <div class="article-meta-row">
        <span class="day-pill">Ngày #${story.dayNumber}</span>
        ${isLatest ? '<span class="latest-pill">✦ Mới nhất</span>' : ''}
        <span class="domain-pill" style="background:${domainColor}18;color:${domainColor};border-color:${domainColor}35;">
          <span class="domain-dot" style="background:${domainColor}"></span>
          ${escapeHtml(story.domain)}
        </span>
        <span class="meta-sep">·</span>
        <span class="meta-txt">${formatDateVN(story.date)}</span>
        ${story.era ? `<span class="meta-sep">·</span><span class="meta-txt">Giai đoạn: ${escapeHtml(story.era)}</span>` : ''}
        <span class="meta-sep">·</span>
        <span class="meta-txt">Khoảng ${readMins} phút đọc</span>
      </div>

      ${
        parentStory
          ? `<button class="parent-lineage" type="button" data-open-story="${escapeHtml(parentStory.id)}">
              ↳ Nhánh mở rộng từ Ngày #${parentStory.dayNumber}: ${escapeHtml(parentStory.shortTitle)}
            </button>`
          : ''
      }

      <h1 class="article-title">${escapeHtml(story.title)}</h1>

      <blockquote class="hook-box">${formatInline(story.hook)}</blockquote>

      <div class="article-section-label">Nội dung câu chuyện</div>
      <div class="story-prose">
        ${(story.body || []).map((p) => `<p>${formatInline(p)}</p>`).join('')}
      </div>

      ${
        (story.twist || []).length
          ? `<div class="twist-card">
              <h3>Điểm đáng chú ý &amp; Góc nhìn thêm</h3>
              <ul class="twist-list">
                ${story.twist.map((item) => `<li>${formatInline(item)}</li>`).join('')}
              </ul>
            </div>`
          : ''
      }

      ${
        rabbitHtml
          ? `<div class="article-section-label">Gợi ý đào sâu (Nhánh mở rộng)</div>
             <div class="rabbit-grid">${rabbitHtml}</div>`
          : ''
      }

      ${
        related.length
          ? `<div class="article-section-label">Câu chuyện có liên hệ</div>
             <div class="related-row">
               ${related
                 .map(
                   (r) =>
                     `<button class="related-pill" type="button" data-open-story="${escapeHtml(r.id)}">
                       Ngày #${r.dayNumber} · ${escapeHtml(r.shortTitle)}
                     </button>`
                 )
                 .join('')}
             </div>`
          : ''
      }

      ${
        (story.tags || []).length
          ? `<div class="tag-row">
              ${story.tags.map((t) => `<button class="tag-chip" type="button" data-filter-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`).join('')}
            </div>`
          : ''
      }

      <div class="note-box">
        <div class="note-header">
          <label for="personalNote">Ghi chú của bạn cho Ngày #${story.dayNumber}</label>
          <span class="note-status" id="noteStatus"></span>
        </div>
        <textarea class="note-input" id="personalNote" placeholder="Ghi lại điều bạn thấy đáng nhớ hoặc suy nghĩ riêng sau khi đọc câu chuyện này...">${escapeHtml(story.note || '')}</textarea>
      </div>
    </article>
  `;

  if (prevStory) document.getElementById('prevStoryBtn').onclick = () => openStory(prevStory.id);
  if (nextStory) document.getElementById('nextStoryBtn').onclick = () => openStory(nextStory.id);
  const jumpBtn = document.getElementById('jumpLatestBtn');
  if (jumpBtn) jumpBtn.onclick = () => openStory(getLatestStory().id);

  document.getElementById('storyQuickSelect').onchange = (e) => openStory(e.target.value);

  document.getElementById('readerFavBtn').onclick = async () => {
    try {
      await patchStory(story.id, { favorite: !story.favorite });
      renderReader();
      renderHistory();
      renderSynthesis();
    } catch (err) {
      showToast(err.message);
    }
  };

  container.querySelectorAll('[data-open-story]').forEach((btn) => {
    btn.addEventListener('click', () => openStory(btn.dataset.openStory));
  });
  container.querySelectorAll('[data-copy-prompt]').forEach((btn) => {
    btn.addEventListener('click', () => copyPrompt(btn.dataset.copyPrompt));
  });
  container.querySelectorAll('[data-filter-tag]').forEach((btn) => {
    btn.addEventListener('click', () => filterByTag(btn.dataset.filterTag));
  });

  const noteEl = document.getElementById('personalNote');
  const statusEl = document.getElementById('noteStatus');
  let noteTimer = null;
  noteEl.addEventListener('input', () => {
    statusEl.textContent = 'Đang lưu...';
    clearTimeout(noteTimer);
    noteTimer = setTimeout(async () => {
      try {
        await patchStory(story.id, { note: noteEl.value });
        statusEl.textContent = '✓ Đã lưu';
      } catch {
        statusEl.textContent = 'Không lưu được ghi chú';
      }
    }, 450);
  });
}

// ---------- MÀN HÌNH 2: LỊCH SỬ ----------
function renderHistory() {
  const domains = [...new Set(state.stories.map((s) => s.domain))];
  const filtersEl = document.getElementById('domainFilters');
  filtersEl.innerHTML = [
    `<button class="chip-btn ${state.selectedDomain === 'all' ? 'active' : ''}" data-dom="all" type="button">Tất cả (${state.stories.length})</button>`,
    ...domains.map((dom) => {
      const count = state.stories.filter((s) => s.domain === dom).length;
      const color = getDomainColor(dom);
      const active = state.selectedDomain === dom ? 'active' : '';
      return `<button class="chip-btn ${active}" data-dom="${escapeHtml(dom)}" type="button">
        <span class="domain-dot" style="background:${color};display:inline-block;margin-right:5px;"></span>${escapeHtml(dom)} (${count})
      </button>`;
    }),
  ].join('');

  filtersEl.querySelectorAll('[data-dom]').forEach((btn) => {
    btn.onclick = () => {
      state.selectedDomain = btn.dataset.dom;
      renderHistory();
    };
  });

  const tagBar = document.getElementById('activeTagBar');
  if (state.selectedTag) {
    tagBar.hidden = false;
    tagBar.innerHTML = `<span>Đang lọc theo từ khóa: <strong>#${escapeHtml(state.selectedTag)}</strong></span>
      <button class="btn" id="clearTagBtn" type="button">Bỏ lọc</button>`;
    document.getElementById('clearTagBtn').onclick = () => {
      state.selectedTag = null;
      renderHistory();
    };
  } else {
    tagBar.hidden = true;
  }

  const q = state.searchQuery.trim().toLowerCase();
  let list = state.stories.filter((s) => {
    if (state.selectedDomain !== 'all' && s.domain !== state.selectedDomain) return false;
    if (state.favoritesOnly && !s.favorite) return false;
    if (state.selectedTag && !(s.tags || []).includes(state.selectedTag)) return false;
    if (!q) return true;
    const hay = [s.title, s.shortTitle, s.summary, s.domain, s.hook, ...(s.body || []), ...(s.tags || []), s.era]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  list = state.sortDesc ? list.slice().reverse() : list.slice();

  const listEl = document.getElementById('historyList');
  if (!list.length) {
    listEl.innerHTML = `<div class="empty-state">Không tìm thấy câu chuyện nào phù hợp với bộ lọc hiện tại.</div>`;
    return;
  }

  listEl.innerHTML = list
    .map((s) => {
      const color = getDomainColor(s.domain);
      const parent = s.parentId ? getStoryById(s.parentId) : null;
      const childrenCount = getChildrenStories(s.id).length;
      return `
        <div class="history-card" data-open-story="${escapeHtml(s.id)}">
          <div class="history-day-col">
            <span class="history-day-num">#${s.dayNumber}</span>
            <span class="history-day-date">${formatDateVN(s.date)}</span>
          </div>
          <div>
            <div class="article-meta-row" style="margin-bottom:4px;">
              <span class="domain-pill" style="background:${color}18;color:${color};border-color:${color}35;">
                <span class="domain-dot" style="background:${color}"></span>
                ${escapeHtml(s.domain)}
              </span>
              ${s.era ? `<span class="meta-txt">${escapeHtml(s.era)}</span>` : ''}
              ${parent ? `<span class="meta-txt">· ↳ mở rộng từ #${parent.dayNumber}</span>` : ''}
              ${childrenCount ? `<span class="meta-txt">· ${childrenCount} nhánh con</span>` : ''}
            </div>
            <h3>${escapeHtml(s.title)}</h3>
            <p class="history-summary">${escapeHtml(s.summary)}</p>
            <div class="tag-row" style="margin-top:8px;">
              ${(s.tags || []).map((t) => `<span class="tag-chip" data-tag-click="${escapeHtml(t)}">#${escapeHtml(t)}</span>`).join('')}
            </div>
          </div>
          <div class="history-actions">
            <button class="fav-mini ${s.favorite ? 'is-fav' : ''}" data-fav-id="${escapeHtml(s.id)}" type="button" title="Đánh dấu yêu thích">
              ${s.favorite ? '★' : '☆'}
            </button>
          </div>
        </div>`;
    })
    .join('');

  listEl.querySelectorAll('.history-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-fav-id]') || e.target.closest('[data-tag-click]')) return;
      openStory(card.dataset.openStory);
    });
  });

  listEl.querySelectorAll('[data-tag-click]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      filterByTag(el.dataset.tagClick);
    });
  });

  listEl.querySelectorAll('[data-fav-id]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const s = getStoryById(btn.dataset.favId);
      if (!s) return;
      await patchStory(s.id, { favorite: !s.favorite });
      renderAll();
    });
  });
}

// ---------- MÀN HÌNH 3: TỔNG HỢP ----------
function renderSynthesis() {
  const el = document.getElementById('synthesisContent');
  const total = state.stories.length;
  const activeDomains = new Set(state.stories.map((s) => s.domain));
  const uniqueDates = new Set(state.stories.map((s) => s.date)).size;
  const favorites = state.stories.filter((s) => s.favorite).length;
  const withNotes = state.stories.filter((s) => (s.note || '').trim().length > 0).length;

  let totalBuds = 0;
  let exploredBranches = state.stories.filter((s) => Boolean(s.parentId)).length;
  for (const s of state.stories) {
    for (const rh of s.rabbitHoles || []) {
      if (!findChildForRabbitHole(s.id, rh.id)) totalBuds++;
    }
  }

  const allDomainNames = [...new Set([...CATALOG_DOMAINS, ...activeDomains])];
  const domainCounts = allDomainNames.map((name) => ({
    name,
    count: state.stories.filter((s) => s.domain === name).length,
    color: getDomainColor(name),
  }));
  domainCounts.sort((a, b) => b.count - a.count);
  const maxDomCount = Math.max(1, ...domainCounts.map((d) => d.count));

  const tagMap = new Map();
  for (const s of state.stories) {
    for (const t of s.tags || []) {
      tagMap.set(t, (tagMap.get(t) || 0) + 1);
    }
  }
  const sortedTags = [...tagMap.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Tổng số bài đã đọc</div>
        <div class="kpi-value">${total}</div>
        <div class="kpi-sub">Trong ${uniqueDates} ngày học</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Lĩnh vực đã khám phá</div>
        <div class="kpi-value">${activeDomains.size}<span style="font-size:1rem;color:var(--muted);"> / ${allDomainNames.length}</span></div>
        <div class="kpi-sub">Trong 10 nhóm chủ đề chính</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Nhánh mở rộng</div>
        <div class="kpi-value">${exploredBranches} <span style="font-size:1rem;color:var(--muted);">đã mở</span></div>
        <div class="kpi-sub">${totalBuds} gợi ý đào sâu đang chờ</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Yêu thích &amp; Ghi chú</div>
        <div class="kpi-value">${favorites} ★</div>
        <div class="kpi-sub">${withNotes} bài có ghi chú riêng</div>
      </div>
    </div>

    <div class="synth-grid">
      <div class="panel">
        <h2>Phân bổ theo lĩnh vực</h2>
        <p class="panel-sub">Những chủ đề bạn đã đọc và các mảng kiến thức chưa mở</p>
        <div class="domain-bars">
          ${domainCounts
            .map((d) => {
              const pct = d.count ? Math.max(12, Math.round((d.count / maxDomCount) * 100)) : 0;
              return `
                <div class="domain-bar-row ${d.count === 0 ? 'empty' : ''}" data-synth-dom="${escapeHtml(d.name)}">
                  <div class="domain-bar-top">
                    <span class="domain-bar-name">
                      <span class="domain-dot" style="background:${d.color}"></span>
                      ${escapeHtml(d.name)}
                    </span>
                    <span class="domain-bar-count">${d.count ? `${d.count} bài` : 'Chưa có'}</span>
                  </div>
                  <div class="domain-bar-track">
                    <div class="domain-bar-fill" style="width:${pct}%;background:${d.color};"></div>
                  </div>
                </div>`;
            })
            .join('')}
        </div>
      </div>

      <div class="panel">
        <h2>Chủ đề &amp; Từ khóa nổi bật</h2>
        <p class="panel-sub">Bấm vào một từ khóa để xem các câu chuyện có liên quan</p>
        <div class="tag-cloud">
          ${
            sortedTags.length
              ? sortedTags
                  .map(
                    ([tag, count]) =>
                      `<button class="cloud-tag" type="button" data-synth-tag="${escapeHtml(tag)}">
                        #${escapeHtml(tag)} <b>${count}</b>
                      </button>`
                  )
                  .join('')
              : '<span class="meta-txt">Chưa có từ khóa</span>'
          }
        </div>
      </div>
    </div>

    <div class="panel">
      <h2>Tóm tắt nhanh các bài đã đọc</h2>
      <p class="panel-sub">Mỗi câu chuyện được cô đọng trong một câu ngắn để bạn dễ ôn lại</p>
      <div class="digest-grid">
        ${state.stories
          .slice()
          .reverse()
          .map((s) => {
            const color = getDomainColor(s.domain);
            return `
              <div class="digest-card" data-open-story="${escapeHtml(s.id)}">
                <div class="article-meta-row" style="margin-bottom:0;">
                  <span class="day-pill" style="font-size:0.7rem;padding:2px 8px;">#${s.dayNumber}</span>
                  <span class="domain-dot" style="background:${color}"></span>
                  <span class="meta-txt">${escapeHtml(s.domain)}</span>
                </div>
                <h4>${escapeHtml(s.shortTitle)}</h4>
                <p>${escapeHtml(s.summary)}</p>
              </div>`;
          })
          .join('')}
      </div>
    </div>
  `;

  el.querySelectorAll('[data-synth-dom]').forEach((row) => {
    if (row.classList.contains('empty')) return;
    row.onclick = () => filterByDomain(row.dataset.synthDom);
  });
  el.querySelectorAll('[data-synth-tag]').forEach((btn) => {
    btn.onclick = () => filterByTag(btn.dataset.synthTag);
  });
  el.querySelectorAll('[data-open-story]').forEach((card) => {
    card.onclick = () => openStory(card.dataset.openStory);
  });
}

// ---------- MÀN HÌNH 4: SƠ ĐỒ CÂY CÂU CHUYỆN ----------
function truncate(str, maxLen) {
  const s = String(str || '');
  return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s;
}

function buildTreeHierarchy() {
  const root = {
    key: 'root',
    type: 'root',
    label: 'Curio',
    sublabel: `${state.stories.length} câu chuyện`,
    color: '#b8532a',
    children: [],
  };

  function storyToNode(story) {
    const color = getDomainColor(story.domain);
    const node = {
      key: `story:${story.id}`,
      type: 'story',
      story,
      label: `#${story.dayNumber} · ${truncate(story.shortTitle, 28)}`,
      sublabel: story.era || formatDateVN(story.date),
      color,
      children: [],
    };

    const childStories = getChildrenStories(story.id);
    for (const child of childStories) {
      node.children.push(storyToNode(child));
    }

    if (state.showBuds) {
      for (const rh of story.rabbitHoles || []) {
        if (findChildForRabbitHole(story.id, rh.id)) continue;
        node.children.push({
          key: `bud:${story.id}:${rh.id}`,
          type: 'bud',
          parentStory: story,
          rabbitHole: rh,
          label: `↳ ${truncate(rh.title, 28)}`,
          sublabel: 'Gợi ý đào sâu',
          color,
          children: [],
        });
      }
    }
    return node;
  }

  const rootStories = state.stories.filter((s) => !s.parentId || !getStoryById(s.parentId));

  if (state.treeMode === 'domain') {
    const byDomain = new Map();
    for (const s of rootStories) {
      if (!byDomain.has(s.domain)) byDomain.set(s.domain, []);
      byDomain.get(s.domain).push(s);
    }
    for (const [domain, list] of byDomain.entries()) {
      const color = getDomainColor(domain);
      root.children.push({
        key: `domain:${domain}`,
        type: 'domain',
        domain,
        stories: list,
        label: truncate(domain, 28),
        sublabel: `${list.length} câu chuyện`,
        color,
        children: list.map(storyToNode),
      });
    }
  } else {
    root.children = rootStories.map(storyToNode);
  }

  return root;
}

function layoutTree(root) {
  const nodes = [];
  const edges = [];
  const COL_X = { root: 40, domain: 290, story: 575, bud: 875 };
  const NODE_W = { root: 195, domain: 230, story: 248, bud: 238 };
  const NODE_H = { root: 60, domain: 54, story: 58, bud: 46 };
  const V_GAP = 22;

  let nextLeafY = 40;

  function place(node, depth) {
    let x;
    if (state.treeMode === 'domain') {
      if (node.type === 'root') x = COL_X.root;
      else if (node.type === 'domain') x = COL_X.domain;
      else if (node.type === 'story') x = COL_X.story + Math.max(0, depth - 2) * 285;
      else x = COL_X.story + Math.max(1, depth - 2) * 285;
    } else {
      x = 40 + depth * 285;
    }

    const w = NODE_W[node.type] || 230;
    const h = NODE_H[node.type] || 52;
    node.x = x;
    node.w = w;
    node.h = h;

    if (!node.children.length) {
      node.y = nextLeafY;
      nextLeafY += h + V_GAP;
    } else {
      for (const ch of node.children) {
        place(ch, depth + 1);
        edges.push({ from: node, to: ch });
      }
      const first = node.children[0];
      const last = node.children[node.children.length - 1];
      const midCenter = (first.y + first.h / 2 + (last.y + last.h / 2)) / 2;
      node.y = midCenter - h / 2;
    }
    nodes.push(node);
  }

  place(root, 0);

  let maxX = 0;
  let maxY = 0;
  for (const n of nodes) {
    maxX = Math.max(maxX, n.x + n.w);
    maxY = Math.max(maxY, n.y + n.h);
  }

  return { nodes, edges, width: maxX + 80, height: maxY + 60 };
}

let lastTreeBounds = { width: 1000, height: 600 };
let lastTreeNodes = new Map();

function renderTree() {
  const svg = document.getElementById('treeSvg');
  if (!state.stories.length) {
    svg.innerHTML = `<text x="40" y="60" fill="currentColor" font-size="15">Chưa có câu chuyện nào để hiển thị trên sơ đồ.</text>`;
    return;
  }

  const hierarchy = buildTreeHierarchy();
  const { nodes, edges, width, height } = layoutTree(hierarchy);
  lastTreeBounds = { width, height };
  lastTreeNodes = new Map(nodes.map((n) => [n.key, n]));

  const storyNodeMap = new Map();
  for (const n of nodes) {
    if (n.type === 'story') storyNodeMap.set(n.story.id, n);
  }

  const edgePaths = edges
    .map(({ from, to }) => {
      const x1 = from.x + from.w;
      const y1 = from.y + from.h / 2;
      const x2 = to.x;
      const y2 = to.y + to.h / 2;
      const mx = (x1 + x2) / 2;
      const dashed = to.type === 'bud' ? 'stroke-dasharray="5 5" opacity="0.62"' : 'opacity="0.72"';
      return `<path d="M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}" fill="none" stroke="${to.color}" stroke-width="${to.type === 'bud' ? 1.6 : 2.3}" ${dashed} />`;
    })
    .join('');

  let crossPaths = '';
  if (state.showLinks) {
    const drawn = new Set();
    for (const s of state.stories) {
      const fromNode = storyNodeMap.get(s.id);
      if (!fromNode) continue;
      for (const rel of getRelatedStories(s)) {
        const pairKey = [s.id, rel.id].sort().join('|');
        if (drawn.has(pairKey)) continue;
        drawn.add(pairKey);
        const toNode = storyNodeMap.get(rel.id);
        if (!toNode) continue;
        const x1 = fromNode.x + fromNode.w / 2;
        const y1 = fromNode.y + fromNode.h / 2;
        const x2 = toNode.x + toNode.w / 2;
        const y2 = toNode.y + toNode.h / 2;
        const cx = Math.min(x1, x2) - 55;
        const cy = (y1 + y2) / 2;
        crossPaths += `<path d="M ${x1} ${y1} Q ${cx} ${cy}, ${x2} ${y2}" fill="none" stroke="var(--gold)" stroke-width="1.6" stroke-dasharray="4 4" opacity="0.58" />`;
      }
    }
  }

  const nodeElems = nodes
    .map((n) => {
      const selected = state.selectedTreeNodeKey === n.key ? 'selected' : '';
      const isRoot = n.type === 'root';
      const isBud = n.type === 'bud';
      const fill = isRoot
        ? 'var(--ink)'
        : isBud
          ? 'var(--bg-subtle)'
          : 'var(--surface)';
      const stroke = isRoot ? 'var(--ink)' : n.color;
      const dash = isBud ? 'stroke-dasharray="5 4"' : '';
      const textFill = isRoot ? 'var(--bg)' : 'var(--ink)';
      const subFill = isRoot ? 'color-mix(in srgb, var(--bg) 72%, transparent)' : 'var(--muted)';
      const favStar = n.type === 'story' && n.story.favorite ? ' ★' : '';

      return `
        <g class="tree-node ${selected}" data-node-key="${escapeHtml(n.key)}" transform="translate(${n.x}, ${n.y})">
          <rect width="${n.w}" height="${n.h}" rx="${isRoot ? 14 : 11}" fill="${fill}" stroke="${stroke}" stroke-width="${isRoot ? 2 : 1.7}" ${dash} />
          ${
            n.type === 'story'
              ? `<rect x="0" y="0" width="6" height="${n.h}" rx="3" fill="${n.color}" />`
              : ''
          }
          <text x="${n.type === 'story' ? 16 : 14}" y="${isBud ? 21 : 25}" fill="${textFill}" font-size="${isBud ? 12 : 12.8}" font-weight="600" font-family="Be Vietnam Pro, sans-serif">
            ${escapeHtml(n.label + favStar)}
          </text>
          <text x="${n.type === 'story' ? 16 : 14}" y="${isBud ? 37 : 44}" fill="${subFill}" font-size="10.8" font-family="JetBrains Mono, monospace">
            ${escapeHtml(n.sublabel)}
          </text>
        </g>`;
    })
    .join('');

  svg.innerHTML = `
    <g id="treeViewport" transform="translate(${state.panX}, ${state.panY}) scale(${state.zoom})">
      <g class="tree-cross-links">${crossPaths}</g>
      <g class="tree-edges">${edgePaths}</g>
      <g class="tree-nodes">${nodeElems}</g>
    </g>
  `;

  svg.querySelectorAll('.tree-node').forEach((g) => {
    g.addEventListener('click', (e) => {
      e.stopPropagation();
      selectTreeNode(g.dataset.nodeKey);
    });
  });

  updateZoomLabel();
}

function applyTreeTransform() {
  const vp = document.getElementById('treeViewport');
  if (vp) {
    vp.setAttribute('transform', `translate(${state.panX}, ${state.panY}) scale(${state.zoom})`);
  }
  updateZoomLabel();
}

function updateZoomLabel() {
  document.getElementById('zoomLabel').textContent = `${Math.round(state.zoom * 100)}%`;
}

function fitTreeToView() {
  const wrap = document.getElementById('treeCanvasWrap');
  const cw = wrap.clientWidth || 900;
  const ch = wrap.clientHeight || 540;
  const scaleX = (cw - 40) / lastTreeBounds.width;
  const scaleY = (ch - 60) / lastTreeBounds.height;
  state.zoom = Math.max(0.45, Math.min(1.1, Math.min(scaleX, scaleY)));
  state.panX = Math.max(20, (cw - lastTreeBounds.width * state.zoom) / 2);
  state.panY = Math.max(20, (ch - lastTreeBounds.height * state.zoom) / 2);
  applyTreeTransform();
}

function selectTreeNode(key) {
  state.selectedTreeNodeKey = key;
  renderTree();
  const node = lastTreeNodes.get(key);
  const inspector = document.getElementById('treeInspector');
  const body = document.getElementById('inspectorBody');
  if (!node) {
    inspector.hidden = true;
    return;
  }

  inspector.hidden = false;

  if (node.type === 'story') {
    const s = node.story;
    const color = getDomainColor(s.domain);
    body.innerHTML = `
      <div class="inspector-type">Câu chuyện · Ngày #${s.dayNumber}</div>
      <h2 class="inspector-title">${escapeHtml(s.title)}</h2>
      <div class="article-meta-row" style="margin-bottom:12px;">
        <span class="domain-pill" style="background:${color}18;color:${color};border-color:${color}35;">
          <span class="domain-dot" style="background:${color}"></span>${escapeHtml(s.domain)}
        </span>
      </div>
      <p class="inspector-desc">${escapeHtml(s.summary)}</p>
      <p class="inspector-desc" style="font-style:italic;border-left:3px solid var(--accent);padding-left:10px;">
        ${escapeHtml(truncate(s.hook, 200))}
      </p>
      <div class="tag-row" style="margin:0 0 16px;">
        ${(s.tags || []).map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`).join('')}
      </div>
      <button class="btn btn-primary" style="width:100%;justify-content:center;" id="inspReadBtn" type="button">
        Đọc toàn bộ câu chuyện →
      </button>
    `;
    document.getElementById('inspReadBtn').onclick = () => openStory(s.id);
    return;
  }

  if (node.type === 'bud') {
    const { parentStory, rabbitHole } = node;
    body.innerHTML = `
      <div class="inspector-type">Gợi ý đào sâu chưa mở</div>
      <h2 class="inspector-title">${escapeHtml(rabbitHole.title)}</h2>
      <p class="inspector-desc">Nhánh mở rộng này đi ra từ <strong>Ngày #${parentStory.dayNumber} (${escapeHtml(parentStory.shortTitle)})</strong>. Bạn có thể sao chép câu hỏi bên dưới rồi dán vào khung trò chuyện; khi bài mới được tạo, gợi ý này sẽ trở thành một nhánh câu chuyện chính thức trên sơ đồ.</p>
      <button class="btn btn-primary" style="width:100%;justify-content:center;margin-bottom:10px;" id="inspCopyBudBtn" type="button">
        Sao chép câu hỏi đào sâu
      </button>
      <button class="btn" style="width:100%;justify-content:center;" id="inspParentBtn" type="button">
        Xem bài gốc Ngày #${parentStory.dayNumber}
      </button>
    `;
    document.getElementById('inspCopyBudBtn').onclick = () => copyPrompt(rabbitHole.prompt);
    document.getElementById('inspParentBtn').onclick = () => openStory(parentStory.id);
    return;
  }

  if (node.type === 'domain') {
    body.innerHTML = `
      <div class="inspector-type">Nhóm lĩnh vực</div>
      <h2 class="inspector-title">${escapeHtml(node.domain)}</h2>
      <p class="inspector-desc">Hiện có <strong>${node.stories.length}</strong> câu chuyện thuộc lĩnh vực này.</p>
      <div class="inspector-list">
        ${node.stories
          .map(
            (s) =>
              `<button class="inspector-item" type="button" data-insp-story="${escapeHtml(s.id)}">
                <strong>Ngày #${s.dayNumber}</strong> · ${escapeHtml(s.shortTitle)}
              </button>`
          )
          .join('')}
      </div>
    `;
    body.querySelectorAll('[data-insp-story]').forEach((b) => {
      b.onclick = () => openStory(b.dataset.inspStory);
    });
    return;
  }

  body.innerHTML = `
    <div class="inspector-type">Gốc sơ đồ tri thức</div>
    <h2 class="inspector-title">Curio</h2>
    <p class="inspector-desc">Những kiến thức thú vị mỗi ngày — bạn đã lưu <strong>${state.stories.length}</strong> câu chuyện. Mỗi khi có bài mới, sơ đồ cây sẽ tự động mở thêm nhánh.</p>
    <button class="btn btn-primary" style="width:100%;justify-content:center;" id="inspSynthBtn" type="button">
      Xem trang Tổng hợp →
    </button>
  `;
  document.getElementById('inspSynthBtn').onclick = () => switchView('synthesis');
}

function initTreePanZoom() {
  const wrap = document.getElementById('treeCanvasWrap');
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let origPanX = 0;
  let origPanY = 0;

  wrap.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.tree-node')) return;
    dragging = true;
    wrap.classList.add('dragging');
    startX = e.clientX;
    startY = e.clientY;
    origPanX = state.panX;
    origPanY = state.panY;
    wrap.setPointerCapture(e.pointerId);
  });

  wrap.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    state.panX = origPanX + (e.clientX - startX);
    state.panY = origPanY + (e.clientY - startY);
    applyTreeTransform();
  });

  const endDrag = () => {
    dragging = false;
    wrap.classList.remove('dragging');
  };
  wrap.addEventListener('pointerup', endDrag);
  wrap.addEventListener('pointercancel', endDrag);

  wrap.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const nextZoom = Math.max(0.35, Math.min(2.2, state.zoom * factor));
      const rect = wrap.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      state.panX = mx - ((mx - state.panX) / state.zoom) * nextZoom;
      state.panY = my - ((my - state.panY) / state.zoom) * nextZoom;
      state.zoom = nextZoom;
      applyTreeTransform();
    },
    { passive: false }
  );
}

// ---------- GIAO DIỆN SÁNG/TỐI & KHỞI CHẠY ----------
function initTheme() {
  const saved = localStorage.getItem('ktt-theme') || 'light';
  document.documentElement.dataset.theme = saved;
  document.getElementById('themeIcon').textContent = saved === 'dark' ? '☀' : '☾';

  document.getElementById('themeToggle').onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('ktt-theme', next);
    document.getElementById('themeIcon').textContent = next === 'dark' ? '☀' : '☾';
  };
}

function initEvents() {
  document.getElementById('brandHome').onclick = () => {
    const latest = getLatestStory();
    if (latest) openStory(latest.id);
    else switchView('reader');
  };

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.onclick = () => switchView(btn.dataset.view);
  });

  document.getElementById('searchInput').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderHistory();
  });

  document.getElementById('favFilterBtn').onclick = (e) => {
    state.favoritesOnly = !state.favoritesOnly;
    e.currentTarget.classList.toggle('active', state.favoritesOnly);
    renderHistory();
  };

  document.getElementById('sortToggleBtn').onclick = (e) => {
    state.sortDesc = !state.sortDesc;
    e.currentTarget.textContent = state.sortDesc ? '↓ Mới nhất' : '↑ Cũ nhất';
    renderHistory();
  };

  document.querySelectorAll('[data-tree-mode]').forEach((btn) => {
    btn.onclick = () => {
      state.treeMode = btn.dataset.treeMode;
      document.querySelectorAll('[data-tree-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      renderTree();
      fitTreeToView();
    };
  });

  document.getElementById('toggleBuds').onchange = (e) => {
    state.showBuds = e.target.checked;
    renderTree();
  };

  document.getElementById('toggleLinks').onchange = (e) => {
    state.showLinks = e.target.checked;
    renderTree();
  };

  document.getElementById('zoomIn').onclick = () => {
    state.zoom = Math.min(2.2, state.zoom * 1.15);
    applyTreeTransform();
  };

  document.getElementById('zoomOut').onclick = () => {
    state.zoom = Math.max(0.35, state.zoom / 1.15);
    applyTreeTransform();
  };

  document.getElementById('zoomFit').onclick = () => fitTreeToView();
  document.getElementById('inspectorClose').onclick = () => {
    document.getElementById('treeInspector').hidden = true;
    state.selectedTreeNodeKey = null;
    renderTree();
  };

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      e.preventDefault();
      switchView('history');
      document.getElementById('searchInput').focus();
    }
  });
}

(async function bootstrap() {
  initTheme();
  initEvents();
  initTreePanZoom();
  connectSSE();
  try {
    await fetchStories();
  } catch (err) {
    showToast(err.message);
  }
})();
