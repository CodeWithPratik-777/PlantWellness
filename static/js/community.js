const cfg = window.config;
if (!cfg || !cfg.backendUrl) { console.error('PlantWellness configuration failed to load.'); }
function loadCard(cardId) {
    $('#ajax-content').html('<div class="community-loading py-4 text-center"><span class="spinner-border spinner-border-sm mr-2"></span>Loading…</div>');

    $.ajax({
        url: `${cfg.backendUrl}/api/auth/fetch-plant-info`,
        method: 'GET',
        data: { card: cardId },
        success: function (response) {
            $('#ajax-content').html(response);
            // The card HTML is returned by the API server (often port 5001), but
            // shared-post pages belong to the frontend origin (often port 3000).
            // Resolve these links explicitly against the page the user is viewing.
            $('#ajax-content a[href*="/community/share/"]').each(function () {
                const href = this.getAttribute('href') || '';
                const marker = '/community/share/';
                const index = href.indexOf(marker);
                if (index !== -1) {
                    const path = href.slice(index);
                    this.href = `${window.location.origin}${path}`;
                }
            });
        },
        error: function () {
            $('#ajax-content').html('<div class="alert alert-light border text-center mb-0">This section is temporarily unavailable.</div>');
        }
    });

    document.querySelectorAll('.sidebar-btn').forEach(btn => btn.classList.remove('sidebar-btn-active'));
    const activeButton = document.getElementById(`${cardId}-btn`);
    if (activeButton) activeButton.classList.add('sidebar-btn-active');
}

