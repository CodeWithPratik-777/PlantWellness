$(document).ready(function () {
    let userId;
    let receiverInboxId;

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

    function getUsersInboxData(userId, username) {
        $.ajax({
            url: `${config.backendUrl}/api/auth/admin-view-user-inbox`,
            method: 'POST',
            dataType: 'json',
            contentType: 'application/json',
            data: JSON.stringify({ userId: userId }),
            xhrFields: {
                withCredentials: true
            },
            success: function (data) {
                const container = $('#inbox-info-content').html('');
                const inboxMessages = data.data.inbox;

                if (inboxMessages.length === 0) {
                    $('#inbox-info-content').html(`
                    <div class="container d-flex justify-content-center align-items-center" style="height: auto;">
                        <div class="text-center">
                            <div class="icon-container">
                                 <i class="fas fa-inbox fa-2x text-muted"></i>
                            </div>
                            <p class="mt-3 text-muted">${username}'s inbox is currently empty.</p>
                        </div>
                    </div>
                `);
                } else {

                    receiverInboxId = data.data._id;

                    inboxMessages.reverse().forEach(item => {
                        const formatIcons = {
                            info: '<i class="fas fa-info-circle text-info"></i>',
                            warning: '<i class="fas fa-exclamation-circle text-warning"></i>',
                            danger: '<i class="fas fa-times-circle text-danger"></i>'
                        };

                        const messageIcon = formatIcons[item.format] || '';
                        const isMessageLong = item.message.length > 200;

                        const inboxcardHtml = `
                        <div class="container" style="height: auto;">
                            <div class="inbox-content">
                                <div class="message-list">
                                    <div class="inbox-message-card">
                                        <div class="inbox-message-header">
                                            <span class="sender"><img src="${config.assetUrl(item.sender_profile_pic)}" class="rounded-circle" style="object-fit: cover;" width="45" height="45"> ${item.sender_username}</span>
                                            <span class="date">${new Date(item.message_date).toLocaleString()}</span>
                                        </div>
                                        <div class="message-body">
                                            <p class="message-snippet">${messageIcon} - ${isMessageLong ? item.message.substring(0, 200) + '...' : item.message}</p>
                                        </div>
                                        <div class="message-footer">
                                            ${isMessageLong ? `<button class="btn inbox-view-btn" data-message="${item.message}">View</button>` : ''}
                                            <button class="btn inbox-delete-btn" data-id="${item._id}">Delete</button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>`;

                        container.append(inboxcardHtml);
                    });

                }

            },
            error: function (jqXHR) {
                showToast(jqXHR.responseJSON?.message || 'An error occurred while trying to retrieve the inbox.', "#f44336");
            }
        });
    }

    function getUsersHistoryData(userId, username) {
        $.ajax({
            url: `${config.backendUrl}/api/auth/retrieve-users-history-data`,
            method: 'POST',
            data: { userId: userId },
            xhrFields: {
                withCredentials: true
            },
            success: function (data) {
                const container = $('#history-info-content').html('');

                if (data.usersHistory.length === 0) {
                    $(container).html(`
                    <div class="container d-flex justify-content-center align-items-center min-vh-100">
                        <div class="text-center">
                            <div class="icon-container">
                                <i class="fas fa-history"></i>
                            </div>
                            <p class="mt-3 text-muted">${username}'s history is currently empty.</p>
                        </div>
                    </div>
                    `);

                } else {
                    data.usersHistory.forEach(item => {

                        const cureProgressBar = !item.disease_label.toLowerCase().includes('healthy') && (item.curePercentage || item.cureLevel) ?
                            (item.curePercentage === 100 || item.cureLevel === 100 ? `
                            <div class="progress mt-2">
                                <div class="progress-bar custom-progress-bar" role="progressbar" style="width: 100%" aria-valuenow="100" aria-valuemin="100" aria-valuemax="100">Cure Completed</div> 
                            </div>` : `
                            <div class="progress mt-2">
                                <div class="progress-bar custom-progress-bar progress-bar-striped progress-bar-animated" role="progressbar" style="width: ${item.curePercentage || item.cureLevel}%" aria-valuenow="${item.curePercentage || item.cureLevel}" aria-valuemin="0" aria-valuemax="100">
                                    ${item.curePercentage || item.cureLevel}% Cure
                                </div>
                            </div>`) : '';

                        const cardHtml = `
                        <div class="col-md-6 col-lg-4 mb-2" style="min-width: -webkit-fill-available;">
                            <div class="user-card">
                                <div class="user-details">
                                    <h5 class="disease-label">
                                        Disease: ${item.disease_label}
                                    </h5>
                                    <p style="margin-bottom: 0; opacity: 0.8;">reported: ${item.reported}</p>
                                    <p class="date">
                                    Diagnosis Date: ${new Date(item.date).toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' })}
                                    </p>
                                    ${cureProgressBar}
                                </div>
                                <div class="user-actions">
                                    <button class="btn btn-view view-history-details-btn" data-info="${encodeURIComponent(item.disease_info)}" data-id="${item._id}">
                                        <i class="fas fa-info-circle"></i> 
                                    </button>
                                </div>
                            </div>
                        </div>
                        `;

                        container.append(cardHtml);
                    });
                }

            },
            error: function (jqXHR) {
                const errorMessage = jqXHR.responseJSON?.message || 'An error occurred while trying to retrieve the user history.';
                showToast(errorMessage, '#b42318');
            }
        });
    }

    function displayUsers() {
        $.ajax({
            url: `${config.backendUrl}/api/auth/retrieve-all-users-data`,
            method: 'GET',
            dataType: 'json',
            xhrFields: {
                withCredentials: true
            },
            success: function (data) {
                const container = $('#manage-user-container').html('');
                const allUsers = data.data;
    
                const activeUsers = allUsers.filter(user => !user.isBanned);
    
                if (activeUsers.length === 0) {
                    $('#search-user').hide();
                    container.html(`
                        <div class="container d-flex justify-content-center align-items-center min-vh-100" style="padding-top: 20%;">
                            <div class="text-center">
                                <div class="icon-container">
                                    <i class="fas fa-users"></i>
                                </div>
                                <p class="mt-3 text-muted">No users found.</p>
                            </div>
                        </div>
                    `);
                } else {
                    $('#search-user').show();
                    renderUserCards(activeUsers);
    
                    $('#user-search-input').on('input', function () {
                        const searchTerm = $(this).val().toLowerCase();
    
                        const filteredUsers = activeUsers.filter(user =>
                            user.username.toLowerCase().includes(searchTerm) || user._id.includes(searchTerm)
                        );
    
                        container.html('');
                        renderUserCards(filteredUsers);
                    });
                }
            },
            error: function (jqXHR) {
                const errorMessage = jqXHR.responseJSON?.message || 'An error occurred while retrieving users.';
                showToast(errorMessage, '#b42318');
            }
        });
    }

    function renderUserCards(users) {
        const container = $('#manage-user-container');

        if (users.length === 0) {
            container.html(`
                <div class="container d-flex justify-content-center align-items-center min-vh-100" style="padding-top: 20%;">
                    <div class="text-center">
                        <div class="icon-container">
                            <i class="fas fa-users"></i>
                        </div>
                        <p class="mt-3 text-muted">No users found.</p>
                    </div>
                </div>
            `);
        } else {
            users.reverse().forEach(item => {
                const isBanned = item.isBanned ? '' : `
                <button class="btn btn-ban ban-account-btn" data-id="${item._id}">
                    <i class="fas fa-ban"></i>
                </button>`;

                const expiryDate = new Date(item.activePlanExpiry);
                const day = expiryDate.getDate();
                const month = expiryDate.getMonth() + 1;
                const year = expiryDate.getFullYear();

                if (!item.isBanned && item.isVerified) {
                    const cardHtml = `
                    <div class="col-md-6 col-lg-4 mb-2" style="min-width: -webkit-fill-available;">
                        <div class="user-card">
                            <div class="user-avatar">
                                <img src="${config.assetUrl(item.profilePicture)}" alt="User Avatar">
                            </div>
                            <div class="user-details">
                                <h5 class="user-name">${item.username} <span style="opacity: 0.9; font-size: 11px;"> ${item.activePlan == "premium" ? `( ${item.activePlan} account ${item.activePlanExpiry != null? "" : " )"}` : ""} ${item.activePlanExpiry != null ? `/ ${day}/${month}/${year}` : ""} ${item.activePlanExpiry != null? " )" : ""}</span></h5>
                                <p class="user-email">
                                    <a href="mailto:${item.email}" target="_top">
                                        ${item.email.length > 25 ? item.email.substring(0, 25) + '...' : item.email}
                                    </a>
                                </p>
                            </div>
                            <div class="user-actions">
                                <button class="btn btn-message send-message-btn" data-id="${item._id}" data-username="${item.username}">
                                    <i class="fas fa-paper-plane"></i>
                                </button>
                                <button class="btn btn-inbox view-inbox-btn" data-user-name="${item.username}" data-id="${item._id}">
                                    <i class="fas fa-inbox"></i>
                                </button>
                                ${isBanned}
                                <button class="btn btn-history view-history-btn" data-username="${item.username}" data-id="${item._id}">
                                    <i class="fas fa-history"></i>
                                </button>
                                <button class="btn btn-delete delete-account-btn" data-id="${item._id}">
                                    <i class="fas fa-trash-alt"></i>
                                </button>
                            </div>
                        </div>
                    </div>`;

                    container.append(cardHtml);
                }
            });
        }
    }


    $('#manage-user-container').on('click', '.delete-account-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const userId = $(this).data('id');
                Swal.fire({
                    title: 'Are you sure?',
                    text: 'Do you want to permanently delete this account?',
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

                        $.ajax({
                            url: `${config.backendUrl}/api/auth/delete-users-account/${userId}`,
                            method: 'DELETE',
                            xhrFields: {
                                withCredentials: true
                            },
                            success: function (response) {
                                displayUsers();
                            },
                            error: function (jqXHR) {
                                const errorMessage = jqXHR.responseJSON?.message || 'An error occurred while deleting the account.';
                                showToast(errorMessage, '#b42318');
                            }
                        });
                    }
                });
            } else {
                $("body").css("overflow", "hidden");
                $("#popup-container").attr("style", "display: flex !important;");
            }
        });
    });

    $('#manage-user-container').on('click', '.send-message-btn', function () {

        checkAuth().then(result => {
            if (result.Auth) {
                userId = $(this).data('id');
                const username = $(this).closest('.user-card').find('.user-name').text();
                $('.username').text(username);
                $('#sendMessageModal').modal('show');
            } else {
                $('#sendMessageModal').modal('hide');
            }
        })
    });

    $('#manage-user-container').on('click', '.ban-account-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                userId = $(this).data('id');
                const username = $(this).closest('.user-card').find('.user-name').text();
                $('#banUsername').text(username);
                $('#banUserModal').modal('show');
            } else {
                $('#banUserModal').modal('hide');
            }
        })
    });

    $('#manage-user-container').on('click', '.view-inbox-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const userId = $(this).data('id');
                const username = $(this).data('user-name');
                $('.username').text(username);
                $('#viewModal').modal('show');

                getUsersInboxData(userId, username);

            } else {
                $('#viewModal').modal('hide');
            }
        });
    });

    $('#manage-user-container').on('click', '.view-history-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const username = $(this).data('username');
                const userId = $(this).data('id');
                $('.username').text(username);
                $('#viewHistoryModal').modal('show');
                getUsersHistoryData(userId, username);

            } else {
                $('#viewHistoryModal').modal('hide');
            }
        });
    });

    $('#inbox-info-content').on('click', '.inbox-view-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const message = $(this).data('message');

                $('#inbox-full-info-content').text(message);
                $('#viewInboxModal').modal('show');

            } else {
                $('#viewInboxModal').modal('hide');
            }
        });
    });

    $('#inbox-info-content').on('click', '.inbox-delete-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const messageId = $(this).data('id');

                $.ajax({
                    url: `${config.backendUrl}/api/auth/admin-delete-inbox-message`,
                    method: 'DELETE',
                    contentType: 'application/json',
                    data: JSON.stringify({ userId: receiverInboxId, messageId: messageId }),
                    xhrFields: {
                        withCredentials: true
                    },
                    success: function (response) {
                        if (response.success) {
                            getUsersInboxData(userId);
                        } else {
                            showToast(jqXHR.responseJSON?.message || 'Error deleting message.', "#f44336");
                        }
                    },
                    error: function (jqXHR) {
                        const errorMessage = jqXHR.responseJSON?.message || 'An error occurred while deleting the message.';
                        showToast(errorMessage, "#f44336");
                    }
                });
            }
        })
    });

    $('#history-info-content').on('click', '.view-history-details-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                let historyDiseaseInfo = decodeURIComponent($(this).data('info'));
                $("#viewHistoryDetailsModal").modal('show');
                $("#history-diagnosis-info-content").html(historyDiseaseInfo);
            } else {
                $("#viewHistoryDetailsModal").modal('hide');
            }
        });
    });

    $('#send-message-btn').on('click', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const messageDescription = $('#messageDescription').val();
                const messageFormat = $('#messageFormat').val();

                if (!messageDescription) {
                    $("#messageDescription").addClass('is-invalid');
                    return;
                } else {
                    $("#messageDescription").removeClass('is-invalid');
                }

                $.ajax({
                    url: `${config.backendUrl}/api/auth/send-message`,
                    method: 'POST',
                    contentType: 'application/json',
                    xhrFields: {
                        withCredentials: true
                    },
                    data: JSON.stringify({
                        userId: userId,
                        message: messageDescription,
                        format: messageFormat
                    }),
                    success: function (response) {
                        if (response.success) {
                            showToast('Message sent successfully!', "#4caf50");
                            $('#sendMessageModal').modal('hide');
                        } else {
                            showToast(jqXHR.responseJSON?.message || 'Error sending message.', "#f44336");
                        }
                    },
                    error: function () {
                        showToast('An error occurred while sending the message.', "#f44336");
                    }
                });
            }
        })
    });

    $('#ban-user-btn').on('click', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const banReason = $('#banReason').val().trim();
                const banEndDate = $('#banEndDate').val();
                const isPermanentBan = $('#permanentBan').is(':checked');

                if (!banReason) {
                    $('#banReason-invalid-feedback').text("Ban reason is required.")
                    $('#banReason').addClass('is-invalid');
                    return;
                } else {
                    $('#banReason').removeClass('is-invalid');
                }

                if (isPermanentBan && banEndDate) {
                    $('#banDuration-invalid-feedback').text("Please select either a permanent ban or an end date, not both.")
                    $('#banEndDate').addClass('is-invalid');
                    $('#permanentBan').addClass('is-invalid');
                    return;
                } else {
                    $('#banEndDate').removeClass('is-invalid');
                    $('#permanentBan').removeClass('is-invalid');
                }

                if (!isPermanentBan && !banEndDate) {
                    $('#banDuration-invalid-feedback').text("Please select an end date for the ban.")
                    $('#banEndDate').addClass('is-invalid');
                    $('#permanentBan').addClass('is-invalid');
                    return;
                } else {
                    $('#banEndDate').removeClass('is-invalid');
                    $('#permanentBan').removeClass('is-invalid');
                }

                if (banEndDate) {
                    const selectedDate = new Date(banEndDate);
                    const today = new Date();
                    if (selectedDate < today) {
                        $('#banDuration-invalid-feedback').text("Invalid date. Please select a future date for the ban.")
                        $('#banEndDate').addClass('is-invalid');
                        return;
                    } else {
                        $('#banEndDate').removeClass('is-invalid');
                    }
                }

                const data = {
                    banReason,
                    banExpires: isPermanentBan ? "permanent" : banEndDate,
                    userId
                };


                $.ajax({
                    url: `${config.backendUrl}/api/auth/ban-user`,
                    method: 'POST',
                    data: JSON.stringify(data),
                    contentType: 'application/json',
                    xhrFields: {
                        withCredentials: true
                    },
                    success: function (response) {
                        showToast(response.message, "#4caf50");
                        displayUsers();
                        $('#banUserModal').modal('hide');
                    },
                    error: function (jqXHR) {
                        const errorMessage = jqXHR.responseJSON?.message || 'An error occurred while banning the user.';
                        showToast(errorMessage, '#b42318');
                    }
                });
            }
        });
    });

    $('#send-message-all-btn').on('click', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                if (result.Auth) {
                    $('#sendMessageToAllModal').modal('show');
                } else {
                    $('#sendMessageToAllModal').modal('hide');
                }
            }
        });
    });

    $('#send-message-to-all-btn').on('click', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const messageDescription = $('#message-To-All-Description').val();
                const messageFormat = $('#message-To-All-Format').val();

                if (!messageDescription) {
                    $("#message-To-All-Description").addClass('is-invalid');
                    return;
                } else {
                    $("#message-To-All-Description").removeClass('is-invalid');
                }

                Swal.fire({
                    title: 'Notify All Users?',
                    text: 'Are you sure you want to send this message to all users? This action cannot be undone.',
                    icon: 'warning',
                    showCancelButton: true,
                    confirmButtonText: 'Yes, Notify All',
                    cancelButtonText: 'Cancel',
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
                        $.ajax({
                            url: `${config.backendUrl}/api/auth/send-message-to-all`,
                            method: 'POST',
                            contentType: 'application/json',
                            xhrFields: {
                                withCredentials: true
                            },
                            data: JSON.stringify({
                                message: messageDescription,
                                format: messageFormat
                            }),
                            success: function (response) {
                                if (response.success) {
                                    showToast('Message sent successfully!', "#4caf50");
                                    $('#sendMessageToAllModal').modal('hide');
                                } else {
                                    showToast(jqXHR.responseJSON?.message || 'Error sending message.', "#f44336");
                                }
                            },
                            error: function () {
                                showToast('An error occurred while sending the message.', "#f44336");
                            }
                        });
                    }
                })
            }
        });
    })


    $('#sendMessageModal').on('hidden.bs.modal', function () {
        $('#messageDescription').val('');
        $('#messageFormat').val('info');
    });    
    
    $('#sendMessageToAllModal').on('hidden.bs.modal', function () {
        $('#message-To-All-Description').val('');
        $('#message-To-All-Format').val('info');
    });

    $('#banUserModal').on('hidden.bs.modal', function () {
        $('#banReason').val('');
        $('#banEndDate').val('');
        $('#permanentBan').prop('checked', false);
        $('#banReason').removeClass('is-invalid');
        $('#banEndDate').removeClass('is-invalid');
        $('#permanentBan').removeClass('is-invalid');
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

    displayUsers();
});
