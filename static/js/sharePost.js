$(document).ready(function () {
    const cfg = window.config;
    if (!cfg || !cfg.backendUrl) { console.error('PlantWellness configuration failed to load.'); return; }
    const postId = $('body').data('post-id');
    const dataToSend = { postId: postId }; 

    function escapeHTML(str) {
        return str.replace(/&/g, "&amp;")
                  .replace(/</g, "&lt;")
                  .replace(/>/g, "&gt;")
                  .replace(/"/g, "&quot;")
                  .replace(/'/g, "&#039;");
      }

    $.ajax({
        url: `${cfg.backendUrl}/api/auth/sharePost`,
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        data: JSON.stringify(dataToSend),
        success: function(response) {
            if (response.post) {
                if (Array.isArray(response.post)) {
                    response.post.forEach(post => {
                        const profilePicUrl = post.profile_pic.replace(/^\.{2}/, '');

                        
                        const displayMultipleUsername = post.role === 'admin' 
                        ? `${post.username} <i class="fas fa-check-circle" style="color: #33621c;"></i>` 
                        : post.username;
                        
                        const postCard = `
                            <div class="card mb-3 mt-2">
                                <div class="card-body">
                                    <div class="d-flex align-items-center mb-3">
                                        <img src="${profilePicUrl}" class="rounded-circle mr-2" width="40" height="40">
                                        <div class="ml-2">
                                            <h6 class="mb-0"><span>${displayMultipleUsername}</span></h6>
                                            <small>${new Date(post.created_at).toISOString().split('T')[0]}</small>
                                        </div>
                                    </div>
                                    <p class="mb-1">${escapeHTML(post.post_description)}</p>
                                    <img src="${cfg.assetUrl(post.file_link)}" class="img-fluid post-image mb-3 mt-2">
                                    <div class="d-flex justify-content-between align-items-center">
                                        <div>
                                            <span class="post-btn like-btn ml-2" data-postid="${post._id}">
                                                <i class="fas fa-heart"></i> Likes ${post.likes.length}
                                            </span>
                                            <span class="post-btn comment-btn ml-3" data-commentid="${post._id}">
                                                <i class="fas fa-comment"></i> Comment ${post.comments.length}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        `;

                        $(".post-feed").append(postCard);
                    });
                } else {
                    const profilePicUrl = response.post.profile_pic.replace(/^\.{2}/, '');

                    const displayUsername = response.post.role === 'admin' 
                        ? `${response.post.username} <i class="fas fa-check-circle" style="color: #33621c;"></i>` 
                        : response.post.username;

                    const postCard = `
                        <div class="card mb-3">
                            <div class="card-body">
                                <div class="d-flex align-items-center mb-3">
                                    <img src="${profilePicUrl}" class="rounded-circle mr-2" width="40" height="40">
                                    <div class="ml-2">
                                        <h6 class="mb-0"><span>${displayUsername}</span></h6>
                                        <small>${new Date(response.post.created_at).toISOString().split('T')[0]}</small>
                                    </div>
                                </div>
                                <p class="mb-1">${escapeHTML(response.post.post_description)}</p>
                                <img src="${cfg.assetUrl(response.post.file_link)}" class="img-fluid post-image mb-3 mt-2">
                                <div class="d-flex justify-content-between align-items-center">
                                    <div>
                                        <span class="post-btn like-btn ml-2" data-postid="${response.post._id}">
                                            <i class="fas fa-heart"></i> Likes ${response.post.likes.length}
                                        </span>
                                        <span class="post-btn comment-btn ml-3" data-commentid="${response.post._id}">
                                            <i class="fas fa-comment"></i> Comment ${response.post.comments.length}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    `;

                    $(".post-feed").append(postCard);
                }
            } else {
                window.location.href = '/404'; 
            }
        },
        error: function(error) {
            window.location.href = '/404'; 
        }
    });
});
