$(document).ready(function () {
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

    function escapeHTML(str) {
        return str.replace(/&/g, "&amp;")
                  .replace(/</g, "&lt;")
                  .replace(/>/g, "&gt;")
                  .replace(/"/g, "&quot;")
                  .replace(/'/g, "&#039;");
      }

    function displayBanUsers() {
        $.ajax({
            url: `${config.backendUrl}/api/auth/retrieve-ban-users-data`,
            method: 'GET',
            dataType: 'json',
            xhrFields: {
                withCredentials: true
            },
            success: function (data) {
                const container = $('#manage-band-user-container').html('');
                const bannedUsers = data.data;
    
                if (bannedUsers.length === 0) {
                    $("#search-posts").hide();
                    $(container).html(`
                        <div class="container d-flex justify-content-center align-items-center min-vh-100" style="padding-top: 20%;">
                            <div class="text-center">
                                <div class="icon-container">
                                    <i class="fas fa-user-slash"></i>
                                </div>
                                <p class="mt-3 text-muted">No banned users available.</p>
                            </div>
                        </div>
                    `);
                } else {
                    $("#search-posts").show();
                    renderBanUserCards(bannedUsers);
    
                    $('#user-search-input').on('input', function () {
                        const searchTerm = $(this).val().toLowerCase();
                        const filteredUsers = bannedUsers.filter(user =>
                            user.username.toLowerCase().includes(searchTerm) || user._id.includes(searchTerm)
                        );
                        container.html('');
                        renderBanUserCards(filteredUsers);
                    });
                }
            },
            error: function (jqXHR) {
                const errorMessage = jqXHR.responseJSON?.message || 'An error occurred while trying to retrieve banned users.';
                showToast(errorMessage, '#b42318');
            }
        });
    }

    function renderBanUserCards(users) {
        const container = $('#manage-band-user-container');
    
        if (users.length === 0) {
            container.html(`
                <div class="container d-flex justify-content-center align-items-center min-vh-100">
                    <div class="text-center">
                        <div class="icon-container">
                            <i class="fas fa-user-slash"></i>
                        </div>
                        <p class="mt-3 text-muted">No banned users found.</p>
                    </div>
                </div>
            `);
        } else {
            users.forEach(item => {
                const cardHtml = `
                <div class="col-md-6 col-lg-4 mb-2" style="min-width: -webkit-fill-available;">
                    <div class="user-card">
                        <div class="user-avatar mr-4">
                            <img src="${config.assetUrl(item.profilePicture)}" alt="User Avatar">
                        </div>
                        <div class="user-details">
                            <h5 class="user-name">${item.username}</h5>
                            <p class="user-email" style="margin-bottom: 0;">
                                <a href="mailto:${item.email}" target="_top">
                                    ${item.email.length > 25 ? item.email.substring(0, 25) + '...' : item.email}
                                </a>
                            </p>
                            <small class="text-muted" style="display: block; margin-bottom: -2px;">User Id: ${item._id}</small>
                            <small class="text-muted">Ban duration: ${item.banType || new Date(item.banExpires).toLocaleDateString()}</small>
                        </div>
                        <div class="user-actions">
                            <button class="btn btn-message view-ban-reason-btn" data-id="${item._id}" data-username="${item.username}" data-ban-reason="${escapeHTML(item.banReason)}">
                                <i class="fas fa-info-circle"></i>
                            </button>
                            <button class="btn btn-inbox unban-btn" data-user-name="${item.username}" data-id="${item._id}">
                                <i class="fas fa-user-slash"></i>
                            </button>
                        </div>
                    </div>
                </div>`;
                container.append(cardHtml);
            });
        }
    }

    $('#manage-band-user-container').on('click', '.view-ban-reason-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                let username = $(this).data('username');
                let banReason = $(this).data('ban-reason');
                $('.username').text(username);
                $("#ban-reason-info").text(banReason);
                $("#viewBannedReasonModal").modal('show');
            } else {
                $("#viewBannedReasonModal").modal('hide');
            }
        });
    });

    $('#manage-band-user-container').on('click', '.unban-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                Swal.fire({
                    title: 'Are you sure?',
                    text: 'Do you want to unban this account?',
                    icon: 'warning',
                    showCancelButton: true,
                    confirmButtonText: 'Yes, unban it!',
                    cancelButtonText: 'No',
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
                        let userId = $(this).data('id');

                        $.ajax({
                            url: `${config.backendUrl}/api/auth/unban-user`,
                            method: 'POST',
                            contentType: 'application/json',
                            xhrFields: {
                                withCredentials: true
                            },
                            data: JSON.stringify({
                                userId: userId
                            }),
                            success: function (response) {
                                if (response.success) {
                                    showToast('User unbaned successfully!', "#4caf50");
                                    displayBanUsers();
                                } else {
                                    showToast(jqXHR.responseJSON?.message || 'Error unbanning user.', "#f44336");
                                }
                            },
                            error: function () {
                                showToast('An error occurred while unbaning user.', "#f44336");
                            }
                        });

                    }
                })
            }
        })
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

    displayBanUsers();
});
