$(document).ready(function () {
    let userId = '';
    let postId = '';

    function checkAuth() {
        return new Promise((resolve) => {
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

    function fetchUserDisease() {
        $('#content').css('height', '100vh');
        $('#loading').show();

        $.ajax({
            url: `${config.backendUrl}/api/auth/sharePosts`,
            method: 'GET',
            dataType: 'json',
            xhrFields: {
                withCredentials: true
            },
            success: function (data) {
                const history_container = document.getElementById('history-container');
                history_container.innerHTML = '';

                if (data.userPosts.length === 0) {
                    history_container.innerHTML = `
                        <div class="container d-flex justify-content-center align-items-center min-vh-100" style="height: 100vh;">
                            <div class="text-center">
                                <div class="icon-container">
                                    <i class="fas fa-history"></i>
                                </div>
                                <p class="mt-3 text-muted">Nothing to share on community.</p>
                            </div>
                        </div>
                    `;
                } else {
                    const sortedDiseases = data.userPosts.sort((a, b) => new Date(b.date) - new Date(a.date));

                    sortedDiseases.forEach(disease => {
                        const rawPath = String(disease.file_link || '').replace(/\\/g, '/');
                        const imageUrl = disease.community_file_link
                            ? config.assetUrl(disease.community_file_link)
                            : (rawPath ? config.assetUrl(rawPath.startsWith('/uploads/') ? rawPath : `/uploads/${rawPath.split('/').pop()}`) : '/static/images/Image-Not-Avaliable.jpg');

                        let communityBtns = '';
                        if (disease.isShared === true) {
                            communityBtns = `
                                <button class="btn btn-sm delete-from-community-btn mt-1" 
                                        data-post-id="${disease._id}" 
                                        data-user="${disease.user}" 
                                        style="background-color: #33621c; color: white;">
                                    <i class="fas fa-trash-alt"></i> Delete from community
                                </button>`;
                        } else {
                            communityBtns = `
                                <button class="btn btn-sm upload-to-community-btn mt-1" 
                                        data-image-url="${imageUrl}" 
                                        data-post-id="${disease._id}" 
                                        data-user="${disease.user}" 
                                        style="background-color: #33621c; color: white;">
                                    <i class="fas fa-users"></i> Upload to community
                                </button>`;
                        }

                        history_container.innerHTML += `
                            <div class="col-md-6 col-lg-4 mb-3" id="community-history-card">
                                <div class="card h-100 shadow-sm">
                                    <div class="card-body d-flex flex-column justify-content-between p-3">
                                        <img src="${imageUrl}" class="card-img-top" alt="${disease.disease_label}">
                                        <h6 class="card-title text-center">${disease.disease_label}</h6>
                                        <div class="text-center mt-3 card-btns">

                                            <button class="btn btn-sm delete-from-community-and-sharepost-btn" 
                                                data-post-id="${disease._id}"  data-user="${disease.user}"
                                                style="background-color: #33621c; color: white;">
                                                <i class="fas fa-trash-alt"></i> Delete
                                            </button>

                                            ${communityBtns}

                                        </div>
                                    </div>
                                </div>
                            </div>`;
                    });
                }
            },
            error: function () {
                const history_container = document.getElementById('history-container');
                history_container.innerHTML = `
                    <div class="container d-flex justify-content-center align-items-center min-vh-100" style="height: 100vh;">
                        <div class="text-center">
                            <div class="icon-container">
                                <i class="fas fa-history"></i>
                            </div>
                            <p class="mt-3 text-muted">Nothing to share on community.</p>
                        </div>
                    </div>`;
            },
            complete: function () {
                $('#content').css('height', 'auto');
                $('#loading').hide();
            }
        });
    }

    function DeletePostFromCommunityAndSharePost(userId, postId, diseaseLabel, deleteBtn) {
        $.ajax({
            url: `${config.backendUrl}/api/auth/delete-overall-post`,
            method: 'DELETE',
            contentType: 'application/json',
            data: JSON.stringify({ userId: userId, diseaseLabel: diseaseLabel, postId: postId }),
            xhrFields: {
                withCredentials: true
            },
            success: function (response) {
                fetchUserDisease();
            },
            error: function (error) {
                showToast(error.responseJSON?.message || 'Unable to delete post.', '#b42318');
            },
            complete: function () {
                $(deleteBtn).html('<i class="fas fa-trash-alt"></i> Delete').prop('disabled', false);
            }
        });
    }

    $(document).on('click', '.upload-to-community-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                $.ajax({
                    url: `${config.backendUrl}/api/auth/retrieve-user-data`,
                    method: 'GET',
                    xhrFields: {
                        withCredentials: true
                    }
                }).done(userData => {
                    if (userData.activePlan === 'free' && userData.communityPostUploadLimit === 0) {
                        window.location.href = `${config.frontend_url}/pricing`;
                    } else {
                        const diseaseLabel = $(this).closest('.card').find('.card-title').text();
                        userId = $(this).data('user');
                        postId = $(this).data('post-id');

                        $('#PostDiseaseName').text(diseaseLabel);
                        $('#PostModal').modal('show');
                    }
                })

            } else {
                $('#PostModal').modal('hide');
            }
        });
    });

    $(document).on('click', '.delete-from-community-btn', function () {
        const diseaseLabel = $(this).closest('.card').find('.card-title').text();
        const userId = $(this).data('user');
        const postId = $(this).data('post-id');
        const deleteBtn = $(this);

        $(deleteBtn).html('<i class="fas fa-spinner fa-spin"></i> Deleting...').prop('disabled', true);

        checkAuth().then(result => {
            if (result.Auth) {
                $.ajax({
                    url: `${config.backendUrl}/api/auth/delete-post`,
                    method: 'DELETE',
                    contentType: 'application/json',
                    data: JSON.stringify({ userId: userId, postId: postId, diseaseLabel: diseaseLabel }),
                    xhrFields: {
                        withCredentials: true
                    },
                    success: function (response) {
                        fetchUserDisease();
                    },
                    error: function (error) {
                        showToast(error.responseJSON?.message || 'Something went wrong. Please try again.', '#f44336');
                    },
                    complete: function () {
                        $(deleteBtn).html('<i class="fas fa-trash-alt"></i> Delete from community').prop('disabled', false);
                    }
                });
            } else {
                deleteBtn.prop('disabled', false);
            }
        });
    });

    $(document).on('click', '.delete-from-community-and-sharepost-btn', function () {
        const diseaseLabel = $(this).closest('.card').find('.card-title').text();
        const userId = $(this).data('user');
        const postId = $(this).data('post-id');
        const deleteBtn = $(this);

        const isShared = $(this).closest('.card').find('.upload-to-community-btn').length > 0;

        const confirmationMessage = isShared
            ? 'Remove this post from shared history?'
            : 'Remove this post from the community and shared history?';

        checkAuth().then(result => {
            if (result.Auth) {
                Swal.fire({
                    title: 'Delete Post?',
                    text: confirmationMessage,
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
                        $(deleteBtn).html('<i class="fas fa-spinner fa-spin"></i> Deleting...').prop('disabled', true);
                        DeletePostFromCommunityAndSharePost(userId, postId, diseaseLabel, deleteBtn);
                    } else if (result.dismiss === Swal.DismissReason.cancel) {
                        $(deleteBtn).prop('disabled', false);
                    }
                });
            } else {
                $(deleteBtn).prop('disabled', false);
            }
        });
    });

    $('#submit-post').on('click', function () {

        $.ajax({
            url: `${config.backendUrl}/api/auth/retrieve-user-data`,
            method: 'GET',
            xhrFields: {
                withCredentials: true
            }
        }).done(userData => {
            if (userData.activePlan === 'free' && userData.communityPostUploadLimit === 0) {
                window.location.href = `${config.frontend_url}/pricing`;
            } else {

                const postDescription = $('#post-description').val().trim();
                const postDiseaseName = $('#PostDiseaseName').text();
                const imageInput = document.getElementById('post-image').files[0];

                const submitBtn = $(this);
                const $imageInput = $('#post-image');
                const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg'];

                $imageInput.removeClass('is-invalid');
                $('#post-image-invalid-feedback').text('').hide();
                $('#post-description-invalid-feedback').text('').hide();


                if (!imageInput) {
                    $imageInput.addClass('is-invalid');
                    $('#post-image-invalid-feedback').text('Post image is required!').css('display', 'block');
                    return;
                } else {
                    $imageInput.removeClass('is-invalid');
                }

                if (!allowedTypes.includes(imageInput.type)) {
                    $imageInput.addClass('is-invalid');
                    $('#post-image-invalid-feedback').text('Only JPG, JPEG, and PNG images are allowed!').css('display', 'block');
                    return;
                } else {
                    $imageInput.removeClass('is-invalid');
                }

                if (!postDescription) {
                    $("#post-description").addClass('is-invalid');
                    $('#post-description-invalid-feedback').text('Description is required!').css('display', 'block');
                    return;
                } else {
                    $("#post-description").removeClass('is-invalid');
                }

                $(submitBtn).html('<i class="fas fa-spinner fa-spin"></i> Posting...').prop('disabled', true);

                const formData = new FormData();
                formData.append('user', userId);
                formData.append('description', postDescription);
                formData.append('diseaseName', postDiseaseName);
                formData.append('plantimageUrl', imageInput);
                formData.append('postId', postId);
                formData.append('created_at', new Date());

                $.ajax({
                    url: `${config.backendUrl}/api/auth/submit-post`,
                    method: 'POST',
                    xhrFields: {
                        withCredentials: true
                    },
                    data: formData,
                    processData: false,
                    contentType: false,
                    success: function (data) {
                        showToast(data.message, "#4caf50");
                        $('#PostModal').modal('hide');
                        fetchUserDisease();
                    },
                    error: function (error) {
                        showToast(error.responseJSON?.message || 'Something went wrong. Please try again.', '#f44336');
                    },
                    complete: function () {
                        $(submitBtn).text('Post').prop('disabled', false);
                    }
                });
            }
        })
    });

    $('#post-image').on('change', function () {
        const file = this.files && this.files[0];
        if (!file) {
            $('#post-image-preview-wrap').hide();
            $('#post-image-preview').attr('src', '');
            return;
        }
        const reader = new FileReader();
        reader.onload = event => {
            $('#post-image-preview').attr('src', event.target.result);
            $('#post-image-preview-wrap').show();
        };
        reader.readAsDataURL(file);
    });

    $('#PostModal').on('hidden.bs.modal', function () {
        $('#post-form')[0].reset();
        $('#post-image-preview-wrap').hide();
        $('#post-image-preview').attr('src', '');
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

    fetchUserDisease();
});
