$(document).ready(function () {

    function escapeHTML(str) {
        return str.replace(/&/g, "&amp;")
                  .replace(/</g, "&lt;")
                  .replace(/>/g, "&gt;")
                  .replace(/"/g, "&quot;")
                  .replace(/'/g, "&#039;");
      }

    function checkAuth() {
        return new Promise((resolve, reject) => {
            $.ajax({
                url: `${config.backendUrl}/api/auth/check`,
                method: 'GET',
                xhrFields: {
                    withCredentials: true
                },
                success: function (data) {
                    resolve({ "Auth": data.isAuthenticated });
                },
                error: function () {
                    resolve({ "Auth": false });
                }
            });
        });
    }

    function displayCommunityPosts(sortby = null) {
        $.ajax({
            url: `${config.backendUrl}/api/auth/retrieve-community-users-data`,
            method: 'GET',
            dataType: 'json',
            xhrFields: {
                withCredentials: true
            },
            success: function (data) {
                const container = $('#manage-user-community-container').html('');
    
                let postsToDisplay = data.posts;
    
                if (sortby === true) {
                    postsToDisplay = data.posts.filter(post => post.user_banned === true);
                } else if (sortby === false) {
                    postsToDisplay = data.posts.filter(post => post.user_banned === false);
                }
    
                if (postsToDisplay.length === 0) {
                    $("#search-posts").hide();
                    $(container).html(`
                        <div class="container d-flex justify-content-center align-items-center min-vh-100" style="padding-top: 20%;">
                            <div class="text-center">
                                <div class="icon-container">
                                    <i class="fas fa-users"></i>
                                </div>
                                <p class="mt-3 text-muted">No post found.</p>
                            </div>
                        </div>
                    `);
                } else {
                    $("#search-posts").show();
                    renderCommunityCards(postsToDisplay, container);
    
                    $('#user-search-input').on('input', function () {
                        const searchTerm = $(this).val().toLowerCase();
    
                        const filteredPosts = postsToDisplay.filter(post =>
                            post.username.toLowerCase().includes(searchTerm) || post._id.includes(searchTerm)
                        );
    
                        container.html('');
                        renderCommunityCards(filteredPosts, container);
                    });
                }
            },
            error: function (jqXHR) {
                const errorMessage = jqXHR.responseJSON?.message || 'An error occurred while retrieving posts.';
                showToast(errorMessage, '#b42318');
            }
        });
    }

    function renderCommunityCards(posts, container) {
        if (posts.length === 0) {
            $(container).html(`
                <div class="container d-flex justify-content-center align-items-center min-vh-100">
                    <div class="text-center">
                        <div class="icon-container">
                            <i class="fas fa-users"></i>
                        </div>
                        <p class="mt-3 text-muted">No post found.</p>
                    </div>
                </div>
            `);
        } else {
            posts.reverse().forEach(item => {
                const isAccountBanned = item.user_banned ? "(banned)" : '';
                const isPostHidden = item.user_banned ? "whitesmoke" : 'white';
    
                const safeDescription = escapeHTML(item.post_description);
    
                const viewPostDescriptionButton = item.post_description.length < 50 ? '' : `
                    <button class="btn btn-view community-view-btn" data-info="${safeDescription}" data-id="${item._id}">
                        <i class="fas fa-eye"></i>
                    </button>`;
    
                const viewPostCommentsButton = item.comments.length !== 0 ? `
                    <button class="btn btn-comments community-comments-btn" data-id="${item._id}">
                        <i class="fas fa-comments"></i>
                    </button>` : '';
    
                const viewPostReportsButton = item.reports.length !== 0 ? `
                    <button class="btn btn-report community-report-btn" data-id="${item._id}">
                        <i class="fas fa-flag"></i>
                    </button>` : '';
    
                const displayUsername = item.role === 'admin' 
                    ? `${item.username} <i class="fas fa-check-circle" style="color: #33621c;"></i>` 
                    : item.username;
    
                const cardHtml = `
                    <div class="col-md-6 col-lg-4 mt-4 mb-2" style="min-width: -webkit-fill-available;">
                        <div class="user-card" style="background-color: ${isPostHidden}; overflow: hidden;">
                            <div class="user-avatar">
                                <img src="${item.profile_pic}" alt="User Avatar">
                            </div>
                            <div class="user-details">
                                <h5 class="user-name">${displayUsername} <small>${isAccountBanned}</small></h5>
                                <p class="post-description" style="margin-bottom: 0; word-wrap: break-word; overflow-wrap: break-word;">
                                    ${safeDescription.length > 50 ? safeDescription.substring(0, 50) + '...' : safeDescription}
                                </p>
                                <p class="stats" style="margin-bottom: 0;">
                                    Likes: ${item.likes.length} | Comments: <span class="total-comments">${item.comments.length}</span> | Reports: <span class="total-reports">${item.reports.length}</span>
                                    <br>
                                </p>
                                <small class="text-muted">Post Id: ${item._id}</small>
                            </div>
                            <div class="user-actions">
                                ${viewPostDescriptionButton}
                                ${viewPostCommentsButton}
                                ${viewPostReportsButton}
                                <button onclick="window.open('${config.backendUrl}/community/share/${item._id}', '_blank');" class="btn community-view-post-btn">
                                    <i class="fas fa-external-link-alt"></i>
                                </button>
                                <button class="btn btn-delete community-delete-btn" data-id="${item._id}" data-user-id="${item.user_id}" data-disease-name="${item.disease_name}" data-share-post-id="${item.post_id}">
                                    <i class="fas fa-trash-alt"></i>
                                </button>
                            </div>
                        </div>
                    </div>`;
    
                container.append(cardHtml);
            });
        }
    }

    document.getElementById("sort-user-community-dropdown").addEventListener("change", function() {
        const selectedValue = this.value;
        if (selectedValue === "posts") {
            displayCommunityPosts(); 
        }else if (selectedValue === "unbanned-posts") {
            displayCommunityPosts(false); 
        } else if (selectedValue === "banned-posts") {
            displayCommunityPosts(true); 
        }
    });

    function displayCommunityPostsReports(currentPostId) {
        $.ajax({
            url: `${config.backendUrl}/api/auth/retrieve-community-reports-users-data`,
            method: 'POST',
            data: { PostId: currentPostId },
            xhrFields: {
                withCredentials: true
            },
            success: function (data) {

                const container = $('#community-post-reports-info').html('');

                if (data.reports.length === 0) {
                    const emptyStateUI = `
                        <div class="empty-state-container text-center mt-3">
                            <h5>Currently, the post has no reports!</h5>
                        </div>
                    `;
                    $(container).append(emptyStateUI);
                } else {

                    data.reports.reverse().forEach(reports => {
                        const reportedUser = data.reportedUsers.find(user => user._id.toString() === reports.user_id.toString());


                        const showCommentsCard = `
                        <div class="card mb-3 mt-2 mx-3 rounded-3" data-report-id="${reports._id}" data-reported-user-id="${reports.user_id}">
                            <div class="card-body p-3">
                                <div class="d-flex justify-content-between align-items-center mb-3" id="card-body-container">
                                    <div class="d-flex align-items-center">
                                        <img src="${config.assetUrl(reportedUser.profilePicture)}" class="rounded-circle" style="object-fit: cover;" width="60" height="60">
                                        <div class="ms-2 ml-2">
                                            <h6 class="mb-0 fw-bold ml-1" style="word-wrap: break-word !important;overflow-wrap: break-word;">${reportedUser.username}</h6>
                                            <small class="text-muted">Reported At ${new Date(reports.reported_at
                        ).toISOString().split('T')[0]}</small><br>
                                            <small class="text-muted">User Id: ${reports.user_id}</small> 
                                        </div>
                                    </div>
                                    <button class="btn btn-sm delete-report-btn" data-post-id="${data.postId}" data-report-id="${reports._id}" data-reported-user-id="${reports.user_id}">
                                            <i class="fas fa-trash-alt fa-lg"></i>
                                    </button>
                                </div>
                            </div>
                        </div>
                        `;
                        $(container).append(showCommentsCard);
                    });
                }
            },
            error: function (error) {
                console.error('Error:', error);
            }
        });
    }

    function displayCommunityPostComments(currentPostId) {
        $.ajax({
            url: `${config.backendUrl}/api/auth/retrieve-community-comments-users-data`,
            method: 'POST',
            data: { PostId: currentPostId },
            xhrFields: {
                withCredentials: true
            },
            success: function (data) {

                const container = $('#community-post-comments-info').html('');

                if (data.posts.length === 0) {
                    const emptyStateUI = `
                        <div class="empty-state-container text-center mt-3">
                            <h5>Currently, the post has no comments!</h5>
                        </div>
                    `;
                    $(container).append(emptyStateUI);
                } else {
                    data.posts.reverse().forEach(comment => {

                        const showCommentsCard = `
                        <div class="card mb-3 mt-2 mx-3 rounded-3" data-comment-id="${comment._id}">
                            <div class="card-body p-3">
                                <div class="d-flex justify-content-between align-items-center mb-3" id="card-body-container">
                                    <div class="d-flex align-items-center">
                                        <img src="${config.assetUrl(comment.profilePicture)}" class="rounded-circle" style="object-fit: cover;" width="60" height="60">
                                        <div class="ms-2 ml-2">
                                            <h6 class="mb-0 fw-bold ml-1">${escapeHTML(comment.username)}</h6>
                                            <small class="text-muted">${new Date(comment.created_at).toISOString().split('T')[0]}</small>
                                        </div>
                                    </div>
                                    </div>
                                    <p class="mb-0">${escapeHTML(comment.comment_text)}</p> 
                                    <button class="btn btn-sm delete-comment" data-post-id="${data.PostId}" data-comment-id="${comment._id}">
                                        Delete Comment
                                    </button>
                            </div>
                        </div>
                        `;

                        $(container).append(showCommentsCard);
                    });
                }
            },
            error: function (error) {
                console.error('Error:', error);
            }
        });
    }

    $("#manage-user-community-container").on('click', '.community-view-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const info = $(this).data('info');

                $("#community-post-info").text(info)
                $("#viewCommunityPostDetailsModal").modal('show');
            } else {
                $("#viewCommunityPostDetailsModal").modal('hide');
            }
        });
    });

    $("#manage-user-community-container").on('click', '.community-comments-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const currentPostId = $(this).data('id');
                displayCommunityPostComments(currentPostId);
                $("#viewCommunityPostCommentsModal").modal('show')
            } else {
                $("#viewCommunityPostCommentsModal").modal('hide')
            }
        });
    });

    $("#manage-user-community-container").on('click', '.community-report-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const postId = $(this).data('id')
                displayCommunityPostsReports(postId);
                $("#viewPostReportsModal").modal("show")
            } else {
                $("#viewPostReportsModal").modal("hide")
            }
        });
    });

    $("#community-post-comments-info").on('click', '.delete-comment', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const commentId = $(this).data('comment-id')
                const postId = $(this).data('post-id')

                $.ajax({
                    url: `${config.backendUrl}/api/auth/delete-community-comments`,
                    type: 'DELETE',
                    xhrFields: { withCredentials: true },
                    data: { commentId: commentId, currentPostId: postId },
                    success: function (response) {
                        $(".total-comments").text(response.updatedCommentLength);
                        displayCommunityPostComments(postId);
                    },
                    error: function (err) {
                        showToast(err.responseJSON?.error || err.responseJSON?.message || "Something went wrong.", "#f44336");
                    }
                });

            }
        });
    });

    $("#manage-user-community-container").on('click', '.community-delete-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                Swal.fire({
                    title: 'Are you sure?',
                    text: 'Do you want to delete this community post?',
                    icon: 'warning',
                    showCancelButton: true,
                    confirmButtonText: 'Yes, delete it!',
                    cancelButtonText: 'No, keep it',
                    reverseButtons: true,
                    hideClass: {
                        popup: 'swal2-no-animation',
                    },
                    customClass: {
                        confirmButton: 'custom-confirm-button',
                        cancelButton: 'custom-cancel-button'
                    }
                }).then((result) => {
                    if (result.isConfirmed) {
                        const communityPostId = $(this).data('id');
                        const userId = $(this).data('user-id');
                        const sharePostId = $(this).data('share-post-id');
                        const diseaseLabel = $(this).data('disease-name');


                        $.ajax({
                            url: `${config.backendUrl}/api/auth/delete-users-community-post`,
                            method: 'DELETE',
                            contentType: 'application/json',
                            data: JSON.stringify({ userId: userId, communityPostId: communityPostId, sharePostId: sharePostId, diseaseLabel: diseaseLabel }),
                            xhrFields: {
                                withCredentials: true
                            },
                            success: function (response) {
                                displayCommunityPosts();
                            },
                            error: function (error) {
                                if (error.status === 404) { showToast('That post was already removed. Refreshing the list.', '#6c757d'); displayCommunityPosts(); } else { showToast(error.responseJSON?.message || 'Something went wrong. Please try again.', '#f44336'); }
                            }
                        });

                    }
                })
            }
        })
    })


    $("#community-post-reports-info").on('click', '.delete-report-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const reportedUserId = $(this).data('reported-user-id');
                const postId = $(this).data('post-id');

                $.ajax({
                    url: `${config.backendUrl}/api/auth/delete-community-reported-user`,
                    type: 'DELETE',
                    xhrFields: { withCredentials: true },
                    data: { reportedUserId: reportedUserId, postId: postId },
                    success: function (response) {
                        $(".total-reports").text(response.updatedReportsLength);
                        displayCommunityPostsReports(postId);
                    },
                    error: function (err) {
                        showToast(err.responseJSON?.error || err.responseJSON?.message || "Something went wrong.", "#f44336");
                    }
                });
            }
        });
    });


    function showToast(message, color) {
        Toastify({
            text: message,
            offset: { y: "5rem" },
            duration: 1500,
            close: true,
            gravity: "top",
            position: "right",
            style: { background: color }
        }).showToast();
    }

    displayCommunityPosts();

})