$(document).ready(function () {
    let userId = null;
    let currentPostId = null;
    let lastSearchQuery = '';
    const commentCooldownDuration = 10000;

    function escapeHTML(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function formatDate(value) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return 'Recently';
        return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    }

    function displayName(username, role) {
        const safe = escapeHTML(username || 'User');
        return role === 'admin'
            ? `${safe} <i class="fas fa-check-circle verified-badge" aria-label="Verified administrator"></i>`
            : safe;
    }

    function showToast(message, color = '#33621c') {
        if (window.Toastify) {
            Toastify({
                text: message,
                offset: { y: '5rem' },
                duration: 2600,
                close: true,
                gravity: 'top',
                position: 'right',
                stopOnFocus: true,
                style: { background: color }
            }).showToast();
        } else {
            console.log(message);
        }
    }

    function apiError(xhr, fallback = 'Something went wrong. Please try again.') {
        return xhr?.responseJSON?.message || xhr?.responseJSON?.error || fallback;
    }

    function removePostFromUI(postId, message = 'This post is no longer available.') {
        $(`.community-post-card[data-post-id="${postId}"]`).fadeOut(180, function () { $(this).remove(); });
        if (String(currentPostId) === String(postId)) {
            currentPostId = null;
            $('#commentModal').modal('hide');
            $('#viewModal').modal('hide');
        }
        showToast(message, '#6c757d');
        setTimeout(() => fetchPosts(lastSearchQuery), 250);
    }

    function checkAuth() {
        return new Promise(resolve => {
            $.ajax({
                url: `${cfg.backendUrl}/api/auth/check`,
                method: 'GET',
                xhrFields: { withCredentials: true },
                success: data => resolve(Boolean(data?.isAuthenticated)),
                error: () => resolve(false)
            });
        });
    }

    function fetchUserComments() {
        if (!currentPostId) return;

        $.ajax({
            url: `${cfg.backendUrl}/api/auth/get-comments`,
            method: 'GET',
            xhrFields: { withCredentials: true },
            success: function (data) {
                const currentPost = (data.posts || []).find(post => String(post._id) === String(currentPostId));
                const $feed = $('.comments-feed').empty();

                if (!currentPost) {
                    $('#commentModal').modal('hide');
                    currentPostId = null;
                    showToast('This post was removed by its owner or moderator.', '#6c757d');
                    fetchPosts(lastSearchQuery);
                    return;
                }

                const comments = Array.isArray(currentPost.comments) ? [...currentPost.comments].reverse() : [];
                if (!comments.length) {
                    $feed.html('<div class="empty-state-container text-center mt-3"><h6 class="text-muted">No comments yet. Be the first to comment.</h6></div>');
                    return;
                }

                comments.forEach(comment => {
                    const isUserComment = String(comment.user_id) === String(userId);
                    const profile = cfg.assetUrl(comment.profilePicture) || '/static/images/user profile pictures/default-profile-picture.png';
                    const deleteButton = isUserComment ? `
                        <button type="button" class="btn btn-sm delete-comment mt-2" data-comment-id="${escapeHTML(comment._id)}">
                            <i class="fas fa-trash-alt mr-1"></i> Delete
                        </button>` : '';

                    $feed.append(`
                        <div class="card mb-3 mx-1 community-comment-card" data-comment-id="${escapeHTML(comment._id)}">
                            <div class="card-body p-3">
                                <div class="d-flex align-items-center mb-2">
                                    <img src="${escapeHTML(profile)}" class="rounded-circle community-comment-avatar" alt="">
                                    <div class="ml-2 min-width-0">
                                        <h6 class="mb-0 font-weight-bold">${displayName(comment.username, comment.comment_user_role)}</h6>
                                        <small class="text-muted">${formatDate(comment.created_at)}</small>
                                    </div>
                                </div>
                                <p class="mb-0 community-comment-text">${escapeHTML(comment.comment_text)}</p>
                                ${deleteButton}
                            </div>
                        </div>
                    `);
                });
            },
            error: function (xhr) {
                if (xhr.status === 404) {
                    $('#commentModal').modal('hide');
                    currentPostId = null;
                    showToast('This post is no longer available.', '#6c757d');
                    fetchPosts(lastSearchQuery);
                } else {
                    $('.comments-feed').html('<div class="alert alert-light border text-center">Comments could not be loaded. Please try again.</div>');
                }
            }
        });
    }

    function renderEmpty(message, image = '/static/images/No posts avaliable.png') {
        $('.post-feed').html(`
            <div class="community-empty-state text-center py-5 px-3">
                <img src="${escapeHTML(image)}" class="img-fluid" alt="">
                <h5 class="mt-3 mb-2">${escapeHTML(message)}</h5>
                <p class="text-muted mb-0">Try again later or adjust your search.</p>
            </div>
        `);
    }

    function fetchPosts(searchQuery = '') {
        lastSearchQuery = String(searchQuery || '').trim().toLowerCase();
        $('.post-feed').html('<div class="community-loading text-center py-5"><span class="spinner-border mr-2"></span>Loading community posts…</div>');

        $.ajax({
            url: `${cfg.backendUrl}/api/auth/get-posts`,
            method: 'GET',
            xhrFields: { withCredentials: true },
            success: function (data) {
                const posts = Array.isArray(data.posts) ? data.posts : [];
                const filteredPosts = posts.filter(post => {
                    if (post.user_banned) return false;
                    const username = String(post.username || '').toLowerCase();
                    const diseaseName = String(post.disease_name || '').toLowerCase();
                    return !lastSearchQuery || username.includes(lastSearchQuery) || diseaseName.includes(lastSearchQuery);
                });

                if (!posts.filter(post => !post.user_banned).length) {
                    $('#community-r-sidebar-container').hide();
                    $('#community-container').addClass('community-container-centered');
                    renderEmpty('No community posts yet.');
                    return;
                }

                if (!filteredPosts.length) {
                    $('#community-r-sidebar-container').show();
                    $('#community-container').addClass('community-container-centered');
                    $('.post-feed').html('<div class="community-empty-state text-center py-5"><i class="fas fa-search fa-2x mb-3 text-muted"></i><h5>No matching posts</h5><p class="text-muted">Try another username or disease name.</p></div>');
                    return;
                }

                $('#community-r-sidebar-container').show();
                $('#community-container').removeClass('community-container-centered');
                $('.post-feed').empty();

                filteredPosts.forEach(post => {
                    const likes = Array.isArray(post.likes) ? post.likes : [];
                    const comments = Array.isArray(post.comments) ? post.comments : [];
                    const reports = Array.isArray(post.reports) ? post.reports : [];
                    const isLiked = likes.some(like => String(like.user_id) === String(userId));
                    const hasReported = reports.some(report => String(report.user_id) === String(userId));
                    const description = String(post.post_description || '');
                    const longDescription = description.length > 200;
                    const safeDescription = escapeHTML(description);
                    const imageUrl = cfg.assetUrl(post.file_link) || '/static/images/Image-Not-Avaliable.jpg';
                    const profileUrl = cfg.assetUrl(post.profile_pic) || '/static/images/user profile pictures/default-profile-picture.png';
                    const phone = String(post.phone || '').trim();

                    $('.post-feed').append(`
                        <article class="card mb-4 community-post-card" data-post-id="${escapeHTML(post._id)}">
                            <div class="card-body">
                                <div class="d-flex align-items-center mb-3">
                                    <img src="${escapeHTML(profileUrl)}" class="rounded-circle community-post-avatar mr-2" alt="">
                                    <div class="min-width-0">
                                        <h6 class="mb-0 text-truncate">${displayName(post.username, post.role)}</h6>
                                        <small class="text-muted">${formatDate(post.created_at)}</small>
                                    </div>
                                </div>
                                <div class="mb-2"><span class="community-disease-tag">#${escapeHTML(post.disease_name || 'Plant health')}</span></div>
                                <p class="mb-2 community-post-description">${longDescription ? `${safeDescription.substring(0, 200)}…` : safeDescription}</p>
                                ${longDescription ? `<button type="button" class="btn btn-sm post-btn view-btn mb-2" data-info="${safeDescription}"><i class="fas fa-eye mr-1"></i> View</button>` : ''}
                                <img src="${escapeHTML(imageUrl)}" class="img-fluid post-image mb-3" alt="Community plant post" loading="lazy" onerror="this.src='/static/images/Image-Not-Avaliable.jpg'">
                                <div class="community-actions">
                                    <div class="community-actions-left">
                                        <button type="button" class="btn btn-sm post-btn like-btn" data-postid="${escapeHTML(post._id)}">
                                            <i class="fas fa-heart"></i> <span class="like-label">${isLiked ? 'Liked' : 'Like'}</span> <span class="likeCount">${likes.length}</span>
                                        </button>
                                        <button type="button" class="btn btn-sm post-btn comment-btn" data-commentid="${escapeHTML(post._id)}">
                                            <i class="fas fa-comment"></i> Comment <span class="commentCount">${comments.length}</span>
                                        </button>
                                        <div class="dropdown d-inline-block">
                                            <button type="button" class="btn btn-sm post-btn" data-toggle="dropdown" aria-haspopup="true" aria-expanded="false" aria-label="More options">
                                                <i class="fas fa-ellipsis-h"></i>
                                            </button>
                                            <div class="dropdown-menu dropdown-menu-right">
                                                ${hasReported
                                                    ? '<button class="dropdown-item community-reported-item" type="button" disabled><i class="fas fa-check-circle mr-2"></i> Reported</button>'
                                                    : `<button class="dropdown-item report-btn" type="button" data-reportid="${escapeHTML(post._id)}"><i class="fas fa-flag mr-2"></i> Report</button>`}
                                            </div>
                                        </div>
                                    </div>
                                    <div class="community-share-actions">
                                        <button type="button" class="icon-action share-btn" data-shareid="${escapeHTML(post._id)}" aria-label="Copy post link" title="Copy post link"><i class="fas fa-clipboard"></i></button>
                                        ${phone ? `<button type="button" class="icon-action phone-btn" data-phone="${escapeHTML(phone)}" aria-label="Call user" title="Call user"><i class="fas fa-phone-alt"></i></button>` : ''}
                                        <button type="button" class="icon-action whatsapp-share-btn" data-shareid="${escapeHTML(post._id)}" aria-label="Share on WhatsApp" title="Share on WhatsApp"><i class="fab fa-whatsapp"></i></button>
                                    </div>
                                </div>
                            </div>
                        </article>
                    `);
                });
            },
            error: function () {
                $('.post-feed').html('<div class="alert alert-light border text-center my-4"><i class="fas fa-exclamation-circle mr-2"></i>Community posts are temporarily unavailable. Please refresh and try again.</div>');
            }
        });
    }

    // One delegated event layer. It survives post re-renders and avoids duplicate handlers.
    $('.post-feed').on('click', '.view-btn', function () {
        checkAuth().then(authenticated => {
            if (!authenticated) return (window.location.href = '/login');
            $('#post-desctription-content').text($(this).attr('data-info') || '');
            $('#viewModal').modal('show');
        });
    });

    $('.post-feed').on('click', '.like-btn', function () {
        const $button = $(this);
        const postId = $button.data('postid');
        checkAuth().then(authenticated => {
            if (!authenticated) return (window.location.href = '/login');
            if ($button.data('busy')) return;
            $button.data('busy', true).prop('disabled', true);

            $.ajax({
                url: `${cfg.backendUrl}/api/auth/like`,
                method: 'PUT',
                xhrFields: { withCredentials: true },
                data: { postId },
                success: function (response) {
                    const likes = Array.isArray(response.likes) ? response.likes.length : 0;
                    $button.find('.likeCount').text(likes);
                    $button.find('.like-label').text(response.liked ? 'Liked' : 'Like');
                },
                error: function (xhr) {
                    if (xhr.status === 404) removePostFromUI(postId);
                    else showToast(apiError(xhr, 'Could not update your like.'), '#f44336');
                },
                complete: function () { $button.data('busy', false).prop('disabled', false); }
            });
        });
    });

    $('.post-feed').on('click', '.comment-btn', function () {
        const postId = $(this).data('commentid');
        checkAuth().then(authenticated => {
            if (!authenticated) return (window.location.href = '/login');
            currentPostId = postId;
            $('#commentMessage').val('');
            $('#commentModal').modal('show');
            fetchUserComments();
        });
    });

    $('#commentForm').on('submit', function (event) {
        event.preventDefault();
        const commentMessage = String($('#commentMessage').val() || '').trim();
        const submitButton = $('#commentForm button[type="submit"]');
        if (!currentPostId) return showToast('This post is no longer available.', '#6c757d');
        if (!commentMessage) return showToast('Please write a comment first.', '#f44336');
        if (commentMessage.length > 350) return showToast('Comment must be 350 characters or less.', '#f44336');
        if (submitButton.data('cooldown')) return;

        submitButton.data('cooldown', true).prop('disabled', true).text('Posting…');
        $.ajax({
            url: `${cfg.backendUrl}/api/auth/comment`,
            method: 'POST',
            contentType: 'application/json',
            xhrFields: { withCredentials: true },
            data: JSON.stringify({ postId: currentPostId, comment_text: commentMessage }),
            success: function (response) {
                $('#commentMessage').val('');
                const count = response?.post?.comments?.length;
                const $card = $(`.community-post-card[data-post-id="${currentPostId}"]`);
                if ($card.length && Number.isFinite(count)) $card.find('.commentCount').text(count);
                fetchUserComments();
            },
            error: function (xhr) {
                if (xhr.status === 404) {
                    $('#commentModal').modal('hide');
                    removePostFromUI(currentPostId, 'This post was removed before your comment was submitted.');
                    currentPostId = null;
                } else {
                    showToast(apiError(xhr, 'Unable to post your comment.'), '#f44336');
                }
            },
            complete: function () {
                setTimeout(() => submitButton.data('cooldown', false).prop('disabled', false).text('Post Comment'), commentCooldownDuration);
            }
        });
    });

    $('.comments-feed').on('click', '.delete-comment', function () {
        const commentId = $(this).data('comment-id');
        if (!currentPostId || !commentId) return;

        $.ajax({
            url: `${cfg.backendUrl}/api/auth/delete-comment`,
            type: 'DELETE',
            xhrFields: { withCredentials: true },
            data: { commentId, currentPostId },
            success: function (response) {
                const $card = $(`.community-post-card[data-post-id="${currentPostId}"]`);
                $card.find('.commentCount').text(response.updatedCommentLength ?? 0);
                fetchUserComments();
            },
            error: function (xhr) {
                if (xhr.status === 404 || xhr.status === 403) {
                    $('#commentModal').modal('hide');
                    const id = currentPostId;
                    currentPostId = null;
                    if (xhr.status === 404) removePostFromUI(id, 'This post is no longer available.');
                    else showToast(apiError(xhr, 'You cannot delete this comment.'), '#f44336');
                } else {
                    showToast(apiError(xhr, 'Unable to delete the comment.'), '#f44336');
                }
            }
        });
    });

    $('.post-feed').on('click', '.report-btn', function () {
        checkAuth().then(authenticated => {
            if (!authenticated) return (window.location.href = '/login');
            currentPostId = $(this).data('reportid');
            $('#reportForm')[0].reset();
            $('#additionalInfo').removeClass('is-invalid');
            $('#reportModal').modal('show');
        });
    });

    $('#reportForm').on('submit', function (event) {
        event.preventDefault();
        const reason = $('#reportReason').val();
        const additionalInfo = String($('#additionalInfo').val() || '').trim();
        if (!reason) return showToast('Please select a reason.', '#f44336');
        if (reason === 'other' && !additionalInfo) {
            $('#additionalInfo').addClass('is-invalid');
            return;
        }

        const postId = currentPostId;
        const $button = $('#post-report-btn');
        $button.prop('disabled', true).text('Sending…');
        $.ajax({
            url: `${cfg.backendUrl}/api/auth/reportPost`,
            method: 'POST',
            contentType: 'application/json',
            xhrFields: { withCredentials: true },
            data: JSON.stringify({ post_id: postId, reason, additionalInfo }),
            success: function () {
                $('#reportModal').modal('hide');
                showToast('Post reported. Thank you!');
                fetchPosts(lastSearchQuery);
            },
            error: function (xhr) {
                if (xhr.status === 404) removePostFromUI(postId);
                else showToast(apiError(xhr, 'Unable to report this post.'), '#f44336');
            },
            complete: function () { $button.prop('disabled', false).text('Report Post'); }
        });
    });

    $('.post-feed').on('click', '.share-btn', function () {
        const postId = $(this).data('shareid');
        const postLink = `${window.location.origin}/community/share/${encodeURIComponent(postId)}`;
        if (!navigator.clipboard) return showToast('Clipboard is unavailable in this browser.', '#f44336');
        navigator.clipboard.writeText(postLink).then(() => showToast('Post link copied!')).catch(() => showToast('Could not copy the link.', '#f44336'));
    });

    $('.post-feed').on('click', '.whatsapp-share-btn', function () {
        const postId = $(this).data('shareid');
        const postLink = `${window.location.origin}/community/share/${encodeURIComponent(postId)}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(postLink)}`, '_blank', 'noopener,noreferrer');
    });

    $('.post-feed').on('click', '.phone-btn', function () {
        const phone = String($(this).data('phone') || '').trim();
        if (/^[+0-9][0-9\-\s()]{5,20}$/.test(phone)) window.location.href = `tel:${phone}`;
    });

    $('#commentModal').on('hidden.bs.modal', function () {
        currentPostId = null;
        $('#commentMessage').val('');
    });

    $('#user-search-input').on('input', function () {
        fetchPosts($(this).val());
    });

    $.ajax({
        url: `${cfg.backendUrl}/api/auth/retrieve-user-data`,
        method: 'GET',
        xhrFields: { withCredentials: true },
        success: function (data) {
            if (data.success) {
                userId = data.userId;
                $('#greetings').text(new Date().getHours() < 12 ? 'Good Morning, ' : new Date().getHours() < 18 ? 'Good Afternoon, ' : 'Good Evening, ');
                $('#username').html(displayName(data.username, data.role));
                $('#community-pic-preview').attr('src', cfg.assetUrl(data.profilePicture));
            }
            fetchPosts();
        },
        error: function () { fetchPosts(); }
    });

    loadCard('common');
});
