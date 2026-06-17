document.addEventListener('DOMContentLoaded', () => {
    // State management
    let releaseData = [];
    let currentFilter = 'all';
    let searchQuery = '';
    let selectedUpdate = null;

    // DOM Elements
    const feedTimeline = document.getElementById('feed-timeline');
    const loader = document.getElementById('loader');
    const noResults = document.getElementById('no-results');
    const searchInput = document.getElementById('search-input');
    const clearSearchBtn = document.getElementById('clear-search');
    const filterBtns = document.querySelectorAll('.filter-btn');
    const refreshBtn = document.getElementById('refresh-btn');
    const refreshIcon = document.getElementById('refresh-icon');
    const syncStatus = document.getElementById('sync-status');
    const resetFiltersBtn = document.getElementById('reset-filters-btn');
    
    // Stats elements
    const statDays = document.querySelector('#stat-days .stat-num');
    const statFeatures = document.querySelector('#stat-features .stat-num');
    const statIssues = document.querySelector('#stat-issues .stat-num');
    const statChanges = document.querySelector('#stat-changes .stat-num');

    // Modal elements
    const tweetModal = document.getElementById('tweet-modal');
    const closeModalBtn = document.getElementById('close-modal');
    const cancelTweetBtn = document.getElementById('cancel-tweet-btn');
    const postTweetBtn = document.getElementById('post-tweet-btn');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const tweetBadge = document.getElementById('tweet-badge');
    const tweetDate = document.getElementById('tweet-date');
    const tweetSourceText = document.getElementById('tweet-source-text');
    const charCountEl = document.getElementById('char-count');
    const progressCircle = document.querySelector('.progress-ring__circle');
    const suggestedTags = document.querySelectorAll('.suggested-tag');
    const modalOverlay = document.querySelector('.modal-overlay');

    // Toast element
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');

    // Progress circle math
    const radius = progressCircle.r.baseVal.value;
    const circumference = radius * 2 * Math.PI;
    progressCircle.style.strokeDasharray = `${circumference} ${circumference}`;
    progressCircle.style.strokeDashoffset = circumference;

    // Load initial data
    fetchReleases();

    // Event Listeners
    refreshBtn.addEventListener('click', () => fetchReleases(true));
    searchInput.addEventListener('input', handleSearch);
    clearSearchBtn.addEventListener('click', clearSearch);
    resetFiltersBtn.addEventListener('click', resetAllFilters);

    filterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            filterBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilter = btn.dataset.filter;
            renderTimeline();
        });
    });

    // Modal Close actions
    closeModalBtn.addEventListener('click', closeComposer);
    cancelTweetBtn.addEventListener('click', closeComposer);
    modalOverlay.addEventListener('click', closeComposer);
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && tweetModal.classList.contains('active')) {
            closeComposer();
        }
    });

    // Character counting
    tweetTextarea.addEventListener('input', updateCharCount);

    // Suggested tags click
    suggestedTags.forEach(tagBtn => {
        tagBtn.addEventListener('click', () => {
            const tag = tagBtn.dataset.tag;
            const currentVal = tweetTextarea.value;
            
            // Avoid duplicates
            if (!currentVal.includes(tag)) {
                const space = currentVal.endsWith(' ') || currentVal.length === 0 ? '' : ' ';
                tweetTextarea.value = currentVal + space + tag;
                updateCharCount();
            }
        });
    });

    // Post to X
    postTweetBtn.addEventListener('click', () => {
        const text = tweetTextarea.value;
        const twitterUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterUrl, '_blank', 'noopener,noreferrer');
        closeComposer();
        showToast("Opened tweet composer on X!");
    });

    // Fetch releases from Flask API
    function fetchReleases(forceRefresh = false) {
        showLoader();
        const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
        
        fetch(url)
            .then(res => res.json())
            .then(resData => {
                if (resData.status === 'success' || resData.status === 'warning') {
                    releaseData = resData.data;
                    updateSyncTime(resData.last_updated);
                    
                    if (resData.status === 'warning') {
                        showToast(resData.message);
                    } else if (forceRefresh) {
                        showToast("Release notes refreshed successfully!");
                    }
                    
                    calculateStats();
                    renderTimeline();
                } else {
                    showError(resData.message || "Failed to fetch release notes.");
                }
            })
            .catch(err => {
                console.error(err);
                showError("An error occurred while communicating with the server.");
            })
            .finally(() => {
                hideLoader();
            });
    }

    // Helper functions for Loader
    function showLoader() {
        loader.style.opacity = '1';
        loader.style.pointerEvents = 'all';
        refreshBtn.classList.add('loading');
        refreshBtn.disabled = true;
    }

    function hideLoader() {
        loader.style.opacity = '0';
        loader.style.pointerEvents = 'none';
        refreshBtn.classList.remove('loading');
        refreshBtn.disabled = false;
    }

    function showError(msg) {
        showToast(msg);
        console.error(msg);
    }

    // Update Sync Indicator
    function updateSyncTime(timestamp) {
        if (!timestamp) {
            syncStatus.textContent = "Never updated";
            return;
        }
        
        const updateText = () => {
            const seconds = Math.floor((new Date() - new Date(timestamp * 1000)) / 1000);
            
            if (seconds < 60) {
                syncStatus.textContent = "Synced just now";
            } else if (seconds < 3600) {
                const minutes = Math.floor(seconds / 60);
                syncStatus.textContent = `Synced ${minutes}m ago`;
            } else {
                const hours = Math.floor(seconds / 3600);
                syncStatus.textContent = `Synced ${hours}h ago`;
            }
        };

        updateText();
        // Clear previous interval if any
        if (window.syncInterval) clearInterval(window.syncInterval);
        window.syncInterval = setInterval(updateText, 30000);
    }

    // Calculate Statistics based on full dataset
    function calculateStats() {
        let activeDays = releaseData.length;
        let featuresCount = 0;
        let announcementsCount = 0;
        let changesCount = 0;
        let issuesCount = 0;

        releaseData.forEach(day => {
            day.updates.forEach(up => {
                const type = up.type.toLowerCase();
                if (type.includes('feature')) featuresCount++;
                else if (type.includes('announcement')) announcementsCount++;
                else if (type.includes('change') || type.includes('breaking')) changesCount++;
                else if (type.includes('issue') || type.includes('bug') || type.includes('fix')) issuesCount++;
            });
        });

        statDays.textContent = activeDays;
        statFeatures.textContent = featuresCount;
        statChanges.textContent = changesCount;
        statIssues.textContent = issuesCount;
    }

    // Search input handler
    function handleSearch(e) {
        searchQuery = e.target.value.toLowerCase().trim();
        clearSearchBtn.style.display = searchQuery.length > 0 ? 'block' : 'none';
        renderTimeline();
    }

    function clearSearch() {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        renderTimeline();
    }

    function resetAllFilters() {
        clearSearch();
        currentFilter = 'all';
        filterBtns.forEach(btn => {
            if (btn.dataset.filter === 'all') btn.classList.add('active');
            else btn.classList.remove('active');
        });
        renderTimeline();
    }

    // Render timeline feed
    function renderTimeline() {
        feedTimeline.innerHTML = '';
        let matchCount = 0;

        releaseData.forEach(day => {
            // Filter the updates inside the day
            const filteredUpdates = day.updates.filter(update => {
                // Category filter
                const matchesCategory = currentFilter === 'all' || 
                    update.type.toLowerCase() === currentFilter.toLowerCase() ||
                    (currentFilter === 'Change' && (update.type.toLowerCase().includes('change') || update.type.toLowerCase().includes('breaking'))) ||
                    (currentFilter === 'Issue' && (update.type.toLowerCase().includes('issue') || update.type.toLowerCase().includes('fix')));
                
                if (!matchesCategory) return false;

                // Search query filter
                if (searchQuery) {
                    const inType = update.type.toLowerCase().includes(searchQuery);
                    const inContent = update.content.toLowerCase().includes(searchQuery);
                    const inDate = day.date.toLowerCase().includes(searchQuery);
                    return inType || inContent || inDate;
                }

                return true;
            });

            if (filteredUpdates.length > 0) {
                matchCount += filteredUpdates.length;
                
                // Create Date Group Element
                const dateGroup = document.createElement('div');
                dateGroup.className = 'date-group';
                
                // Formatted day label (e.g. "Monday" from full date)
                let dayName = '';
                try {
                    const parsedDate = new Date(day.date);
                    if (!isNaN(parsedDate)) {
                        dayName = parsedDate.toLocaleDateString('en-US', { weekday: 'long' });
                    }
                } catch(e) {}

                dateGroup.innerHTML = `
                    <div class="date-sidebar">
                        <div class="date-sticky-card">
                            <span class="formatted-day">${dayName || 'Release'}</span>
                            <h2>${day.date}</h2>
                            <a href="${day.link}" target="_blank" rel="noopener" class="doc-link">
                                <span>Docs Link</span>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/>
                                </svg>
                            </a>
                        </div>
                    </div>
                    <div class="updates-stack" id="stack-${day.id}"></div>
                `;

                feedTimeline.appendChild(dateGroup);
                const stack = document.getElementById(`stack-${day.id}`);

                filteredUpdates.forEach(update => {
                    const card = document.createElement('div');
                    card.className = 'update-card';
                    card.dataset.type = update.type;
                    
                    card.innerHTML = `
                        <div class="card-header">
                            <span class="badge">${update.type}</span>
                        </div>
                        <div class="card-content">
                            ${update.content}
                        </div>
                        <div class="card-actions">
                            <button class="btn btn-tweet" title="Tweet about this update">
                                <svg viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                                </svg>
                                <span>Tweet</span>
                            </button>
                            <button class="btn btn-copy-link" title="Copy link to this specific date notes">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71" stroke-linecap="round" stroke-linejoin="round"/>
                                    <path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71" stroke-linecap="round" stroke-linejoin="round"/>
                                </svg>
                                <span>Copy Link</span>
                            </button>
                            <button class="btn btn-copy-text" title="Copy full plain text of this update">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" stroke-linecap="round" stroke-linejoin="round"/>
                                    <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" stroke-linecap="round" stroke-linejoin="round"/>
                                </svg>
                                <span>Copy Text</span>
                            </button>
                        </div>
                    `;

                    // Handle card click highlighting
                    card.addEventListener('click', (e) => {
                        if (e.target.closest('.btn')) return; // Skip highlight if button clicked
                        document.querySelectorAll('.update-card').forEach(c => c.classList.remove('selected'));
                        card.classList.add('selected');
                    });

                    // Add Event Listeners for actions
                    card.querySelector('.btn-tweet').addEventListener('click', () => openComposer(update, day));
                    card.querySelector('.btn-copy-link').addEventListener('click', () => {
                        copyToClipboard(day.link, "Link to release notes copied to clipboard!");
                    });
                    card.querySelector('.btn-copy-text').addEventListener('click', () => {
                        const copyStr = `BigQuery ${update.type} (${day.date}):\n${update.text}\n\nRead details: ${day.link}`;
                        copyToClipboard(copyStr, "Update text copied to clipboard!");
                    });

                    stack.appendChild(card);
                });
            }
        });

        // Show/hide no results
        noResults.style.display = matchCount === 0 ? 'flex' : 'none';
    }

    // Copy to Clipboard utility
    function copyToClipboard(text, successMessage) {
        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(text).then(() => {
                showToast(successMessage);
            }).catch(err => {
                fallbackCopy(text, successMessage);
            });
        } else {
            fallbackCopy(text, successMessage);
        }
    }

    function fallbackCopy(text, successMessage) {
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.left = "-999999px";
        textArea.style.top = "-999999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
            document.execCommand('copy');
            showToast(successMessage);
        } catch (err) {
            console.error('Fallback copy failed', err);
            showToast("Failed to copy text.");
        }
        document.body.removeChild(textArea);
    }

    // Show Toast Message
    function showToast(message) {
        toastMessage.textContent = message;
        toast.style.display = 'flex';
        // Force reflow
        toast.offsetHeight;
        toast.classList.add('show');
        
        if (window.toastTimeout) clearTimeout(window.toastTimeout);
        
        window.toastTimeout = setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => {
                toast.style.display = 'none';
            }, 300);
        }, 3000);
    }

    // Open Tweet Composer Modal
    function openComposer(update, day) {
        selectedUpdate = { update, day };
        
        // Setup details card in modal
        tweetBadge.className = 'badge';
        tweetBadge.classList.add(`badge-${update.type.toLowerCase()}`);
        tweetBadge.textContent = update.type;
        tweetDate.textContent = day.date;
        tweetSourceText.textContent = update.text;

        // Compose initial tweet text (keep details crisp, truncate update text if necessary)
        const header = `🚀 BigQuery ${update.type} (${day.date}):\n`;
        const footer = `\n\nRead more: ${day.link}`;
        
        // Calculate max description length (280 - header - footer - tags)
        const targetTags = "\n#BigQuery #GoogleCloud";
        const totalStaticLen = header.length + footer.length + targetTags.length;
        const maxDescLen = 280 - totalStaticLen;
        
        let desc = update.text;
        if (desc.length > maxDescLen) {
            desc = desc.substring(0, maxDescLen - 3) + '...';
        }

        tweetTextarea.value = `${header}${desc}${targetTags}${footer}`;
        
        // Show modal
        tweetModal.classList.add('active');
        document.body.style.overflow = 'hidden';
        
        updateCharCount();
        
        // Focus textarea
        setTimeout(() => {
            tweetTextarea.focus();
            tweetTextarea.setSelectionRange(header.length, header.length + desc.length);
        }, 100);
    }

    // Close Modal Composer
    function closeComposer() {
        tweetModal.classList.remove('active');
        document.body.style.overflow = '';
        selectedUpdate = null;
    }

    // Update Tweet Character Counter & Progress ring
    function updateCharCount() {
        const text = tweetTextarea.value;
        const count = text.length;
        const remaining = 280 - count;
        
        charCountEl.textContent = remaining;
        
        // Handle warning/error states
        const counterContainer = document.querySelector('.character-counter');
        counterContainer.className = 'character-counter';
        
        if (remaining < 0) {
            counterContainer.classList.add('error');
            postTweetBtn.disabled = true;
        } else if (remaining <= 40) {
            counterContainer.classList.add('warning');
            postTweetBtn.disabled = false;
        } else {
            postTweetBtn.disabled = false;
        }

        // Circular progress calculation
        const percent = Math.min(Math.max((count / 280) * 100, 0), 100);
        const offset = circumference - (percent / 100) * circumference;
        progressCircle.style.strokeDashoffset = offset;
        
        // Change progress ring color
        if (remaining < 0) {
            progressCircle.style.stroke = '#ef4444';
        } else if (remaining <= 40) {
            progressCircle.style.stroke = '#f59e0b';
        } else {
            progressCircle.style.stroke = '#3b82f6';
        }
    }
});
